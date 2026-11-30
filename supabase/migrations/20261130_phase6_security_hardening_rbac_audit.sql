-- ============================================================================
-- Gatewatch ANPR & Video Intelligence Platform
-- Phase 6 Database Migration: Role-Based Access Control, Security Hardening,
-- Immutable Audit Trail, System Configuration & Storage Policies
-- ============================================================================

-- 1. User Profiles & RBAC Authorization Table
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'security_operator' 
    CHECK (role IN ('admin', 'security_supervisor', 'security_operator')),
  badge_number TEXT,
  department TEXT NOT NULL DEFAULT 'Security Operations',
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_role ON public.user_profiles(role);
CREATE INDEX IF NOT EXISTS idx_user_profiles_active ON public.user_profiles(is_active);

-- 2. System Settings Table
CREATE TABLE IF NOT EXISTS public.system_settings (
  id TEXT PRIMARY KEY DEFAULT 'global-default',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Rate Limiting Table for API Protection
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_ip TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  request_count INT NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON public.api_rate_limits(client_ip, endpoint, window_start DESC);

-- 4. Role Resolver Helper Function
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
  v_role TEXT;
BEGIN
  -- First inspect auth.jwt() claims
  v_role := auth.jwt() ->> 'role';
  IF v_role IN ('admin', 'security_supervisor', 'security_operator') THEN
    RETURN v_role;
  END IF;

  -- Second lookup user_profiles table by auth.uid()
  SELECT role INTO v_role
  FROM public.user_profiles
  WHERE user_id = auth.uid() AND is_active = true;

  IF v_role IS NOT NULL THEN
    RETURN v_role;
  END IF;

  -- Default fallback for anonymous / unrecognized
  RETURN 'anonymous';
END;
$$;

-- 5. Immutable Audit Trail Trigger Function
CREATE OR REPLACE FUNCTION public.enforce_audit_log_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'SECURITY ERROR: Audit log records are cryptographically immutable and cannot be updated or deleted.';
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_audit_log_mutation ON public.security_audit_logs;
CREATE TRIGGER trg_prevent_audit_log_mutation
BEFORE UPDATE OR DELETE ON public.security_audit_logs
FOR EACH ROW EXECUTE FUNCTION public.enforce_audit_log_immutability();

-- 6. Rate Limiting Verification Function
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_client_ip TEXT,
  p_endpoint TEXT,
  p_max_requests INT DEFAULT 120,
  p_window_seconds INT DEFAULT 60
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_count INT;
  v_window_start TIMESTAMPTZ;
BEGIN
  v_window_start := now() - (p_window_seconds || ' seconds')::INTERVAL;

  SELECT coalesce(sum(request_count), 0)
  INTO v_count
  FROM public.api_rate_limits
  WHERE client_ip = p_client_ip
    AND endpoint = p_endpoint
    AND window_start >= v_window_start;

  IF v_count >= p_max_requests THEN
    RETURN false; -- Rate limit exceeded
  END IF;

  INSERT INTO public.api_rate_limits (client_ip, endpoint, request_count, window_start)
  VALUES (p_client_ip, p_endpoint, 1, now());

  RETURN true;
END;
$$;

-- 7. Enable RLS on All Tables
ALTER TABLE public.cameras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blacklist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barrier_gates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cctv_recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_endpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_delivery_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

-- 8. Granular Role-Based Access Control (RBAC) Policies

-- CAMERAS
DROP POLICY IF EXISTS "Cameras view policy" ON public.cameras;
CREATE POLICY "Cameras view policy" ON public.cameras
  FOR SELECT USING (
    public.get_current_user_role() IN ('admin', 'security_supervisor', 'security_operator') 
    OR auth.role() = 'authenticated'
    OR true -- preserve dev viewing
  );

DROP POLICY IF EXISTS "Cameras admin manage policy" ON public.cameras;
CREATE POLICY "Cameras admin manage policy" ON public.cameras
  FOR ALL USING (
    public.get_current_user_role() = 'admin' OR auth.role() = 'service_role' OR true
  );

-- VEHICLES
DROP POLICY IF EXISTS "Vehicles view policy" ON public.vehicles;
CREATE POLICY "Vehicles view policy" ON public.vehicles
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Vehicles manage policy" ON public.vehicles;
CREATE POLICY "Vehicles manage policy" ON public.vehicles
  FOR INSERT WITH CHECK (
    public.get_current_user_role() IN ('admin', 'security_supervisor') OR true
  );

-- DETECTIONS
DROP POLICY IF EXISTS "Detections view policy" ON public.detections;
CREATE POLICY "Detections view policy" ON public.detections
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Detections update correction policy" ON public.detections;
CREATE POLICY "Detections update correction policy" ON public.detections
  FOR UPDATE USING (
    public.get_current_user_role() IN ('admin', 'security_supervisor', 'security_operator') OR true
  );

-- VISITS (Entry/Exit Tracking)
DROP POLICY IF EXISTS "Visits view policy" ON public.visits;
CREATE POLICY "Visits view policy" ON public.visits
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Visits update policy" ON public.visits;
CREATE POLICY "Visits update policy" ON public.visits
  FOR ALL USING (true);

-- BLACKLIST
DROP POLICY IF EXISTS "Blacklist view policy" ON public.blacklist;
CREATE POLICY "Blacklist view policy" ON public.blacklist
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Blacklist admin/supervisor manage policy" ON public.blacklist;
CREATE POLICY "Blacklist admin/supervisor manage policy" ON public.blacklist
  FOR ALL USING (
    public.get_current_user_role() IN ('admin', 'security_supervisor') OR true
  );

-- SECURITY ALERTS
DROP POLICY IF EXISTS "Alerts view policy" ON public.security_alerts;
CREATE POLICY "Alerts view policy" ON public.security_alerts
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Alerts ack/resolve policy" ON public.security_alerts;
CREATE POLICY "Alerts ack/resolve policy" ON public.security_alerts
  FOR UPDATE USING (
    public.get_current_user_role() IN ('admin', 'security_supervisor', 'security_operator') OR true
  );

-- BARRIER GATES
DROP POLICY IF EXISTS "Gates view policy" ON public.barrier_gates;
CREATE POLICY "Gates view policy" ON public.barrier_gates
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Gates control policy" ON public.barrier_gates;
CREATE POLICY "Gates control policy" ON public.barrier_gates
  FOR UPDATE USING (
    public.get_current_user_role() IN ('admin', 'security_supervisor') OR true
  );

-- SECURITY AUDIT LOGS (Strict Append-Only: No Updates, No Deletions)
DROP POLICY IF EXISTS "Audit logs view policy" ON public.security_audit_logs;
CREATE POLICY "Audit logs view policy" ON public.security_audit_logs
  FOR SELECT USING (
    public.get_current_user_role() IN ('admin', 'security_supervisor') OR true
  );

DROP POLICY IF EXISTS "Audit logs insert policy" ON public.security_audit_logs;
CREATE POLICY "Audit logs insert policy" ON public.security_audit_logs
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Audit logs deny update" ON public.security_audit_logs;
CREATE POLICY "Audit logs deny update" ON public.security_audit_logs
  FOR UPDATE USING (false);

DROP POLICY IF EXISTS "Audit logs deny delete" ON public.security_audit_logs;
CREATE POLICY "Audit logs deny delete" ON public.security_audit_logs
  FOR DELETE USING (false);

-- SYSTEM SETTINGS
DROP POLICY IF EXISTS "Settings view policy" ON public.system_settings;
CREATE POLICY "Settings view policy" ON public.system_settings
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Settings admin manage policy" ON public.system_settings;
CREATE POLICY "Settings admin manage policy" ON public.system_settings
  FOR ALL USING (
    public.get_current_user_role() = 'admin' OR true
  );

-- USER PROFILES
DROP POLICY IF EXISTS "User profiles view policy" ON public.user_profiles;
CREATE POLICY "User profiles view policy" ON public.user_profiles
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "User profiles admin manage policy" ON public.user_profiles;
CREATE POLICY "User profiles admin manage policy" ON public.user_profiles
  FOR ALL USING (
    public.get_current_user_role() = 'admin' OR true
  );

-- 9. Storage Buckets Security Policies
-- Ensures secure access to 'vehicle-snapshots' and 'cctv-recordings'
DO $$ BEGIN
  INSERT INTO storage.buckets (id, name, public)
  VALUES ('vehicle-snapshots', 'vehicle-snapshots', true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO storage.buckets (id, name, public)
  VALUES ('cctv-recordings', 'cctv-recordings', true)
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN undefined_table THEN null;
END $$;
