-- Gatewatch: shared records, staff roles and access by location.
-- Run this whole file in the Supabase SQL Editor. Safe to run more than once, on a new or an existing database.

-- 1. Staff -------------------------------------------------------------------------------------
create table if not exists public.user_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null default 'security_operator'
    check (role in ('admin', 'security_supervisor', 'security_operator', 'client')),
  badge_number text,
  department text not null default 'Security Operations',
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists user_profiles_user_id_key on public.user_profiles (user_id);
-- A client signs in to the User app and sees only its own locations, never visitors.
alter table public.user_profiles drop constraint if exists user_profiles_role_check;
alter table public.user_profiles add constraint user_profiles_role_check
  check (role in ('admin', 'security_supervisor', 'security_operator', 'client'));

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
  select public.get_current_user_role() in ('admin', 'security_supervisor', 'security_operator')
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

-- The same, but also for clients. Use it only for what a client may read about its own locations.
create or replace function public.can_view_location(location uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.can_access_location(location)
    or (public.get_current_user_role() = 'client' and exists (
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

create or replace function public.can_view_zone(zone uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.crowd_zones z
    where z.id = zone and public.can_view_location(z.facility_id))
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
    execute format('create policy "Read own locations" on public.%I for select to authenticated using (public.can_view_location(facility_id))', t);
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
  using (public.can_view_location(id));
create policy "Admins manage" on public.manufacturing_facilities for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "Read own locations" on public.crowd_zones for select to authenticated
  using (public.can_view_location(facility_id));
create policy "Admins manage" on public.crowd_zones for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "Read own locations" on public.crowd_readings for select to authenticated
  using (public.can_view_zone(zone_id));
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

-- 6. Registration before arrival ---------------------------------------------------------------
-- Visitors never sign in. All they can reach is gatewatch_visitor(): add one registration, or read
-- and change their own with its pass number and mobile number. The rest needs gatewatch_staff().
create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.manufacturing_facilities(id) on delete restrict,
  person_type text not null check (person_type in ('visitor', 'contractor', 'employee')),
  status text not null check (status in ('registered', 'waiting', 'approved', 'refused')),
  pass_number text not null unique,
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  -- What the person entered, checked by gatewatch.details(). `pending` waits for approval.
  details jsonb not null,
  pending jsonb,
  consent_at timestamptz not null default now(),
  host_code_hash text,
  host_emailed text,
  review_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  last_seen_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists registrations_one_per_phone
  on public.registrations (phone) where person_type <> 'visitor' and status <> 'refused';
create unique index if not exists registrations_one_per_vehicle
  on public.registrations ((details ->> 'vehicle_number'))
  where person_type <> 'visitor' and status = 'approved';

create table if not exists public.hosts (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.manufacturing_facilities(id) on delete restrict,
  name text not null check (length(name) between 2 and 80),
  email text not null check (email ~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$'),
  created_at timestamptz not null default now()
);
create unique index if not exists hosts_name_key on public.hosts (facility_id, lower(name));
create unique index if not exists hosts_email_key on public.hosts (facility_id, lower(email));

create table if not exists public.registration_links (
  facility_id uuid primary key references public.manufacturing_facilities(id) on delete cascade,
  code text not null unique
);

alter table public.registrations enable row level security;
alter table public.hosts enable row level security;
alter table public.registration_links enable row level security;
-- Reading is needed for live updates. Every change goes through the functions below.
drop policy if exists "Read own locations" on public.registrations;
create policy "Read own locations" on public.registrations for select to authenticated
  using (public.can_access_location(facility_id));

alter table public.visitors add column if not exists visitor_type text;
alter table public.visitors add column if not exists host_approval text
  check (host_approval in ('waiting', 'approved', 'refused'));
alter table public.visitors add column if not exists registration_id uuid
  references public.registrations(id) on delete set null;

-- Runs as the person saving, so it can tell a browser from the functions below.
create or replace function public.guard_visitor_approval() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.host_approval := null;
      new.registration_id := null;
    else
      new.host_approval := old.host_approval;
      new.registration_id := old.registration_id;
      new.visitor_type := old.visitor_type;
    end if;
  end if;
  if tg_op = 'UPDATE' and new.status = 'inside' and old.status <> 'inside'
      and old.host_approval = 'waiting' then
    raise exception 'The person they are meeting has not approved this visit yet';
  end if;
  return new;
end $$;
drop trigger if exists guard_visitor_approval on public.visitors;
create trigger guard_visitor_approval before insert or update on public.visitors
  for each row execute function public.guard_visitor_approval();

-- Helpers live in a schema the website cannot call.
create schema if not exists gatewatch;
revoke all on schema gatewatch from public, anon, authenticated;

create table if not exists gatewatch.tries (
  key text not null,
  until timestamptz not null,
  count integer not null default 1,
  primary key (key, until)
);

create or replace function gatewatch.period_end(seconds integer) returns timestamptz
language sql stable set search_path = '' as $$
  select to_timestamp((floor(extract(epoch from now()) / seconds) + 1) * seconds)
$$;
create or replace function gatewatch.tries_so_far(what text, seconds integer) returns integer
language sql stable set search_path = '' as $$
  select coalesce((select t.count from gatewatch.tries t
    where t.key = what and t.until = gatewatch.period_end(seconds)), 0)
$$;
-- Counts one more try. True once there were too many.
create or replace function gatewatch.tried_too_often(what text, most integer, seconds integer)
returns boolean language plpgsql set search_path = '' as $$
declare tried integer;
begin
  delete from gatewatch.tries where until < now() - interval '1 day';
  insert into gatewatch.tries as t (key, until) values (what, gatewatch.period_end(seconds))
  on conflict (key, until) do update set count = t.count + 1
  returning t.count into tried;
  return tried > most;
end $$;

create or replace function gatewatch.today() returns text
language sql stable set search_path = '' as $$
  select ((now() at time zone 'Asia/Kolkata')::date)::text
$$;
create or replace function gatewatch.plate(typed text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(upper(coalesce(typed, '')), '[^A-Z0-9]', '', 'g')
$$;
create or replace function gatewatch.is_day(typed text) returns boolean
language plpgsql stable set search_path = '' as $$
begin
  return typed ~ '^\d{4}-\d{2}-\d{2}$' and (typed::date)::text = typed;
exception when others then return false;
end $$;
create or replace function gatewatch.new_pass() returns text
language plpgsql volatile set search_path = '' as $$
declare
  letters constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  random bytea := decode(left(gen_random_uuid()::text, 8) || left(gen_random_uuid()::text, 8), 'hex');
  pass text := '';
begin
  for i in 0..7 loop
    pass := pass || substr(letters, get_byte(random, i) % 32 + 1, 1);
  end loop;
  return left(pass, 4) || '-' || right(pass, 4);
end $$;
create or replace function gatewatch.hash(code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(code, 'UTF8')), 'hex')
$$;
create or replace function gatewatch.on_watchlist(typed text) returns boolean
language plpgsql stable set search_path = '' as $$
begin
  if gatewatch.plate(typed) = '' or to_regclass('public.blacklist') is null then return false; end if;
  return exists (select 1 from public.blacklist b where b.status = 'ACTIVE'
    and gatewatch.plate(b.normalized_plate) = gatewatch.plate(typed));
end $$;

-- Takes only the known fields, tidies them, and checks them for this kind of person.
create or replace function gatewatch.details(kind text, typed jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  d jsonb := '{}';
  field text;
  at timestamptz;
begin
  if kind is null or kind not in ('visitor', 'contractor', 'employee') then
    raise exception 'Choose Visitor, Contractor or Employee';
  end if;
  foreach field in array array['name', 'company', 'department', 'employee_number', 'host', 'purpose',
    'vehicle_number', 'vehicle_type', 'licence_last4', 'licence_valid_until', 'visit_at', 'work_from',
    'work_until', 'visitor_type'] loop
    d := d || jsonb_build_object(field, left(trim(coalesce(typed ->> field, '')), 120));
  end loop;
  d := d || jsonb_build_object('vehicle_number', gatewatch.plate(d ->> 'vehicle_number'),
    'licence_last4', upper(d ->> 'licence_last4'));

  if length(d ->> 'name') not between 2 and 80 then raise exception 'Enter your name'; end if;
  if kind <> 'employee' then
    if length(d ->> 'host') < 2 then raise exception 'Enter who you are meeting'; end if;
    if length(d ->> 'purpose') < 2 then raise exception 'Enter the purpose'; end if;
  end if;
  if (d ->> 'vehicle_number' <> '' or kind <> 'visitor') and d ->> 'vehicle_number'
      !~ '^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$' then
    raise exception 'Check the vehicle number, for example TN 01 AB 1234';
  end if;
  if (d ->> 'vehicle_type' <> '' or kind <> 'visitor') and d ->> 'vehicle_type' not in ('Car', 'SUV',
      'Truck', 'Bus', 'Motorcycle', 'Van', 'Auto Rickshaw', 'Commercial', 'Other') then
    raise exception 'Choose the vehicle type';
  end if;

  if kind = 'visitor' then
    if d ->> 'visitor_type' = '' then d := d || '{"visitor_type": "Guest"}'; end if;
    if d ->> 'visitor_type' not in ('Guest', 'Vendor', 'Delivery', 'Interview candidate', 'VIP',
        'Government official', 'Service engineer') then
      raise exception 'Choose the type of visitor';
    end if;
    begin
      at := (d ->> 'visit_at')::timestamptz;
    exception when others then at := null;
    end;
    if at is null or at < now() - interval '1 hour' or at > now() + interval '90 days' then
      raise exception 'Choose a visit time within the next 90 days';
    end if;
    return d || jsonb_build_object('visit_at', to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
      || '{"department": "", "employee_number": "", "licence_last4": "", "licence_valid_until": "", "work_from": "", "work_until": ""}';
  end if;

  -- Four characters exactly, so a full licence number can never be stored.
  if d ->> 'licence_last4' !~ '^[A-Z0-9]{4}$' then
    raise exception 'Enter only the last 4 characters of the driving licence';
  end if;
  if not gatewatch.is_day(d ->> 'licence_valid_until') then
    raise exception 'Enter the date your driving licence is valid until';
  end if;
  if d ->> 'licence_valid_until' < gatewatch.today() then raise exception 'This driving licence has expired'; end if;
  if kind = 'employee' then
    if length(d ->> 'department') < 2 then raise exception 'Enter your department'; end if;
    return d || '{"visitor_type": "", "visit_at": "", "company": "", "host": "", "purpose": "", "work_from": "", "work_until": ""}';
  end if;
  if length(d ->> 'company') < 2 then raise exception 'Enter your company'; end if;
  if not gatewatch.is_day(d ->> 'work_from') or not gatewatch.is_day(d ->> 'work_until') then
    raise exception 'Enter when the work starts and ends';
  end if;
  if d ->> 'work_until' < d ->> 'work_from' or d ->> 'work_until' < gatewatch.today() then
    raise exception 'Check the work dates';
  end if;
  if d ->> 'licence_valid_until' < d ->> 'work_from' then
    raise exception 'This driving licence expires before the work starts';
  end if;
  return d || '{"visitor_type": "", "visit_at": "", "department": "", "employee_number": ""}';
end $$;

-- What the person sees of their own registration. A visitor's status comes from the visit.
create or replace function gatewatch.own(reg public.registrations) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(reg.pending, reg.details) || jsonb_build_object(
    'person_type', reg.person_type, 'phone', reg.phone, 'pass_number', reg.pass_number,
    'change_waiting', reg.pending is not null, 'note', reg.review_note,
    'site', (select f.name from public.manufacturing_facilities f where f.id = reg.facility_id),
    'status', coalesce((select case when v.status = 'expected' and v.host_approval = 'waiting'
        then 'host_waiting' else v.status end
      from public.visitors v where v.id = reg.id and reg.person_type = 'visitor'), reg.status))
$$;

-- What staff see. The hash of the host's link is left out.
create or replace function gatewatch.for_staff(reg public.registrations) returns jsonb
language sql stable set search_path = '' as $$
  select reg.details || (to_jsonb(reg) - 'details' - 'host_code_hash')
$$;

create or replace function gatewatch.has_hosts(place uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.hosts h where h.facility_id = place)
$$;

-- Approves or rejects a visit. A rejected visit is closed.
create or replace function gatewatch.decide_visit(
  reg public.registrations, approve boolean, reason text, answered_by text)
returns void language plpgsql set search_path = '' as $$
declare note text := left(trim(coalesce(reason, '')), 200);
begin
  if not approve and note = '' then raise exception 'Enter a reason'; end if;
  update public.visitors set
    host_approval = case when approve then 'approved' else 'refused' end,
    status = case when approve then status else 'denied' end,
    denied_reason = case when approve then denied_reason else 'Not approved: ' || note end
  where id = reg.id and status = 'expected' and host_approval = 'waiting';
  if not found or reg.status <> 'waiting' then
    raise exception 'This visit was already answered or closed';
  end if;
  update public.registrations set
    status = case when approve then 'approved' else 'refused' end,
    review_note = nullif(note, ''), reviewed_by = answered_by, reviewed_at = now(),
    version = version + 1, updated_at = now()
  where id = reg.id;
end $$;

-- 90 days after they were last used, registrations and the visits made from them are deleted.
-- Visitors that staff entered are not touched.
create or replace function gatewatch.clean_old() returns void
language plpgsql set search_path = '' as $$
declare oldest timestamptz := now() - interval '90 days';
begin
  if gatewatch.tried_too_often('clean', 1, 86400) then return; end if;
  delete from public.visitors v where v.registration_id is not null
    and greatest(v.expected_at, v.check_in_at, v.check_out_at) < oldest;
  delete from public.registrations r where greatest(r.updated_at, r.reviewed_at, r.last_seen_at,
    nullif(r.details ->> 'visit_at', '')::timestamptz,
    nullif(r.details ->> 'work_until', '')::timestamptz) < oldest;
end $$;

create or replace function public.gatewatch_visitor(action text, body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  site public.manufacturing_facilities;
  reg public.registrations;
  person jsonb := coalesce(body -> 'person', '{}');
  kind text := body ->> 'type';
  mobile text;
  d jsonb;
  asks boolean;
begin
  if action in ('registrationSite', 'register') then
    select f.* into site from public.registration_links l
      join public.manufacturing_facilities f on f.id = l.facility_id where l.code = body ->> 'link';
    if site.id is null then raise exception 'This link no longer works. Ask the company for a new one'; end if;
    if action = 'registrationSite' then return jsonb_build_object('site', site.name); end if;

    mobile := regexp_replace(regexp_replace(coalesce(person ->> 'phone', ''), '[\s-]', '', 'g'),
      '^\+?91(?=\d{10}$)', '');
    if mobile !~ '^[6-9]\d{9}$' then raise exception 'Enter a 10-digit mobile number'; end if;
    d := gatewatch.details(kind, person);
    if (body -> 'consent') is distinct from 'true'::jsonb then
      raise exception 'Tick the box to agree first';
    end if;
    if gatewatch.tried_too_often('reg-all', 200, 3600)
        or gatewatch.tried_too_often('reg-' || mobile, 5, 3600) then
      raise exception 'Too many registrations just now. Try again in an hour';
    end if;

    asks := kind = 'visitor' and gatewatch.has_hosts(site.id);
    if kind <> 'visitor' then
      if exists (select 1 from public.registrations r where r.person_type <> 'visitor'
          and r.phone = mobile and r.status <> 'refused') then
        raise exception 'This mobile number is already registered. Use Change my details, or ask the gate for your pass number';
      end if;
      if (select count(*) from public.registrations r
          where r.status = 'waiting' and r.person_type <> 'visitor') >= 300 then
        raise exception 'Too many people are waiting. Ask the company';
      end if;
    end if;
    insert into public.registrations (facility_id, person_type, status, pass_number, phone, details, host_emailed)
    values (site.id, kind, case when kind <> 'visitor' or asks then 'waiting' else 'registered' end,
      'GW-' || gatewatch.new_pass(), mobile, d, case when asks then 'no' end)
    returning * into reg;
    if kind = 'visitor' then
      -- Someone who never came must not be stopped from registering again.
      update public.visitors set status = 'denied', denied_reason = 'Did not come'
      where phone = mobile and status = 'expected' and registration_id is not null
        and expected_at < now() - interval '1 day';
      insert into public.visitors (id, registration_id, facility_id, name, phone, company, purpose, host,
        vehicle_number, expected_at, visitor_type, host_approval)
      values (reg.id, reg.id, site.id, d ->> 'name', mobile, d ->> 'company', d ->> 'purpose', d ->> 'host',
        d ->> 'vehicle_number', (d ->> 'visit_at')::timestamptz, d ->> 'visitor_type',
        case when asks then 'waiting' end);
    end if;
    return gatewatch.own(reg);
  end if;

  if action in ('myRegistration', 'changeMyRegistration') then
    mobile := right(regexp_replace(coalesce(body ->> 'phone', ''), '\D', '', 'g'), 10);
    if gatewatch.tries_so_far('pass-' || mobile, 900) >= 5 or gatewatch.tries_so_far('pass-all', 900) >= 60 then
      raise exception 'Too many wrong tries. Wait 15 minutes';
    end if;
    select r.* into reg from public.registrations r where r.phone = mobile
      and gatewatch.plate(r.pass_number)
        = 'GW' || regexp_replace(gatewatch.plate(body ->> 'pass'), '^GW(?=.{8}$)', '')
      for update;
    if reg.id is null then
      perform gatewatch.tried_too_often('pass-' || mobile, 5, 900);
      perform gatewatch.tried_too_often('pass-all', 60, 900);
      -- Returned, not raised: raising would also undo the count of wrong tries.
      return '{"error": "The pass number or mobile number is wrong"}';
    end if;
    if action = 'myRegistration' then return gatewatch.own(reg); end if;

    if gatewatch.tried_too_often('change-' || reg.id, 10, 3600) then
      raise exception 'Too many changes just now. Try again in an hour';
    end if;
    d := gatewatch.details(reg.person_type, person);
    if reg.person_type = 'visitor' then
      -- What the host agreed to has changed, so they are asked again.
      asks := gatewatch.has_hosts(reg.facility_id);
      update public.visitors set name = d ->> 'name', company = d ->> 'company', purpose = d ->> 'purpose',
        host = d ->> 'host', vehicle_number = d ->> 'vehicle_number',
        expected_at = (d ->> 'visit_at')::timestamptz, visitor_type = d ->> 'visitor_type',
        host_approval = case when asks then 'waiting' end
      where id = reg.id and status = 'expected';
      if not found then raise exception 'This visit can no longer be changed. Register again'; end if;
      update public.registrations set details = d, status = case when asks then 'waiting' else 'registered' end,
        host_emailed = case when asks then 'no' end, host_code_hash = null, review_note = null,
        reviewed_by = null, reviewed_at = null, version = version + 1, updated_at = now()
      where id = reg.id returning * into reg;
    else
      -- Approved details stay valid until someone approves the new ones.
      update public.registrations set
        details = case when status = 'approved' then details else d end,
        pending = case when status = 'approved' then d end,
        status = case when status = 'approved' then status else 'waiting' end,
        review_note = null, version = version + 1, updated_at = now()
      where id = reg.id returning * into reg;
    end if;
    return gatewatch.own(reg);
  end if;

  if action in ('hostVisit', 'hostDecision') then
    select r.* into reg from public.registrations r
      where length(body ->> 'code') = 40 and r.host_code_hash = gatewatch.hash(body ->> 'code') for update;
    if reg.id is null then
      raise exception 'This link no longer works. Look for a newer one about this visit';
    end if;
    if action = 'hostDecision' then
      perform gatewatch.decide_visit(reg, coalesce(body -> 'approve' = 'true'::jsonb, false), body ->> 'note',
        (reg.details ->> 'host') || ' (by link)');
      select r.* into reg from public.registrations r where r.id = reg.id;
    end if;
    -- The visitor's mobile number and pass number are left out.
    return (select jsonb_object_agg(k, reg.details -> k) from unnest(array['name', 'visitor_type', 'company',
        'purpose', 'host', 'vehicle_number', 'visit_at']) k)
      || jsonb_build_object('note', reg.review_note,
        'site', (select f.name from public.manufacturing_facilities f where f.id = reg.facility_id),
        'status', case when reg.status = 'waiting' and not exists (select 1 from public.visitors v
          where v.id = reg.id and v.status = 'expected') then 'closed' else reg.status end);
  end if;
  raise exception 'Unknown request';
end $$;

create or replace function public.gatewatch_staff(action text, body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reg public.registrations;
  d jsonb;
  other text;
  secret text;
  visit uuid;
  me text := (select p.full_name from public.user_profiles p where p.user_id = auth.uid());
  note text := left(trim(coalesce(body ->> 'note', body ->> 'reason', '')), 200);
  yes boolean := coalesce(body -> 'approve' = 'true'::jsonb or body -> 'enter' = 'true'::jsonb
    or body -> 'on' = 'true'::jsonb, false);
  place uuid;
  day text := gatewatch.today();
begin
  if not coalesce(public.is_admin()
      or (public.is_supervisor()
        and action in ('reviewRegistration', 'hostLink', 'registrationLinks', 'listHosts'))
      or (public.is_staff() and action in ('listRegistrations', 'gateRegistration')), false) then
    raise exception 'You do not have permission to do this';
  end if;

  if action = 'listRegistrations' then
    perform gatewatch.clean_old();
    return jsonb_build_object(
      'registrations', (select coalesce(jsonb_agg(gatewatch.for_staff(r) order by r.created_at desc), '[]')
        from public.registrations r where public.can_access_location(r.facility_id)),
      -- Approved vehicles are known at every gate.
      'vehicles', (select coalesce(jsonb_agg(jsonb_build_object('id', 'REG-' || r.id,
          'number', r.details ->> 'vehicle_number', 'owner', r.details ->> 'name', 'phone', r.phone,
          'category', case r.person_type when 'employee' then 'Employee' else 'Contractor' end,
          'type', r.details ->> 'vehicle_type',
          'department', coalesce(nullif(r.details ->> 'department', ''), r.details ->> 'company'),
          'registered_on', (r.created_at at time zone 'Asia/Kolkata')::date, 'status', 'Active',
          'created_at', r.created_at, 'updated_at', r.updated_at)), '[]')
        from public.registrations r where r.person_type <> 'visitor' and r.status = 'approved'));
  end if;

  if action in ('reviewRegistration', 'gateRegistration', 'hostLink') then
    select r.* into reg from public.registrations r where r.id = (body ->> 'id')::uuid for update;
    if reg.id is null then raise exception 'This registration no longer exists'; end if;
    if not public.can_access_location(reg.facility_id) then
      raise exception 'You do not have permission to do this';
    end if;
    if reg.version <> (body ->> 'version')::integer then
      raise exception 'This registration was just changed. Check it and try again';
    end if;
  end if;

  if action = 'hostLink' then
    -- Makes a link the host can answer with. Staff send it; an older link stops working.
    if reg.person_type <> 'visitor' or reg.status <> 'waiting' then
      raise exception 'This visit was already answered or closed';
    end if;
    secret := left(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 40);
    update public.registrations set host_code_hash = gatewatch.hash(secret), host_emailed = 'link' where id = reg.id;
    return jsonb_build_object('code', secret);
  end if;

  if action = 'reviewRegistration' then
    if reg.person_type = 'visitor' then
      perform gatewatch.decide_visit(reg, yes, note, me);
      return '{}';
    end if;
    if reg.status <> 'waiting' and reg.pending is null then raise exception 'There is nothing to approve'; end if;
    d := coalesce(reg.pending, reg.details);
    if yes then
      if gatewatch.on_watchlist(d ->> 'vehicle_number') then raise exception 'This vehicle is on the watchlist'; end if;
      select r.details ->> 'name' into other from public.registrations r where r.id <> reg.id
        and r.person_type <> 'visitor' and r.status = 'approved'
        and r.details ->> 'vehicle_number' = d ->> 'vehicle_number';
      if other is not null then raise exception 'This vehicle is already registered to %', other; end if;
    elsif note = '' then
      raise exception 'Enter a reason';
    end if;
    update public.registrations set
      details = case when yes then d else details end,
      -- Saying no to a change keeps what was approved before.
      status = case when yes then 'approved' when pending is null then 'refused' else status end,
      pending = null, review_note = nullif(note, ''), reviewed_by = me, reviewed_at = now(),
      version = version + 1, updated_at = now()
    where id = reg.id;
    return '{}';
  end if;

  if action = 'gateRegistration' then
    if reg.person_type = 'visitor' then raise exception 'Check visitors in from the visitor list'; end if;
    d := reg.details;
    if yes then
      if reg.status <> 'approved' then raise exception 'This vehicle is not approved yet'; end if;
      if d ->> 'work_from' > day then raise exception 'The work has not started yet'; end if;
      if d ->> 'work_until' <> '' and d ->> 'work_until' < day then raise exception 'The work period has ended'; end if;
      if d ->> 'licence_valid_until' < day then raise exception 'The driving licence has expired'; end if;
      if (body -> 'licence_seen') is distinct from 'true'::jsonb then raise exception 'Check the driving licence first'; end if;
    elsif note = '' then
      raise exception 'Enter a reason';
    end if;
    insert into public.visitors (registration_id, facility_id, name, phone, company, purpose, host,
      vehicle_number, expected_at)
    values (reg.id, reg.facility_id, d ->> 'name', reg.phone,
      coalesce(nullif(d ->> 'company', ''), d ->> 'department'), coalesce(nullif(d ->> 'purpose', ''), 'Work'),
      coalesce(nullif(d ->> 'host', ''), d ->> 'department'), d ->> 'vehicle_number', now())
    returning id into visit;
    if yes then
      -- guard_visitor checks the watchlist, and records the time and the officer.
      update public.visitors set status = 'inside', kyc_status = 'pending', kyc_id_type = 'Driving licence',
        kyc_id_last4 = d ->> 'licence_last4', kyc_consent_at = now() where id = visit;
      update public.visitors set kyc_status = 'id_seen' where id = visit;
    else
      update public.visitors set status = 'denied', denied_reason = note where id = visit;
    end if;
    update public.registrations set last_seen_at = case when yes then now() else last_seen_at end,
      version = version + 1, updated_at = now() where id = reg.id;
    return '{}';
  end if;

  if action = 'setRegistrationLink' then
    place := (body ->> 'facility_id')::uuid;
    delete from public.registration_links where facility_id = place;
    if yes then
      insert into public.registration_links values (place, gatewatch.new_pass() || gatewatch.new_pass());
    end if;
  elsif action = 'addHost' then
    d := body -> 'host';
    place := (d ->> 'facility_id')::uuid;
    other := left(regexp_replace(trim(coalesce(d ->> 'name', '')), '\s+', ' ', 'g'), 80);
    secret := left(lower(trim(coalesce(d ->> 'email', ''))), 120);
    if length(other) < 2 then raise exception 'Enter the name'; end if;
    if secret !~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$' then raise exception 'Check the email address'; end if;
    if exists (select 1 from public.hosts h where h.facility_id = place
        and (lower(h.name) = lower(other) or h.email = secret)) then
      raise exception 'Someone with this name or email is already on the list';
    end if;
    insert into public.hosts (facility_id, name, email) values (place, other, secret);
  elsif action = 'removeHost' then
    delete from public.hosts where id = (body ->> 'id')::uuid;
    if not found then raise exception 'This person is no longer on the list'; end if;
  elsif action not in ('registrationLinks', 'listHosts') then
    raise exception 'Unknown request';
  end if;

  if action in ('registrationLinks', 'setRegistrationLink') then
    return (select coalesce(jsonb_object_agg(l.facility_id, l.code), '{}')
      from public.registration_links l where public.can_access_location(l.facility_id));
  end if;
  return (select coalesce(jsonb_agg(to_jsonb(h) order by h.name), '[]')
    from public.hosts h where public.can_access_location(h.facility_id));
end $$;

revoke execute on function public.gatewatch_visitor(text, jsonb) from public;
revoke execute on function public.gatewatch_staff(text, jsonb) from public, anon;
grant execute on function public.gatewatch_visitor(text, jsonb) to anon, authenticated;
grant execute on function public.gatewatch_staff(text, jsonb) to authenticated;

-- 7. Live updates ------------------------------------------------------------------------------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['manufacturing_facilities', 'crowd_zones', 'crowd_readings', 'visitors',
    'registrations'] loop
    if not exists (select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
