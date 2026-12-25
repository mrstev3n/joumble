-- Organizer accounts: administrator role, access requests and account follow-up.
-- Additive. Apply after 20261203_participant_avatar.sql.
-- The runtime records the verified e-mail of a signed-in account and nothing else:
-- organizer rights are granted only by an active administrator through joumble.admin().
alter table joumble.organizers add column if not exists role text not null default 'organizer';
alter table joumble.organizers add column if not exists created_at timestamptz;
alter table joumble.organizers alter column created_at set default clock_timestamp();
DO $$begin
 if not exists(select 1 from pg_constraint where conname='organizers_role_check') then
  alter table joumble.organizers add constraint organizers_role_check check(role in ('organizer','admin'));
 end if;
end$$;

create table if not exists joumble.organizer_contacts(
 user_id uuid primary key references joumble.identities(id),
 email text not null check(length(email) between 3 and 254),
 first_seen_at timestamptz not null default clock_timestamp(),
 last_seen_at timestamptz not null default clock_timestamp());
alter table joumble.organizer_contacts enable row level security;

create table if not exists joumble.account_requests(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null unique references joumble.identities(id),
 name text not null check(length(name) between 1 and 80),
 organisation text not null default '' check(length(organisation)<=120),
 message text not null default '' check(length(message)<=600),
 locale text not null default 'fr' check(locale in ('fr','en')),
 status text not null default 'pending' check(status in ('pending','approved','refused')),
 reason text not null default '' check(length(reason)<=300),
 attempts integer not null default 1,
 created_at timestamptz not null default clock_timestamp(),
 decided_at timestamptz,
 decided_by uuid references joumble.identities(id));
alter table joumble.account_requests enable row level security;
create index if not exists account_requests_status on joumble.account_requests(status,created_at);
revoke all on joumble.organizer_contacts,joumble.account_requests from public,joumble_guest,joumble_actor,joumble_runtime;

create or replace function joumble.is_organizer_identity(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from joumble.identities where id=p_id and kind='organizer')
$$;

-- Called by the trusted runtime with the e-mail the identity provider has verified.
create or replace function joumble.note_organizer_contact(p_id uuid,p_email text) returns void language plpgsql security definer set search_path='' as $$
declare v_email text:=lower(btrim(coalesce(p_email,'')));
begin
 if p_id is null or length(v_email) not between 3 and 254 or position('@' in v_email)<2 then return;end if;
 if not joumble.is_organizer_identity(p_id) then return;end if;
 insert into joumble.organizer_contacts(user_id,email) values(p_id,v_email)
 on conflict(user_id) do update set email=excluded.email,last_seen_at=clock_timestamp();
end$$;

create or replace function joumble.account_request_json(r joumble.account_requests) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('status',r.status,'name',r.name,'organisation',r.organisation,'message',r.message,'reason',r.reason,'createdAt',r.created_at,'decidedAt',r.decided_at)
$$;

create or replace function joumble.account_request_admin_json(r joumble.account_requests) returns jsonb language sql stable security definer set search_path='' as $$
 select joumble.account_request_json(r)||jsonb_build_object('id',r.id,'userId',r.user_id,'locale',r.locale,'attempts',r.attempts,
  'email',(select c.email from joumble.organizer_contacts c where c.user_id=r.user_id))
$$;

create or replace function joumble.profile() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); o joumble.organizers; r joumble.account_requests;
begin
 if actor is null then raise exception 'unauthenticated';end if;
 select * into o from joumble.organizers where user_id=actor;
 select * into r from joumble.account_requests where user_id=actor;
 return jsonb_build_object(
  'organizer',coalesce(o.active,false),
  'admin',coalesce(o.active and o.role='admin',false),
  'suspended',coalesce(not o.active,false),
  'request',case when r.id is null then null else joumble.account_request_json(r) end,
  -- Shown beside the administration entry; always 0 for any other account.
  'pendingRequests',case when coalesce(o.active and o.role='admin',false)
   then (select count(*) from joumble.account_requests where status='pending') else 0 end);
end$$;

-- A signed-in account without organizer rights asks for them. One request per account.
create or replace function joumble.account_request(p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); r joumble.account_requests; created boolean:=false;
 v_name text; v_organisation text; v_message text; v_locale text;
begin
 if actor is null then raise exception 'unauthenticated';end if;
 if not joumble.is_organizer_identity(actor) then raise exception 'forbidden';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid_payload';end if;
 if exists(select 1 from joumble.organizers where user_id=actor and active) then raise exception 'conflict_account';end if;
 if exists(select 1 from joumble.organizers where user_id=actor) then raise exception 'forbidden';end if;
 v_name:=btrim(coalesce(p_payload->>'name',''));
 v_organisation:=btrim(coalesce(p_payload->>'organisation',''));
 v_message:=btrim(coalesce(p_payload->>'message',''));
 v_locale:=case when p_payload->>'locale'='en' then 'en' else 'fr' end;
 if length(v_name) not between 1 and 80 or length(v_organisation)>120 or length(v_message)>600 then raise exception 'invalid_payload';end if;
 select * into r from joumble.account_requests where user_id=actor for update;
 if not found then
  if (select count(*) from joumble.account_requests where status='pending')>=200 then raise exception 'conflict_request_limit';end if;
  insert into joumble.account_requests(user_id,name,organisation,message,locale) values(actor,v_name,v_organisation,v_message,v_locale) returning * into r;
  created:=true;
 elsif r.status='refused' then
  if r.attempts>=3 then raise exception 'conflict_request_limit';end if;
  update joumble.account_requests set name=v_name,organisation=v_organisation,message=v_message,locale=v_locale,status='pending',reason='',
   attempts=attempts+1,created_at=clock_timestamp(),decided_at=null,decided_by=null where id=r.id returning * into r;
  created:=true;
 end if;
 return jsonb_build_object('request',joumble.account_request_json(r),'created',created,'locale',r.locale,
  'email',(select c.email from joumble.organizer_contacts c where c.user_id=actor));
end$$;

create or replace function joumble.admin(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); r joumble.account_requests; o joumble.organizers; target uuid; v_reason text; v_before text;
begin
 if actor is null then raise exception 'unauthenticated';end if;
 if not exists(select 1 from joumble.organizers where user_id=actor and active and role='admin') then raise exception 'forbidden';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid_payload';end if;
 if p_action='overview' then
  return jsonb_build_object(
   'requests',coalesce((select jsonb_agg(joumble.account_request_admin_json(q) order by q.created_at desc) from joumble.account_requests q where q.status<>'approved'),'[]'::jsonb),
   'accounts',coalesce((select jsonb_agg(jsonb_build_object('id',x.user_id,'email',c.email,'name',q.name,'organisation',q.organisation,'role',x.role,'active',x.active,
     'since',x.created_at,'lastSeenAt',c.last_seen_at,'self',x.user_id=actor) order by (x.role='admin') desc,c.last_seen_at desc nulls last,x.user_id)
    from joumble.organizers x left join joumble.organizer_contacts c on c.user_id=x.user_id left join joumble.account_requests q on q.user_id=x.user_id),'[]'::jsonb));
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
  -- 'changed' lets the runtime write to the applicant once per decision.
  return jsonb_build_object('request',joumble.account_request_admin_json(r),'changed',r.status<>v_before);
 elsif p_action in ('suspend','restore') then
  if coalesce(p_payload->>'userId','') !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then raise exception 'invalid_payload';end if;
  target:=(p_payload->>'userId')::uuid;
  select * into o from joumble.organizers where user_id=target for update;
  if not found then raise exception 'not_found';end if;
  -- An administrator account is never suspended from this screen, the caller's own included.
  if o.role='admin' then raise exception 'forbidden';end if;
  update joumble.organizers set active=(p_action='restore') where user_id=target returning * into o;
  return jsonb_build_object('account',jsonb_build_object('id',o.user_id,'active',o.active));
 end if;
 raise exception 'invalid_action';
end$$;

-- Administrators to notify about a new request. Runtime only, never exposed to a client role.
create or replace function joumble.admin_contacts() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(c.email),'[]'::jsonb) from joumble.organizers x join joumble.organizer_contacts c on c.user_id=x.user_id where x.active and x.role='admin'
$$;

revoke all on function joumble.is_organizer_identity(uuid),joumble.note_organizer_contact(uuid,text),joumble.account_request_json(joumble.account_requests),
 joumble.account_request_admin_json(joumble.account_requests),joumble.profile(),joumble.account_request(jsonb),joumble.admin(text,jsonb),joumble.admin_contacts() from public;
grant execute on function joumble.profile(),joumble.account_request(jsonb),joumble.admin(text,jsonb) to joumble_actor;
grant execute on function joumble.note_organizer_contact(uuid,text),joumble.admin_contacts() to joumble_runtime;

create or replace function public.joumble_account_request(p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select joumble.account_request(p_payload)$$;
create or replace function public.joumble_admin(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select joumble.admin(p_action,p_payload)$$;
revoke all on function public.joumble_account_request(jsonb),public.joumble_admin(text,jsonb) from public;
grant execute on function public.joumble_account_request(jsonb),public.joumble_admin(text,jsonb) to joumble_actor;
