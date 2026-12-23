-- Gatewatch: shared records, staff roles and access by location.
-- Ask Lovable to apply this. Safe to run more than once, on a new or an existing database.

-- 1. Staff -------------------------------------------------------------------------------------
create table if not exists public.user_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null default 'security_operator'
    check (role in ('admin', 'security_supervisor', 'security_operator')),
  badge_number text,
  department text not null default 'Security Operations',
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists user_profiles_user_id_key on public.user_profiles (user_id);

create table if not exists public.manufacturing_facilities (
  id uuid primary key default gen_random_uuid(),
  facility_id text not null unique,
  name text not null,
  company_name text not null,
  category text not null default 'Manufacturing Facility',
  description text not null default '',
  status text not null default 'ACTIVE',
  contact_name text not null default '',
  contact_email text not null default '',
  contact_phone text not null default '',
  country text not null default '',
  state text not null default '',
  city text not null default '',
  address text not null default '',
  latitude double precision,
  longitude double precision,
  location_type text not null default 'Both',
  locations jsonb not null default '[]'::jsonb,
  video_sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists idx_manufacturing_facilities_name
  on public.manufacturing_facilities (lower(name));

create table if not exists public.user_locations (
  user_id uuid not null references auth.users(id) on delete cascade,
  facility_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  primary key (user_id, facility_id)
);

-- A new account can sign in but sees nothing until an administrator turns it on.
create or replace function public.create_staff_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_profiles (user_id, email, full_name, is_active)
  values (new.id, lower(new.email), split_part(new.email, '@', 1), false)
  -- An old profile with this email is linked, but stays off until an administrator checks it.
  on conflict (email) do update set user_id = new.id, is_active = false
    where user_profiles.user_id is null;
  return new;
end $$;
drop trigger if exists create_staff_profile on auth.users;
create trigger create_staff_profile after insert on auth.users
  for each row execute function public.create_staff_profile();

-- Accounts made before this script get a profile too, also switched off.
insert into public.user_profiles (user_id, email, full_name, is_active)
select u.id, lower(u.email), split_part(u.email, '@', 1), false
from auth.users u
where u.email is not null
  and not exists (select 1 from public.user_profiles p where p.user_id = u.id)
on conflict (email) do update set user_id = excluded.user_id, is_active = false
  where user_profiles.user_id is null;

create or replace function public.get_current_user_role() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select role from public.user_profiles where user_id = auth.uid() and is_active),
    'anonymous')
$$;
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.get_current_user_role() <> 'anonymous'
$$;
create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.get_current_user_role() in ('admin', 'security_supervisor')
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.get_current_user_role() = 'admin'
$$;
create or replace function public.can_access_location(location uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or (public.is_staff() and exists (
    select 1 from public.user_locations l
    where l.user_id = auth.uid() and l.facility_id = location))
$$;

-- People may correct their own name, but not their role.
create or replace function public.update_my_profile(full_name text, badge_number text, department text)
returns void language sql security definer set search_path = '' as $$
  update public.user_profiles p
  set full_name = coalesce(nullif(trim(update_my_profile.full_name), ''), p.full_name),
      badge_number = coalesce(nullif(trim(update_my_profile.badge_number), ''), p.badge_number),
      department = coalesce(nullif(trim(update_my_profile.department), ''), p.department),
      updated_at = now()
  where p.user_id = auth.uid() and p.is_active
$$;
revoke execute on function public.update_my_profile(text, text, text) from public, anon;
grant execute on function public.update_my_profile(text, text, text) to authenticated;

-- 2. Crowd -------------------------------------------------------------------------------------
create table if not exists public.crowd_zones (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  camera_id text not null default '',
  capacity integer not null check (capacity > 0),
  created_at timestamptz not null default now()
);
create unique index if not exists crowd_zones_name_key
  on public.crowd_zones (facility_id, lower(name));

create table if not exists public.crowd_readings (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.crowd_zones(id) on delete cascade,
  people integer not null check (people >= 0),
  counted_at timestamptz not null default now(),
  source text not null default 'manual' check (source in ('manual', 'model')),
  recorded_by uuid default auth.uid()
);
create index if not exists crowd_readings_zone_time
  on public.crowd_readings (zone_id, counted_at desc);

create or replace function public.can_access_zone(zone uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crowd_zones z
    where z.id = zone and public.can_access_location(z.facility_id))
$$;

create or replace function public.guard_crowd_reading() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is null or auth.role() = 'service_role' then return new; end if;
  if new.source <> 'manual' then
    raise exception 'Only the camera counting service can save camera counts';
  end if;
  new.recorded_by := auth.uid();
  -- Administrators may upload older counts from a browser; everyone else counts now.
  if not public.is_admin() then new.counted_at := now(); end if;
  return new;
end $$;
drop trigger if exists guard_crowd_reading on public.crowd_readings;
create trigger guard_crowd_reading before insert on public.crowd_readings
  for each row execute function public.guard_crowd_reading();

-- 3. Visitors and ID checks --------------------------------------------------------------------
create table if not exists public.visitors (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.manufacturing_facilities(id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 80),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  company text not null default '',
  purpose text not null,
  host text not null,
  vehicle_number text not null default '',
  status text not null default 'expected' check (status in ('expected', 'inside', 'left', 'denied')),
  expected_at timestamptz not null,
  check_in_at timestamptz,
  check_out_at timestamptz,
  denied_reason text not null default '',
  kyc_status text not null default 'not_started'
    check (kyc_status in ('not_started', 'pending', 'id_seen', 'verified', 'rejected')),
  kyc_id_type text,
  -- Four characters at most, so a full ID number can never be stored here.
  kyc_id_last4 text not null default '' check (kyc_id_last4 ~ '^([A-Z0-9]{4})?$'),
  kyc_consent_at timestamptz,
  kyc_reviewed_by text,
  kyc_reviewed_at timestamptz,
  kyc_note text not null default '',
  version integer not null default 1,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (kyc_status = 'not_started' or (kyc_consent_at is not null and kyc_id_last4 <> ''))
);
create unique index if not exists visitors_one_open_visit
  on public.visitors (phone) where status in ('expected', 'inside');
create index if not exists visitors_facility_time on public.visitors (facility_id, created_at desc);

-- The same rules as the app, so they still hold if someone bypasses the screens.
create or replace function public.guard_visitor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  trusted boolean := auth.role() is null or auth.role() = 'service_role';
  listed boolean := false;
begin
  if trusted then
    if tg_op = 'UPDATE' then new.version := old.version + 1; end if;
    return new;
  end if;

  if new.kyc_status = 'verified' and (tg_op = 'INSERT' or old.kyc_status <> 'verified') then
    raise exception 'Only the KYC provider can mark a visitor as verified';
  end if;

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.version := 1;
    if not public.is_admin() then
      new.created_at := now();
      if new.status <> 'expected' or new.kyc_status <> 'not_started' then
        raise exception 'A new visitor must start as expected, with no ID check';
      end if;
    end if;
    return new;
  end if;

  if new.id <> old.id or new.facility_id <> old.facility_id or new.phone <> old.phone then
    raise exception 'A visit cannot be moved to another person or location';
  end if;
  new.version := old.version + 1;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.check_in_at := old.check_in_at;
  new.check_out_at := old.check_out_at;

  if new.status <> old.status then
    if old.status = 'expected' and new.status = 'inside' then
      if new.kyc_status = 'rejected' then
        raise exception 'The ID was rejected. Check it again before check-in';
      end if;
      if new.vehicle_number <> '' and to_regclass('public.blacklist') is not null then
        select exists (select 1 from public.blacklist b where b.status = 'ACTIVE'
          and regexp_replace(upper(b.normalized_plate), '[^A-Z0-9]', '', 'g')
            = regexp_replace(upper(new.vehicle_number), '[^A-Z0-9]', '', 'g')) into listed;
        if listed then raise exception 'This vehicle is on the watchlist'; end if;
      end if;
      new.check_in_at := now();
    elsif old.status = 'inside' and new.status = 'left' then
      new.check_out_at := now();
    elsif old.status = 'expected' and new.status = 'denied' then
      if trim(new.denied_reason) = '' then raise exception 'Enter a reason'; end if;
    else
      raise exception 'A visit cannot go from % to %', old.status, new.status;
    end if;
  end if;

  if old.kyc_status = 'verified' and (new.kyc_status, new.kyc_id_type, new.kyc_id_last4)
      is distinct from (old.kyc_status, old.kyc_id_type, old.kyc_id_last4) then
    raise exception 'A verified ID can only be changed by the KYC provider';
  end if;
  if new.kyc_status <> old.kyc_status then
    if new.kyc_status = 'pending' and old.kyc_status in ('not_started', 'rejected') then
      new.kyc_consent_at := now();
      new.kyc_reviewed_by := null;
      new.kyc_reviewed_at := null;
    elsif new.kyc_status in ('id_seen', 'rejected') and old.kyc_status in ('pending', 'id_seen') then
      if new.kyc_status = 'rejected' and trim(new.kyc_note) = '' then
        raise exception 'Enter a reason';
      end if;
      new.kyc_consent_at := old.kyc_consent_at;
      -- The signed-in officer, whatever name the browser sent.
      new.kyc_reviewed_by := (select p.full_name from public.user_profiles p where p.user_id = auth.uid());
      new.kyc_reviewed_at := now();
    else
      raise exception 'An ID check cannot go from % to %', old.kyc_status, new.kyc_status;
    end if;
  else
    new.kyc_consent_at := old.kyc_consent_at;
    new.kyc_reviewed_by := old.kyc_reviewed_by;
    new.kyc_reviewed_at := old.kyc_reviewed_at;
  end if;
  return new;
end $$;
drop trigger if exists guard_visitor on public.visitors;
create trigger guard_visitor before insert or update on public.visitors
  for each row execute function public.guard_visitor();

-- 4. Who may see and change what ---------------------------------------------------------------
-- Earlier rules allowed everyone, signed in or not (`using (true)` and `or true`). Remove them all.
do $$
declare
  t text;
  p record;
begin
  foreach t in array array[
    'user_profiles', 'user_locations', 'manufacturing_facilities', 'facility_locations',
    'facility_video_sources', 'crowd_zones', 'crowd_readings', 'visitors', 'cameras', 'vehicles',
    'detections', 'visits', 'blacklist', 'security_alerts', 'security_audit_logs', 'barrier_gates',
    'cctv_recordings', 'notifications', 'webhook_endpoints', 'webhook_delivery_logs',
    'system_settings', 'api_rate_limits'
  ] loop
    continue when to_regclass('public.' || t) is null;
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
  end loop;

  -- Working records: signed-in, active staff.
  foreach t in array array['detections', 'visits', 'security_alerts', 'cctv_recordings', 'notifications'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('create policy "Staff read" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy "Staff add" on public.%I for insert to authenticated with check (public.is_staff())', t);
    execute format('create policy "Staff change" on public.%I for update to authenticated using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
  -- Registers and gates: staff read, supervisors change.
  foreach t in array array['vehicles', 'blacklist', 'barrier_gates'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('create policy "Staff read" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy "Supervisors manage" on public.%I for all to authenticated using (public.is_supervisor()) with check (public.is_supervisor())', t);
  end loop;
  -- Setup: staff read, administrators change.
  foreach t in array array['cameras', 'system_settings'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('create policy "Staff read" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy "Admins manage" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
  -- Webhooks can hold secrets.
  foreach t in array array['webhook_endpoints', 'webhook_delivery_logs'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('create policy "Admins manage" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
  -- The older copies of a location's zones and cameras follow that location.
  foreach t in array array['facility_locations', 'facility_video_sources'] loop
    continue when to_regclass('public.' || t) is null;
    execute format('create policy "Read own locations" on public.%I for select to authenticated using (public.can_access_location(facility_id))', t);
    execute format('create policy "Admins manage" on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
  if to_regclass('public.security_audit_logs') is not null then
    create policy "Supervisors read" on public.security_audit_logs for select to authenticated using (public.is_supervisor());
    create policy "Staff add" on public.security_audit_logs for insert to authenticated with check (public.is_staff());
  end if;
end $$;

create policy "Own profile or admin" on public.user_profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "Admins change staff" on public.user_profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "Own locations or admin" on public.user_locations for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "Admins assign locations" on public.user_locations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read own locations" on public.manufacturing_facilities for select to authenticated
  using (public.can_access_location(id));
create policy "Admins manage" on public.manufacturing_facilities for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read own locations" on public.crowd_zones for select to authenticated
  using (public.can_access_location(facility_id));
create policy "Admins manage" on public.crowd_zones for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "Read own locations" on public.crowd_readings for select to authenticated
  using (public.can_access_zone(zone_id));
create policy "Count at own locations" on public.crowd_readings for insert to authenticated
  with check (public.can_access_zone(zone_id));

create policy "Read own locations" on public.visitors for select to authenticated
  using (public.can_access_location(facility_id));
create policy "Register at own locations" on public.visitors for insert to authenticated
  with check (public.can_access_location(facility_id));
create policy "Change at own locations" on public.visitors for update to authenticated
  using (public.can_access_location(facility_id)) with check (public.can_access_location(facility_id));
create policy "Admins delete" on public.visitors for delete to authenticated using (public.is_admin());

-- 5. Vehicle photos: only staff may upload or list them ----------------------------------------
do $$ begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists "Allow public read on vehicle-snapshots" on storage.objects;
    drop policy if exists "Allow public upload on vehicle-snapshots" on storage.objects;
    drop policy if exists "Staff read vehicle photos" on storage.objects;
    drop policy if exists "Staff add vehicle photos" on storage.objects;
    drop policy if exists "Staff replace vehicle photos" on storage.objects;
    create policy "Staff read vehicle photos" on storage.objects for select to authenticated
      using (bucket_id = 'vehicle-snapshots' and public.is_staff());
    create policy "Staff add vehicle photos" on storage.objects for insert to authenticated
      with check (bucket_id = 'vehicle-snapshots' and public.is_staff());
    create policy "Staff replace vehicle photos" on storage.objects for update to authenticated
      using (bucket_id = 'vehicle-snapshots' and public.is_staff());
  end if;
end $$;

-- 6. Live updates ------------------------------------------------------------------------------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['manufacturing_facilities', 'crowd_zones', 'crowd_readings', 'visitors'] loop
    if not exists (select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
