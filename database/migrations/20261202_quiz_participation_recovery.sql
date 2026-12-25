-- Additive upgrade after 20261102_quiz_partitioned.sql. Preserve seat IDs and answer history.
create or replace function joumble.quiz_partitioned_write_game(p_game jsonb,p_new boolean) returns void
language plpgsql security definer set search_path='' as $$
declare gid uuid:=(p_game->>'id')::uuid; incoming_header jsonb:=p_game-array['content','players'];
begin
 if jsonb_typeof(p_game->'content') is distinct from 'object' or jsonb_typeof(p_game->'players') is distinct from 'array' then raise exception 'invalid_scope';end if;
 if exists(select 1 from jsonb_array_elements(p_game->'players') p where jsonb_typeof(p->'answers') is distinct from 'object') then raise exception 'invalid_scope';end if;
 if (select count(distinct p->>'id') from jsonb_array_elements(p_game->'players') p)<>jsonb_array_length(p_game->'players') then raise exception 'invalid_scope';end if;
 -- Existing seats cannot be dropped or reassigned without a new transfer event.
 if exists(
  select 1 from joumble.quiz_partitioned_players old
  left join lateral (
   select participant from jsonb_array_elements(p_game->'players') participant
   where participant->>'id'=old.id::text
  ) incoming on true
  where old.game_id=gid and (
   incoming.participant is null or (
    incoming.participant->>'actorId' is distinct from old.actor_id::text
    and not exists(
     select 1
     from jsonb_array_elements(coalesce(p_game->'participationTransfers','[]'::jsonb))
       with ordinality transfer(event,position)
     where transfer.position > coalesce((
       select jsonb_array_length(body->'participationTransfers')
       from joumble.quiz_partitioned_games where id=gid
     ),0)
     and transfer.event->>'participantId'=old.id::text
     and transfer.event->>'from'=old.actor_id::text
     and transfer.event->>'to'=incoming.participant->>'actorId'
     and jsonb_typeof(transfer.event->'at')='number'
     and transfer.event->>'recordedBy' is not null
    )
   )
  )
 ) then raise exception 'invalid_scope';end if;
 if not p_new and exists(
  select 1
  from joumble.quiz_partitioned_games old
  cross join lateral jsonb_array_elements(coalesce(old.body->'participationTransfers','[]'::jsonb))
    with ordinality transfer(event,position)
  where old.id=gid and transfer.event is distinct from
    (p_game->'participationTransfers'->(transfer.position::integer-1))
 ) then raise exception 'invalid_scope';end if;
 if p_new then
  if exists(select 1 from joumble.quiz_partitioned_games where id=gid or code=p_game->>'code') then raise exception 'conflict_code';end if;
  insert into joumble.quiz_partitioned_games(id,workspace_id,activity_id,code,ordinal,body)
   values(gid,(p_game->>'workspaceId')::uuid,(p_game->>'activityId')::uuid,p_game->>'code',(select coalesce(max(ordinal),0)+1 from joumble.quiz_partitioned_games),incoming_header);
  insert into joumble.quiz_partitioned_content(game_id,body) values(gid,p_game->'content');
 else
  update joumble.quiz_partitioned_games set body=incoming_header where id=gid and body is distinct from incoming_header;
  update joumble.quiz_partitioned_content set body=p_game->'content' where game_id=gid and body is distinct from p_game->'content';
 end if;
 with incoming as (
  select (p->>'id')::uuid id,(p->>'actorId')::uuid actor_id,n ordinal,p-'answers' body from jsonb_array_elements(p_game->'players') with ordinality x(p,n)
 ), changed as (
  select i.* from incoming i left join joumble.quiz_partitioned_players old on old.game_id=gid and old.id=i.id
  where old.id is null or old.body is distinct from i.body or old.ordinal is distinct from i.ordinal
 ) insert into joumble.quiz_partitioned_players(game_id,id,actor_id,ordinal,body)
  select gid,id,actor_id,ordinal,body from changed
  on conflict(game_id,id) do update set actor_id=excluded.actor_id,ordinal=excluded.ordinal,body=excluded.body;

 if exists(
  with incoming as (select (p->>'id')::uuid player_id,a.key question_id from jsonb_array_elements(p_game->'players') p cross join lateral jsonb_each(p->'answers') a)
  select 1 from joumble.quiz_partitioned_answers old left join incoming i on i.player_id=old.player_id and i.question_id=old.question_id where old.game_id=gid and i.player_id is null
 ) then raise exception 'invalid_scope';end if;
 with incoming as (
  select (p->>'id')::uuid player_id,a.key question_id,a.value body from jsonb_array_elements(p_game->'players') p cross join lateral jsonb_each(p->'answers') a
 ), changed as (
  select i.* from incoming i left join joumble.quiz_partitioned_answers old on old.game_id=gid and old.player_id=i.player_id and old.question_id=i.question_id
  where old.player_id is null or old.body is distinct from i.body
 ) insert into joumble.quiz_partitioned_answers(game_id,player_id,question_id,body)
  select gid,player_id,question_id,body from changed
  on conflict(game_id,player_id,question_id) do update set body=excluded.body;
end$$;

