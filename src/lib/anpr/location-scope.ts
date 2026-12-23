import type { DetectionRecord } from "./anpr-types";
import type { ManufacturingFacility } from "./facility-types";
import type {
  BarrierGateState,
  SecurityAlert,
  SecurityAuditLog,
  VehicleMovementRecord,
} from "./registry-types";
import type { CameraAlert, CameraRecord } from "./types";
import type { VideoEvidenceRecord } from "./video-evidence-types";

export const ALL_LOCATIONS = "ALL";

/**
 * Cameras are the join key between a location and everything recorded there: visits,
 * detections, alerts, gates and evidence all carry a camera ID. `null` means "all locations".
 */
export type CameraScope = ReadonlySet<string> | null;

export const cameraKey = (cameraId: string) => cameraId.trim().toUpperCase();

export function facilityCameraScope(facility: ManufacturingFacility | null): CameraScope {
  if (!facility) return null;
  return new Set(facility.videoSources.map((s) => cameraKey(s.cameraId)).filter(Boolean));
}

export function inScope(scope: CameraScope, cameraId: string | null | undefined): boolean {
  if (scope === null) return true;
  return Boolean(cameraId) && scope.has(cameraKey(cameraId!));
}

export function facilityForCamera(
  facilities: ManufacturingFacility[],
  cameraId: string,
): ManufacturingFacility | null {
  const key = cameraKey(cameraId);
  return facilities.find((f) => f.videoSources.some((s) => cameraKey(s.cameraId) === key)) ?? null;
}

/** A visit belongs to where it entered; exits with no recorded entry belong to the exit gate. */
export function visitInScope(scope: CameraScope, visit: VehicleMovementRecord): boolean {
  return inScope(scope, visit.missingEntry ? visit.exitCameraId : visit.entryCameraId);
}

export interface ScopedPlatformData {
  cameras: CameraRecord[];
  cameraAlerts: CameraAlert[];
  detections: DetectionRecord[];
  visits: VehicleMovementRecord[];
  securityAlerts: SecurityAlert[];
  barrierGates: BarrierGateState[];
  auditLogs: SecurityAuditLog[];
  evidenceList: VideoEvidenceRecord[];
}

export function scopePlatformData(
  data: ScopedPlatformData,
  scope: CameraScope,
): ScopedPlatformData {
  if (scope === null) return data;
  const barrierGates = data.barrierGates.filter((g) => inScope(scope, g.cameraId));
  const visits = data.visits.filter((v) => visitInScope(scope, v));
  const securityAlerts = data.securityAlerts.filter((a) => inScope(scope, a.cameraId));
  // Audit rows carry no camera, so keep only those whose target is known to be at this location.
  const localTargets = new Set([
    ...barrierGates.map((g) => g.gateId),
    ...visits.map((v) => v.id),
    ...securityAlerts.map((a) => a.id),
  ]);
  return {
    cameras: data.cameras.filter((c) => inScope(scope, c.cameraId)),
    cameraAlerts: data.cameraAlerts.filter((a) => inScope(scope, a.cameraId)),
    detections: data.detections.filter((d) => inScope(scope, d.cameraId)),
    visits,
    securityAlerts,
    barrierGates,
    auditLogs: data.auditLogs.filter((a) => localTargets.has(a.targetId)),
    evidenceList: data.evidenceList.filter((e) => inScope(scope, e.cameraId)),
  };
}

/** Moves a camera to one location (or none), so it is never counted at two places. */
export function assignCamera(
  facilities: ManufacturingFacility[],
  camera: CameraRecord,
  facilityId: string | null,
  zoneId = "",
): ManufacturingFacility[] {
  const key = cameraKey(camera.cameraId);
  const now = new Date().toISOString();
  return facilities.map((facility) => {
    const existing = facility.videoSources.find((s) => cameraKey(s.cameraId) === key);
    if (facility.id !== facilityId) {
      if (!existing) return facility;
      return {
        ...facility,
        videoSources: facility.videoSources.filter((s) => cameraKey(s.cameraId) !== key),
        updatedAt: now,
      };
    }
    const source = {
      id: existing?.id ?? `SRC-${camera.id}`,
      sourceId: existing?.sourceId || camera.cameraId,
      cameraId: camera.cameraId,
      category: existing?.category || camera.sourceCategory || camera.streamType,
      locationId: zoneId,
      sourceLocation: camera.location,
      recordingStatus: existing?.recordingStatus ?? ("Not Configured" as const),
      monitoringStatus: existing?.monitoringStatus ?? ("Active" as const),
    };
    return {
      ...facility,
      videoSources: [...facility.videoSources.filter((s) => cameraKey(s.cameraId) !== key), source],
      updatedAt: now,
    };
  });
}
