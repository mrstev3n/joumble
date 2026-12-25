-- Additive PostgreSQL/PGlite quiz access. Apply after foundation, before quiz core.
-- No Auth/global settings or existing activity/session mutations.
create table if not exists joumble.quiz_identities(id uuid primary key,kind text not null check(kind in ('organizer','participant')));
alter table joumble.quiz_identities enable row level security;
revoke all on joumble.quiz_identities from public;
create or replace function joumble.quiz_actor_id() returns uuid language sql stable set search_path='' as $$
 select coalesce(nullif(current_setting('joumble.actor_id',true),''),nullif(current_setting('request.jwt.claim.sub',true),''))::uuid
$$;
create or replace function joumble.quiz_register_identity(p_id uuid,p_kind text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_id is null or p_kind is null or p_kind not in ('organizer','participant') then raise exception 'forbidden';end if;
 insert into joumble.quiz_identities(id,kind) values(p_id,p_kind) on conflict(id) do nothing;
 if not exists(select 1 from joumble.quiz_identities where id=p_id and kind=p_kind) then raise exception 'forbidden';end if;
end$$;
revoke all on function joumble.quiz_register_identity(uuid,text),joumble.quiz_actor_id() from public;
create table if not exists joumble.quiz_workspaces(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references joumble.quiz_identities(id),
 name text not null check(length(name) between 1 and 100),
 created_at timestamptz not null default clock_timestamp()
);
create table if not exists joumble.quiz_members(
 workspace_id uuid not null references joumble.quiz_workspaces(id),
 user_id uuid not null references joumble.quiz_identities(id),
 permissions jsonb not null,
 revoked_at timestamptz,
 primary key(workspace_id,user_id)
);
create table if not exists joumble.quiz_invitations(
 id uuid primary key,
 workspace_id uuid not null references joumble.quiz_workspaces(id),
 target_id uuid not null,
 permissions jsonb not null,
 expires_at timestamptz not null,
 revoked_at timestamptz,
 accepted_at timestamptz,
 created_at timestamptz not null default clock_timestamp()
);
alter table joumble.quiz_workspaces enable row level security;
alter table joumble.quiz_members enable row level security;
alter table joumble.quiz_invitations enable row level security;
revoke all on joumble.quiz_workspaces,joumble.quiz_members,joumble.quiz_invitations from public;

create or replace function joumble.quiz_permissions(p jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
begin
 if jsonb_typeof(p) <> 'object' or p is null or p - array['prepare','animate','results'] <> '{}'::jsonb
 or jsonb_typeof(p->'prepare') is distinct from 'boolean'
 or jsonb_typeof(p->'animate') is distinct from 'boolean'
 or jsonb_typeof(p->'results') is distinct from 'boolean' then raise exception 'invalid_payload';end if;
 return p;
end$$;

create or replace function joumble.quiz_is_organizer() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from joumble.quiz_identities where id=joumble.quiz_actor_id() and kind='organizer')
$$;
create or replace function joumble.quiz_can_access(p_workspace uuid,p_permission text) returns boolean
language sql stable security definer set search_path='' as $$
 select p_permission in ('prepare','animate','results','owner') and joumble.quiz_is_organizer() and exists(
 select 1 from joumble.quiz_workspaces w where w.id=p_workspace and
 (w.owner_id=joumble.quiz_actor_id() or (p_permission<>'owner' and exists(
 select 1 from joumble.quiz_members m where m.workspace_id=w.id and m.user_id=joumble.quiz_actor_id()
 and m.revoked_at is null and m.permissions->p_permission='true'::jsonb))))
$$;
-- Called inside the core mutation transaction. Shared lock serializes against rights mutations.
create or replace function joumble.quiz_lock_permission(p_workspace uuid,p_permission text) returns boolean
language plpgsql volatile security definer set search_path='' as $$
begin
 perform 1 from joumble.quiz_workspaces where id=p_workspace for share;
 return coalesce(joumble.quiz_can_access(p_workspace,p_permission),false);
end$$;
create or replace function joumble.quiz_require_permission(p_workspace uuid,p_permission text) returns void
language plpgsql volatile security definer set search_path='' as $$
begin
 if not joumble.quiz_lock_permission(p_workspace,p_permission) then raise exception 'forbidden';end if;
end$$;
create or replace function joumble.quiz_workspace_json(w joumble.quiz_workspaces) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',w.id,'name',w.name,'ownerId',w.owner_id,'permissions',
 case when w.owner_id=joumble.quiz_actor_id() then '{"prepare":true,"animate":true,"results":true}'::jsonb
 else coalesce((select m.permissions from joumble.quiz_members m where m.workspace_id=w.id and m.user_id=joumble.quiz_actor_id() and m.revoked_at is null),'{"prepare":false,"animate":false,"results":false}'::jsonb) end)
$$;
create or replace function joumble.quiz_invitation_json(i joumble.quiz_invitations) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',i.id,'workspaceId',i.workspace_id,'userId',i.target_id,'permissions',i.permissions,'expiresAt',i.expires_at,'revoked',i.revoked_at is not null,'accepted',i.accepted_at is not null)
$$;
create or replace function joumble.quiz_access_apply(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 a uuid:=joumble.quiz_actor_id(); w joumble.quiz_workspaces; i joumble.quiz_invitations;
 wid uuid; iid uuid; target uuid; perms jsonb; expiry timestamptz;
begin
 if a is null then raise exception 'unauthenticated';end if;
 if not joumble.quiz_is_organizer() then raise exception 'forbidden';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid_payload';end if;
 if p_action='list' then
  return jsonb_build_object('userId',a,'workspaces',coalesce((select jsonb_agg(joumble.quiz_workspace_json(x) order by x.created_at,x.id) from joumble.quiz_workspaces x where x.owner_id=a or exists(select 1 from joumble.quiz_members m where m.workspace_id=x.id and m.user_id=a and m.revoked_at is null)),'[]'::jsonb),
   'invitations',coalesce((select jsonb_agg(joumble.quiz_invitation_json(x) order by x.created_at,x.id) from joumble.quiz_invitations x where x.target_id=a and x.revoked_at is null and x.accepted_at is null and x.expires_at>clock_timestamp()),'[]'::jsonb));
 elsif p_action='create_workspace' then
  if not exists(select 1 from joumble.organizers where user_id=a and active) then raise exception 'forbidden';end if;
  if jsonb_typeof(p_payload->'name') is distinct from 'string' or length(trim(p_payload->>'name')) not between 1 and 100 then raise exception 'invalid_payload';end if;
  wid:=(p_payload->>'id')::uuid;if wid is null then raise exception 'invalid_payload';end if;
  insert into joumble.quiz_workspaces(id,owner_id,name) values(wid,a,trim(p_payload->>'name')) on conflict(id) do nothing;
  select * into w from joumble.quiz_workspaces where id=wid;
  if w.owner_id<>a or w.name<>trim(p_payload->>'name') then raise exception 'conflict_request';end if;
  return joumble.quiz_workspace_json(w);
 elsif p_action='accept_invitation' then
  iid:=(p_payload->>'invitationId')::uuid;
  select workspace_id into wid from joumble.quiz_invitations where id=iid and target_id=a;
  if wid is null then raise exception 'invalid_invitation';end if;
  -- Consistent lock order: workspace then invitation for accept/revoke/member changes.
  select * into w from joumble.quiz_workspaces where id=wid for update;
  select * into i from joumble.quiz_invitations where id=iid for update;
  if i.revoked_at is not null or i.target_id<>a then raise exception 'invalid_invitation';end if;
  if i.accepted_at is not null then
   if not exists(select 1 from joumble.quiz_members where workspace_id=wid and user_id=a and revoked_at is null) then raise exception 'forbidden';end if;
   return joumble.quiz_workspace_json(w);
  end if;
  if i.expires_at<=clock_timestamp() then raise exception 'invalid_invitation';end if;
  insert into joumble.quiz_members(workspace_id,user_id,permissions) values(wid,a,i.permissions)
   on conflict(workspace_id,user_id) do update set permissions=excluded.permissions,revoked_at=null;
  update joumble.quiz_invitations set accepted_at=clock_timestamp() where id=iid;
  return joumble.quiz_workspace_json(w);
 elsif p_action='authorize' then
  perform joumble.quiz_require_permission((p_payload->>'workspaceId')::uuid,p_payload->>'permission');
  return jsonb_build_object('authorized',true);
 end if;
 wid:=(p_payload->>'workspaceId')::uuid;
 select * into w from joumble.quiz_workspaces where id=wid for update;
 if not found or w.owner_id<>a then raise exception 'forbidden';end if;
 if p_action='detail' then
  return jsonb_build_object('workspace',joumble.quiz_workspace_json(w),
   'members',coalesce((select jsonb_agg(jsonb_build_object('userId',m.user_id,'permissions',m.permissions,'revoked',m.revoked_at is not null) order by m.user_id) from joumble.quiz_members m where m.workspace_id=wid),'[]'::jsonb),
   'invitations',coalesce((select jsonb_agg(joumble.quiz_invitation_json(x) order by x.created_at,x.id) from joumble.quiz_invitations x where x.workspace_id=wid),'[]'::jsonb));
 elsif p_action='invite' then
  iid:=(p_payload->>'id')::uuid;target:=(p_payload->>'userId')::uuid;
  perms:=joumble.quiz_permissions(p_payload->'permissions');
  if iid is null or target is null or target=w.owner_id then raise exception 'invalid_payload';end if;
  expiry:=coalesce((p_payload->>'expiresAt')::timestamptz,clock_timestamp()+interval '7 days');
  select * into i from joumble.quiz_invitations where id=iid;
  if found then
   if i.workspace_id<>wid or i.target_id<>target or i.permissions<>perms then raise exception 'conflict_request';end if;
   return joumble.quiz_invitation_json(i);
  end if;
  if expiry<=clock_timestamp() or expiry>clock_timestamp()+interval '7 days' then raise exception 'invalid_payload';end if;
  insert into joumble.quiz_invitations(id,workspace_id,target_id,permissions,expires_at) values(iid,wid,target,perms,expiry) returning * into i;
  return joumble.quiz_invitation_json(i);
 elsif p_action='revoke_invitation' then
  update joumble.quiz_invitations set revoked_at=coalesce(revoked_at,clock_timestamp()) where id=(p_payload->>'invitationId')::uuid and workspace_id=wid returning * into i;
  if not found then raise exception 'not_found';end if;
  return joumble.quiz_invitation_json(i);
 elsif p_action in ('set_member','revoke_member') then
  target:=(p_payload->>'userId')::uuid;
  if target is null or target=w.owner_id then raise exception 'invalid_payload';end if;
  if p_action='set_member' then
   perms:=joumble.quiz_permissions(p_payload->'permissions');
   update joumble.quiz_members set permissions=perms where workspace_id=wid and user_id=target and revoked_at is null;
   if not found then raise exception 'not_found';end if;
   update joumble.quiz_invitations set revoked_at=coalesce(revoked_at,clock_timestamp()) where workspace_id=wid and target_id=target and accepted_at is null;
  else
   update joumble.quiz_members set revoked_at=coalesce(revoked_at,clock_timestamp()) where workspace_id=wid and user_id=target;
   -- Pending invitations must not silently regrant access after removal.
   update joumble.quiz_invitations set revoked_at=coalesce(revoked_at,clock_timestamp()) where workspace_id=wid and target_id=target;
  end if;
  if not exists(select 1 from joumble.quiz_members where workspace_id=wid and user_id=target) then raise exception 'not_found';end if;
  return jsonb_build_object('updated',true);
 end if;
 raise exception 'invalid_action';
end$$;
create table if not exists joumble.quiz_access_requests(
 actor_id uuid not null references joumble.quiz_identities(id),id uuid not null,
 action text not null,payload jsonb not null,response jsonb not null,primary key(actor_id,id)
);
alter table joumble.quiz_access_requests enable row level security;
revoke all on joumble.quiz_access_requests from public;
create or replace function joumble.quiz_access(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare rid uuid;wid uuid;a uuid:=joumble.quiz_actor_id();receipt joumble.quiz_access_requests;result jsonb;
begin
 if p_action in ('list','detail','authorize') or p_payload->>'requestId' is null then
  return joumble.quiz_access_apply(p_action,p_payload);
 end if;
 if not joumble.quiz_is_organizer() then raise exception 'forbidden';end if;
 rid:=(p_payload->>'requestId')::uuid;
 wid:=(p_payload->>'workspaceId')::uuid;
 if p_action='accept_invitation' then select workspace_id into wid from joumble.quiz_invitations where id=(p_payload->>'invitationId')::uuid and target_id=a;end if;
 if wid is not null then
  perform 1 from joumble.quiz_workspaces where id=wid for update;
  if p_action<>'accept_invitation' then perform joumble.quiz_require_permission(wid,'owner');end if;
 end if;
 select * into receipt from joumble.quiz_access_requests where actor_id=a and id=rid;
 if found then
  if receipt.action<>p_action or receipt.payload<>p_payload then raise exception 'conflict_request';end if;
  if p_action in ('accept_invitation','create_workspace') then return joumble.quiz_access_apply(p_action,p_payload);end if;
  return receipt.response;
 end if;
 result:=joumble.quiz_access_apply(p_action,p_payload);
 insert into joumble.quiz_access_requests(actor_id,id,action,payload,response) values(a,rid,p_action,p_payload,result) on conflict do nothing;
 return result;
end$$;
revoke all on function joumble.quiz_access_apply(text,jsonb) from public;
create or replace function public.joumble_quiz_access(p_action text,p_payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$select joumble.quiz_access(p_action,p_payload)$$;
revoke all on function joumble.quiz_permissions(jsonb),joumble.quiz_is_organizer(),joumble.quiz_can_access(uuid,text),joumble.quiz_require_permission(uuid,text),joumble.quiz_lock_permission(uuid,text),joumble.quiz_workspace_json(joumble.quiz_workspaces),joumble.quiz_invitation_json(joumble.quiz_invitations),joumble.quiz_access(text,jsonb),public.joumble_quiz_access(text,jsonb) from public;
DO $grant$ declare r text;begin
 foreach r in array array['authenticated','joumble_actor'] loop
  if exists(select 1 from pg_roles where rolname=r) then
   execute format('grant execute on function joumble.quiz_access(text,jsonb),public.joumble_quiz_access(text,jsonb) to %I',r);
   execute format('revoke all on joumble.quiz_identities,joumble.quiz_workspaces,joumble.quiz_members,joumble.quiz_invitations,joumble.quiz_access_requests from %I',r);
  end if;
 end loop;
 if exists(select 1 from pg_roles where rolname='joumble_runtime') then
  grant execute on function joumble.quiz_register_identity(uuid,text),joumble.quiz_lock_permission(uuid,text) to joumble_runtime;
 end if;
end $grant$;
