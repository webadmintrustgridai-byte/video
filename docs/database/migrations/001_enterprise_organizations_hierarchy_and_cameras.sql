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
