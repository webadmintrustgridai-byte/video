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
