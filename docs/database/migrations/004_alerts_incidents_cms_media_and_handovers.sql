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
