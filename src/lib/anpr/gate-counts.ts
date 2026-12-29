import { remember } from "./remember";
import type { DetectionRecord } from "./anpr-types";
import type { SecurityAlert, VehicleMovementRecord } from "./registry-types";

/** Repeat reads of the same plate at the same gate inside this window are one event. */
export const DUPLICATE_EVENT_WINDOW_MS = 45_000;

export interface VehicleCounts {
  checkIns: number;
  checkOuts: number;
  /** Check-ins plus check-outs. Blocked attempts are never included. */
  totalMovements: number;
  /** Open sessions regardless of the day they started. */
  inside: number;
  blockedAttempts: number;
  unauthorizedAttempts: number;
}

export interface HourlyMovement {
  hour: string;
  checkIns: number;
  checkOuts: number;
}

const compact = (plate: string) => plate.replace(/\s+/g, "").toUpperCase();

/** A held vehicle never passed the barrier, so its record is an attempt and not a visit. */
export function isBlockedAttemptVisit(visit: VehicleMovementRecord): boolean {
  return visit.barrierAction === "HELD";
}

/** YYYY-MM-DD and HH for an instant, in the site's timezone. */
export const localDayHour = remember((iso, timeZone): { day: string; hour: number } => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { day: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
});

interface PlateEvent {
  plate: string;
  cameraId: string;
  at: number;
}

/** Blocked attempts from held-barrier alerts, plus older records that were stored as held visits. */
export function countBlockedAttempts(
  visits: VehicleMovementRecord[],
  alerts: SecurityAlert[],
): number {
  const events: PlateEvent[] = [
    ...alerts
      .filter((a) => a.barrierActionTaken === "HELD_CLOSED")
      .map((a) => ({
        plate: compact(a.vehicleNumber),
        cameraId: a.cameraId,
        at: Date.parse(a.detectionTimestamp),
      })),
    ...visits.filter(isBlockedAttemptVisit).map((v) => ({
      plate: compact(v.plateNumber),
      cameraId: v.exitCameraId ?? v.entryCameraId,
      at: Date.parse(v.exitTimestamp ?? v.entryTimestamp),
    })),
  ].sort((a, b) => a.at - b.at);

  const lastSeen = new Map<string, number>();
  let count = 0;
  for (const event of events) {
    const key = `${event.plate}@${event.cameraId}`;
    const previous = lastSeen.get(key);
    if (previous === undefined || event.at - previous >= DUPLICATE_EVENT_WINDOW_MS) count += 1;
    lastSeen.set(key, event.at);
  }
  return count;
}

/** True when this alert repeats one already raised for the same plate and camera. */
export function isRepeatBlockedAlert(next: SecurityAlert, existing: SecurityAlert[]): boolean {
  const at = Date.parse(next.detectionTimestamp);
  return existing.some(
    (a) =>
      a.barrierActionTaken === "HELD_CLOSED" &&
      a.cameraId === next.cameraId &&
      compact(a.vehicleNumber) === compact(next.vehicleNumber) &&
      Math.abs(at - Date.parse(a.detectionTimestamp)) < DUPLICATE_EVENT_WINDOW_MS,
  );
}

function dayCheck(timeZone: string, now: Date) {
  const today = localDayHour(now.toISOString(), timeZone).day;
  return (iso: string | null) => Boolean(iso) && localDayHour(iso!, timeZone).day === today;
}

/** The vehicles behind each figure of computeVehicleCounts(). */
export function vehicleGroups(params: {
  visits: VehicleMovementRecord[];
  detections: DetectionRecord[];
  timeZone: string;
  now?: Date;
}) {
  const { visits, detections, timeZone, now = new Date() } = params;
  const isToday = dayCheck(timeZone, now);
  const passed = visits.filter((v) => !isBlockedAttemptVisit(v));
  return {
    checkedIn: passed.filter((v) => !v.missingEntry && isToday(v.entryTimestamp)),
    checkedOut: passed.filter((v) => isToday(v.exitTimestamp)),
    inside: passed.filter((v) => v.status === "ACTIVE"),
    rejected: detections.filter(
      (d) => d.verificationStatus === "rejected" && isToday(d.detectionTimestamp),
    ),
  };
}

export function computeVehicleCounts(params: {
  visits: VehicleMovementRecord[];
  alerts: SecurityAlert[];
  detections: DetectionRecord[];
  timeZone: string;
  now?: Date;
}): VehicleCounts {
  const { visits, alerts, detections, timeZone, now = new Date() } = params;
  const groups = vehicleGroups({ visits, detections, timeZone, now });
  const isToday = dayCheck(timeZone, now);
  const checkIns = groups.checkedIn.length;
  const checkOuts = groups.checkedOut.length;

  return {
    checkIns,
    checkOuts,
    totalMovements: checkIns + checkOuts,
    inside: groups.inside.length,
    blockedAttempts: countBlockedAttempts(
      visits.filter((v) => isToday(v.exitTimestamp ?? v.entryTimestamp)),
      alerts.filter((a) => isToday(a.detectionTimestamp)),
    ),
    unauthorizedAttempts: groups.rejected.length,
  };
}

/** Movements per hour for today, from midnight up to the current hour. */
export function computeHourlyMovements(
  visits: VehicleMovementRecord[],
  timeZone: string,
  now: Date = new Date(),
): HourlyMovement[] {
  const current = localDayHour(now.toISOString(), timeZone);
  const rows = Array.from({ length: current.hour + 1 }, (_, hour) => ({
    hour: `${String(hour).padStart(2, "0")}:00`,
    checkIns: 0,
    checkOuts: 0,
  }));
  for (const visit of visits) {
    if (isBlockedAttemptVisit(visit)) continue;
    if (!visit.missingEntry) {
      const entry = localDayHour(visit.entryTimestamp, timeZone);
      if (entry.day === current.day && rows[entry.hour]) rows[entry.hour]!.checkIns += 1;
    }
    if (visit.exitTimestamp) {
      const exit = localDayHour(visit.exitTimestamp, timeZone);
      if (exit.day === current.day && rows[exit.hour]) rows[exit.hour]!.checkOuts += 1;
    }
  }
  return rows;
}
