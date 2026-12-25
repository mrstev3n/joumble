-- Local synthetic harness only; never part of a provider migration.
create table joumble.budget_write_audit(
  table_name text not null,
  operation text not null,
  row_image_bytes integer not null
);
create function joumble.budget_record_write() returns trigger
language plpgsql set search_path='' as $$
begin
  if current_setting('joumble.budget_recording',true)='off' then return null;end if;
  insert into joumble.budget_write_audit values(
    tg_table_name,tg_op,octet_length(to_jsonb(new)::text)
  );
  return null;
end$$;
do $audit$
declare name text;
begin
  foreach name in array array[
    'quiz_engine_state','quiz_partitioned_meta','quiz_partitioned_activities',
    'quiz_partitioned_games','quiz_partitioned_content','quiz_partitioned_players',
    'quiz_partitioned_answers','quiz_command_receipts'
  ] loop
    execute format('create trigger budget_write_audit after insert or update on joumble.%I for each row execute function joumble.budget_record_write()',name);
  end loop;
end
$audit$;
