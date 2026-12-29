-- Made by scripts/build-database-setup.mjs. Do not edit; change the files it is made from.
-- Paste all of it into the Supabase SQL Editor and press Run. Safe to run again.

-- >>>>>>>> migrations/000_base_tables.sql <<<<<<<<
-- Gatewatch 000: the tables the older Lovable migrations created, for a project that does not have them.
-- Nothing here changes a table that already exists. No access is given: shared-access.sql does that next.
-- Run order: 000, ../shared-access.sql, 001 to 006. `setup-all.sql` is all of them in that order.

CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plate_number TEXT UNIQUE NOT NULL,
  normalized_plate TEXT NOT NULL,
  vehicle_type TEXT NOT NULL DEFAULT 'Car',
  vehicle_color TEXT DEFAULT 'Unknown',
  registered BOOLEAN NOT NULL DEFAULT true,
  owner_name TEXT,
  owner_contact TEXT,
  pass_expiry_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
alter table public.vehicles add column if not exists vehicle_id text;
alter table public.vehicles add column if not exists department_flat text;
alter table public.vehicles add column if not exists vehicle_category text default 'Visitor';
alter table public.vehicles add column if not exists registration_date date default current_date;
alter table public.vehicles add column if not exists status text default 'Active';
alter table public.vehicles add column if not exists contact_number text;

CREATE TABLE IF NOT EXISTS public.detections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_id TEXT NOT NULL,
  plate_number TEXT NOT NULL,
  raw_ocr_text TEXT NOT NULL,
  confidence NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  vehicle_type TEXT NOT NULL DEFAULT 'Car',
  vehicle_color TEXT NOT NULL DEFAULT 'Unknown',
  vehicle_snapshot_url TEXT,
  plate_snapshot_url TEXT,
  detection_timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  verification_status TEXT NOT NULL DEFAULT 'manual_verification_required',
  processing_status TEXT NOT NULL DEFAULT 'completed',
  source TEXT NOT NULL DEFAULT 'real_ai',
  format_type TEXT DEFAULT 'standard',
  vehicle_bbox JSONB,
  plate_bbox JSONB,
  audit_trail JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_duplicate_suppressed BOOLEAN NOT NULL DEFAULT false,
  retry_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plate_number TEXT NOT NULL,
  normalized_plate TEXT NOT NULL,
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  vehicle_category TEXT NOT NULL DEFAULT 'Visitor',
  owner_name TEXT,
  department_flat TEXT,
  vehicle_type TEXT NOT NULL DEFAULT 'Car',
  vehicle_color TEXT NOT NULL DEFAULT 'Unknown',
  entry_timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  entry_camera_id TEXT NOT NULL,
  entry_camera_name TEXT,
  entry_snapshot_url TEXT,
  exit_timestamp TIMESTAMPTZ,
  exit_camera_id TEXT,
  exit_camera_name TEXT,
  exit_snapshot_url TEXT,
  duration_minutes INT,
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE' or 'COMPLETED'
  parking_charge NUMERIC(8,2) DEFAULT 0.00,
  is_overstay BOOLEAN NOT NULL DEFAULT false,
  missing_entry BOOLEAN NOT NULL DEFAULT false,
  barrier_action TEXT DEFAULT 'ALLOWED',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.blacklist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_number TEXT NOT NULL UNIQUE,
  normalized_plate TEXT NOT NULL,
  reason TEXT NOT NULL,
  threat_level TEXT NOT NULL DEFAULT 'Warning', -- 'Critical', 'Warning', 'Informational'
  added_by TEXT NOT NULL,
  added_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'RESOLVED', 'EXPIRED'
  supporting_evidence TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.security_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_number TEXT NOT NULL,
  threat_level TEXT NOT NULL DEFAULT 'Warning',
  reason TEXT NOT NULL,
  camera_id TEXT NOT NULL,
  camera_name TEXT,
  location TEXT NOT NULL,
  zone TEXT,
  detection_timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  snapshot_url TEXT,
  status TEXT NOT NULL DEFAULT 'UNACKNOWLEDGED', -- 'UNACKNOWLEDGED', 'ACKNOWLEDGED', 'RESOLVED'
  acknowledged_by TEXT,
  acknowledged_at TIMESTAMPTZ,
  resolved_by TEXT,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  barrier_action_taken TEXT DEFAULT 'NONE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  operator_id TEXT NOT NULL,
  operator_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS public.barrier_gates (
  gate_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  camera_id TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'Entry',
  status TEXT NOT NULL DEFAULT 'CLOSED', -- 'CLOSED', 'OPEN', 'HOLD_CLOSED', 'EMERGENCY_LOCKED'
  mode TEXT NOT NULL DEFAULT 'AUTOMATIC', -- 'AUTOMATIC', 'MANUAL'
  is_real_hardware BOOLEAN NOT NULL DEFAULT false,
  hardware_confirmed BOOLEAN NOT NULL DEFAULT true,
  last_action TEXT,
  last_action_by TEXT,
  last_action_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cctv_recordings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_id TEXT NOT NULL,
  camera_name TEXT,
  location TEXT,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  duration_seconds INT NOT NULL,
  video_url TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL DEFAULT 0,
  resolution TEXT DEFAULT '1920x1080',
  fps INT DEFAULT 30,
  nvr_channel_id TEXT,
  storage_backend TEXT NOT NULL DEFAULT 'supabase_storage',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Critical', 'Warning', 'Informational')),
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'webhook')),
  is_read BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'UNACKNOWLEDGED' CHECK (status IN ('UNACKNOWLEDGED', 'ACKNOWLEDGED', 'RESOLVED')),
  acknowledged_by TEXT,
  acknowledged_at TIMESTAMPTZ,
  resolved_by TEXT,
  resolved_at TIMESTAMPTZ,
  resolution_notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.webhook_endpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret_token TEXT NOT NULL,
  subscribed_events TEXT[] NOT NULL DEFAULT '{"detections", "blacklist_alert", "overstay", "gate_emergency"}'::text[],
  enabled BOOLEAN NOT NULL DEFAULT true,
  last_ping_at TIMESTAMPTZ,
  last_status INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.webhook_delivery_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id UUID REFERENCES public.webhook_endpoints(id) ON DELETE CASCADE,
  webhook_name TEXT,
  event TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED')),
  response_code INT NOT NULL,
  error_details TEXT,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

create table if not exists public.system_settings (
  id text primary key default 'global-default',
  config jsonb not null default '{}'::jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);

-- Closed until shared-access.sql says who may read what.
do $$
declare t text;
begin
  foreach t in array array['vehicles', 'detections', 'visits', 'blacklist', 'security_alerts',
    'security_audit_logs', 'barrier_gates', 'cctv_recordings', 'notifications', 'webhook_endpoints',
    'webhook_delivery_logs', 'system_settings'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create or replace function public.enforce_audit_log_immutability() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Audit log records cannot be changed or deleted';
end $$;
drop trigger if exists trg_prevent_audit_log_mutation on public.security_audit_logs;
create trigger trg_prevent_audit_log_mutation before update or delete on public.security_audit_logs
  for each row execute function public.enforce_audit_log_immutability();

-- Photos and recordings are private from the start.
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values
      ('vehicle-snapshots', 'vehicle-snapshots', false),
      ('cctv-recordings', 'cctv-recordings', false),
      ('evidence', 'evidence', false)
    on conflict (id) do nothing;
  end if;
end $$;

-- >>>>>>>> shared-access.sql <<<<<<<<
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
alter table public.manufacturing_facilities add column if not exists visitor_parking integer
  not null default 0 check (visitor_parking between 0 and 500);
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
-- When they plan to leave, and if they asked for a parking place.
alter table public.visitors add column if not exists leave_at timestamptz;
alter table public.visitors add column if not exists parking boolean not null default false;
-- When they reached the gate, and the parking place they were given at check-in.
alter table public.visitors add column if not exists arrived_at timestamptz;
alter table public.visitors add column if not exists parking_slot integer;
create unique index if not exists visitors_one_per_parking_place
  on public.visitors (facility_id, parking_slot) where status = 'inside';
create index if not exists visitors_facility_time on public.visitors (facility_id, created_at desc);
-- What each site decides for itself, written on the Site Rules screen: hours, approvals, limits.
alter table public.manufacturing_facilities add column if not exists rules jsonb not null default '{}';
-- Approvals, equipment, meals and the other details of a visit.
alter table public.visitors add column if not exists extra jsonb not null default '{}';

-- not_needed, waiting, approved or refused.
create or replace function public.visit_approval(extra jsonb) returns text
language sql immutable set search_path = '' as $$
  select case
    when jsonb_array_length(coalesce(extra -> 'approvals', '[]')) = 0 then 'not_needed'
    when extra -> 'approvals' @> '[{"status": "refused"}]' then 'refused'
    when extra -> 'approvals' @> '[{"status": "waiting"}]' then 'waiting'
    else 'approved' end
$$;

-- The answers given to each approval step, with the officer and the time of this database.
create or replace function public.stamp_approvals(before jsonb, after jsonb, may_decide boolean, me text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  old_step jsonb;
  new_step jsonb;
  result jsonb := '[]';
begin
  for old_step in select value from jsonb_array_elements(coalesce(before, '[]')) loop
    select value into new_step from jsonb_array_elements(coalesce(after, '[]'))
      where value ->> 'step' = old_step ->> 'step' limit 1;
    if new_step is null or new_step ->> 'status' = old_step ->> 'status' then
      result := result || jsonb_build_array(old_step);
      continue;
    end if;
    if old_step ->> 'status' <> 'waiting' or new_step ->> 'status' not in ('approved', 'refused') then
      raise exception 'There is nothing to approve';
    end if;
    -- A guard may write down what the host said. The rest needs a supervisor.
    if old_step ->> 'step' <> 'host' and not may_decide then
      raise exception 'Only a supervisor can approve this';
    end if;
    if new_step ->> 'status' = 'refused' and trim(coalesce(new_step ->> 'note', '')) = '' then
      raise exception 'Enter a reason';
    end if;
    result := result || jsonb_build_array(jsonb_build_object('step', old_step ->> 'step',
      'status', new_step ->> 'status', 'by', coalesce(me, ''), 'at', now(),
      'note', left(coalesce(new_step ->> 'note', ''), 200)));
  end loop;
  return result;
end $$;

-- The equipment list after a change by staff. What was declared stays on the list as it was written,
-- each item only moves forward, and only a supervisor may allow or refuse one.
create or replace function public.check_equipment(before jsonb, after jsonb, needs_approval jsonb, may_decide boolean)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  old_item jsonb;
  item jsonb;
  step text;
  result jsonb := '[]';
begin
  for old_item in select value from jsonb_array_elements(coalesce(before, '[]')) loop
    select value into item from jsonb_array_elements(coalesce(after, '[]'))
      where value ->> 'id' = old_item ->> 'id' limit 1;
    if item is null then raise exception 'Equipment cannot be taken off the list'; end if;
    if item ->> 'clearance' is distinct from old_item ->> 'clearance' then
      if old_item ->> 'clearance' <> 'waiting' or coalesce(item ->> 'clearance', '') not in ('approved', 'refused') then
        raise exception 'There is nothing to approve';
      end if;
      if not may_decide then raise exception 'Only a supervisor can approve this'; end if;
    end if;
    step := (old_item ->> 'status') || '>' || coalesce(item ->> 'status', '');
    if item ->> 'status' is distinct from old_item ->> 'status'
        and step not in ('declared>inside', 'inside>returned', 'inside>missing', 'missing>returned') then
      raise exception 'This item cannot be changed that way';
    end if;
    result := result || jsonb_build_array(old_item || jsonb_build_object('clearance', item -> 'clearance',
      'status', item -> 'status',
      'inAt', case when step = 'declared>inside' then to_jsonb(now()) else old_item -> 'inAt' end,
      'outAt', case when step in ('inside>returned', 'missing>returned') then to_jsonb(now()) else old_item -> 'outAt' end));
  end loop;
  -- Items found at the gate.
  for item in select value from jsonb_array_elements(coalesce(after, '[]')) loop
    continue when exists (select 1 from jsonb_array_elements(coalesce(before, '[]')) o where o.value ->> 'id' = item ->> 'id');
    if coalesce(item ->> 'id', '') = '' or coalesce(item ->> 'kind', '') = ''
        or coalesce(item ->> 'quantity', '') !~ '^[1-9]\d{0,2}$' then
      raise exception 'Enter the kind of equipment and how many';
    end if;
    result := result || jsonb_build_array(jsonb_build_object('id', left(item ->> 'id', 60), 'kind', left(item ->> 'kind', 60),
      'detail', left(coalesce(item ->> 'detail', ''), 120), 'serial', left(coalesce(item ->> 'serial', ''), 60),
      'quantity', (item ->> 'quantity')::integer, 'reason', left(coalesce(item ->> 'reason', ''), 120), 'undeclared', true,
      'clearance', case when coalesce(needs_approval, '[]') ? (item ->> 'kind') then 'waiting' else 'not_needed' end,
      'status', case when item ->> 'status' = 'inside' then 'inside' else 'declared' end,
      'inAt', case when item ->> 'status' = 'inside' then to_jsonb(now()) else 'null' end, 'outAt', null));
  end loop;
  if jsonb_array_length(result) > 40 then raise exception 'Too many items for one visit'; end if;
  return result;
end $$;

-- Why this person may not come in now, or null. The app shows the same reasons.
create or replace function public.gate_block(v public.visitors) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  rules jsonb;
  law jsonb;
  clock timestamp := now() at time zone 'Asia/Kolkata';
  kind text;
begin
  select f.rules into rules from public.manufacturing_facilities f where f.id = v.facility_id;
  case public.visit_approval(v.extra)
    when 'waiting' then return 'This visit is waiting for approval';
    when 'refused' then return 'This visit was not approved';
    else null;
  end case;
  if v.leave_at is not null and v.leave_at < now() then return 'The pass has expired'; end if;
  if v.extra -> 'equipment' @> '[{"clearance": "waiting"}]' then
    return 'Equipment is waiting for approval';
  end if;
  if rules ->> 'maxInside' is not null then
    -- One at a time, so two gates cannot both let in the last person.
    perform pg_advisory_xact_lock(hashtext('inside-' || v.facility_id));
    if (select count(*) from public.visitors x where x.facility_id = v.facility_id and x.status = 'inside')
        >= (rules ->> 'maxInside')::integer then
      return 'This site is full';
    end if;
  end if;
  law := rules -> 'compliance';
  -- Nothing is enforced until someone confirmed that it is right for this site.
  if coalesce(law ->> 'confirmedBy', '') = '' then return null; end if;
  if law ->> 'minAge' is not null and coalesce(v.extra ->> 'bornOn', '') <> ''
      and extract(year from age(clock::date, (v.extra ->> 'bornOn')::date)) < (law ->> 'minAge')::integer then
    return 'This person is younger than the minimum age of this site';
  end if;
  if v.extra ->> 'category' = 'contractor' then
    for kind in select jsonb_array_elements_text(coalesce(law -> 'contractorPermits', '[]')) loop
      if to_regclass('public.app_records') is null or not exists (select 1 from public.app_records r
          where r.collection = 'safety_permits' and r.facility_id = v.facility_id
            and r.data ->> 'phone' = v.phone and r.data ->> 'kind' = kind
            and coalesce(r.data ->> 'revoked', 'false') <> 'true'
            and to_char(clock, 'YYYY-MM-DD') between r.data ->> 'validFrom' and r.data ->> 'validUntil') then
        return 'No valid ' || lower(kind);
      end if;
    end loop;
    if jsonb_typeof(law -> 'contractorHours') = 'object' and (to_char(clock, 'HH24:MI') < law #>> '{contractorHours,from}'
        or to_char(clock, 'HH24:MI') >= law #>> '{contractorHours,to}') then
      return 'Contractors may not work at this time';
    end if;
  end if;
  return null;
end $$;
revoke execute on function public.gate_block(public.visitors) from public, anon, authenticated;
revoke execute on function public.stamp_approvals(jsonb, jsonb, boolean, text) from public, anon, authenticated;
revoke execute on function public.check_equipment(jsonb, jsonb, jsonb, boolean) from public, anon, authenticated;

-- The same rules as the app, so they still hold if someone bypasses the screens.
create or replace function public.guard_visitor() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  trusted boolean := auth.role() is null or auth.role() = 'service_role';
  listed boolean := false;
  stopped text;
  me text := (select p.full_name from public.user_profiles p where p.user_id = auth.uid());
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
      new.arrived_at := null;
      new.parking_slot := null;
      -- Areas come with an approval. A registration brings the ones a supervisor chose.
      if new.registration_id is null and not public.is_supervisor() then new.extra := new.extra - 'zones'; end if;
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
  new.parking_slot := old.parking_slot;
  -- What the person said about themselves stays as they said it. Only they can change it, through
  -- gatewatch_visitor(), which says so for this one change.
  if coalesce(current_setting('gatewatch.own_change', true), '') <> 'on' then
  new.extra := (new.extra - array['category', 'gender', 'bornOn', 'emergencyName', 'emergencyPhone',
      'institution', 'safetyAgreedAt', 'hasPhoto', 'approvals'])
    || (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(old.extra)
      where key in ('category', 'gender', 'bornOn', 'emergencyName', 'emergencyPhone', 'institution',
        'safetyAgreedAt', 'hasPhoto'))
    || case when old.extra ? 'approvals' then jsonb_build_object('approvals', public.stamp_approvals(
        old.extra -> 'approvals', new.extra -> 'approvals', public.is_supervisor(), me)) else '{}' end;
  if new.extra -> 'equipment' is distinct from old.extra -> 'equipment' then
    new.extra := new.extra || jsonb_build_object('equipment', public.check_equipment(
      old.extra -> 'equipment', new.extra -> 'equipment',
      (select f.rules -> 'equipmentApproval' from public.manufacturing_facilities f where f.id = old.facility_id),
      public.is_supervisor()));
  end if;
  if new.extra ? 'ppeSeenBy' and new.extra -> 'ppeSeenBy' is distinct from old.extra -> 'ppeSeenBy' then
    new.extra := new.extra || jsonb_build_object('ppeSeenBy', coalesce(me, 'Staff'));
  end if;
  if new.extra -> 'zones' is distinct from old.extra -> 'zones' and not public.is_supervisor() then
    raise exception 'Only a supervisor can change the areas on a pass';
  end if;
  end if;
  if pg_column_size(new.extra) > 64000 then raise exception 'Too many details for one visit'; end if;
  -- The first press of Arrived counts, with the time of this database.
  new.arrived_at := coalesce(old.arrived_at,
    case when new.arrived_at is not null and old.status = 'expected' then now() end);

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
      stopped := public.gate_block(new);
      if stopped is not null then raise exception '%', stopped; end if;
      new.check_in_at := now();
      new.arrived_at := coalesce(new.arrived_at, now());
      -- What they declared comes in with them, except what was refused.
      if jsonb_array_length(coalesce(new.extra -> 'equipment', '[]')) > 0 then
        new.extra := jsonb_set(new.extra, '{equipment}', (select jsonb_agg(
            case when value ->> 'status' = 'declared' and value ->> 'clearance' <> 'refused'
              then value || jsonb_build_object('status', 'inside', 'inAt', now()) else value end order by ordinality)
          from jsonb_array_elements(new.extra -> 'equipment') with ordinality));
      end if;
      if new.parking and new.vehicle_number <> '' then
        -- One at a time, so two gates cannot give away the same place.
        perform pg_advisory_xact_lock(hashtext('parking-' || new.facility_id));
        select min(place) into new.parking_slot
        from public.manufacturing_facilities f, generate_series(1, f.visitor_parking) place
        where f.id = new.facility_id and not exists (select 1 from public.visitors v
          where v.facility_id = f.id and v.status = 'inside' and v.parking_slot = place);
      end if;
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
      new.kyc_reviewed_by := me;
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
drop index if exists public.registrations_one_per_vehicle;
create unique index registrations_one_per_vehicle
  on public.registrations ((details ->> 'vehicle_number'))
  where person_type <> 'visitor' and status = 'approved' and details ->> 'vehicle_number' <> '';
-- Photos are apart, so that lists stay quick. Only the functions below can read them.
create table if not exists public.registration_photos (
  registration_id uuid primary key references public.registrations(id) on delete cascade,
  photo text not null check (photo like 'data:image/jpeg;base64,%' and length(photo) < 60000)
);
alter table public.registration_photos enable row level security;
revoke all on public.registration_photos from anon, authenticated;

create table if not exists public.registration_links (
  facility_id uuid primary key references public.manufacturing_facilities(id) on delete cascade,
  code text not null unique
);

alter table public.registrations enable row level security;
alter table public.registration_links enable row level security;
-- Reading is needed for live updates. Every change goes through the functions below.
drop policy if exists "Read own locations" on public.registrations;
create policy "Read own locations" on public.registrations for select to authenticated
  using (public.can_access_location(facility_id));

alter table public.visitors add column if not exists visitor_type text;
alter table public.visitors add column if not exists registration_id uuid
  references public.registrations(id) on delete set null;

-- Runs as the person saving, so it can tell a browser from the functions below.
create or replace function public.guard_visitor_registration() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.registration_id := null;
      new.extra := new.extra - 'approvals';
    else
      new.registration_id := old.registration_id;
      new.visitor_type := old.visitor_type;
      new.leave_at := old.leave_at;
      new.parking := old.parking;
    end if;
  end if;
  return new;
end $$;
-- An earlier version of this file made visitors wait for the person they are meeting.
drop trigger if exists guard_visitor_approval on public.visitors;
drop function if exists public.guard_visitor_approval();
drop trigger if exists guard_visitor_registration on public.visitors;
create trigger guard_visitor_registration before insert or update on public.visitors
  for each row execute function public.guard_visitor_registration();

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

-- The other details of a visit: only the known fields, each checked.
create or replace function gatewatch.extra(kind text, e jsonb, rules jsonb, visit_type text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  form jsonb := coalesce(rules -> 'form', '{}');
  d jsonb := jsonb_build_object('category', kind);
  item jsonb;
  items jsonb := '[]';
  meals jsonb := '{}';
  meal text;
  how_many integer;
  field text;
  photos integer := 0;
  shot text;
begin
  if e is null or jsonb_typeof(e) <> 'object' then e := '{}'; end if;
  foreach field in array array['department', 'gender', 'bornOn', 'emergencyName', 'emergencyPhone', 'institution', 'mealAt'] loop
    if trim(coalesce(e ->> field, '')) <> '' then
      d := d || jsonb_build_object(field, left(trim(e ->> field), 80));
    end if;
  end loop;
  if d ->> 'gender' not in ('Female', 'Male', 'Other', 'Prefer not to say') then raise exception 'Choose from the list'; end if;
  if d ? 'bornOn' and (not gatewatch.is_day(d ->> 'bornOn') or d ->> 'bornOn' > gatewatch.today()
      or d ->> 'bornOn' < '1900-01-01') then
    raise exception 'Check the date of birth';
  end if;
  if d ? 'emergencyPhone' then
    d := d || jsonb_build_object('emergencyPhone', regexp_replace(regexp_replace(d ->> 'emergencyPhone', '[\s-]', '', 'g'), '^\+?91(?=\d{10}$)', ''));
    if d ->> 'emergencyPhone' !~ '^[6-9]\d{9}$' then raise exception 'Enter a 10-digit emergency number'; end if;
  end if;
  if d ? 'mealAt' and d ->> 'mealAt' !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception 'Check the meal time'; end if;
  if jsonb_typeof(e -> 'meals') = 'object' then
    foreach meal in array array['breakfast', 'lunch', 'dinner', 'refreshments'] loop
      continue when coalesce(e -> 'meals' ->> meal, '') !~ '^\d{1,2}$';
      how_many := (e -> 'meals' ->> meal)::integer;
      if how_many > 20 then raise exception 'Ask for 20 meals at most'; end if;
      if how_many > 0 then meals := meals || jsonb_build_object(meal, how_many); end if;
    end loop;
    if meals <> '{}' then d := d || jsonb_build_object('meals', meals); end if;
  end if;
  if jsonb_typeof(e -> 'equipment') = 'array' then
    if jsonb_array_length(e -> 'equipment') > 20 then raise exception 'List 20 items at most'; end if;
    for item in select value from jsonb_array_elements(e -> 'equipment') loop
      if item ->> 'kind' is null or item ->> 'kind' not in ('Laptop', 'Mobile phone', 'Camera', 'USB / storage device', 'Testing equipment',
          'Maintenance tools', 'Industrial equipment', 'Other materials') then
        raise exception 'Choose the kind of equipment';
      end if;
      if coalesce(item ->> 'quantity', '') !~ '^[1-9]\d{0,2}$' then raise exception 'Enter how many items'; end if;
      -- A small picture of the item, for example of a laptop. At most three for one visit.
      shot := coalesce(item ->> 'photo', '');
      if shot <> '' then
        photos := photos + 1;
        if shot !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' or length(shot) > 14000 or photos > 3 then
          raise exception 'This picture of the item cannot be used';
        end if;
      end if;
      items := items || jsonb_build_array(case when shot = '' then '{}' else jsonb_build_object('photo', shot) end || jsonb_build_object('id', gen_random_uuid(), 'kind', item ->> 'kind',
        'detail', left(trim(coalesce(item ->> 'detail', '')), 120), 'serial', left(trim(coalesce(item ->> 'serial', '')), 60),
        'quantity', (item ->> 'quantity')::integer, 'reason', left(trim(coalesce(item ->> 'reason', '')), 120),
        'clearance', case when coalesce(rules -> 'equipmentApproval', '[]') ? (item ->> 'kind') then 'waiting' else 'not_needed' end,
        'status', 'declared', 'inAt', null, 'outAt', null));
    end loop;
    if items <> '[]' then d := d || jsonb_build_object('equipment', items); end if;
  end if;

  if form -> 'emergencyContact' = 'true' and not (d ? 'emergencyName' and d ? 'emergencyPhone') then
    raise exception 'Enter an emergency contact';
  end if;
  if form -> 'gender' = 'true' and not d ? 'gender' then raise exception 'Choose a gender, or Prefer not to say'; end if;
  if form -> 'birthDate' = 'true' and not d ? 'bornOn' then raise exception 'Enter the date of birth'; end if;
  if rules #> '{compliance,needsInstitution}' = 'true' and not d ? 'institution'
      and visit_type in ('Student / Institutional Visit', 'Apprentice / Training Visit') then
    raise exception 'Enter the school, college or training body';
  end if;
  if coalesce(form ->> 'safetyText', '') <> '' then
    if e -> 'safety' is distinct from 'true' then raise exception 'Agree to the safety rules first'; end if;
    d := d || jsonb_build_object('safetyAgreedAt', now());
  end if;
  -- A site that does not need these must not keep them.
  if form -> 'gender' is distinct from 'true' then d := d - 'gender'; end if;
  if form -> 'birthDate' is distinct from 'true' then d := d - 'bornOn'; end if;
  return d;
end $$;

-- A visit that still needs answers starts with every step waiting.
create or replace function gatewatch.first_steps(rules jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select case when jsonb_array_length(coalesce(rules -> 'approvals', '[]')) = 0 then '{}' else jsonb_build_object('approvals',
    (select jsonb_agg(jsonb_build_object('step', value, 'status', 'waiting', 'by', '', 'at', null, 'note', ''))
      from jsonb_array_elements_text(rules -> 'approvals'))) end
$$;

-- What the public form may know about a site. Phone numbers of staff are left out.
create or replace function gatewatch.form_of(f public.manufacturing_facilities) returns jsonb
language sql stable set search_path = '' as $$
  select case when f.rules = '{}' then null else jsonb_build_object('form', f.rules -> 'form', 'hours', f.rules -> 'hours',
    'departments', coalesce(f.rules -> 'departments', '[]'),
    'hosts', (select coalesce(jsonb_agg(jsonb_build_object('name', h ->> 'name', 'department', h ->> 'department')), '[]')
      from jsonb_array_elements(coalesce(f.rules -> 'hosts', '[]')) h),
    'needsApproval', jsonb_array_length(coalesce(f.rules -> 'approvals', '[]')) > 0,
    'needsInstitution', coalesce(f.rules #> '{compliance,needsInstitution}', 'false')) end
$$;

create or replace function gatewatch.save_photo(reg uuid, photo jsonb) returns boolean
language plpgsql set search_path = '' as $$
begin
  if photo is null or jsonb_typeof(photo) <> 'string' or photo = '""' then return false; end if;
  if photo #>> '{}' !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$' or length(photo #>> '{}') >= 60000 then
    raise exception 'This photo cannot be used. Choose another one';
  end if;
  insert into public.registration_photos values (reg, photo #>> '{}')
  on conflict (registration_id) do update set photo = excluded.photo;
  return true;
end $$;

-- Takes only the known fields, tidies them, and checks them for this kind of person.
drop function if exists gatewatch.details(text, jsonb);
create or replace function gatewatch.details(kind text, typed jsonb, rules jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  d jsonb := '{}';
  field text;
  at timestamptz;
  leave timestamptz;
begin
  if kind is null or kind not in ('visitor', 'contractor', 'employee') then
    raise exception 'Choose Visitor, Contractor or Employee';
  end if;
  foreach field in array array['name', 'company', 'department', 'employee_number', 'host', 'purpose',
    'vehicle_number', 'vehicle_type', 'licence_last4', 'licence_valid_until', 'visit_at', 'work_from',
    'work_until', 'visitor_type', 'email', 'leave_at', 'parking', 'id_type'] loop
    d := d || jsonb_build_object(field, left(trim(coalesce(typed ->> field, '')), 120));
  end loop;
  d := d || jsonb_build_object('vehicle_number', gatewatch.plate(d ->> 'vehicle_number'),
    'licence_last4', upper(d ->> 'licence_last4'));

  if length(d ->> 'name') not between 2 and 80 then raise exception 'Enter your name'; end if;
  if kind <> 'employee' then
    if length(d ->> 'host') < 2 then raise exception 'Enter who you are meeting'; end if;
    if length(d ->> 'purpose') < 2 then raise exception 'Enter the purpose'; end if;
  end if;
  if (d ->> 'vehicle_number' <> '' or kind = 'employee') and d ->> 'vehicle_number'
      !~ '^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$' then
    raise exception 'Check the vehicle number, for example TN 01 AB 1234';
  end if;
  if d ->> 'vehicle_number' = '' then
    d := d || '{"vehicle_type": "", "licence_last4": "", "licence_valid_until": ""}';
  end if;
  if (d ->> 'vehicle_type' <> '' or (kind <> 'visitor' and d ->> 'vehicle_number' <> '')) and d ->> 'vehicle_type' not in ('Car', 'SUV',
      'Truck', 'Bus', 'Motorcycle', 'Van', 'Auto Rickshaw', 'Commercial', 'Ambulance', 'Fire vehicle', 'Other') then
    raise exception 'Choose the vehicle type';
  end if;

  -- An older copy of the app asks contractors for no visit time.
  if kind = 'visitor' or (kind = 'contractor' and d ->> 'visit_at' <> '') then
    if d ->> 'visitor_type' = '' then d := d || '{"visitor_type": "Guest"}'; end if;
    if d ->> 'visitor_type' not in ('Guest', 'Vendor', 'Delivery', 'Interview candidate', 'VIP',
        'Government official', 'Service engineer', 'Business Meeting', 'Personal Visit', 'Industrial Visit',
        'Vendor / Supplier Visit', 'Contractor Visit', 'Maintenance and Service', 'Audit and Inspection',
        'Government Official Visit', 'Student / Institutional Visit', 'Apprentice / Training Visit', 'Interview',
        'Material Delivery', 'Emergency Visit', 'Other') then
      raise exception 'Choose the type of visitor';
    end if;
    begin
      at := (d ->> 'visit_at')::timestamptz;
    exception when others then at := null;
    end;
    if at is null or at < now() - interval '1 hour' or at > now() + interval '90 days' then
      raise exception 'Choose a visit time within the next 90 days';
    end if;
    if jsonb_typeof(rules -> 'hours') = 'object' and d ->> 'visitor_type' <> 'Emergency Visit'
        and (not rules #> '{hours,days}' @> to_jsonb(extract(isodow from at at time zone 'Asia/Kolkata')::integer)
          or to_char(at at time zone 'Asia/Kolkata', 'HH24:MI') < rules #>> '{hours,from}'
          or to_char(at at time zone 'Asia/Kolkata', 'HH24:MI') >= rules #>> '{hours,to}') then
      raise exception 'Visits are possible from % to %. Choose another time', rules #>> '{hours,from}', rules #>> '{hours,to}';
    end if;
    -- These may be missing: an older copy of the visitor app does not ask for them.
    if d ->> 'email' <> '' and d ->> 'email' !~ '^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$' then
      raise exception 'Check the email address';
    end if;
    -- Only the kind of document. Its number is never asked for.
    if d ->> 'id_type' not in ('', 'Aadhaar', 'Driving licence', 'Passport', 'Voter ID', 'PAN card', 'Company ID') then
      raise exception 'Choose the ID you will bring';
    end if;
    if d ->> 'parking' <> 'yes' or d ->> 'vehicle_number' = '' then d := d || '{"parking": ""}'; end if;
    if d ->> 'leave_at' <> '' then
      begin
        leave := (d ->> 'leave_at')::timestamptz;
      exception when others then leave := null;
      end;
      if leave is null or leave <= at then
        raise exception 'The check-out time must be after the check-in time';
      end if;
      if leave > at + interval '30 days' then raise exception 'A visit can be 30 days at most'; end if;
      d := d || jsonb_build_object('leave_at', to_char(leave at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
    end if;
    d := d || jsonb_build_object('visit_at', to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  end if;
  -- An older copy of the app sends none of the other details.
  if kind <> 'employee' and (typed ? 'extra' or rules <> '{}') then
    d := d || jsonb_build_object('extra', gatewatch.extra(kind, typed -> 'extra', rules, d ->> 'visitor_type'));
  end if;
  -- Asked by the new form. An older copy of the app sends no `extra`.
  if kind = 'visitor' and typed ? 'extra' and length(d ->> 'company') < 2 then raise exception 'Enter your company'; end if;
  if kind <> 'employee' and typed ? 'extra' and rules #> '{form,email}' = 'true' and d ->> 'email' = '' then
    raise exception 'Enter your email address';
  end if;
  if kind = 'visitor' then
    return d || '{"department": "", "employee_number": "", "licence_last4": "", "licence_valid_until": "", "work_from": "", "work_until": ""}';
  end if;

  if d ->> 'visit_at' = '' then d := d || '{"email": "", "leave_at": "", "parking": "", "id_type": "", "visitor_type": ""}'; end if;
  -- Four characters exactly, so a full licence number can never be stored.
  if d ->> 'vehicle_number' = '' then null; -- No vehicle, so no driving licence
  elsif d ->> 'licence_last4' !~ '^[A-Z0-9]{4}$' then
    raise exception 'Enter only the last 4 characters of the driving licence';
  elsif not gatewatch.is_day(d ->> 'licence_valid_until') then
    raise exception 'Enter the date your driving licence is valid until';
  end if;
  if d ->> 'licence_valid_until' <> '' and d ->> 'licence_valid_until' < gatewatch.today() then raise exception 'This driving licence has expired'; end if;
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
  if d ->> 'licence_valid_until' <> '' and d ->> 'licence_valid_until' < d ->> 'work_from' then
    raise exception 'This driving licence expires before the work starts';
  end if;
  return d || '{"department": "", "employee_number": ""}';
end $$;

-- What the person sees of their own registration. Active visits carry live check-in, leave time, and tracked area.
create or replace function gatewatch.own(reg public.registrations) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  base jsonb;
  v public.visitors;
  has_visit boolean := false;
  area_name text := '';
  area_kind text := '';
  visit_status text;
begin
  base := coalesce(reg.pending, reg.details) || jsonb_build_object(
    'person_type', reg.person_type, 'phone', reg.phone, 'pass_number', reg.pass_number,
    'change_waiting', reg.pending is not null, 'note', reg.review_note,
    'site', (select f.name from public.manufacturing_facilities f where f.id = reg.facility_id),
    'form', (select gatewatch.form_of(f) from public.manufacturing_facilities f where f.id = reg.facility_id),
    'photo', (select p.photo from public.registration_photos p where p.registration_id = reg.id));

  select x.* into v
  from public.visitors x
  where (reg.person_type = 'visitor' and x.id = reg.id)
     or (reg.person_type <> 'visitor' and x.registration_id = reg.id and x.status = 'inside')
  order by x.check_in_at desc nulls last, x.created_at desc
  limit 1;
  has_visit := found;

  if not has_visit then
    if reg.person_type <> 'visitor' then
      return base || jsonb_build_object('status', reg.status);
    end if;
    -- The company deleted the visit.
    return base || '{"status": "expired"}'::jsonb;
  end if;

  if v.status = 'inside' and v.check_in_at is not null and to_regclass('public.app_records') is not null then
    execute $q$
      select e.data ->> 'zoneName', e.data ->> 'kind'
      from public.app_records e
      where e.collection = 'access_events'
        and e.data ->> 'visitorId' = $1
        and e.data ->> 'kind' <> 'refused'
        and nullif(e.data ->> 'at', '')::timestamptz >= $2
      order by nullif(e.data ->> 'at', '')::timestamptz desc nulls last
      limit 1
    $q$ into area_name, area_kind using v.id::text, v.check_in_at;
    if coalesce(area_kind, '') <> 'in' then area_name := ''; end if;
  end if;

  visit_status := case
    when v.status <> 'expected' then v.status
    when public.visit_approval(v.extra) = 'waiting' then 'waiting'
    when public.visit_approval(v.extra) = 'refused' then 'refused'
    when coalesce(v.leave_at, v.expected_at + interval '8 hours') < now() then 'expired'
    else 'expected' end;

  return base || jsonb_build_object(
    'extra', v.extra,
    'visit_at', coalesce(
      to_char(v.expected_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      coalesce(reg.pending, reg.details) ->> 'visit_at',
      ''
    ),
    'leave_at', coalesce(
      to_char(v.leave_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      coalesce(reg.pending, reg.details) ->> 'leave_at',
      ''
    ),
    'check_in_at', coalesce(
      to_char(v.check_in_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      ''
    ),
    'check_out_at', coalesce(
      to_char(v.check_out_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      ''
    ),
    'parking_slot', coalesce(v.parking_slot::text, ''),
    'current_area', coalesce(area_name, ''),
    'status', visit_status
  );
end $$;

-- What staff see.
create or replace function gatewatch.for_staff(reg public.registrations) returns jsonb
language sql stable set search_path = '' as $$
  select reg.details || (to_jsonb(reg) - 'details')
$$;

-- 90 days after they were last used, registrations and the visits made from them are deleted.
-- Visitors that staff entered are not touched.
create or replace function gatewatch.clean_old() returns void
language plpgsql set search_path = '' as $$
declare oldest timestamptz := now() - interval '90 days';
begin
  if gatewatch.tried_too_often('clean', 1, 86400) then return; end if;
  delete from public.visitors v where v.registration_id is not null
    and greatest(v.expected_at, v.leave_at, v.check_in_at, v.check_out_at) < oldest;
  delete from public.registrations r where greatest(r.updated_at, r.reviewed_at, r.last_seen_at,
    nullif(r.details ->> 'visit_at', '')::timestamptz,
    nullif(r.details ->> 'leave_at', '')::timestamptz,
    nullif(r.details ->> 'work_until', '')::timestamptz) < oldest;
  if to_regclass('public.app_records') is not null then
    delete from public.app_records a where a.collection in ('access_events', 'escalations', 'roll_calls')
      and a.updated_at < oldest;
  end if;
end $$;

create or replace function public.gatewatch_visitor(action text, body jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  site public.manufacturing_facilities;
  reg public.registrations;
  person jsonb := coalesce(body -> 'person', '{}');
  kind text := body ->> 'type';
  mobile text;
  pass_key text;
  rate_key text;
  d jsonb;
begin
  if action in ('registrationSite', 'register') then
    select f.* into site from public.registration_links l
      join public.manufacturing_facilities f on f.id = l.facility_id where l.code = body ->> 'link';
    if site.id is null then raise exception 'This link no longer works. Ask the company for a new one'; end if;
    if action = 'registrationSite' then
      return jsonb_build_object('site', site.name, 'id', site.id, 'organization', site.company_name,
        'form', gatewatch.form_of(site), 'itemPhoto', true,
        -- Other sites of the same organization that chose to be on the list.
        'sites', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'site', f.name,
            'organization', f.company_name, 'form', gatewatch.form_of(f)) order by f.name), '[]')
          from public.manufacturing_facilities f where f.id <> site.id and f.status = 'ACTIVE'
            and f.company_name = site.company_name and f.rules #> '{form,listed}' = 'true'));
    end if;
    if coalesce(body ->> 'site', site.id::text) <> site.id::text then
      select f.* into site from public.manufacturing_facilities f where f.id::text = body ->> 'site'
        and f.status = 'ACTIVE' and f.company_name = site.company_name and f.rules #> '{form,listed}' = 'true';
      if site.id is null then raise exception 'This site cannot be chosen'; end if;
    end if;

    mobile := regexp_replace(regexp_replace(coalesce(person ->> 'phone', ''), '[\s-]', '', 'g'),
      '^\+?91(?=\d{10}$)', '');
    if mobile !~ '^[6-9]\d{9}$' then raise exception 'Enter a 10-digit mobile number'; end if;
    d := gatewatch.details(kind, person, site.rules);
    if site.rules #> '{form,photo}' = 'true' and coalesce(person ->> 'photo', '') = '' then
      raise exception 'Add a photo';
    end if;
    if (body -> 'consent') is distinct from 'true'::jsonb then
      raise exception 'Tick the box to agree first';
    end if;
    if gatewatch.tried_too_often('reg-all', 200, 3600)
        or gatewatch.tried_too_often('reg-' || mobile, 5, 3600) then
      raise exception 'Too many registrations just now. Try again in an hour';
    end if;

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
    insert into public.registrations (facility_id, person_type, status, pass_number, phone, details)
    values (site.id, kind, case when kind = 'visitor' then 'registered' else 'waiting' end,
      'GW-' || gatewatch.new_pass(), mobile, d)
    returning * into reg;
    if gatewatch.save_photo(reg.id, person -> 'photo') then
      update public.registrations set details = jsonb_set(details, '{extra}',
        coalesce(details -> 'extra', '{}') || '{"hasPhoto": true}') where id = reg.id returning * into reg;
      d := reg.details;
    end if;
    if kind = 'visitor' then
      -- Someone who never came must not be stopped from registering again.
      update public.visitors set status = 'denied', denied_reason = 'Did not come'
      where phone = mobile and status = 'expected' and registration_id is not null
        and expected_at < now() - interval '1 day';
      insert into public.visitors (id, registration_id, facility_id, name, phone, company, purpose, host,
        vehicle_number, expected_at, visitor_type, leave_at, parking, extra)
      values (reg.id, reg.id, site.id, d ->> 'name', mobile, d ->> 'company', d ->> 'purpose', d ->> 'host',
        d ->> 'vehicle_number', (d ->> 'visit_at')::timestamptz, d ->> 'visitor_type',
        nullif(d ->> 'leave_at', '')::timestamptz, d ->> 'parking' = 'yes',
        coalesce(d -> 'extra', '{}') || gatewatch.first_steps(site.rules));
    end if;
    return gatewatch.own(reg);
  end if;

  if action in ('myRegistration', 'changeMyRegistration') then
    mobile := right(regexp_replace(coalesce(body ->> 'phone', ''), '\D', '', 'g'), 10);
    pass_key := 'GW' || regexp_replace(gatewatch.plate(body ->> 'pass'), '^GW(?=.{8}$)', '');
    rate_key := coalesce(nullif(mobile, ''), nullif(pass_key, 'GW'), 'empty');
    if gatewatch.tries_so_far('pass-' || rate_key, 900) >= 8 or gatewatch.tries_so_far('pass-all', 900) >= 80 then
      raise exception 'Too many wrong tries. Wait 15 minutes';
    end if;
    if length(pass_key) < 6 then
      perform gatewatch.tried_too_often('pass-' || rate_key, 8, 900);
      perform gatewatch.tried_too_often('pass-all', 80, 900);
      return '{"error": "Enter your pass number (for example GW-XXXX-XXXX)"}';
    end if;
    select r.* into reg from public.registrations r
    where gatewatch.plate(r.pass_number) = pass_key
      and (mobile = '' or r.phone = mobile)
    for update;
    if reg.id is null then
      perform gatewatch.tried_too_often('pass-' || rate_key, 8, 900);
      perform gatewatch.tried_too_often('pass-all', 80, 900);
      -- Returned, not raised: raising would also undo the count of wrong tries.
      return case when mobile = ''
        then '{"error": "Pass number not found. Check it and try again"}'
        else '{"error": "The pass number or mobile number is wrong"}' end;
    end if;
    if action = 'myRegistration' then return gatewatch.own(reg); end if;

    if gatewatch.tried_too_often('change-' || reg.id, 10, 3600) then
      raise exception 'Too many changes just now. Try again in an hour';
    end if;
    select f.* into site from public.manufacturing_facilities f where f.id = reg.facility_id;
    d := gatewatch.details(reg.person_type, person, site.rules);
    if gatewatch.save_photo(reg.id, person -> 'photo')
        or exists (select 1 from public.registration_photos p where p.registration_id = reg.id) then
      d := jsonb_set(d, '{extra}', coalesce(d -> 'extra', '{}') || '{"hasPhoto": true}');
    end if;
    if reg.person_type = 'visitor' then
      perform set_config('gatewatch.own_change', 'on', true);
      update public.visitors set name = d ->> 'name', company = d ->> 'company', purpose = d ->> 'purpose',
        host = d ->> 'host', vehicle_number = d ->> 'vehicle_number',
        expected_at = (d ->> 'visit_at')::timestamptz, visitor_type = d ->> 'visitor_type',
        leave_at = nullif(d ->> 'leave_at', '')::timestamptz, parking = d ->> 'parking' = 'yes',
        -- A changed visit is approved again.
        extra = coalesce(d -> 'extra', '{}') || gatewatch.first_steps(site.rules)
      where id = reg.id and status = 'expected';
      if not found then raise exception 'This visit can no longer be changed. Register again'; end if;
      perform set_config('gatewatch.own_change', '', true);
      update public.registrations set details = d, status = 'registered', review_note = null,
        version = version + 1, updated_at = now()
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
        and action = 'reviewRegistration')
      or (public.is_staff() and action in ('listRegistrations', 'gateRegistration', 'registrationLinks', 'registrationPhoto')), false) then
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
        from public.registrations r where r.person_type <> 'visitor' and r.status = 'approved'
          and r.details ->> 'vehicle_number' <> ''));
  end if;

  if action = 'registrationPhoto' then
    return jsonb_build_object('photo', (select p.photo from public.registration_photos p
      join public.registrations r on r.id = p.registration_id
      where r.id = (body ->> 'id')::uuid and public.can_access_location(r.facility_id)));
  end if;

  if action in ('reviewRegistration', 'gateRegistration') then
    select r.* into reg from public.registrations r where r.id = (body ->> 'id')::uuid for update;
    if reg.id is null then raise exception 'This registration no longer exists'; end if;
    if not public.can_access_location(reg.facility_id) then
      raise exception 'You do not have permission to do this';
    end if;
    if reg.version <> (body ->> 'version')::integer then
      raise exception 'This registration was just changed. Check it and try again';
    end if;
  end if;

  if action = 'reviewRegistration' then
    -- Visitors need no approval.
    if reg.person_type = 'visitor' or (reg.status <> 'waiting' and reg.pending is null) then raise exception 'There is nothing to approve'; end if;
    d := coalesce(reg.pending, reg.details);
    if yes then
      if gatewatch.on_watchlist(d ->> 'vehicle_number') then raise exception 'This vehicle is on the watchlist'; end if;
      select r.details ->> 'name' into other from public.registrations r where r.id <> reg.id
        and r.person_type <> 'visitor' and r.status = 'approved'
        and r.details ->> 'vehicle_number' = d ->> 'vehicle_number' and d ->> 'vehicle_number' <> '';
      if jsonb_typeof(body -> 'zones') = 'array' then
        d := jsonb_set(d, '{extra}', coalesce(d -> 'extra', '{}') || jsonb_build_object('zones', body -> 'zones'));
      end if;
      if jsonb_typeof(d #> '{extra,equipment}') = 'array' then
        -- Approving the contractor also approves what they said they bring.
        d := jsonb_set(d, '{extra,equipment}', (select jsonb_agg(case when value ->> 'clearance' = 'waiting'
          then value || '{"clearance": "approved"}' else value end) from jsonb_array_elements(d #> '{extra,equipment}')));
      end if;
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
      if d ->> 'licence_valid_until' <> '' and d ->> 'licence_valid_until' < day then raise exception 'The driving licence has expired'; end if;
      if (body -> 'licence_seen') is distinct from 'true'::jsonb then raise exception 'Check the driving licence or ID first'; end if;
    elsif note = '' then
      raise exception 'Enter a reason';
    end if;
    insert into public.visitors (registration_id, facility_id, name, phone, company, purpose, host,
      vehicle_number, expected_at, visitor_type, leave_at, extra)
    values (reg.id, reg.facility_id, d ->> 'name', reg.phone,
      coalesce(nullif(d ->> 'company', ''), d ->> 'department'), coalesce(nullif(d ->> 'purpose', ''), 'Work'),
      coalesce(nullif(d ->> 'host', ''), d ->> 'department'), d ->> 'vehicle_number', now(), nullif(d ->> 'visitor_type', ''),
      -- As long as they asked for, counted from now.
      now() + (nullif(d ->> 'leave_at', '')::timestamptz - nullif(d ->> 'visit_at', '')::timestamptz),
      -- A new set of items for each day they come.
      coalesce(d -> 'extra', jsonb_build_object('category', reg.person_type)))
    returning id into visit;
    if yes and d ->> 'licence_last4' = '' then
      -- No vehicle. The ID is written down on the ID check screen, like for a visitor.
      update public.visitors set status = 'inside' where id = visit;
    elsif yes then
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
  elsif action <> 'registrationLinks' then
    raise exception 'Unknown request';
  end if;

  return (select coalesce(jsonb_object_agg(l.facility_id, l.code), '{}')
    from public.registration_links l where public.can_access_location(l.facility_id));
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

-- >>>>>>>> migrations/001_enterprise_organizations_hierarchy_and_cameras.sql <<<<<<<<
-- ============================================================================
-- Migration 001: Enterprise Multi-Tenant Organizations, 7-Level Location
-- Hierarchy (Customer -> Campus -> Building -> Zone -> Gate -> Lane -> Camera),
-- Missing Cameras Table Fix, Camera Health Logs & Unified Device Registry
-- Non-destructive & idempotent. Safe to run multiple times.
-- ============================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- 1. Root Tenant: Organizations -----------------------------------------------
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null check (length(trim(name)) between 2 and 120),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'SUSPENDED', 'ARCHIVED')),
  timezone text not null default 'Asia/Kolkata',
  retention_days_detections integer not null default 30 check (retention_days_detections between 7 and 3650),
  retention_days_visitors integer not null default 90 check (retention_days_visitors between 7 and 3650),
  retention_days_audit integer not null default 365 check (retention_days_audit between 90 and 3650),
  operating_hours jsonb not null default '{"mon_fri":"06:00-22:00","sat":"07:00-18:00","sun":"closed"}'::jsonb,
  holiday_calendar jsonb not null default '[]'::jsonb,
  security_contacts jsonb not null default '[]'::jsonb,
  emergency_contacts jsonb not null default '[]'::jsonb,
  escalation_matrix jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Seed default organization for non-destructive backfill of existing records
insert into public.organizations (id, slug, name)
values ('00000000-0000-4000-8000-000000000001', 'default-enterprise', 'Default Enterprise Organization')
on conflict (id) do nothing;

-- 2. Extend Existing User Profiles with Tenant Organization & Enterprise Roles -
alter table if exists public.user_profiles
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict;

update public.user_profiles
set organization_id = '00000000-0000-4000-8000-000000000001'
where organization_id is null;

-- The roles stay the four the app knows (shared-access.sql). An unknown role would stop the app opening.

create index if not exists idx_user_profiles_org on public.user_profiles (organization_id, role, is_active);

-- 3. Reuse & Extend manufacturing_facilities (Campuses / Sites / Locations) ----
alter table if exists public.manufacturing_facilities
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists timezone text not null default 'Asia/Kolkata',
  add column if not exists operating_hours jsonb not null default '{}'::jsonb,
  add column if not exists holiday_calendar jsonb not null default '[]'::jsonb,
  add column if not exists security_contacts jsonb not null default '[]'::jsonb,
  add column if not exists emergency_contacts jsonb not null default '[]'::jsonb,
  add column if not exists escalation_matrix jsonb not null default '[]'::jsonb;

update public.manufacturing_facilities
set organization_id = '00000000-0000-4000-8000-000000000001'
where organization_id is null;

create index if not exists idx_facilities_org on public.manufacturing_facilities (organization_id, status);

-- 4. Normalized Hierarchy: Buildings -> Zones -> Gates -> Lanes ----------------
create table if not exists public.buildings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  code text not null,
  name text not null check (length(trim(name)) between 1 and 120),
  floors integer not null default 1 check (floors >= 1),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'INACTIVE', 'MAINTENANCE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, code)
);

create table if not exists public.zones (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  building_id uuid references public.buildings(id) on delete set null,
  code text not null,
  name text not null check (length(trim(name)) between 1 and 120),
  security_level text not null default 'STANDARD'
    check (security_level in ('PUBLIC', 'STANDARD', 'RESTRICTED', 'HIGH_SECURITY')),
  requires_restricted_approval boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, code)
);

create table if not exists public.gates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  zone_id uuid references public.zones(id) on delete set null,
  gate_code text not null,
  name text not null check (length(trim(name)) between 1 and 120),
  direction text not null default 'Bidirectional' check (direction in ('Entry', 'Exit', 'Bidirectional')),
  allowed_vehicle_classes text[] not null default array[]::text[],
  operating_hours jsonb not null default '{}'::jsonb,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'CLOSED', 'MAINTENANCE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, gate_code)
);

create table if not exists public.lanes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  gate_id uuid not null references public.gates(id) on delete cascade,
  lane_code text not null,
  name text not null,
  direction text not null default 'Entry' check (direction in ('Entry', 'Exit', 'Bidirectional')),
  status text not null default 'ACTIVE',
  created_at timestamptz not null default now(),
  unique (gate_id, lane_code)
);

-- 5. Unified Multi-Source Device Registry (15 source types) --------------------
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  building_id uuid references public.buildings(id) on delete set null,
  zone_id uuid references public.zones(id) on delete set null,
  gate_id uuid references public.gates(id) on delete set null,
  lane_id uuid references public.lanes(id) on delete set null,
  device_code text not null,
  name text not null,
  device_type text not null check (device_type in (
    'cctv_camera', 'anpr_camera', 'mobile_camera', 'drone_feed',
    'rfid_reader', 'qr_scanner', 'access_control', 'parking_system',
    'iot_sensor', 'vibration_sensor', 'barrier_controller',
    'visitor_system', 'directory_sync', 'cms_connector', 'third_party_api'
  )),
  protocol text not null default 'rest_webhook'
    check (protocol in ('rtsp', 'whip_whep', 'rtmp', 'mqtt', 'rest_webhook', 'modbus_relay', 'sdk', 'simulated')),
  connectivity_status text not null default 'unconfigured'
    check (connectivity_status in ('online', 'degraded', 'offline', 'unconfigured', 'simulated_test')),
  event_types text[] not null default array[]::text[],
  last_heartbeat_at timestamptz,
  latency_ms integer,
  warn_threshold double precision,
  critical_threshold double precision,
  enabled boolean not null default true,
  health_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, device_code)
);
create index if not exists idx_devices_org_loc on public.devices (organization_id, location_id, device_type, connectivity_status);

-- 6. Fix Missing public.cameras Table + Camera Health Logs ---------------------
create table if not exists public.cameras (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid references public.manufacturing_facilities(id) on delete set null,
  zone_id uuid references public.zones(id) on delete set null,
  gate_id uuid references public.gates(id) on delete set null,
  lane_id uuid references public.lanes(id) on delete set null,
  device_id uuid references public.devices(id) on delete set null,
  camera_id text not null unique,
  name text not null,
  location text not null default '',
  zone text not null default '',
  stream_type text not null default 'hls'
    check (stream_type in ('hls', 'webrtc', 'gateway', 'mobile_live', 'drone', 'uploaded_video', 'simulated')),
  mediamtx_path text,
  resolution text not null default '1920x1080',
  fps integer not null default 25,
  direction text not null default 'Entry' check (direction in ('Entry', 'Exit', 'Bidirectional')),
  status text not null default 'OFFLINE' check (status in ('ONLINE', 'DEGRADED', 'OFFLINE', 'ERROR', 'MAINTENANCE')),
  enabled boolean not null default true,
  last_heartbeat_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_cameras_org_loc on public.cameras (organization_id, location_id, status);

-- Tracks camera downtime / monitoring-unavailable windows for Vehicle 360 Presence Calendar
create table if not exists public.camera_health_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid references public.manufacturing_facilities(id) on delete cascade,
  camera_id text not null references public.cameras(camera_id) on delete cascade,
  status text not null check (status in ('ONLINE', 'DEGRADED', 'OFFLINE', 'ERROR', 'MAINTENANCE')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  fps numeric(5,2),
  latency_ms integer,
  reason text
);
create index if not exists idx_camera_health_window on public.camera_health_logs (location_id, camera_id, started_at desc);

-- 7. IoT Sensor Readings Time-Series Table (resolves missing Realtime table) ---
create table if not exists public.sensor_readings (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  device_id uuid not null references public.devices(id) on delete cascade,
  device_code text not null,
  metric_type text not null default 'generic',
  value double precision not null,
  unit text not null default '',
  battery smallint check (battery is null or battery between 0 and 100),
  source text not null default 'gateway' check (source in ('gateway', 'manual_test')),
  recorded_at timestamptz not null default now(),
  unique (device_id, recorded_at)
);
create index if not exists idx_sensor_readings_device_time on public.sensor_readings (device_id, recorded_at desc);

-- Extend existing barrier_gates & crowd_zones with organization_id
alter table if exists public.barrier_gates
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists location_id uuid references public.manufacturing_facilities(id) on delete set null,
  add column if not exists gate_ref_id uuid references public.gates(id) on delete set null;

update public.barrier_gates
set organization_id = '00000000-0000-4000-8000-000000000001'
where organization_id is null;

alter table if exists public.crowd_zones
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists building_id uuid references public.buildings(id) on delete set null;

update public.crowd_zones z
set organization_id = coalesce(
  (select f.organization_id from public.manufacturing_facilities f where f.id = z.facility_id),
  '00000000-0000-4000-8000-000000000001'
)
where z.organization_id is null;

-- >>>>>>>> migrations/002_unified_master_data_and_vehicle_intelligence.sql <<<<<<<<
-- ============================================================================
-- Migration 002: Unified Master Data (Companies, Employees, Contractors,
-- 11 Vehicle Classes, N:M Vehicle Associations with History, Access Permissions)
-- and 3-Layer Vehicle Intelligence (Raw Detections -> Verified Movements ->
-- Calculated Presence Sessions + Attribute History)
-- Non-destructive & idempotent.
-- ============================================================================

-- 1. Master Directories: Companies, Employees, Contractors ---------------------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 140),
  company_type text not null default 'client'
    check (company_type in ('client', 'tenant', 'contractor', 'vendor', 'delivery_partner', 'emergency_service')),
  registration_code text,
  contact_name text,
  contact_email text,
  contact_phone text,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'SUSPENDED', 'INACTIVE')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);
create index if not exists idx_companies_trgm on public.companies using gin (name gin_trgm_ops);

create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid references public.manufacturing_facilities(id) on delete set null,
  company_id uuid references public.companies(id) on delete set null,
  employee_code text not null,
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  department text not null default '',
  designation text not null default '',
  email text,
  phone text,
  can_approve_visitors boolean not null default true,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'ON_LEAVE', 'OFFBOARDED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_code)
);
create index if not exists idx_employees_org_loc on public.employees (organization_id, location_id, status);
create index if not exists idx_employees_code_trgm on public.employees using gin (employee_code gin_trgm_ops);
create index if not exists idx_employees_name_trgm on public.employees using gin (full_name gin_trgm_ops);

create table if not exists public.contractors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid references public.manufacturing_facilities(id) on delete set null,
  company_id uuid references public.companies(id) on delete set null,
  contractor_type text not null default 'contractor' check (contractor_type in ('contractor', 'vendor', 'delivery', 'tenant_staff')),
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  phone text not null,
  email text,
  licence_last4 text default '' check (licence_last4 ~ '^([A-Z0-9]{4})?$'),
  licence_valid_until date,
  valid_from date,
  valid_until date,
  status text not null default 'ACTIVE' check (status in ('PENDING', 'ACTIVE', 'EXPIRED', 'REVOKED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_contractors_org_phone on public.contractors (organization_id, phone);

-- 2. Extend Existing public.vehicles with 11 Classes & Org Scope ---------------
alter table if exists public.vehicles
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists vehicle_class text not null default 'visitor'
    check (vehicle_class in (
      'employee', 'company_owned', 'visitor', 'contractor', 'vendor',
      'delivery', 'commercial', 'emergency', 'temporary', 'unregistered', 'watchlisted'
    )),
  add column if not exists make text not null default '',
  add column if not exists model text not null default '',
  add column if not exists registration_source text not null default 'manual_gate'
    check (registration_source in (
      'company_master', 'employee_master', 'visitor_app', 'contractor_master',
      'tenant_master', 'fleet_master', 'temporary_reg', 'external_integration', 'manual_gate', 'anpr_auto'
    )),
  add column if not exists verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'pending', 'verified_internal', 'verified_external', 'mismatch_flagged')),
  add column if not exists external_verification_ref text,
  add column if not exists external_verified_at timestamptz,
  add column if not exists access_valid_from timestamptz,
  add column if not exists access_valid_until timestamptz;

update public.vehicles
set organization_id = '00000000-0000-4000-8000-000000000001'
where organization_id is null;

create index if not exists idx_vehicles_org_plate on public.vehicles (organization_id, normalized_plate);
create index if not exists idx_vehicles_plate_trgm on public.vehicles using gin (normalized_plate gin_trgm_ops);

-- 3. N:M Vehicle Associations with Validity Dates & History --------------------
create table if not exists public.vehicle_associations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  subject_type text not null check (subject_type in ('employee', 'visitor', 'contractor', 'company', 'tenant')),
  subject_id uuid not null,
  subject_name text not null default '',
  association_role text not null default 'authorized_driver'
    check (association_role in ('owner', 'primary_driver', 'authorized_driver', 'fleet_custodian', 'temporary_user')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  is_active boolean not null default true,
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id) on delete set null,
  change_reason text not null default '',
  source text not null default 'manual_admin',
  created_at timestamptz not null default now()
);
create index if not exists idx_vehicle_assoc_vehicle on public.vehicle_associations (vehicle_id, is_active);
create index if not exists idx_vehicle_assoc_subject on public.vehicle_associations (organization_id, subject_type, subject_id);

-- 4. Location/Gate/Schedule Access Permissions per Vehicle ---------------------
create table if not exists public.vehicle_access_permissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  location_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  allowed_gate_ids uuid[] not null default array[]::uuid[],
  allowed_days smallint[] not null default array[1,2,3,4,5,6,7]::smallint[],
  allowed_start_time time,
  allowed_end_time time,
  expected_schedule jsonb,
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'SUSPENDED', 'EXPIRED', 'REVOKED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_veh_perms_lookup on public.vehicle_access_permissions (organization_id, vehicle_id, location_id, status);

-- 5. Historical Vehicle Attributes (Baseline + Observed Consistency) -----------
create table if not exists public.vehicle_attribute_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  vehicle_id uuid references public.vehicles(id) on delete cascade,
  normalized_plate text not null,
  observed_type text not null,
  observed_color text not null,
  type_confidence numeric(5,2),
  color_confidence numeric(5,2),
  lighting_condition text not null default 'normal' check (lighting_condition in ('daylight', 'normal', 'low_lux', 'night_ir', 'glare')),
  source text not null default 'anpr' check (source in ('registration', 'anpr', 'officer_verified', 'repaint_confirmed')),
  media_id uuid,
  camera_id text,
  observed_at timestamptz not null default now(),
  verified_by uuid references auth.users(id) on delete set null
);
create index if not exists idx_veh_attr_hist_plate on public.vehicle_attribute_history (organization_id, normalized_plate, observed_at desc);

-- 6. Layer 1 (Raw Detections): Extend public.detections ------------------------
alter table if exists public.detections
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists location_id uuid references public.manufacturing_facilities(id) on delete set null,
  add column if not exists gate_id uuid references public.gates(id) on delete set null,
  add column if not exists lane_id uuid references public.lanes(id) on delete set null,
  add column if not exists normalized_plate text,
  add column if not exists direction_hint text check (direction_hint is null or direction_hint in ('Entry', 'Exit', 'Unknown')),
  add column if not exists vehicle_type_confidence numeric(5,2),
  add column if not exists vehicle_color_confidence numeric(5,2),
  add column if not exists lighting_condition text default 'normal',
  add column if not exists vehicle_image_media_id uuid,
  add column if not exists plate_crop_media_id uuid,
  add column if not exists video_clip_media_id uuid,
  add column if not exists dedup_group_id uuid,
  add column if not exists idempotency_key text;

update public.detections
set organization_id = '00000000-0000-4000-8000-000000000001',
    normalized_plate = coalesce(normalized_plate, regexp_replace(upper(plate_number), '[^A-Z0-9]', '', 'g'))
where organization_id is null or normalized_plate is null;

create unique index if not exists idx_detections_idempotency
  on public.detections (organization_id, idempotency_key) where idempotency_key is not null;
create index if not exists idx_detections_org_loc_time
  on public.detections (organization_id, location_id, detection_timestamp desc);

-- 7. Layer 2 (Verified Movement Events): vehicle_movement_events ---------------
create table if not exists public.vehicle_movement_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid references public.manufacturing_facilities(id) on delete set null,
  gate_id uuid references public.gates(id) on delete set null,
  lane_id uuid references public.lanes(id) on delete set null,
  camera_id text,
  detection_id uuid references public.detections(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  detected_plate text not null,
  normalized_plate text not null,
  event_timestamp timestamptz not null,
  direction text not null check (direction in ('ENTRY', 'EXIT')),
  vehicle_type text not null default 'Car',
  vehicle_color text not null default 'Unknown',
  anpr_confidence numeric(5,2),
  verification_status text not null default 'auto_verified'
    check (verification_status in ('auto_verified', 'manual_verified', 'manually_corrected', 'unverified', 'rejected')),
  registration_source text not null default 'anpr',
  vehicle_image_media_id uuid,
  plate_crop_media_id uuid,
  video_clip_media_id uuid,
  correction_history jsonb not null default '[]'::jsonb,
  idempotency_key text,
  created_at timestamptz not null default now()
);
create unique index if not exists idx_movements_idempotency
  on public.vehicle_movement_events (organization_id, idempotency_key) where idempotency_key is not null;
create index if not exists idx_movements_org_plate_time
  on public.vehicle_movement_events (organization_id, normalized_plate, event_timestamp desc);

-- 8. Layer 3 (Calculated Presence Sessions): Extend public.visits --------------
alter table if exists public.visits
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists location_id uuid references public.manufacturing_facilities(id) on delete set null,
  add column if not exists entry_event_id uuid references public.vehicle_movement_events(id) on delete set null,
  add column if not exists exit_event_id uuid references public.vehicle_movement_events(id) on delete set null,
  add column if not exists entry_gate_id uuid references public.gates(id) on delete set null,
  add column if not exists exit_gate_id uuid references public.gates(id) on delete set null,
  add column if not exists session_status text not null default 'ACTIVE'
    check (session_status in ('ACTIVE', 'COMPLETED', 'UNRESOLVED_MISSING_EXIT', 'UNRESOLVED_MISSING_ENTRY', 'ESTIMATED')),
  add column if not exists missing_exit boolean not null default false,
  add column if not exists is_overnight boolean not null default false;

update public.visits
set organization_id = '00000000-0000-4000-8000-000000000001',
    session_status = case
      when missing_entry then 'UNRESOLVED_MISSING_ENTRY'
      when status = 'COMPLETED' then 'COMPLETED'
      else 'ACTIVE'
    end
where organization_id is null;

create index if not exists idx_visits_org_plate_entry
  on public.visits (organization_id, normalized_plate, entry_timestamp desc);
create index if not exists idx_visits_org_loc_status
  on public.visits (organization_id, location_id, session_status);

-- >>>>>>>> migrations/003_visitor_lifecycle_approvals_parking_and_360.sql <<<<<<<<
-- ============================================================================
-- Migration 003: Complete Visitor Lifecycle (8 Stages, 13 Visit Types),
-- Multi-Tier Approval Workflow, Decoupled Visitor Sessions & Parking Management
-- Non-destructive & idempotent.
-- ============================================================================

-- 1. Extend Existing public.visitors with Org & Minimal Authorized Profile -----
alter table if exists public.visitors
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists email text not null default '',
  add column if not exists emergency_contact text not null default '',
  add column if not exists department text not null default '',
  add column if not exists photo_media_id uuid,
  add column if not exists consent_version text not null default 'dpdp-2026-v1',
  add column if not exists legal_hold boolean not null default false;

update public.visitors v
set organization_id = coalesce(
  (select f.organization_id from public.manufacturing_facilities f where f.id = v.facility_id),
  '00000000-0000-4000-8000-000000000001'
)
where v.organization_id is null;

create index if not exists idx_visitors_name_trgm on public.visitors using gin (name gin_trgm_ops);
create index if not exists idx_visitors_org_phone on public.visitors (organization_id, phone);

-- 2. Visitor Appointments (Supports all 13 Visit Types & Lifecycle Stages) -----
create table if not exists public.visitor_appointments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null references public.manufacturing_facilities(id) on delete restrict,
  visitor_id uuid not null references public.visitors(id) on delete cascade,
  host_employee_id uuid references public.employees(id) on delete set null,
  host_name text not null,
  visiting_department text not null default '',
  purpose text not null,
  appointment_type text not null default 'scheduled' check (appointment_type in (
    'scheduled', 'walk_in', 'repeat', 'group', 'vip', 'contractor',
    'vendor', 'delivery', 'interview', 'multi_day', 'overnight', 'recurring'
  )),
  group_id uuid,
  recurrence_rule text,
  expected_arrival timestamptz not null,
  expected_departure timestamptz not null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  vehicle_plate text not null default '',
  parking_required boolean not null default false,
  lifecycle_stage text not null default 'pre_registered' check (lifecycle_stage in (
    'pre_registered', 'pending_approval', 'approved', 'arrived', 'verified',
    'checked_in', 'in_progress', 'checked_out', 'closed',
    'rejected', 'cancelled', 'rescheduled', 'no_show', 'revoked'
  )),
  pass_code text unique,
  pass_expires_at timestamptz,
  pass_revoked_at timestamptz,
  pass_revocation_reason text,
  rescheduled_from_id uuid references public.visitor_appointments(id) on delete set null,
  cancelled_reason text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_vis_appt_org_loc_arr on public.visitor_appointments (organization_id, location_id, expected_arrival desc);
create index if not exists idx_vis_appt_pass_trgm on public.visitor_appointments using gin (pass_code gin_trgm_ops);
create index if not exists idx_vis_appt_group on public.visitor_appointments (group_id) where group_id is not null;

-- 3. Multi-Tier Configurable Approval Steps (5 Approval Types) -----------------
create table if not exists public.approval_steps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  appointment_id uuid not null references public.visitor_appointments(id) on delete cascade,
  stage_order smallint not null default 1,
  approval_type text not null check (approval_type in (
    'host', 'security', 'department', 'restricted_area', 'high_security'
  )),
  approver_user_id uuid references auth.users(id) on delete set null,
  approver_name text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'revoked', 'expired')),
  rejection_reason text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  notified_channels text[] not null default array[]::text[],
  created_at timestamptz not null default now()
);
create index if not exists idx_approval_steps_appt on public.approval_steps (appointment_id, stage_order);
create index if not exists idx_approval_steps_pending on public.approval_steps (organization_id, status, requested_at) where status = 'pending';

-- 4. Visitor Sessions (Decoupled Entry/Exit for Repeat & Multi-Day Visits) -----
create table if not exists public.visitor_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null references public.manufacturing_facilities(id) on delete restrict,
  visitor_id uuid not null references public.visitors(id) on delete cascade,
  appointment_id uuid references public.visitor_appointments(id) on delete set null,
  entry_gate_id uuid references public.gates(id) on delete set null,
  exit_gate_id uuid references public.gates(id) on delete set null,
  arrived_at timestamptz,
  verified_at timestamptz,
  check_in_at timestamptz,
  check_out_at timestamptz,
  checked_in_by uuid references auth.users(id) on delete set null,
  checked_out_by uuid references auth.users(id) on delete set null,
  session_status text not null default 'waiting'
    check (session_status in ('waiting', 'checked_in', 'completed', 'overstaying', 'denied', 'no_show')),
  idempotency_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists idx_vis_sessions_idempotency
  on public.visitor_sessions (organization_id, idempotency_key) where idempotency_key is not null;
create index if not exists idx_vis_sessions_org_loc on public.visitor_sessions (organization_id, location_id, session_status, check_in_at desc);

-- 5. Decoupled Visitor Parking Slots & Parking Sessions ------------------------
create table if not exists public.parking_slots (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  zone_name text not null default 'Visitor Bay',
  slot_code text not null,
  slot_type text not null default 'visitor' check (slot_type in ('visitor', 'reserved', 'vip', 'ev', 'contractor', 'commercial')),
  status text not null default 'available' check (status in ('available', 'occupied', 'reserved', 'maintenance')),
  reserved_for text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, slot_code)
);

create table if not exists public.parking_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null references public.manufacturing_facilities(id) on delete restrict,
  slot_id uuid references public.parking_slots(id) on delete set null,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  normalized_plate text not null,
  visitor_session_id uuid references public.visitor_sessions(id) on delete set null,
  allocated_at timestamptz not null default now(),
  occupied_at timestamptz,
  released_at timestamptz,
  release_reason text check (release_reason is null or release_reason in (
    'vehicle_exit', 'visitor_checkout_confirmed', 'manual_release', 'reassigned'
  )),
  is_unauthorized boolean not null default false,
  notes text not null default '',
  created_at timestamptz not null default now()
);
create unique index if not exists idx_parking_one_active_per_slot
  on public.parking_sessions (slot_id) where released_at is null and slot_id is not null;
create index if not exists idx_parking_sessions_plate on public.parking_sessions (organization_id, normalized_plate, released_at);

-- Atomic race-safe parking slot allocation (prevents double-allocation across gates)
create or replace function public.allocate_parking_slot(
  p_org_id uuid,
  p_location_id uuid,
  p_plate text,
  p_vehicle_id uuid default null,
  p_visitor_session_id uuid default null,
  p_slot_type text default 'visitor'
) returns public.parking_sessions
language plpgsql security definer set search_path = '' as $$
declare
  v_slot public.parking_slots;
  v_session public.parking_sessions;
begin
  select * into v_slot
  from public.parking_slots
  where organization_id = p_org_id
    and location_id = p_location_id
    and slot_type = p_slot_type
    and status = 'available'
  order by slot_code asc
  limit 1
  for update skip locked;

  if v_slot.id is null then
    raise exception 'No available % parking slots at this location', p_slot_type;
  end if;

  update public.parking_slots
  set status = 'occupied', updated_at = now()
  where id = v_slot.id;

  insert into public.parking_sessions (
    organization_id, location_id, slot_id, vehicle_id, normalized_plate, visitor_session_id, occupied_at
  )
  values (
    p_org_id, p_location_id, v_slot.id, p_vehicle_id,
    regexp_replace(upper(coalesce(p_plate, '')), '[^A-Z0-9]', '', 'g'),
    p_visitor_session_id, now()
  )
  returning * into v_session;

  return v_session;
end $$;

-- >>>>>>>> migrations/004_alerts_incidents_cms_media_and_handovers.sql <<<<<<<<
-- ============================================================================
-- Migration 004: Access Policies, Configurable Anomaly Rules, Centralized
-- 13-Class Alert Engine, 8-Stage Incident Management (Optimistic Concurrency
-- & SLA), CMS Media Evidence (SHA-256 + Legal Hold), Shift Handovers &
-- Integration Logs
-- Non-destructive & idempotent.
-- ============================================================================

-- 1. Access Policies & Anomaly Rules -------------------------------------------
create table if not exists public.access_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid references public.manufacturing_facilities(id) on delete cascade,
  name text not null,
  policy_type text not null check (policy_type in (
    'visitor_approval', 'vehicle_access', 'operating_hours', 'parking_allocation', 'restricted_zone'
  )),
  applies_to_categories text[] not null default array[]::text[],
  required_approval_stages text[] not null default array['host']::text[],
  config jsonb not null default '{}'::jsonb,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.anomaly_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid references public.manufacturing_facilities(id) on delete cascade,
  rule_code text not null,
  name text not null,
  rule_type text not null check (rule_type in (
    'vehicle_type_mismatch', 'vehicle_color_mismatch', 'cloned_plate_impossible_travel',
    'low_confidence_repeat', 'after_hours_entry', 'unauthorized_gate', 'unauthorized_location',
    'expired_authorization', 'excessive_parking_duration', 'unresolved_movement',
    'schedule_deviation', 'watchlisted_vehicle', 'anti_passback', 'repeated_denied',
    'unregistered_entry', 'cross_location_anomaly', 'visitor_overstay', 'expired_visitor_pass',
    'restricted_area_access', 'camera_offline', 'sensor_failure', 'excessive_gate_queue',
    'parking_capacity_exceeded'
  )),
  applies_to_vehicle_classes text[] not null default array[]::text[],
  severity text not null default 'Medium' check (severity in ('Informational', 'Low', 'Medium', 'High', 'Critical')),
  thresholds jsonb not null default '{}'::jsonb,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, rule_code)
);

-- 2. Extend Existing public.security_alerts into Centralized Alert Engine ------
alter table if exists public.security_alerts
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists location_id uuid references public.manufacturing_facilities(id) on delete set null,
  add column if not exists alert_type text not null default 'watchlisted_vehicle',
  add column if not exists severity text not null default 'High'
    check (severity in ('Informational', 'Low', 'Medium', 'High', 'Critical')),
  add column if not exists dedup_key text,
  add column if not exists occurrence_count integer not null default 1,
  add column if not exists last_seen_at timestamptz default now(),
  add column if not exists assigned_to uuid references auth.users(id) on delete set null,
  add column if not exists escalated_at timestamptz,
  add column if not exists false_positive boolean not null default false,
  add column if not exists false_positive_reason text,
  add column if not exists expected_attributes jsonb,
  add column if not exists observed_attributes jsonb,
  add column if not exists comparison_media_ids uuid[] not null default array[]::uuid[],
  add column if not exists confidence_score numeric(5,2),
  add column if not exists recommended_action text not null default 'Verify with gate officer';

update public.security_alerts
set organization_id = '00000000-0000-4000-8000-000000000001',
    severity = case threat_level
      when 'Critical' then 'Critical'
      when 'Warning' then 'High'
      else 'Informational'
    end
where organization_id is null;

create index if not exists idx_alerts_org_loc_status on public.security_alerts (organization_id, location_id, status, severity, created_at desc);
create index if not exists idx_alerts_dedup_open on public.security_alerts (organization_id, dedup_key)
  where status in ('UNACKNOWLEDGED', 'ACKNOWLEDGED') and dedup_key is not null;

-- 3. CMS & Video Evidence Metadata (Private Storage + WordPress Server Bridge) -
create table if not exists public.cms_media (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid references public.manufacturing_facilities(id) on delete set null,
  event_id uuid,
  incident_id uuid,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  visitor_id uuid references public.visitors(id) on delete set null,
  camera_id text,
  captured_at timestamptz not null default now(),
  media_type text not null check (media_type in (
    'vehicle_snapshot', 'plate_crop', 'visitor_photo', 'cctv_clip',
    'entry_video', 'exit_video', 'incident_evidence', 'investigation_doc',
    'security_report', 'supporting_doc'
  )),
  storage_provider text not null default 'supabase_private'
    check (storage_provider in ('supabase_private', 'wordpress_cms', 's3_private', 'mediamtx_archive')),
  storage_ref text not null,
  mime_type text not null default 'image/jpeg',
  file_size_bytes bigint not null default 0,
  sha256_hash text not null,
  retention_expires_at timestamptz not null default (now() + interval '30 days'),
  legal_hold boolean not null default false,
  bookmarks jsonb not null default '[]'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_cms_media_org_vehicle on public.cms_media (organization_id, vehicle_id, captured_at desc);
create index if not exists idx_cms_media_camera_time on public.cms_media (organization_id, camera_id, captured_at desc);
create index if not exists idx_cms_media_retention on public.cms_media (retention_expires_at) where legal_hold = false;

-- 4. Enterprise 8-Stage Incidents + Optimistic Concurrency + SLA ---------------
create table if not exists public.incidents (
  id uuid primary key default gen_random_uuid(),
  incident_code text not null unique,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid references public.manufacturing_facilities(id) on delete set null,
  source_alert_id uuid references public.security_alerts(id) on delete set null,
  category text not null,
  title text not null,
  description text not null default '',
  severity text not null default 'Medium' check (severity in ('Informational', 'Low', 'Medium', 'High', 'Critical')),
  workflow_stage text not null default 'created' check (workflow_stage in (
    'alert_generated', 'verification', 'created', 'assigned', 'investigating',
    'action_taken', 'resolved', 'closed'
  )),
  assigned_officer_id uuid references auth.users(id) on delete set null,
  assigned_officer_name text,
  vehicle_plate text,
  visitor_id uuid references public.visitors(id) on delete set null,
  camera_id text,
  sla_ack_due_at timestamptz,
  sla_resolve_due_at timestamptz,
  acknowledged_at timestamptz,
  actions_taken jsonb not null default '[]'::jsonb,
  remarks text not null default '',
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  closure_approved_by uuid references auth.users(id) on delete set null,
  closure_approved_at timestamptz,
  version integer not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_incidents_org_stage on public.incidents (organization_id, location_id, workflow_stage, severity, created_at desc);
create index if not exists idx_incidents_code_trgm on public.incidents using gin (incident_code gin_trgm_ops);

create table if not exists public.incident_evidence (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  cms_media_id uuid not null references public.cms_media(id) on delete restrict,
  note text not null default '',
  attached_by uuid references auth.users(id) on delete set null,
  attached_at timestamptz not null default now(),
  unique (incident_id, cms_media_id)
);

-- Automatically place attached CMS media under legal hold (DPDP dual-track retention)
create or replace function public.enforce_incident_media_legal_hold() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.cms_media
  set legal_hold = true, incident_id = new.incident_id
  where id = new.cms_media_id;
  return new;
end $$;
drop trigger if exists trg_incident_media_legal_hold on public.incident_evidence;
create trigger trg_incident_media_legal_hold
  after insert on public.incident_evidence
  for each row execute function public.enforce_incident_media_legal_hold();

-- 5. Command Post Shift Handovers & Integration Logs ---------------------------
create table if not exists public.shift_handovers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  location_id uuid not null references public.manufacturing_facilities(id) on delete cascade,
  gate_id uuid references public.gates(id) on delete set null,
  outgoing_officer_id uuid references auth.users(id) on delete set null,
  outgoing_officer_name text not null,
  incoming_officer_id uuid references auth.users(id) on delete set null,
  incoming_officer_name text,
  shift_start timestamptz not null,
  shift_end timestamptz not null default now(),
  open_incidents_count integer not null default 0,
  vehicles_inside_count integer not null default 0,
  visitors_inside_count integer not null default 0,
  offline_cameras_count integer not null default 0,
  notes text not null default '',
  acknowledged_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.integration_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  device_id uuid references public.devices(id) on delete set null,
  integration_type text not null,
  direction text not null check (direction in ('inbound', 'outbound')),
  endpoint text not null default '',
  status text not null check (status in ('SUCCESS', 'FAILED', 'RETRYING', 'SKIPPED_NOT_CONFIGURED')),
  http_status integer,
  latency_ms integer,
  error_message text,
  payload_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_integration_logs_org_time on public.integration_logs (organization_id, created_at desc);

-- Extend notifications & system_settings with organization_id
alter table if exists public.notifications
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists recipient_user_id uuid references auth.users(id) on delete set null;
update public.notifications
set organization_id = '00000000-0000-4000-8000-000000000001'
where organization_id is null;

alter table if exists public.system_settings
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict;
update public.system_settings
set organization_id = '00000000-0000-4000-8000-000000000001'
where organization_id is null;

-- >>>>>>>> migrations/005_multi_tenant_rls_hash_audit_dpdp_and_rpcs.sql <<<<<<<<
-- ============================================================================
-- Migration 005: access to the tables of 001-004, tamper-evident audit log,
-- retention function, and live updates. Safe to run more than once.
-- The tables shared-access.sql protects keep the rules it gave them.
-- ============================================================================

-- 1. Audit log: each record carries the hash of the one before it ------------------------------
alter table public.security_audit_logs
  add column if not exists organization_id uuid references public.organizations(id) on delete restrict,
  add column if not exists location_id uuid references public.manufacturing_facilities(id) on delete set null,
  add column if not exists actor_user_id uuid,
  add column if not exists seq bigint generated always as identity,
  add column if not exists previous_hash text,
  add column if not exists record_hash text;
alter table public.security_audit_logs
  alter column organization_id set default '00000000-0000-4000-8000-000000000001';

create or replace function public.compute_audit_log_hash_chain() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- One at a time, or two records would follow the same one.
  perform pg_advisory_xact_lock(hashtext('gatewatch-audit'));
  -- Who and when come from the database, whatever the browser sent.
  if auth.uid() is not null then
    new.actor_user_id := auth.uid();
    new.operator_id := auth.uid()::text;
    new.operator_name := coalesce(
      (select p.full_name from public.user_profiles p where p.user_id = auth.uid()), new.operator_name);
    new.timestamp := now();
  end if;
  new.previous_hash := coalesce(
    (select l.record_hash from public.security_audit_logs l order by l.seq desc limit 1), 'GENESIS');
  new.record_hash := encode(sha256(convert_to(concat_ws('|', new.previous_hash, new.id,
    extract(epoch from new.timestamp), new.operator_id, new.action, new.target_type, new.target_id,
    new.summary, new.details), 'UTF8')), 'hex');
  return new;
end $$;
drop trigger if exists trg_audit_log_hash_chain on public.security_audit_logs;
create trigger trg_audit_log_hash_chain before insert on public.security_audit_logs
  for each row execute function public.compute_audit_log_hash_chain();

-- 2. Who may see and change the tables of 001-004 ---------------------------------------------
-- A customer (role `client`) has no access here; its data comes through app_records (006).
do $$
declare
  t text;
  p record;
begin
  foreach t in array array['organizations', 'sensor_readings', 'buildings', 'zones', 'gates', 'lanes', 'devices', 'camera_health_logs',
    'employees', 'contractors', 'vehicle_access_permissions', 'vehicle_movement_events',
    'visitor_appointments', 'visitor_sessions', 'parking_slots', 'parking_sessions',
    'access_policies', 'anomaly_rules', 'incidents', 'cms_media', 'shift_handovers',
    'cameras', 'companies', 'vehicle_associations', 'vehicle_attribute_history',
    'approval_steps', 'incident_evidence', 'integration_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
  end loop;

  -- At a location: staff of that location read, its supervisors change.
  foreach t in array array['buildings', 'zones', 'gates', 'lanes', 'devices', 'camera_health_logs',
    'employees', 'contractors', 'vehicle_access_permissions', 'vehicle_movement_events',
    'visitor_appointments', 'visitor_sessions', 'parking_slots', 'parking_sessions',
    'access_policies', 'anomaly_rules', 'incidents', 'cms_media', 'shift_handovers',
    'cameras'] loop
    execute format('create policy "Staff read own locations" on public.%I for select to authenticated
      using (public.is_admin() or (public.is_staff() and (location_id is null or public.can_access_location(location_id))))', t);
    execute format('create policy "Supervisors change own locations" on public.%I for all to authenticated
      using (public.is_admin() or (public.is_supervisor() and location_id is not null and public.can_access_location(location_id)))
      with check (public.is_admin() or (public.is_supervisor() and location_id is not null and public.can_access_location(location_id)))', t);
  end loop;

  -- For every location: staff read, supervisors change.
  foreach t in array array['companies', 'vehicle_associations', 'vehicle_attribute_history'] loop
    execute format('create policy "Staff read" on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy "Supervisors change" on public.%I for all to authenticated
      using (public.is_supervisor()) with check (public.is_supervisor())', t);
  end loop;

  -- These have no location of their own, so only administrators open them directly.
  foreach t in array array['approval_steps', 'incident_evidence', 'integration_logs'] loop
    execute format('create policy "Admins manage" on public.%I for all to authenticated
      using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

create policy "Staff read" on public.organizations for select to authenticated using (public.is_staff());
create policy "Admins manage" on public.organizations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 3. Photos and recordings are private: the app asks for links that expire ---------------------
do $$ begin
  if to_regclass('storage.buckets') is not null then
    update storage.buckets set public = false where id in ('vehicle-snapshots', 'cctv-recordings', 'evidence');
  end if;
end $$;

-- 5. DPDP Act 2023 Dual-Track Retention Purge (Respects Legal Hold & Active) ---
create or replace function public.run_dpdp_retention_purge() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_deleted_media integer := 0;
  v_deleted_visitors integer := 0;
begin
  -- Never delete media under legal_hold (attached to incidents/investigations)
  delete from public.cms_media
  where legal_hold = false
    and retention_expires_at < now();
  get diagnostics v_deleted_media = row_count;

  -- Never delete active ('inside') visitors or visitors under legal_hold
  delete from public.visitors v
  using public.organizations o
  where v.organization_id = o.id
    and v.legal_hold = false
    and v.status in ('left', 'denied')
    and greatest(v.expected_at, coalesce(v.check_out_at, v.expected_at)) < now() - make_interval(days => o.retention_days_visitors);
  get diagnostics v_deleted_visitors = row_count;

  return jsonb_build_object(
    'purged_media', v_deleted_media,
    'purged_visitors', v_deleted_visitors,
    'executed_at', now()
  );
end $$;

-- Only a scheduled job or the SQL Editor may delete old records or give out parking directly.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as name from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('run_dpdp_retention_purge',
      'allocate_parking_slot', 'enforce_incident_media_legal_hold', 'compute_audit_log_hash_chain') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.name);
  end loop;
end $$;

-- 7. Realtime Publication Enrollment -------------------------------------------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['sensor_readings'] loop
    if to_regclass('public.' || t) is not null and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- >>>>>>>> migrations/006_shared_app_records.sql <<<<<<<<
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

-- >>>>>>>> migrations/007_site_safety_and_compliance.sql <<<<<<<<
-- Gatewatch 007: records for site safety: area entry, permits, ambulances, meals, security checks,
-- answers to overstay alerts and emergency roll calls. They use the shared table made in 006.
-- Site rules, approvals and equipment are in shared-access.sql, with the visits they belong to.
-- Nothing is deleted or renamed. Safe to run again.

-- 1. Some records are only for supervisors and administrators -----------------------------------
alter table gatewatch.collections add column if not exists supervisors_only boolean not null default false;

insert into gatewatch.collections (name, at_location, client_reads, writes, supervisors_only) values
  ('access_events', true, false, 'guard', false),
  ('escalations', true, false, 'guard', false),
  ('roll_calls', true, false, 'guard', false),
  ('ambulance_trips', true, false, 'guard', false),
  ('meal_plans', true, false, 'guard', false),
  ('safety_permits', true, false, 'supervisor', false),
  ('security_checks', true, false, 'supervisor', true)
on conflict (name) do update set at_location = excluded.at_location, client_reads = excluded.client_reads,
  writes = excluded.writes, supervisors_only = excluded.supervisors_only;

create or replace function public.can_read_app_record(kind text, place uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from gatewatch.collections c where c.name = kind and (
    public.is_admin()
    or (public.is_staff() and (not c.supervisors_only or public.is_supervisor())
      and (not c.at_location or place is null or public.can_access_location(place)))
    -- Without a known location a customer sees nothing.
    or (c.client_reads and place is not null and public.can_view_location(place))))
$$;
create or replace function public.my_record_kinds() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(c.name), '{}') from gatewatch.collections c
  where (public.is_staff() and (not c.supervisors_only or public.is_supervisor()))
    or (c.client_reads and public.get_current_user_role() = 'client')
$$;

-- 2. What happened at an area door stays as it was written --------------------------------------
create or replace function gatewatch.keep_access_events() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.collection = 'access_events' and new.data is distinct from old.data then
    raise exception 'An area entry cannot be changed';
  end if;
  return new;
end $$;
drop trigger if exists keep_access_events on public.app_records;
create trigger keep_access_events before update on public.app_records
  for each row execute function gatewatch.keep_access_events();

-- 3. The names used in the requirements, for reports. They follow the reader's own rights --------
create or replace view public.visitor_visits with (security_invoker = true) as
  select v.id, v.facility_id as site_id, v.registration_id, v.extra ->> 'category' as category,
    v.visitor_type as visit_type, v.name, v.company, v.extra ->> 'department' as department, v.host,
    v.purpose, v.status, public.visit_approval(v.extra) as approval, v.expected_at, v.leave_at,
    v.check_in_at, v.check_out_at, v.vehicle_number
  from public.visitors v;
create or replace view public.visit_approvals with (security_invoker = true) as
  select v.id as visit_id, v.facility_id as site_id, a ->> 'step' as step, a ->> 'status' as status,
    a ->> 'by' as decided_by, (a ->> 'at')::timestamptz as decided_at, a ->> 'note' as note
  from public.visitors v, jsonb_array_elements(coalesce(v.extra -> 'approvals', '[]')) a;
create or replace view public.equipment_declarations with (security_invoker = true) as
  select e ->> 'id' as id, v.id as visit_id, v.facility_id as site_id, e ->> 'kind' as kind,
    e ->> 'detail' as detail, e ->> 'serial' as serial, (e ->> 'quantity')::integer as quantity,
    e ->> 'clearance' as clearance, e ->> 'status' as status, (e ->> 'inAt')::timestamptz as in_at,
    (e ->> 'outAt')::timestamptz as out_at
  from public.visitors v, jsonb_array_elements(coalesce(v.extra -> 'equipment', '[]')) e;
create or replace view public.meal_requests with (security_invoker = true) as
  select v.id as visit_id, v.facility_id as site_id, m.key as meal, m.value::integer as people,
    v.extra ->> 'mealAt' as meal_at, (v.expected_at at time zone 'Asia/Kolkata')::date as day
  from public.visitors v, jsonb_each_text(coalesce(v.extra -> 'meals', '{}')) m;
create or replace view public.site_zones with (security_invoker = true) as
  select z ->> 'id' as id, f.id as site_id, z ->> 'name' as name, z ->> 'status' as status, z -> 'access' as access
  from public.manufacturing_facilities f, jsonb_array_elements(coalesce(f.locations, '[]')) z;
revoke all on public.visitor_visits, public.visit_approvals, public.equipment_declarations,
  public.meal_requests, public.site_zones from anon;
grant select on public.visitor_visits, public.visit_approvals, public.equipment_declarations,
  public.meal_requests, public.site_zones to authenticated;

-- >>>>>>>> migrations/008_locations_gates_cameras.sql <<<<<<<<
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

-- >>>>>>>> migrations/009_sensor_messages.sql <<<<<<<<
-- Gatewatch 009: a sensor, or its gateway, sends its own readings. Each sensor has a secret key. The
-- database keeps only a fingerprint of the key, so the key is shown one time. Safe to run again.

create table if not exists public.sensor_keys (
  device_code text primary key,
  key_hash text not null,
  created_at timestamptz not null default now()
);
-- Nobody reads or writes this table directly. Only the two functions below use it.
alter table public.sensor_keys enable row level security;
revoke all on public.sensor_keys from anon, authenticated;

-- Makes a new key for a registered sensor. The old key stops working.
create or replace function public.make_sensor_key(code text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  fresh text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not coalesce(public.is_admin(), false) then raise exception 'Only an administrator can do this'; end if;
  if not exists (select 1 from public.app_records r where r.collection = 'sensors'
    and lower(r.data ->> 'deviceId') = lower(trim(code))) then
    raise exception 'This sensor is not registered';
  end if;
  insert into public.sensor_keys (device_code, key_hash)
  values (lower(trim(code)), encode(sha256(convert_to(fresh, 'UTF8')), 'hex'))
  on conflict (device_code) do update set key_hash = excluded.key_hash, created_at = now();
  return fresh;
end $$;
revoke execute on function public.make_sensor_key(text) from public, anon;
grant execute on function public.make_sensor_key(text) to authenticated;

-- The sensor calls this. A wrong key and an unknown sensor get the same answer.
create or replace function public.send_sensor_reading(
  device text, device_key text, value double precision,
  battery integer default null, recorded_at timestamptz default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  sensor jsonb;
  moment timestamptz := coalesce(send_sensor_reading.recorded_at, now());
begin
  select r.data into sensor from public.app_records r
  join public.sensor_keys k on k.device_code = lower(r.data ->> 'deviceId')
  where r.collection = 'sensors' and k.device_code = lower(trim(device))
    and k.key_hash = encode(sha256(convert_to(coalesce(device_key, ''), 'UTF8')), 'hex')
  limit 1;
  if sensor is null then raise exception 'The sensor or its key is not correct'; end if;
  if coalesce(sensor -> 'enabled', 'true') = 'false' then raise exception 'This sensor is switched off'; end if;
  if send_sensor_reading.value is null or send_sensor_reading.value::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'The value must be a number';
  end if;
  if send_sensor_reading.battery not between 0 and 100 then raise exception 'Battery must be 0 to 100'; end if;
  if moment > now() + interval '5 minutes' or moment < now() - interval '1 day' then
    raise exception 'The time of the reading is not correct';
  end if;
  -- One reading in a second is enough. More are left out, so one device cannot fill the table.
  if exists (select 1 from public.sensor_readings s where s.device_code = sensor ->> 'deviceId'
    and s.recorded_at > moment - interval '1 second' and s.recorded_at < moment + interval '1 second') then
    return 'skipped';
  end if;
  insert into public.sensor_readings (device_code, metric_type, value, battery, source, recorded_at)
  values (sensor ->> 'deviceId', coalesce(sensor ->> 'type', 'generic'), send_sensor_reading.value,
    send_sensor_reading.battery, 'gateway', moment)
  on conflict do nothing;
  return 'saved';
end $$;
revoke execute on function public.send_sensor_reading(text, text, double precision, integer, timestamptz) from public;
grant execute on function public.send_sensor_reading(text, text, double precision, integer, timestamptz) to anon, authenticated;

-- >>>>>>>> migrations/010_staff_visit_approvals.sql <<<<<<<<
-- ============================================================================
-- Migration 010: a visit typed in by staff follows the approval rules of the site
--
-- Until now such a visit lost its approval steps, so a walk-in could check in at a site where every
-- visit needs an approval. Now it starts with the steps of the site, and those staff ticked, all of
-- them waiting. Nobody can send a step that is already approved.
-- Needs migrations 000 and 007. Safe to run again.
-- ============================================================================

-- Runs as the person saving, so it can tell a browser from the functions of the visitor app.
create or replace function public.guard_visitor_registration() returns trigger
language plpgsql set search_path = '' as $$
declare
  asked jsonb;
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.registration_id := null;
      asked := coalesce((select f.rules -> 'approvals' from public.manufacturing_facilities f
        where f.id = new.facility_id), '[]');
      new.extra := (new.extra - 'approvals') || coalesce((
        select jsonb_build_object('approvals', jsonb_agg(jsonb_build_object(
          'step', s.step, 'status', 'waiting', 'by', '', 'at', null, 'note', '') order by s.place))
        from unnest(array['host', 'department', 'security']) with ordinality s (step, place)
        where asked ? s.step or new.extra -> 'approvals' @> jsonb_build_array(jsonb_build_object('step', s.step))
        having count(*) > 0), '{}');
    else
      new.registration_id := old.registration_id;
      new.visitor_type := old.visitor_type;
      new.leave_at := old.leave_at;
      new.parking := old.parking;
    end if;
  end if;
  return new;
end $$;
