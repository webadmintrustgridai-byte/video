import type { SiteRules, ZoneAccess } from "./site-rules";

/** Location = facility. Its `locations` are zones; `videoSources` assign cameras to it. */
export type LocationType = "Interior" | "Exterior" | "Both";
export type LocationStatus = "ACTIVE" | "INACTIVE" | "MAINTENANCE";
export type FacilityCategory =
  "Manufacturing Facility" | "Warehouse" | "Production Unit" | "Office" | "Other";

export interface FacilityLocation {
  id: string;
  name: string;
  locationType: LocationType;
  buildingName: string;
  floorNumber: string;
  department: string;
  area: string;
  internalReference: string;
  externalReference: string;
  status: LocationStatus;
  latitude?: number;
  longitude?: number;
  /** Who may enter. Without it, only people with this area on their pass. */
  access?: ZoneAccess;
}

export interface VideoSourceConfig {
  id: string;
  sourceId: string;
  cameraId: string;
  category: string;
  locationId: string;
  sourceLocation: string;
  recordingStatus: "Recording" | "Paused" | "Not Configured";
  monitoringStatus: "Active" | "Inactive";
}

export interface ManufacturingFacility {
  id: string;
  facilityId: string;
  name: string;
  companyName: string;
  category: FacilityCategory;
  description: string;
  status: "ACTIVE" | "INACTIVE";
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  country: string;
  state: string;
  city: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  locationType: LocationType;
  locations: FacilityLocation[];
  videoSources: VideoSourceConfig[];
  /** Parking places for visitors, numbered from 1. */
  visitorParking?: number;
  /** What this site decides for itself. See `site-rules.ts`. */
  rules?: Partial<SiteRules>;
  createdAt: string;
  updatedAt: string;
}
