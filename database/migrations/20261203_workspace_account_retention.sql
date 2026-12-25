-- Deleting an organizer account no longer erases it at once.
-- The account is closed and hidden, can be restored for 30 days, and is erased after that.
-- Additive. Apply after 20261203_workspace.sql.
alter table joumble.organizers add column if not exists deleted_at timestamptz;
create index if not exists organizers_deleted on joumble.organizers(deleted_at) where deleted_at is not null;

create or replace function joumble.account_retention() returns interval language sql immutable set search_path='' as $$select interval '30 days'$$;

-- A suspended or deleted account loses access to quiz spaces as well, not only to the organizer screens.
create or replace function joumble.quiz_is_organizer() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from joumble.quiz_identities where id=joumble.quiz_actor_id() and kind='organizer')
  and exists(select 1 from joumble.organizers where user_id=joumble.quiz_actor_id() and active)
$$;

-- Erases an account and everything it owns. Runtime only; callers decide when.
create or replace function joumble.erase_account(p_user uuid) returns void language plpgsql security definer set search_path='' as $$
declare ws uuid[];
begin
 perform joumble.purge_sessions(array(select id from joumble.sessions where owner_id=p_user));
 delete from joumble.activities where owner_id=p_user;
 delete from joumble.activity_drafts where owner_id=p_user;
 update joumble.quiz_members set revoked_at=clock_timestamp() where user_id=p_user and revoked_at is null;
 -- The quiz spaces the account owns go with it, with their quizzes, games, members, invitations and pictures.
 ws:=array(select id from joumble.quiz_workspaces where owner_id=p_user);
 if cardinality(ws)>0 then
  if to_regclass('joumble.quiz_partitioned_activities') is not null then
   execute 'select 1 from joumble.quiz_partitioned_meta where id=1 for update';
   execute 'delete from joumble.quiz_partitioned_answers where game_id in (select id from joumble.quiz_partitioned_games where workspace_id=any($1))' using ws;
   execute 'delete from joumble.quiz_partitioned_players where game_id in (select id from joumble.quiz_partitioned_games where workspace_id=any($1))' using ws;
   execute 'delete from joumble.quiz_partitioned_content where game_id in (select id from joumble.quiz_partitioned_games where workspace_id=any($1))' using ws;
   execute 'delete from joumble.quiz_partitioned_games where workspace_id=any($1)' using ws;
   execute 'delete from joumble.quiz_partitioned_activities where workspace_id=any($1)' using ws;
   -- Session caches compare this revision before trusting what they hold.
   execute 'update joumble.quiz_partitioned_meta set revision=revision+1 where id=1';
  end if;
  if to_regclass('joumble.quiz_media_assets') is not null then
   delete from joumble.quiz_media_versions where media_id in (select id from joumble.quiz_media_assets where workspace_id=any(ws));
   delete from joumble.quiz_media_assets where workspace_id=any(ws);
  end if;
  delete from joumble.quiz_invitations where workspace_id=any(ws);
  delete from joumble.quiz_members where workspace_id=any(ws);
  delete from joumble.quiz_workspaces where id=any(ws);
 end if;
 delete from joumble.organizer_settings where user_id=p_user;
 delete from joumble.account_requests where user_id=p_user;
 update joumble.account_invites set claimed_by=null where claimed_by=p_user;
 delete from joumble.account_invites where email=(select email from joumble.organizer_contacts where user_id=p_user);
 delete from joumble.organizer_contacts where user_id=p_user;
 delete from joumble.organizers where user_id=p_user;
end$$;

-- Erases the accounts deleted more than the retention period ago. Called on sign-in and from the administration.
create or replace function joumble.purge_deleted_accounts() returns integer language plpgsql security definer set search_path='' as $$
declare u uuid; n integer:=0;
begin
 for u in select user_id from joumble.organizers where deleted_at is not null and deleted_at<=clock_timestamp()-joumble.account_retention() and role<>'admin' for update skip locked loop
  perform joumble.erase_account(u);
  n:=n+1;
 end loop;
 return n;
end$$;

create or replace function joumble.profile() returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); o joumble.organizers; r joumble.account_requests;
begin
 if actor is null then raise exception 'unauthenticated';end if;
 perform joumble.purge_deleted_accounts();
 select * into o from joumble.organizers where user_id=actor;
 select * into r from joumble.account_requests where user_id=actor;
 return jsonb_build_object(
  'organizer',coalesce(o.active,false),
  'admin',coalesce(o.active and o.role='admin',false),
  'suspended',coalesce(not o.active,false),
  'deleted',o.deleted_at is not null,
  'eraseAt',o.deleted_at+joumble.account_retention(),
  'request',case when r.id is null then null else joumble.account_request_json(r) end,
  -- Shown beside the administration entry; always 0 for any other account.
  'pendingRequests',case when coalesce(o.active and o.role='admin',false)
   then (select count(*) from joumble.account_requests where status='pending') else 0 end);
end$$;

create or replace function joumble.admin(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); r joumble.account_requests; o joumble.organizers; target uuid; v_reason text; v_before text;
 v_email text; v_name text; v_organisation text; inv joumble.account_invites; n_act integer; n_sess integer; n_quiz integer;
begin
 if actor is null then raise exception 'unauthenticated';end if;
 if not exists(select 1 from joumble.organizers where user_id=actor and active and role='admin') then raise exception 'forbidden';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid_payload';end if;
 if p_action='overview' then
  perform joumble.purge_deleted_accounts();
  return jsonb_build_object(
   'requests',coalesce((select jsonb_agg(joumble.account_request_admin_json(q) order by q.created_at desc) from joumble.account_requests q where q.status<>'approved'),'[]'::jsonb),
   'accounts',coalesce((select jsonb_agg(jsonb_build_object('id',x.user_id,'email',c.email,'name',q.name,'organisation',q.organisation,'role',x.role,'active',x.active,'deletedAt',x.deleted_at,'eraseAt',x.deleted_at+joumble.account_retention(),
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
  if p_action='suspend' and o.deleted_at is not null then raise exception 'invalid_state';end if;
  -- Restoring also brings back a deleted account that has not been erased yet.
  update joumble.organizers set active=(p_action='restore'),deleted_at=case when p_action='restore' then null else deleted_at end where user_id=target returning * into o;
  return jsonb_build_object('account',jsonb_build_object('id',o.user_id,'active',o.active,'deletedAt',o.deleted_at));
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
  -- Deleting only closes the account; it is erased after the retention period and can be restored until then.
  if o.deleted_at is null then
   update joumble.organizers set active=false,deleted_at=clock_timestamp() where user_id=target returning * into o;
  end if;
  return jsonb_build_object('account',jsonb_build_object('id',o.user_id,'active',o.active,'deletedAt',o.deleted_at,'eraseAt',o.deleted_at+joumble.account_retention()));
 end if;
 raise exception 'invalid_action';
end$$;

revoke all on function joumble.account_retention(),joumble.erase_account(uuid),joumble.purge_deleted_accounts() from public;
grant execute on function joumble.purge_deleted_accounts() to joumble_runtime;
