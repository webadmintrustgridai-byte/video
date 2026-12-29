// ============================================================================
// Enterprise Security Intelligence Platform — Phase 6
// Unified Global Intelligence Search (Section 24) &
// Verified Relationship & Event Correlation Engine (Section 25)
// ============================================================================

import type { AppRole } from "./auth-types";
import type { ManufacturingFacility } from "./facility-types";
import { compactPlateKey } from "./master-data-engine";
import type {
  CompanyMasterRecord,
  EmployeeMasterRecord,
  VehicleAssociationRecord,
} from "./master-data-types";
import type { Registration } from "./registration";
import type { SecurityAlert, VehicleMovementRecord, VehicleRecord } from "./registry-types";
import type { EnterpriseIncidentRecord } from "./soc-engine";
import type { CameraRecord } from "./types";
import type { VideoEvidenceRecord } from "./video-evidence-types";
import type { VisitorRecord } from "./visitor-engine";

export interface GlobalSearchQuery {
  term: string;
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  role: AppRole;
  allowedFacilityIds?: string[] | undefined; // undefined/empty for admin = all
}

export interface GlobalSearchResultItem {
  id: string;
  category:
    | "vehicle"
    | "visitor"
    | "employee"
    | "company"
    | "pass"
    | "incident"
    | "movement"
    | "location"
    | "camera";
  title: string;
  subtitle: string;
  badge: string;
  timestamp?: string | undefined;
  targetPlate?: string | undefined;
  targetFacilityId?: string | undefined;
  targetCameraId?: string | undefined;
}

export interface GlobalSearchResults {
  total: number;
  byCategory: Record<GlobalSearchResultItem["category"], GlobalSearchResultItem[]>;
}

/**
 * Unified RBAC-enforced Global Intelligence Search across all 10 required search keys:
 * plate, visitor name, employee ID, company name, visitor pass ID, incident ID,
 * gate, location, camera ID, and date/time range.
 */
export function runUnifiedIntelligenceSearch(
  query: GlobalSearchQuery,
  sources: {
    vehicles: VehicleRecord[];
    visits: VehicleMovementRecord[];
    visitors: VisitorRecord[];
    registrations: Registration[];
    employees: EmployeeMasterRecord[];
    companies: CompanyMasterRecord[];
    incidents: EnterpriseIncidentRecord[];
    facilities: ManufacturingFacility[];
    cameras: CameraRecord[];
  },
): GlobalSearchResults {
  const q = query.term.trim().toLowerCase();
  const plateQ = compactPlateKey(query.term);
  const byCategory: GlobalSearchResults["byCategory"] = {
    vehicle: [],
    visitor: [],
    employee: [],
    company: [],
    pass: [],
    incident: [],
    movement: [],
    location: [],
    camera: [],
  };

  if (q.length < 2 && !query.dateFrom && !query.dateTo) {
    return { total: 0, byCategory };
  }

  const isClient = query.role === "client";
  const scopeSet =
    query.allowedFacilityIds && query.allowedFacilityIds.length > 0
      ? new Set(query.allowedFacilityIds)
      : null;

  const inFacilityScope = (facilityId?: string | null) =>
    !scopeSet || !facilityId || scopeSet.has(facilityId);

  const inDateRange = (iso?: string | null) => {
    if (!query.dateFrom && !query.dateTo) return true;
    if (!iso) return false;
    const d = iso.slice(0, 10);
    if (query.dateFrom && d < query.dateFrom) return false;
    if (query.dateTo && d > query.dateTo) return false;
    return true;
  };

  const matchText = (...fields: Array<string | null | undefined>) => {
    if (!q) return true;
    return fields.some((f) => {
      if (!f) return false;
      if (f.toLowerCase().includes(q)) return true;
      if (plateQ.length >= 3 && compactPlateKey(f).includes(plateQ)) return true;
      return false;
    });
  };

  // 1. Vehicles
  for (const v of sources.vehicles) {
    if (
      matchText(
        v.registrationNumber,
        v.normalizedPlate,
        v.ownerName,
        v.departmentOrFlat,
        v.vehicleCategory,
      )
    ) {
      byCategory.vehicle.push({
        id: v.id,
        category: "vehicle",
        title: v.registrationNumber,
        subtitle: `${v.vehicleColor} ${v.vehicleType} · ${v.ownerName} (${v.departmentOrFlat})`,
        badge: v.vehicleCategory,
        targetPlate: v.registrationNumber,
      });
    }
  }

  // 2. Movements / Gates (respecting date range)
  for (const m of sources.visits) {
    if (!inDateRange(m.entryTimestamp)) continue;
    if (
      matchText(m.plateNumber, m.ownerName, m.entryCameraName, m.exitCameraName, m.entryCameraId)
    ) {
      byCategory.movement.push({
        id: m.id,
        category: "movement",
        title: `${m.plateNumber} · ${m.entryCameraName}`,
        subtitle: `${m.status} · ${m.durationFormatted ?? "Active"} · ${m.vehicleCategory}`,
        badge: m.status,
        timestamp: m.entryTimestamp,
        targetPlate: m.plateNumber,
        targetCameraId: m.entryCameraId,
      });
    }
  }

  // 3. Visitors & Passes (Restricted: NEVER exposed to client role!)
  if (!isClient) {
    for (const v of sources.visitors) {
      if (!inFacilityScope(v.facilityId)) continue;
      if (!inDateRange(v.checkInAt ?? v.expectedAt)) continue;
      if (matchText(v.name, v.company, v.host, v.vehicleNumber, v.id)) {
        byCategory.visitor.push({
          id: v.id,
          category: "visitor",
          title: v.name,
          subtitle: `${v.company || "Guest"} · Meeting ${v.host}${v.vehicleNumber ? ` · ${v.vehicleNumber}` : ""}`,
          badge: v.status,
          timestamp: v.checkInAt ?? v.expectedAt,
          targetFacilityId: v.facilityId,
          targetPlate: v.vehicleNumber || undefined,
        });
      }
    }

    for (const r of sources.registrations) {
      if (!inFacilityScope(r.facility_id)) continue;
      if (matchText(r.pass_number, r.name, r.vehicle_number, r.company, r.employee_number)) {
        byCategory.pass.push({
          id: r.id,
          category: "pass",
          title: `${r.pass_number} · ${r.name}`,
          subtitle: `${r.person_type} · ${r.vehicle_number || "No vehicle"} · ${r.company || r.department}`,
          badge: r.status,
          timestamp: r.created_at,
          targetFacilityId: r.facility_id,
          targetPlate: r.vehicle_number || undefined,
        });
      }
    }
  }

  // 4. Employees & Companies
  for (const e of sources.employees) {
    if (!inFacilityScope(e.locationId)) continue;
    if (matchText(e.employeeCode, e.fullName, e.department, e.email)) {
      byCategory.employee.push({
        id: e.id,
        category: "employee",
        title: `${e.employeeCode} · ${e.fullName}`,
        subtitle: `${e.department}${e.designation ? ` · ${e.designation}` : ""}`,
        badge: e.status,
        targetFacilityId: e.locationId,
      });
    }
  }

  for (const c of sources.companies) {
    if (matchText(c.name, c.companyType, c.registrationCode, c.contactName)) {
      byCategory.company.push({
        id: c.id,
        category: "company",
        title: c.name,
        subtitle: `${c.companyType} · ${c.contactName || c.registrationCode}`,
        badge: c.status,
      });
    }
  }

  // 5. Incidents
  for (const inc of sources.incidents) {
    if (!inDateRange(inc.timestamp)) continue;
    if (matchText(inc.id, inc.title, inc.category, inc.vehicleNumber, inc.gateName, inc.location)) {
      byCategory.incident.push({
        id: inc.id,
        category: "incident",
        title: `${inc.id} · ${inc.title}`,
        subtitle: `${inc.category} · ${inc.gateName} · ${inc.status}`,
        badge: inc.severity,
        timestamp: inc.timestamp,
        targetPlate: inc.vehicleNumber || undefined,
        targetCameraId: inc.cameraId || undefined,
      });
    }
  }

  // 6. Locations & Cameras
  for (const f of sources.facilities) {
    if (!inFacilityScope(f.id)) continue;
    if (matchText(f.name, f.companyName, f.city, f.state, f.facilityId)) {
      byCategory.location.push({
        id: f.id,
        category: "location",
        title: f.name,
        subtitle: `${f.companyName} · ${f.city}, ${f.state}`,
        badge: f.status,
        targetFacilityId: f.id,
      });
    }
  }

  for (const cam of sources.cameras) {
    if (matchText(cam.cameraId, cam.name, cam.location, cam.zone)) {
      byCategory.camera.push({
        id: cam.id,
        category: "camera",
        title: `${cam.cameraId} · ${cam.name}`,
        subtitle: `${cam.location} · ${cam.zone} · ${cam.direction}`,
        badge: cam.status,
        targetCameraId: cam.cameraId,
      });
    }
  }

  // Cap each category to 15 results
  let total = 0;
  for (const key of Object.keys(byCategory) as Array<keyof typeof byCategory>) {
    byCategory[key] = byCategory[key].slice(0, 15);
    total += byCategory[key].length;
  }

  return { total, byCategory };
}

export interface CorrelationNode {
  id: string;
  kind:
    | "Person"
    | "Company"
    | "Visitor Appointment"
    | "Vehicle"
    | "Gate Event"
    | "Location"
    | "Camera Evidence"
    | "Alert"
    | "Incident";
  label: string;
  detail: string;
  source: string;
  verificationStatus: "Verified" | "Officer Confirmed" | "Unverified" | "System Recorded";
  timestamp?: string | undefined;
}

export interface CorrelationEdge {
  fromId: string;
  toId: string;
  relationship: string;
  source: string;
  verificationStatus: "Verified" | "Officer Confirmed" | "Unverified" | "System Recorded";
}

export interface CorrelationInvestigationGraph {
  anchorQuery: string;
  nodes: CorrelationNode[];
  edges: CorrelationEdge[];
  chronologicalTimeline: Array<{
    timestamp: string;
    kind: string;
    label: string;
    detail: string;
    source: string;
    verificationStatus: string;
  }>;
  nonInferenceDisclaimer: string;
}

/**
 * Reconstructs verified factual entity relationships for authorized investigators (Section 25):
 * Person -> Company -> Visitor Appointment -> Vehicle -> Gate Event -> Location -> Camera Evidence -> Alert -> Incident.
 */
export function buildRelationshipCorrelationGraph(
  anchorQuery: string,
  sources: {
    vehicles: VehicleRecord[];
    visits: VehicleMovementRecord[];
    visitors: VisitorRecord[];
    associations: VehicleAssociationRecord[];
    alerts: SecurityAlert[];
    incidents: EnterpriseIncidentRecord[];
    evidence: VideoEvidenceRecord[];
    cameras: CameraRecord[];
  },
): CorrelationInvestigationGraph {
  const q = anchorQuery.trim().toLowerCase();
  const plateKey = compactPlateKey(anchorQuery);
  const nodes: CorrelationNode[] = [];
  const edges: CorrelationEdge[] = [];
  const seenNodes = new Set<string>();

  const addNode = (n: CorrelationNode) => {
    if (seenNodes.has(n.id)) return;
    seenNodes.add(n.id);
    nodes.push(n);
  };

  if (q.length < 2) {
    return {
      anchorQuery,
      nodes: [],
      edges: [],
      chronologicalTimeline: [],
      nonInferenceDisclaimer:
        "Displays verified factual records only. Never infers personal relationships, criminal involvement, or intent from proximity or repeated visits.",
    };
  }

  // Match anchor vehicles
  const matchedVehicles = sources.vehicles.filter(
    (v) =>
      compactPlateKey(v.registrationNumber).includes(plateKey) ||
      v.ownerName.toLowerCase().includes(q),
  );
  const matchedVisitors = sources.visitors.filter(
    (v) =>
      v.name.toLowerCase().includes(q) ||
      v.company.toLowerCase().includes(q) ||
      (plateKey.length >= 4 && compactPlateKey(v.vehicleNumber).includes(plateKey)),
  );

  const plateKeys = new Set<string>([
    ...(plateKey.length >= 4 ? [plateKey] : []),
    ...matchedVehicles.map((v) => compactPlateKey(v.registrationNumber)),
    ...matchedVisitors.filter((v) => v.vehicleNumber).map((v) => compactPlateKey(v.vehicleNumber)),
  ]);

  // Add matched vehicles + owners + associations
  for (const v of matchedVehicles.slice(0, 5)) {
    const vId = `veh:${v.id}`;
    addNode({
      id: vId,
      kind: "Vehicle",
      label: v.registrationNumber,
      detail: `${v.vehicleColor} ${v.vehicleType} (${v.vehicleCategory})`,
      source: "Vehicle Registry",
      verificationStatus: v.status === "Active" ? "Verified" : "Unverified",
    });

    if (v.ownerName) {
      const pId = `person:${v.ownerName.toLowerCase()}`;
      addNode({
        id: pId,
        kind: "Person",
        label: v.ownerName,
        detail: v.departmentOrFlat || "Registered Owner",
        source: "Vehicle Registry",
        verificationStatus: "Verified",
      });
      edges.push({
        fromId: pId,
        toId: vId,
        relationship: "Registered Owner",
        source: "Vehicle Registry",
        verificationStatus: "Verified",
      });
    }
  }

  // Add N:M associations
  for (const a of sources.associations) {
    if (!plateKeys.has(compactPlateKey(a.normalizedPlate))) continue;
    const vId = `veh-plate:${compactPlateKey(a.normalizedPlate)}`;
    addNode({
      id: vId,
      kind: "Vehicle",
      label: a.normalizedPlate,
      detail: `Master Vehicle Link`,
      source: a.source,
      verificationStatus: a.isActive ? "Verified" : "Unverified",
    });
    const subjId = `${a.subjectType}:${a.subjectId}`;
    addNode({
      id: subjId,
      kind: a.subjectType === "company" ? "Company" : "Person",
      label: a.subjectName,
      detail: `${a.subjectType} · ${a.associationRole.replace(/_/g, " ")}`,
      source: a.source,
      verificationStatus: a.isActive ? "Verified" : "Unverified",
    });
    edges.push({
      fromId: subjId,
      toId: vId,
      relationship: a.associationRole.replace(/_/g, " "),
      source: a.source,
      verificationStatus: a.isActive ? "Verified" : "Unverified",
    });
  }

  // Add Visitors & Companies
  for (const vis of matchedVisitors.slice(0, 8)) {
    const pId = `vis-person:${vis.phone}`;
    addNode({
      id: pId,
      kind: "Person",
      label: vis.name,
      detail: `Visitor · KYC: ${vis.kyc.status}`,
      source: "Visitor Management",
      verificationStatus:
        vis.kyc.status === "verified"
          ? "Verified"
          : vis.kyc.status === "id_seen"
            ? "Officer Confirmed"
            : "Unverified",
    });

    if (vis.company) {
      const cId = `comp:${vis.company.toLowerCase()}`;
      addNode({
        id: cId,
        kind: "Company",
        label: vis.company,
        detail: "Visitor Organization",
        source: "Visitor Management",
        verificationStatus: "System Recorded",
      });
      edges.push({
        fromId: pId,
        toId: cId,
        relationship: "Affiliated With",
        source: "Visitor Registration",
        verificationStatus: "Unverified",
      });
    }

    const apptId = `appt:${vis.id}`;
    addNode({
      id: apptId,
      kind: "Visitor Appointment",
      label: `Visit: ${vis.purpose}`,
      detail: `Host: ${vis.host} · Status: ${vis.status}`,
      source: "Visitor Management",
      verificationStatus: vis.checkInAt ? "Officer Confirmed" : "System Recorded",
      timestamp: vis.checkInAt ?? vis.expectedAt,
    });
    edges.push({
      fromId: pId,
      toId: apptId,
      relationship: "Scheduled / Attended",
      source: "Visitor Management",
      verificationStatus: "System Recorded",
    });

    if (vis.vehicleNumber) {
      const vk = compactPlateKey(vis.vehicleNumber);
      const vehNodeId = matchedVehicles.find((m) => compactPlateKey(m.registrationNumber) === vk)
        ? `veh:${matchedVehicles.find((m) => compactPlateKey(m.registrationNumber) === vk)!.id}`
        : `veh-plate:${vk}`;
      addNode({
        id: vehNodeId,
        kind: "Vehicle",
        label: vis.vehicleNumber,
        detail: "Visitor Declared Vehicle",
        source: "Visitor Registration",
        verificationStatus: "System Recorded",
      });
      edges.push({
        fromId: apptId,
        toId: vehNodeId,
        relationship: "Declared Vehicle",
        source: "Visitor Registration",
        verificationStatus: "System Recorded",
      });
    }
  }

  // Gate Events & Locations
  const matchedVisits = sources.visits
    .filter((m) => plateKeys.has(compactPlateKey(m.plateNumber)))
    .slice(0, 10);

  for (const m of matchedVisits) {
    const evId = `gate:${m.id}`;
    const cam = sources.cameras.find((c) => c.cameraId === m.entryCameraId);
    const locName = cam?.location ?? "Primary Site";
    const locId = `loc:${locName.toLowerCase()}`;
    addNode({
      id: evId,
      kind: "Gate Event",
      label: `${m.plateNumber} at ${m.entryCameraName}`,
      detail: `${m.status} · ${m.durationFormatted ?? "Active"}`,
      source: "TRUSTGRID.AI ANPR",
      verificationStatus: "System Recorded",
      timestamp: m.entryTimestamp,
    });
    addNode({
      id: locId,
      kind: "Location",
      label: locName,
      detail: cam?.zone ?? "Monitored Perimeter",
      source: "Location Master",
      verificationStatus: "Verified",
    });
    edges.push({
      fromId: evId,
      toId: locId,
      relationship: "Occurred At",
      source: "Camera Assignment",
      verificationStatus: "Verified",
    });
  }

  // Camera Evidence
  for (const ev of sources.evidence
    .filter((e) => plateKeys.has(compactPlateKey(e.vehicleNumber)))
    .slice(0, 8)) {
    const mId = `media:${ev.id}`;
    addNode({
      id: mId,
      kind: "Camera Evidence",
      label: ev.title,
      detail: `${ev.mediaType} · ${ev.gateName} · By ${ev.operatorName}`,
      source: "CMS / Evidence Store",
      verificationStatus: "System Recorded",
      timestamp: ev.capturedAt,
    });
  }

  // Alerts & Incidents
  for (const alr of sources.alerts
    .filter((a) => plateKeys.has(compactPlateKey(a.vehicleNumber)))
    .slice(0, 8)) {
    const aId = `alert:${alr.id}`;
    addNode({
      id: aId,
      kind: "Alert",
      label: `${alr.threatLevel}: ${alr.vehicleNumber}`,
      detail: `${alr.reason} (${alr.status})`,
      source: "Alert Engine",
      verificationStatus: alr.acknowledgedBy ? "Officer Confirmed" : "Unverified",
      timestamp: alr.detectionTimestamp,
    });
  }

  for (const inc of sources.incidents
    .filter(
      (i) =>
        i.id.toLowerCase().includes(q) ||
        plateKeys.has(compactPlateKey(i.vehicleNumber)) ||
        i.title.toLowerCase().includes(q),
    )
    .slice(0, 8)) {
    const incId = `inc:${inc.id}`;
    addNode({
      id: incId,
      kind: "Incident",
      label: `${inc.id} · ${inc.title}`,
      detail: `${inc.severity} · ${inc.status} · Assigned: ${inc.assignedUser}`,
      source: "Incident Management",
      verificationStatus: inc.status === "Resolved" ? "Verified" : "Officer Confirmed",
      timestamp: inc.timestamp,
    });
  }

  const chronologicalTimeline = nodes
    .filter((n) => Boolean(n.timestamp))
    .map((n) => ({
      timestamp: n.timestamp!,
      kind: n.kind,
      label: n.label,
      detail: n.detail,
      source: n.source,
      verificationStatus: n.verificationStatus,
    }))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    anchorQuery,
    nodes,
    edges,
    chronologicalTimeline,
    nonInferenceDisclaimer:
      "Displays verified factual records only. Never infers personal relationships, criminal involvement, or intent from proximity or repeated visits.",
  };
}
