// ============================================================================
// Enterprise Security Intelligence Platform — Phase 3
// Vehicle 360° Intelligence Engine (Sections 12–16)
// - Summed daily valid presence intervals (NEVER last_exit - first_entry)
// - Multi-visit same-day, overnight splitting, cross-gate exits, Unresolved states
// - Camera-coverage-aware Monthly Presence Calendar (never false absence)
// - All 12 interactive graphical analytics series + date-range comparison
// ============================================================================

import type { DetectionRecord, VehicleColor, VehicleType } from "./anpr-types";
import type {
  EnterpriseVehicleClass,
  EnterpriseVehicleMeta,
  VehicleAccessPermission,
  VehicleAssociationRecord,
} from "./master-data-types";
import { compactPlateKey, toEnterpriseVehicleClass } from "./master-data-engine";
import { computeParkingDuration } from "./movement-engine";
import type {
  BlacklistRecord,
  PresenceSessionStatus,
  SecurityAlert,
  VehicleMovementRecord,
  VehicleRecord,
} from "./registry-types";
import type { EnterpriseIncidentRecord } from "./soc-engine";
import type { CameraRecord } from "./types";

export interface MonitoringOutageWindow {
  cameraId: string;
  locationId?: string;
  startedAt: string;
  endedAt: string;
}

export interface VehicleMovementHistoryRow {
  id: string;
  date: string; // YYYY-MM-DD in target timezone
  checkIn: string | null; // ISO or null when missing entry
  checkOut: string | null; // ISO or null when active or missing exit
  durationMinutes: number | null; // null for unresolved
  durationFormatted: string;
  entryGate: string;
  exitGate: string;
  location: string;
  vehicleType: VehicleType;
  vehicleColor: VehicleColor;
  category: string;
  verificationStatus: string;
  status: "Active" | "Completed" | "Unresolved" | "Estimated";
  sessionStatus: PresenceSessionStatus;
  isOvernight: boolean;
  isOverstay: boolean;
  entrySnapshotUrl: string;
  exitSnapshotUrl: string | null;
}

export type PresenceCalendarDayKind =
  | "detected"
  | "not_detected"
  | "multiple_visits"
  | "overnight_stay"
  | "incomplete_record"
  | "monitoring_unavailable";

export interface PresenceCalendarDay {
  date: string; // YYYY-MM-DD
  dayOfMonth: number;
  dayOfWeek: number; // 1=Mon..7=Sun
  kind: PresenceCalendarDayKind;
  visitCount: number;
  summedDwellMinutes: number;
  hasUnresolved: boolean;
  hasOvernight: boolean;
  monitoringUnavailable: boolean;
  isExpectedDay: boolean;
  scheduleDeviation: boolean; // true only when expected & not detected & monitoring WAS available
  sessions: VehicleMovementHistoryRow[];
}

export interface VehicleAttributeObservation {
  timestamp: string;
  observedType: string;
  observedColor: string;
  confidence: number;
  cameraName: string;
  matchesBaseline: boolean;
}

export interface Vehicle360Analytics {
  plateNumber: string;
  normalizedKey: string;
  vehicleClass: EnterpriseVehicleClass;
  registeredType: VehicleType;
  registeredColor: VehicleColor;
  make: string;
  model: string;
  registrationSource: string;
  verificationStatus: string;
  associatedPersonOrCompany: string;
  associations: VehicleAssociationRecord[];
  permissions: VehicleAccessPermission[];

  // Lifecycle & KPI rollups
  firstDetectedDate: string | null;
  mostRecentDetection: string | null;
  totalVisits: number;
  visitsToday: number;
  visitsLast7Days: number;
  visitsLast30Days: number;
  visitsLast90Days: number;
  totalCheckIns: number;
  totalCheckOuts: number;
  unresolvedCount: number;
  avgDailyDwellMinutes: number;
  avgDailyDwellFormatted: string;
  maxDailyDwellMinutes: number;
  maxDailyDwellFormatted: string;
  minDailyDwellMinutes: number;
  minDailyDwellFormatted: string;
  totalTimeOnPremisesMinutes: number;
  totalTimeOnPremisesFormatted: string;
  frequentEntryGates: Array<{ gate: string; count: number }>;
  frequentExitGates: Array<{ gate: string; count: number }>;
  frequentLocations: Array<{ location: string; count: number }>;
  currentPresenceStatus: "Inside" | "Outside" | "Watchlisted" | "Overstayed" | "Unresolved";
  lastConfirmedLocation: string;

  // Complete Movement History
  movementHistory: VehicleMovementHistoryRow[];
  attributeHistory: VehicleAttributeObservation[];
  alerts: SecurityAlert[];
  incidents: EnterpriseIncidentRecord[];

  // 12 Interactive Charts Datasets
  charts: {
    dailyVisitFrequency: Array<{ date: string; visits: number; compareVisits?: number }>;
    weeklyMonthlyTrends: Array<{ period: string; visits: number; dwellHours: number }>;
    dailyDwellTime: Array<{
      date: string;
      dwellMinutes: number;
      dwellHours: number;
      visits: number;
    }>;
    entryTimeDistribution: Array<{ hour: string; count: number }>;
    exitTimeDistribution: Array<{ hour: string; count: number }>;
    hourlyActivity: Array<{ hour: string; entries: number; exits: number; total: number }>;
    dayOfWeekActivity: Array<{ day: string; visits: number; dwellMinutes: number }>;
    gateUsageDistribution: Array<{ gate: string; entries: number; exits: number; total: number }>;
    locationMovement: Array<{ location: string; visits: number; dwellHours: number }>;
    calendarHeatmap: Array<{
      date: string;
      count: number;
      dwellMinutes: number;
      level: 0 | 1 | 2 | 3 | 4;
    }>;
    attributeConsistency: Array<{
      date: string;
      consistentCount: number;
      mismatchCount: number;
      observedLabel: string;
    }>;
    anomalyFrequency: Array<{ date: string; alerts: number; critical: number; high: number }>;
  };

  // Date-range comparison summary
  comparison: {
    currentRangeVisits: number;
    previousRangeVisits: number;
    visitsDeltaPercent: number | null;
    currentRangeDwellMinutes: number;
    previousRangeDwellMinutes: number;
    dwellDeltaPercent: number | null;
  };
}

/**
 * Formats an ISO timestamp as YYYY-MM-DD in the given IANA timezone.
 */
export function dateKeyInTimezone(iso: string, timeZone = "Asia/Kolkata"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(d);
    const y = parts.find((p) => p.type === "year")?.value ?? "1970";
    const m = parts.find((p) => p.type === "month")?.value ?? "01";
    const day = parts.find((p) => p.type === "day")?.value ?? "01";
    return `${y}-${m}-${day}`;
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/**
 * Extracts hour (0..23) in target timezone.
 */
export function hourInTimezone(iso: string, timeZone = "Asia/Kolkata"): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  try {
    const raw = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      hour12: false,
    }).format(d);
    const h = Number(raw);
    return Number.isFinite(h) ? h % 24 : d.getUTCHours();
  } catch {
    return d.getUTCHours();
  }
}

export function formatMinutesHuman(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return "0m";
  const rounded = Math.round(totalMinutes);
  const days = Math.floor(rounded / 1440);
  const hours = Math.floor((rounded % 1440) / 60);
  const mins = rounded % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
}

/**
 * Core Section 14 algorithm:
 * Sums ONLY valid presence intervals clipped to each calendar day (YYYY-MM-DD in timeZone).
 * - Multi-visit same day sums each distinct visit interval (excludes outside gaps!).
 * - Overnight stays split accurately across midnight boundaries into each respective day.
 * - Incomplete/Unresolved sessions (missing entry or missing exit) are NEVER fabricated.
 */
export function computeSummedDailyDwellByDate(
  visits: VehicleMovementRecord[],
  timeZone = "Asia/Kolkata",
  nowMs: number = Date.now(),
): Map<string, { minutes: number; validSessionCount: number; unresolvedCount: number }> {
  const map = new Map<
    string,
    { minutes: number; validSessionCount: number; unresolvedCount: number }
  >();

  const addDay = (key: string, deltaMins: number, isValid: boolean, isUnresolved: boolean) => {
    const cur = map.get(key) ?? { minutes: 0, validSessionCount: 0, unresolvedCount: 0 };
    cur.minutes += deltaMins;
    if (isValid) cur.validSessionCount += 1;
    if (isUnresolved) cur.unresolvedCount += 1;
    map.set(key, cur);
  };

  for (const v of visits) {
    const isUnresolved =
      v.missingEntry ||
      v.missingExit ||
      v.sessionStatus === "UNRESOLVED_MISSING_ENTRY" ||
      v.sessionStatus === "UNRESOLVED_MISSING_EXIT";

    if (isUnresolved) {
      const refIso = v.exitTimestamp ?? v.entryTimestamp;
      if (refIso) addDay(dateKeyInTimezone(refIso, timeZone), 0, false, true);
      continue;
    }

    const startMs = new Date(v.entryTimestamp).getTime();
    const endMs = v.exitTimestamp
      ? new Date(v.exitTimestamp).getTime()
      : v.status === "ACTIVE"
        ? nowMs
        : Number.NaN;

    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
      addDay(dateKeyInTimezone(v.entryTimestamp, timeZone), 0, false, true);
      continue;
    }

    // Walk day-by-day across [startMs, endMs] using 1-minute or boundary slicing in target timezone
    const startKey = dateKeyInTimezone(new Date(startMs).toISOString(), timeZone);
    const endKey = dateKeyInTimezone(new Date(endMs).toISOString(), timeZone);

    if (startKey === endKey) {
      const mins = Math.round((endMs - startMs) / 60000);
      addDay(startKey, Math.max(0, mins), true, false);
    } else {
      // Split accurately across calendar day boundaries in target timezone
      let cursor = startMs;
      let safety = 0;
      while (cursor < endMs && safety < 400) {
        safety++;
        const curKey = dateKeyInTimezone(new Date(cursor).toISOString(), timeZone);
        // Binary search exact millisecond of next day boundary (within 1 minute precision)
        let lo = cursor;
        let hi = Math.min(endMs, cursor + 26 * 3600 * 1000);
        if (dateKeyInTimezone(new Date(hi).toISOString(), timeZone) === curKey) {
          const mins = Math.round((hi - cursor) / 60000);
          addDay(curKey, Math.max(0, mins), true, false);
          cursor = hi;
          break;
        }
        while (hi - lo > 60_000) {
          const mid = Math.floor((lo + hi) / 2);
          if (dateKeyInTimezone(new Date(mid).toISOString(), timeZone) === curKey) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        const mins = Math.round((hi - cursor) / 60000);
        addDay(curKey, Math.max(0, mins), true, false);
        cursor = hi;
      }
    }
  }

  return map;
}

/**
 * Resolves a single movement record into a strict VehicleMovementHistoryRow
 * without fabricating missing check-in or check-out timestamps.
 */
export function toMovementHistoryRow(
  v: VehicleMovementRecord,
  camerasById: Map<string, CameraRecord>,
  timeZone = "Asia/Kolkata",
): VehicleMovementHistoryRow {
  const entryCam = camerasById.get(v.entryCameraId);
  const exitCam = v.exitCameraId ? camerasById.get(v.exitCameraId) : undefined;
  const location = entryCam?.location ?? exitCam?.location ?? "Primary Site";

  const isMissingEntry =
    v.missingEntry ||
    v.sessionStatus === "UNRESOLVED_MISSING_ENTRY" ||
    v.entryCameraId === "UNKNOWN";
  const isMissingExit = v.missingExit || v.sessionStatus === "UNRESOLVED_MISSING_EXIT";

  const checkIn = isMissingEntry ? null : v.entryTimestamp;
  const checkOut = isMissingExit ? null : v.exitTimestamp;

  const sessionStatus: PresenceSessionStatus = isMissingEntry
    ? "UNRESOLVED_MISSING_ENTRY"
    : isMissingExit
      ? "UNRESOLVED_MISSING_EXIT"
      : (v.sessionStatus ?? (v.status === "ACTIVE" ? "ACTIVE" : "COMPLETED"));

  let displayStatus: VehicleMovementHistoryRow["status"] = "Completed";
  if (sessionStatus === "UNRESOLVED_MISSING_ENTRY" || sessionStatus === "UNRESOLVED_MISSING_EXIT") {
    displayStatus = "Unresolved";
  } else if (sessionStatus === "ESTIMATED") {
    displayStatus = "Estimated";
  } else if (v.status === "ACTIVE") {
    displayStatus = "Active";
  }

  let durationMinutes: number | null = v.durationMinutes;
  let durationFormatted: string = v.durationFormatted ?? "—";

  if (displayStatus === "Unresolved") {
    durationMinutes = null;
    durationFormatted = isMissingEntry ? "Unresolved (Missing Entry)" : "Unresolved (Missing Exit)";
  } else if (checkIn && checkOut) {
    const calc = computeParkingDuration(checkIn, checkOut);
    durationMinutes = calc.durationMinutes;
    durationFormatted = calc.durationFormatted;
  } else if (checkIn && v.status === "ACTIVE") {
    const calc = computeParkingDuration(checkIn, new Date().toISOString());
    durationMinutes = calc.durationMinutes;
    durationFormatted = `${calc.durationFormatted} (live)`;
  }

  const refDate = checkIn ?? checkOut ?? v.createdAt;
  const isOvernight = Boolean(
    v.isOvernight ||
    (checkIn &&
      checkOut &&
      dateKeyInTimezone(checkIn, timeZone) !== dateKeyInTimezone(checkOut, timeZone)),
  );

  return {
    id: v.id,
    date: dateKeyInTimezone(refDate, timeZone),
    checkIn,
    checkOut,
    durationMinutes,
    durationFormatted,
    entryGate: isMissingEntry ? "Unrecorded Entry" : v.entryCameraName,
    exitGate: checkOut
      ? (v.exitCameraName ?? "Gate Exit")
      : isMissingExit
        ? "Unrecorded Exit"
        : "—",
    location,
    vehicleType: v.vehicleType,
    vehicleColor: v.vehicleColor,
    category: v.vehicleCategory,
    verificationStatus: v.verificationStatus ?? "auto_verified",
    status: displayStatus,
    sessionStatus,
    isOvernight,
    isOverstay: v.isOverstay,
    entrySnapshotUrl: v.entrySnapshotUrl,
    exitSnapshotUrl: v.exitSnapshotUrl,
  };
}

/**
 * Builds the camera-coverage-aware Monthly Presence Calendar for a vehicle (Section 15).
 */
export function buildVehicleMonthlyCalendar(params: {
  year: number;
  monthIndex0: number; // 0=Jan..11=Dec
  movementRows: VehicleMovementHistoryRow[];
  dailyDwell: Map<string, { minutes: number; validSessionCount: number; unresolvedCount: number }>;
  outageWindows: MonitoringOutageWindow[];
  expectedWeekdays?: number[] | undefined; // 1=Mon..7=Sun from approved schedule
  timeZone?: string | undefined;
}): PresenceCalendarDay[] {
  const { year, monthIndex0, movementRows, dailyDwell, outageWindows, expectedWeekdays } = params;
  const tz = params.timeZone ?? "Asia/Kolkata";
  const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
  const result: PresenceCalendarDay[] = [];

  const outageDateKeys = new Set<string>();
  for (const w of outageWindows) {
    const s = new Date(w.startedAt).getTime();
    const e = new Date(w.endedAt).getTime();
    if (Number.isNaN(s) || Number.isNaN(e)) continue;
    for (let t = s; t <= e; t += 12 * 3600 * 1000) {
      outageDateKeys.add(dateKeyInTimezone(new Date(t).toISOString(), tz));
    }
    outageDateKeys.add(dateKeyInTimezone(w.endedAt, tz));
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${year}-${String(monthIndex0 + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const dObj = new Date(year, monthIndex0, day);
    const jsDow = dObj.getDay();
    const isoDow = jsDow === 0 ? 7 : jsDow;

    const sessions = movementRows.filter((r) => r.date === dateStr);
    const dwellInfo = dailyDwell.get(dateStr);
    const hasUnresolved = sessions.some((s) => s.status === "Unresolved");
    const hasOvernight = sessions.some((s) => s.isOvernight);
    const monitoringUnavailable = outageDateKeys.has(dateStr);
    const isExpectedDay = Boolean(expectedWeekdays && expectedWeekdays.includes(isoDow));

    let kind: PresenceCalendarDayKind = "not_detected";
    if (hasUnresolved) {
      kind = "incomplete_record";
    } else if (hasOvernight) {
      kind = "overnight_stay";
    } else if (sessions.length > 1) {
      kind = "multiple_visits";
    } else if (sessions.length === 1 || (dwellInfo && dwellInfo.minutes > 0)) {
      kind = "detected";
    } else if (monitoringUnavailable) {
      // Never classify monitoring unavailability as confirmed absence!
      kind = "monitoring_unavailable";
    } else {
      kind = "not_detected";
    }

    // Deviation applies ONLY when an approved expected schedule exists AND monitoring was available
    const scheduleDeviation = isExpectedDay && kind === "not_detected" && !monitoringUnavailable;

    result.push({
      date: dateStr,
      dayOfMonth: day,
      dayOfWeek: isoDow,
      kind,
      visitCount: sessions.length,
      summedDwellMinutes: dwellInfo?.minutes ?? 0,
      hasUnresolved,
      hasOvernight,
      monitoringUnavailable,
      isExpectedDay,
      scheduleDeviation,
      sessions,
    });
  }

  return result;
}

/**
 * Computes the complete Vehicle 360° Intelligence Profile for any plate number.
 */
export function computeVehicle360Profile(params: {
  plateNumber: string;
  vehicles: VehicleRecord[];
  visits: VehicleMovementRecord[];
  detections: DetectionRecord[];
  blacklist: BlacklistRecord[];
  alerts: SecurityAlert[];
  incidents: EnterpriseIncidentRecord[];
  cameras: CameraRecord[];
  associations?: VehicleAssociationRecord[] | undefined;
  permissions?: VehicleAccessPermission[] | undefined;
  vehicleMeta?: EnterpriseVehicleMeta | undefined;
  rangeDays?: number | undefined; // default 30
  timeZone?: string | undefined;
  nowMs?: number | undefined;
}): Vehicle360Analytics {
  const tz = params.timeZone ?? "Asia/Kolkata";
  const nowMs = params.nowMs ?? Date.now();
  const rangeDays = params.rangeDays ?? 30;
  const plateKey = compactPlateKey(params.plateNumber);

  const camerasById = new Map<string, CameraRecord>();
  for (const c of params.cameras) {
    camerasById.set(c.cameraId, c);
    camerasById.set(c.id, c);
  }

  const regVehicle = params.vehicles.find(
    (v) => compactPlateKey(v.normalizedPlate || v.registrationNumber) === plateKey,
  );
  const activeBlacklist = params.blacklist.find(
    (b) =>
      b.status === "ACTIVE" && compactPlateKey(b.normalizedPlate || b.vehicleNumber) === plateKey,
  );
  const matchingVisits = params.visits
    .filter((v) => compactPlateKey(v.normalizedPlate || v.plateNumber) === plateKey)
    .sort((a, b) => new Date(b.entryTimestamp).getTime() - new Date(a.entryTimestamp).getTime());
  const matchingDetections = params.detections
    .filter((d) => compactPlateKey(d.plateNumber) === plateKey)
    .sort(
      (a, b) => new Date(b.detectionTimestamp).getTime() - new Date(a.detectionTimestamp).getTime(),
    );
  const matchingAlerts = params.alerts.filter((a) => compactPlateKey(a.vehicleNumber) === plateKey);
  const matchingIncidents = params.incidents.filter(
    (inc) => compactPlateKey(inc.vehicleNumber) === plateKey,
  );
  const associations = (params.associations ?? []).filter(
    (a) => compactPlateKey(a.normalizedPlate) === plateKey,
  );
  const permissions = (params.permissions ?? []).filter(
    (p) => compactPlateKey(p.normalizedPlate) === plateKey,
  );

  const displayPlate =
    regVehicle?.registrationNumber ??
    matchingVisits[0]?.plateNumber ??
    matchingDetections[0]?.plateNumber ??
    params.plateNumber.toUpperCase();

  const vehicleClass =
    params.vehicleMeta?.vehicleClass ??
    toEnterpriseVehicleClass(
      regVehicle?.vehicleCategory ?? matchingVisits[0]?.vehicleCategory ?? "Unregistered",
      Boolean(activeBlacklist),
    );

  const registeredType: VehicleType =
    params.vehicleMeta?.vehicleType ??
    regVehicle?.vehicleType ??
    matchingVisits[0]?.vehicleType ??
    matchingDetections[0]?.vehicleType ??
    "Car";
  const registeredColor: VehicleColor =
    params.vehicleMeta?.vehicleColor ??
    regVehicle?.vehicleColor ??
    matchingVisits[0]?.vehicleColor ??
    matchingDetections[0]?.vehicleColor ??
    "Unknown";

  const activeAssocNames = associations.filter((a) => a.isActive).map((a) => a.subjectName);
  const associatedPersonOrCompany =
    activeAssocNames.length > 0
      ? activeAssocNames.join(", ")
      : (regVehicle?.ownerName ?? matchingVisits[0]?.ownerName ?? "Unregistered");

  const movementHistory = matchingVisits.map((v) => toMovementHistoryRow(v, camerasById, tz));
  const dailyDwell = computeSummedDailyDwellByDate(matchingVisits, tz, nowMs);

  // Timestamps & window rollups
  const allTimestamps = [
    ...matchingVisits.map((v) => v.entryTimestamp),
    ...matchingVisits.flatMap((v) => (v.exitTimestamp ? [v.exitTimestamp] : [])),
    ...matchingDetections.map((d) => d.detectionTimestamp),
  ]
    .filter(Boolean)
    .sort();

  const firstDetectedDate = allTimestamps[0] ?? null;
  const mostRecentDetection = allTimestamps[allTimestamps.length - 1] ?? null;

  const todayKey = dateKeyInTimezone(new Date(nowMs).toISOString(), tz);
  const ms7d = nowMs - 7 * 86400 * 1000;
  const ms30d = nowMs - 30 * 86400 * 1000;
  const ms90d = nowMs - 90 * 86400 * 1000;

  let visitsToday = 0;
  let visitsLast7Days = 0;
  let visitsLast30Days = 0;
  let visitsLast90Days = 0;
  let totalCheckIns = 0;
  let totalCheckOuts = 0;
  let unresolvedCount = 0;

  const entryGateCounts = new Map<string, number>();
  const exitGateCounts = new Map<string, number>();
  const locationCounts = new Map<string, { visits: number; dwellMins: number }>();

  for (const row of movementHistory) {
    if (row.checkIn) totalCheckIns += 1;
    if (row.checkOut) totalCheckOuts += 1;
    if (row.status === "Unresolved") unresolvedCount += 1;

    const tsMs = new Date(row.checkIn ?? row.checkOut ?? "").getTime();
    if (row.date === todayKey) visitsToday += 1;
    if (!Number.isNaN(tsMs)) {
      if (tsMs >= ms7d) visitsLast7Days += 1;
      if (tsMs >= ms30d) visitsLast30Days += 1;
      if (tsMs >= ms90d) visitsLast90Days += 1;
    }

    if (row.entryGate && row.entryGate !== "Unrecorded Entry") {
      entryGateCounts.set(row.entryGate, (entryGateCounts.get(row.entryGate) ?? 0) + 1);
    }
    if (row.exitGate && row.exitGate !== "—" && row.exitGate !== "Unrecorded Exit") {
      exitGateCounts.set(row.exitGate, (exitGateCounts.get(row.exitGate) ?? 0) + 1);
    }
    const loc = locationCounts.get(row.location) ?? { visits: 0, dwellMins: 0 };
    loc.visits += 1;
    if (row.durationMinutes !== null) loc.dwellMins += row.durationMinutes;
    locationCounts.set(row.location, loc);
  }

  // Summed daily dwell stats (across days with valid presence)
  const validDailyMinutes = [...dailyDwell.values()]
    .filter((d) => d.validSessionCount > 0)
    .map((d) => d.minutes);
  const totalTimeOnPremisesMinutes = validDailyMinutes.reduce((a, b) => a + b, 0);
  const avgDailyDwellMinutes =
    validDailyMinutes.length > 0
      ? Math.round(totalTimeOnPremisesMinutes / validDailyMinutes.length)
      : 0;
  const maxDailyDwellMinutes = validDailyMinutes.length > 0 ? Math.max(...validDailyMinutes) : 0;
  const minDailyDwellMinutes = validDailyMinutes.length > 0 ? Math.min(...validDailyMinutes) : 0;

  const activeVisit = matchingVisits.find((v) => v.status === "ACTIVE");
  const currentPresenceStatus: Vehicle360Analytics["currentPresenceStatus"] = activeBlacklist
    ? "Watchlisted"
    : activeVisit?.isOverstay
      ? "Overstayed"
      : activeVisit
        ? "Inside"
        : movementHistory[0]?.status === "Unresolved"
          ? "Unresolved"
          : "Outside";

  const lastConfirmedLocation = activeVisit
    ? `${camerasById.get(activeVisit.entryCameraId)?.location ?? "Primary Site"} · ${activeVisit.entryCameraName}`
    : movementHistory[0]
      ? `${movementHistory[0].location} · ${movementHistory[0].exitGate !== "—" ? movementHistory[0].exitGate : movementHistory[0].entryGate}`
      : "No gate sighting recorded";

  // Attribute consistency history
  const attributeHistory: VehicleAttributeObservation[] = matchingDetections.map((d) => ({
    timestamp: d.detectionTimestamp,
    observedType: d.vehicleType,
    observedColor: d.vehicleColor,
    confidence: d.confidence,
    cameraName: d.cameraName,
    matchesBaseline:
      d.vehicleType === registeredType &&
      (registeredColor === "Unknown" ||
        d.vehicleColor === "Unknown" ||
        d.vehicleColor.toLowerCase() === registeredColor.toLowerCase()),
  }));

  // Date-range comparison (Current N days vs Previous N days)
  const rangeStartMs = nowMs - rangeDays * 86400 * 1000;
  const prevRangeStartMs = rangeStartMs - rangeDays * 86400 * 1000;

  let currentRangeVisits = 0;
  let previousRangeVisits = 0;
  let currentRangeDwellMinutes = 0;
  let previousRangeDwellMinutes = 0;

  for (const row of movementHistory) {
    const ms = new Date(row.checkIn ?? row.checkOut ?? "").getTime();
    if (Number.isNaN(ms)) continue;
    if (ms >= rangeStartMs) {
      currentRangeVisits += 1;
      currentRangeDwellMinutes += row.durationMinutes ?? 0;
    } else if (ms >= prevRangeStartMs) {
      previousRangeVisits += 1;
      previousRangeDwellMinutes += row.durationMinutes ?? 0;
    }
  }

  const pctDelta = (cur: number, prev: number) =>
    prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null;

  // Build 12 chart series
  const dailyVisitMap = new Map<string, number>();
  for (const row of movementHistory) {
    dailyVisitMap.set(row.date, (dailyVisitMap.get(row.date) ?? 0) + 1);
  }
  const sortedDates = [...new Set([...dailyVisitMap.keys(), ...dailyDwell.keys()])].sort();

  const dailyVisitFrequency = sortedDates.slice(-rangeDays).map((date) => ({
    date,
    visits: dailyVisitMap.get(date) ?? 0,
  }));

  const weeklyMap = new Map<string, { visits: number; dwellMins: number }>();
  for (const date of sortedDates) {
    const ym = date.slice(0, 7);
    const cur = weeklyMap.get(ym) ?? { visits: 0, dwellMins: 0 };
    cur.visits += dailyVisitMap.get(date) ?? 0;
    cur.dwellMins += dailyDwell.get(date)?.minutes ?? 0;
    weeklyMap.set(ym, cur);
  }
  const weeklyMonthlyTrends = [...weeklyMap.entries()].map(([period, val]) => ({
    period,
    visits: val.visits,
    dwellHours: Number((val.dwellMins / 60).toFixed(1)),
  }));

  const dailyDwellTime = sortedDates.slice(-rangeDays).map((date) => {
    const mins = dailyDwell.get(date)?.minutes ?? 0;
    return {
      date,
      dwellMinutes: mins,
      dwellHours: Number((mins / 60).toFixed(2)),
      visits: dailyVisitMap.get(date) ?? 0,
    };
  });

  const entryByHour = new Array<number>(24).fill(0);
  const exitByHour = new Array<number>(24).fill(0);
  const DOW_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const dowStats = DOW_LABELS.map((day) => ({ day, visits: 0, dwellMinutes: 0 }));

  for (const row of movementHistory) {
    if (row.checkIn) {
      const h = hourInTimezone(row.checkIn, tz);
      entryByHour[h] = (entryByHour[h] ?? 0) + 1;
    }
    if (row.checkOut) {
      const h = hourInTimezone(row.checkOut, tz);
      exitByHour[h] = (exitByHour[h] ?? 0) + 1;
    }
    const dObj = new Date(`${row.date}T12:00:00Z`);
    const jsDow = dObj.getUTCDay();
    const idx = jsDow === 0 ? 6 : jsDow - 1;
    const slot = dowStats[idx];
    if (slot) {
      slot.visits += 1;
      slot.dwellMinutes += row.durationMinutes ?? 0;
    }
  }

  const entryTimeDistribution = entryByHour.map((count, h) => ({
    hour: `${String(h).padStart(2, "0")}:00`,
    count,
  }));
  const exitTimeDistribution = exitByHour.map((count, h) => ({
    hour: `${String(h).padStart(2, "0")}:00`,
    count,
  }));
  const hourlyActivity = entryByHour.map((entries, h) => ({
    hour: `${String(h).padStart(2, "0")}:00`,
    entries,
    exits: exitByHour[h] ?? 0,
    total: entries + (exitByHour[h] ?? 0),
  }));

  const allGates = new Set([...entryGateCounts.keys(), ...exitGateCounts.keys()]);
  const gateUsageDistribution = [...allGates]
    .map((gate) => {
      const entries = entryGateCounts.get(gate) ?? 0;
      const exits = exitGateCounts.get(gate) ?? 0;
      return { gate, entries, exits, total: entries + exits };
    })
    .sort((a, b) => b.total - a.total);

  const locationMovement = [...locationCounts.entries()]
    .map(([location, val]) => ({
      location,
      visits: val.visits,
      dwellHours: Number((val.dwellMins / 60).toFixed(1)),
    }))
    .sort((a, b) => b.visits - a.visits);

  const maxDayVisits = Math.max(1, ...sortedDates.map((d) => dailyVisitMap.get(d) ?? 0));
  const calendarHeatmap = sortedDates.slice(-90).map((date) => {
    const count = dailyVisitMap.get(date) ?? 0;
    const ratio = count / maxDayVisits;
    const level: 0 | 1 | 2 | 3 | 4 =
      count === 0 ? 0 : ratio <= 0.25 ? 1 : ratio <= 0.5 ? 2 : ratio <= 0.75 ? 3 : 4;
    return { date, count, dwellMinutes: dailyDwell.get(date)?.minutes ?? 0, level };
  });

  const attrByDate = new Map<string, { ok: number; bad: number; label: string }>();
  for (const obs of attributeHistory) {
    const dk = dateKeyInTimezone(obs.timestamp, tz);
    const cur = attrByDate.get(dk) ?? {
      ok: 0,
      bad: 0,
      label: `${obs.observedColor} ${obs.observedType}`,
    };
    if (obs.matchesBaseline) cur.ok += 1;
    else cur.bad += 1;
    attrByDate.set(dk, cur);
  }
  const attributeConsistency = [...attrByDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({
      date,
      consistentCount: val.ok,
      mismatchCount: val.bad,
      observedLabel: val.label,
    }));

  const anomByDate = new Map<string, { alerts: number; critical: number; high: number }>();
  for (const a of matchingAlerts) {
    const dk = dateKeyInTimezone(a.detectionTimestamp, tz);
    const cur = anomByDate.get(dk) ?? { alerts: 0, critical: 0, high: 0 };
    cur.alerts += 1;
    if (a.threatLevel === "Critical") cur.critical += 1;
    else if (a.threatLevel === "Warning") cur.high += 1;
    anomByDate.set(dk, cur);
  }
  const anomalyFrequency = [...anomByDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => ({ date, ...v }));

  return {
    plateNumber: displayPlate,
    normalizedKey: plateKey,
    vehicleClass,
    registeredType,
    registeredColor,
    make: params.vehicleMeta?.make ?? "",
    model: params.vehicleMeta?.model ?? "",
    registrationSource:
      params.vehicleMeta?.registrationSource ?? (regVehicle ? "registry" : "anpr_auto"),
    verificationStatus:
      params.vehicleMeta?.verificationStatus ?? (regVehicle ? "verified_internal" : "unverified"),
    associatedPersonOrCompany,
    associations,
    permissions,
    firstDetectedDate,
    mostRecentDetection,
    totalVisits: matchingVisits.length,
    visitsToday,
    visitsLast7Days,
    visitsLast30Days,
    visitsLast90Days,
    totalCheckIns,
    totalCheckOuts,
    unresolvedCount,
    avgDailyDwellMinutes,
    avgDailyDwellFormatted: formatMinutesHuman(avgDailyDwellMinutes),
    maxDailyDwellMinutes,
    maxDailyDwellFormatted: formatMinutesHuman(maxDailyDwellMinutes),
    minDailyDwellMinutes,
    minDailyDwellFormatted: formatMinutesHuman(minDailyDwellMinutes),
    totalTimeOnPremisesMinutes,
    totalTimeOnPremisesFormatted: formatMinutesHuman(totalTimeOnPremisesMinutes),
    frequentEntryGates: [...entryGateCounts.entries()]
      .map(([gate, count]) => ({ gate, count }))
      .sort((a, b) => b.count - a.count),
    frequentExitGates: [...exitGateCounts.entries()]
      .map(([gate, count]) => ({ gate, count }))
      .sort((a, b) => b.count - a.count),
    frequentLocations: locationMovement.map((l) => ({ location: l.location, count: l.visits })),
    currentPresenceStatus,
    lastConfirmedLocation,
    movementHistory,
    attributeHistory,
    alerts: matchingAlerts,
    incidents: matchingIncidents,
    charts: {
      dailyVisitFrequency,
      weeklyMonthlyTrends,
      dailyDwellTime,
      entryTimeDistribution,
      exitTimeDistribution,
      hourlyActivity,
      dayOfWeekActivity: dowStats,
      gateUsageDistribution,
      locationMovement,
      calendarHeatmap,
      attributeConsistency,
      anomalyFrequency,
    },
    comparison: {
      currentRangeVisits,
      previousRangeVisits,
      visitsDeltaPercent: pctDelta(currentRangeVisits, previousRangeVisits),
      currentRangeDwellMinutes,
      previousRangeDwellMinutes,
      dwellDeltaPercent: pctDelta(currentRangeDwellMinutes, previousRangeDwellMinutes),
    },
  };
}
