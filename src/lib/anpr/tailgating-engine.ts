import type { DetectionRecord } from "./anpr-types";
import { cameraKey } from "./location-scope";
import type { EnterpriseIncidentRecord } from "./soc-engine";

/** A barrier needs longer than this to close behind one vehicle and open for the next. */
export const TAILGATE_WINDOW_MS = 6000;

const compact = (plate: string) => plate.replace(/[^A-Z0-9]/gi, "").toUpperCase();

/** Two reads of one plate often differ by a character or two; that is not a second vehicle. */
function looksLikeSamePlate(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length !== b.length) {
    const [short, long] = a.length < b.length ? [a, b] : [b, a];
    return [...long].some((_, i) => long.slice(0, i) + long.slice(i + 1) === short);
  }
  return [...a].filter((char, i) => char !== b[i]).length <= 2;
}

/**
 * Flags a second vehicle read at the same gate within seconds of the first. It works from plate
 * reads, so it cannot see a person on foot and always asks an officer to check the video.
 */
export function tailgatingIncidents(detections: DetectionRecord[]): EnterpriseIncidentRecord[] {
  const byCamera = new Map<string, DetectionRecord[]>();
  for (const d of detections) {
    if (d.isDuplicateSuppressed) continue;
    const key = cameraKey(d.cameraId);
    byCamera.set(key, [...(byCamera.get(key) ?? []), d]);
  }
  return [...byCamera.values()].flatMap((reads) => {
    const sorted = [...reads].sort(
      (a, b) => Date.parse(a.detectionTimestamp) - Date.parse(b.detectionTimestamp),
    );
    return sorted.flatMap((read, i) => {
      const before = sorted[i - 1];
      if (!before) return [];
      const gap = Date.parse(read.detectionTimestamp) - Date.parse(before.detectionTimestamp);
      if (gap > TAILGATE_WINDOW_MS) return [];
      if (looksLikeSamePlate(compact(read.plateNumber), compact(before.plateNumber))) return [];
      return [
        {
          id: `TAIL-${read.id}`,
          classification: "Security Incidents" as const,
          category: "Tailgating",
          severity: "High" as const,
          vehicleNumber: read.plateNumber,
          gateId: read.cameraId,
          gateName: read.cameraName,
          cameraId: read.cameraId,
          cameraName: read.cameraName,
          location: read.cameraLocation,
          zone: read.zone,
          timestamp: read.detectionTimestamp,
          assignedUser: "Unassigned",
          status: "Open" as const,
          title: `Possible tailgating: ${read.plateNumber}`,
          description: `Read ${(gap / 1000).toFixed(1)} seconds after ${before.plateNumber} at the same gate. Check the video.`,
          sourceKind: "realtime_rule" as const,
          sourceId: read.id,
        },
      ];
    });
  });
}
