-- Additive scoped quiz storage. No legacy state or receipt is removed.
-- Runtime uses private functions only; never grant direct client/table access.
create table if not exists joumble.quiz_command_receipts (
  actor_id uuid not null,
  request_id text not null check(request_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  fingerprint text not null,
  result jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key(actor_id,request_id)
);
alter table joumble.quiz_command_receipts enable row level security;
revoke all on joumble.quiz_command_receipts from public;

create or replace function joumble.quiz_storage_revision() returns trigger
language plpgsql set search_path='' as $$
begin new.revision:=old.revision+1;return new;end$$;
drop trigger if exists quiz_storage_revision on joumble.quiz_engine_state;
create trigger quiz_storage_revision before update on joumble.quiz_engine_state
for each row execute function joumble.quiz_storage_revision();

create or replace function joumble.quiz_scoped_head(p_lock boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare rev bigint;
begin
 if p_lock then select revision into strict rev from joumble.quiz_engine_state where id=1 for update;
 else select revision into strict rev from joumble.quiz_engine_state where id=1;end if;
 return jsonb_build_object('revision',rev::text,'now',(extract(epoch from clock_timestamp())*1000)::text);
end$$;

create or replace function joumble.quiz_scoped_load(p_scope jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare body jsonb; activities jsonb:='[]'; games jsonb:='[]'; kind text:=p_scope->>'kind'; lim integer; page_offset integer; page jsonb:='{}'; more boolean;
begin
 select state into strict body from joumble.quiz_engine_state where id=1;
 if kind='game' then
  select coalesce(jsonb_agg(x),'[]') into games from jsonb_array_elements(body->'games') x
   where x->>'id'=p_scope->>'key' or x->>'code'=upper(p_scope->>'key');
 elsif kind='activity' then
  select coalesce(jsonb_agg(x),'[]') into activities from jsonb_array_elements(body->'activities') x where x->>'id'=p_scope->>'key';
 elsif kind='createSession' then
  select coalesce(jsonb_agg(x),'[]') into activities from jsonb_array_elements(body->'activities') x where x->>'id'=p_scope->>'activityId';
 elsif kind='catalogue' then
  perform set_config('joumble.actor_id',p_scope->>'actorId',true);
  if not joumble.quiz_is_organizer() then raise exception 'forbidden';end if;
  lim:=least(100,greatest(1,coalesce((p_scope->>'limit')::integer,100)));
  page_offset:=coalesce((p_scope->>'offset')::integer,0);
  if page_offset<0 or page_offset>1000000 then raise exception 'invalid_cursor';end if;
  select coalesce(jsonb_agg(x order by x->>'id'),'[]') into activities from (
   select a as x from jsonb_array_elements(body->'activities') a
   where joumble.quiz_can_access((a->>'workspaceId')::uuid,'prepare') or joumble.quiz_can_access((a->>'workspaceId')::uuid,'animate')
   order by a->>'id' limit lim+1 offset page_offset
  ) found;
  select coalesce(jsonb_agg(x order by x->>'id'),'[]') into games from (
   select g as x from jsonb_array_elements(body->'games') g
   where joumble.quiz_can_access((g->>'workspaceId')::uuid,'prepare') or joumble.quiz_can_access((g->>'workspaceId')::uuid,'animate') or joumble.quiz_can_access((g->>'workspaceId')::uuid,'results')
   order by g->>'id' limit lim+1 offset page_offset
  ) found;
  more:=jsonb_array_length(activities)>lim or jsonb_array_length(games)>lim;
  select coalesce(jsonb_agg(x order by n),'[]') into activities from (select x,n from jsonb_array_elements(activities) with ordinality e(x,n) order by n limit lim) p;
  select coalesce(jsonb_agg(x order by n),'[]') into games from (select x,n from jsonb_array_elements(games) with ordinality e(x,n) order by n limit lim) p;
  if more then page:=jsonb_build_object('nextCursor',(page_offset+lim)::text);end if;
 else raise exception 'scoped_storage_required';end if;
 return jsonb_build_object('activities',activities,'games',games,'receipts','{}'::jsonb)
  || case when kind='catalogue' then jsonb_build_object('cataloguePage',page) else '{}'::jsonb end;
end$$;

create or replace function joumble.quiz_scoped_receipt(p_actor uuid,p_request text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare receipt jsonb;
begin
 select jsonb_build_object('fingerprint',fingerprint,'result',result) into receipt
  from joumble.quiz_command_receipts where actor_id=p_actor and request_id=p_request;
 if receipt is null then
  select state->'receipts'->(p_actor::text||':'||p_request) into receipt from joumble.quiz_engine_state where id=1;
 end if;
 return receipt;
end$$;

create or replace function joumble.quiz_scoped_code_exists(p_code text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from joumble.quiz_engine_state s,jsonb_array_elements(s.state->'games') g where s.id=1 and g->>'code'=p_code)
$$;

create or replace function joumble.quiz_scope_resolve(p_key text) returns uuid
language sql stable security definer set search_path='' as $$
 select (g->>'id')::uuid from joumble.quiz_engine_state s,jsonb_array_elements(s.state->'games') g
 where s.id=1 and (g->>'id'=p_key or g->>'code'=upper(p_key)) limit 1
$$;

create or replace function joumble.quiz_scoped_commit(
 p_scope jsonb,p_state jsonb,p_expected bigint,p_actor uuid default null,p_request text default null,p_receipt jsonb default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare body jsonb; next_body jsonb; rev bigint; kind text:=p_scope->>'kind'; item jsonb; old_item jsonb; merged jsonb; existing_receipt jsonb;
begin
 select state,revision into strict body,rev from joumble.quiz_engine_state where id=1 for update;
 if rev<>p_expected then raise exception 'conflict_storage';end if;
 if jsonb_typeof(p_state->'activities') is distinct from 'array' or jsonb_typeof(p_state->'games') is distinct from 'array'
    or jsonb_array_length(p_state->'activities')>1 or jsonb_array_length(p_state->'games')>1 then raise exception 'invalid_scope';end if;
 next_body:=body;
 if kind='game' then
  if jsonb_array_length(p_state->'games')<>1 or jsonb_array_length(p_state->'activities')<>0 then raise exception 'invalid_scope';end if;
  item:=p_state->'games'->0;
  select g into old_item from jsonb_array_elements(body->'games') g where g->>'id'=p_scope->>'key' or g->>'code'=upper(p_scope->>'key');
  if old_item is null or item->>'id' is distinct from old_item->>'id' or item->>'code' is distinct from old_item->>'code'
     or item->>'workspaceId' is distinct from old_item->>'workspaceId' then raise exception 'invalid_scope';end if;
  select jsonb_agg(case when g->>'id'=item->>'id' then item else g end order by n) into merged
   from jsonb_array_elements(body->'games') with ordinality a(g,n);
  next_body:=jsonb_set(body,'{games}',merged);
 elsif kind='activity' then
  if jsonb_array_length(p_state->'activities')<>1 or jsonb_array_length(p_state->'games')<>0 then raise exception 'invalid_scope';end if;
  item:=p_state->'activities'->0;
  if p_scope->>'key' is not null and item->>'id' is distinct from p_scope->>'key' then raise exception 'invalid_scope';end if;
  select a into old_item from jsonb_array_elements(body->'activities') a where a->>'id'=item->>'id';
  if old_item is null then
   if p_scope->>'key' is not null then raise exception 'not_found';end if;
   merged:=(body->'activities')||jsonb_build_array(item);
  else
   if old_item->>'workspaceId' is distinct from item->>'workspaceId' then raise exception 'invalid_scope';end if;
   select jsonb_agg(case when a->>'id'=item->>'id' then item else a end order by n) into merged
    from jsonb_array_elements(body->'activities') with ordinality entries(a,n);
  end if;
  next_body:=jsonb_set(body,'{activities}',merged);
 elsif kind='createSession' then
  if jsonb_array_length(p_state->'games')<>1 or jsonb_array_length(p_state->'activities')<>1 then raise exception 'invalid_scope';end if;
  item:=p_state->'games'->0;
  select a into old_item from jsonb_array_elements(body->'activities') a where a->>'id'=p_scope->>'activityId';
  if old_item is null or p_state->'activities'->0 is distinct from old_item or item->>'activityId' is distinct from p_scope->>'activityId'
     or item->>'workspaceId' is distinct from old_item->>'workspaceId' then raise exception 'invalid_scope';end if;
  if exists(select 1 from jsonb_array_elements(body->'games') g where g->>'id'=item->>'id' or g->>'code'=item->>'code') then raise exception 'conflict_code';end if;
  next_body:=jsonb_set(body,'{games}',(body->'games')||jsonb_build_array(item));
 else raise exception 'invalid_scope';end if;
 if p_receipt is not null then
  if p_actor is null or p_request is null or jsonb_typeof(p_receipt->'fingerprint') is distinct from 'string'
     or not p_receipt ? 'result' then raise exception 'invalid_request_id';end if;
  existing_receipt:=joumble.quiz_scoped_receipt(p_actor,p_request);
  if existing_receipt is not null and existing_receipt is distinct from p_receipt then raise exception 'conflict_request';end if;
  if existing_receipt is null then
   insert into joumble.quiz_command_receipts(actor_id,request_id,fingerprint,result)
    values(p_actor,p_request,p_receipt->>'fingerprint',p_receipt->'result');
  end if;
 end if;
 if next_body is distinct from body then update joumble.quiz_engine_state set state=next_body where id=1;end if;
 return joumble.quiz_scoped_head(false);
end$$;

revoke all on function joumble.quiz_storage_revision(),joumble.quiz_scoped_head(boolean),joumble.quiz_scoped_load(jsonb),joumble.quiz_scoped_receipt(uuid,text),joumble.quiz_scoped_code_exists(text),joumble.quiz_scope_resolve(text),joumble.quiz_scoped_commit(jsonb,jsonb,bigint,uuid,text,jsonb) from public;
do $grants$
begin
 if exists(select 1 from pg_roles where rolname='joumble_runtime') then
  revoke all on joumble.quiz_command_receipts from joumble_runtime;
  grant execute on function joumble.quiz_scoped_head(boolean),joumble.quiz_scoped_load(jsonb),joumble.quiz_scoped_receipt(uuid,text),joumble.quiz_scoped_code_exists(text),joumble.quiz_scope_resolve(text),joumble.quiz_scoped_commit(jsonb,jsonb,bigint,uuid,text,jsonb) to joumble_runtime;
 end if;
end
$grants$;
