-- Additive Joumble schema. Never modifies the legacy KV tables or shared Auth configuration.
create schema if not exists joumble;

revoke all on schema joumble from public;

grant usage on schema joumble to anon, authenticated, service_role;

create table if not exists joumble.organizers(user_id uuid primary key references auth.users(id),
   active boolean not null default true);

create table if not exists joumble.activities(id uuid primary key default gen_random_uuid(),
   owner_id uuid not null references auth.users(id),
   title text not null,
   description text not null default '',
   config jsonb not null,
   archived_at timestamptz,
   created_at timestamptz not null default clock_timestamp());

create table if not exists joumble.sessions(id uuid primary key default gen_random_uuid(),
   activity_id uuid references joumble.activities(id),
   owner_id uuid not null references auth.users(id),
   code text not null unique,
   title text not null,
   description text not null default '',
   state text not null default 'draft' check(state in('draft','lobby','running','review','finished')),
   duration_minutes integer not null check(duration_minutes between 1 and 1440),
   capacity integer not null check(capacity between 1 and 100),
   speed_bonus boolean not null default false,
   started_at timestamptz,
   ends_at timestamptz,
   revision bigint not null default 0,
   archived_at timestamptz,
   created_at timestamptz not null default clock_timestamp(),
   legacy_id text unique);

alter table joumble.sessions add column if not exists mode text not null default 'reviewed-tasks' check(mode='reviewed-tasks');

alter table joumble.sessions add column if not exists config_version integer not null default 1 check(config_version=1);

alter table joumble.sessions add column if not exists rules_snapshot jsonb not null default '{}'::jsonb;

create table if not exists joumble.tasks(id uuid not null,
   session_id uuid not null references joumble.sessions(id),
   title text not null,
   description text not null default '',
   points integer not null check(points between 1 and 10000),
   position integer not null,
   primary key(session_id,id));

create table if not exists joumble.participants(id uuid primary key default gen_random_uuid(),
  session_id uuid not null references joumble.sessions(id),
  user_id uuid references auth.users(id),
  name text not null check(length(name) between 1 and 50),
  joined_at timestamptz not null default clock_timestamp(),
  left_at timestamptz,
  legacy_id text unique,
  legacy_score integer,
  unique(session_id,user_id));

create table if not exists joumble.submissions(id uuid primary key default gen_random_uuid(),
   session_id uuid not null,
   participant_id uuid not null references joumble.participants(id),
  task_id uuid not null,
  attempt integer not null,
  receipt_seq bigint generated always as identity unique,
  received_at timestamptz not null default clock_timestamp(),
  status text not null default 'pending' check(status in('pending','accepted','refused')),
  base_points integer,
  feedback text not null default '',
  foreign key(session_id,task_id) references joumble.tasks(session_id,id));

create unique index if not exists joumble_one_open_attempt on joumble.submissions(participant_id,task_id) where status <> 'refused';

create index if not exists joumble_submissions_session on joumble.submissions(session_id);

create index if not exists joumble_participants_session on joumble.participants(session_id);

create index if not exists joumble_sessions_owner on joumble.sessions(owner_id);

create index if not exists joumble_activities_owner on joumble.activities(owner_id);

create table if not exists joumble.evaluations(id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references joumble.submissions(id),
  reviewer_id uuid not null references auth.users(id),
  status text not null,
  points integer,
  feedback text not null default '',
  created_at timestamptz not null default clock_timestamp());

create table if not exists joumble.requests(actor_id uuid not null references auth.users(id),
  id uuid not null,
  action text not null,
  payload jsonb not null,
  response jsonb,
  primary key(actor_id,id));

create table if not exists joumble.legacy_imports(source_key text primary key,
  source_value jsonb not null,
  imported_at timestamptz not null default clock_timestamp(),
  status text not null default 'quarantined',
  reason text not null default 'ownership_not_confirmed');

-- No client grants on business tables: only checked command/read functions may access them.
alter table joumble.organizers enable row level security;

alter table joumble.activities enable row level security;

alter table joumble.sessions enable row level security;

alter table joumble.tasks enable row level security;

alter table joumble.participants enable row level security;

alter table joumble.submissions enable row level security;

alter table joumble.evaluations enable row level security;

alter table joumble.requests enable row level security;

alter table joumble.legacy_imports enable row level security;

revoke all on all tables in schema joumble from anon, authenticated;

revoke all on all sequences in schema joumble from anon, authenticated;

create or replace function joumble.effective_state(s joumble.sessions) returns text language sql volatile set search_path='' as $$
 select case when s.state='running' and s.ends_at <= clock_timestamp() then 'review' else s.state end
$$;

create or replace view joumble.scores with(security_invoker=true) as
 with eligible as(select u.id,row_number() over(partition by u.session_id,u.task_id order by u.receipt_seq) as place from joumble.submissions u join joumble.tasks t on t.id=u.task_id and t.session_id=u.session_id where u.status='accepted' and u.base_points=t.points),
 totals as(select p.id,p.session_id,p.name,p.joined_at,coalesce(p.legacy_score,coalesce(sum(case when u.status='accepted' then u.base_points + case when s.speed_bonus and e.place<=3 then 4-e.place::integer else 0 end else 0 end),0)::integer) as score from joumble.participants p join joumble.sessions s on s.id=p.session_id left join joumble.submissions u on u.participant_id=p.id left join eligible e on e.id=u.id group by p.id,s.speed_bonus)
 select id,session_id,name,score,rank() over(partition by session_id order by score desc)::integer as rank,joined_at from totals;

create or replace function joumble.session_json(s joumble.sessions) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'code',s.code,'title',s.title,'description',s.description,'state',joumble.effective_state(s),'mode',s.mode,'version',s.config_version,'durationMinutes',s.duration_minutes,'capacity',s.capacity,'speedBonus',s.speed_bonus,'startedAt',s.started_at,'endsAt',s.ends_at,'revision',s.revision,'archivedAt',s.archived_at,'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'description',t.description,'points',t.points) order by t.position) from joumble.tasks t where t.session_id=s.id),'[]'::jsonb))
$$;

create or replace function joumble.profile() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'unauthenticated';
 end if;

 return jsonb_build_object('organizer',exists(select 1 from joumble.organizers where user_id=auth.uid() and active));

end $$;

create or replace function joumble.listing() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from joumble.organizers where user_id=auth.uid() and active) then raise exception 'forbidden';
 end if;

 return jsonb_build_object('activities',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'description',a.description,'config',a.config,'archivedAt',a.archived_at) order by a.created_at desc) from joumble.activities a where a.owner_id=auth.uid()),'[]'::jsonb),'sessions',coalesce((select jsonb_agg(joumble.session_json(s) order by s.created_at desc) from joumble.sessions s where s.owner_id=auth.uid()),'[]'::jsonb));

end $$;

create or replace function joumble.snapshot(p_key text,p_public boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare s joumble.sessions;
 p joumble.participants;
 result jsonb;
 is_owner boolean;

begin
 select * into s from joumble.sessions where code=upper(p_key) or id::text=p_key;

 if not found or s.archived_at is not null then raise exception 'not_found';
end if;

 is_owner := coalesce(s.owner_id=auth.uid(),false) and exists(select 1 from joumble.organizers where user_id=auth.uid() and active);

 if p_public and s.state='draft' then raise exception 'not_found';
end if;

 if not p_public and auth.uid() is null then raise exception 'unauthenticated';
end if;

 select * into p from joumble.participants where session_id=s.id and user_id=auth.uid();

 if not p_public and not is_owner and p.id is null then raise exception 'forbidden';
end if;

 result := jsonb_build_object('serverNow',clock_timestamp(),'session',joumble.session_json(s),'leaderboard',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'score',x.score,'rank',x.rank) order by x.rank,x.joined_at,x.id) from joumble.scores x where x.session_id=s.id),'[]'::jsonb));

 if not p_public and p.id is not null then
 result := result || jsonb_build_object('participant',jsonb_build_object('id',p.id,'name',p.name,'score',(select score from joumble.scores where id=p.id),'submissions',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'taskId',u.task_id,'status',u.status,'basePoints',u.base_points,'receivedAt',u.received_at,'attempt',u.attempt,'feedback',u.feedback) order by u.receipt_seq) from joumble.submissions u where u.participant_id=p.id),'[]'::jsonb)));

 end if;

 if not p_public and is_owner then
 result := result || jsonb_build_object('reviews',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'taskId',u.task_id,'status',u.status,'basePoints',u.base_points,'receivedAt',u.received_at,'attempt',u.attempt,'feedback',u.feedback,'participantName',p2.name,'taskTitle',t.title,'maxPoints',t.points) order by u.receipt_seq) from joumble.submissions u join joumble.participants p2 on p2.id=u.participant_id join joumble.tasks t on t.id=u.task_id and t.session_id=u.session_id where u.session_id=s.id),'[]'::jsonb));

 end if;

 return result;

end $$;

create or replace function joumble.command(p_action text,p_payload jsonb,p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
 req joumble.requests;
 s joumble.sessions;
 a joumble.activities;
 p joumble.participants;
 u joumble.submissions;
 t joumble.tasks;
 cfg jsonb;
 task jsonb;
 result jsonb;
 entity_id uuid;
 n integer;
 target_points integer;
 next_status text;

begin
 if actor is null then raise exception 'unauthenticated';
end if;

 if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object' or length(p_payload::text)>200000 then raise exception 'invalid_payload';
end if;

 insert into joumble.requests(actor_id,id,action,payload) values(actor,p_request_id,p_action,p_payload) on conflict do nothing;

 select * into req from joumble.requests where actor_id=actor and id=p_request_id for update;

 if req.action<>p_action or req.payload<>p_payload then raise exception 'conflict_request';
end if;

 if req.response is not null then return req.response;
end if;

 if p_action in ('save_activity','create_session','open','start','stop','extend','evaluate','finalize','archive_activity','restore_activity','archive_session','restore_session') and not exists(select 1 from joumble.organizers where user_id=actor and active) then raise exception 'forbidden';
end if;

 if p_action='save_activity' then
  cfg:=p_payload->'config';

  if coalesce(length(trim(p_payload->>'title')),0) not between 1 and 120 or coalesce(length(p_payload->>'description'),0)>2000 or cfg->>'mode' is distinct from 'reviewed-tasks' or cfg->>'version' is distinct from '1' or jsonb_typeof(cfg->'tasks') is distinct from 'array' or jsonb_array_length(cfg->'tasks') not between 1 and 100 then raise exception 'invalid_activity';
end if;

  if coalesce((cfg->>'durationMinutes')::integer,0) not between 1 and 1440 or coalesce((cfg->>'capacity')::integer,0) not between 1 and 100 or jsonb_typeof(cfg->'speedBonus') is distinct from 'boolean' then raise exception 'invalid_settings';
end if;

  for task in select value from jsonb_array_elements(cfg->'tasks') loop
   if coalesce(length(trim(task->>'title')),0) not between 1 and 200 or coalesce(length(task->>'description'),0)>2000 or coalesce(task->>'points','') !~ '^[0-9]+$' or (task->>'points')::integer not between 1 and 10000 or (task->>'id')::uuid is null then raise exception 'invalid_task';
end if;

  end loop;

  if (select count(distinct value->>'id') from jsonb_array_elements(cfg->'tasks'))<>jsonb_array_length(cfg->'tasks') then raise exception 'invalid_duplicate_tasks';
end if;

  if p_payload->>'id' is not null then
   update joumble.activities set title=trim(p_payload->>'title'),description=coalesce(p_payload->>'description',''),config=cfg where id=(p_payload->>'id')::uuid and owner_id=actor and archived_at is null returning id into entity_id;

   if not found then raise exception 'forbidden';
end if;

  else insert into joumble.activities(owner_id,title,description,config) values(actor,trim(p_payload->>'title'),coalesce(p_payload->>'description',''),cfg) returning id into entity_id;
end if;

  result:=jsonb_build_object('activityId',entity_id);

 elsif p_action in ('archive_activity','restore_activity') then
  update joumble.activities set archived_at=case when p_action='archive_activity' then clock_timestamp() else null end where id=(p_payload->>'activityId')::uuid and owner_id=actor returning id into entity_id;

  if not found then raise exception 'forbidden';
end if;
result:=jsonb_build_object('activityId',entity_id);

 elsif p_action='create_session' then
  select * into a from joumble.activities where id=(p_payload->>'activityId')::uuid and owner_id=actor and archived_at is null;

  if not found then raise exception 'forbidden';
end if;

  cfg:=a.config;

  insert into joumble.sessions(activity_id,owner_id,code,title,description,mode,config_version,rules_snapshot,duration_minutes,capacity,speed_bonus) values(a.id,actor,upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),a.title,a.description,cfg->>'mode',(cfg->>'version')::integer,cfg,(cfg->>'durationMinutes')::integer,(cfg->>'capacity')::integer,(cfg->>'speedBonus')::boolean) returning * into s;

  n:=0;
for task in select value from jsonb_array_elements(cfg->'tasks') loop
   insert into joumble.tasks(session_id,id,title,description,points,position) values(s.id,(task->>'id')::uuid,trim(task->>'title'),coalesce(task->>'description',''),(task->>'points')::integer,n);
n:=n+1;

  end loop;
result:=jsonb_build_object('sessionId',s.id);

 else
  if p_action='join' then select * into s from joumble.sessions where code=upper(p_payload->>'code') for update;

  else select * into s from joumble.sessions where id=(p_payload->>'sessionId')::uuid for update;
end if;

  if not found or (s.archived_at is not null and p_action<>'restore_session') then raise exception 'not_found';
end if;

  if p_action in('open','start','stop','extend','evaluate','finalize','archive_session','restore_session') and s.owner_id<>actor then raise exception 'forbidden';
end if;

  case p_action
   when 'open' then
    if s.state<>'draft' then raise exception 'invalid_state';
end if;
update joumble.sessions set state='lobby' where id=s.id;

   when 'start' then
    if s.state<>'lobby' then raise exception 'invalid_state';
end if;
update joumble.sessions set state='running',started_at=clock_timestamp(),ends_at=clock_timestamp()+make_interval(mins=>s.duration_minutes) where id=s.id;

   when 'stop' then
    if joumble.effective_state(s) not in('running','review') then raise exception 'invalid_state';
end if;
update joumble.sessions set state='review',ends_at=least(ends_at,clock_timestamp()) where id=s.id;

   when 'extend' then
    n:=(p_payload->>'minutes')::integer;

    if joumble.effective_state(s)<>'running' or n is null or n not between 1 and 60 then raise exception 'invalid_state';
end if;
update joumble.sessions set ends_at=ends_at+make_interval(mins=>n) where id=s.id;

   when 'join' then
    if joumble.effective_state(s) not in('lobby','running') then raise exception 'closed';
end if;

    select * into p from joumble.participants where session_id=s.id and user_id=actor;

    if p.id is null or p.left_at is not null then
     if (select count(*) from joumble.participants where session_id=s.id and left_at is null)>=s.capacity then raise exception 'full';
end if;

     if coalesce(length(trim(p_payload->>'name')),0) not between 1 and 50 then raise exception 'invalid_name';
end if;

     insert into joumble.participants(session_id,user_id,name) values(s.id,actor,trim(p_payload->>'name')) on conflict(session_id,user_id) do update set left_at=null returning * into p;

    end if;
result:=jsonb_build_object('sessionId',s.id,'participantId',p.id);

   when 'leave' then
    update joumble.participants set left_at=clock_timestamp() where session_id=s.id and user_id=actor returning * into p;
if not found then raise exception 'forbidden';
end if;

   when 'submit' then
    if joumble.effective_state(s)<>'running' then raise exception 'closed';
end if;

    select * into p from joumble.participants where session_id=s.id and user_id=actor and left_at is null;

    if not found then raise exception 'forbidden';
end if;

    select * into t from joumble.tasks where session_id=s.id and id=(p_payload->>'taskId')::uuid;

    if not found then raise exception 'not_found';
end if;

    if exists(select 1 from joumble.submissions where participant_id=p.id and task_id=t.id and status<>'refused') then raise exception 'conflict_submission';
end if;

    select coalesce(max(attempt),0)+1 into n from joumble.submissions where participant_id=p.id and task_id=t.id;

    insert into joumble.submissions(session_id,participant_id,task_id,attempt) values(s.id,p.id,t.id,n) returning id into entity_id;
result:=jsonb_build_object('submissionId',entity_id);

   when 'evaluate' then
    if joumble.effective_state(s) not in('running','review') then raise exception 'invalid_state';
end if;

    select * into u from joumble.submissions where id=(p_payload->>'submissionId')::uuid and session_id=s.id;

    if not found then raise exception 'not_found';
end if;

    if u.status='refused' then raise exception 'conflict_refused_attempt';
end if;

    select * into t from joumble.tasks where session_id=s.id and id=u.task_id;

    next_status:=p_payload->>'status';
target_points:=(p_payload->>'points')::integer;

    if next_status not in('accepted','refused') or coalesce(length(p_payload->>'feedback'),0)>500 then raise exception 'invalid_evaluation';
end if;

    if next_status='accepted' and (target_points is null or target_points not between 0 and t.points) then raise exception 'invalid_points';
end if;

    if next_status='refused' then target_points:=null;
end if;

    update joumble.submissions set status=next_status,base_points=target_points,feedback=coalesce(p_payload->>'feedback','') where id=u.id;

    insert into joumble.evaluations(submission_id,reviewer_id,status,points,feedback) values(u.id,actor,next_status,target_points,coalesce(p_payload->>'feedback',''));

   when 'finalize' then
    if joumble.effective_state(s)<>'review' then raise exception 'invalid_state';
end if;

    if exists(select 1 from joumble.submissions where session_id=s.id and status='pending') then raise exception 'pending_reviews';
end if;
update joumble.sessions set state='finished' where id=s.id;

   when 'restore_session' then
    update joumble.sessions set archived_at=null where id=s.id;
   when 'archive_session' then
    if joumble.effective_state(s) not in('draft','finished') then raise exception 'invalid_state';
end if;
update joumble.sessions set archived_at=clock_timestamp() where id=s.id;

   else raise exception 'invalid_action';

  end case;

  update joumble.sessions set revision=revision+1 where id=s.id;

  result:=coalesce(result,jsonb_build_object('sessionId',s.id));

 end if;

 update joumble.requests set response=result where actor_id=actor and id=p_request_id;

 return result;

end $$;

-- Explicit permissions: no PUBLIC executable privileged business functions.
revoke all on all functions in schema joumble from public;

grant execute on function joumble.profile(),joumble.listing(),joumble.command(text,jsonb,uuid) to authenticated;

grant execute on function joumble.snapshot(text,boolean) to anon,authenticated;

create or replace function public.joumble_profile() returns jsonb language sql security invoker set search_path='' as $$select joumble.profile()$$;

create or replace function public.joumble_list() returns jsonb language sql security invoker set search_path='' as $$select joumble.listing()$$;

create or replace function public.joumble_snapshot(p_key text) returns jsonb language sql security invoker set search_path='' as $$select joumble.snapshot(p_key,false)$$;

create or replace function public.joumble_projection(p_key text) returns jsonb language sql security invoker set search_path='' as $$select joumble.snapshot(p_key,true)$$;

create or replace function public.joumble_command(p_action text,p_payload jsonb,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$select joumble.command(p_action,p_payload,p_request_id)$$;

revoke all on function public.joumble_profile(),public.joumble_list(),public.joumble_snapshot(text),public.joumble_projection(text),public.joumble_command(text,jsonb,uuid) from public;

grant execute on function public.joumble_profile(),public.joumble_list(),public.joumble_snapshot(text),public.joumble_command(text,jsonb,uuid) to authenticated;

grant execute on function public.joumble_projection(text) to anon,authenticated;

