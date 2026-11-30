-- ============================================================================
-- Gatewatch ANPR & Video Intelligence Platform
-- Phase 5 Database Migration: Operational Analytics, CCTV Recordings,
-- Notification Center, Webhooks & Fast Aggregation Views
-- ============================================================================

-- 1. CCTV Historical Recordings / NVR Video Segments Table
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

-- Index for instant temporal queries during CCTV timeline scrubbing
CREATE INDEX IF NOT EXISTS idx_cctv_recordings_camera_time 
  ON public.cctv_recordings (camera_id, start_time, end_time);

CREATE INDEX IF NOT EXISTS idx_cctv_recordings_start_time 
  ON public.cctv_recordings (start_time DESC);

-- 2. Centralized Notifications Table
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

CREATE INDEX IF NOT EXISTS idx_notifications_status_cat 
  ON public.notifications (status, category, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_is_read 
  ON public.notifications (is_read, created_at DESC);

-- 3. Webhook Endpoints & Delivery Logs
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

CREATE INDEX IF NOT EXISTS idx_webhook_logs_sent 
  ON public.webhook_delivery_logs (webhook_id, sent_at DESC);

-- 4. High-Performance Query Indexes for Analytics
CREATE INDEX IF NOT EXISTS idx_visits_entry_exit_status
  ON public.visits (entry_timestamp DESC, exit_timestamp, status);

CREATE INDEX IF NOT EXISTS idx_visits_category_entry
  ON public.visits (vehicle_category, entry_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_visits_overstay
  ON public.visits (is_overstay, status);

CREATE INDEX IF NOT EXISTS idx_detections_time_camera
  ON public.detections (detection_timestamp DESC, camera_id);

CREATE INDEX IF NOT EXISTS idx_detections_plate_norm
  ON public.detections (plate_number, detection_timestamp DESC);

-- 5. Fast Aggregation SQL Views for Analytics
CREATE OR REPLACE VIEW public.view_daily_traffic_summary AS
SELECT 
  date_trunc('day', entry_timestamp)::date AS traffic_date,
  count(*) AS total_entries,
  count(*) FILTER (WHERE exit_timestamp IS NOT NULL) AS total_exits,
  count(*) FILTER (WHERE status = 'ACTIVE') AS active_inside,
  avg(duration_minutes) FILTER (WHERE duration_minutes IS NOT NULL) AS avg_duration_mins
FROM public.visits
GROUP BY date_trunc('day', entry_timestamp)::date
ORDER BY traffic_date DESC;

CREATE OR REPLACE VIEW public.view_hourly_entry_exit_trends AS
SELECT 
  to_char(entry_timestamp, 'HH24') AS hour_of_day,
  count(*) AS entries,
  count(*) FILTER (WHERE exit_timestamp IS NOT NULL AND to_char(exit_timestamp, 'HH24') = to_char(entry_timestamp, 'HH24')) AS exits
FROM public.visits
GROUP BY to_char(entry_timestamp, 'HH24')
ORDER BY hour_of_day;

-- 6. Row Level Security (RLS)
ALTER TABLE public.cctv_recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_endpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_delivery_logs ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Allow public select cctv_recordings" ON public.cctv_recordings FOR SELECT USING (true);
  CREATE POLICY "Allow authenticated insert cctv_recordings" ON public.cctv_recordings FOR ALL USING (true);
  CREATE POLICY "Allow public select notifications" ON public.notifications FOR SELECT USING (true);
  CREATE POLICY "Allow authenticated manage notifications" ON public.notifications FOR ALL USING (true);
  CREATE POLICY "Allow public select webhooks" ON public.webhook_endpoints FOR SELECT USING (true);
  CREATE POLICY "Allow authenticated manage webhooks" ON public.webhook_endpoints FOR ALL USING (true);
  CREATE POLICY "Allow public select webhook logs" ON public.webhook_delivery_logs FOR SELECT USING (true);
  CREATE POLICY "Allow authenticated insert webhook logs" ON public.webhook_delivery_logs FOR ALL USING (true);
EXCEPTION WHEN duplicate_object THEN null;
END $$;
