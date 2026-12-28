-- Gatewatch 006: one shared home for what the app used to keep in each browser: vehicles, movements,
-- the watchlist, alerts, incidents, staff and company lists, approvals, parking, handovers, evidence.
-- Reading follows the rules below. Every change goes through save_app_record() and
-- delete_app_record(), which check the role, the location and the version. Safe to run again.

-- 1. The kinds of record, and who may do what ---------------------------------------------------
create table if not exists gatewatch.collections (
  name text primary key,
  -- Belongs to one location. Others are for every location.
  at_location boolean not null,
  -- A customer may read it at its own locations.
  client_reads boolean not null default false,
  -- The lowest role that may save it: guard, supervisor or admin.
  writes text not null check (writes in ('guard', 'supervisor', 'admin'))
);
insert into gatewatch.collections (name, at_location, client_reads, writes) values
  ('cameras', true, true, 'admin'),
  ('sensors', true, true, 'admin'),
  ('sensor_events', true, true, 'guard'),
  ('detections', true, true, 'guard'),
  ('visits', true, true, 'guard'),
  ('alerts', true, true, 'guard'),
  ('gates', true, true, 'guard'),
  ('mismatch_alerts', true, false, 'guard'),
  ('incidents', true, true, 'guard'),
  ('incident_overrides', true, true, 'guard'),
  ('incident_cases', true, false, 'guard'),
  ('evidence', true, false, 'guard'),
  ('captures', true, false, 'guard'),
  ('appointments', true, false, 'guard'),
  ('parking_slots', true, false, 'guard'),
  ('parking_sessions', true, false, 'guard'),
  ('handovers', true, false, 'guard'),
  ('vehicle_tags', false, false, 'guard'),
  ('vehicles', false, false, 'supervisor'),
  ('blacklist', false, false, 'supervisor'),
  ('vehicle_meta', false, false, 'supervisor'),
  ('vehicle_associations', false, false, 'supervisor'),
  ('vehicle_permissions', false, false, 'supervisor'),
  ('companies', false, false, 'supervisor'),
  ('employees', false, false, 'supervisor'),
  ('contractors', false, false, 'supervisor'),
  ('anomaly_rules', false, false, 'supervisor'),
  ('policies', false, false, 'supervisor'),
  ('organizations', false, false, 'admin'),
  ('devices', false, false, 'admin')
on conflict (name) do update set at_location = excluded.at_location,
  client_reads = excluded.client_reads, writes = excluded.writes;

create table if not exists public.app_records (
  collection text not null,
  id text not null check (length(id) between 1 and 120),
  -- Worked out by the database from the record. Null: no location is known for its camera yet.
  facility_id uuid references public.manufacturing_facilities(id) on delete set null,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 200000),
  version integer not null default 1,
  updated_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (collection, id)
);
create index if not exists app_records_recent on public.app_records (collection, created_at desc);
create index if not exists app_records_facility on public.app_records (facility_id, collection);
create index if not exists app_records_plate on public.app_records
  (collection, (coalesce(data ->> 'normalizedPlate', data ->> 'plateNumber')));

-- 2. Which location a record belongs to ---------------------------------------------------------
create or replace function gatewatch.camera_key(typed text) returns text
language sql immutable set search_path = '' as $$ select lower(trim(coalesce(typed, ''))) $$;

create or replace function gatewatch.camera_facility(camera text) returns uuid
language sql stable set search_path = '' as $$
  select f.id from public.manufacturing_facilities f
  where gatewatch.camera_key(camera) <> '' and exists (
    select 1 from jsonb_array_elements(f.video_sources) s
    where gatewatch.camera_key(s ->> 'cameraId') = gatewatch.camera_key(camera))
  order by f.created_at limit 1
$$;

create or replace function gatewatch.record_facility(d jsonb) returns uuid
language sql stable set search_path = '' as $$
  select coalesce(
    (select f.id from public.manufacturing_facilities f
      where f.id::text in (d ->> 'facilityId', d ->> 'locationId') limit 1),
    gatewatch.camera_facility(coalesce(d ->> 'cameraId', d ->> 'entryCameraId')),
    -- A record kept by its key holds its content under `value`.
    case when jsonb_typeof(d -> 'value') = 'object' then gatewatch.camera_facility(d -> 'value' ->> 'cameraId') end)
$$;

-- A camera moved to another location takes its own record along. Past events stay where they were.
create or replace function gatewatch.place_records() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.video_sources is not distinct from old.video_sources then return new; end if;
  update public.app_records r set facility_id = gatewatch.record_facility(r.data)
  where r.collection in (select c.name from gatewatch.collections c where c.at_location)
    and (r.facility_id is null or r.collection in ('cameras', 'gates'))
    and r.facility_id is distinct from gatewatch.record_facility(r.data);
  return new;
end $$;
drop trigger if exists place_records on public.manufacturing_facilities;
create trigger place_records after insert or update of video_sources on public.manufacturing_facilities
  for each row execute function gatewatch.place_records();

-- 3. Reading ------------------------------------------------------------------------------------
create or replace function public.can_read_app_record(kind text, place uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from gatewatch.collections c where c.name = kind and (
    public.is_admin()
    or (public.is_staff() and (not c.at_location or place is null or public.can_access_location(place)))
    -- Without a known location a customer sees nothing.
    or (c.client_reads and place is not null and public.can_view_location(place))))
$$;
revoke execute on function public.can_read_app_record(text, uuid) from public, anon;
grant execute on function public.can_read_app_record(text, uuid) to authenticated;

alter table public.app_records enable row level security;
revoke insert, update, delete, truncate on public.app_records from anon, authenticated;
revoke select on public.app_records from anon;
-- The same rule as can_read_app_record(), worked out once for each request instead of for each row.
create or replace function public.my_record_kinds() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.name), '{}') from gatewatch.collections c
  where public.is_staff() or (c.client_reads and public.get_current_user_role() = 'client')
$$;
create or replace function public.my_record_places() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(f.id), '{}') from public.manufacturing_facilities f
  where public.can_view_location(f.id)
$$;
revoke execute on function public.my_record_kinds() from public, anon;
revoke execute on function public.my_record_places() from public, anon;
grant execute on function public.my_record_kinds() to authenticated;
grant execute on function public.my_record_places() to authenticated;
drop policy if exists "Read by role and location" on public.app_records;
create policy "Read by role and location" on public.app_records for select to authenticated using (
  collection = any ((select public.my_record_kinds())::text[])
  and (facility_id = any ((select public.my_record_places())::uuid[])
    or (facility_id is null and (select public.is_staff()))
    or (select public.is_admin())));

-- 4. Changing -----------------------------------------------------------------------------------
create or replace function gatewatch.may_write(kind text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select case c.writes
      when 'guard' then public.is_staff()
      when 'supervisor' then public.is_supervisor()
      else public.is_admin() end
    from gatewatch.collections c where c.name = kind), false)
$$;

create or replace function public.save_app_record(kind text, record_id text, record jsonb, expected integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  old public.app_records;
  place uuid;
  rule gatewatch.collections;
  is_client boolean := public.get_current_user_role() = 'client';
  stage text := record ->> 'stage';
begin
  select * into rule from gatewatch.collections c where c.name = kind;
  if rule.name is null then raise exception 'Unknown kind of record'; end if;

  perform pg_advisory_xact_lock(hashtext(kind || '/' || record_id));
  select * into old from public.app_records r where r.collection = kind and r.id = record_id;

  if is_client then
    -- A customer may only acknowledge or resolve an alert that is already at its location.
    if kind <> 'alerts' or old.id is null or old.facility_id is null
        or not public.can_view_location(old.facility_id)
        or (record - array['status', 'acknowledged', 'acknowledgedBy', 'acknowledgedAt', 'resolvedBy', 'resolvedAt', 'resolutionNotes'])
          is distinct from (old.data - array['status', 'acknowledged', 'acknowledgedBy', 'acknowledgedAt', 'resolvedBy', 'resolvedAt', 'resolutionNotes']) then
      raise exception 'You do not have permission to do this';
    end if;
  elsif not gatewatch.may_write(kind) then
    raise exception 'You do not have permission to do this';
  end if;

  place := case when rule.at_location then
    coalesce(gatewatch.record_facility(record), old.facility_id) end;
  if not is_client and not public.is_admin() and rule.at_location and (
      (place is not null and not public.can_access_location(place))
      or (old.facility_id is not null and not public.can_access_location(old.facility_id))) then
    raise exception 'You do not have permission to do this';
  end if;

  if old.id is not null then
    -- The same change sent twice, for example after a lost connection, is not an error.
    if old.data = record then return old.version; end if;
    if old.version is distinct from expected then
      raise exception 'Someone else just changed this. Check it and try again';
    end if;
  end if;

  if kind = 'incident_cases' and stage = 'closed' and old.data ->> 'stage' is distinct from 'closed' then
    if old.data ->> 'stage' is distinct from 'resolved' then
      raise exception 'An incident must be resolved before it is closed';
    end if;
    if record ->> 'severity' in ('High', 'Critical') and not public.is_supervisor() then
      raise exception 'A supervisor must approve closing this incident';
    end if;
  end if;

  if old.id is null then
    insert into public.app_records (collection, id, facility_id, data) values (kind, record_id, place, record);
    return 1;
  end if;
  update public.app_records r set data = record, facility_id = place, version = r.version + 1,
    updated_by = auth.uid(), updated_at = now()
  where r.collection = kind and r.id = record_id;
  -- Customers cannot write to the audit log themselves.
  if is_client then
    insert into public.security_audit_logs (operator_id, operator_name, action, target_type, target_id, summary)
    values (auth.uid()::text, 'Customer', case when record ->> 'status' = 'RESOLVED' then 'alert_resolve' else 'alert_ack' end,
      'alert', record_id, 'Customer set alert ' || record_id || ' to ' || coalesce(record ->> 'status', 'acknowledged') || '.');
  end if;
  return old.version + 1;
end $$;

create or replace function public.delete_app_record(kind text, record_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare old public.app_records;
begin
  select * into old from public.app_records r where r.collection = kind and r.id = record_id;
  if old.id is null then return; end if;
  if not (public.is_admin() or (public.is_supervisor() and gatewatch.may_write(kind)
      and (old.facility_id is null or public.can_access_location(old.facility_id)))) then
    raise exception 'You do not have permission to do this';
  end if;
  if old.data ->> 'legalHold' = 'true' then
    raise exception 'This is evidence for an incident and cannot be deleted';
  end if;
  delete from public.app_records r where r.collection = kind and r.id = record_id;
end $$;
revoke execute on function public.save_app_record(text, text, jsonb, integer) from public, anon;
revoke execute on function public.delete_app_record(text, text) from public, anon;
grant execute on function public.save_app_record(text, text, jsonb, integer) to authenticated;
grant execute on function public.delete_app_record(text, text) to authenticated;

-- 5. The watchlist that visitor check-in and registration already use ---------------------------
create or replace function gatewatch.mirror_watchlist() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.collection = 'blacklist' then
    delete from public.blacklist b where b.vehicle_number = old.data ->> 'vehicleNumber';
  end if;
  if tg_op <> 'DELETE' and new.collection = 'blacklist' then
    insert into public.blacklist (vehicle_number, normalized_plate, reason, threat_level, added_by, status)
    values (new.data ->> 'vehicleNumber', gatewatch.plate(new.data ->> 'vehicleNumber'),
      coalesce(new.data ->> 'reason', ''), coalesce(new.data ->> 'threatLevel', 'Warning'),
      coalesce(new.data ->> 'addedBy', ''), coalesce(new.data ->> 'status', 'ACTIVE'))
    on conflict (vehicle_number) do update set reason = excluded.reason,
      threat_level = excluded.threat_level, status = excluded.status, updated_at = now();
  end if;
  return null;
end $$;
drop trigger if exists mirror_watchlist on public.app_records;
create trigger mirror_watchlist after insert or update or delete on public.app_records
  for each row execute function gatewatch.mirror_watchlist();

-- 6. Photos and evidence files ------------------------------------------------------------------
-- Vehicle photos are saved as <camera>/<file>, evidence as <location>/<file>.
create or replace function public.can_view_camera(camera text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when gatewatch.camera_facility(camera) is null then public.is_staff()
    else public.can_view_location(gatewatch.camera_facility(camera)) end
$$;
create or replace function public.can_use_evidence(folder text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or (public.is_staff() and (folder = 'no-location' or exists (
    select 1 from public.manufacturing_facilities f
    where f.id::text = folder and public.can_access_location(f.id))))
$$;
revoke execute on function public.can_view_camera(text) from public, anon;
revoke execute on function public.can_use_evidence(text) from public, anon;
grant execute on function public.can_view_camera(text) to authenticated;
grant execute on function public.can_use_evidence(text) to authenticated;

do $$ begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists "Staff read vehicle photos" on storage.objects;
  drop policy if exists "Read vehicle photos of own cameras" on storage.objects;
  drop policy if exists "Staff read evidence" on storage.objects;
  drop policy if exists "Staff add evidence" on storage.objects;
  create policy "Read vehicle photos of own cameras" on storage.objects for select to authenticated
    using (bucket_id = 'vehicle-snapshots' and public.can_view_camera(split_part(name, '/', 1)));
  -- Evidence files are never replaced or deleted from the app.
  create policy "Staff read evidence" on storage.objects for select to authenticated
    using (bucket_id = 'evidence' and public.can_use_evidence(split_part(name, '/', 1)));
  create policy "Staff add evidence" on storage.objects for insert to authenticated
    with check (bucket_id = 'evidence' and public.can_use_evidence(split_part(name, '/', 1)));
end $$;

-- 7. Sensor readings from the gateway use the device's own code ---------------------------------
alter table public.sensor_readings alter column device_id drop not null;
alter table public.sensor_readings alter column organization_id
  set default '00000000-0000-4000-8000-000000000001';
create unique index if not exists sensor_readings_code_time
  on public.sensor_readings (device_code, recorded_at);
create or replace function public.can_view_sensor(code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (select 1 from public.app_records r
    where r.collection = 'sensors' and lower(r.data ->> 'deviceId') = lower(code)
      and public.can_read_app_record('sensors', r.facility_id))
$$;
revoke execute on function public.can_view_sensor(text) from public, anon;
grant execute on function public.can_view_sensor(text) to authenticated;
drop policy if exists "Read own sensors" on public.sensor_readings;
create policy "Read own sensors" on public.sensor_readings for select to authenticated
  using (public.can_view_sensor(device_code));

-- 8. Live updates -------------------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_records') then
    alter publication supabase_realtime add table public.app_records;
  end if;
end $$;

-- 9. Older summary views ignored the access rules and could be read without signing in ----------
do $$
declare v record;
begin
  for v in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
    and not exists (select 1 from pg_depend x where x.objid = c.oid and x.deptype = 'e') loop
    execute format('alter view public.%I set (security_invoker = true)', v.relname);
    execute format('revoke all on public.%I from anon', v.relname);
  end loop;
end $$;

-- 10. One search over everything the person may read ---------------------------------------------
-- Runs with the caller's own rights, so the reading rules above decide what is found.
drop function if exists public.search_security_intelligence(text, integer);
create or replace function public.search_security_intelligence(search text, how_many integer default 50)
returns table (collection text, id text, facility_id uuid, data jsonb, updated_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select r.collection, r.id, r.facility_id, r.data, r.updated_at
  from public.app_records r
  where length(trim(search)) >= 3
    and r.collection in ('vehicles', 'visits', 'detections', 'alerts', 'incidents', 'incident_cases',
      'blacklist', 'companies', 'employees', 'contractors', 'appointments', 'evidence')
    and (strpos(lower(r.data::text), lower(trim(search))) > 0
      -- TN09CK1482 also finds TN 09 CK 1482
      or strpos(regexp_replace(upper(coalesce(r.data ->> 'plateNumber', r.data ->> 'registrationNumber',
        r.data ->> 'vehicleNumber', '')), '[^A-Z0-9]', '', 'g'),
        nullif(regexp_replace(upper(search), '[^A-Z0-9]', '', 'g'), '')) > 0)
  order by r.updated_at desc
  limit least(greatest(how_many, 1), 200)
$$;
revoke execute on function public.search_security_intelligence(text, integer) from public, anon;
grant execute on function public.search_security_intelligence(text, integer) to authenticated;
