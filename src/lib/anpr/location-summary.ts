import type { ManufacturingFacility } from "./facility-types";
import { computeVehicleCounts, type VehicleCounts } from "./gate-counts";
import {
  facilityCameraScope,
  inScope,
  scopePlatformData,
  type CameraScope,
  type ScopedPlatformData,
} from "./location-scope";
import type { EnterpriseIncidentRecord } from "./soc-engine";
import type { CameraHealthMetrics, CameraRecord } from "./types";

export interface LocationSummary {
  facility: ManufacturingFacility;
  counts: VehicleCounts;
  openAlerts: number;
  criticalAlerts: number;
  cameras: { online: number; total: number };
}

export function countOnlineCameras(
  cameras: CameraRecord[],
  healthById: Record<string, CameraHealthMetrics>,
): { online: number; total: number } {
  const online = cameras.filter((c) => {
    const status = healthById[c.id]?.status ?? c.status;
    return c.enabled && (status === "ONLINE" || status === "LAGGING");
  }).length;
  return { online, total: cameras.length };
}

/** Sensor incidents name their location directly; everything else is placed by its camera. */
export function incidentAtLocation(
  incident: EnterpriseIncidentRecord,
  facility: ManufacturingFacility | null,
  scope: CameraScope,
): boolean {
  if (!facility) return true;
  return incident.facilityId
    ? incident.facilityId === facility.id
    : inScope(scope, incident.cameraId);
}

export function summarizeLocations(params: {
  facilities: ManufacturingFacility[];
  data: ScopedPlatformData;
  incidents: EnterpriseIncidentRecord[];
  healthById: Record<string, CameraHealthMetrics>;
  timeZone: string;
}): LocationSummary[] {
  const { facilities, data, incidents, healthById, timeZone } = params;
  return facilities.map((facility) => {
    const scope = facilityCameraScope(facility);
    const local = scopePlatformData(data, scope);
    const open = incidents.filter(
      (i) => i.status !== "Resolved" && incidentAtLocation(i, facility, scope),
    );
    return {
      facility,
      counts: computeVehicleCounts({
        visits: local.visits,
        alerts: local.securityAlerts,
        detections: local.detections,
        timeZone,
      }),
      openAlerts: open.length,
      criticalAlerts: open.filter((i) => i.severity === "Critical").length,
      cameras: countOnlineCameras(local.cameras, healthById),
    };
  });
}
