-- Additive partitioned quiz storage. Apply after 20261101_quiz_scoped.sql.
-- Prepared locally only. Activation requires a no-traffic window and fresh backup.
-- This file owns its transaction; do not wrap it in an already open transaction.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';

create table if not exists joumble.quiz_partitioned_meta (
 id integer primary key check(id=1), revision bigint not null,
 legacy_revision bigint not null, legacy_sha256 text not null,
 source_counts jsonb not null, bootstrapped boolean not null,
 bootstrapped_at timestamptz not null default clock_timestamp()
);
create table if not exists joumble.quiz_partitioned_activities (
 id uuid primary key, workspace_id uuid not null, ordinal bigint not null,
 body jsonb not null check(jsonb_typeof(body)='object')
);
create index if not exists quiz_partitioned_activity_workspace on joumble.quiz_partitioned_activities(workspace_id,id);
create table if not exists joumble.quiz_partitioned_games (
 id uuid primary key, workspace_id uuid not null, activity_id uuid not null,
 code text not null unique, ordinal bigint not null,
 body jsonb not null check(jsonb_typeof(body)='object')
);
create index if not exists quiz_partitioned_game_workspace on joumble.quiz_partitioned_games(workspace_id,id);
create table if not exists joumble.quiz_partitioned_content (
 game_id uuid primary key references joumble.quiz_partitioned_games(id),
 body jsonb not null check(jsonb_typeof(body)='object')
);
create table if not exists joumble.quiz_partitioned_players (
 game_id uuid not null references joumble.quiz_partitioned_games(id),
 id uuid not null, actor_id uuid not null, ordinal bigint not null,
 body jsonb not null check(jsonb_typeof(body)='object'),
 primary key(game_id,id), unique(game_id,actor_id)
);
create table if not exists joumble.quiz_partitioned_answers (
 game_id uuid not null, player_id uuid not null, question_id text not null,
 body jsonb not null,
 primary key(game_id,player_id,question_id),
 foreign key(game_id,player_id) references joumble.quiz_partitioned_players(game_id,id)
);

create or replace function joumble.quiz_partitioned_game(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select g.body || jsonb_build_object('content',c.body,'players',coalesce((
  select jsonb_agg(p.body || jsonb_build_object('answers',coalesce((
   select jsonb_object_agg(a.question_id,a.body) from joumble.quiz_partitioned_answers a
    where a.game_id=p.game_id and a.player_id=p.id
  ),'{}'::jsonb)) order by p.ordinal)
  from joumble.quiz_partitioned_players p where p.game_id=g.id
 ),'[]'::jsonb))
 from joumble.quiz_partitioned_games g join joumble.quiz_partitioned_content c on c.game_id=g.id where g.id=p_id
$$;

-- Owner-only diagnostic/export. Never used by the optimized runtime hot path.
create or replace function joumble.quiz_partitioned_export() returns jsonb
language sql stable security definer set search_path='' as $$
 select (s.state-array['activities','games','receipts']) || jsonb_build_object(
  'activities',coalesce((select jsonb_agg(a.body order by a.ordinal) from joumble.quiz_partitioned_activities a),'[]'::jsonb),
  'games',coalesce((select jsonb_agg(joumble.quiz_partitioned_game(g.id) order by g.ordinal) from joumble.quiz_partitioned_games g),'[]'::jsonb),
  'receipts',(s.state->'receipts') || coalesce((select jsonb_object_agg(r.actor_id::text||':'||r.request_id,jsonb_build_object('fingerprint',r.fingerprint,'result',r.result)) from joumble.quiz_command_receipts r),'{}'::jsonb)
 ) from joumble.quiz_engine_state s where s.id=1
$$;

do $bootstrap$
declare source jsonb; legacy_rev bigint; rebuilt jsonb; mark joumble.quiz_partitioned_meta%rowtype;
begin
 -- Lock the original before reading the marker or copying any source.
 select state,revision into strict source,legacy_rev from joumble.quiz_engine_state where id=1 for update;
 select * into mark from joumble.quiz_partitioned_meta where id=1 for update;
 if found then
  if not mark.bootstrapped or mark.legacy_revision<>legacy_rev
     or mark.legacy_sha256<>encode(sha256(convert_to(source::text,'UTF8')),'hex') then
   raise exception 'partitioned_bootstrap_marker_mismatch';
  end if;
  -- Re-running NEVER imports the stale archive over current answers.
  return;
 end if;
 if exists(select 1 from joumble.quiz_partitioned_activities) or exists(select 1 from joumble.quiz_partitioned_games)
    or exists(select 1 from joumble.quiz_partitioned_content) or exists(select 1 from joumble.quiz_partitioned_players)
    or exists(select 1 from joumble.quiz_partitioned_answers) then raise exception 'partitioned_bootstrap_not_empty';end if;
 if jsonb_typeof(source->'activities') is distinct from 'array' or jsonb_typeof(source->'games') is distinct from 'array'
    or jsonb_typeof(source->'receipts') is distinct from 'object' then raise exception 'partitioned_invalid_source';end if;
 if exists(select 1 from jsonb_array_elements(source->'games') g where jsonb_typeof(g->'content') is distinct from 'object' or jsonb_typeof(g->'players') is distinct from 'array') then raise exception 'partitioned_invalid_game';end if;
 if exists(select 1 from jsonb_array_elements(source->'games') g cross join lateral jsonb_array_elements(g->'players') p where jsonb_typeof(p->'answers') is distinct from 'object') then raise exception 'partitioned_invalid_player';end if;

 insert into joumble.quiz_partitioned_activities(id,workspace_id,ordinal,body)
  select (a->>'id')::uuid,(a->>'workspaceId')::uuid,n,a from jsonb_array_elements(source->'activities') with ordinality x(a,n);
 insert into joumble.quiz_partitioned_games(id,workspace_id,activity_id,code,ordinal,body)
  select (g->>'id')::uuid,(g->>'workspaceId')::uuid,(g->>'activityId')::uuid,g->>'code',n,g-array['content','players'] from jsonb_array_elements(source->'games') with ordinality x(g,n);
 insert into joumble.quiz_partitioned_content(game_id,body)
  select (g->>'id')::uuid,g->'content' from jsonb_array_elements(source->'games') g;
 insert into joumble.quiz_partitioned_players(game_id,id,actor_id,ordinal,body)
  select (g->>'id')::uuid,(p->>'id')::uuid,(p->>'actorId')::uuid,n,p-'answers'
  from jsonb_array_elements(source->'games') g cross join lateral jsonb_array_elements(g->'players') with ordinality x(p,n);
 insert into joumble.quiz_partitioned_answers(game_id,player_id,question_id,body)
  select (g->>'id')::uuid,(p->>'id')::uuid,a.key,a.value
  from jsonb_array_elements(source->'games') g cross join lateral jsonb_array_elements(g->'players') p cross join lateral jsonb_each(p->'answers') a;
 rebuilt:=joumble.quiz_partitioned_export();
 if (rebuilt-'receipts') is distinct from (source-'receipts') then raise exception 'partitioned_backfill_mismatch';end if;
 if (select state from joumble.quiz_engine_state where id=1) is distinct from source then raise exception 'partitioned_archive_changed';end if;
 insert into joumble.quiz_partitioned_meta(id,revision,legacy_revision,legacy_sha256,source_counts,bootstrapped)
 values(1,legacy_rev,legacy_rev,encode(sha256(convert_to(source::text,'UTF8')),'hex'),jsonb_build_object(
  'activities',jsonb_array_length(source->'activities'),'games',jsonb_array_length(source->'games'),
  'players',(select count(*) from joumble.quiz_partitioned_players),'answers',(select count(*) from joumble.quiz_partitioned_answers)
 ),true);
end
$bootstrap$;

create or replace function joumble.quiz_partitioned_lock() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='TRUNCATE' then raise exception 'partitioned_maintenance_required';end if;
 perform 1 from joumble.quiz_partitioned_meta where id=1 and bootstrapped for update;
 if not found then raise exception 'partitioned_not_ready';end if;
 return null;
end$$;
create or replace function joumble.quiz_partitioned_revision() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update joumble.quiz_partitioned_meta set revision=revision+1 where id=1 and bootstrapped;
 if not found then raise exception 'partitioned_not_ready';end if;
 return null;
end$$;
create or replace function joumble.quiz_partitioned_legacy_readonly() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from joumble.quiz_partitioned_meta where id=1 and bootstrapped) then raise exception 'partitioned_legacy_read_only';end if;
 if tg_op='DELETE' then return old;else return new;end if;
end$$;

do $triggers$
declare name text;
begin
 foreach name in array array['quiz_partitioned_activities','quiz_partitioned_games','quiz_partitioned_content','quiz_partitioned_players','quiz_partitioned_answers'] loop
  execute format('drop trigger if exists partitioned_lock on joumble.%I',name);
  execute format('create trigger partitioned_lock before insert or update or delete or truncate on joumble.%I for each statement execute function joumble.quiz_partitioned_lock()',name);
  execute format('drop trigger if exists partitioned_revision on joumble.%I',name);
  execute format('create trigger partitioned_revision after insert or update or delete on joumble.%I for each row execute function joumble.quiz_partitioned_revision()',name);
 end loop;
end
$triggers$;
drop trigger if exists partitioned_legacy_readonly on joumble.quiz_engine_state;
create trigger partitioned_legacy_readonly before insert or update or delete on joumble.quiz_engine_state for each row execute function joumble.quiz_partitioned_legacy_readonly();
drop trigger if exists partitioned_legacy_no_truncate on joumble.quiz_engine_state;
create trigger partitioned_legacy_no_truncate before truncate on joumble.quiz_engine_state for each statement execute function joumble.quiz_partitioned_legacy_readonly();

create or replace function joumble.quiz_scoped_head(p_lock boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare rev bigint;
begin
 if p_lock then select revision into strict rev from joumble.quiz_partitioned_meta where id=1 and bootstrapped for update;
 else select revision into strict rev from joumble.quiz_partitioned_meta where id=1 and bootstrapped;end if;
 return jsonb_build_object('revision',rev::text,'now',(extract(epoch from clock_timestamp())*1000)::text);
end$$;
create or replace function joumble.quiz_scope_resolve(p_key text) returns uuid
language sql stable security definer set search_path='' as $$
 select g.id from joumble.quiz_partitioned_games g
 where g.id=case when p_key ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p_key::uuid else null end or g.code=upper(p_key) limit 1
$$;
create or replace function joumble.quiz_scoped_code_exists(p_code text) returns boolean
language sql stable security definer set search_path='' as $$select exists(select 1 from joumble.quiz_partitioned_games where code=p_code)$$;

create or replace function joumble.quiz_scoped_load(p_scope jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare activities jsonb:='[]';games jsonb:='[]';kind text:=p_scope->>'kind';lim integer;page_offset integer;page jsonb:='{}';game_id uuid;
begin
 if kind='game' then
  game_id:=joumble.quiz_scope_resolve(p_scope->>'key');
  if game_id is not null then games:=jsonb_build_array(joumble.quiz_partitioned_game(game_id));end if;
 elsif kind='activity' then
  select coalesce(jsonb_agg(a.body),'[]') into activities from joumble.quiz_partitioned_activities a where a.id::text=p_scope->>'key';
 elsif kind='createSession' then
  select coalesce(jsonb_agg(a.body),'[]') into activities from joumble.quiz_partitioned_activities a where a.id::text=p_scope->>'activityId';
 elsif kind='catalogue' then
  perform set_config('joumble.actor_id',p_scope->>'actorId',true);
  if not joumble.quiz_is_organizer() then raise exception 'forbidden';end if;
  lim:=least(100,greatest(1,coalesce((p_scope->>'limit')::integer,100)));
  page_offset:=coalesce((p_scope->>'offset')::integer,0);
  if page_offset<0 or page_offset>1000000 then raise exception 'invalid_cursor';end if;
  select coalesce(jsonb_agg(x order by x->>'id'),'[]') into activities from (
   select a.body x from joumble.quiz_partitioned_activities a
   where joumble.quiz_can_access(a.workspace_id,'prepare') or joumble.quiz_can_access(a.workspace_id,'animate') order by a.id limit lim+1 offset page_offset
  ) found;
  select coalesce(jsonb_agg(x order by x->>'id'),'[]') into games from (
   select joumble.quiz_partitioned_game(g.id) x from joumble.quiz_partitioned_games g
   where joumble.quiz_can_access(g.workspace_id,'prepare') or joumble.quiz_can_access(g.workspace_id,'animate') or joumble.quiz_can_access(g.workspace_id,'results') order by g.id limit lim+1 offset page_offset
  ) found;
  if jsonb_array_length(activities)>lim or jsonb_array_length(games)>lim then page:=jsonb_build_object('nextCursor',(page_offset+lim)::text);end if;
  select coalesce(jsonb_agg(x order by n),'[]') into activities from (select x,n from jsonb_array_elements(activities) with ordinality e(x,n) order by n limit lim) p;
  select coalesce(jsonb_agg(x order by n),'[]') into games from (select x,n from jsonb_array_elements(games) with ordinality e(x,n) order by n limit lim) p;
 else raise exception 'scoped_storage_required';end if;
 return jsonb_build_object('activities',activities,'games',games,'receipts','{}'::jsonb)
  ||case when kind='catalogue' then jsonb_build_object('cataloguePage',page) else '{}'::jsonb end;
end$$;

-- Owner-only writer helper. Filters unchanged records BEFORE UPSERT.
create or replace function joumble.quiz_partitioned_write_game(p_game jsonb,p_new boolean) returns void
language plpgsql security definer set search_path='' as $$
declare gid uuid:=(p_game->>'id')::uuid; incoming_header jsonb:=p_game-array['content','players'];
begin
 if jsonb_typeof(p_game->'content') is distinct from 'object' or jsonb_typeof(p_game->'players') is distinct from 'array' then raise exception 'invalid_scope';end if;
 if exists(select 1 from jsonb_array_elements(p_game->'players') p where jsonb_typeof(p->'answers') is distinct from 'object') then raise exception 'invalid_scope';end if;
 if (select count(distinct p->>'id') from jsonb_array_elements(p_game->'players') p)<>jsonb_array_length(p_game->'players') then raise exception 'invalid_scope';end if;
 if exists(select 1 from joumble.quiz_partitioned_players old where old.game_id=gid and not exists(select 1 from jsonb_array_elements(p_game->'players') p where p->>'id'=old.id::text and p->>'actorId'=old.actor_id::text)) then raise exception 'invalid_scope';end if;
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

create or replace function joumble.quiz_scoped_commit(p_scope jsonb,p_state jsonb,p_expected bigint,p_actor uuid default null,p_request text default null,p_receipt jsonb default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare rev bigint;kind text:=p_scope->>'kind';item jsonb;old_item jsonb;gid uuid;existing_receipt jsonb;aid uuid;
begin
 select revision into strict rev from joumble.quiz_partitioned_meta where id=1 and bootstrapped for update;
 if rev<>p_expected then raise exception 'conflict_storage';end if;
 if jsonb_typeof(p_state->'activities') is distinct from 'array' or jsonb_typeof(p_state->'games') is distinct from 'array'
    or jsonb_array_length(p_state->'activities')>1 or jsonb_array_length(p_state->'games')>1 then raise exception 'invalid_scope';end if;
 if kind='game' then
  if jsonb_array_length(p_state->'games')<>1 or jsonb_array_length(p_state->'activities')<>0 then raise exception 'invalid_scope';end if;
  item:=p_state->'games'->0;gid:=joumble.quiz_scope_resolve(p_scope->>'key');
  select body into old_item from joumble.quiz_partitioned_games where id=gid;
  if old_item is null or item->>'id' is distinct from old_item->>'id' or item->>'code' is distinct from old_item->>'code'
     or item->>'workspaceId' is distinct from old_item->>'workspaceId' or item->>'activityId' is distinct from old_item->>'activityId' then raise exception 'invalid_scope';end if;
  perform joumble.quiz_partitioned_write_game(item,false);
 elsif kind='activity' then
  if jsonb_array_length(p_state->'activities')<>1 or jsonb_array_length(p_state->'games')<>0 then raise exception 'invalid_scope';end if;
  item:=p_state->'activities'->0;aid:=(item->>'id')::uuid;
  if p_scope->>'key' is not null and item->>'id' is distinct from p_scope->>'key' then raise exception 'invalid_scope';end if;
  select body into old_item from joumble.quiz_partitioned_activities where id=aid;
  if old_item is null then
   if p_scope->>'key' is not null then raise exception 'not_found';end if;
   insert into joumble.quiz_partitioned_activities(id,workspace_id,ordinal,body) values(aid,(item->>'workspaceId')::uuid,(select coalesce(max(ordinal),0)+1 from joumble.quiz_partitioned_activities),item);
  else
   if old_item->>'workspaceId' is distinct from item->>'workspaceId' then raise exception 'invalid_scope';end if;
   update joumble.quiz_partitioned_activities set body=item where id=aid and body is distinct from item;
  end if;
 elsif kind='createSession' then
  if jsonb_array_length(p_state->'games')<>1 or jsonb_array_length(p_state->'activities')<>1 then raise exception 'invalid_scope';end if;
  item:=p_state->'games'->0;
  select body into old_item from joumble.quiz_partitioned_activities where id::text=p_scope->>'activityId';
  if old_item is null or p_state->'activities'->0 is distinct from old_item or item->>'activityId' is distinct from p_scope->>'activityId'
     or item->>'workspaceId' is distinct from old_item->>'workspaceId' then raise exception 'invalid_scope';end if;
  perform joumble.quiz_partitioned_write_game(item,true);
 else raise exception 'invalid_scope';end if;
 if p_receipt is not null then
  if p_actor is null or p_request is null or jsonb_typeof(p_receipt->'fingerprint') is distinct from 'string' or not p_receipt ? 'result' then raise exception 'invalid_request_id';end if;
  existing_receipt:=joumble.quiz_scoped_receipt(p_actor,p_request);
  if existing_receipt is not null and existing_receipt is distinct from p_receipt then raise exception 'conflict_request';end if;
  if existing_receipt is null then insert into joumble.quiz_command_receipts(actor_id,request_id,fingerprint,result) values(p_actor,p_request,p_receipt->>'fingerprint',p_receipt->'result');end if;
 end if;
 return joumble.quiz_scoped_head(false);
end$$;

do $security$
declare name text;role_name text;
begin
 foreach name in array array['quiz_partitioned_meta','quiz_partitioned_activities','quiz_partitioned_games','quiz_partitioned_content','quiz_partitioned_players','quiz_partitioned_answers'] loop
  execute format('alter table joumble.%I enable row level security',name);
  execute format('revoke all on joumble.%I from public',name);
  foreach role_name in array array['joumble_runtime','joumble_actor','joumble_guest','anon','authenticated','service_role'] loop
   if exists(select 1 from pg_roles where rolname=role_name) then execute format('revoke all on joumble.%I from %I',name,role_name);end if;
  end loop;
 end loop;
 foreach role_name in array array['joumble_runtime','joumble_actor','joumble_guest','anon','authenticated','service_role'] loop
  if exists(select 1 from pg_roles where rolname=role_name) then
   execute format('revoke all on function joumble.quiz_engine_load(),joumble.quiz_engine_save(jsonb) from %I',role_name);
  end if;
 end loop;
end
$security$;
revoke all on function joumble.quiz_engine_load(),joumble.quiz_engine_save(jsonb),joumble.quiz_partitioned_game(uuid),joumble.quiz_partitioned_export(),joumble.quiz_partitioned_lock(),joumble.quiz_partitioned_revision(),joumble.quiz_partitioned_legacy_readonly(),joumble.quiz_partitioned_write_game(jsonb,boolean) from public;
-- Public scoped function signatures/grants remain those of A1. No extra runtime
-- grant to full exports, low-level writers or physical tables is introduced.
commit;
