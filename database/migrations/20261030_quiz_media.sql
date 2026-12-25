-- Private bytes in the existing PostgreSQL/PGlite database, no public storage/bucket.
-- Requires 20261030_quiz_access.sql. Immutable assets/versions; no deletion endpoint.
create table if not exists joumble.quiz_media_assets(
 id uuid primary key,
 workspace_id uuid not null references joumble.quiz_workspaces(id),
 created_at timestamptz not null default clock_timestamp()
);
create table if not exists joumble.quiz_media_versions(
 media_id uuid not null references joumble.quiz_media_assets(id),
 version integer not null check(version between 1 and 1000000),
 name text not null check(length(name) between 1 and 200),
 mime text not null check(mime in ('image/png','image/jpeg','image/webp')),
 bytes bytea not null check(octet_length(bytes) between 1 and 5242880),
 width integer not null check(width between 1 and 8192),
 height integer not null check(height between 1 and 8192),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 imported_by uuid not null references joumble.quiz_identities(id),
 import_id uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 check(width::bigint*height<=16000000),
 primary key(media_id,version),
 unique(imported_by,import_id)
);
alter table joumble.quiz_media_assets enable row level security;
alter table joumble.quiz_media_versions enable row level security;
revoke all on joumble.quiz_media_assets,joumble.quiz_media_versions from public;
create or replace function joumble.quiz_media_json(v joumble.quiz_media_versions,p_workspace uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',v.media_id,'version',v.version,'alt','','workspaceId',p_workspace,'name',v.name,'mime',v.mime,'byteLength',octet_length(v.bytes),'width',v.width,'height',v.height,'sha256',v.sha256)
$$;
-- Internal only: the HTTP module checks canonical role/phase snapshot BEFORE calling this.
-- No grant to guest/authenticated/actor. Never expose this as a generic public RPC.
create or replace function joumble.quiz_read_media(p_id uuid,p_version integer) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v joumble.quiz_media_versions; wid uuid;
begin
 select * into v from joumble.quiz_media_versions where media_id=p_id and version=p_version;
 if not found then raise exception 'not_found';end if;
 select workspace_id into wid from joumble.quiz_media_assets where id=p_id;
 return jsonb_build_object('metadata',joumble.quiz_media_json(v,wid),'base64',replace(encode(v.bytes,'base64'),E'\n',''));
end$$;
create or replace function joumble.quiz_media(p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 a uuid:=joumble.quiz_actor_id(); wid uuid; mid uuid; iid uuid;
 v joumble.quiz_media_versions; data bytea; hash text; used bigint; ver integer;
begin
 if a is null then raise exception 'unauthenticated';end if;
 if not joumble.quiz_is_organizer() then raise exception 'forbidden';end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'invalid_payload';end if;
 if p_action='get' then
  mid:=(p_payload->>'id')::uuid;
  select workspace_id into wid from joumble.quiz_media_assets where id=mid;
  perform joumble.quiz_require_permission(wid,'prepare');
  return joumble.quiz_read_media(mid,(p_payload->>'version')::integer);
 end if;
 wid:=(p_payload->>'workspaceId')::uuid;
 -- Exclusive workspace lock serializes imports/quota, access changes and grants.
 perform 1 from joumble.quiz_workspaces where id=wid for update;
 perform joumble.quiz_require_permission(wid,'prepare');
 if p_action='list' then
  return jsonb_build_object('media',coalesce((select jsonb_agg(joumble.quiz_media_json(x,wid) order by x.created_at,x.media_id,x.version) from joumble.quiz_media_versions x join joumble.quiz_media_assets m on m.id=x.media_id where m.workspace_id=wid),'[]'::jsonb));
 elsif p_action='import' then
  mid:=(p_payload->>'id')::uuid;iid:=(p_payload->>'importId')::uuid;
  if mid is null or iid is null or jsonb_typeof(p_payload->'name') is distinct from 'string'
   or length(trim(p_payload->>'name')) not between 1 and 200
   or jsonb_typeof(p_payload->'base64') is distinct from 'string'
   or length(p_payload->>'base64') not between 4 and 6990508
   or (p_payload->>'base64') !~ '^[A-Za-z0-9+/]*={0,2}$'
   or length(p_payload->>'base64')%4<>0
   or (p_payload->>'mime') not in ('image/png','image/jpeg','image/webp') then raise exception 'invalid_media';end if;
  data:=decode(p_payload->>'base64','base64');
  if octet_length(data) not between 12 and 5242880 then raise exception 'invalid_media';end if;
  if (p_payload->>'mime'='image/png' and substring(data from 1 for 8)<>decode('89504e470d0a1a0a','hex'))
   or (p_payload->>'mime'='image/jpeg' and (substring(data from 1 for 2)<>decode('ffd8','hex') or substring(data from octet_length(data)-1 for 2)<>decode('ffd9','hex')))
   or (p_payload->>'mime'='image/webp' and (substring(data from 1 for 4)<>decode('52494646','hex') or substring(data from 9 for 4)<>decode('57454250','hex'))) then raise exception 'invalid_media';end if;
  hash:=encode(sha256(data),'hex');
  if hash is distinct from p_payload->>'sha256' or (p_payload->>'byteLength')::integer is distinct from octet_length(data) then raise exception 'invalid_media';end if;
  select * into v from joumble.quiz_media_versions where imported_by=a and import_id=iid;
  if found then
   if v.media_id<>mid or v.sha256<>hash or v.name<>trim(p_payload->>'name') or v.mime<>p_payload->>'mime' or not exists(select 1 from joumble.quiz_media_assets where id=mid and workspace_id=wid) then raise exception 'conflict_request';end if;
   return joumble.quiz_media_json(v,wid);
  end if;
  if exists(select 1 from joumble.quiz_media_assets where id=mid and workspace_id<>wid) then raise exception 'forbidden';end if;
  select coalesce(sum(octet_length(x.bytes)),0) into used from joumble.quiz_media_versions x join joumble.quiz_media_assets m on m.id=x.media_id where m.workspace_id=wid;
  if used+octet_length(data)>52428800 then raise exception 'media_quota_exceeded';end if;
  insert into joumble.quiz_media_assets(id,workspace_id) values(mid,wid) on conflict(id) do nothing;
  select coalesce(max(version),0)+1 into ver from joumble.quiz_media_versions where media_id=mid;
  insert into joumble.quiz_media_versions(media_id,version,name,mime,bytes,width,height,sha256,imported_by,import_id)
   values(mid,ver,trim(p_payload->>'name'),p_payload->>'mime',data,(p_payload->>'width')::integer,(p_payload->>'height')::integer,hash,a,iid) returning * into v;
  return joumble.quiz_media_json(v,wid);
 end if;
 raise exception 'invalid_action';
end$$;
-- Internal existence check avoids table grants to the runtime or actor roles.
create or replace function joumble.quiz_media_available(p_workspace uuid,p_refs jsonb) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select 1 from jsonb_to_recordset(p_refs) as r(id uuid,version integer)
  where not exists(select 1 from joumble.quiz_media_versions v join joumble.quiz_media_assets a on a.id=v.media_id
  where a.workspace_id=p_workspace and v.media_id=r.id and v.version=r.version))
$$;
revoke all on function joumble.quiz_media_available(uuid,jsonb) from public;
create or replace function public.joumble_quiz_media(p_action text,p_payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$select joumble.quiz_media(p_action,p_payload)$$;
revoke all on function joumble.quiz_media_json(joumble.quiz_media_versions,uuid),joumble.quiz_read_media(uuid,integer),joumble.quiz_media(text,jsonb),public.joumble_quiz_media(text,jsonb) from public;
DO $grant$ declare r text;begin
 foreach r in array array['authenticated','joumble_actor'] loop
  if exists(select 1 from pg_roles where rolname=r) then
   execute format('grant execute on function joumble.quiz_media(text,jsonb),public.joumble_quiz_media(text,jsonb) to %I',r);
   execute format('revoke all on joumble.quiz_media_assets,joumble.quiz_media_versions from %I',r);
  end if;
 end loop;
 if exists(select 1 from pg_roles where rolname='joumble_runtime') then
  grant execute on function joumble.quiz_read_media(uuid,integer),joumble.quiz_media_available(uuid,jsonb) to joumble_runtime;
 end if;
end $grant$;
