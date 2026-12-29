import type { VehicleType } from "./anpr-types";
import type { ManufacturingFacility } from "./facility-types";
import { facilityForCamera } from "./location-scope";
import type { VehicleMovementRecord } from "./registry-types";
import { indiaClock, rulesOf } from "./site-rules";
import {
  approvalState,
  complianceProblems,
  dueAlerts,
  equipmentInside,
  isOpenAlert,
  mealsOn,
  MEALS,
  whereInside,
  type AccessEvent,
  type EscalationAnswer,
  type Meal,
  type Permit,
} from "./visit-extra";
import { addDays } from "./visit-tracking";
import { isOverstaying, type VisitorRecord } from "./visitor-engine";

// Ambulances, meals, manual security checks, roll calls and the all-sites summary.

const MINUTE = 60_000;
const plateKey = (plate: string) => plate.toUpperCase().replace(/[^A-Z0-9]/g, "");

// --- Ambulances and fire vehicles -------------------------------------------------------------

export const EMERGENCY_VEHICLES = ["Ambulance", "Fire vehicle"] as const;
export type EmergencyVehicle = (typeof EMERGENCY_VEHICLES)[number];
export const isEmergencyVehicle = (type: VehicleType | string): type is EmergencyVehicle =>
  (EMERGENCY_VEHICLES as readonly string[]).includes(type);

export interface AmbulanceTrip {
  id: string;
  facilityId: string;
  kind: EmergencyVehicle;
  vehicleNumber: string;
  /** Who runs it, for example the hospital. */
  provider: string;
  /** Where on the site it is needed. Nothing about the patient is asked for. */
  place: string;
  /** Null when nobody called it: it was seen at the gate. */
  calledAt: string | null;
  arrivedAt: string | null;
  leftAt: string | null;
  cancelledAt: string | null;
  by: string;
  source: "guard" | "camera";
  demo?: boolean;
}

export type TripState = "on the way" | "inside" | "left" | "cancelled";
export function tripState(t: AmbulanceTrip): TripState {
  if (t.cancelledAt) return "cancelled";
  if (t.leftAt) return "left";
  return t.arrivedAt ? "inside" : "on the way";
}

/** Minutes between arriving and leaving. */
export const turnaround = (t: AmbulanceTrip): number | null =>
  t.arrivedAt && t.leftAt
    ? Math.round((Date.parse(t.leftAt) - Date.parse(t.arrivedAt)) / MINUTE)
    : null;

/** What the guards wrote down, plus what the cameras saw and nobody wrote down. */
export function allTrips(
  written: AmbulanceTrip[],
  visits: VehicleMovementRecord[],
  facilities: ManufacturingFacility[],
): AmbulanceTrip[] {
  const seen = visits.flatMap((v): AmbulanceTrip[] => {
    if (!isEmergencyVehicle(v.vehicleType)) return [];
    const facility = facilityForCamera(
      facilities,
      v.missingEntry ? (v.exitCameraId ?? "") : v.entryCameraId,
    );
    if (!facility) return [];
    const arrived = v.missingEntry ? null : v.entryTimestamp;
    const isSame = (t: AmbulanceTrip) =>
      t.facilityId === facility.id &&
      plateKey(t.vehicleNumber) === plateKey(v.plateNumber) &&
      Math.abs(
        Date.parse(t.arrivedAt ?? t.calledAt ?? t.leftAt ?? "") -
          Date.parse(arrived ?? v.exitTimestamp ?? ""),
      ) <
        60 * MINUTE;
    if (written.some(isSame)) return [];
    return [
      {
        id: `camera-${v.id}`,
        facilityId: facility.id,
        kind: v.vehicleType as EmergencyVehicle,
        vehicleNumber: v.plateNumber,
        provider: v.ownerName ?? "",
        place: "",
        calledAt: null,
        arrivedAt: arrived,
        leftAt: v.exitTimestamp,
        cancelledAt: null,
        by: v.entryCameraName || v.exitCameraName || "",
        source: "camera",
      },
    ];
  });
  return [...written, ...seen].sort((a, b) => tripTime(b).localeCompare(tripTime(a)));
}
export const tripTime = (t: AmbulanceTrip) => t.arrivedAt ?? t.calledAt ?? t.leftAt ?? "";

export function tripFigures(trips: AmbulanceTrip[], now = Date.now()) {
  const { day } = indiaClock(now);
  const minutes = trips.flatMap((t) => turnaround(t) ?? []);
  const isToday = (iso: string | null) => iso !== null && indiaClock(iso).day === day;
  return {
    onTheWay: trips.filter((t) => tripState(t) === "on the way").length,
    inside: trips.filter((t) => tripState(t) === "inside").length,
    arrivedToday: trips.filter((t) => isToday(t.arrivedAt)).length,
    leftToday: trips.filter((t) => isToday(t.leftAt)).length,
    averageMinutes: minutes.length
      ? Math.round(minutes.reduce((sum, m) => sum + m, 0) / minutes.length)
      : null,
  };
}

export type Period = "day" | "week" | "month";
export interface TripBar {
  /** The first day of the period. */
  from: string;
  label: string;
  arrivals: number;
  departures: number;
}

/** Arrivals and departures for the last days, weeks (from Monday) or months. */
export function tripBars(trips: AmbulanceTrip[], period: Period, now = Date.now()): TripBar[] {
  const today = indiaClock(now).day;
  const startOf = (day: string) =>
    period === "day"
      ? day
      : period === "month"
        ? `${day.slice(0, 7)}-01`
        : addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  const name = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", {
      timeZone: "UTC",
      ...(period === "month"
        ? { month: "short", year: "2-digit" }
        : { day: "numeric", month: "short" }),
    });
  const starts: string[] = [];
  let day = startOf(today);
  for (let i = 0; i < (period === "day" ? 14 : period === "week" ? 8 : 6); i++) {
    starts.unshift(day);
    day = startOf(addDays(day, -1));
  }
  const count = (from: string, pick: (t: AmbulanceTrip) => string | null) =>
    trips.filter((t) => {
      const at = pick(t);
      return at !== null && startOf(indiaClock(at).day) === from;
    }).length;
  return starts.map((from) => ({
    from,
    label: name(from),
    arrivals: count(from, (t) => t.arrivedAt),
    departures: count(from, (t) => t.leftAt),
  }));
}

// --- Canteen ----------------------------------------------------------------------------------

/** How many employees eat on one day, and when the kitchen was told. */
export interface MealPlan {
  /** facilityId:2026-12-28 */
  id: string;
  facilityId: string;
  day: string;
  employees: Partial<Record<Meal, number>>;
  sentAt: string | null;
  sentBy: string;
  demo?: boolean;
}
export const mealPlanId = (facilityId: string, day: string) => `${facilityId}:${day}`;

export function canteenTotals(visitors: VisitorRecord[], plans: MealPlan[], day: string) {
  const { visitor, contractor, people } = mealsOn(visitors, day);
  const rows = MEALS.map((meal) => {
    const employees = plans
      .filter((p) => p.day === day)
      .reduce((sum, p) => sum + (p.employees[meal] ?? 0), 0);
    return {
      meal,
      employees,
      visitors: visitor[meal],
      contractors: contractor[meal],
      total: employees + visitor[meal] + contractor[meal],
    };
  });
  const tea = rows.find((r) => r.meal === "refreshments")!.total;
  /** Tea and snacks are not in the total: nearly every visitor has them. */
  return { rows, people, tea, total: rows.reduce((sum, r) => sum + r.total, 0) - tea };
}

// --- Security checks --------------------------------------------------------------------------

/**
 * Checks a person asks an authority for. None of these is connected to this app: staff ask through
 * the approved channel and write down the answer. A photo is never compared with any record.
 */
export const CHECK_KINDS = [
  "Police verification",
  "Government ID check",
  "Stolen or wanted vehicle check",
  "Past incidents at our sites",
  "Company access restriction",
] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

export const CHECK_RESULT = {
  waiting: "Waiting for an answer",
  clear: "Nothing found",
  concern: "Needs a decision",
  no_answer: "No answer received",
} as const;
export type CheckResult = keyof typeof CHECK_RESULT;

export interface SecurityCheck {
  id: string;
  facilityId: string;
  visitorId: string;
  visitorName: string;
  kind: CheckKind;
  /** Why this check is needed. */
  reason: string;
  /** The person agreed, or the law allows it. */
  basis: string;
  askedBy: string;
  askedAt: string;
  /** The authority's own letter or request number. */
  reference: string;
  result: CheckResult;
  answeredBy: string;
  answeredAt: string | null;
  note: string;
  demo?: boolean;
}

/** What this company's own records say. Facts for a person to weigh, not a verdict. */
export function ownRecords(v: VisitorRecord, visitors: VisitorRecord[], watchlist: string[]) {
  const earlier = visitors.filter((x) => x.id !== v.id && x.phone === v.phone);
  const facts: string[] = [];
  const denied = earlier.filter((x) => x.status === "denied");
  for (const x of denied) {
    facts.push(`Denied entry on ${indiaClock(x.expectedAt).day}: ${x.deniedReason}`);
  }
  if (v.kyc.status === "rejected") facts.push(`ID rejected: ${v.kyc.note}`);
  if (v.vehicleNumber && watchlist.includes(plateKey(v.vehicleNumber))) {
    facts.push(`Vehicle ${v.vehicleNumber} is on the watchlist`);
  }
  return { visits: earlier.filter((x) => x.checkInAt).length, facts };
}

// --- Roll call --------------------------------------------------------------------------------

export interface RollCall {
  id: string;
  facilityId: string;
  reason: string;
  isDrill: boolean;
  startedAt: string;
  startedBy: string;
  people: Array<{
    id: string;
    name: string;
    host: string;
    phone: string;
    /** The last area they were seen in. */
    lastSeen: string;
    safeAt: string | null;
    safeBy: string;
  }>;
  closedAt: string | null;
  closedBy: string;
  note: string;
  demo?: boolean;
}

/** Everyone inside when the call starts. People checked in later are not on it. */
export function rollCallPeople(
  facilityId: string,
  visitors: VisitorRecord[],
  events: AccessEvent[],
): RollCall["people"] {
  const where = whereInside(visitors, events);
  return visitors
    .filter((v) => v.facilityId === facilityId && v.status === "inside")
    .map((v) => ({
      id: v.id,
      name: v.name,
      host: v.host,
      phone: v.phone,
      lastSeen: where.get(v.id)?.zoneName ?? "",
      safeAt: null,
      safeBy: "",
    }));
}

/** Also true for anyone who has checked out at the gate since the call started. */
export const isSafe = (person: RollCall["people"][number], visitors: VisitorRecord[]) =>
  person.safeAt !== null || visitors.some((v) => v.id === person.id && v.status === "left");

// --- All sites --------------------------------------------------------------------------------

export interface SafetyData {
  visitors: VisitorRecord[];
  events: AccessEvent[];
  permits: Permit[];
  answers: EscalationAnswer[];
  trips: AmbulanceTrip[];
  plans: MealPlan[];
  rollCalls: RollCall[];
}

export function siteSummary(facility: ManufacturingFacility, data: SafetyData, now = Date.now()) {
  const visitors = data.visitors.filter((v) => v.facilityId === facility.id);
  const inside = visitors.filter((v) => v.status === "inside");
  const rules = rulesOf(facility);
  const { day } = indiaClock(now);
  return {
    facility,
    inside: inside.length,
    contractors: inside.filter((v) => v.extra?.category === "contractor").length,
    maxInside: rules.maxInside,
    overstaying: inside.filter((v) => isOverstaying(v, now)).length,
    alerts: inside.flatMap((v) => dueAlerts(v, rules, data.answers, now)).filter(isOpenAlert)
      .length,
    approvals: visitors.filter(
      (v) => v.status === "expected" && approvalState(v.extra) === "waiting",
    ).length,
    problems: complianceProblems(inside, [facility], data.permits, now).length,
    equipment: inside.reduce(
      (sum, v) => sum + equipmentInside(v).reduce((n, e) => n + e.quantity, 0),
      0,
    ),
    missing: visitors.reduce(
      (sum, v) => sum + (v.extra?.equipment?.filter((e) => e.status === "missing").length ?? 0),
      0,
    ),
    ambulances: data.trips.filter((t) => t.facilityId === facility.id && tripState(t) === "inside")
      .length,
    meals: canteenTotals(
      visitors,
      data.plans.filter((p) => p.facilityId === facility.id),
      day,
    ).total,
    emergency: data.rollCalls.some((r) => r.facilityId === facility.id && !r.closedAt),
  };
}
export type SiteSummary = ReturnType<typeof siteSummary>;
