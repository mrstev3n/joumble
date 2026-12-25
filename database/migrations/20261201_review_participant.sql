-- Keep the participant association inside the existing owner-only review payload.
create or replace function joumble.snapshot(p_key text,p_public boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare s joumble.sessions;
 p joumble.participants;
 result jsonb;
 is_owner boolean;

begin
 select * into s from joumble.sessions where code=upper(p_key) or id::text=p_key;

 if not found or s.archived_at is not null then raise exception 'not_found';
end if;

 is_owner := coalesce(s.owner_id=joumble.actor_id(),false) and exists(select 1 from joumble.organizers where user_id=joumble.actor_id() and active);

 if p_public and s.state='draft' then raise exception 'not_found';
end if;

 if not p_public and joumble.actor_id() is null then raise exception 'unauthenticated';
end if;

 select * into p from joumble.participants where session_id=s.id and user_id=joumble.actor_id();

 if not p_public and not is_owner and p.id is null then raise exception 'forbidden';
end if;

 result := jsonb_build_object('serverNow',clock_timestamp(),'session',joumble.session_json(s),'leaderboard',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.name,'score',x.score,'rank',x.rank) order by x.rank,x.joined_at,x.id) from joumble.scores x where x.session_id=s.id),'[]'::jsonb));

 if not p_public and p.id is not null then
 result := result || jsonb_build_object('participant',jsonb_build_object('id',p.id,'name',p.name,'score',(select score from joumble.scores where id=p.id),'submissions',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'taskId',u.task_id,'status',u.status,'basePoints',u.base_points,'receivedAt',u.received_at,'attempt',u.attempt,'feedback',u.feedback) order by u.receipt_seq) from joumble.submissions u where u.participant_id=p.id),'[]'::jsonb)));

 end if;

 if not p_public and is_owner then
 result := result || jsonb_build_object('reviews',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'taskId',u.task_id,'status',u.status,'basePoints',u.base_points,'receivedAt',u.received_at,'attempt',u.attempt,'feedback',u.feedback,'participantId',p2.id,'participantName',p2.name,'taskTitle',t.title,'maxPoints',t.points) order by u.receipt_seq) from joumble.submissions u join joumble.participants p2 on p2.id=u.participant_id join joumble.tasks t on t.id=u.task_id and t.session_id=u.session_id where u.session_id=s.id),'[]'::jsonb));

 end if;

 return result;

end $$;
