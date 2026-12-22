-- Manufacturing facility, location, source and location analytics master data

CREATE TABLE IF NOT EXISTS public.manufacturing_facilities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Manufacturing Facility',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  contact_name TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  location_type TEXT NOT NULL DEFAULT 'Both',
  locations JSONB NOT NULL DEFAULT '[]'::jsonb,
  video_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_manufacturing_facilities_name
  ON public.manufacturing_facilities (lower(name));

CREATE TABLE IF NOT EXISTS public.facility_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id UUID NOT NULL REFERENCES public.manufacturing_facilities(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  location_type TEXT NOT NULL CHECK (location_type IN ('Interior', 'Exterior', 'Both')),
  building_name TEXT NOT NULL DEFAULT '',
  floor_number TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  internal_reference TEXT NOT NULL DEFAULT '',
  external_reference TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_facility_locations_facility
  ON public.facility_locations (facility_id);

CREATE TABLE IF NOT EXISTS public.facility_video_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id UUID NOT NULL REFERENCES public.manufacturing_facilities(id) ON DELETE CASCADE,
  location_id UUID REFERENCES public.facility_locations(id) ON DELETE SET NULL,
  source_id TEXT NOT NULL,
  camera_id TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  source_location TEXT NOT NULL DEFAULT '',
  recording_status TEXT NOT NULL DEFAULT 'Not Configured',
  monitoring_status TEXT NOT NULL DEFAULT 'Inactive',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_facility_video_source_unique
  ON public.facility_video_sources (facility_id, source_id);

CREATE INDEX IF NOT EXISTS idx_facility_video_sources_location
  ON public.facility_video_sources (location_id);

ALTER TABLE public.manufacturing_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facility_video_sources ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Public read manufacturing facilities"
    ON public.manufacturing_facilities FOR SELECT USING (true);
  CREATE POLICY "Authenticated manage manufacturing facilities"
    ON public.manufacturing_facilities FOR ALL USING (auth.role() = 'authenticated');

  CREATE POLICY "Public read facility locations"
    ON public.facility_locations FOR SELECT USING (true);
  CREATE POLICY "Authenticated manage facility locations"
    ON public.facility_locations FOR ALL USING (auth.role() = 'authenticated');

  CREATE POLICY "Public read facility video sources"
    ON public.facility_video_sources FOR SELECT USING (true);
  CREATE POLICY "Authenticated manage facility video sources"
    ON public.facility_video_sources FOR ALL USING (auth.role() = 'authenticated');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
