import { waitText } from "./command-center-engine";
import type { DetectionRecord } from "./anpr-types";
import { normalizePlateKey } from "./analytics-engine";
import type { CommandCenterGateMetric } from "./analytics-types";
import type {
  BlacklistRecord,
  SecurityAlert,
  VehicleMovementRecord,
  VehicleRecord,
} from "./registry-types";
import type { CameraAlert, CameraHealthMetrics, CameraRecord } from "./types";
import type { RealTimePlatformAlert, VideoEvidenceRecord } from "./video-evidence-types";

export function evaluateRealTimePlatformAlerts(params: {
  gates: CommandCenterGateMetric[];
  cameras: CameraRecord[];
  healthById: Record<string, CameraHealthMetrics>;
  cameraAlerts: CameraAlert[];
  detections: DetectionRecord[];
  visits: VehicleMovementRecord[];
  vehicles: VehicleRecord[];
  blacklist: BlacklistRecord[];
  securityAlerts: SecurityAlert[];
  videoEvidence: VideoEvidenceRecord[];
}): RealTimePlatformAlert[] {
  const {
    gates,
    cameras,
    healthById,
    cameraAlerts,
    detections,
    visits,
    vehicles,
    blacklist,
    securityAlerts,
    videoEvidence,
  } = params;

  const alerts: RealTimePlatformAlert[] = [];
  const blacklistPlates = new Set(
    blacklist.filter((b) => b.status === "ACTIVE").map((b) => normalizePlateKey(b.vehicleNumber)),
  );
  const camMap = new Map(cameras.map((c) => [c.cameraId, c]));
  const gateByCamera = new Map(gates.map((g) => [g.cameraId, g]));

  // 1. Security Alerts -> Blacklisted Vehicle or Unauthorized Vehicle
  for (const sa of securityAlerts) {
    const isBl =
      blacklistPlates.has(normalizePlateKey(sa.vehicleNumber)) ||
      sa.reason.toLowerCase().includes("blacklist") ||
      sa.reason.toLowerCase().includes("bolo") ||
      sa.reason.toLowerCase().includes("stolen");
    const gate = gateByCamera.get(sa.cameraId);
    alerts.push({
      id: `RT-SEC-${sa.id}`,
      category: isBl ? "Blacklisted Vehicle" : "Unauthorized Vehicle",
      severity:
        sa.threatLevel === "Critical"
          ? "critical"
          : sa.threatLevel === "Warning"
            ? "warning"
            : "info",
      title: isBl
        ? `Blacklisted BOLO Match: ${sa.vehicleNumber}`
        : `Unauthorized Access Attempt: ${sa.vehicleNumber}`,
      description: sa.reason,
      plateNumber: sa.vehicleNumber,
      gateId: gate?.gateId ?? sa.cameraId,
      gateName: gate ? `${gate.gateCode} · ${gate.name}` : sa.cameraName,
      cameraId: sa.cameraId,
      incidentId: sa.id,
      timestamp: sa.detectionTimestamp,
      status:
        sa.status === "RESOLVED"
          ? "RESOLVED"
          : sa.status === "ACKNOWLEDGED"
            ? "ACKNOWLEDGED"
            : "ACTIVE",
      sourceAlertId: sa.id,
      sourceKind: "security_alert",
    });
  }

  // 2. Unauthorized / Denied Vehicles (Registry Expired/Revoked/Suspended or Barrier HELD)
  for (const v of vehicles.filter(
    (veh) => veh.status === "Expired" || veh.status === "Revoked" || veh.status === "Suspended",
  )) {
    alerts.push({
      id: `RT-UNAUTH-VEH-${v.id}`,
      category: "Unauthorized Vehicle",
      severity: "warning",
      title: `${v.status} Pass: ${v.registrationNumber}`,
      description: `Permit ${v.status.toLowerCase()} for ${v.ownerName} (${v.departmentOrFlat}).`,
      plateNumber: v.registrationNumber,
      gateId: "GATE-01-ENTRY",
      gateName: "Registry Control",
      cameraId: "CAM-01",
      timestamp: v.updatedAt,
      status: "ACTIVE",
      sourceKind: "engine_rule",
    });
  }

  // 3. Vehicle Overstay
  for (const vis of visits.filter((v) => v.status === "ACTIVE" && v.isOverstay)) {
    const gate = gateByCamera.get(vis.entryCameraId);
    alerts.push({
      id: `RT-OVERSTAY-${vis.id}`,
      category: "Vehicle Overstay",
      severity: "warning",
      title: `Vehicle Overstay: ${vis.plateNumber}`,
      description: `Inside premises beyond limit via ${vis.entryCameraName} (${vis.durationFormatted ?? "Overstay active"}).`,
      plateNumber: vis.plateNumber,
      gateId: gate?.gateId ?? vis.entryCameraId,
      gateName: gate ? `${gate.gateCode} · ${gate.name}` : vis.entryCameraName,
      cameraId: vis.entryCameraId,
      timestamp: vis.entryTimestamp,
      status: "ACTIVE",
      sourceKind: "engine_rule",
    });
  }

  // 4. Security Check Missing (manual verification required / review recommended / missing entry)
  for (const det of detections
    .filter(
      (d) =>
        !d.isDuplicateSuppressed &&
        (d.verificationStatus === "manual_verification_required" ||
          d.verificationStatus === "review_recommended"),
    )
    .slice(0, 6)) {
    const gate = gateByCamera.get(det.cameraId);
    alerts.push({
      id: `RT-SECCHK-${det.id}`,
      category: "Security Check Missing",
      severity: det.verificationStatus === "manual_verification_required" ? "critical" : "warning",
      title: `Pending Verification: ${det.plateNumber}`,
      description: `OCR ${det.confidence}% at ${det.cameraName} requires supervisor gate check confirmation.`,
      plateNumber: det.plateNumber,
      gateId: gate?.gateId ?? det.cameraId,
      gateName: gate ? `${gate.gateCode} · ${gate.name}` : det.cameraName,
      cameraId: det.cameraId,
      timestamp: det.detectionTimestamp,
      status: "ACTIVE",
      sourceKind: "engine_rule",
    });
  }

  // 5. Suspicious Activity (unmatched exit OR rapid crossing < 120s OR Field Incident video/image)
  for (const uv of visits.filter((v) => v.missingEntry).slice(0, 4)) {
    const camId = uv.exitCameraId ?? uv.entryCameraId;
    const gate = gateByCamera.get(camId);
    alerts.push({
      id: `RT-SUSP-EXIT-${uv.id}`,
      category: "Suspicious Activity",
      severity: "warning",
      title: `Unmatched Exit Anomaly: ${uv.plateNumber}`,
      description: `Vehicle detected exiting ${uv.exitCameraName ?? "Gate"} without a matched ingress record.`,
      plateNumber: uv.plateNumber,
      gateId: gate?.gateId ?? camId,
      gateName: gate ? `${gate.gateCode} · ${gate.name}` : (uv.exitCameraName ?? camId),
      cameraId: camId,
      timestamp: uv.exitTimestamp ?? uv.entryTimestamp,
      status: "ACTIVE",
      sourceKind: "engine_rule",
    });
  }

  for (const ev of videoEvidence.filter(
    (e) =>
      e.sourceType === "mobile_camera" &&
      (e.incidentCategory === "Security Incident" ||
        e.incidentCategory === "Unauthorized Vehicle" ||
        e.incidentCategory === "Accident" ||
        e.incidentCategory === "Queue Congestion"),
  )) {
    alerts.push({
      id: `RT-EVID-${ev.id}`,
      category:
        ev.incidentCategory === "Queue Congestion"
          ? "Queue Overflow"
          : ev.incidentCategory === "Unauthorized Vehicle"
            ? "Unauthorized Vehicle"
            : "Suspicious Activity",
      severity:
        ev.incidentCategory === "Accident" || ev.incidentCategory === "Security Incident"
          ? "critical"
          : "warning",
      title: `Field Guard Report (${ev.incidentCategory}): ${ev.vehicleNumber || ev.gateName}`,
      description: ev.incidentRemarks || ev.notes || ev.title,
      plateNumber: ev.vehicleNumber || "UNSPECIFIED",
      gateId: ev.gateId,
      gateName: ev.gateName,
      cameraId: ev.cameraId,
      incidentId: ev.incidentId ?? ev.id,
      timestamp: ev.capturedAt,
      status: "ACTIVE",
      sourceKind: "field_evidence",
    });
  }

  // 6. Long Waiting Time & Queue Overflow per Gate
  for (const gate of gates) {
    if (gate.avgWaitSeconds >= 600) {
      alerts.push({
        id: `RT-WAIT-${gate.gateId}`,
        category: "Long Waiting Time",
        severity: gate.avgWaitSeconds >= 900 ? "critical" : "warning",
        title: `Long Waiting Time at ${gate.gateCode} (${waitText(gate.avgWaitSeconds)})`,
        description: `Visitors waited ${waitText(gate.avgWaitSeconds)} on average from arrival to check-in at ${gate.name}.`,
        plateNumber: "",
        gateId: gate.gateId,
        gateName: `${gate.gateCode} · ${gate.name}`,
        cameraId: gate.cameraId,
        timestamp: new Date().toISOString(),
        status: "ACTIVE",
        sourceKind: "engine_rule",
      });
    }
    if (gate.queueLength >= 2) {
      alerts.push({
        id: `RT-QUEUE-${gate.gateId}`,
        category: "Queue Overflow",
        severity: gate.queueLength >= 4 ? "critical" : "warning",
        title: `Queue Buildup at ${gate.gateCode} (${gate.queueLength} vehicles)`,
        description: `${gate.queueLength} vehicle(s) waiting for clearance at ${gate.name}.`,
        plateNumber: "",
        gateId: gate.gateId,
        gateName: `${gate.gateCode} · ${gate.name}`,
        cameraId: gate.cameraId,
        timestamp: new Date().toISOString(),
        status: "ACTIVE",
        sourceKind: "engine_rule",
      });
    }
  }

  // 7. Camera Offline Alerts
  const seenCamAlerts = new Set<string>();
  for (const ca of cameraAlerts) {
    seenCamAlerts.add(ca.cameraId);
    const gate = gateByCamera.get(ca.cameraId);
    alerts.push({
      id: `RT-CAM-${ca.id}`,
      category: "Camera Offline",
      severity: ca.severity,
      title: `Camera Alert (${ca.cameraId}): ${ca.cameraName}`,
      description: ca.message,
      plateNumber: "",
      gateId: gate?.gateId ?? ca.cameraId,
      gateName: gate ? `${gate.gateCode} · ${gate.name}` : ca.cameraName,
      cameraId: ca.cameraId,
      timestamp: ca.createdAt,
      status: ca.acknowledged ? "ACKNOWLEDGED" : "ACTIVE",
      sourceAlertId: ca.id,
      sourceKind: "camera_alert",
    });
  }
  for (const cam of cameras) {
    const st = healthById[cam.id]?.status ?? cam.status;
    if ((st === "OFFLINE" || st === "ERROR") && !seenCamAlerts.has(cam.cameraId)) {
      const gate = gateByCamera.get(cam.cameraId);
      const camObj = camMap.get(cam.cameraId);
      alerts.push({
        id: `RT-CAM-ST-${cam.cameraId}`,
        category: "Camera Offline",
        severity: st === "ERROR" ? "critical" : "warning",
        title: `Camera ${st}: ${cam.cameraId} (${camObj?.name ?? cam.name})`,
        description: `${cam.name} stream status is ${st}; automated ANPR capture degraded.`,
        plateNumber: "",
        gateId: gate?.gateId ?? cam.cameraId,
        gateName: gate ? `${gate.gateCode} · ${gate.name}` : cam.name,
        cameraId: cam.cameraId,
        timestamp: cam.lastHeartbeat,
        status: "ACTIVE",
        sourceKind: "engine_rule",
      });
    }
  }

  alerts.sort((a, b) => {
    const sevOrder = { critical: 0, warning: 1, info: 2 };
    const diff = sevOrder[a.severity] - sevOrder[b.severity];
    if (diff !== 0) return diff;
    return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
  });

  return alerts;
}
