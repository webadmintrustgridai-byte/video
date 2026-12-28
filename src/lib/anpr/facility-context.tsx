import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import { useWhichApp } from "./auth-context";
import { CameraPlatformContext } from "./camera-context";
import {
  DEMO_CLIENT,
  isDemoSite,
  withDemoRules,
  withDemoSites,
  withoutClaimedCameras,
} from "./demo-sites";
import { ALL_LOCATIONS, assignCamera } from "./location-scope";
import { useRecordsDb, type RecordsDb } from "./records-db";
import { useSharedRefresh } from "./use-shared-refresh";
import type { ManufacturingFacility } from "./facility-types";
import { NEW_SITE_RULES } from "./site-rules";
import type { CameraRecord } from "./types";

export const LOCAL_FACILITIES_KEY = "gatewatch_manufacturing_facilities_v1";
const SELECTED_KEY = "gatewatch_selected_location_v1";

interface FacilityContextValue {
  facilities: ManufacturingFacility[];
  loading: boolean;
  /** Null while "All locations" is selected. */
  selectedFacility: ManufacturingFacility | null;
  selectFacility: (id: string) => void;
  assignCameraToFacility: (
    camera: CameraRecord,
    facilityId: string | null,
    zoneId?: string,
  ) => Promise<void>;
  /** Resolves to false when the ID or name is already taken. */
  createFacility: (facility: ManufacturingFacility) => Promise<boolean>;
  updateFacility: (facility: ManufacturingFacility) => Promise<void>;
  deleteFacility: (id: string) => Promise<void>;
  /** Sample sites stay in this browser. Returns their IDs. */
  addDemoSites: () => string[];
  removeDemoSites: () => void;
  refresh: () => Promise<void>;
}

const TABLES = ["manufacturing_facilities"] as const;

const FacilityContext = createContext<FacilityContextValue | null>(null);

function readLocal(): ManufacturingFacility[] {
  if (typeof window === "undefined") return [];
  try {
    const saved = JSON.parse(
      window.localStorage.getItem(LOCAL_FACILITIES_KEY) || "[]",
    ) as ManufacturingFacility[];
    return saved.map(withDemoRules);
  } catch {
    return [];
  }
}

function writeLocal(facilities: ManufacturingFacility[]) {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(LOCAL_FACILITIES_KEY, JSON.stringify(facilities));
  }
}

function rowToFacility(row: Record<string, unknown>): ManufacturingFacility {
  return {
    id: String(row["id"]),
    facilityId: String(row["facility_id"] ?? row["id"]),
    name: String(row["name"] ?? ""),
    companyName: String(row["company_name"] ?? ""),
    category: (row["category"] as ManufacturingFacility["category"]) ?? "Manufacturing Facility",
    description: String(row["description"] ?? ""),
    status: (row["status"] as ManufacturingFacility["status"]) ?? "ACTIVE",
    contactName: String(row["contact_name"] ?? ""),
    contactEmail: String(row["contact_email"] ?? ""),
    contactPhone: String(row["contact_phone"] ?? ""),
    country: String(row["country"] ?? ""),
    state: String(row["state"] ?? ""),
    city: String(row["city"] ?? ""),
    address: String(row["address"] ?? ""),
    latitude: typeof row["latitude"] === "number" ? row["latitude"] : null,
    longitude: typeof row["longitude"] === "number" ? row["longitude"] : null,
    locationType: (row["location_type"] as ManufacturingFacility["locationType"]) ?? "Both",
    locations: Array.isArray(row["locations"])
      ? (row["locations"] as ManufacturingFacility["locations"])
      : [],
    videoSources: Array.isArray(row["video_sources"])
      ? (row["video_sources"] as ManufacturingFacility["videoSources"])
      : [],
    visitorParking: Number(row["visitor_parking"] ?? 0),
    rules: (row["rules"] as ManufacturingFacility["rules"]) ?? {},
    createdAt: String(row["created_at"] ?? new Date().toISOString()),
    updatedAt: String(row["updated_at"] ?? new Date().toISOString()),
  };
}

export const facilityToRow = (facility: ManufacturingFacility) => ({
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
  visitor_parking: facility.visitorParking ?? 0,
  rules: facility.rules ?? {},
  created_at: facility.createdAt,
  updated_at: facility.updatedAt,
});

const NO_CAMERAS: CameraRecord[] = [];

export function FacilityProvider({ children }: { children: ReactNode }) {
  const db = useRecordsDb();
  const isUserApp = useWhichApp() === "user";
  // Every camera, not only a client's own: sample sites are made before the client has any.
  const cameras = useContext(CameraPlatformContext)?.cameras ?? NO_CAMERAS;
  const [facilities, setFacilities] = useState<ManufacturingFacility[]>(() =>
    // With a database, nothing about a site is kept in the browser.
    db ? [] : readLocal(),
  );
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState(() =>
    typeof window === "undefined"
      ? ALL_LOCATIONS
      : (window.localStorage.getItem(SELECTED_KEY) ?? ALL_LOCATIONS),
  );
  // Falls back to all locations if the selected one was deleted.
  const selectedFacility = facilities.find((f) => f.id === selectedId) ?? null;

  const selectFacility = (id: string) => {
    setSelectedId(id);
    window.localStorage.setItem(SELECTED_KEY, id);
  };

  const refresh = useCallback(async () => {
    if (!db) return;
    setLoading(true);
    try {
      const rows = await db.loadFacilities();
      const real = rows.map(rowToFacility);
      setFacilities((current) => [
        ...real,
        ...withoutClaimedCameras(current.filter(isDemoSite), real),
      ]);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Try again";
      toast.error(`Locations could not be loaded. ${reason}`, { id: "facilities" });
    } finally {
      setLoading(false);
    }
  }, [db]);
  useSharedRefresh(db, TABLES, refresh);

  useEffect(() => {
    if (!db) writeLocal(facilities);
  }, [db, facilities]);

  /** Runs one database change. Without a database, or for a demo site, there is nothing to do. */
  const save = async (
    facility: { id: string },
    run: (db: RecordsDb) => Promise<string | null>,
  ): Promise<boolean> => {
    const problem = db && !isDemoSite(facility) ? await run(db) : null;
    if (problem) toast.error(problem);
    return !problem;
  };

  const addDemoSites = () => {
    const next = withDemoSites(facilities, cameras).filter(
      (f) => !isUserApp || !isDemoSite(f) || f.companyName === DEMO_CLIENT,
    );
    setFacilities(next);
    return next.filter(isDemoSite).map((f) => f.id);
  };
  const removeDemoSites = () => {
    if (isDemoSite({ id: selectedId })) selectFacility(ALL_LOCATIONS);
    setFacilities((items) => items.filter((f) => !isDemoSite(f)));
  };

  const createFacility = async (input: ManufacturingFacility) => {
    const facility = { ...input, rules: input.rules ?? NEW_SITE_RULES };
    const exists = facilities.some(
      (item) =>
        item.facilityId.toLowerCase() === facility.facilityId.toLowerCase() ||
        item.name.trim().toLowerCase() === facility.name.trim().toLowerCase(),
    );
    if (exists) {
      toast.error("A facility with this ID or name already exists");
      return false;
    }
    const saved = await save(facility, (to) => to.insert(TABLES[0], facilityToRow(facility)));
    if (!saved) return false;
    setFacilities((items) => [...items.filter((f) => f.id !== facility.id), facility]);
    toast.success("Facility created");
    return true;
  };

  const updateRow = (facility: ManufacturingFacility) =>
    save(facility, (to) => to.updateFacility(facilityToRow(facility)));

  const assignCameraToFacility = async (
    camera: CameraRecord,
    facilityId: string | null,
    zoneId = "",
  ) => {
    const next = assignCamera(facilities, camera, facilityId, zoneId);
    const changed = next.filter((f, i) => f !== facilities[i]);
    // Remove from the old site before adding to the new one, so a camera is never at two.
    for (const f of changed.sort((a) => (a.id === facilityId ? 1 : -1))) {
      if (!(await updateRow(f))) {
        void refresh();
        return;
      }
    }
    setFacilities(next);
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
    if (!(await updateRow(facility))) return;
    setFacilities((items) => items.map((item) => (item.id === facility.id ? facility : item)));
    toast.success("Facility updated");
  };

  const deleteFacility = async (id: string) => {
    const saved = await save({ id }, (to) => to.remove(TABLES[0], id));
    if (!saved) return;
    setFacilities((items) => items.filter((item) => item.id !== id));
    toast.success("Facility deleted");
  };

  const value = useMemo(
    () => ({
      facilities,
      loading,
      selectedFacility,
      selectFacility,
      assignCameraToFacility,
      createFacility,
      updateFacility,
      deleteFacility,
      addDemoSites,
      removeDemoSites,
      refresh,
    }),
    [facilities, loading, selectedFacility, cameras],
  );

  return <FacilityContext.Provider value={value}>{children}</FacilityContext.Provider>;
}

export function useFacilities() {
  const context = useContext(FacilityContext);
  if (!context) throw new Error("useFacilities must be used within FacilityProvider");
  return context;
}
