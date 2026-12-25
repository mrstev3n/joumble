-- Challenge image: an organizer may illustrate a challenge with one picture, shrunk on their
-- device before sending. Pictures stay in this database, readable by their owner and by the
-- people of a game that shows them. Additive and idempotent; the v1 command is unchanged.

create table if not exists joumble.task_images(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null,
 mime text not null check(mime in('image/jpeg','image/webp')),
 bytes bytea not null check(octet_length(bytes) between 1 and 524288),
 created_at timestamptz not null default clock_timestamp()
);
create index if not exists task_images_owner on joumble.task_images(owner_id,created_at);
alter table joumble.task_images enable row level security;
revoke all on joumble.task_images from public;

alter table joumble.tasks add column if not exists image_id uuid;
alter table joumble.tasks add column if not exists image_alt text not null default '';
DO $$begin
 if not exists(select 1 from pg_constraint where conname='joumble_tasks_image_alt_length') then
  alter table joumble.tasks add constraint joumble_tasks_image_alt_length check(length(image_alt)<=200);
 end if;
end$$;

-- An activity may only show pictures its owner sent, with a short description.
create or replace function joumble.guard_task_image() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from jsonb_array_elements(coalesce(new.config->'tasks','[]'::jsonb)) t
   where t ? 'image' and (
    jsonb_typeof(t->'image')<>'object'
    or coalesce(t->'image'->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or length(coalesce(t->'image'->>'alt',''))>200
    or not exists(select 1 from joumble.task_images i where i.id=(t->'image'->>'id')::uuid and i.owner_id=new.owner_id))) then
  raise exception 'invalid_task';
 end if;
 return new;
end$$;
drop trigger if exists joumble_guard_task_image on joumble.activities;
create trigger joumble_guard_task_image before insert or update of config on joumble.activities
 for each row execute function joumble.guard_task_image();

-- The v1 command copies title, description and points; the picture follows the activity.
create or replace function joumble.task_image_from_activity() returns trigger language plpgsql set search_path='' as $$
declare picture jsonb;
begin
 select t->'image' into picture
  from joumble.sessions s join joumble.activities a on a.id=s.activity_id,
   jsonb_array_elements(coalesce(a.config->'tasks','[]'::jsonb)) t
  where s.id=new.session_id and t->>'id'=new.id::text limit 1;
 if jsonb_typeof(picture)='object' then
  new.image_id:=(picture->>'id')::uuid;
  new.image_alt:=coalesce(picture->>'alt','');
 end if;
 return new;
end$$;
drop trigger if exists joumble_task_image_from_activity on joumble.tasks;
create trigger joumble_task_image_from_activity before insert on joumble.tasks
 for each row execute function joumble.task_image_from_activity();

create or replace function joumble.session_json(s joumble.sessions) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'code',s.code,'title',s.title,'description',s.description,'state',joumble.effective_state(s),'mode',s.mode,'version',s.config_version,'durationMinutes',s.duration_minutes,'capacity',s.capacity,'speedBonus',s.speed_bonus,'startedAt',s.started_at,'endsAt',s.ends_at,'revision',s.revision,'archivedAt',s.archived_at,'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'description',t.description,'points',t.points,'proof',t.proof)
  ||case when t.image_id is null then '{}'::jsonb else jsonb_build_object('image',jsonb_build_object('id',t.image_id,'alt',t.image_alt)) end order by t.position) from joumble.tasks t where t.session_id=s.id),'[]'::jsonb))
$$;

-- An organizer sends one shrunk picture; at most 300 kept per account.
create or replace function joumble.save_task_image(p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); raw bytea; picture uuid;
begin
 if actor is null or not exists(select 1 from joumble.organizers where user_id=actor and active) then raise exception 'forbidden';end if;
 if p_payload->>'mime' not in('image/jpeg','image/webp') then raise exception 'invalid_image';end if;
 begin raw:=decode(p_payload->>'data','base64');
 exception when others then raise exception 'invalid_image';end;
 if raw is null or octet_length(raw) not between 12 and 524288 then raise exception 'invalid_image';end if;
 -- The bytes must be what the type says.
 if (p_payload->>'mime'='image/jpeg' and substring(raw from 1 for 3)<>'\xffd8ff'::bytea)
  or (p_payload->>'mime'='image/webp' and (substring(raw from 1 for 4)<>'\x52494646'::bytea or substring(raw from 9 for 4)<>'\x57454250'::bytea)) then
  raise exception 'invalid_image';
 end if;
 perform 1 from joumble.organizers where user_id=actor for update;
 if (select count(*) from joumble.task_images where owner_id=actor)>=300 then raise exception 'invalid_image_quota';end if;
 insert into joumble.task_images(owner_id,mime,bytes) values(actor,p_payload->>'mime',raw) returning id into picture;
 return jsonb_build_object('id',picture);
end$$;

-- The owner reads their pictures; a participant reads those of the games they joined.
create or replace function joumble.task_image(p_image uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); i joumble.task_images;
begin
 select * into i from joumble.task_images where id=p_image;
 if not found or actor is null then raise exception 'not_found';end if;
 if i.owner_id<>actor and not exists(
   select 1 from joumble.tasks t join joumble.participants p on p.session_id=t.session_id
   where t.image_id=p_image and p.user_id=actor) then raise exception 'not_found';end if;
 return jsonb_build_object('mime',i.mime,'data',replace(encode(i.bytes,'base64'),E'\n',''));
end$$;

-- Pictures no activity, draft or game shows any more go after a day.
create or replace function joumble.purge_task_images() returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 delete from joumble.task_images i
  where i.created_at<clock_timestamp()-interval '1 day'
   and not exists(select 1 from joumble.tasks t where t.image_id=i.id)
   and not exists(select 1 from joumble.activities a where a.config::text like '%'||i.id::text||'%')
   and not exists(select 1 from joumble.activity_drafts d where d.payload::text like '%'||i.id::text||'%');
 get diagnostics n=row_count;
 return n;
end$$;

create or replace function public.joumble_save_task_image(p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select joumble.save_task_image(p_payload)$$;
create or replace function public.joumble_task_image(p_image uuid) returns jsonb language sql stable security invoker set search_path='' as $$select joumble.task_image(p_image)$$;

revoke all on function joumble.guard_task_image(),joumble.task_image_from_activity(),joumble.save_task_image(jsonb),joumble.task_image(uuid),joumble.purge_task_images() from public;
revoke all on function public.joumble_save_task_image(jsonb),public.joumble_task_image(uuid) from public;
grant execute on function joumble.save_task_image(jsonb),joumble.task_image(uuid) to joumble_actor;
grant execute on function public.joumble_save_task_image(jsonb),public.joumble_task_image(uuid) to joumble_actor;
grant execute on function joumble.purge_task_images() to joumble_runtime;
