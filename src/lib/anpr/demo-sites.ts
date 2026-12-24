import { CITY_COORDINATES } from "./india-geo";
import type { ManufacturingFacility } from "./facility-types";
import { assignCamera, facilityForCamera } from "./location-scope";
import type { CameraRecord } from "./types";

/** The sample client whose sites the User app shows. The other sites belong to someone else. */
export const DEMO_CLIENT = "Demo Client A";

const SITES = [
  ["Madurai Plant", "DEMO-MDU", "Madurai", "Tamil Nadu", DEMO_CLIENT],
  ["Chennai Yard", "DEMO-CHN", "Chennai", "Tamil Nadu", DEMO_CLIENT],
  ["Bengaluru Tech Park", "DEMO-BLR", "Bengaluru", "Karnataka", DEMO_CLIENT],
  ["Mumbai Warehouse", "DEMO-BOM", "Mumbai", "Maharashtra", "Demo Client B"],
  ["Delhi Depot", "DEMO-DEL", "Delhi", "Delhi", "Demo Client B"],
  ["Kolkata Terminal", "DEMO-CCU", "Kolkata", "West Bengal", "Demo Client B"],
] as const;

export const isDemoSite = (facility: Pick<ManufacturingFacility, "id">) =>
  facility.id.startsWith("demo-site-");

/** Adds sample sites and spreads any camera without a site across the first four. */
export function withDemoSites(
  facilities: ManufacturingFacility[],
  cameras: CameraRecord[],
): ManufacturingFacility[] {
  const now = new Date().toISOString();
  const demo = SITES.map(([name, code, city, state, client]): ManufacturingFacility => {
    const [latitude, longitude] = CITY_COORDINATES[city]!;
    return {
      id: `demo-site-${code.toLowerCase()}`,
      facilityId: code,
      name: `${name} (Demo)`,
      companyName: client,
      category: "Manufacturing Facility",
      description: "Sample site",
      status: "ACTIVE",
      contactName: "",
      contactEmail: "",
      contactPhone: "",
      country: "India",
      state,
      city,
      address: "",
      latitude,
      longitude,
      locationType: "Both",
      locations: [],
      videoSources: [],
      visitorParking: 5,
      createdAt: now,
      updatedAt: now,
    };
  });
  let next = [...facilities.filter((f) => !isDemoSite(f)), ...demo];
  const free = cameras.filter((c) => !facilityForCamera(facilities, c.cameraId));
  free.forEach((camera, i) => {
    next = assignCamera(next, camera, demo[i % 4]!.id);
  });
  return next;
}

/** A camera that belongs to a real site is not also shown at a sample one. */
export function withoutClaimedCameras(
  demo: ManufacturingFacility[],
  real: ManufacturingFacility[],
): ManufacturingFacility[] {
  const claimed = new Set(real.flatMap((f) => f.videoSources.map((v) => v.cameraId)));
  return demo.map((f) => ({
    ...f,
    videoSources: f.videoSources.filter((v) => !claimed.has(v.cameraId)),
  }));
}
