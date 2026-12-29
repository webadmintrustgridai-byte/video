import type { ManufacturingFacility } from "./facility-types";
import { localDayHour } from "./gate-counts";
import type { BlacklistRecord } from "./registry-types";
import { equipmentIn, gateBlocks, type Permit } from "./visit-extra";
import {
  checkInVisitor,
  isOverstaying,
  stayEnds,
  VISITOR_OVERSTAY_MS,
  type VisitorRecord,
  type VisitorResult,
} from "./visitor-engine";

// Everything here is worked out from the times on the visit. Nothing is typed in or stored.

export type VisitState =
  "expected" | "missed" | "waiting" | "inside" | "overstaying" | "left" | "denied";

export const STATE_LABEL: Record<VisitState, string> = {
  expected: "Expected",
  missed: "Did not come",
  waiting: "Waiting at gate",
  inside: "Inside",
  overstaying: "Overstaying",
  left: "Left",
  denied: "Denied",
};

export function visitState(v: VisitorRecord, now = Date.now()): VisitState {
  if (v.status === "inside") return isOverstaying(v, now) ? "overstaying" : "inside";
  if (v.status !== "expected") return v.status;
  if (v.arrivedAt) return "waiting";
  const over = v.leaveAt ? Date.parse(v.leaveAt) : Date.parse(v.expectedAt) + VISITOR_OVERSTAY_MS;
  return now > over ? "missed" : "expected";
}

/** From the gate to check-in, or until now for someone still waiting. */
export function waitingMs(v: VisitorRecord, now = Date.now()): number | null {
  if (!v.arrivedAt || v.status === "denied") return null;
  return Math.max(0, (v.checkInAt ? Date.parse(v.checkInAt) : now) - Date.parse(v.arrivedAt));
}

export function visitMs(v: VisitorRecord, now = Date.now()): number | null {
  if (!v.checkInAt) return null;
  return Math.max(0, (v.checkOutAt ? Date.parse(v.checkOutAt) : now) - Date.parse(v.checkInAt));
}

/** How long they stayed after they should have left. */
export function overstayMs(v: VisitorRecord, now = Date.now()): number | null {
  if (!v.checkInAt) return null;
  return Math.max(0, (v.checkOutAt ? Date.parse(v.checkOutAt) : now) - stayEnds(v));
}

/** 45 min, 2 h 5 min, 1 d 3 h */
export function durationText(ms: number | null): string {
  if (ms === null) return "";
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes} min`;
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  return hours % 24 ? `${Math.floor(hours / 24)} d ${hours % 24} h` : `${hours / 24} d`;
}

/** Gives the lowest free place at check-in. With a database, the database does this itself. */
export function giveParking(
  v: VisitorRecord,
  visitors: VisitorRecord[],
  places: number,
): VisitorRecord {
  if (!v.needsParking || !v.vehicleNumber) return v;
  const taken = new Set(
    visitors
      .filter((x) => x.status === "inside" && x.facilityId === v.facilityId)
      .map((x) => x.parkingSlot),
  );
  for (let place = 1; place <= places; place++) {
    if (!taken.has(place)) return { ...v, parkingSlot: place };
  }
  return v;
}

export function parkingText(v: VisitorRecord): string {
  if (v.parkingSlot) return `Parking place ${v.parkingSlot}`;
  if (!v.needsParking) return "";
  return v.status === "inside" ? "No parking place given" : "Needs parking";
}

/** Who is behind each figure. The figures below count these lists, so the two always agree. */
export function visitorGroups(visitors: VisitorRecord[], timeZone: string, now = new Date()) {
  const day = (iso: string) => localDayHour(iso, timeZone).day;
  const today = day(now.toISOString());
  const isToday = (iso: string | null | undefined) => Boolean(iso) && day(iso!) === today;
  const inside = visitors.filter((v) => v.status === "inside");
  const state = new Map(visitors.map((v) => [v, visitState(v, now.getTime())]));
  const due = visitors.filter((v) => state.get(v) === "expected");
  return {
    today: visitors.filter(
      (v) => v.status === "inside" || isToday(v.expectedAt) || isToday(v.checkInAt),
    ),
    preRegistered: due.filter((v) => v.registeredOnline),
    expected: due.filter((v) => day(v.expectedAt) <= today),
    scheduled: due.filter((v) => day(v.expectedAt) > today),
    waiting: visitors.filter((v) => state.get(v) === "waiting"),
    inside,
    checkedInToday: visitors.filter((v) => isToday(v.checkInAt)),
    checkedOutToday: visitors.filter((v) => isToday(v.checkOutAt)),
    denied: visitors.filter((v) => v.status === "denied" && isToday(v.expectedAt)),
    overnight: inside.filter((v) => day(v.checkInAt!) < today),
    overstaying: visitors.filter((v) => state.get(v) === "overstaying"),
    withVehicles: inside.filter((v) => v.vehicleNumber),
    parked: inside.filter((v) => v.parkingSlot),
  };
}

export function visitorCounts(
  visitors: VisitorRecord[],
  timeZone: string,
  now = new Date(),
  facilities: Array<Pick<ManufacturingFacility, "visitorParking">> = [],
) {
  const groups = visitorGroups(visitors, timeZone, now);
  const places = facilities.reduce((sum, f) => sum + (f.visitorParking ?? 0), 0);
  return {
    ...(Object.fromEntries(
      Object.entries(groups).map(([name, list]) => [name, list.length]),
    ) as Record<keyof typeof groups, number>),
    parkingFree: Math.max(0, places - groups.parked.length),
  };
}

export type CalendarView = "day" | "week" | "month";

export function addDays(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** The days a view shows. Weeks start on Monday, and a month is filled up to whole weeks. */
export function calendarDays(view: CalendarView, day: string): string[] {
  if (view === "day") return [day];
  const monday = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
  const from = monday(view === "week" ? day : `${day.slice(0, 7)}-01`);
  if (view === "week") return Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const days: string[] = [];
  for (let d = from; d.slice(0, 7) <= day.slice(0, 7); d = addDays(d, 7)) {
    for (let i = 0; i < 7; i++) days.push(addDays(d, i));
  }
  return days;
}

/** The same place in the view before or after this one. */
export function moveCalendar(view: CalendarView, day: string, by: 1 | -1): string {
  if (view !== "month") return addDays(day, view === "day" ? by : by * 7);
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1 + by, 1)).toISOString().slice(0, 10);
}

/** Visits on each day, earliest first. A visit of several days is on every one of them. */
export function visitsByDay(
  visitors: VisitorRecord[],
  days: string[],
  timeZone: string,
): Map<string, VisitorRecord[]> {
  const byDay = new Map<string, VisitorRecord[]>(days.map((d) => [d, []]));
  const sorted = visitors
    .filter((v) => v.status !== "denied")
    .sort((a, b) => a.expectedAt.localeCompare(b.expectedAt));
  for (const v of sorted) {
    const first = localDayHour(v.expectedAt, timeZone).day;
    const last = v.leaveAt ? localDayHour(v.leaveAt, timeZone).day : first;
    for (const d of days) if (d >= first && d <= last) byDay.get(d)!.push(v);
  }
  return byDay;
}

/** How long visitors waited from arrival to check-in in the last day, for every camera of their site. */
export function gateWaits(
  visitors: readonly VisitorRecord[],
  facilities: readonly ManufacturingFacility[],
  now = Date.now(),
): Record<string, number> {
  const waits: Record<string, number> = {};
  for (const site of facilities) {
    const seconds = visitors
      .filter((v) => v.facilityId === site.id && v.arrivedAt && v.checkInAt)
      .filter((v) => now - Date.parse(v.checkInAt!) < 24 * 3_600_000)
      .map((v) => (Date.parse(v.checkInAt!) - Date.parse(v.arrivedAt!)) / 1000)
      .filter((wait) => wait >= 0);
    if (seconds.length === 0) continue;
    const average = Math.round(seconds.reduce((sum, wait) => sum + wait, 0) / seconds.length);
    for (const s of site.videoSources) waits[s.cameraId.trim().toUpperCase()] = average;
  }
  return waits;
}

/** Check-in with every rule of the site: approval, pass, equipment, limit, permits and watchlist. */
export function letVisitorIn(
  v: VisitorRecord,
  site: {
    facilities: readonly ManufacturingFacility[];
    visitors: VisitorRecord[];
    permits: Permit[];
    blacklist: BlacklistRecord[];
  },
): VisitorResult {
  const facility = site.facilities.find((f) => f.id === v.facilityId);
  const insideCount = site.visitors.filter(
    (x) => x.facilityId === v.facilityId && x.status === "inside",
  ).length;
  const [block] = gateBlocks(v, { facility, insideCount, permits: site.permits });
  if (block) return { ok: false, error: block };
  const result = checkInVisitor(v, site.blacklist);
  if (!result.ok) return result;
  const places = facility?.visitorParking ?? 0;
  return { ok: true, visitor: equipmentIn(giveParking(result.visitor, site.visitors, places)) };
}
