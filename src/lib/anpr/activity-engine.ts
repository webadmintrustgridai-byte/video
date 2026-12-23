import type { DetectionRecord } from "./anpr-types";
import { cameraKey } from "./location-scope";
import type { EnterpriseIncidentRecord, IncidentSeverity } from "./soc-engine";
import type { CameraRecord } from "./types";

export const SEVERITY_RANK: Record<IncidentSeverity, number> = {
  Critical: 3,
  High: 2,
  Medium: 1,
  Low: 0,
};

export interface CameraActivity {
  camera: CameraRecord;
  /** Most severe open incident on this feed, newest first within a severity. */
  topIncident: EnterpriseIncidentRecord;
  openCount: number;
  /** Plate-read confidence for the incident's vehicle, when there is one. */
  confidence: number | null;
}

/**
 * Orders camera feeds by what needs an officer's attention. It works from recorded events
 * (plate reads, gate holds, camera health, sensors); it does not analyse video itself.
 */
export function rankCameraActivity(
  cameras: CameraRecord[],
  incidents: EnterpriseIncidentRecord[],
  detections: DetectionRecord[],
): CameraActivity[] {
  const byCamera = new Map<string, EnterpriseIncidentRecord[]>();
  for (const incident of incidents) {
    if (incident.status === "Resolved" || !incident.cameraId) continue;
    const key = cameraKey(incident.cameraId);
    byCamera.set(key, [...(byCamera.get(key) ?? []), incident]);
  }

  const order = (a: EnterpriseIncidentRecord, b: EnterpriseIncidentRecord) =>
    SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
    Date.parse(b.timestamp) - Date.parse(a.timestamp);
  const plate = (value: string) => value.replace(/\s+/g, "").toUpperCase();

  return cameras
    .flatMap((camera) => {
      const open = byCamera.get(cameraKey(camera.cameraId));
      if (!open) return [];
      const topIncident = [...open].sort(order)[0]!;
      const read = detections.find(
        (d) =>
          cameraKey(d.cameraId) === cameraKey(camera.cameraId) &&
          plate(d.plateNumber) === plate(topIncident.vehicleNumber),
      );
      return [
        { camera, topIncident, openCount: open.length, confidence: read?.confidence ?? null },
      ];
    })
    .sort((a, b) => order(a.topIncident, b.topIncident));
}

export function countOpenByCategory(
  incidents: EnterpriseIncidentRecord[],
): Array<{ category: string; count: number }> {
  const counts = new Map<string, number>();
  for (const i of incidents) {
    if (i.status !== "Resolved") counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
  }
  return [...counts]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}
