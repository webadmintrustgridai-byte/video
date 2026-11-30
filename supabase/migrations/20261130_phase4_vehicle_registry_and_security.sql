-- ============================================================================
-- Gatewatch ANPR & Video Intelligence Platform
-- Phase 4 Database Migration: Vehicle Registry, Entry/Exit Visits,
-- Blacklist, Security Alerts & Barrier Gate Control Audit
-- ============================================================================

-- 1. Enhance existing `vehicles` table with Phase 4 fields
DO $$ BEGIN
  ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS vehicle_id TEXT;
  ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS department_flat TEXT;
  ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS vehicle_category TEXT DEFAULT 'Visitor';
  ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS registration_date DATE DEFAULT CURRENT_DATE;
  ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Active';
  ALTER TABLE public.vehicles ADD COLUMN IF NOT EXISTS contact_number TEXT;
EXCEPTION WHEN duplicate_column THEN null;
END $$;

-- 2. Vehicle Movements / Visits Table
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

-- 3. Blacklist Registry Table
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

-- 4. Real-time Security Alerts Table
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

-- 5. Security Audit Log Table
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

-- 6. Barrier Gate State Table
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

-- 7. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_visits_plate ON public.visits(plate_number);
CREATE INDEX IF NOT EXISTS idx_visits_status ON public.visits(status);
CREATE INDEX IF NOT EXISTS idx_visits_entry_time ON public.visits(entry_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_blacklist_plate ON public.blacklist(vehicle_number);
CREATE INDEX IF NOT EXISTS idx_security_alerts_status ON public.security_alerts(status);
CREATE INDEX IF NOT EXISTS idx_security_alerts_time ON public.security_alerts(detection_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_time ON public.security_audit_logs(timestamp DESC);

-- 8. Enable Row Level Security & Policies
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blacklist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barrier_gates ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Allow public read on visits" ON public.visits FOR SELECT USING (true);
  CREATE POLICY "Allow public all on visits" ON public.visits FOR ALL USING (true);
  CREATE POLICY "Allow public read on blacklist" ON public.blacklist FOR SELECT USING (true);
  CREATE POLICY "Allow public all on blacklist" ON public.blacklist FOR ALL USING (true);
  CREATE POLICY "Allow public read on security_alerts" ON public.security_alerts FOR SELECT USING (true);
  CREATE POLICY "Allow public all on security_alerts" ON public.security_alerts FOR ALL USING (true);
  CREATE POLICY "Allow public read on security_audit_logs" ON public.security_audit_logs FOR SELECT USING (true);
  CREATE POLICY "Allow public all on security_audit_logs" ON public.security_audit_logs FOR ALL USING (true);
  CREATE POLICY "Allow public read on barrier_gates" ON public.barrier_gates FOR SELECT USING (true);
  CREATE POLICY "Allow public all on barrier_gates" ON public.barrier_gates FOR ALL USING (true);
EXCEPTION WHEN duplicate_object THEN null;
END $$;
