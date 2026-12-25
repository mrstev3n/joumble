-- Organizer templates: an activity an organizer saved to start other activities from, with a
-- name, a short summary and a cover. The template keeps the activity's content as the editors
-- load it; using it opens a new activity, never the template itself.
-- Additive and idempotent; apply after 20261206_notifications.sql.

create table if not exists joumble.organizer_templates(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references joumble.identities(id),
 kind text not null check(kind in ('challenge','quiz')),
 title text not null check(length(title) between 1 and 120),
 summary text not null default '' check(length(summary)<=300),
 theme text not null check(theme in ('culture','monde','sciences','prevention','equipe','atelier')),
 motif text not null check(motif ~ '^[a-z]{1,30}$'),
 cover jsonb check(cover is null or jsonb_typeof(cover)='object'),
 preview jsonb not null default '[]'::jsonb check(jsonb_typeof(preview)='array'),
 item_count integer not null default 0 check(item_count between 0 and 500),
 -- Images in a quiz, or photo proofs in challenges: the catalogue's « with images » filter.
 visual boolean not null default false,
 payload jsonb not null check(jsonb_typeof(payload)='object'),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp());
create index if not exists organizer_templates_owner on joumble.organizer_templates(owner_id,updated_at desc);
alter table joumble.organizer_templates enable row level security;
revoke all on joumble.organizer_templates from public,joumble_guest,joumble_actor,joumble_runtime;

create or replace function joumble.organizer_template_json(t joumble.organizer_templates) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',t.id,'kind',t.kind,'title',t.title,'summary',t.summary,'theme',t.theme,'motif',t.motif,
  'cover',t.cover,'preview',t.preview,'itemCount',t.item_count,'visual',t.visual,'createdAt',t.created_at,'updatedAt',t.updated_at)$$;

create or replace function joumble.saved_templates(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=joumble.actor_id(); v joumble.organizer_templates; c jsonb;
begin
 if actor is null then raise exception 'unauthenticated';end if;
 if not joumble.is_organizer_identity(actor) then raise exception 'forbidden';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid_payload';end if;
 if p_action='list' then
  return jsonb_build_object('templates',coalesce((select jsonb_agg(joumble.organizer_template_json(t) order by t.updated_at desc)
   from joumble.organizer_templates t where t.owner_id=actor),'[]'::jsonb));
 end if;
 if p_action in ('get','delete') or p_payload->>'id' is not null then
  if coalesce(p_payload->>'id','') !~* '^[a-f0-9-]{36}$' then raise exception 'invalid_payload';end if;
 end if;
 if p_action='get' then
  select * into v from joumble.organizer_templates where id=(p_payload->>'id')::uuid and owner_id=actor;
  if v.id is null then raise exception 'not_found';end if;
  return joumble.organizer_template_json(v)||jsonb_build_object('payload',v.payload);
 elsif p_action='delete' then
  delete from joumble.organizer_templates where id=(p_payload->>'id')::uuid and owner_id=actor;
  if not found then raise exception 'not_found';end if;
  return jsonb_build_object('deleted',true);
 elsif p_action<>'save' then raise exception 'invalid_action';
 end if;
 -- save: creates a template, or replaces one of the organizer's own.
 c:=p_payload->'cover';
 if c='null'::jsonb then c:=null;end if;
 if p_payload->>'kind' not in ('challenge','quiz')
    or length(btrim(coalesce(p_payload->>'title',''))) not between 1 and 120
    or length(coalesce(p_payload->>'summary',''))>300
    or coalesce(p_payload->>'theme','') not in ('culture','monde','sciences','prevention','equipe','atelier')
    or coalesce(p_payload->>'motif','') !~ '^[a-z]{1,30}$'
    or jsonb_typeof(p_payload->'payload') is distinct from 'object'
    or length((p_payload->'payload')::text)>200000
    or jsonb_typeof(p_payload->'preview') is distinct from 'array'
    or jsonb_array_length(p_payload->'preview')>2
    or exists(select 1 from jsonb_array_elements(p_payload->'preview') e where jsonb_typeof(e)<>'string' or length(e#>>'{}')>200)
    or coalesce(p_payload->>'itemCount','') !~ '^[0-9]{1,3}$' or (p_payload->>'itemCount')::integer>500
    or jsonb_typeof(p_payload->'visual') is distinct from 'boolean'
 then raise exception 'invalid_payload';end if;
 -- A cover picture is an image of one of the organizer's spaces, read through the media access.
 if c is not null and (coalesce(c->>'workspaceId','') !~* '^[a-f0-9-]{36}$'
    or coalesce(c->>'id','') !~ '^[A-Za-z0-9_-]{1,100}$'
    or coalesce(c->>'version','') !~ '^[0-9]{1,9}$'
    or (select count(*) from jsonb_object_keys(c))<>3) then raise exception 'invalid_payload';end if;
 if p_payload->>'id' is not null then
  update joumble.organizer_templates set kind=p_payload->>'kind',title=btrim(p_payload->>'title'),summary=btrim(coalesce(p_payload->>'summary','')),
   theme=p_payload->>'theme',motif=p_payload->>'motif',cover=c,preview=p_payload->'preview',item_count=(p_payload->>'itemCount')::integer,
   visual=(p_payload->>'visual')::boolean,payload=p_payload->'payload',updated_at=clock_timestamp()
   where id=(p_payload->>'id')::uuid and owner_id=actor returning * into v;
  if v.id is null then raise exception 'not_found';end if;
 else
  if (select count(*) from joumble.organizer_templates where owner_id=actor)>=50 then raise exception 'conflict_template_limit';end if;
  insert into joumble.organizer_templates(owner_id,kind,title,summary,theme,motif,cover,preview,item_count,visual,payload)
   values(actor,p_payload->>'kind',btrim(p_payload->>'title'),btrim(coalesce(p_payload->>'summary','')),p_payload->>'theme',p_payload->>'motif',
    c,p_payload->'preview',(p_payload->>'itemCount')::integer,(p_payload->>'visual')::boolean,p_payload->'payload') returning * into v;
 end if;
 return joumble.organizer_template_json(v);
end$$;

revoke all on function joumble.organizer_template_json(joumble.organizer_templates),joumble.saved_templates(text,jsonb) from public;
grant execute on function joumble.saved_templates(text,jsonb) to joumble_actor;
create or replace function public.joumble_templates(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select joumble.saved_templates(p_action,p_payload)$$;
revoke all on function public.joumble_templates(text,jsonb) from public;
grant execute on function public.joumble_templates(text,jsonb) to joumble_actor;
