-- Challenge proof: each task asks for an on-site check (as before), a photo or a text.
-- Photos and texts stay in this database, readable only by the session owner, and are
-- erased 30 days after the game. Additive and idempotent; the v1 command is unchanged.

alter table joumble.tasks add column if not exists proof text not null default 'onsite';
DO $$begin
 if not exists(select 1 from pg_constraint where conname='joumble_tasks_proof_kind') then
  alter table joumble.tasks add constraint joumble_tasks_proof_kind check(proof in('onsite','photo','text'));
 end if;
end$$;

create table if not exists joumble.submission_proofs(
 submission_id uuid primary key references joumble.submissions(id) on delete cascade,
 kind text not null check(kind in('photo','text')),
 body text check(body is null or length(body) between 1 and 1000),
 mime text check(mime is null or mime in('image/jpeg','image/webp')),
 bytes bytea check(bytes is null or octet_length(bytes) between 1 and 1048576),
 created_at timestamptz not null default clock_timestamp(),
 check((kind='text' and body is not null and bytes is null and mime is null)
    or (kind='photo' and bytes is not null and mime is not null and body is null))
);
alter table joumble.submission_proofs enable row level security;
revoke all on joumble.submission_proofs from public;

create or replace function joumble.proof_retention() returns interval language sql immutable set search_path='' as $$select interval '30 days'$$;

-- An activity may only name the three known proof kinds.
create or replace function joumble.guard_task_proof() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from jsonb_array_elements(coalesce(new.config->'tasks','[]'::jsonb)) t
   where t ? 'proof' and coalesce(t->>'proof','') not in('onsite','photo','text')) then
  raise exception 'invalid_task';
 end if;
 return new;
end$$;
drop trigger if exists joumble_guard_task_proof on joumble.activities;
create trigger joumble_guard_task_proof before insert or update of config on joumble.activities
 for each row execute function joumble.guard_task_proof();

-- The v1 command copies title, description and points; the proof kind follows the activity.
create or replace function joumble.task_proof_from_activity() returns trigger language plpgsql set search_path='' as $$
begin
 select coalesce(t->>'proof','onsite') into new.proof
  from joumble.sessions s join joumble.activities a on a.id=s.activity_id,
   jsonb_array_elements(coalesce(a.config->'tasks','[]'::jsonb)) t
  where s.id=new.session_id and t->>'id'=new.id::text limit 1;
 new.proof:=coalesce(new.proof,'onsite');
 return new;
end$$;
drop trigger if exists joumble_task_proof_from_activity on joumble.tasks;
create trigger joumble_task_proof_from_activity before insert on joumble.tasks
 for each row execute function joumble.task_proof_from_activity();

-- A submission to a photo or text task must carry its proof by the end of the transaction.
create or replace function joumble.require_submission_proof() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from joumble.tasks t where t.session_id=new.session_id and t.id=new.task_id and t.proof<>'onsite')
  and not exists(select 1 from joumble.submission_proofs p where p.submission_id=new.id) then
  raise exception 'invalid_proof';
 end if;
 return null;
end$$;
drop trigger if exists joumble_require_submission_proof on joumble.submissions;
create constraint trigger joumble_require_submission_proof after insert on joumble.submissions
 deferrable initially deferred for each row execute function joumble.require_submission_proof();

create or replace function joumble.purge_proofs() returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 delete from joumble.submission_proofs p using joumble.submissions u, joumble.sessions s
  where u.id=p.submission_id and s.id=u.session_id
   and coalesce(s.ends_at,s.created_at)<clock_timestamp()-joumble.proof_retention();
 get diagnostics n=row_count;
 return n;
end$$;

create or replace function joumble.session_json(s joumble.sessions) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'code',s.code,'title',s.title,'description',s.description,'state',joumble.effective_state(s),'mode',s.mode,'version',s.config_version,'durationMinutes',s.duration_minutes,'capacity',s.capacity,'speedBonus',s.speed_bonus,'startedAt',s.started_at,'endsAt',s.ends_at,'revision',s.revision,'archivedAt',s.archived_at,'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'description',t.description,'points',t.points,'proof',t.proof) order by t.position) from joumble.tasks t where t.session_id=s.id),'[]'::jsonb))
$$;

-- Submit with a proof: checks the kind, then runs the unchanged v1 submit in the same transaction.
create or replace function joumble.submit_proof(p_payload jsonb,p_request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare t joumble.tasks; kind text:=p_payload->>'proofKind'; result jsonb; entity uuid; raw bytea;
begin
 perform joumble.purge_proofs();
 if p_payload->>'sessionId' !~* '^[0-9a-f-]{36}$' or p_payload->>'taskId' !~* '^[0-9a-f-]{36}$' then raise exception 'invalid_payload';end if;
 select * into t from joumble.tasks where session_id=(p_payload->>'sessionId')::uuid and id=(p_payload->>'taskId')::uuid;
 if not found then raise exception 'not_found';end if;
 if t.proof='onsite' or kind is distinct from t.proof then raise exception 'invalid_proof';end if;
 if kind='text' and coalesce(length(trim(p_payload->>'proofText')),0) not between 1 and 1000 then raise exception 'invalid_proof';end if;
 if kind='photo' then
  if p_payload->>'proofMime' not in('image/jpeg','image/webp') then raise exception 'invalid_proof';end if;
  begin raw:=decode(p_payload->>'proofPhoto','base64');
  exception when others then raise exception 'invalid_proof';end;
  if raw is null or octet_length(raw) not between 1 and 1048576 then raise exception 'invalid_proof';end if;
 end if;
 result:=joumble.command('submit',p_payload-'proofKind'-'proofText'-'proofPhoto'-'proofMime',p_request_id);
 entity:=(result->>'submissionId')::uuid;
 if entity is not null then
  insert into joumble.submission_proofs(submission_id,kind,body,mime,bytes)
   values(entity,kind,case when kind='text' then trim(p_payload->>'proofText') end,
    case when kind='photo' then p_payload->>'proofMime' end,case when kind='photo' then raw end)
   on conflict(submission_id) do nothing;
 end if;
 return result;
end$$;

-- The session owner reads one proof while reviewing.
create or replace function joumble.submission_proof(p_submission uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare p joumble.submission_proofs;
begin
 perform joumble.purge_proofs();
 if not exists(select 1 from joumble.submissions u join joumble.sessions s on s.id=u.session_id
   where u.id=p_submission and s.owner_id=joumble.actor_id()) then raise exception 'forbidden';end if;
 select * into p from joumble.submission_proofs where submission_id=p_submission;
 -- Erased or never sent: answer null so the purge above is kept.
 if not found then return null;end if;
 return jsonb_build_object('kind',p.kind,'text',p.body,'mime',p.mime,
  'photo',case when p.bytes is null then null else replace(encode(p.bytes,'base64'),E'\n','') end);
end$$;

create or replace function public.joumble_submit_proof(p_payload jsonb,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$select joumble.submit_proof(p_payload,p_request_id)$$;
create or replace function public.joumble_proof(p_submission uuid) returns jsonb language sql security invoker set search_path='' as $$select joumble.submission_proof(p_submission)$$;

revoke all on function joumble.proof_retention(),joumble.guard_task_proof(),joumble.task_proof_from_activity(),joumble.require_submission_proof(),joumble.purge_proofs(),joumble.submit_proof(jsonb,uuid),joumble.submission_proof(uuid) from public;
revoke all on function public.joumble_submit_proof(jsonb,uuid),public.joumble_proof(uuid) from public;
grant execute on function joumble.submit_proof(jsonb,uuid),joumble.submission_proof(uuid) to joumble_actor;
grant execute on function public.joumble_submit_proof(jsonb,uuid),public.joumble_proof(uuid) to joumble_actor;
grant execute on function joumble.purge_proofs() to joumble_runtime;
