-- Participant avatars for reviewed challenges, same values as the quiz (shared/quiz.ts).
-- Runs after 20261202_participation_recovery.sql. This file now owns public.joumble_command,
-- public.joumble_snapshot and public.joumble_projection: later changes to them belong here or after.
alter table joumble.participants add column if not exists avatar jsonb;

create or replace function joumble.valid_avatar(p jsonb) returns boolean
language sql immutable set search_path='' as $$
 select jsonb_typeof(p)='object'
  and p->>'emoji' in('fox','bear','panda','koala','lion','tiger','frog','owl','octopus','unicorn','whale','turtle')
  and p->>'color' in('sun','coral','sky','mint','violet','rose')
$$;
do $$ begin
 if not exists(select 1 from pg_constraint where conname='joumble_participant_avatar_valid') then
  alter table joumble.participants add constraint joumble_participant_avatar_valid
   check(avatar is null or joumble.valid_avatar(avatar));
 end if;
end $$;

create or replace function joumble.avatar_list(p_list jsonb,p_key text,p_avatars jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select case when jsonb_typeof(p_list) is distinct from 'array' then p_list else coalesce((
  select jsonb_agg(case when p_avatars ? (x->>p_key) then x||jsonb_build_object('avatar',p_avatars->(x->>p_key)) else x end order by n)
  from jsonb_array_elements(p_list) with ordinality e(x,n)),'[]'::jsonb) end
$$;

create or replace function joumble.with_avatars(p_result jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r jsonb:=p_result;
 sid uuid:=(p_result#>>'{session,id}')::uuid;
 avatars jsonb;
begin
 if sid is null then return r; end if;
 select coalesce(jsonb_object_agg(id::text,avatar),'{}'::jsonb) into avatars
 from joumble.participants where session_id=sid and avatar is not null;
 if avatars='{}'::jsonb then return r; end if;
 if r ? 'leaderboard' then r:=jsonb_set(r,'{leaderboard}',joumble.avatar_list(r->'leaderboard','id',avatars)); end if;
 if r ? 'participants' then r:=jsonb_set(r,'{participants}',joumble.avatar_list(r->'participants','id',avatars)); end if;
 if r ? 'reviews' then r:=jsonb_set(r,'{reviews}',joumble.avatar_list(r->'reviews','participantId',avatars)); end if;
 if r ? 'participationRequests' then
  r:=jsonb_set(r,'{participationRequests}',joumble.avatar_list(r->'participationRequests','participantId',avatars));
 end if;
 if r ? 'participant' and avatars ? (r#>>'{participant,id}') then
  r:=jsonb_set(r,'{participant,avatar}',avatars->(r#>>'{participant,id}'));
 end if;
 return r;
end $$;

create or replace function public.joumble_command(p_action text,p_payload jsonb,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare sid uuid;
 participant joumble.participants;
 actor uuid:=joumble.actor_id();
 result jsonb;
begin
 if p_action='join' then
   if p_payload ? 'avatar' and not joumble.valid_avatar(p_payload->'avatar') then raise exception 'invalid_avatar'; end if;
   result:=joumble.participation_command(p_action,p_payload,p_request_id);
   if p_payload ? 'avatar' and result ? 'participantId' then
     update joumble.participants
     set avatar=jsonb_build_object('emoji',p_payload#>>'{avatar,emoji}','color',p_payload#>>'{avatar,color}')
     where id=(result->>'participantId')::uuid and user_id=actor and avatar is null;
   end if;
   return result;
 end if;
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
 return joumble.with_avatars(result);
end $$;

create or replace function public.joumble_projection(p_key text)
returns jsonb language sql security definer set search_path='' as $$select joumble.with_avatars(joumble.snapshot(p_key,true))$$;

revoke all on function joumble.with_avatars(jsonb),joumble.avatar_list(jsonb,text,jsonb) from public;
