// ============================================================================
// Enterprise Security Intelligence Platform — Phase 5
// 8-Stage Incident Management Workflow Engine with Optimistic Concurrency
// (`version` conflict detection for TC-25), SLA Monitoring & Closure Approval
// (Section 29)
// ============================================================================

import type { AlertSeverityLevel } from "./mismatch-anomaly-engine";

export type IncidentWorkflowStage =
  | "alert_generated"
  | "verification"
  | "created"
  | "assigned"
  | "investigating"
  | "action_taken"
  | "resolved"
  | "closed";

export const INCIDENT_WORKFLOW_ORDER: readonly IncidentWorkflowStage[] = [
  "alert_generated",
  "verification",
  "created",
  "assigned",
  "investigating",
  "action_taken",
  "resolved",
  "closed",
] as const;

export interface IncidentAuditEntry {
  timestamp: string;
  actor: string;
  fromStage: IncidentWorkflowStage;
  toStage: IncidentWorkflowStage;
  action: string;
  remarks: string;
}

export interface ManagedIncidentRecord {
  id: string;
  incidentCode: string;
  category: string;
  title: string;
  description: string;
  locationId: string;
  locationName: string;
  severity: AlertSeverityLevel;
  stage: IncidentWorkflowStage;
  assignedOfficer: string | null;
  vehiclePlate: string | null;
  visitorName: string | null;
  sourceAlertId: string | null;
  evidenceMediaIds: string[];
  slaAckDueAt: string;
  slaResolveDueAt: string;
  acknowledgedAt: string | null;
  actionsTaken: string[];
  remarks: string;
  resolvedBy: string | null;
  resolvedAt: string | null;
  closureApprovedBy: string | null;
  closureApprovedAt: string | null;
  /** Optimistic concurrency version: incremented on every update to prevent lost edits. */
  version: number;
  auditTrail: IncidentAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

const SLA_MINUTES_BY_SEVERITY: Record<AlertSeverityLevel, { ack: number; resolve: number }> = {
  Critical: { ack: 5, resolve: 30 },
  High: { ack: 15, resolve: 120 },
  Medium: { ack: 30, resolve: 240 },
  Low: { ack: 60, resolve: 480 },
  Informational: { ack: 120, resolve: 1440 },
};

export function createManagedIncident(params: {
  category: string;
  title: string;
  description: string;
  locationId: string;
  locationName: string;
  severity: AlertSeverityLevel;
  actorName: string;
  vehiclePlate?: string | null;
  visitorName?: string | null;
  sourceAlertId?: string | null;
  evidenceMediaIds?: string[];
  nowIso?: string;
}): ManagedIncidentRecord {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();
  const sla = SLA_MINUTES_BY_SEVERITY[params.severity];
  const code = `INC-${nowIso.slice(0, 10).replace(/-/g, "")}-${Math.floor(1000 + Math.random() * 9000)}`;

  return {
    id: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    incidentCode: code,
    category: params.category,
    title: params.title,
    description: params.description,
    locationId: params.locationId,
    locationName: params.locationName,
    severity: params.severity,
    stage: "created",
    assignedOfficer: null,
    vehiclePlate: params.vehiclePlate ?? null,
    visitorName: params.visitorName ?? null,
    sourceAlertId: params.sourceAlertId ?? null,
    evidenceMediaIds: params.evidenceMediaIds ?? [],
    slaAckDueAt: new Date(nowMs + sla.ack * 60_000).toISOString(),
    slaResolveDueAt: new Date(nowMs + sla.resolve * 60_000).toISOString(),
    acknowledgedAt: null,
    actionsTaken: [],
    remarks: "",
    resolvedBy: null,
    resolvedAt: null,
    closureApprovedBy: null,
    closureApprovedAt: null,
    version: 1,
    auditTrail: [
      {
        timestamp: nowIso,
        actor: params.actorName,
        fromStage: "verification",
        toStage: "created",
        action: "Incident Created",
        remarks: params.description,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export type IncidentUpdateResult =
  | { ok: true; incident: ManagedIncidentRecord }
  | {
      ok: false;
      conflict: boolean;
      error: string;
      latestServerRecord?: ManagedIncidentRecord;
    };

/**
 * Transitions an incident with strict optimistic concurrency (`expectedVersion`)
 * and closure-approval governance (High/Critical closures require Supervisor/Admin).
 */
export function updateManagedIncidentWithLock(
  currentOnServer: ManagedIncidentRecord,
  expectedVersion: number,
  patch: {
    nextStage?: IncidentWorkflowStage;
    assignedOfficer?: string;
    actionTaken?: string;
    remarks?: string;
    attachEvidenceId?: string;
    actorName: string;
    actorRole: "admin" | "security_supervisor" | "security_operator" | "client";
  },
  nowIso = new Date().toISOString(),
): IncidentUpdateResult {
  // TC-25: Concurrent operator update detection
  if (currentOnServer.version !== expectedVersion) {
    return {
      ok: false,
      conflict: true,
      error: `Version conflict: incident ${currentOnServer.incidentCode} was updated by another operator (expected v${expectedVersion}, current v${currentOnServer.version}). Refresh and review before saving.`,
      latestServerRecord: currentOnServer,
    };
  }

  const nextStage = patch.nextStage ?? currentOnServer.stage;

  // Enforce closure approval governance
  if (
    nextStage === "closed" &&
    (currentOnServer.severity === "Critical" || currentOnServer.severity === "High") &&
    patch.actorRole !== "admin" &&
    patch.actorRole !== "security_supervisor"
  ) {
    return {
      ok: false,
      conflict: false,
      error: "High and Critical incidents require Supervisor or Admin approval before closure.",
    };
  }

  if (nextStage === "closed" && currentOnServer.stage !== "resolved") {
    return {
      ok: false,
      conflict: false,
      error: "Incident must be Resolved before Closure Approval.",
    };
  }

  const nextActions = patch.actionTaken?.trim()
    ? [...currentOnServer.actionsTaken, `${patch.actorName}: ${patch.actionTaken.trim()}`]
    : currentOnServer.actionsTaken;

  const nextEvidence =
    patch.attachEvidenceId && !currentOnServer.evidenceMediaIds.includes(patch.attachEvidenceId)
      ? [...currentOnServer.evidenceMediaIds, patch.attachEvidenceId]
      : currentOnServer.evidenceMediaIds;

  const auditEntry: IncidentAuditEntry = {
    timestamp: nowIso,
    actor: patch.actorName,
    fromStage: currentOnServer.stage,
    toStage: nextStage,
    action: patch.actionTaken?.trim() || `Stage -> ${nextStage}`,
    remarks: patch.remarks?.trim() || "",
  };

  const updated: ManagedIncidentRecord = {
    ...currentOnServer,
    stage: nextStage,
    assignedOfficer: patch.assignedOfficer ?? currentOnServer.assignedOfficer,
    acknowledgedAt:
      currentOnServer.acknowledgedAt ??
      (nextStage !== "alert_generated" && nextStage !== "created" ? nowIso : null),
    actionsTaken: nextActions,
    remarks: patch.remarks !== undefined ? patch.remarks : currentOnServer.remarks,
    evidenceMediaIds: nextEvidence,
    resolvedBy: nextStage === "resolved" ? patch.actorName : currentOnServer.resolvedBy,
    resolvedAt: nextStage === "resolved" ? nowIso : currentOnServer.resolvedAt,
    closureApprovedBy: nextStage === "closed" ? patch.actorName : currentOnServer.closureApprovedBy,
    closureApprovedAt: nextStage === "closed" ? nowIso : currentOnServer.closureApprovedAt,
    version: currentOnServer.version + 1,
    auditTrail: [auditEntry, ...currentOnServer.auditTrail],
    updatedAt: nowIso,
  };

  return { ok: true, incident: updated };
}

/**
 * Evaluates SLA status (acknowledgement & resolution timers) for an incident.
 */
export function evaluateIncidentSla(
  incident: ManagedIncidentRecord,
  nowMs = Date.now(),
): { ackBreached: boolean; resolveBreached: boolean; statusLabel: string } {
  if (incident.stage === "closed" || incident.stage === "resolved") {
    return { ackBreached: false, resolveBreached: false, statusLabel: "Met / Completed" };
  }
  const ackBreached = !incident.acknowledgedAt && nowMs > new Date(incident.slaAckDueAt).getTime();
  const resolveBreached = nowMs > new Date(incident.slaResolveDueAt).getTime();
  const statusLabel = resolveBreached
    ? "Resolution SLA Breached"
    : ackBreached
      ? "Ack SLA Breached"
      : "Within SLA";
  return { ackBreached, resolveBreached, statusLabel };
}
