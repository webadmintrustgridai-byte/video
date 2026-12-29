// ============================================================================
// Enterprise Security Intelligence Platform — Phase 4
// Complete Visitor Lifecycle (8 Stages, 13 Visit Types), Configurable 5-Tier
// Approval Workflow, Live Queue Metrics, Decoupled Parking & Visitor 360°
// (Sections 6, 7, 8, 9, 10, 11)
// ============================================================================

import { compactPlateKey } from "./master-data-engine";
import { dateKeyInTimezone, formatMinutesHuman } from "./vehicle-intelligence-engine";
import type { VehicleMovementRecord } from "./registry-types";
import type { EnterpriseIncidentRecord } from "./soc-engine";
import { stayEnds, type VisitorRecord } from "./visitor-engine";

export type VisitorLifecycleStage =
  | "pre_registered"
  | "pending_approval"
  | "approved"
  | "arrived"
  | "verified"
  | "checked_in"
  | "in_progress"
  | "checked_out"
  | "closed"
  | "rejected"
  | "cancelled"
  | "rescheduled"
  | "no_show"
  | "revoked";

export type VisitCategoryType =
  | "scheduled"
  | "walk_in"
  | "repeat"
  | "group"
  | "vip"
  | "contractor"
  | "vendor"
  | "delivery"
  | "interview"
  | "multi_day"
  | "overnight"
  | "recurring";

export type ApprovalStageType =
  "host" | "security" | "department" | "restricted_area" | "high_security";

export type NotificationChannelType = "in_app" | "email" | "sms" | "whatsapp";

export interface ApprovalStepRecord {
  id: string;
  appointmentId: string;
  stageOrder: number;
  approvalType: ApprovalStageType;
  approverName: string;
  status: "pending" | "approved" | "rejected" | "revoked" | "expired";
  requestedAt: string;
  decidedAt: string | null;
  rejectionReason: string | null;
  notifiedChannels: NotificationChannelType[];
}

export interface VisitorAppointmentRecord {
  id: string;
  visitorId: string;
  visitorName: string;
  phone: string;
  email: string;
  organization: string;
  purpose: string;
  hostEmployee: string;
  visitingDepartment: string;
  locationId: string;
  locationName: string;
  appointmentType: VisitCategoryType;
  groupId: string | null;
  recurrenceRule: string | null; // e.g. "WEEKLY:MON,WED"
  expectedArrival: string;
  expectedDeparture: string;
  vehicleNumber: string;
  parkingRequired: boolean;
  idProofType: string;
  idVerificationStatus: "not_started" | "pending" | "id_seen" | "verified" | "rejected";
  emergencyContact: string;
  consentAcknowledged: boolean;
  consentAt: string;
  passCode: string;
  passExpiresAt: string;
  passRevokedAt: string | null;
  passRevocationReason: string | null;
  lifecycleStage: VisitorLifecycleStage;
  approvals: ApprovalStepRecord[];
  arrivedAt: string | null;
  verifiedAt: string | null;
  checkInAt: string | null;
  checkOutAt: string | null;
  cancelledReason: string | null;
  rescheduledFromId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ParkingSlotRecord {
  id: string;
  locationId: string;
  zoneName: string;
  slotCode: string; // e.g. "V-01", "VIP-01"
  slotType: "visitor" | "reserved" | "vip" | "ev" | "contractor" | "commercial";
  status: "available" | "occupied" | "reserved" | "maintenance";
  reservedFor: string | null;
}

export interface ParkingSessionRecord {
  id: string;
  locationId: string;
  slotId: string;
  slotCode: string;
  normalizedPlate: string;
  visitorId: string | null;
  visitorName: string | null;
  allocatedAt: string;
  occupiedAt: string;
  releasedAt: string | null;
  releaseReason:
    "vehicle_exit" | "visitor_checkout_confirmed" | "manual_release" | "reassigned" | null;
  isUnauthorized: boolean;
}

export interface VisitorQueueMetrics {
  expectedCount: number;
  upcomingCount: number;
  awaitingApprovalCount: number;
  waitingAtGateCount: number;
  checkedInCount: number;
  currentlyInsideCount: number;
  completedCount: number;
  overstayingCount: number;
  cancelledCount: number;
  noShowCount: number;
  avgWaitingMinutes: number;
  avgGateProcessingMinutes: number;
  avgAppointmentDelayMinutes: number;
  noShowRatePercent: number;
  queueAlertTriggered: boolean;
  queueAlertMessage: string | null;
}

export interface Visitor360ProfileData {
  visitorKey: string;
  name: string;
  maskedPhone: string;
  rawPhone: string;
  maskedEmail: string;
  organization: string;
  idProofSummary: string;
  firstVisitAt: string | null;
  mostRecentVisitAt: string | null;
  totalVisits: number;
  completedVisits: number;
  cancelledCount: number;
  noShowCount: number;
  overstayCount: number;
  rejectedCount: number;
  attendanceRatePercent: number;
  avgVisitDurationMinutes: number;
  avgVisitDurationFormatted: string;
  totalTimeOnPremisesMinutes: number;
  totalTimeOnPremisesFormatted: string;
  frequentLocations: Array<{ location: string; count: number }>;
  frequentDepartments: Array<{ department: string; count: number }>;
  hostInteractionHistory: Array<{ host: string; count: number; lastMet: string }>;
  associatedVehicles: string[];
  approvalHistory: ApprovalStepRecord[];
  incidents: EnterpriseIncidentRecord[];
  monthlyFrequency: Array<{ month: string; visits: number }>;
  yearlyFrequency: Array<{ year: string; visits: number }>;
  durationTrends: Array<{ date: string; durationMinutes: number }>;
  calendarHeatmap: Array<{ date: string; visits: number }>;
  timeline: Array<{ timestamp: string; kind: string; title: string; detail: string }>;
  /** Ethical analytics notice: frequency never triggers automatic suspicion scoring. */
  objectiveAnalysisNotice: string;
}

/**
 * Privacy masking helper (Section 7 & Section 36).
 */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "••••";
  return `${"•".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.indexOf("@");
  if (at <= 1) return trimmed ? "•••" : "";
  return `${trimmed[0]}***${trimmed.slice(at)}`;
}

/**
 * Generates required approval steps based on configurable site/visit rules (Section 8).
 */
export function buildApprovalWorkflow(params: {
  appointmentId: string;
  hostName: string;
  requiredStages: ApprovalStageType[];
  channels?: NotificationChannelType[];
  nowIso?: string;
}): ApprovalStepRecord[] {
  const now = params.nowIso ?? new Date().toISOString();
  const channels: NotificationChannelType[] = params.channels ?? ["in_app", "email"];
  return params.requiredStages.map((stage, idx) => ({
    id: `APR-${params.appointmentId}-${stage}-${idx + 1}`,
    appointmentId: params.appointmentId,
    stageOrder: idx + 1,
    approvalType: stage,
    approverName:
      stage === "host"
        ? params.hostName
        : stage === "security"
          ? "Site Security Supervisor"
          : stage === "department"
            ? "Department Head"
            : stage === "restricted_area"
              ? "Restricted Zone Custodian"
              : "SOC Commander (High Security)",
    status: "pending",
    requestedAt: now,
    decidedAt: null,
    rejectionReason: null,
    notifiedChannels: channels,
  }));
}

/**
 * Applies an approval, rejection, or revocation decision to an appointment step.
 */
export function decideApprovalStep(
  appointment: VisitorAppointmentRecord,
  stepId: string,
  decision: "approved" | "rejected" | "revoked",
  approverName: string,
  reason?: string,
  nowIso = new Date().toISOString(),
): { ok: true; appointment: VisitorAppointmentRecord } | { ok: false; error: string } {
  if ((decision === "rejected" || decision === "revoked") && !(reason ?? "").trim()) {
    return { ok: false, error: "A reason is required when rejecting or revoking an approval." };
  }
  const idx = appointment.approvals.findIndex((s) => s.id === stepId);
  if (idx < 0) return { ok: false, error: "Approval step not found." };

  const nextApprovals = appointment.approvals.map((step) =>
    step.id === stepId
      ? {
          ...step,
          status: decision,
          approverName: approverName || step.approverName,
          decidedAt: nowIso,
          rejectionReason: decision === "approved" ? null : (reason ?? "").trim(),
        }
      : step,
  );

  const anyRejected = nextApprovals.some((s) => s.status === "rejected");
  const anyRevoked = nextApprovals.some((s) => s.status === "revoked");
  const allApproved = nextApprovals.every((s) => s.status === "approved");

  let nextStage = appointment.lifecycleStage;
  let passRevokedAt = appointment.passRevokedAt;
  let passRevocationReason = appointment.passRevocationReason;

  if (anyRevoked) {
    nextStage = "revoked";
    passRevokedAt = nowIso;
    passRevocationReason = (reason ?? "").trim();
  } else if (anyRejected) {
    nextStage = "rejected";
    passRevokedAt = nowIso;
    passRevocationReason = (reason ?? "").trim();
  } else if (allApproved) {
    nextStage = "approved";
  } else {
    nextStage = "pending_approval";
  }

  return {
    ok: true,
    appointment: {
      ...appointment,
      approvals: nextApprovals,
      lifecycleStage: nextStage,
      passRevokedAt,
      passRevocationReason,
      updatedAt: nowIso,
    },
  };
}

/**
 * Validates whether a visitor appointment is eligible for gate check-in.
 * Enforces approval completion, non-revocation, pass expiry, and early-arrival notice.
 */
export function evaluateVisitorGateCheckIn(
  appointment: VisitorAppointmentRecord,
  nowIso = new Date().toISOString(),
  earlyToleranceMinutes = 30,
): {
  allowed: boolean;
  earlyArrivalMinutes: number;
  warning: string | null;
  blockReason: string | null;
} {
  const nowMs = new Date(nowIso).getTime();

  if (appointment.passRevokedAt || appointment.lifecycleStage === "revoked") {
    return {
      allowed: false,
      earlyArrivalMinutes: 0,
      warning: null,
      blockReason: `Pass revoked: ${appointment.passRevocationReason || "Approval revoked"}`,
    };
  }
  if (appointment.lifecycleStage === "rejected") {
    const rej = appointment.approvals.find((a) => a.status === "rejected");
    return {
      allowed: false,
      earlyArrivalMinutes: 0,
      warning: null,
      blockReason: `Approval rejected: ${rej?.rejectionReason || "Entry not approved"}`,
    };
  }
  if (appointment.lifecycleStage === "cancelled") {
    return {
      allowed: false,
      earlyArrivalMinutes: 0,
      warning: null,
      blockReason: `Appointment cancelled: ${appointment.cancelledReason || "Cancelled"}`,
    };
  }
  if (appointment.idVerificationStatus === "rejected") {
    return {
      allowed: false,
      earlyArrivalMinutes: 0,
      warning: null,
      blockReason: "Visitor ID verification was rejected. Re-verify ID before check-in.",
    };
  }
  const pendingSteps = appointment.approvals.filter((a) => a.status === "pending");
  if (pendingSteps.length > 0) {
    return {
      allowed: false,
      earlyArrivalMinutes: 0,
      warning: null,
      blockReason: `Pending required approval(s): ${pendingSteps.map((s) => s.approvalType).join(", ")}`,
    };
  }
  if (appointment.passExpiresAt && nowMs > new Date(appointment.passExpiresAt).getTime()) {
    return {
      allowed: false,
      earlyArrivalMinutes: 0,
      warning: null,
      blockReason: "Visitor pass has expired. Reschedule or issue a new temporary pass.",
    };
  }

  const expectedMs = new Date(appointment.expectedArrival).getTime();
  const earlyMins = Math.max(0, Math.round((expectedMs - nowMs) / 60000));
  const warning =
    earlyMins > earlyToleranceMinutes
      ? `Visitor arrived ${formatMinutesHuman(earlyMins)} before scheduled time (${new Date(appointment.expectedArrival).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}).`
      : null;

  return { allowed: true, earlyArrivalMinutes: earlyMins, warning, blockReason: null };
}

/**
 * Automatically flags appointments past expectedArrival + graceMinutes without arrival as no_show.
 */
export function markNoShowAppointments(
  appointments: VisitorAppointmentRecord[],
  graceMinutes = 60,
  nowIso = new Date().toISOString(),
): VisitorAppointmentRecord[] {
  const nowMs = new Date(nowIso).getTime();
  return appointments.map((a) => {
    if (
      (a.lifecycleStage === "approved" || a.lifecycleStage === "pre_registered") &&
      !a.arrivedAt &&
      !a.checkInAt &&
      nowMs > new Date(a.expectedArrival).getTime() + graceMinutes * 60_000
    ) {
      return { ...a, lifecycleStage: "no_show", updatedAt: nowIso };
    }
    return a;
  });
}

const TYPE_OF_VISIT: Partial<Record<NonNullable<VisitorRecord["visitorType"]>, VisitCategoryType>> =
  {
    VIP: "vip",
    Vendor: "vendor",
    "Vendor / Supplier Visit": "vendor",
    Delivery: "delivery",
    "Material Delivery": "delivery",
    Interview: "interview",
    "Interview candidate": "interview",
    "Contractor Visit": "contractor",
  };

/** A visit from the shared list, the one the Visitor app and the gate use, as an appointment. */
export function appointmentOfVisit(
  v: VisitorRecord,
  locationName: string,
): VisitorAppointmentRecord {
  const steps = v.extra?.approvals ?? [];
  const answer = { waiting: "pending", approved: "approved", refused: "rejected" } as const;
  const refused = steps.some((s) => s.status === "refused");
  const lifecycleStage: VisitorLifecycleStage =
    v.status === "inside"
      ? "in_progress"
      : v.status === "left"
        ? "closed"
        : v.status === "denied"
          ? v.deniedReason === "Did not come"
            ? "no_show"
            : "rejected"
          : refused
            ? "rejected"
            : steps.some((s) => s.status === "waiting")
              ? "pending_approval"
              : "approved";
  return {
    id: v.id,
    visitorId: v.id,
    visitorName: v.name,
    phone: v.phone,
    email: "",
    organization: v.company,
    purpose: v.purpose,
    hostEmployee: v.host,
    visitingDepartment: v.extra?.department ?? "",
    locationId: v.facilityId,
    locationName,
    appointmentType:
      v.extra?.category === "contractor"
        ? "contractor"
        : ((v.visitorType && TYPE_OF_VISIT[v.visitorType]) ?? "scheduled"),
    groupId: null,
    recurrenceRule: null,
    expectedArrival: v.expectedAt,
    expectedDeparture: v.checkInAt ? new Date(stayEnds(v)).toISOString() : (v.leaveAt ?? ""),
    vehicleNumber: v.vehicleNumber,
    parkingRequired: v.needsParking ?? false,
    idProofType: v.kyc.idType ?? "",
    idVerificationStatus: v.kyc.status,
    emergencyContact: v.extra?.emergencyPhone ?? "",
    consentAcknowledged: Boolean(v.extra?.safetyAgreedAt),
    consentAt: v.extra?.safetyAgreedAt ?? "",
    passCode: v.registeredOnline ? "Online" : "At the gate",
    passExpiresAt: v.leaveAt ?? "",
    passRevokedAt: null,
    passRevocationReason: null,
    lifecycleStage,
    approvals: steps.map((s, i) => ({
      id: s.step,
      appointmentId: v.id,
      stageOrder: i + 1,
      approvalType: s.step,
      approverName: s.by || (s.step === "host" ? v.host : ""),
      status: answer[s.status],
      requestedAt: v.createdAt,
      decidedAt: s.at,
      rejectionReason: s.status === "refused" ? s.note : null,
      notifiedChannels: [],
    })),
    arrivedAt: v.arrivedAt ?? null,
    verifiedAt: v.kyc.reviewedAt,
    checkInAt: v.checkInAt,
    checkOutAt: v.checkOutAt,
    cancelledReason: null,
    rescheduledFromId: null,
    createdAt: v.createdAt,
    updatedAt: v.checkOutAt ?? v.checkInAt ?? v.createdAt,
  };
}

const NOT_WAITING = new Set<VisitorLifecycleStage>([
  "rejected",
  "cancelled",
  "no_show",
  "revoked",
  "closed",
]);

/**
 * Computes live Visitor Queue & Calendar KPIs (Section 9).
 */
export function computeVisitorQueueMetrics(
  appointments: VisitorAppointmentRecord[],
  options?: {
    queueLengthThreshold?: number;
    waitMinutesThreshold?: number;
    nowMs?: number;
    timeZone?: string;
  },
): VisitorQueueMetrics {
  const nowMs = options?.nowMs ?? Date.now();
  const tz = options?.timeZone ?? "Asia/Kolkata";
  const todayKey = dateKeyInTimezone(new Date(nowMs).toISOString(), tz);
  const maxQueue = options?.queueLengthThreshold ?? 5;
  const maxWait = options?.waitMinutesThreshold ?? 15;

  let expectedCount = 0;
  let upcomingCount = 0;
  let awaitingApprovalCount = 0;
  let waitingAtGateCount = 0;
  let checkedInCount = 0;
  let currentlyInsideCount = 0;
  let completedCount = 0;
  let overstayingCount = 0;
  let cancelledCount = 0;
  let noShowCount = 0;

  const waitDurations: number[] = [];
  const procDurations: number[] = [];
  const delayDurations: number[] = [];

  for (const a of appointments) {
    const arrDay = dateKeyInTimezone(a.expectedArrival, tz);
    if (a.lifecycleStage === "pending_approval") awaitingApprovalCount += 1;
    if (a.lifecycleStage === "cancelled") cancelledCount += 1;
    if (a.lifecycleStage === "no_show") noShowCount += 1;
    if (a.lifecycleStage === "checked_out" || a.lifecycleStage === "closed") completedCount += 1;
    if (
      a.lifecycleStage === "arrived" ||
      (a.arrivedAt &&
        !a.checkInAt &&
        a.lifecycleStage !== "rejected" &&
        a.lifecycleStage !== "cancelled")
    ) {
      waitingAtGateCount += 1;
    }
    if (a.lifecycleStage === "approved" || a.lifecycleStage === "pre_registered") {
      if (arrDay === todayKey) expectedCount += 1;
      else if (arrDay > todayKey) upcomingCount += 1;
    }
    if (a.checkInAt && dateKeyInTimezone(a.checkInAt, tz) === todayKey) {
      checkedInCount += 1;
    }
    if (a.lifecycleStage === "checked_in" || a.lifecycleStage === "in_progress") {
      currentlyInsideCount += 1;
      if (a.expectedDeparture && nowMs > new Date(a.expectedDeparture).getTime()) {
        overstayingCount += 1;
      }
    }

    // A refused visit is not waiting any more.
    if (a.arrivedAt && (a.checkInAt || !NOT_WAITING.has(a.lifecycleStage))) {
      const endWaitMs = a.checkInAt ? new Date(a.checkInAt).getTime() : nowMs;
      const w = Math.max(0, Math.round((endWaitMs - new Date(a.arrivedAt).getTime()) / 60000));
      waitDurations.push(w);
    }
    if (a.verifiedAt && a.checkInAt) {
      const p = Math.max(
        0,
        Math.round((new Date(a.checkInAt).getTime() - new Date(a.verifiedAt).getTime()) / 60000),
      );
      procDurations.push(p);
    }
    if (a.checkInAt) {
      const d = Math.round(
        (new Date(a.checkInAt).getTime() - new Date(a.expectedArrival).getTime()) / 60000,
      );
      if (d > 0) delayDurations.push(d);
    }
  }

  const avg = (arr: number[]) =>
    arr.length > 0 ? Math.round(arr.reduce((s, n) => s + n, 0) / arr.length) : 0;
  const avgWaitingMinutes = avg(waitDurations);
  const avgGateProcessingMinutes = avg(procDurations);
  const avgAppointmentDelayMinutes = avg(delayDurations);

  const scheduledDenominator = completedCount + currentlyInsideCount + noShowCount;
  const noShowRatePercent =
    scheduledDenominator > 0 ? Math.round((noShowCount / scheduledDenominator) * 100) : 0;

  let queueAlertMessage: string | null = null;
  if (waitingAtGateCount >= maxQueue) {
    queueAlertMessage = `Gate queue length (${waitingAtGateCount}) reached configured threshold (${maxQueue}).`;
  } else if (waitingAtGateCount > 0 && avgWaitingMinutes >= maxWait) {
    queueAlertMessage = `Average visitor waiting time (${avgWaitingMinutes}m) exceeded threshold (${maxWait}m).`;
  }

  return {
    expectedCount,
    upcomingCount,
    awaitingApprovalCount,
    waitingAtGateCount,
    checkedInCount,
    currentlyInsideCount,
    completedCount,
    overstayingCount,
    cancelledCount,
    noShowCount,
    avgWaitingMinutes,
    avgGateProcessingMinutes,
    avgAppointmentDelayMinutes,
    noShowRatePercent,
    queueAlertTriggered: Boolean(queueAlertMessage),
    queueAlertMessage,
  };
}

/**
 * Decoupled Visitor Parking Manager (Section 11):
 * Visitor checkout and vehicle exit are tracked independently!
 */
export function allocateDecoupledParkingSlot(params: {
  slots: ParkingSlotRecord[];
  sessions: ParkingSessionRecord[];
  locationId: string;
  plateNumber: string;
  visitorId: string | null;
  visitorName: string | null;
  preferredSlotType?: ParkingSlotRecord["slotType"];
  nowIso?: string;
}):
  | {
      ok: true;
      slots: ParkingSlotRecord[];
      sessions: ParkingSessionRecord[];
      allocated: ParkingSessionRecord;
    }
  | { ok: false; error: string } {
  const now = params.nowIso ?? new Date().toISOString();
  const plateKey = compactPlateKey(params.plateNumber);
  if (!plateKey)
    return { ok: false, error: "Vehicle registration number is required for parking." };

  // Reuse existing active session if same vehicle is already allocated (e.g., group arriving in 1 car!)
  const existing = params.sessions.find(
    (s) => s.locationId === params.locationId && s.normalizedPlate === plateKey && !s.releasedAt,
  );
  if (existing) {
    return { ok: true, slots: params.slots, sessions: params.sessions, allocated: existing };
  }

  const slotType = params.preferredSlotType ?? "visitor";
  const candidate =
    params.slots.find(
      (s) =>
        s.locationId === params.locationId && s.slotType === slotType && s.status === "available",
    ) ?? params.slots.find((s) => s.locationId === params.locationId && s.status === "available");

  if (!candidate) {
    return { ok: false, error: "Parking capacity reached: no available slots at this location." };
  }

  const allocated: ParkingSessionRecord = {
    id: `PK-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    locationId: params.locationId,
    slotId: candidate.id,
    slotCode: candidate.slotCode,
    normalizedPlate: plateKey,
    visitorId: params.visitorId,
    visitorName: params.visitorName,
    allocatedAt: now,
    occupiedAt: now,
    releasedAt: null,
    releaseReason: null,
    isUnauthorized: false,
  };

  return {
    ok: true,
    slots: params.slots.map((s) => (s.id === candidate.id ? { ...s, status: "occupied" } : s)),
    sessions: [allocated, ...params.sessions],
    allocated,
  };
}

/**
 * Releases a parking slot ONLY on confirmed vehicle exit or explicit manual confirmation.
 * When a visitor checks out while their vehicle is STILL inside (vehicleStillInside=true),
 * the parking session remains active and warns the operator!
 */
export function handleDecoupledCheckoutOrVehicleExit(params: {
  trigger: "visitor_checkout" | "vehicle_exit" | "manual_release";
  plateNumber: string;
  vehicleStillInside?: boolean;
  slots: ParkingSlotRecord[];
  sessions: ParkingSessionRecord[];
  nowIso?: string;
}): {
  slots: ParkingSlotRecord[];
  sessions: ParkingSessionRecord[];
  slotReleased: boolean;
  notice: string;
} {
  const plateKey = compactPlateKey(params.plateNumber);
  const now = params.nowIso ?? new Date().toISOString();
  const active = params.sessions.find((s) => s.normalizedPlate === plateKey && !s.releasedAt);
  if (!active) {
    return {
      slots: params.slots,
      sessions: params.sessions,
      slotReleased: false,
      notice: "No active parking slot assigned to this vehicle.",
    };
  }

  if (params.trigger === "visitor_checkout" && params.vehicleStillInside) {
    // Section 11 / TC-15: Visitor checked out without vehicle exiting -> DO NOT falsely free slot!
    return {
      slots: params.slots,
      sessions: params.sessions,
      slotReleased: false,
      notice: `Visitor checked out, but vehicle ${plateKey} is still inside premises. Parking slot ${active.slotCode} remains occupied until vehicle exit.`,
    };
  }

  const reason =
    params.trigger === "vehicle_exit"
      ? "vehicle_exit"
      : params.trigger === "visitor_checkout"
        ? "visitor_checkout_confirmed"
        : "manual_release";

  return {
    slots: params.slots.map((s) => (s.id === active.slotId ? { ...s, status: "available" } : s)),
    sessions: params.sessions.map((s) =>
      s.id === active.id ? { ...s, releasedAt: now, releaseReason: reason } : s,
    ),
    slotReleased: true,
    notice: `Parking slot ${active.slotCode} released (${reason.replace(/_/g, " ")}).`,
  };
}

/**
 * Computes the complete Individual Visitor 360° Intelligence Profile (Section 10).
 * Combines legacy `VisitorRecord`s + enterprise `VisitorAppointmentRecord`s + vehicle/incident history.
 */
export function computeVisitor360Profile(params: {
  visitorPhoneOrName: string;
  legacyVisitors: VisitorRecord[];
  appointments: VisitorAppointmentRecord[];
  facilityNamesById: Map<string, string>;
  incidents?: EnterpriseIncidentRecord[];
  vehicleVisits?: VehicleMovementRecord[];
  timeZone?: string;
}): Visitor360ProfileData {
  const tz = params.timeZone ?? "Asia/Kolkata";
  const needle = params.visitorPhoneOrName.trim().toLowerCase();
  const digitsNeedle = needle.replace(/\D/g, "");

  const matchedLegacy = params.legacyVisitors.filter(
    (v) =>
      (digitsNeedle.length >= 4 && v.phone.replace(/\D/g, "").includes(digitsNeedle)) ||
      v.name.toLowerCase().includes(needle),
  );
  const matchedAppts = params.appointments.filter(
    (a) =>
      (digitsNeedle.length >= 4 && a.phone.replace(/\D/g, "").includes(digitsNeedle)) ||
      a.visitorName.toLowerCase().includes(needle),
  );

  const primaryLegacy = matchedLegacy[0];
  const primaryAppt = matchedAppts[0];

  const name = primaryAppt?.visitorName ?? primaryLegacy?.name ?? params.visitorPhoneOrName;
  const rawPhone = primaryAppt?.phone ?? primaryLegacy?.phone ?? "";
  const rawEmail = primaryAppt?.email ?? "";
  const organization = primaryAppt?.organization ?? primaryLegacy?.company ?? "Individual";
  const idProofSummary = primaryLegacy?.kyc.idType
    ? `${primaryLegacy.kyc.idType} (••••${primaryLegacy.kyc.idLast4}) · ${primaryLegacy.kyc.status}`
    : primaryAppt?.idProofType
      ? `${primaryAppt.idProofType} · ${primaryAppt.idVerificationStatus}`
      : "Not recorded";

  type UnifiedVisit = {
    id: string;
    date: string;
    expectedAt: string;
    checkInAt: string | null;
    checkOutAt: string | null;
    durationMinutes: number | null;
    location: string;
    department: string;
    host: string;
    vehicle: string;
    status: string;
    isOverstay: boolean;
  };

  const unified: UnifiedVisit[] = [];
  const seenIds = new Set<string>();

  for (const a of matchedAppts) {
    seenIds.add(a.id);
    const dur =
      a.checkInAt && a.checkOutAt
        ? Math.max(
            0,
            Math.round(
              (new Date(a.checkOutAt).getTime() - new Date(a.checkInAt).getTime()) / 60000,
            ),
          )
        : null;
    const isOverstay = Boolean(
      a.checkInAt &&
      a.expectedDeparture &&
      new Date(a.checkOutAt ?? new Date().toISOString()).getTime() >
        new Date(a.expectedDeparture).getTime(),
    );
    unified.push({
      id: a.id,
      date: dateKeyInTimezone(a.checkInAt ?? a.expectedArrival, tz),
      expectedAt: a.expectedArrival,
      checkInAt: a.checkInAt,
      checkOutAt: a.checkOutAt,
      durationMinutes: dur,
      location: a.locationName,
      department: a.visitingDepartment || "General",
      host: a.hostEmployee,
      vehicle: a.vehicleNumber,
      status: a.lifecycleStage,
      isOverstay,
    });
  }

  for (const v of matchedLegacy) {
    if (seenIds.has(v.id)) continue;
    const dur =
      v.checkInAt && v.checkOutAt
        ? Math.max(
            0,
            Math.round(
              (new Date(v.checkOutAt).getTime() - new Date(v.checkInAt).getTime()) / 60000,
            ),
          )
        : null;
    const isOverstay = Boolean(
      v.checkInAt &&
      ((v.leaveAt &&
        new Date(v.checkOutAt ?? new Date().toISOString()).getTime() >
          new Date(v.leaveAt).getTime()) ||
        (dur !== null && dur > 480)),
    );
    unified.push({
      id: v.id,
      date: dateKeyInTimezone(v.checkInAt ?? v.expectedAt, tz),
      expectedAt: v.expectedAt,
      checkInAt: v.checkInAt,
      checkOutAt: v.checkOutAt,
      durationMinutes: dur,
      location: params.facilityNamesById.get(v.facilityId) ?? "Primary Site",
      department: "Operations",
      host: v.host,
      vehicle: v.vehicleNumber,
      status: v.status,
      isOverstay,
    });
  }

  unified.sort((a, b) => (b.checkInAt ?? b.expectedAt).localeCompare(a.checkInAt ?? a.expectedAt));

  const timestamps = unified.map((u) => u.checkInAt ?? u.expectedAt).sort();
  const validDurs = unified.map((u) => u.durationMinutes).filter((d): d is number => d !== null);
  const totalTimeOnPremisesMinutes = validDurs.reduce((s, n) => s + n, 0);
  const avgVisitDurationMinutes =
    validDurs.length > 0 ? Math.round(totalTimeOnPremisesMinutes / validDurs.length) : 0;

  let completedVisits = 0;
  let cancelledCount = 0;
  let noShowCount = 0;
  let overstayCount = 0;
  let rejectedCount = 0;

  const locMap = new Map<string, number>();
  const deptMap = new Map<string, number>();
  const hostMap = new Map<string, { count: number; lastMet: string }>();
  const vehicleSet = new Set<string>();
  const monthMap = new Map<string, number>();
  const yearMap = new Map<string, number>();
  const dayMap = new Map<string, number>();

  for (const u of unified) {
    if (["left", "checked_out", "closed"].includes(u.status)) completedVisits += 1;
    if (u.status === "cancelled") cancelledCount += 1;
    if (u.status === "no_show") noShowCount += 1;
    if (u.status === "rejected" || u.status === "denied" || u.status === "revoked")
      rejectedCount += 1;
    if (u.isOverstay) overstayCount += 1;

    locMap.set(u.location, (locMap.get(u.location) ?? 0) + 1);
    deptMap.set(u.department, (deptMap.get(u.department) ?? 0) + 1);
    if (u.host) {
      const prev = hostMap.get(u.host);
      hostMap.set(u.host, {
        count: (prev?.count ?? 0) + 1,
        lastMet: !prev || u.date > prev.lastMet ? u.date : prev.lastMet,
      });
    }
    if (u.vehicle) vehicleSet.add(u.vehicle.toUpperCase());
    monthMap.set(u.date.slice(0, 7), (monthMap.get(u.date.slice(0, 7)) ?? 0) + 1);
    yearMap.set(u.date.slice(0, 4), (yearMap.get(u.date.slice(0, 4)) ?? 0) + 1);
    dayMap.set(u.date, (dayMap.get(u.date) ?? 0) + 1);
  }

  const attended = unified.filter((u) => Boolean(u.checkInAt)).length;
  const attendanceRatePercent =
    unified.length > 0 ? Math.round((attended / unified.length) * 100) : 0;

  const associatedVehicles = [...vehicleSet];
  const vehicleKeys = new Set(associatedVehicles.map(compactPlateKey));
  const linkedIncidents = (params.incidents ?? []).filter(
    (inc) =>
      inc.title.toLowerCase().includes(name.toLowerCase()) ||
      inc.description.toLowerCase().includes(name.toLowerCase()) ||
      (inc.vehicleNumber && vehicleKeys.has(compactPlateKey(inc.vehicleNumber))),
  );

  const approvalHistory = matchedAppts.flatMap((a) => a.approvals);
  const timeline = [
    ...unified.map((u) => ({
      timestamp: u.checkInAt ?? u.expectedAt,
      kind: u.status,
      title: `Visit at ${u.location} (Meeting ${u.host})`,
      detail: `${u.durationMinutes !== null ? formatMinutesHuman(u.durationMinutes) : u.status}${u.vehicle ? ` · Vehicle ${u.vehicle}` : ""}`,
    })),
    ...linkedIncidents.map((inc) => ({
      timestamp: inc.timestamp,
      kind: `Incident (${inc.severity})`,
      title: inc.title,
      detail: inc.description,
    })),
  ].sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  return {
    visitorKey: rawPhone || name,
    name,
    maskedPhone: rawPhone ? maskPhone(rawPhone) : "—",
    rawPhone,
    maskedEmail: maskEmail(rawEmail),
    organization,
    idProofSummary,
    firstVisitAt: timestamps[0] ?? null,
    mostRecentVisitAt: timestamps[timestamps.length - 1] ?? null,
    totalVisits: unified.length,
    completedVisits,
    cancelledCount,
    noShowCount,
    overstayCount,
    rejectedCount,
    attendanceRatePercent,
    avgVisitDurationMinutes,
    avgVisitDurationFormatted: formatMinutesHuman(avgVisitDurationMinutes),
    totalTimeOnPremisesMinutes,
    totalTimeOnPremisesFormatted: formatMinutesHuman(totalTimeOnPremisesMinutes),
    frequentLocations: [...locMap.entries()]
      .map(([location, count]) => ({ location, count }))
      .sort((a, b) => b.count - a.count),
    frequentDepartments: [...deptMap.entries()]
      .map(([department, count]) => ({ department, count }))
      .sort((a, b) => b.count - a.count),
    hostInteractionHistory: [...hostMap.entries()]
      .map(([host, v]) => ({ host, count: v.count, lastMet: v.lastMet }))
      .sort((a, b) => b.count - a.count),
    associatedVehicles,
    approvalHistory,
    incidents: linkedIncidents,
    monthlyFrequency: [...monthMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, visits]) => ({ month, visits })),
    yearlyFrequency: [...yearMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([year, visits]) => ({ year, visits })),
    durationTrends: unified
      .filter((u) => u.durationMinutes !== null)
      .slice(0, 20)
      .reverse()
      .map((u) => ({ date: u.date, durationMinutes: u.durationMinutes ?? 0 })),
    calendarHeatmap: [...dayMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, visits]) => ({ date, visits })),
    timeline,
    objectiveAnalysisNotice:
      "Objective attendance record only. Frequent visits or repeated host meetings are never automatically classified as suspicious.",
  };
}
