-- ============================================================================
-- Gatewatch ANPR & Video Intelligence Platform
-- Phase 3 Database Migration: Vehicles, Detections, Audits & Snapshot Storage
-- ============================================================================

-- 1. Create or ensure ENUM types
DO $$ BEGIN
  CREATE TYPE vehicle_type_enum AS ENUM ('Car', 'SUV', 'Truck', 'Bus', 'Motorcycle', 'Van', 'Commercial');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE verification_status_enum AS ENUM ('verified', 'review_recommended', 'manual_verification_required', 'manually_corrected', 'rejected');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE processing_status_enum AS ENUM ('queued', 'processing', 'completed', 'failed', 'retrying');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- 2. Registered Vehicles Master Table
CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plate_number TEXT UNIQUE NOT NULL,
  normalized_plate TEXT NOT NULL,
  vehicle_type vehicle_type_enum NOT NULL DEFAULT 'Car',
  vehicle_color TEXT DEFAULT 'Unknown',
  registered BOOLEAN NOT NULL DEFAULT true,
  owner_name TEXT,
  owner_contact TEXT,
  pass_expiry_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Vehicle Detections Table
CREATE TABLE IF NOT EXISTS public.detections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_id TEXT NOT NULL,
  plate_number TEXT NOT NULL,
  raw_ocr_text TEXT NOT NULL,
  confidence NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  vehicle_type vehicle_type_enum NOT NULL DEFAULT 'Car',
  vehicle_color TEXT NOT NULL DEFAULT 'Unknown',
  vehicle_snapshot_url TEXT,
  plate_snapshot_url TEXT,
  detection_timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  verification_status verification_status_enum NOT NULL DEFAULT 'manual_verification_required',
  processing_status processing_status_enum NOT NULL DEFAULT 'completed',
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

-- 4. Create performant indexes for queries, analytics and realtime filtering
CREATE INDEX IF NOT EXISTS idx_detections_camera_id ON public.detections(camera_id);
CREATE INDEX IF NOT EXISTS idx_detections_plate_number ON public.detections(plate_number);
CREATE INDEX IF NOT EXISTS idx_detections_timestamp ON public.detections(detection_timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_detections_verification_status ON public.detections(verification_status);
CREATE INDEX IF NOT EXISTS idx_vehicles_plate_number ON public.vehicles(plate_number);

-- 5. Row Level Security (RLS) Policies
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detections ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Allow public read on vehicles" ON public.vehicles FOR SELECT USING (true);
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Allow authenticated insert/update on vehicles" ON public.vehicles FOR ALL USING (true);
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Allow public read on detections" ON public.detections FOR SELECT USING (true);
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Allow insert and update on detections" ON public.detections FOR ALL USING (true);
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- 6. Supabase Storage Bucket setup for vehicle snapshots
INSERT INTO storage.buckets (id, name, public)
VALUES ('vehicle-snapshots', 'vehicle-snapshots', true)
ON CONFLICT (id) DO NOTHING;

DO $$ BEGIN
  CREATE POLICY "Allow public read on vehicle-snapshots"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'vehicle-snapshots');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Allow public upload on vehicle-snapshots"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'vehicle-snapshots');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- 7. Seed initial registered vehicles for demo verification
INSERT INTO public.vehicles (plate_number, normalized_plate, vehicle_type, vehicle_color, registered, owner_name)
VALUES
  ('TN 09 CK 1482', 'TN09CK1482', 'Car', 'White', true, 'Dr. R. Ramanathan'),
  ('KA 03 MN 9091', 'KA03MN9091', 'SUV', 'Black', true, 'Anita Sharma'),
  ('KL 07 BP 2214', 'KL07BP2214', 'Motorcycle', 'Black', true, 'K. Vijayan'),
  ('DL 1C AA 1111', 'DL1CAA1111', 'SUV', 'Grey', true, 'VIP Fleet Desk')
ON CONFLICT (plate_number) DO NOTHING;
