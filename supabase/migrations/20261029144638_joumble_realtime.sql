-- Invalidation only: never broadcast task evaluations or participant identities.
create or replace function joumble.can_listen(topic text) returns boolean language plpgsql stable security definer set search_path='' as $$
declare sid uuid;
begin
 if topic !~ '^joumble:(screen|organizer|participant):[0-9a-f-]{36}$' then return false;
end if;

 sid:=split_part(topic,':',3)::uuid;

 if split_part(topic,':',2)='screen' then return exists(select 1 from joumble.sessions where id=sid and state<>'draft' and archived_at is null);
end if;

 if auth.uid() is null then return false;
end if;

 if split_part(topic,':',2)='organizer' then return exists(select 1 from joumble.sessions s join joumble.organizers o on o.user_id=s.owner_id and o.active where s.id=sid and s.owner_id=auth.uid());
end if;

 return exists(select 1 from joumble.participants where id=sid and user_id=auth.uid());

 exception when invalid_text_representation then return false;

end $$;

revoke all on function joumble.can_listen(text) from public;

grant execute on function joumble.can_listen(text) to anon,authenticated;

drop policy if exists joumble_receive on realtime.messages;

create policy joumble_receive on realtime.messages for select to anon,authenticated using(joumble.can_listen(realtime.topic()));

create or replace function joumble.notify_session() returns trigger language plpgsql security definer set search_path='' as $$
declare pid uuid;
begin
 perform realtime.send(jsonb_build_object('revision',new.revision),'changed','joumble:screen:'||new.id,true);

 perform realtime.send(jsonb_build_object('revision',new.revision),'changed','joumble:organizer:'||new.id,true);

 for pid in select id from joumble.participants where session_id=new.id loop
  perform realtime.send(jsonb_build_object('revision',new.revision),'changed','joumble:participant:'||pid,true);

 end loop;
return new;

end $$;

revoke all on function joumble.notify_session() from public;

drop trigger if exists joumble_session_changed on joumble.sessions;

create trigger joumble_session_changed after update on joumble.sessions for each row execute function joumble.notify_session();

