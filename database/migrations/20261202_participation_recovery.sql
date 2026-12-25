-- Participant recovery for reviewed challenges. Existing duplicate names are preserved.
alter table joumble.participants
 add column if not exists return_code text,
 add column if not exists last_seen_at timestamptz,
 add column if not exists merged_into uuid references joumble.participants(id),
 add column if not exists attempts_since timestamptz,
 add column if not exists attempts_count integer not null default 0;
alter table joumble.submissions add column if not exists hidden_by_merge boolean not null default false;

create or replace function joumble.participation_name(p_name text) returns text
language sql immutable strict set search_path='' as $$
 select regexp_replace(lower(normalize(p_name, NFKD)), '[[:space:]̀-ͯ]+', '', 'g')
$$;
create index if not exists joumble_participant_name_in_game
 on joumble.participants(session_id,joumble.participation_name(name)) where merged_into is null;

create table if not exists joumble.participation_requests(
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references joumble.sessions(id),
 participant_id uuid not null references joumble.participants(id),
 requester uuid not null references joumble.identities(id),
 created_at timestamptz not null default clock_timestamp(),
 status text not null default 'pending' check(status in('pending','approved','refused','cancelled')),
 decided_by uuid references joumble.identities(id)
);
create index if not exists joumble_participation_requests_session on joumble.participation_requests(session_id);
create table if not exists joumble.participation_transfers(
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references joumble.sessions(id),
 participant_id uuid not null references joumble.participants(id),
 old_actor uuid references joumble.identities(id),
 new_actor uuid not null references joumble.identities(id),
 authorized_by uuid not null references joumble.identities(id),
 transferred_at timestamptz not null default clock_timestamp()
);
create index if not exists joumble_participation_transfers_session on joumble.participation_transfers(session_id,old_actor);
create table if not exists joumble.participation_merges(
 id uuid primary key default gen_random_uuid(),
 session_id uuid not null references joumble.sessions(id),
 keeper uuid not null references joumble.participants(id),
 removed uuid not null references joumble.participants(id),
 submissions_before jsonb not null,
 submissions_after jsonb not null,
 actor uuid not null references joumble.identities(id),
 created_at timestamptz not null default clock_timestamp(),
 undone_at timestamptz
);
alter table joumble.participation_merges add column if not exists undone_by uuid references joumble.identities(id);
alter table joumble.participation_merges add column if not exists removed_left_at timestamptz;
alter table joumble.participation_merges add column if not exists ranking_before jsonb;
alter table joumble.participation_merges add column if not exists ranking_before_undo jsonb;
create index if not exists joumble_participation_merges_session on joumble.participation_merges(session_id);
alter table joumble.participation_requests enable row level security;
alter table joumble.participation_transfers enable row level security;
alter table joumble.participation_merges enable row level security;

create or replace function joumble.new_return_code() returns text
language sql volatile set search_path='' as $$
 select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ',
   (get_byte(random_bytes.value,byte.position) & 31)+1,1),'' order by byte.position)
 from (select uuid_send(gen_random_uuid()) as value) random_bytes
 cross join unnest(array[0,1,2,3,4,5,9,10]) byte(position)
$$;

create or replace function joumble.guard_participation_name() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from joumble.sessions where id=new.session_id for update;
 if joumble.participation_name(new.name)='' then raise exception 'invalid_name'; end if;
 if exists(select 1 from joumble.participants p
   where p.session_id=new.session_id and p.id<>new.id and p.merged_into is null and (new.user_id is null or p.user_id is distinct from new.user_id)
   and joumble.participation_name(p.name)=joumble.participation_name(new.name))
 then raise exception 'conflict_participant_name'; end if;
 return new;
end $$;
drop trigger if exists joumble_guard_participation_name on joumble.participants;
create trigger joumble_guard_participation_name before insert or update of name
 on joumble.participants for each row execute function joumble.guard_participation_name();

create or replace view joumble.scores with(security_invoker=true) as
 with eligible as (
   select u.id,row_number() over(partition by u.session_id,u.task_id order by u.receipt_seq) as place
   from joumble.submissions u
   join joumble.tasks t on t.id=u.task_id and t.session_id=u.session_id
   join joumble.participants p on p.id=u.participant_id
   where u.status='accepted' and u.base_points=t.points and not u.hidden_by_merge and p.merged_into is null
 ), totals as (
   select p.id,p.session_id,p.name,p.joined_at,coalesce(p.legacy_score,coalesce(
     sum(case when u.status='accepted' then u.base_points +
       case when s.speed_bonus and e.place<=3 then 4-e.place::integer else 0 end
       else 0 end),0)::integer) as score
   from joumble.participants p join joumble.sessions s on s.id=p.session_id
   left join joumble.submissions u on u.participant_id=p.id and not u.hidden_by_merge
   left join eligible e on e.id=u.id
   where p.merged_into is null group by p.id,s.speed_bonus
 )
 select id,session_id,name,score,rank() over(partition by session_id order by score desc)::integer as rank,joined_at from totals;

create or replace function joumble.transfer_participation(p_target uuid,p_next uuid,p_author uuid)
returns void language plpgsql security definer set search_path='' as $$
declare p joumble.participants;
begin
 select * into strict p from joumble.participants where id=p_target;
 if exists(select 1 from joumble.participants where session_id=p.session_id and user_id=p_next)
 then raise exception 'conflict_participant'; end if;
 if p.left_at is not null and exists (
   select 1 from joumble.sessions s where s.id=p.session_id and joumble.effective_state(s) in ('lobby','running')
   and (select count(*) from joumble.participants x where x.session_id=s.id and x.left_at is null and x.merged_into is null)>=s.capacity
 ) then raise exception 'full'; end if;
 insert into joumble.participation_transfers(session_id,participant_id,old_actor,new_actor,authorized_by)
 values(p.session_id,p.id,p.user_id,p_next,p_author);
 update joumble.participants set user_id=p_next,left_at=null,last_seen_at=clock_timestamp(),
   return_code=joumble.new_return_code(),attempts_since=null,attempts_count=0 where id=p.id;
 update joumble.participation_requests
 set status=case when requester=p_next then 'approved' else 'cancelled' end,decided_by=p_author
 where participant_id=p.id and status='pending';
 update joumble.sessions set revision=revision+1 where id=p.session_id;
end $$;

create or replace function joumble.participation_submissions(p_keep uuid,p_remove uuid) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(u) order by u.id),'[]'::jsonb)
 from joumble.submissions u where u.participant_id in(p_keep,p_remove)
$$;

create or replace function joumble.participation_winners(p_keep uuid,p_remove uuid)
returns setof joumble.submissions language sql stable set search_path='' as $$
 select distinct on(task_id) u.* from joumble.submissions u
 where participant_id in(p_keep,p_remove) and status<>'refused' and not hidden_by_merge
 order by task_id,(status='accepted') desc,base_points desc nulls last,receipt_seq
$$;

create or replace function joumble.participation_command(p_action text,p_payload jsonb,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
<<participation>>
declare
 actor uuid:=joumble.actor_id();
 s joumble.sessions;
 p joumble.participants;
 target joumble.participants;
 requests joumble.participation_requests;
 merge joumble.participation_merges;
 receipt joumble.requests;
 result jsonb;
 prior jsonb;
 prior_ranking jsonb;
 winners uuid[];
 target_count integer;
 owner boolean;
 now_at timestamptz:=clock_timestamp();
 action_name text;
begin
 if actor is null then raise exception 'unauthenticated'; end if;
 if p_action='join' then
   select * into s from joumble.sessions where code=upper(p_payload->>'code') for update;
 else
   select * into s from joumble.sessions where id=(p_payload->>'sessionId')::uuid for update;
 end if;
 if not found or s.archived_at is not null then raise exception 'not_found'; end if;
 if s.state='draft' or (s.state='finished' and p_action not in(
   'preview_participant_merge','merge_participants','undo_participant_merge'
 )) then raise exception 'closed'; end if;
 owner:=s.owner_id=actor and exists(select 1 from joumble.organizers where user_id=actor and active);
 select * into p from joumble.participants where session_id=s.id and user_id=actor;

 if p_action='join' then
   if p.merged_into is not null then raise exception 'forbidden'; end if;
   if p.id is null then
     action_name:=joumble.participation_name(trim(p_payload->>'name'));
     if action_name is null or action_name='' or length(trim(p_payload->>'name'))>50 then raise exception 'invalid_name'; end if;
     select * into target from joumble.participants where session_id=s.id and merged_into is null
       and joumble.participation_name(name)=action_name order by joined_at,id limit 1;
     if target.id is not null then
       return jsonb_build_object('sessionId',s.id,'recovery',jsonb_build_object('state','name_taken','name',target.name));
     end if;
   end if;
   result:=joumble.command(p_action,p_payload,p_request_id);
   if not exists(select 1 from joumble.participants
     where session_id=s.id and user_id=actor and id=(result->>'participantId')::uuid)
   then raise exception 'forbidden'; end if;
   update joumble.participants set return_code=coalesce(return_code,joumble.new_return_code()),
     last_seen_at=now_at where session_id=s.id and user_id=actor;
   return result;
 end if;
 if p_action='participant_presence' then
   if p.id is null or p.merged_into is not null or p.left_at is not null then raise exception 'forbidden'; end if;
   update joumble.participants set return_code=coalesce(return_code,joumble.new_return_code()),last_seen_at=now_at
   where id=p.id and (last_seen_at is null or last_seen_at < now_at - interval '8 seconds' or return_code is null);
   return jsonb_build_object('sessionId',s.id);
 end if;
 if p_action in('request_participation','recover_participation','cancel_participation_request') then
   if p.merged_into is not null then raise exception 'forbidden'; end if;
   if p.id is not null then
     return jsonb_build_object('sessionId',s.id,'participantId',p.id,'recovery',jsonb_build_object('state','approved'));
   end if;
   if p_payload ? 'requestId' then
     select * into requests from joumble.participation_requests
       where id=(p_payload->>'requestId')::uuid and session_id=s.id and requester=actor;
     if not found then raise exception 'not_found'; end if;
     if p_action='cancel_participation_request' and requests.status='pending' then
       update joumble.participation_requests set status='cancelled',decided_by=actor
       where id=requests.id returning * into requests;
       update joumble.sessions set revision=revision+1 where id=s.id;
     end if;
     return jsonb_build_object('sessionId',s.id,'recovery',jsonb_build_object('state',requests.status,'requestId',requests.id));
   end if;
   action_name:=joumble.participation_name(p_payload->>'name');
   if action_name is null or action_name='' or length(action_name)>160 then raise exception 'invalid_name'; end if;
   select count(*) into target_count from joumble.participants where session_id=s.id and merged_into is null and joumble.participation_name(name)=action_name;
   if target_count=0 then raise exception 'not_found'; end if;
   if p_action='recover_participation' then
     if coalesce(length(p_payload->>'returnCode'),0)>32 then raise exception 'invalid_payload'; end if;
     with attempted as (
       update joumble.participants set
         attempts_count=case when attempts_since is null or attempts_since <= now_at - interval '15 minutes' then 1 else attempts_count+1 end,
         attempts_since=case when attempts_since is null or attempts_since <= now_at - interval '15 minutes' then now_at else attempts_since end
       where session_id=s.id and merged_into is null and joumble.participation_name(name)=action_name
         and (attempts_since is null or attempts_since <= now_at - interval '15 minutes' or attempts_count<5)
       returning *
     ) select count(*),(array_agg(id) filter(where return_code=upper(trim(p_payload->>'returnCode'))))[1]
       into target_count,target.id from attempted;
     if target_count=0 then return jsonb_build_object('recovery',jsonb_build_object('state','rate_limited')); end if;
     if target.id is null then return jsonb_build_object('recovery',jsonb_build_object('state','invalid_code')); end if;
     perform joumble.transfer_participation(target.id,actor,actor);
     return jsonb_build_object('sessionId',s.id,'participantId',target.id,'recovery',jsonb_build_object('state','approved'));
   end if;
   if p_action<>'request_participation' then raise exception 'invalid_payload'; end if;
   if target_count<>1 then raise exception 'conflict_participant_ambiguous'; end if;
   select * into requests from joumble.participation_requests where session_id=s.id and requester=actor and status='pending' order by created_at desc limit 1;
   if requests.id is null then
     select * into strict target from joumble.participants where session_id=s.id and merged_into is null and joumble.participation_name(name)=action_name;
     if (select count(*) from joumble.participation_requests where session_id=s.id and requester=actor and created_at > now_at - interval '15 minutes')>=3
       or (select count(*) from joumble.participation_requests where participant_id=target.id and created_at > now_at - interval '15 minutes')>=12
     then return jsonb_build_object('recovery',jsonb_build_object('state','rate_limited')); end if;
     insert into joumble.participation_requests(session_id,participant_id,requester) values(s.id,target.id,actor) returning * into requests;
     update joumble.sessions set revision=revision+1 where id=s.id;
   end if;
   return jsonb_build_object('sessionId',s.id,'recovery',jsonb_build_object('state',requests.status,'requestId',requests.id));
 end if;
 if not owner then raise exception 'forbidden'; end if;
 if p_action='resolve_participation_request' then
   select * into requests from joumble.participation_requests where id=(p_payload->>'requestId')::uuid and session_id=s.id;
   if not found then raise exception 'not_found'; end if;
   if requests.status<>'pending' then raise exception 'invalid_state'; end if;
   if jsonb_typeof(p_payload->'approve') is distinct from 'boolean' then raise exception 'invalid_payload'; end if;
   select * into target from joumble.participants where id=requests.participant_id and merged_into is null;
   if not found then raise exception 'not_found'; end if;
   if (p_payload->>'approve')::boolean then
     if target.left_at is null and target.last_seen_at > now_at - interval '25 seconds'
       and coalesce(p_payload->>'confirmActive','false')<>'true' then raise exception 'conflict_participant_active'; end if;
     perform joumble.transfer_participation(target.id,requests.requester,actor);
   else
     update joumble.participation_requests set status='refused',decided_by=actor where id=requests.id;
     update joumble.sessions set revision=revision+1 where id=s.id;
   end if;
   return jsonb_build_object('sessionId',s.id);
 end if;
 if p_action in('merge_participants','undo_participant_merge') then
   if p_request_id is null then raise exception 'invalid_payload'; end if;
   insert into joumble.requests(actor_id,id,action,payload)
   values(actor,p_request_id,p_action,p_payload) on conflict do nothing;
   select * into strict receipt from joumble.requests where actor_id=actor and id=p_request_id for update;
   if receipt.action<>p_action or receipt.payload<>p_payload then raise exception 'conflict_request'; end if;
   if receipt.response is not null then return receipt.response; end if;
   if s.state='finished' then
     prior_ranking:=joumble.snapshot(s.id::text,true)->'leaderboard';
   end if;
   result:=jsonb_build_object('sessionId',s.id,'revision',s.revision+1);
 end if;
 if p_action='undo_participant_merge' then
   select * into merge from joumble.participation_merges where session_id=s.id and undone_at is null
   order by created_at desc,id limit 1;
   if merge.id is distinct from (p_payload->>'mergeId')::uuid or merge.id is null then raise exception 'not_found'; end if;
   if joumble.participation_submissions(merge.keeper,merge.removed)<>merge.submissions_after
     or not exists(select 1 from joumble.participants where id=merge.removed and merged_into=merge.keeper)
     or not exists(select 1 from joumble.participants where id=merge.keeper and merged_into is null)
   then raise exception 'conflict_participant'; end if;
   if s.state<>'finished' and merge.removed_left_at is null and (select count(*) from joumble.participants
     where session_id=s.id and left_at is null and merged_into is null)>=s.capacity
   then raise exception 'conflict_participant'; end if;
   -- Retire moved items first, so the ordinary open-attempt constraint also protects restoration.
   update joumble.submissions set status='refused' where id in(select (x->>'id')::uuid from jsonb_array_elements(merge.submissions_before) x);
   update joumble.submissions u set participant_id=old.participant_id,status=old.status,hidden_by_merge=old.hidden_by_merge
   from jsonb_populate_recordset(null::joumble.submissions,merge.submissions_before) old where u.id=old.id;
   update joumble.participants set merged_into=null,left_at=merge.removed_left_at where id=merge.removed;
   update joumble.participation_merges set undone_at=now_at,undone_by=participation.actor,
     ranking_before_undo=prior_ranking where id=merge.id;
   update joumble.sessions set revision=revision+1 where id=s.id;
   update joumble.requests set response=result where actor_id=actor and id=p_request_id;
   return result;
 end if;
 select * into p from joumble.participants where id=(p_payload->>'keepId')::uuid and session_id=s.id and merged_into is null;
 select * into target from joumble.participants where id=(p_payload->>'removeId')::uuid and session_id=s.id and merged_into is null;
 if p.id is null or target.id is null or p.id=target.id or p.legacy_score is not null or target.legacy_score is not null
 then raise exception 'invalid_payload'; end if;
 if p_action='preview_participant_merge' then
   return jsonb_build_object('sessionId',s.id,'mergePreview',jsonb_build_object(
     'keepId',p.id,'removeId',target.id,'token',concat_ws(':',p.id,target.id,s.revision),
     'retained',coalesce((select jsonb_agg(jsonb_build_object('label',t.title,'points',coalesce(u.base_points,0)) order by t.position)
       from joumble.participation_winners(p.id,target.id) u
       join joumble.tasks t on t.session_id=s.id and t.id=u.task_id where u.status='accepted'),'[]'::jsonb)));
 end if;
 if p_action<>'merge_participants' then raise exception 'invalid_action'; end if;
 if p_payload->>'token' is distinct from concat_ws(':',p.id,target.id,s.revision) then raise exception 'conflict_participant'; end if;
 prior:=joumble.participation_submissions(p.id,target.id);
 select coalesce(array_agg(id),array[]::uuid[]) into winners from joumble.participation_winners(p.id,target.id);
 update joumble.submissions set status='refused',hidden_by_merge=true
   where participant_id in(p.id,target.id) and status<>'refused' and not(id=any(winners));
 update joumble.submissions set participant_id=p.id where id=any(winners) and participant_id=target.id;
 update joumble.participants set merged_into=p.id,left_at=coalesce(left_at,now_at) where id=target.id;
 update joumble.participation_requests set status='cancelled',decided_by=actor where participant_id=target.id and status='pending';
 insert into joumble.participation_merges(session_id,keeper,removed,submissions_before,submissions_after,actor,removed_left_at,ranking_before)
   values(s.id,p.id,target.id,prior,joumble.participation_submissions(p.id,target.id),actor,target.left_at,prior_ranking);
 update joumble.sessions set revision=revision+1 where id=s.id;
 update joumble.requests set response=result where actor_id=actor and id=p_request_id;
 return result;
end $$;

create or replace function public.joumble_command(p_action text,p_payload jsonb,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid;
 participant joumble.participants;
 actor uuid:=joumble.actor_id();
begin
 if p_action in('join','participant_presence','recover_participation','request_participation',
   'cancel_participation_request','resolve_participation_request','preview_participant_merge',
   'merge_participants','undo_participant_merge')
 then return joumble.participation_command(p_action,p_payload,p_request_id); end if;
 if p_action in('submit','leave') then
   sid:=(p_payload->>'sessionId')::uuid;
   perform 1 from joumble.sessions where id=sid for update;
   select * into participant from joumble.participants where session_id=sid and user_id=actor;
   if participant.merged_into is not null
     or ((participant.id is null or (p_payload->>'participantId') is distinct from participant.id::text)
       and (p_payload ? 'participantId' or exists(
         select 1 from joumble.participation_transfers where session_id=sid and old_actor=actor
       )))
   then raise exception 'forbidden'; end if;
 end if;
 return joumble.command(p_action,p_payload,p_request_id);
end $$;

create or replace function public.joumble_snapshot(p_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
 s uuid;
 p joumble.participants;
 actor uuid:=joumble.actor_id();
begin
 result:=joumble.snapshot(p_key,false);
 s:=(result#>>'{session,id}')::uuid;
 if result ? 'participant' then
   select * into strict p from joumble.participants where id=(result#>>'{participant,id}')::uuid;
   if p.merged_into is not null then raise exception 'forbidden'; end if;
   if p.return_code is not null then
     result:=jsonb_set(result,'{participant,returnCode}',to_jsonb(p.return_code));
   end if;
   result:=jsonb_set(result,'{participant,submissions}',coalesce((
     select jsonb_agg(j.value order by j.ordinality) from jsonb_array_elements(result#>'{participant,submissions}') with ordinality j
     join joumble.submissions u on u.id=(j.value->>'id')::uuid where not u.hidden_by_merge
   ),'[]'::jsonb));
 end if;
 if result ? 'reviews' then
   result:=jsonb_set(result,'{reviews}',coalesce((
     select jsonb_agg(j.value order by j.ordinality) from jsonb_array_elements(result->'reviews') with ordinality j
     join joumble.submissions u on u.id=(j.value->>'id')::uuid
     join joumble.participants x on x.id=u.participant_id where not u.hidden_by_merge and x.merged_into is null
   ),'[]'::jsonb));
   result:=result || jsonb_build_object(
     'participants',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,
       'lastSeenAt',x.last_seen_at,'connected',x.left_at is null and coalesce(x.last_seen_at > clock_timestamp() - interval '25 seconds',false)) order by x.joined_at,x.id)
       from joumble.participants x where session_id=s and merged_into is null),'[]'::jsonb),
     'participationRequests',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'participantId',x.id,'name',x.name,
       'score',sc.score,'lastSeenAt',x.last_seen_at,'connected',x.left_at is null and coalesce(x.last_seen_at > clock_timestamp() - interval '25 seconds',false)) order by q.created_at,q.id)
       from joumble.participation_requests q join joumble.participants x on x.id=q.participant_id
       join joumble.scores sc on sc.id=x.id where q.session_id=s and q.status='pending'
       and result#>>'{session,state}'<>'finished'),'[]'::jsonb),
     'latestMergeId',(select id from joumble.participation_merges where session_id=s and undone_at is null order by created_at desc,id limit 1)
   );
 end if;
 return result;
end $$;

create or replace function public.joumble_projection(p_key text)
returns jsonb language sql security definer set search_path='' as $$select joumble.snapshot(p_key,true)$$;

revoke all on function joumble.participation_command(text,jsonb,uuid),
 joumble.participation_submissions(uuid,uuid),joumble.participation_winners(uuid,uuid),
 joumble.transfer_participation(uuid,uuid,uuid),joumble.new_return_code(),joumble.guard_participation_name()
 from public;

revoke execute on function joumble.command(text,jsonb,uuid),joumble.snapshot(text,boolean) from joumble_actor,joumble_guest;
