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
