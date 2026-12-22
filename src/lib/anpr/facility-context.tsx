import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { getSupabaseClient } from "./supabase-client";
import type { ManufacturingFacility } from "./facility-types";

const STORAGE_KEY = "gatewatch_manufacturing_facilities_v1";

interface FacilityContextValue {
  facilities: ManufacturingFacility[];
  loading: boolean;
  createFacility: (facility: ManufacturingFacility) => Promise<void>;
  updateFacility: (facility: ManufacturingFacility) => Promise<void>;
  deleteFacility: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const FacilityContext = createContext<FacilityContextValue | null>(null);

function readLocal(): ManufacturingFacility[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]") as ManufacturingFacility[];
  } catch {
    return [];
  }
}

function writeLocal(facilities: ManufacturingFacility[]) {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(facilities));
  }
}

function rowToFacility(row: Record<string, unknown>): ManufacturingFacility {
  return {
    id: String(row.id),
    facilityId: String(row.facility_id ?? row.id),
    name: String(row.name ?? ""),
    companyName: String(row.company_name ?? ""),
    category: (row.category as ManufacturingFacility["category"]) ?? "Manufacturing Facility",
    description: String(row.description ?? ""),
    status: (row.status as ManufacturingFacility["status"]) ?? "ACTIVE",
    contactName: String(row.contact_name ?? ""),
    contactEmail: String(row.contact_email ?? ""),
    contactPhone: String(row.contact_phone ?? ""),
    country: String(row.country ?? ""),
    state: String(row.state ?? ""),
    city: String(row.city ?? ""),
    address: String(row.address ?? ""),
    latitude: typeof row.latitude === "number" ? row.latitude : null,
    longitude: typeof row.longitude === "number" ? row.longitude : null,
    locationType: (row.location_type as ManufacturingFacility["locationType"]) ?? "Both",
    locations: Array.isArray(row.locations) ? (row.locations as ManufacturingFacility["locations"]) : [],
    videoSources: Array.isArray(row.video_sources) ? (row.video_sources as ManufacturingFacility["videoSources"]) : [],
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export function FacilityProvider({ children }: { children: ReactNode }) {
  const [facilities, setFacilities] = useState<ManufacturingFacility[]>(readLocal);
  const [loading, setLoading] = useState(false);

  const refresh = async () => {
    const client = getSupabaseClient();
    if (!client) return;
    setLoading(true);
    try {
      const { data, error } = await client
        .from("manufacturing_facilities")
        .select("*")
        .order("name");
      if (!error && data) {
        setFacilities((data as Record<string, unknown>[]).map(rowToFacility));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    writeLocal(facilities);
  }, [facilities]);

  const persistRow = (facility: ManufacturingFacility) => ({
    id: facility.id,
    facility_id: facility.facilityId,
    name: facility.name,
    company_name: facility.companyName,
    category: facility.category,
    description: facility.description,
    status: facility.status,
    contact_name: facility.contactName,
    contact_email: facility.contactEmail,
    contact_phone: facility.contactPhone,
    country: facility.country,
    state: facility.state,
    city: facility.city,
    address: facility.address,
    latitude: facility.latitude,
    longitude: facility.longitude,
    location_type: facility.locationType,
    locations: facility.locations,
    video_sources: facility.videoSources,
    created_at: facility.createdAt,
    updated_at: facility.updatedAt,
  });

  const createFacility = async (facility: ManufacturingFacility) => {
    const exists = facilities.some(
      (item) =>
        item.facilityId.toLowerCase() === facility.facilityId.toLowerCase() ||
        item.name.trim().toLowerCase() === facility.name.trim().toLowerCase(),
    );
    if (exists) {
      toast.error("A facility with this ID or name already exists");
      return;
    }
    const next = [...facilities, facility];
    setFacilities(next);
    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.from("manufacturing_facilities").insert(persistRow(facility));
      if (error) toast.error("Saved locally, but Supabase synchronization failed");
      else toast.success("Facility created");
    } else {
      toast.success("Facility created");
    }
  };

  const updateFacility = async (facility: ManufacturingFacility) => {
    const duplicate = facilities.find(
      (item) =>
        item.id !== facility.id &&
        (item.facilityId.toLowerCase() === facility.facilityId.toLowerCase() ||
          item.name.trim().toLowerCase() === facility.name.trim().toLowerCase()),
    );
    if (duplicate) {
      toast.error("A facility with this ID or name already exists");
      return;
    }
    setFacilities((items) => items.map((item) => (item.id === facility.id ? facility : item)));
    const client = getSupabaseClient();
    if (client) {
      const { error } = await client
        .from("manufacturing_facilities")
        .update(persistRow(facility))
        .eq("id", facility.id);
      if (error) toast.error("Updated locally, but Supabase synchronization failed");
      else toast.success("Facility updated");
    } else {
      toast.success("Facility updated");
    }
  };

  const deleteFacility = async (id: string) => {
    setFacilities((items) => items.filter((item) => item.id !== id));
    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.from("manufacturing_facilities").delete().eq("id", id);
      if (error) toast.error("Deleted locally, but Supabase synchronization failed");
      else toast.success("Facility deleted");
    } else {
      toast.success("Facility deleted");
    }
  };

  const value = useMemo(
    () => ({ facilities, loading, createFacility, updateFacility, deleteFacility, refresh }),
    [facilities, loading],
  );

  return <FacilityContext.Provider value={value}>{children}</FacilityContext.Provider>;
}

export function useFacilities() {
  const context = useContext(FacilityContext);
  if (!context) throw new Error("useFacilities must be used within FacilityProvider");
  return context;
}
