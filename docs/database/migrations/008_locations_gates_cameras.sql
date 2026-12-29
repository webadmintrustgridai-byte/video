-- Gatewatch 008: company locations, gates and IP cameras in tables of their own, and the list of
-- alerts sent to Jira and by email. The tables are filled by the database itself whenever a location
-- or camera is saved, so they are only for reading. Safe to run again.

-- 1. Alerts that were sent on. The record is written before sending, so nothing is sent twice.
insert into gatewatch.collections (name, at_location, client_reads, writes)
values ('sent_alerts', true, false, 'guard')
on conflict (name) do update set at_location = excluded.at_location,
  client_reads = excluded.client_reads, writes = excluded.writes;

-- 2. The tables -----------------------------------------------------------------------------------
create table if not exists public.company_locations (
  id uuid primary key references public.manufacturing_facilities(id) on delete cascade,
  location_code text not null,
  company_name text not null default '',
  name text not null,
  address text not null default '',
  city text not null default '',
  state text not null default '',
  country text not null default '',
  latitude double precision,
  longitude double precision,
  -- The corners of the site: [[latitude, longitude], ...]
  perimeter jsonb not null default '[]',
  gates integer not null default 0,
  visitor_gates integer not null default 0,
  areas integer not null default 0,
  status text not null default 'ACTIVE',
  updated_at timestamptz not null default now()
);
create table if not exists public.company_gates (
  location_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  id text not null,
  name text not null,
  for_visitors boolean not null default false,
  for_vehicles boolean not null default false,
  directions text not null default '',
  latitude double precision,
  longitude double precision,
  updated_at timestamptz not null default now(),
  primary key (location_id, id)
);
create table if not exists public.ip_cameras (
  id text primary key,
  camera_id text not null,
  name text not null default '',
  -- Null until the camera is given a location.
  location_id uuid references public.manufacturing_facilities(id) on delete set null,
  place text not null default '',
  -- CCTV Cameras, Drone Cameras, Mobile Cameras and so on
  kind text not null default '',
  -- Never with a user name or password.
  ip_address text not null default '',
  stream_type text not null default '',
  direction text not null default '',
  resolution text not null default '',
  status text not null default '',
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists ip_cameras_location on public.ip_cameras (location_id);

-- 3. Filled from what the apps save ----------------------------------------------------------------
create or replace function gatewatch.fill_location(f public.manufacturing_facilities) returns void
language plpgsql security definer set search_path = '' as $$
declare
  saved_gates jsonb := case when jsonb_typeof(f.rules -> 'gates') = 'array' then f.rules -> 'gates' else '[]' end;
begin
  insert into public.company_locations as l (id, location_code, company_name, name, address, city, state,
    country, latitude, longitude, perimeter, gates, visitor_gates, areas, status, updated_at)
  values (f.id, f.facility_id, coalesce(f.company_name, ''), f.name, coalesce(f.address, ''),
    coalesce(f.city, ''), coalesce(f.state, ''), coalesce(f.country, ''), f.latitude, f.longitude,
    case when jsonb_typeof(f.rules -> 'perimeter') = 'array' then f.rules -> 'perimeter' else '[]' end,
    jsonb_array_length(saved_gates),
    (select count(*) from jsonb_array_elements(saved_gates) g where g -> 'visitors' = 'true'),
    case when jsonb_typeof(f.locations) = 'array' then jsonb_array_length(f.locations) else 0 end,
    coalesce(f.status, 'ACTIVE'), now())
  on conflict (id) do update set location_code = excluded.location_code, company_name = excluded.company_name,
    name = excluded.name, address = excluded.address, city = excluded.city, state = excluded.state,
    country = excluded.country, latitude = excluded.latitude, longitude = excluded.longitude,
    perimeter = excluded.perimeter, gates = excluded.gates, visitor_gates = excluded.visitor_gates,
    areas = excluded.areas, status = excluded.status, updated_at = now();

  delete from public.company_gates g where g.location_id = f.id;
  insert into public.company_gates (location_id, id, name, for_visitors, for_vehicles, directions, latitude, longitude)
  select f.id, g ->> 'id', coalesce(g ->> 'name', ''), g -> 'visitors' = 'true', g -> 'vehicles' = 'true',
    coalesce(g ->> 'directions', ''),
    case when jsonb_typeof(g #> '{position,0}') = 'number' then (g #>> '{position,0}')::double precision end,
    case when jsonb_typeof(g #> '{position,1}') = 'number' then (g #>> '{position,1}')::double precision end
  from jsonb_array_elements(saved_gates) g where coalesce(g ->> 'id', '') <> ''
  on conflict do nothing;
end $$;
create or replace function gatewatch.on_location() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform gatewatch.fill_location(new);
  return null;
end $$;
drop trigger if exists fill_location on public.manufacturing_facilities;
create trigger fill_location after insert or update on public.manufacturing_facilities
  for each row execute function gatewatch.on_location();

create or replace function gatewatch.fill_camera(r public.app_records) returns void
language sql security definer set search_path = '' as $$
  insert into public.ip_cameras (id, camera_id, name, location_id, place, kind, ip_address, stream_type,
    direction, resolution, status, enabled, updated_at)
  values (r.id, coalesce(r.data ->> 'cameraId', r.id), coalesce(r.data ->> 'name', ''), r.facility_id,
    coalesce(r.data ->> 'location', ''), coalesce(r.data ->> 'sourceCategory', ''),
    regexp_replace(coalesce(r.data ->> 'ipAddress', ''), '^.*@', ''), coalesce(r.data ->> 'streamType', ''),
    coalesce(r.data ->> 'direction', ''), coalesce(r.data ->> 'resolution', ''),
    coalesce(r.data ->> 'status', ''), coalesce(r.data -> 'enabled' = 'true', true), now())
  on conflict (id) do update set camera_id = excluded.camera_id, name = excluded.name,
    location_id = excluded.location_id, place = excluded.place, kind = excluded.kind,
    ip_address = excluded.ip_address, stream_type = excluded.stream_type, direction = excluded.direction,
    resolution = excluded.resolution, status = excluded.status, enabled = excluded.enabled, updated_at = now()
$$;
create or replace function gatewatch.on_camera() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from public.ip_cameras c where c.id = old.id;
  else
    perform gatewatch.fill_camera(new);
  end if;
  return null;
end $$;
drop trigger if exists fill_camera on public.app_records;
create trigger fill_camera after insert or update on public.app_records
  for each row when (new.collection = 'cameras') execute function gatewatch.on_camera();
drop trigger if exists remove_camera on public.app_records;
create trigger remove_camera after delete on public.app_records
  for each row when (old.collection = 'cameras') execute function gatewatch.on_camera();

-- 4. Reading: signed-in people, only for the locations they may see. Nobody writes here. -----------
do $$
declare name text;
begin
  foreach name in array array['company_locations', 'company_gates', 'ip_cameras'] loop
    execute format('alter table public.%I enable row level security', name);
    execute format('revoke all on public.%I from anon, authenticated', name);
    execute format('grant select on public.%I to authenticated', name);
  end loop;
end $$;
drop policy if exists "Read own locations" on public.company_locations;
create policy "Read own locations" on public.company_locations for select to authenticated
  using ((select public.is_admin()) or id = any ((select public.my_record_places())::uuid[]));
drop policy if exists "Read own gates" on public.company_gates;
create policy "Read own gates" on public.company_gates for select to authenticated
  using ((select public.is_admin()) or location_id = any ((select public.my_record_places())::uuid[]));
drop policy if exists "Read own cameras" on public.ip_cameras;
create policy "Read own cameras" on public.ip_cameras for select to authenticated
  using ((select public.is_admin()) or (location_id is null and (select public.is_staff()))
    or location_id = any ((select public.my_record_places())::uuid[]));
revoke execute on function gatewatch.fill_location(public.manufacturing_facilities) from public, anon, authenticated;
revoke execute on function gatewatch.fill_camera(public.app_records) from public, anon, authenticated;

-- 5. What is already saved --------------------------------------------------------------------------
do $$
declare
  f public.manufacturing_facilities;
  r public.app_records;
begin
  for f in select * from public.manufacturing_facilities loop perform gatewatch.fill_location(f); end loop;
  for r in select * from public.app_records where collection = 'cameras' loop perform gatewatch.fill_camera(r); end loop;
end $$;
