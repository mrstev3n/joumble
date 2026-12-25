-- The runtime may register verified identities, but cannot grant organizer rights.
create or replace function joumble.register_identity(p_id uuid,p_kind text) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_id is null or p_kind is null or p_kind not in ('organizer','participant') then raise exception 'forbidden';end if;
 insert into joumble.identities(id,kind) values(p_id,p_kind) on conflict(id) do nothing;
 if not exists(select 1 from joumble.identities where id=p_id and kind=p_kind) then raise exception 'forbidden';end if;
end$$;
revoke all on function joumble.register_identity(uuid,text) from public;
grant execute on function joumble.register_identity(uuid,text) to joumble_runtime;
grant joumble_actor,joumble_guest to joumble_runtime;

create table if not exists joumble.invitations(
 token_digest text primary key check(token_digest ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null,
 redeemed_by uuid references joumble.identities(id),
 redeemed_at timestamptz,
 created_at timestamptz not null default clock_timestamp()
);
alter table joumble.invitations enable row level security;
revoke all on joumble.invitations from public,joumble_guest,joumble_actor,joumble_runtime;

create or replace function joumble.claim_invitation(p_digest text,p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); i joumble.invitations; req joumble.requests; result jsonb;
begin
 if actor is null then raise exception 'unauthenticated';end if;
 if not exists(select 1 from joumble.identities where id=actor and kind='organizer') then raise exception 'forbidden';end if;
 if p_request_id is null or p_digest is null or p_digest !~ '^[a-f0-9]{64}$' then raise exception 'invalid_invitation';end if;
 insert into joumble.requests(actor_id,id,action,payload) values(actor,p_request_id,'claim_invitation',jsonb_build_object('digest',p_digest)) on conflict do nothing;
 select * into req from joumble.requests where actor_id=actor and id=p_request_id for update;
 if req.action<>'claim_invitation' or req.payload<>jsonb_build_object('digest',p_digest) then raise exception 'conflict_request';end if;
 if req.response is not null then return req.response;end if;
 select * into i from joumble.invitations where token_digest=p_digest for update;
 if not found then raise exception 'invalid_invitation';end if;
 if i.redeemed_by is not null then
  if i.redeemed_by<>actor or not exists(select 1 from joumble.organizers where user_id=actor and active) then raise exception 'invalid_invitation';end if;
 else
  if i.expires_at<=clock_timestamp() then raise exception 'invalid_invitation';end if;
  insert into joumble.organizers(user_id) values(actor) on conflict(user_id) do update set active=true;
  update joumble.invitations set redeemed_by=actor,redeemed_at=clock_timestamp() where token_digest=p_digest;
 end if;
 result:=jsonb_build_object('organizer',true);
 update joumble.requests set response=result where actor_id=actor and id=p_request_id;
 return result;
end$$;
revoke all on function joumble.claim_invitation(text,uuid) from public;
grant execute on function joumble.claim_invitation(text,uuid) to joumble_actor;
create or replace function public.joumble_claim_invitation(p_digest text,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$select joumble.claim_invitation(p_digest,p_request_id)$$;
revoke all on function public.joumble_claim_invitation(text,uuid) from public;
grant execute on function public.joumble_claim_invitation(text,uuid) to joumble_actor;
-- Runtime access is solely via checked functions after SET LOCAL ROLE.
revoke all on all tables in schema joumble from joumble_runtime;
revoke all on all sequences in schema joumble from joumble_runtime;
