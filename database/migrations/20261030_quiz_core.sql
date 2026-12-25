-- Additive local/server-owned quiz aggregate. No client table grants, no legacy mutation.
create schema if not exists joumble;
create table if not exists joumble.quiz_engine_state (
 id integer primary key check(id=1),
 revision bigint not null default 0,
 state jsonb not null default '{"activities":[],"games":[],"receipts":{}}'::jsonb
);
insert into joumble.quiz_engine_state(id) values(1) on conflict do nothing;
alter table joumble.quiz_engine_state enable row level security;
revoke all on joumble.quiz_engine_state from public;
-- Trusted Worker transaction adapter only. Never grant these to public/client roles.
create or replace function joumble.quiz_engine_load() returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;begin select state into result from joumble.quiz_engine_state where id=1 for update;return result;end$$;
create or replace function joumble.quiz_engine_save(p_state jsonb) returns void
language sql security definer set search_path='' as $$update joumble.quiz_engine_state set state=p_state,revision=revision+1 where id=1$$;
revoke all on function joumble.quiz_engine_load(),joumble.quiz_engine_save(jsonb) from public;
DO $$begin if exists(select 1 from pg_roles where rolname='joumble_runtime') then
 grant execute on function joumble.quiz_engine_load(),joumble.quiz_engine_save(jsonb) to joumble_runtime;
end if;end$$;
