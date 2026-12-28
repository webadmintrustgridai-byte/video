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
