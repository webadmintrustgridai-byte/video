import { normalizeVehicleType, type DetectionRecord, type VehicleType } from "./anpr-types";
import { normalizePlateKey } from "./analytics-engine";
import type {
  CommandCenterGateMetric,
  HeatmapIntensityLevel,
  OperationalAnalyticsReportData,
} from "./analytics-types";
import type {
  BarrierGateState,
  BlacklistRecord,
  SecurityAlert,
  SecurityAuditLog,
  VehicleMovementRecord,
  VehicleRecord,
} from "./registry-types";
import type { CameraAlert, CameraHealthMetrics, CameraRecord } from "./types";
import { evaluateRealTimePlatformAlerts } from "./realtime-alerts-engine";
import type { VideoEvidenceRecord } from "./video-evidence-types";

// ============================================================================
// 1. Primary 7-Tab SOC Navigation Architecture
// ============================================================================

export type SocPrimaryTab =
  | "command"
  | "locations"
  | "sensors"
  | "crowd"
  | "visitors"
  | "kyc"
  | "registrations"
  | "operations"
  | "vehicles"
  | "incidents"
  | "analytics"
  | "timeline"
  | "rules"
  | "reports"
  | "calendar"
  | "heatmap"
  | "facilities"
  | "master"
  | "all-sites"
  | "safety"
  | "areas"
  | "equipment"
  | "compliance"
  | "ambulances"
  | "canteen"
  | "security-checks"
  | "emergency"
  | "site-rules";

export const SOC_PRIMARY_TABS: Array<{
  id: SocPrimaryTab;
  label: string;
  tagline: string;
}> = [
  { id: "command", label: "Command Center", tagline: "Monitor" },
  { id: "operations", label: "Vehicle Operations", tagline: "Monitor" },
  { id: "vehicles", label: "Vehicles", tagline: "Investigate" },
  { id: "incidents", label: "Incidents", tagline: "Manage Issues" },
  { id: "analytics", label: "Analytics", tagline: "Data Insights" },
  { id: "timeline", label: "Timeline", tagline: "Historical Events" },
  { id: "rules", label: "Rules & Policies", tagline: "Governance" },
  { id: "reports", label: "Reports", tagline: "Exports" },
  { id: "locations", label: "Locations", tagline: "Sites" },
  { id: "sensors", label: "IoT & Sensors", tagline: "Safety" },
  { id: "crowd", label: "Crowd Analytics", tagline: "People" },
  { id: "visitors", label: "Visitor Tracking", tagline: "People" },
  { id: "registrations", label: "Pre-registrations", tagline: "People" },
  { id: "kyc", label: "KYC Verification", tagline: "People" },
  { id: "calendar", label: "Calendar", tagline: "Weekly Activity" },
  { id: "heatmap", label: "Yearly Heatmap", tagline: "24/7 Activity" },
  { id: "facilities", label: "Facilities & Map", tagline: "Locations" },
  { id: "master", label: "Master Data", tagline: "Configuration" },
  { id: "all-sites", label: "All Sites", tagline: "Overview" },
  { id: "safety", label: "Safety & Overstay", tagline: "Site Safety" },
  { id: "areas", label: "Areas & Permits", tagline: "Site Safety" },
  { id: "equipment", label: "Equipment", tagline: "Site Safety" },
  { id: "compliance", label: "Compliance", tagline: "Site Safety" },
  { id: "ambulances", label: "Ambulances", tagline: "Site Safety" },
  { id: "canteen", label: "Canteen", tagline: "Site Safety" },
  { id: "security-checks", label: "Security Checks", tagline: "Site Safety" },
  { id: "emergency", label: "Emergency", tagline: "Site Safety" },
  { id: "site-rules", label: "Site Rules", tagline: "Configuration" },
];

export type OperationsQuickFilter =
  | "ALL"
  | "INSIDE"
  | "OUTSIDE"
  | "OVERSTAYED"
  | "BLOCKED"
  | "WAITING"
  | "PASSENGER"
  | "COMMERCIAL"
  | "HEAVY"
  | "TWO_WHEELER";

export const OPERATIONS_QUICK_FILTERS: Array<{ id: OperationsQuickFilter; label: string }> = [
  { id: "ALL", label: "All Vehicles" },
  { id: "INSIDE", label: "Inside" },
  { id: "OUTSIDE", label: "Outside" },
  { id: "OVERSTAYED", label: "Overstayed" },
  { id: "BLOCKED", label: "Blocked" },
  { id: "WAITING", label: "Waiting" },
  { id: "PASSENGER", label: "Passenger" },
  { id: "COMMERCIAL", label: "Commercial" },
  { id: "HEAVY", label: "Heavy" },
  { id: "TWO_WHEELER", label: "Two Wheeler" },
];

// ============================================================================
// 2. Unified Vehicle Row (Operations + Vehicles Investigation)
// ============================================================================

export type SocVehicleStatus = "Inside" | "Outside" | "Waiting" | "Overstayed" | "Blocked";

export interface SocVehicleRow {
  key: string;
  plateNumber: string;
  normalizedPlate: string;
  vehicleType: VehicleType;
  vehicleColor: string;
  categoryGroup: "Passenger" | "Commercial" | "Heavy" | "Two Wheeler";
  status: SocVehicleStatus;
  entryTime: string | null;
  exitTime: string | null;
  lastTimestamp: string;
  location: string;
  gateName: string;
  cameraId: string;
  securityStatus: string;
  dwellLabel: string;
  driverName: string;
  driverContact: string;
  departmentOrFlat: string;
  isRegistered: boolean;
  isBlacklisted: boolean;
  videoCount: number;
  imageCount: number;
  incidentCount: number;
  confidence?: number | undefined;
  linkedDetection?: DetectionRecord | undefined;
}

const PASSENGER_SET = new Set<VehicleType>(["Car", "SUV", "Other"]);
const COMMERCIAL_SET = new Set<VehicleType>(["Commercial", "Van", "Auto Rickshaw"]);
const HEAVY_SET = new Set<VehicleType>(["Truck", "Bus"]);

export function getVehicleCategoryGroup(type: VehicleType): SocVehicleRow["categoryGroup"] {
  if (type === "Motorcycle") return "Two Wheeler";
  if (HEAVY_SET.has(type)) return "Heavy";
  if (COMMERCIAL_SET.has(type)) return "Commercial";
  return "Passenger";
}

function formatDwellMinutes(mins: number): string {
  if (mins <= 0) return "--";
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function buildSocVehicleRows(params: {
  detections: DetectionRecord[];
  visits: VehicleMovementRecord[];
  vehicles: VehicleRecord[];
  blacklist: BlacklistRecord[];
  securityAlerts: SecurityAlert[];
  cameras: CameraRecord[];
  evidenceList: VideoEvidenceRecord[];
}): SocVehicleRow[] {
  const { detections, visits, vehicles, blacklist, securityAlerts, evidenceList } = params;

  const blockedSet = new Set<string>();
  blacklist
    .filter((b) => b.status === "ACTIVE")
    .forEach((b) => blockedSet.add(normalizePlateKey(b.normalizedPlate || b.vehicleNumber)));

  const registeredMap = new Map<string, VehicleRecord>();
  vehicles.forEach((v) =>
    registeredMap.set(normalizePlateKey(v.normalizedPlate || v.registrationNumber), v),
  );

  const latestVisitByPlate = new Map<string, VehicleMovementRecord>();
  visits.forEach((v) => {
    const k = normalizePlateKey(v.normalizedPlate || v.plateNumber);
    if (!latestVisitByPlate.has(k)) latestVisitByPlate.set(k, v);
  });

  const mediaCounts = new Map<string, { videos: number; images: number }>();
  evidenceList.forEach((e) => {
    const k = normalizePlateKey(e.normalizedPlate || e.vehicleNumber);
    if (!k) return;
    const prev = mediaCounts.get(k) ?? { videos: 0, images: 0 };
    if (e.mediaType === "image") prev.images += 1;
    else prev.videos += 1;
    mediaCounts.set(k, prev);
  });

  const openAlertsByPlate = new Map<string, number>();
  securityAlerts.forEach((a) => {
    const k = normalizePlateKey(a.vehicleNumber);
    if (!k) return;
    if (a.status !== "RESOLVED") {
      openAlertsByPlate.set(k, (openAlertsByPlate.get(k) ?? 0) + 1);
    }
  });

  const rowMap = new Map<string, SocVehicleRow>();

  const deriveStatus = (
    norm: string,
    visit?: VehicleMovementRecord,
    det?: DetectionRecord,
    reg?: VehicleRecord,
  ): SocVehicleStatus => {
    if (blockedSet.has(norm) || reg?.status === "Blacklisted" || visit?.barrierAction === "HELD") {
      return "Blocked";
    }
    if (visit?.status === "ACTIVE" && visit.isOverstay) return "Overstayed";
    // Already let in: a plate photo that still needs a check does not put it back at the gate.
    if (visit?.status === "ACTIVE") return "Inside";
    if (
      det &&
      (det.verificationStatus === "manual_verification_required" ||
        det.verificationStatus === "review_recommended")
    ) {
      return "Waiting";
    }
    if (det && !visit) return "Waiting";
    return "Outside";
  };

  const deriveSecurityStatus = (
    norm: string,
    status: SocVehicleStatus,
    det?: DetectionRecord,
    reg?: VehicleRecord,
  ): string => {
    if (blockedSet.has(norm) || reg?.status === "Blacklisted") return "Blacklisted Hold";
    if (reg?.status === "Expired" || reg?.status === "Revoked") return `Denied (${reg.status})`;
    if ((openAlertsByPlate.get(norm) ?? 0) > 0) return "Alert Active";
    if (status === "Overstayed") return "Overstay Flagged";
    if (
      status === "Waiting" ||
      det?.verificationStatus === "manual_verification_required" ||
      det?.verificationStatus === "review_recommended"
    ) {
      return "Verification Pending";
    }
    if (det?.verificationStatus === "verified" || reg?.status === "Active") return "Cleared";
    return "Standard Check";
  };

  detections
    .filter((d) => !d.isDuplicateSuppressed)
    .forEach((d) => {
      const norm = normalizePlateKey(d.plateNumber);
      if (!norm || rowMap.has(norm)) return;
      const visit = latestVisitByPlate.get(norm);
      const reg = registeredMap.get(norm);
      const vType = normalizeVehicleType(d.vehicleType);
      const status = deriveStatus(norm, visit, d, reg);
      const counts = mediaCounts.get(norm) ?? { videos: 0, images: 0 };

      rowMap.set(norm, {
        key: d.id,
        plateNumber: d.plateNumber,
        normalizedPlate: norm,
        vehicleType: vType,
        vehicleColor: d.vehicleColor,
        categoryGroup: getVehicleCategoryGroup(vType),
        status,
        entryTime: visit?.entryTimestamp ?? d.detectionTimestamp,
        exitTime: visit?.exitTimestamp ?? null,
        lastTimestamp: d.detectionTimestamp,
        location: d.cameraLocation || d.zone,
        gateName: visit?.entryCameraName || d.cameraName || d.zone,
        cameraId: d.cameraId,
        securityStatus: deriveSecurityStatus(norm, status, d, reg),
        dwellLabel: visit
          ? formatDwellMinutes(
              visit.status === "COMPLETED"
                ? (visit.durationMinutes ?? 0)
                : Math.max(
                    1,
                    Math.round((Date.now() - new Date(visit.entryTimestamp).getTime()) / 60000),
                  ),
            )
          : status === "Waiting"
            ? "In Queue"
            : "--",
        driverName: reg?.ownerName ?? visit?.ownerName ?? "Unregistered Visitor",
        driverContact: reg?.contactNumber ?? "Not Registered",
        departmentOrFlat: reg?.departmentOrFlat ?? visit?.departmentOrFlat ?? "Visitor Bay",
        isRegistered: Boolean(reg),
        isBlacklisted: blockedSet.has(norm),
        videoCount: counts.videos,
        imageCount: counts.images + (d.vehicleSnapshotUrl ? 1 : 0),
        incidentCount: openAlertsByPlate.get(norm) ?? 0,
        confidence: d.confidence,
        linkedDetection: d,
      });
    });

  visits.forEach((v) => {
    const norm = normalizePlateKey(v.normalizedPlate || v.plateNumber);
    if (!norm || rowMap.has(norm)) return;
    const reg = registeredMap.get(norm);
    const vType = normalizeVehicleType(v.vehicleType);
    const status = deriveStatus(norm, v, undefined, reg);
    const counts = mediaCounts.get(norm) ?? { videos: 0, images: 0 };

    rowMap.set(norm, {
      key: v.id,
      plateNumber: v.plateNumber,
      normalizedPlate: norm,
      vehicleType: vType,
      vehicleColor: v.vehicleColor || reg?.vehicleColor || "Silver",
      categoryGroup: getVehicleCategoryGroup(vType),
      status,
      entryTime: v.entryTimestamp,
      exitTime: v.exitTimestamp ?? null,
      lastTimestamp: v.exitTimestamp ?? v.entryTimestamp,
      location:
        v.status === "ACTIVE"
          ? `${v.entryCameraName} Compound`
          : `Exited ${v.exitCameraName ?? v.entryCameraName}`,
      gateName: v.entryCameraName,
      cameraId: v.entryCameraId,
      securityStatus: deriveSecurityStatus(norm, status, undefined, reg),
      dwellLabel: formatDwellMinutes(
        v.status === "COMPLETED"
          ? (v.durationMinutes ?? 0)
          : Math.max(1, Math.round((Date.now() - new Date(v.entryTimestamp).getTime()) / 60000)),
      ),
      driverName: reg?.ownerName ?? v.ownerName ?? "Unregistered Visitor",
      driverContact: reg?.contactNumber ?? "Not Registered",
      departmentOrFlat: reg?.departmentOrFlat ?? v.departmentOrFlat ?? "Visitor Bay",
      isRegistered: Boolean(reg),
      isBlacklisted: blockedSet.has(norm),
      videoCount: counts.videos,
      imageCount: counts.images + (v.entrySnapshotUrl ? 1 : 0),
      incidentCount: openAlertsByPlate.get(norm) ?? 0,
    });
  });

  blacklist
    .filter((b) => b.status === "ACTIVE")
    .forEach((b) => {
      const norm = normalizePlateKey(b.normalizedPlate || b.vehicleNumber);
      if (!norm || rowMap.has(norm)) return;
      const reg = registeredMap.get(norm);
      const vType = normalizeVehicleType(reg?.vehicleType ?? "Car");
      const counts = mediaCounts.get(norm) ?? { videos: 0, images: 0 };

      rowMap.set(norm, {
        key: b.id,
        plateNumber: b.vehicleNumber,
        normalizedPlate: norm,
        vehicleType: vType,
        vehicleColor: reg?.vehicleColor ?? "Unknown",
        categoryGroup: getVehicleCategoryGroup(vType),
        status: "Blocked",
        entryTime: null,
        exitTime: null,
        lastTimestamp: b.createdAt,
        location: "Perimeter Watchlist",
        gateName: "All Gates",
        cameraId: "CAM-01",
        securityStatus: `Blacklisted (${b.threatLevel})`,
        dwellLabel: "--",
        driverName: reg?.ownerName ?? "Watchlist Match",
        driverContact: reg?.contactNumber ?? "Restricted",
        departmentOrFlat: reg?.departmentOrFlat ?? b.reason,
        isRegistered: Boolean(reg),
        isBlacklisted: true,
        videoCount: counts.videos,
        imageCount: counts.images,
        incidentCount: 1,
      });
    });

  return Array.from(rowMap.values()).sort(
    (a, b) => new Date(b.lastTimestamp).getTime() - new Date(a.lastTimestamp).getTime(),
  );
}

export function filterSocVehicleRows(
  rows: SocVehicleRow[],
  filter: OperationsQuickFilter,
  query: string,
): SocVehicleRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filter === "INSIDE" && row.status !== "Inside" && row.status !== "Overstayed") return false;
    if (filter === "OUTSIDE" && row.status !== "Outside") return false;
    if (filter === "OVERSTAYED" && row.status !== "Overstayed") return false;
    if (filter === "BLOCKED" && row.status !== "Blocked" && !row.isBlacklisted) return false;
    if (filter === "WAITING" && row.status !== "Waiting") return false;
    if (filter === "PASSENGER" && !PASSENGER_SET.has(row.vehicleType)) return false;
    if (filter === "COMMERCIAL" && !COMMERCIAL_SET.has(row.vehicleType)) return false;
    if (filter === "HEAVY" && !HEAVY_SET.has(row.vehicleType)) return false;
    if (filter === "TWO_WHEELER" && row.vehicleType !== "Motorcycle") return false;

    if (!q) return true;
    return [
      row.plateNumber,
      row.vehicleType,
      row.status,
      row.location,
      row.gateName,
      row.securityStatus,
      row.driverName,
    ]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
}

// ============================================================================
// 3. Enterprise Incident Classification, Workflows & 4 Incident Heatmaps
// ============================================================================

export const INCIDENT_CLASSIFICATION = {
  "Security Incidents": [
    "Unauthorized Entry",
    "Tailgating",
    "Suspicious Vehicle",
    "Blacklisted Vehicle",
    "Security Verification Failed",
    "Visitor overstay",
  ],
  "Operational Incidents": [
    "Gate Congestion",
    "Long Waiting Time",
    "Camera Offline",
    "Barrier Failure",
    "Traffic Build-up",
  ],
  "Compliance Incidents": [
    "Expired Permit",
    "Expired Insurance",
    "Missing Documents",
    "License Validation Failed",
  ],
  "Vehicle Incidents": [
    "Overstay",
    "Wrong Gate Usage",
    "Misrouted Vehicle",
    "Breakdown",
    "Accident",
  ],
  "Safety & IoT Incidents": [
    "High temperature",
    "Possible tampering",
    "Smoke detected",
    "Unexpected movement",
    "Unauthorized door opening",
    "Water leak",
    "Abnormal gas level",
    "Gate not in expected position",
    "Crowd over capacity",
  ],
  "Custom Incidents": ["User Defined"],
} as const;

export type IncidentClassificationGroup = keyof typeof INCIDENT_CLASSIFICATION;
export type IncidentSeverity = "Critical" | "High" | "Medium" | "Low";
export type IncidentStatus = "Open" | "In Progress" | "Resolved";

export interface EnterpriseIncidentRecord {
  id: string;
  /** Set when the source knows its location directly instead of through a camera. */
  facilityId?: string;
  classification: IncidentClassificationGroup;
  category: string;
  severity: IncidentSeverity;
  vehicleNumber: string;
  gateId: string;
  gateName: string;
  cameraId: string;
  cameraName: string;
  location: string;
  zone: string;
  timestamp: string;
  assignedUser: string;
  status: IncidentStatus;
  title: string;
  description: string;
  resolutionNotes?: string | undefined;
  resolvedAt?: string | undefined;
  sourceKind: "security_alert" | "camera_alert" | "realtime_rule" | "field_evidence" | "custom";
  sourceId?: string | undefined;
}

export interface IncidentWorkflowOverride {
  cameraId?: string | undefined;
  status?: IncidentStatus | undefined;
  severity?: IncidentSeverity | undefined;
  assignedUser?: string | undefined;
  resolutionNotes?: string | undefined;
  resolvedAt?: string | undefined;
}

export function deriveEnterpriseIncidents(params: {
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
  barrierGates: BarrierGateState[];
  overrides: Record<string, IncidentWorkflowOverride>;
  customIncidents: EnterpriseIncidentRecord[];
}): EnterpriseIncidentRecord[] {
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
    barrierGates,
    overrides,
    customIncidents,
  } = params;

  const camMap = new Map(cameras.map((c) => [c.cameraId, c]));
  const gateByCam = new Map(gates.map((g) => [g.cameraId, g]));

  const rawAlerts = evaluateRealTimePlatformAlerts({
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
  });

  const list: EnterpriseIncidentRecord[] = [];
  const seenIds = new Set<string>();

  const applyOverride = (base: EnterpriseIncidentRecord): EnterpriseIncidentRecord => {
    const ov = overrides[base.id];
    if (!ov) return base;
    return {
      ...base,
      status: ov.status ?? base.status,
      severity: ov.severity ?? base.severity,
      assignedUser: ov.assignedUser ?? base.assignedUser,
      resolutionNotes: ov.resolutionNotes ?? base.resolutionNotes,
      resolvedAt: ov.resolvedAt ?? base.resolvedAt,
    };
  };

  for (const rt of rawAlerts) {
    const cam = camMap.get(rt.cameraId);
    const gate = gateByCam.get(rt.cameraId);

    let classification: IncidentClassificationGroup = "Security Incidents";
    let category: string = "Suspicious Vehicle";
    let severity: IncidentSeverity =
      rt.severity === "critical" ? "Critical" : rt.severity === "warning" ? "High" : "Medium";

    if (rt.category === "Blacklisted Vehicle") {
      classification = "Security Incidents";
      category = "Blacklisted Vehicle";
      severity = "Critical";
    } else if (rt.category === "Unauthorized Vehicle") {
      const lower = rt.title.toLowerCase() + " " + rt.description.toLowerCase();
      if (lower.includes("expired") || lower.includes("permit")) {
        classification = "Compliance Incidents";
        category = "Expired Permit";
        severity = "High";
      } else {
        classification = "Security Incidents";
        category = "Unauthorized Entry";
        severity = "Critical";
      }
    } else if (rt.category === "Security Check Missing") {
      classification = "Security Incidents";
      category = "Security Verification Failed";
      severity = rt.severity === "critical" ? "High" : "Medium";
    } else if (rt.category === "Suspicious Activity") {
      const lower = rt.description.toLowerCase() + " " + rt.title.toLowerCase();
      if (lower.includes("accident")) {
        classification = "Vehicle Incidents";
        category = "Accident";
        severity = "Critical";
      } else if (lower.includes("tailgat")) {
        classification = "Security Incidents";
        category = "Tailgating";
      } else {
        classification = "Security Incidents";
        category = "Suspicious Vehicle";
      }
    } else if (rt.category === "Long Waiting Time") {
      classification = "Operational Incidents";
      category = "Long Waiting Time";
      severity = rt.severity === "critical" ? "High" : "Medium";
    } else if (rt.category === "Queue Overflow") {
      classification = "Operational Incidents";
      category = "Gate Congestion";
      severity = rt.severity === "critical" ? "High" : "Medium";
    } else if (rt.category === "Camera Offline") {
      classification = "Operational Incidents";
      category = "Camera Offline";
      severity = rt.severity === "critical" ? "Critical" : "High";
    } else if (rt.category === "Vehicle Overstay") {
      classification = "Vehicle Incidents";
      category = "Overstay";
      severity = "Medium";
    }

    const status: IncidentStatus =
      rt.status === "RESOLVED" ? "Resolved" : rt.status === "ACKNOWLEDGED" ? "In Progress" : "Open";

    const incId = rt.sourceAlertId ?? rt.id;
    if (seenIds.has(incId)) continue;
    seenIds.add(incId);

    list.push(
      applyOverride({
        id: incId,
        classification,
        category,
        severity,
        vehicleNumber: rt.plateNumber || "SITE-WIDE",
        gateId: rt.gateId,
        gateName: gate?.name ?? rt.gateName,
        cameraId: rt.cameraId,
        cameraName: cam?.name ?? rt.gateName,
        location: cam?.location ?? "Perimeter Gate",
        zone: cam?.zone ?? gate?.zone ?? "Main Compound",
        timestamp: rt.timestamp,
        assignedUser: status === "Open" ? "Unassigned" : "Chief Commander Davis",
        status,
        title: rt.title,
        description: rt.description,
        sourceKind:
          rt.sourceKind === "security_alert"
            ? "security_alert"
            : rt.sourceKind === "camera_alert"
              ? "camera_alert"
              : rt.sourceKind === "field_evidence"
                ? "field_evidence"
                : "realtime_rule",
        sourceId: rt.sourceAlertId,
      }),
    );
  }

  // Also include compliance / barrier hold signals cleanly if present
  for (const bg of barrierGates.filter(
    (g) => g.status === "HOLD_CLOSED" || g.status === "EMERGENCY_LOCKED",
  )) {
    const id = `INC-BAR-${bg.gateId}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    const cam = camMap.get(bg.cameraId);
    list.push(
      applyOverride({
        id,
        classification: "Operational Incidents",
        category: bg.status === "EMERGENCY_LOCKED" ? "Barrier Failure" : "Gate Congestion",
        severity: bg.status === "EMERGENCY_LOCKED" ? "Critical" : "High",
        vehicleNumber: "BARRIER-CTRL",
        gateId: bg.gateId,
        gateName: bg.name,
        cameraId: bg.cameraId,
        cameraName: cam?.name ?? bg.name,
        location: cam?.location ?? bg.name,
        zone: cam?.zone ?? "Perimeter",
        timestamp: bg.lastActionAt,
        assignedUser: bg.lastActionBy || "Chief Commander Davis",
        status: "Open",
        title: `${bg.name} Barrier ${bg.status}`,
        description: bg.lastAction || `Barrier state reported ${bg.status}.`,
        sourceKind: "realtime_rule",
      }),
    );
  }

  for (const cust of customIncidents) {
    if (!seenIds.has(cust.id)) {
      list.push(applyOverride(cust));
    }
  }

  return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

export interface IncidentHeatmapDayHourCell {
  day: string;
  hour: number;
  count: number;
  level: HeatmapIntensityLevel;
}

export interface IncidentHeatmapMatrixRow {
  rowLabel: string;
  subLabel?: string | undefined;
  counts: number[];
  levels: HeatmapIntensityLevel[];
  total: number;
}

export interface SocIncidentAnalytics {
  total: number;
  openCount: number;
  inProgressCount: number;
  resolvedCount: number;
  resolutionRatePercent: number;
  avgResolutionMinutes: number;
  byType: Array<{ name: string; count: number; classification: IncidentClassificationGroup }>;
  bySeverity: Array<{ severity: IncidentSeverity; count: number; fill: string }>;
  byGate: Array<{ gate: string; count: number; critical: number }>;
  byLocation: Array<{ location: string; count: number }>;
  // 4 Required Incident Heatmaps
  days: string[];
  heatmapDaysHours: IncidentHeatmapDayHourCell[];
  heatmapGateColumns: string[];
  heatmapGateVsIncident: IncidentHeatmapMatrixRow[];
  heatmapZoneColumns: string[];
  heatmapZoneVsIncident: IncidentHeatmapMatrixRow[];
  heatmapSeverityColumns: string[];
  heatmapSeverityMatrix: IncidentHeatmapMatrixRow[];
}

function toLevel(value: number, max: number): HeatmapIntensityLevel {
  if (value <= 0 || max <= 0) return 0;
  const r = value / max;
  if (r >= 0.75) return 4;
  if (r >= 0.5) return 3;
  if (r >= 0.25) return 2;
  return 1;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const SEVERITY_LIST: IncidentSeverity[] = ["Critical", "High", "Medium", "Low"];
const SEVERITY_COLORS: Record<IncidentSeverity, string> = {
  Critical: "#e11d48",
  High: "#f97316",
  Medium: "#eab308",
  Low: "#0ea5e9",
};

export function computeSocIncidentAnalytics(
  incidents: EnterpriseIncidentRecord[],
  gates: CommandCenterGateMetric[],
  timezone = "Asia/Kolkata",
): SocIncidentAnalytics {
  const openCount = incidents.filter((i) => i.status === "Open").length;
  const inProgressCount = incidents.filter((i) => i.status === "In Progress").length;
  const resolvedCount = incidents.filter((i) => i.status === "Resolved").length;
  const total = incidents.length;
  const resolutionRatePercent = total > 0 ? Math.round((resolvedCount / total) * 100) : 100;

  const resolvedDurations = incidents
    .filter((i) => i.status === "Resolved" && i.resolvedAt)
    .map((i) => {
      const diff = new Date(i.resolvedAt!).getTime() - new Date(i.timestamp).getTime();
      return diff > 0 ? Math.max(2, Math.round(diff / 60000)) : 12;
    });
  const avgResolutionMinutes =
    resolvedDurations.length > 0
      ? Math.round(resolvedDurations.reduce((a, b) => a + b, 0) / resolvedDurations.length)
      : 18;

  // Breakdowns
  const typeMap = new Map<string, { count: number; classification: IncidentClassificationGroup }>();
  const sevMap = new Map<IncidentSeverity, number>([
    ["Critical", 0],
    ["High", 0],
    ["Medium", 0],
    ["Low", 0],
  ]);
  const gateMap = new Map<string, { count: number; critical: number }>();
  const locMap = new Map<string, number>();

  for (const inc of incidents) {
    const prevT = typeMap.get(inc.category) ?? { count: 0, classification: inc.classification };
    prevT.count += 1;
    typeMap.set(inc.category, prevT);

    sevMap.set(inc.severity, (sevMap.get(inc.severity) ?? 0) + 1);

    const gKey = inc.gateName || inc.gateId || "Unassigned Gate";
    const prevG = gateMap.get(gKey) ?? { count: 0, critical: 0 };
    prevG.count += 1;
    if (inc.severity === "Critical") prevG.critical += 1;
    gateMap.set(gKey, prevG);

    const locKey = inc.zone || inc.location || "Main Perimeter";
    locMap.set(locKey, (locMap.get(locKey) ?? 0) + 1);
  }

  // Heatmap 1: Days vs Hours (Mon..Sun x 00..23)
  const dayHourCount = new Map<string, number>();
  let maxDayHour = 0;
  for (const inc of incidents) {
    const d = new Date(inc.timestamp);
    if (isNaN(d.getTime())) continue;
    let dayLabel = "Mon";
    let hour = 0;
    try {
      dayLabel = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "short" }).format(
        d,
      );
      const hPart = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        hour: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(d)
        .find((p) => p.type === "hour")?.value;
      hour = Number(hPart ?? d.getUTCHours()) % 24;
    } catch {
      hour = d.getUTCHours();
    }
    const key = `${dayLabel}::${hour}`;
    const next = (dayHourCount.get(key) ?? 0) + 1;
    dayHourCount.set(key, next);
    if (next > maxDayHour) maxDayHour = next;
  }

  const heatmapDaysHours: IncidentHeatmapDayHourCell[] = [];
  for (const day of WEEKDAYS) {
    for (let hour = 0; hour < 24; hour++) {
      const count = dayHourCount.get(`${day}::${hour}`) ?? 0;
      heatmapDaysHours.push({ day, hour, count, level: toLevel(count, maxDayHour) });
    }
  }

  // Classification Columns for Heatmaps 2 & 3
  const classificationCols: IncidentClassificationGroup[] = [
    "Security Incidents",
    "Operational Incidents",
    "Compliance Incidents",
    "Vehicle Incidents",
    "Custom Incidents",
  ];
  const heatmapGateColumns = ["Security", "Operational", "Compliance", "Vehicle", "Custom"];

  // Heatmap 2: Gate vs Incident Count
  const gateNames = Array.from(
    new Set([
      ...gates.map((g) => `${g.gateCode} · ${g.name}`),
      ...incidents.map((i) => i.gateName || i.gateId).filter(Boolean),
    ]),
  ).slice(0, 8);
  let maxGateCell = 0;
  const gateRawRows = gateNames.map((gName) => {
    const counts = classificationCols.map((cls) => {
      const c = incidents.filter(
        (i) =>
          (i.gateName === gName || `${i.gateId}` === gName || gName.includes(i.gateName)) &&
          i.classification === cls,
      ).length;
      if (c > maxGateCell) maxGateCell = c;
      return c;
    });
    return { gName, counts, total: counts.reduce((a, b) => a + b, 0) };
  });
  const heatmapGateVsIncident: IncidentHeatmapMatrixRow[] = gateRawRows.map((r) => ({
    rowLabel: r.gName,
    counts: r.counts,
    levels: r.counts.map((c) => toLevel(c, maxGateCell)),
    total: r.total,
  }));

  // Heatmap 3: Zone vs Incident Count
  const zoneNames = Array.from(
    new Set([...gates.map((g) => g.zone), ...incidents.map((i) => i.zone).filter(Boolean)]),
  ).slice(0, 8);
  let maxZoneCell = 0;
  const zoneRawRows = zoneNames.map((zone) => {
    const counts = classificationCols.map((cls) => {
      const c = incidents.filter((i) => i.zone === zone && i.classification === cls).length;
      if (c > maxZoneCell) maxZoneCell = c;
      return c;
    });
    return { zone, counts, total: counts.reduce((a, b) => a + b, 0) };
  });
  const heatmapZoneVsIncident: IncidentHeatmapMatrixRow[] = zoneRawRows.map((r) => ({
    rowLabel: r.zone,
    counts: r.counts,
    levels: r.counts.map((c) => toLevel(c, maxZoneCell)),
    total: r.total,
  }));

  // Heatmap 4: Incident Severity Heatmap (Gate/Perimeter vs Severity Critical/High/Medium/Low)
  const heatmapSeverityColumns = [...SEVERITY_LIST];
  let maxSevCell = 0;
  const sevRawRows = gateNames.map((gName) => {
    const counts = SEVERITY_LIST.map((sev) => {
      const c = incidents.filter(
        (i) => (i.gateName === gName || gName.includes(i.gateName)) && i.severity === sev,
      ).length;
      if (c > maxSevCell) maxSevCell = c;
      return c;
    });
    return { gName, counts, total: counts.reduce((a, b) => a + b, 0) };
  });
  const heatmapSeverityMatrix: IncidentHeatmapMatrixRow[] = sevRawRows.map((r) => ({
    rowLabel: r.gName,
    counts: r.counts,
    levels: r.counts.map((c) => toLevel(c, maxSevCell)),
    total: r.total,
  }));

  return {
    total,
    openCount,
    inProgressCount,
    resolvedCount,
    resolutionRatePercent,
    avgResolutionMinutes,
    byType: Array.from(typeMap.entries())
      .map(([name, val]) => ({ name, count: val.count, classification: val.classification }))
      .sort((a, b) => b.count - a.count),
    bySeverity: SEVERITY_LIST.map((severity) => ({
      severity,
      count: sevMap.get(severity) ?? 0,
      fill: SEVERITY_COLORS[severity],
    })),
    byGate: Array.from(gateMap.entries())
      .map(([gate, val]) => ({ gate, count: val.count, critical: val.critical }))
      .sort((a, b) => b.count - a.count),
    byLocation: Array.from(locMap.entries())
      .map(([location, count]) => ({ location, count }))
      .sort((a, b) => b.count - a.count),
    days: [...WEEKDAYS],
    heatmapDaysHours,
    heatmapGateColumns,
    heatmapGateVsIncident,
    heatmapZoneColumns: heatmapGateColumns,
    heatmapZoneVsIncident,
    heatmapSeverityColumns,
    heatmapSeverityMatrix,
  };
}

// ============================================================================
// 4. Video Analytics Engine
// ============================================================================

export interface SocVideoAnalytics {
  totalVideos: number;
  totalImages: number;
  syncedCount: number;
  byCamera: Array<{ camera: string; videos: number; images: number; total: number }>;
  byVehicle: Array<{ vehicle: string; videos: number; images: number; total: number }>;
  byIncident: Array<{ category: string; count: number }>;
  cameraUtilization: Array<{
    cameraId: string;
    name: string;
    status: string;
    isRecording: boolean;
    utilizationPercent: number;
    fps: number;
    uptimePercent: number;
  }>;
  avgUtilizationPercent: number;
}

export function computeSocVideoAnalytics(params: {
  evidenceList: VideoEvidenceRecord[];
  cameras: CameraRecord[];
  healthById: Record<string, CameraHealthMetrics>;
  recordingCameraIds: Record<string, boolean>;
}): SocVideoAnalytics {
  const { evidenceList, cameras, healthById, recordingCameraIds } = params;

  const totalVideos = evidenceList.filter((e) => e.mediaType !== "image").length;
  const totalImages = evidenceList.filter((e) => e.mediaType === "image").length;
  const syncedCount = evidenceList.filter((e) => e.syncStatus === "SYNCED").length;

  const camMap = new Map<string, { videos: number; images: number }>();
  const vehMap = new Map<string, { videos: number; images: number }>();
  const incMap = new Map<string, number>();

  for (const ev of evidenceList) {
    const camKey = ev.cameraName || ev.cameraId || "Mobile Field";
    const cPrev = camMap.get(camKey) ?? { videos: 0, images: 0 };
    if (ev.mediaType === "image") cPrev.images += 1;
    else cPrev.videos += 1;
    camMap.set(camKey, cPrev);

    const vKey =
      ev.vehicleNumber && ev.vehicleNumber !== "UNSPECIFIED" ? ev.vehicleNumber : "Untagged";
    const vPrev = vehMap.get(vKey) ?? { videos: 0, images: 0 };
    if (ev.mediaType === "image") vPrev.images += 1;
    else vPrev.videos += 1;
    vehMap.set(vKey, vPrev);

    incMap.set(ev.incidentCategory, (incMap.get(ev.incidentCategory) ?? 0) + 1);
  }

  const cameraUtilization = cameras.map((cam) => {
    const h = healthById[cam.id];
    const isRecording = Boolean(recordingCameraIds[cam.cameraId] ?? cam.enabled);
    const uptime = h?.uptimePercent ?? (cam.status === "ONLINE" ? 99.4 : 68);
    const utilizationPercent = cam.enabled
      ? Math.min(100, Math.round(uptime * (isRecording ? 0.96 : 0.65)))
      : 0;
    return {
      cameraId: cam.cameraId,
      name: cam.name,
      status: h?.status ?? cam.status,
      isRecording,
      utilizationPercent,
      fps: h?.currentFps ?? cam.fps,
      uptimePercent: Math.round(uptime),
    };
  });

  const avgUtilizationPercent =
    cameraUtilization.length > 0
      ? Math.round(
          cameraUtilization.reduce((sum, c) => sum + c.utilizationPercent, 0) /
            cameraUtilization.length,
        )
      : 0;

  return {
    totalVideos,
    totalImages,
    syncedCount,
    byCamera: Array.from(camMap.entries())
      .map(([camera, val]) => ({ camera, ...val, total: val.videos + val.images }))
      .sort((a, b) => b.total - a.total),
    byVehicle: Array.from(vehMap.entries())
      .map(([vehicle, val]) => ({ vehicle, ...val, total: val.videos + val.images }))
      .sort((a, b) => b.total - a.total),
    byIncident: Array.from(incMap.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count),
    cameraUtilization,
    avgUtilizationPercent,
  };
}

// ============================================================================
// 5. Chronological SOC Timeline / Audit Log
// ============================================================================

export type TimelineEventType =
  | "Vehicle Entry"
  | "Vehicle Exit"
  | "Security Checks"
  | "ANPR Events"
  | "Video Captures"
  | "Incident Creation"
  | "Incident Resolution"
  | "Gate Actions";

export const TIMELINE_EVENT_TYPES: TimelineEventType[] = [
  "Vehicle Entry",
  "Vehicle Exit",
  "Security Checks",
  "ANPR Events",
  "Video Captures",
  "Incident Creation",
  "Incident Resolution",
  "Gate Actions",
];

export interface UnifiedTimelineEvent {
  id: string;
  eventType: TimelineEventType;
  timestamp: string;
  vehicleNumber: string;
  gateName: string;
  cameraId: string;
  severity: "Critical" | "High" | "Medium" | "Low" | "Info";
  actor: string;
  title: string;
  details: string;
  linkedIncidentId?: string | undefined;
}

export function buildUnifiedSocTimeline(params: {
  visits: VehicleMovementRecord[];
  detections: DetectionRecord[];
  evidenceList: VideoEvidenceRecord[];
  incidents: EnterpriseIncidentRecord[];
  auditLogs: SecurityAuditLog[];
}): UnifiedTimelineEvent[] {
  const { visits, detections, evidenceList, incidents, auditLogs } = params;
  const events: UnifiedTimelineEvent[] = [];

  for (const v of visits) {
    events.push({
      id: `TL-IN-${v.id}`,
      eventType: "Vehicle Entry",
      timestamp: v.entryTimestamp,
      vehicleNumber: v.plateNumber,
      gateName: v.entryCameraName,
      cameraId: v.entryCameraId,
      severity: v.barrierAction === "HELD" ? "High" : "Info",
      actor: "ANPR Automated Lane",
      title: `Vehicle Entry · ${v.plateNumber}`,
      details: `${v.vehicleType} (${v.vehicleCategory}) entered via ${v.entryCameraName} · Barrier ${v.barrierAction}`,
    });

    if (v.exitTimestamp) {
      events.push({
        id: `TL-OUT-${v.id}`,
        eventType: "Vehicle Exit",
        timestamp: v.exitTimestamp,
        vehicleNumber: v.plateNumber,
        gateName: v.exitCameraName || v.entryCameraName,
        cameraId: v.exitCameraId || v.entryCameraId,
        severity: v.missingEntry ? "High" : "Info",
        actor: "ANPR Exit Sensor",
        title: `Vehicle Exit · ${v.plateNumber}`,
        details: `Departed ${v.exitCameraName || "Exit Gate"} · Stay duration ${v.durationFormatted || "--"}`,
      });
    }
  }

  for (const d of detections.filter((x) => !x.isDuplicateSuppressed).slice(0, 60)) {
    const isSecurityCheck =
      d.verificationStatus === "manual_verification_required" ||
      d.verificationStatus === "review_recommended";

    events.push({
      id: `TL-DET-${d.id}`,
      eventType: isSecurityCheck ? "Security Checks" : "ANPR Events",
      timestamp: d.detectionTimestamp,
      vehicleNumber: d.plateNumber,
      gateName: d.cameraName,
      cameraId: d.cameraId,
      severity: d.verificationStatus === "manual_verification_required" ? "High" : "Info",
      actor: "OCR Engine",
      title: isSecurityCheck
        ? `Security Verification (${d.confidence}%) · ${d.plateNumber}`
        : `ANPR Plate Captured (${d.confidence}%) · ${d.plateNumber}`,
      details: `${d.cameraLocation} · Status: ${d.verificationStatus.replace(/_/g, " ")}`,
    });
  }

  for (const ev of evidenceList) {
    events.push({
      id: `TL-VID-${ev.id}`,
      eventType: "Video Captures",
      timestamp: ev.capturedAt,
      vehicleNumber: ev.vehicleNumber || "UNSPECIFIED",
      gateName: ev.gateName,
      cameraId: ev.cameraId,
      severity:
        ev.incidentCategory === "Accident" || ev.incidentCategory === "Security Incident"
          ? "High"
          : "Low",
      actor: ev.operatorName,
      title: `${ev.mediaType === "image" ? "Photo" : "Video"} Captured · ${ev.title}`,
      details: `${ev.incidentCategory} at ${ev.gateName} · ${ev.incidentRemarks || ev.notes || "Synced"}`,
    });
  }

  for (const inc of incidents) {
    events.push({
      id: `TL-INC-${inc.id}`,
      eventType: "Incident Creation",
      timestamp: inc.timestamp,
      vehicleNumber: inc.vehicleNumber,
      gateName: inc.gateName,
      cameraId: inc.cameraId,
      severity: inc.severity,
      actor: inc.assignedUser === "Unassigned" ? "Rule Engine" : inc.assignedUser,
      title: `[${inc.category}] ${inc.title}`,
      details: inc.description,
      linkedIncidentId: inc.id,
    });

    if (inc.status === "Resolved" && inc.resolvedAt) {
      events.push({
        id: `TL-INCRES-${inc.id}`,
        eventType: "Incident Resolution",
        timestamp: inc.resolvedAt,
        vehicleNumber: inc.vehicleNumber,
        gateName: inc.gateName,
        cameraId: inc.cameraId,
        severity: "Low",
        actor: inc.assignedUser,
        title: `Incident Resolved · ${inc.id}`,
        details: inc.resolutionNotes || `Resolved ${inc.category} incident.`,
        linkedIncidentId: inc.id,
      });
    }
  }

  for (const aud of auditLogs) {
    const isGateAction =
      aud.action.includes("BARRIER") || aud.action.includes("GATE") || aud.targetType === "gate";
    const isSecurityCheck = aud.action.includes("ALERT") || aud.action.includes("BLACKLIST");
    events.push({
      id: `TL-AUD-${aud.id}`,
      eventType: isGateAction
        ? "Gate Actions"
        : isSecurityCheck
          ? "Security Checks"
          : "Gate Actions",
      timestamp: aud.timestamp,
      vehicleNumber: aud.targetId || "SYSTEM",
      gateName: aud.targetType === "gate" ? aud.targetId : "Command Console",
      cameraId: "CAM-01",
      severity: aud.action.includes("EMERGENCY") ? "High" : "Info",
      actor: aud.operatorName,
      title: aud.summary,
      details: `${aud.action} · Target: ${aud.targetType} (${aud.targetId})`,
    });
  }

  return events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

// ============================================================================
// 6. Governance Rules & Policies Catalog
// ============================================================================

export type PolicySection =
  "Security Rules" | "Incident Rules" | "Operational Policies" | "Compliance Policies";

export type PolicyStatus = "Active" | "Draft" | "Review Required" | "Disabled";

export interface GovernancePolicyRule {
  id: string;
  section: PolicySection;
  subCategory: string;
  name: string;
  description: string;
  priority: IncidentSeverity;
  owner: string;
  lastUpdated: string;
  status: PolicyStatus;
}

export const DEFAULT_GOVERNANCE_POLICIES: GovernancePolicyRule[] = [
  {
    id: "POL-SEC-01",
    section: "Security Rules",
    subCategory: "Entry Rules",
    name: "Blacklist Zero-Tolerance Auto Barrier Hold",
    description:
      "Immediately lock entry barrier boom and raise Critical Security Incident whenever a matched plate hits ACTIVE Blacklist BOLO.",
    priority: "Critical",
    owner: "Chief Commander Davis",
    lastUpdated: "2026-12-01",
    status: "Active",
  },
  {
    id: "POL-SEC-02",
    section: "Security Rules",
    subCategory: "Exit Rules",
    name: "Unmatched Exit & Overnight Egress Verification",
    description:
      "Require gate supervisor PIN clearance when an outbound vehicle has no matched entry record within the current operational cycle.",
    priority: "High",
    owner: "Supervisor Meera Nair",
    lastUpdated: "2026-11-29",
    status: "Active",
  },
  {
    id: "POL-SEC-03",
    section: "Security Rules",
    subCategory: "Access Validation Rules",
    name: "Dual OCR Confidence Gate Threshold (>= 75%)",
    description:
      "Route ANPR detections below 75% confidence into Waiting queue for manual guard verification and photo capture.",
    priority: "High",
    owner: "Chief Commander Davis",
    lastUpdated: "2026-12-03",
    status: "Active",
  },
  {
    id: "POL-INC-01",
    section: "Incident Rules",
    subCategory: "Escalation Rules",
    name: "Unacknowledged Critical Incident 5-Minute Escalation",
    description:
      "Auto-escalate unacknowledged Critical Security or Accident incidents directly to Chief Commander and Duty Supervisor.",
    priority: "Critical",
    owner: "Supervisor Meera Nair",
    lastUpdated: "2026-12-02",
    status: "Active",
  },
  {
    id: "POL-INC-02",
    section: "Incident Rules",
    subCategory: "Resolution Rules",
    name: "Mandatory Evidence Sign-Off on Critical Closure",
    description:
      "Require resolution notes and linked photo/video attachment before marking Security or Vehicle Accident incidents Resolved.",
    priority: "Medium",
    owner: "Chief Commander Davis",
    lastUpdated: "2026-11-28",
    status: "Active",
  },
  {
    id: "POL-OPS-01",
    section: "Operational Policies",
    subCategory: "Queue Threshold Policies",
    name: "Gate Queue Congestion Diversion Threshold (>= 3 Vehicles)",
    description:
      "Trigger Gate Congestion alert and recommend lane diversion when waiting queue reaches 3 or more vehicles at any lane.",
    priority: "High",
    owner: "Operations Lead",
    lastUpdated: "2026-12-04",
    status: "Active",
  },
  {
    id: "POL-OPS-02",
    section: "Operational Policies",
    subCategory: "Waiting Time Policies",
    name: "Waiting Time at the Gate Under 10 Minutes",
    description:
      "From arrival to check-in. A Long Waiting Time incident is raised from 10 minutes on, and is critical from 15 minutes on.",
    priority: "Medium",
    owner: "Operations Lead",
    lastUpdated: "2026-12-04",
    status: "Active",
  },
  {
    id: "POL-CMP-01",
    section: "Compliance Policies",
    subCategory: "Permit Validation",
    name: "Expired & Revoked Site Permit Auto-Denial",
    description:
      "Block automated entry for vehicles carrying Expired, Revoked, or Suspended site permits and log Compliance Incident.",
    priority: "High",
    owner: "Compliance Officer",
    lastUpdated: "2026-11-30",
    status: "Active",
  },
  {
    id: "POL-CMP-02",
    section: "Compliance Policies",
    subCategory: "Insurance Validation",
    name: "Commercial Fleet Third-Party Insurance Audit",
    description:
      "Flag heavy and commercial carrier vehicles with missing or overdue insurance declaration during dock check-in.",
    priority: "Medium",
    owner: "Compliance Officer",
    lastUpdated: "2026-11-25",
    status: "Review Required",
  },
  {
    id: "POL-CMP-03",
    section: "Compliance Policies",
    subCategory: "License Validation",
    name: "Heavy Vehicle & Hazmat Driver License Verification",
    description:
      "Mandate field PWA driver license capture on heavy trucks and service tankers before boom release.",
    priority: "High",
    owner: "Supervisor Meera Nair",
    lastUpdated: "2026-12-01",
    status: "Active",
  },
];

// Suppress unused export warning for analytics helpers consumed in sub-components
export type _AnalyticsDepsCheck = OperationalAnalyticsReportData;
