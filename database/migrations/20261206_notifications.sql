-- Organizer notifications: what asks for the organizer's attention, computed from the current
-- state, and the notifications the organizer already read. Only the read marks are stored.
-- Additive and idempotent; apply after 20261205_challenge_image.sql.

create table if not exists joumble.notification_reads(
 user_id uuid not null,
 key text not null check(length(key) between 1 and 200),
 read_at timestamptz not null default clock_timestamp(),
 primary key(user_id,key));
create index if not exists notification_reads_age on joumble.notification_reads(read_at);
alter table joumble.notification_reads enable row level security;
revoke all on joumble.notification_reads from public,joumble_guest,joumble_actor,joumble_runtime;

-- A key names one event: a new event of the same thing gets a new key, so it shows unread again.
create or replace function joumble.notification_items(p_actor uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare items jsonb; quiz jsonb:='[]'::jsonb;
begin
 select coalesce(jsonb_agg(x),'[]'::jsonb) into items from (
  -- Account requests waiting for an administrator.
  select jsonb_build_object('key','account:'||r.id||':'||r.attempts,'kind','account','request',true,'title',r.name,'detail',r.organisation,'at',r.created_at) x
   from joumble.account_requests r
   where r.status='pending' and exists(select 1 from joumble.organizers o where o.user_id=p_actor and o.active and o.role='admin')
  -- A quiz space invitation waiting for this account.
  union all select jsonb_build_object('key','invite:'||i.id,'kind','invite','request',true,'title',w.name,'at',i.created_at)
   from joumble.quiz_invitations i join joumble.quiz_workspaces w on w.id=i.workspace_id
   where i.target_id=p_actor and i.accepted_at is null and i.revoked_at is null and i.expires_at>clock_timestamp()
  -- Someone joined a quiz space this account owns.
  union all select jsonb_build_object('key','member:'||i.id,'kind','member','title',w.name,'detail',coalesce(ar.name,oc.email,''),'at',i.accepted_at)
   from joumble.quiz_invitations i join joumble.quiz_workspaces w on w.id=i.workspace_id
   left join joumble.account_requests ar on ar.user_id=i.target_id
   left join joumble.organizer_contacts oc on oc.user_id=i.target_id
   where w.owner_id=p_actor and i.accepted_at>clock_timestamp()-interval '14 days'
  -- Challenge games: time over with proofs to review, proofs arriving while the game runs,
  -- and results of a game finished in the last two weeks.
  union all select case
    when joumble.effective_state(s)='review' then jsonb_build_object('key','review:'||s.id,'kind','review','title',s.title,'code',s.code,'id',s.id,'count',p.n,'at',s.ends_at)
    when joumble.effective_state(s)='running' then jsonb_build_object('key','proofs:'||s.id||':'||p.last_seq,'kind','proofs','title',s.title,'code',s.code,'id',s.id,'count',p.n,'at',p.last_at)
    else jsonb_build_object('key','finished:challenge:'||s.id,'kind','finished','title',s.title,'code',s.code,'id',s.id,'game','challenge','at',least(s.ends_at,clock_timestamp())) end
   from joumble.sessions s
   cross join lateral (select count(*) n,max(b.received_at) last_at,max(b.receipt_seq) last_seq from joumble.submissions b where b.session_id=s.id and b.status='pending') p
   where s.owner_id=p_actor and s.archived_at is null and (
    joumble.effective_state(s)='review'
    or (joumble.effective_state(s)='running' and p.n>0)
    or (s.state='finished' and s.ends_at>clock_timestamp()-interval '14 days'))) e;
 if to_regclass('joumble.quiz_partitioned_games') is not null then
  execute $q$select coalesce(jsonb_agg(jsonb_build_object('key','finished:quiz:'||g.id,'kind','finished','title',g.body->>'title','code',g.code,'id',g.id,'game','quiz',
    'at',to_timestamp((g.body->>'phaseStartedAt')::double precision/1000))),'[]'::jsonb)
   from joumble.quiz_partitioned_games g join joumble.quiz_workspaces w on w.id=g.workspace_id
   where w.owner_id=$1 and g.body->>'phase'='finished' and g.body->>'archivedAt' is null and (g.body->>'phaseStartedAt') ~ '^[0-9.]+$'
    and to_timestamp((g.body->>'phaseStartedAt')::double precision/1000)>clock_timestamp()-interval '14 days'$q$
   into quiz using p_actor;
 end if;
 return coalesce((select jsonb_agg(v order by v->>'at' desc) from (select v from jsonb_array_elements(items||quiz) v order by v->>'at' desc limit 50) recent),'[]'::jsonb);
end$$;

create or replace function joumble.notifications(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); v_keys text[];
begin
 if actor is null then raise exception 'unauthenticated';end if;
 if not joumble.is_organizer_identity(actor) then raise exception 'forbidden';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid_payload';end if;
 if p_action='list' then
  return jsonb_build_object('items',coalesce((select jsonb_agg(v||jsonb_build_object('read',exists(select 1 from joumble.notification_reads n where n.user_id=actor and n.key=v->>'key')) order by t.ord)
   from jsonb_array_elements(joumble.notification_items(actor)) with ordinality t(v,ord)),'[]'::jsonb));
 elsif p_action='read' then
  if jsonb_typeof(p_payload->'keys') is distinct from 'array' or jsonb_array_length(p_payload->'keys') not between 1 and 100 then raise exception 'invalid_payload';end if;
  select array_agg(k) into v_keys from jsonb_array_elements_text(p_payload->'keys') k;
  if exists(select 1 from unnest(v_keys) k where length(k) not between 1 and 200) then raise exception 'invalid_payload';end if;
 elsif p_action='read_all' then
  select array_agg(v->>'key') into v_keys from jsonb_array_elements(joumble.notification_items(actor)) v;
 else raise exception 'invalid_action';
 end if;
 insert into joumble.notification_reads(user_id,key) select actor,k from unnest(coalesce(v_keys,'{}'::text[])) k on conflict do nothing;
 -- A mark outlives its event by little: old ones go, and an account keeps 1,000 at most.
 delete from joumble.notification_reads where read_at<clock_timestamp()-interval '90 days';
 delete from joumble.notification_reads where user_id=actor and key in (
  select key from joumble.notification_reads where user_id=actor order by read_at desc offset 1000);
 return jsonb_build_object('read',coalesce(cardinality(v_keys),0));
end$$;

revoke all on function joumble.notification_items(uuid),joumble.notifications(text,jsonb) from public;
grant execute on function joumble.notifications(text,jsonb) to joumble_actor;
create or replace function public.joumble_notifications(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select joumble.notifications(p_action,p_payload)$$;
revoke all on function public.joumble_notifications(text,jsonb) from public;
grant execute on function public.joumble_notifications(text,jsonb) to joumble_actor;
