-- Organizer workspace: drafts, permanent deletion of archived activities, preferences,
-- accounts added by the administrator, and the activity journal.
-- Additive. Apply after 20261203_participant_avatar.sql and 20261203_accounts_admin.sql.

create table if not exists joumble.organizer_settings(
 user_id uuid primary key references joumble.identities(id),
 notify_email text check(notify_email is null or length(notify_email) between 3 and 254),
 notify_requests boolean not null default true,
 updated_at timestamptz not null default clock_timestamp());

-- An address the administrator opened in advance. The account behind it becomes an
-- organizer the first time it signs in with that verified address.
create table if not exists joumble.account_invites(
 email text primary key check(length(email) between 3 and 254),
 name text not null check(length(name) between 1 and 80),
 organisation text not null default '' check(length(organisation)<=120),
 created_by uuid not null references joumble.identities(id),
 created_at timestamptz not null default clock_timestamp(),
 claimed_by uuid references joumble.identities(id),
 claimed_at timestamptz);

create table if not exists joumble.activity_drafts(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references joumble.identities(id),
 kind text not null check(kind in ('challenge','quiz')),
 activity_id uuid,
 title text not null default '' check(length(title)<=200),
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp());
create index if not exists activity_drafts_owner on joumble.activity_drafts(owner_id,updated_at desc);

alter table joumble.organizer_settings enable row level security;
alter table joumble.account_invites enable row level security;
alter table joumble.activity_drafts enable row level security;
revoke all on joumble.organizer_settings,joumble.account_invites,joumble.activity_drafts from public,joumble_guest,joumble_actor,joumble_runtime;

-- Listing now carries the creation date used by the activity table.
create or replace function joumble.listing() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from joumble.organizers where user_id=joumble.actor_id() and active) then raise exception 'forbidden';
 end if;
 return jsonb_build_object('activities',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'description',a.description,'config',a.config,'archivedAt',a.archived_at,'createdAt',a.created_at) order by a.created_at desc) from joumble.activities a where a.owner_id=joumble.actor_id()),'[]'::jsonb),'sessions',coalesce((select jsonb_agg(joumble.session_json(s)||jsonb_build_object('activityId',s.activity_id,'createdAt',s.created_at) order by s.created_at desc) from joumble.sessions s where s.owner_id=joumble.actor_id()),'[]'::jsonb));
end $$;

-- Removes challenge games and everything recorded in them. Callers check ownership.
create or replace function joumble.purge_sessions(p_ids uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if p_ids is null or cardinality(p_ids)=0 then return 0;end if;
 delete from joumble.evaluations where submission_id in (select id from joumble.submissions where session_id=any(p_ids));
 delete from joumble.participation_merges where session_id=any(p_ids);
 delete from joumble.participation_transfers where session_id=any(p_ids);
 delete from joumble.participation_requests where session_id=any(p_ids);
 delete from joumble.submissions where session_id=any(p_ids);
 update joumble.participants set merged_into=null where session_id=any(p_ids) and merged_into is not null;
 delete from joumble.participants where session_id=any(p_ids);
 delete from joumble.tasks where session_id=any(p_ids);
 delete from joumble.sessions where id=any(p_ids);
 get diagnostics n=row_count;
 return n;
end$$;

-- Quiz storage is read only where the partitioned tables exist.
create or replace function joumble.owned_quiz_count(p_user uuid) returns integer language plpgsql stable security definer set search_path='' as $$
declare n integer;
begin
 if to_regclass('joumble.quiz_partitioned_activities') is null then return 0;end if;
 execute 'select count(*) from joumble.quiz_partitioned_activities qa join joumble.quiz_workspaces w on w.id=qa.workspace_id where w.owner_id=$1' into n using p_user;
 return n;
end$$;

create or replace function joumble.organizer_journal(p_actor uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare events jsonb; quiz jsonb:='[]'::jsonb;
begin
 select coalesce(jsonb_agg(x),'[]'::jsonb) into events from (
  select jsonb_build_object('kind','challenge','event','created','title',a.title,'id',a.id,'at',a.created_at) x from joumble.activities a where a.owner_id=p_actor and a.created_at is not null
  union all select jsonb_build_object('kind','challenge','event','archived','title',a.title,'id',a.id,'at',a.archived_at) from joumble.activities a where a.owner_id=p_actor and a.archived_at is not null
  union all select jsonb_build_object('kind','challenge-game','event','created','title',s.title,'id',s.code,'at',s.created_at) from joumble.sessions s where s.owner_id=p_actor and s.created_at is not null
  union all select jsonb_build_object('kind','challenge-game','event','started','title',s.title,'id',s.code,'at',s.started_at) from joumble.sessions s where s.owner_id=p_actor and s.started_at is not null
  union all select jsonb_build_object('kind','challenge-game','event','finished','title',s.title,'id',s.code,'at',least(s.ends_at,clock_timestamp())) from joumble.sessions s where s.owner_id=p_actor and s.state='finished' and s.ends_at is not null
  union all select jsonb_build_object('kind','challenge-game','event','archived','title',s.title,'id',s.code,'at',s.archived_at) from joumble.sessions s where s.owner_id=p_actor and s.archived_at is not null) e;
 if to_regclass('joumble.quiz_partitioned_games') is not null then
  execute $q$select coalesce(jsonb_agg(x),'[]'::jsonb) from (
   select jsonb_build_object('kind','quiz','event','updated','title',q.body#>>'{content,title}','id',q.id,'at',q.body->>'updatedAt') x
    from joumble.quiz_partitioned_activities q join joumble.quiz_workspaces w on w.id=q.workspace_id where w.owner_id=$1 and q.body ? 'updatedAt'
   union all select jsonb_build_object('kind','quiz-game','event',g.body->>'phase','title',g.body->>'title','id',g.code,'at',to_timestamp((g.body->>'phaseStartedAt')::double precision/1000))
    from joumble.quiz_partitioned_games g join joumble.quiz_workspaces w on w.id=g.workspace_id where w.owner_id=$1 and (g.body->>'phaseStartedAt') ~ '^[0-9.]+$') e$q$
   into quiz using p_actor;
 end if;
 return coalesce((select jsonb_agg(v order by v->>'at' desc) from (select v from jsonb_array_elements(events||quiz) v order by v->>'at' desc limit 200) recent),'[]'::jsonb);
end$$;

create or replace function joumble.workspace(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); d joumble.activity_drafts; target uuid; n integer; ws uuid; body jsonb; v_email text;
begin
 if actor is null then raise exception 'unauthenticated';end if;
 if not joumble.is_organizer_identity(actor) then raise exception 'forbidden';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid_payload';end if;
 if p_action='overview' then
  return jsonb_build_object(
   'drafts',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'kind',x.kind,'activityId',x.activity_id,'title',x.title,'payload',x.payload,'createdAt',x.created_at,'updatedAt',x.updated_at) order by x.updated_at desc) from joumble.activity_drafts x where x.owner_id=actor),'[]'::jsonb),
   'settings',(select jsonb_build_object('notifyEmail',s.notify_email,'notifyRequests',coalesce(s.notify_requests,true),'accountEmail',c.email)
     from (select actor as id) me left join joumble.organizer_settings s on s.user_id=me.id left join joumble.organizer_contacts c on c.user_id=me.id),
   'journal',joumble.organizer_journal(actor));
 elsif p_action='save_draft' then
  if p_payload->>'kind' not in ('challenge','quiz') or jsonb_typeof(p_payload->'payload') is distinct from 'object'
     or length((p_payload->'payload')::text)>200000 or length(coalesce(p_payload->>'title',''))>200 then raise exception 'invalid_payload';end if;
  if p_payload->>'activityId' is not null and p_payload->>'activityId' !~* '^[a-f0-9-]{36}$' then raise exception 'invalid_payload';end if;
  if p_payload->>'id' is not null then
   if p_payload->>'id' !~* '^[a-f0-9-]{36}$' then raise exception 'invalid_payload';end if;
   update joumble.activity_drafts set title=btrim(coalesce(p_payload->>'title','')),payload=p_payload->'payload',activity_id=(p_payload->>'activityId')::uuid,updated_at=clock_timestamp()
    where id=(p_payload->>'id')::uuid and owner_id=actor returning * into d;
  end if;
  if d.id is null then
   if (select count(*) from joumble.activity_drafts where owner_id=actor)>=100 then raise exception 'conflict_draft_limit';end if;
   insert into joumble.activity_drafts(id,owner_id,kind,activity_id,title,payload)
    values(coalesce((p_payload->>'id')::uuid,gen_random_uuid()),actor,p_payload->>'kind',(p_payload->>'activityId')::uuid,btrim(coalesce(p_payload->>'title','')),p_payload->'payload')
    on conflict(id) do nothing returning * into d;
   if d.id is null then raise exception 'forbidden';end if;
  end if;
  return jsonb_build_object('draftId',d.id,'updatedAt',d.updated_at);
 elsif p_action='delete_draft' then
  if coalesce(p_payload->>'id','') !~* '^[a-f0-9-]{36}$' then raise exception 'invalid_payload';end if;
  delete from joumble.activity_drafts where id=(p_payload->>'id')::uuid and owner_id=actor;
  return jsonb_build_object('deleted',true);
 elsif p_action='delete_activity' then
  if not exists(select 1 from joumble.organizers where user_id=actor and active) then raise exception 'forbidden';end if;
  if coalesce(p_payload->>'activityId','') !~* '^[a-f0-9-]{36}$' then raise exception 'invalid_payload';end if;
  target:=(p_payload->>'activityId')::uuid;
  perform 1 from joumble.activities where id=target and owner_id=actor for update;
  if not found then raise exception 'not_found';end if;
  -- Only an archived activity can be deleted: archiving is the reversible first step.
  if exists(select 1 from joumble.activities where id=target and archived_at is null) then raise exception 'invalid_state';end if;
  n:=joumble.purge_sessions(array(select id from joumble.sessions where activity_id=target and owner_id=actor));
  if exists(select 1 from joumble.sessions where activity_id=target) then raise exception 'forbidden';end if;
  delete from joumble.activities where id=target and owner_id=actor;
  delete from joumble.activity_drafts where owner_id=actor and activity_id=target;
  return jsonb_build_object('deleted',true,'games',n);
 elsif p_action='delete_session' then
  if not exists(select 1 from joumble.organizers where user_id=actor and active) then raise exception 'forbidden';end if;
  if coalesce(p_payload->>'sessionId','') !~* '^[a-f0-9-]{36}$' then raise exception 'invalid_payload';end if;
  target:=(p_payload->>'sessionId')::uuid;
  perform 1 from joumble.sessions where id=target and owner_id=actor and archived_at is not null for update;
  if not found then raise exception 'not_found';end if;
  n:=joumble.purge_sessions(array[target]);
  return jsonb_build_object('deleted',true);
 elsif p_action='delete_quiz' then
  if coalesce(p_payload->>'activityId','') !~* '^[a-f0-9-]{36}$' then raise exception 'invalid_payload';end if;
  target:=(p_payload->>'activityId')::uuid;
  perform 1 from joumble.quiz_partitioned_meta where id=1 for update;
  select workspace_id,q.body into ws,body from joumble.quiz_partitioned_activities q where id=target for update;
  if ws is null then raise exception 'not_found';end if;
  if not joumble.quiz_can_access(ws,'prepare') then raise exception 'forbidden';end if;
  if body->>'archivedAt' is null then raise exception 'invalid_state';end if;
  delete from joumble.quiz_partitioned_answers where game_id in (select id from joumble.quiz_partitioned_games where activity_id=target);
  delete from joumble.quiz_partitioned_players where game_id in (select id from joumble.quiz_partitioned_games where activity_id=target);
  delete from joumble.quiz_partitioned_content where game_id in (select id from joumble.quiz_partitioned_games where activity_id=target);
  delete from joumble.quiz_partitioned_games where activity_id=target;
  get diagnostics n=row_count;
  delete from joumble.quiz_partitioned_activities where id=target;
  delete from joumble.activity_drafts where owner_id=actor and activity_id=target;
  -- Session caches compare this revision before trusting what they hold.
  update joumble.quiz_partitioned_meta set revision=revision+1 where id=1;
  return jsonb_build_object('deleted',true,'games',n);
 elsif p_action='delete_quiz_game' then
  if coalesce(p_payload->>'sessionId','') !~* '^[a-f0-9-]{36}$' then raise exception 'invalid_payload';end if;
  target:=(p_payload->>'sessionId')::uuid;
  perform 1 from joumble.quiz_partitioned_meta where id=1 for update;
  select workspace_id,g.body into ws,body from joumble.quiz_partitioned_games g where id=target for update;
  if ws is null then raise exception 'not_found';end if;
  if not joumble.quiz_can_access(ws,'prepare') then raise exception 'forbidden';end if;
  if body->>'archivedAt' is null then raise exception 'invalid_state';end if;
  delete from joumble.quiz_partitioned_answers where game_id=target;
  delete from joumble.quiz_partitioned_players where game_id=target;
  delete from joumble.quiz_partitioned_content where game_id=target;
  delete from joumble.quiz_partitioned_games where id=target;
  update joumble.quiz_partitioned_meta set revision=revision+1 where id=1;
  return jsonb_build_object('deleted',true);
 elsif p_action='save_settings' then
  v_email:=nullif(lower(btrim(coalesce(p_payload->>'notifyEmail',''))),'');
  if v_email is not null and (length(v_email) not between 3 and 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$') then raise exception 'invalid_email';end if;
  if jsonb_typeof(p_payload->'notifyRequests') is distinct from 'boolean' then raise exception 'invalid_payload';end if;
  insert into joumble.organizer_settings(user_id,notify_email,notify_requests) values(actor,v_email,(p_payload->>'notifyRequests')::boolean)
   on conflict(user_id) do update set notify_email=excluded.notify_email,notify_requests=excluded.notify_requests,updated_at=clock_timestamp();
  return jsonb_build_object('settings',jsonb_build_object('notifyEmail',v_email,'notifyRequests',(p_payload->>'notifyRequests')::boolean));
 end if;
 raise exception 'invalid_action';
end$$;

-- Signing in with an address the administrator opened makes the account an organizer.
create or replace function joumble.note_organizer_contact(p_id uuid,p_email text) returns void language plpgsql security definer set search_path='' as $$
declare v_email text:=lower(btrim(coalesce(p_email,''))); inv joumble.account_invites;
begin
 if p_id is null or length(v_email) not between 3 and 254 or position('@' in v_email)<2 then return;end if;
 if not joumble.is_organizer_identity(p_id) then return;end if;
 insert into joumble.organizer_contacts(user_id,email) values(p_id,v_email)
 on conflict(user_id) do update set email=excluded.email,last_seen_at=clock_timestamp();
 select * into inv from joumble.account_invites where email=v_email and claimed_at is null for update;
 if inv.email is not null and not exists(select 1 from joumble.organizers where user_id=p_id) then
  insert into joumble.organizers(user_id) values(p_id);
  insert into joumble.account_requests(user_id,name,organisation,status,decided_at,decided_by)
   values(p_id,inv.name,inv.organisation,'approved',clock_timestamp(),inv.created_by)
   on conflict(user_id) do update set status='approved',reason='',decided_at=clock_timestamp(),decided_by=inv.created_by;
  update joumble.account_invites set claimed_by=p_id,claimed_at=clock_timestamp() where email=inv.email;
 end if;
end$$;

-- Administrators to write to about a new request: their chosen address, unless they opted out.
create or replace function joumble.admin_contacts() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(coalesce(s.notify_email,c.email)),'[]'::jsonb) from joumble.organizers x join joumble.organizer_contacts c on c.user_id=x.user_id
  left join joumble.organizer_settings s on s.user_id=x.user_id where x.active and x.role='admin' and coalesce(s.notify_requests,true)
$$;

create or replace function joumble.admin(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); r joumble.account_requests; o joumble.organizers; target uuid; v_reason text; v_before text;
 v_email text; v_name text; v_organisation text; inv joumble.account_invites; n_act integer; n_sess integer; n_quiz integer;
begin
 if actor is null then raise exception 'unauthenticated';end if;
 if not exists(select 1 from joumble.organizers where user_id=actor and active and role='admin') then raise exception 'forbidden';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid_payload';end if;
 if p_action='overview' then
  return jsonb_build_object(
   'requests',coalesce((select jsonb_agg(joumble.account_request_admin_json(q) order by q.created_at desc) from joumble.account_requests q where q.status<>'approved'),'[]'::jsonb),
   'accounts',coalesce((select jsonb_agg(jsonb_build_object('id',x.user_id,'email',c.email,'name',q.name,'organisation',q.organisation,'role',x.role,'active',x.active,
     'since',coalesce(x.created_at,q.decided_at),'lastSeenAt',c.last_seen_at,'self',x.user_id=actor,
     'activities',(select count(*) from joumble.activities a where a.owner_id=x.user_id),
     'games',(select count(*) from joumble.sessions s where s.owner_id=x.user_id),
     'quizzes',joumble.owned_quiz_count(x.user_id))
     order by (x.role='admin') desc,c.last_seen_at desc nulls last,x.user_id)
    from joumble.organizers x left join joumble.organizer_contacts c on c.user_id=x.user_id left join joumble.account_requests q on q.user_id=x.user_id),'[]'::jsonb),
   'invites',coalesce((select jsonb_agg(jsonb_build_object('email',i.email,'name',i.name,'organisation',i.organisation,'createdAt',i.created_at) order by i.created_at desc)
    from joumble.account_invites i where i.claimed_at is null),'[]'::jsonb));
 elsif p_action in ('approve','refuse') then
  if coalesce(p_payload->>'requestId','') !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then raise exception 'invalid_payload';end if;
  select * into r from joumble.account_requests where id=(p_payload->>'requestId')::uuid for update;
  if not found then raise exception 'not_found';end if;
  v_before:=r.status;
  if p_action='approve' then
   if r.status<>'approved' then
    insert into joumble.organizers(user_id) values(r.user_id) on conflict(user_id) do update set active=true;
    update joumble.account_requests set status='approved',reason='',decided_at=clock_timestamp(),decided_by=actor where id=r.id returning * into r;
   end if;
  else
   if r.status='approved' then raise exception 'invalid_state';end if;
   v_reason:=btrim(coalesce(p_payload->>'reason',''));
   if length(v_reason)>300 then raise exception 'invalid_payload';end if;
   update joumble.account_requests set status='refused',reason=v_reason,decided_at=clock_timestamp(),decided_by=actor where id=r.id returning * into r;
  end if;
  return jsonb_build_object('request',joumble.account_request_admin_json(r),'changed',r.status<>v_before);
 elsif p_action in ('suspend','restore') then
  if coalesce(p_payload->>'userId','') !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then raise exception 'invalid_payload';end if;
  target:=(p_payload->>'userId')::uuid;
  select * into o from joumble.organizers where user_id=target for update;
  if not found then raise exception 'not_found';end if;
  if o.role='admin' then raise exception 'forbidden';end if;
  update joumble.organizers set active=(p_action='restore') where user_id=target returning * into o;
  return jsonb_build_object('account',jsonb_build_object('id',o.user_id,'active',o.active));
 elsif p_action='invite' then
  v_email:=lower(btrim(coalesce(p_payload->>'email','')));
  v_name:=btrim(coalesce(p_payload->>'name',''));
  v_organisation:=btrim(coalesce(p_payload->>'organisation',''));
  if length(v_email) not between 3 and 254 or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'invalid_email';end if;
  if length(v_name) not between 1 and 80 or length(v_organisation)>120 then raise exception 'invalid_payload';end if;
  if exists(select 1 from joumble.organizer_contacts c join joumble.organizers x on x.user_id=c.user_id where c.email=v_email) then raise exception 'conflict_account';end if;
  select * into inv from joumble.account_invites where email=v_email;
  if inv.email is not null and inv.claimed_at is not null then delete from joumble.account_invites where email=v_email;end if;
  insert into joumble.account_invites(email,name,organisation,created_by) values(v_email,v_name,v_organisation,actor)
   on conflict(email) do update set name=excluded.name,organisation=excluded.organisation,created_by=excluded.created_by,created_at=clock_timestamp()
   returning * into inv;
  -- An account that already exists with that address, waiting or refused, is opened now.
  select c.user_id into target from joumble.organizer_contacts c where c.email=v_email;
  if target is not null then
   insert into joumble.organizers(user_id) values(target) on conflict(user_id) do update set active=true;
   insert into joumble.account_requests(user_id,name,organisation,status,decided_at,decided_by) values(target,v_name,v_organisation,'approved',clock_timestamp(),actor)
    on conflict(user_id) do update set status='approved',reason='',decided_at=clock_timestamp(),decided_by=actor;
   update joumble.account_invites set claimed_by=target,claimed_at=clock_timestamp() where email=v_email;
  end if;
  return jsonb_build_object('invite',jsonb_build_object('email',inv.email,'name',inv.name,'organisation',inv.organisation,'createdAt',inv.created_at),
   'opened',target is not null,'locale','fr');
 elsif p_action='cancel_invite' then
  v_email:=lower(btrim(coalesce(p_payload->>'email','')));
  delete from joumble.account_invites where email=v_email and claimed_at is null;
  return jsonb_build_object('deleted',true);
 elsif p_action='delete_account' then
  if coalesce(p_payload->>'userId','') !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then raise exception 'invalid_payload';end if;
  target:=(p_payload->>'userId')::uuid;
  select * into o from joumble.organizers where user_id=target for update;
  if not found then raise exception 'not_found';end if;
  if o.role='admin' or target=actor then raise exception 'forbidden';end if;
  select count(*) into n_act from joumble.activities where owner_id=target;
  select count(*) into n_sess from joumble.sessions where owner_id=target;
  n_quiz:=joumble.owned_quiz_count(target);
  if n_quiz>0 then raise exception 'conflict_account_quiz';end if;
  if (n_act+n_sess)>0 and coalesce((p_payload->>'withData')::boolean,false) is not true then raise exception 'conflict_account_data';end if;
  perform joumble.purge_sessions(array(select id from joumble.sessions where owner_id=target));
  delete from joumble.activities where owner_id=target;
  delete from joumble.activity_drafts where owner_id=target;
  update joumble.quiz_members set revoked_at=clock_timestamp() where user_id=target and revoked_at is null;
  delete from joumble.organizer_settings where user_id=target;
  delete from joumble.account_requests where user_id=target;
  update joumble.account_invites set claimed_by=null where claimed_by=target;
  delete from joumble.account_invites where email=(select email from joumble.organizer_contacts where user_id=target);
  delete from joumble.organizer_contacts where user_id=target;
  delete from joumble.organizers where user_id=target;
  return jsonb_build_object('deleted',true,'activities',n_act,'games',n_sess);
 end if;
 raise exception 'invalid_action';
end$$;

revoke all on function joumble.purge_sessions(uuid[]),joumble.organizer_journal(uuid),joumble.owned_quiz_count(uuid),joumble.workspace(text,jsonb) from public;
grant execute on function joumble.workspace(text,jsonb) to joumble_actor;
create or replace function public.joumble_workspace(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select joumble.workspace(p_action,p_payload)$$;
revoke all on function public.joumble_workspace(text,jsonb) from public;
grant execute on function public.joumble_workspace(text,jsonb) to joumble_actor;
