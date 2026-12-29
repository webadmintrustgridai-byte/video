import { remember } from "./remember";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ALL_VEHICLE_TYPES,
  normalizeVehicleType,
  VEHICLE_TYPE_LABELS,
  type DetectionRecord,
  type VehicleColor,
  type VehicleType,
} from "./anpr-types";
import type {
  AnalyticsGlobalFilters,
  AnalyticsKpiSummary,
  AnalyticsTimeRange,
  CameraMovementHeatmapRow,
  CameraTrafficStat,
  DailyTrafficDataPoint,
  HeatmapAnalytics,
  HeatmapIntensityLevel,
  HourlyTrafficDataPoint,
  IngressEgressSummary,
  LiveMonitoringSummary,
  LiveMonitoringVehicleItem,
  MonthlyTrafficDataPoint,
  OperationalAnalyticsReportData,
  ParkingAnalyticsSummary,
  PeakTrafficHour,
  RepeatVehicleAnalytics,
  StayDurationAnalytics,
  StayDurationBucket,
  TimeWindowPreset,
  TimingPeriodStat,
  TrafficFlowAnalytics,
  VehicleColorDistribution,
  VehicleTypeDistribution,
  VehicleTypeHeatmapData,
  WeeklyHourlyHeatmapCell,
  WeeklyTrafficDataPoint,
} from "./analytics-types";
import { isBlockedAttemptVisit } from "./gate-counts";
import type { SecurityAlert, VehicleMovementRecord, VehicleRecord } from "./registry-types";
import type { CameraRecord } from "./types";

export interface DateRangeBounds {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  startIso: string;
  endIso: string;
}

const WEEKDAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const SUNDAY_FIRST_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
const TIME_BLOCKS = [
  { label: "00-04", start: 0, end: 3 },
  { label: "04-08", start: 4, end: 7 },
  { label: "08-12", start: 8, end: 11 },
  { label: "12-16", start: 12, end: 15 },
  { label: "16-20", start: 16, end: 19 },
  { label: "20-24", start: 20, end: 23 },
] as const;

function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function isUnknownPlateNumber(plate: string | null | undefined): boolean {
  if (!plate) return true;
  const cleaned = plate.trim().toUpperCase().replace(/\s+/g, "");
  if (cleaned.length < 4) return true;
  return (
    cleaned === "UNKNOWN" ||
    cleaned === "UNREADABLE" ||
    cleaned === "NOPLATE" ||
    cleaned === "N/A" ||
    cleaned === "NONE" ||
    cleaned === "----" ||
    cleaned.startsWith("UNKNOWN") ||
    cleaned.startsWith("UNREAD")
  );
}

export function normalizePlateKey(plate: string | null | undefined): string {
  if (!plate) return "";
  return plate
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

interface DateParts {
  dateStr: string;
  hour: number;
  minute: number;
  dayName: string; // "Sun".."Sat"
  monthIndex: number; // 0..11
}

export const getDatePartsInTimezone = remember((iso, timezone): DateParts => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) {
    return { dateStr: "1970-01-01", hour: 0, minute: 0, dayName: "Thu", monthIndex: 0 };
  }

  if (!timezone || timezone === "UTC") {
    return {
      dateStr: d.toISOString().slice(0, 10),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      dayName: SUNDAY_FIRST_DAYS[d.getUTCDay()]!,
      monthIndex: d.getUTCMonth(),
    };
  }

  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    });
    const parts = formatter.formatToParts(d);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    const year = get("year");
    const month = get("month");
    const day = get("day");
    const rawHour = Number(get("hour"));
    const rawMin = Number(get("minute"));
    const hour = Number.isFinite(rawHour) ? rawHour % 24 : d.getUTCHours();
    const minute = Number.isFinite(rawMin) ? rawMin % 60 : d.getUTCMinutes();
    const weekday = get("weekday").slice(0, 3);
    const dayName = (SUNDAY_FIRST_DAYS as readonly string[]).includes(weekday)
      ? weekday
      : SUNDAY_FIRST_DAYS[d.getUTCDay()]!;
    const monthIndex = Math.max(0, Math.min(11, Number(month) - 1));
    return {
      dateStr: `${year}-${month}-${day}`,
      hour,
      minute,
      dayName,
      monthIndex,
    };
  } catch {
    return {
      dateStr: d.toISOString().slice(0, 10),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      dayName: SUNDAY_FIRST_DAYS[d.getUTCDay()]!,
      monthIndex: d.getUTCMonth(),
    };
  }
});

function parseHhMmToMinutes(hhmm: string | undefined, fallback: number): number {
  if (!hhmm) return fallback;
  const parts = hhmm.split(":");
  if (parts.length !== 2) return fallback;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
  return Math.max(0, Math.min(1439, h * 60 + m));
}

export function resolveTimeWindow(
  preset: TimeWindowPreset | undefined,
  customStartTime?: string,
  customEndTime?: string,
): {
  startMins: number;
  endMins: number;
  isAllDay: boolean;
  label: string;
  startTime: string;
  endTime: string;
} {
  switch (preset) {
    case "morning":
      return {
        startMins: 6 * 60,
        endMins: 11 * 60 + 59,
        isAllDay: false,
        label: "Morning (06:00 – 12:00)",
        startTime: "06:00",
        endTime: "11:59",
      };
    case "afternoon":
      return {
        startMins: 12 * 60,
        endMins: 17 * 60 + 59,
        isAllDay: false,
        label: "Afternoon (12:00 – 18:00)",
        startTime: "12:00",
        endTime: "17:59",
      };
    case "evening":
      return {
        startMins: 18 * 60,
        endMins: 21 * 60 + 59,
        isAllDay: false,
        label: "Evening (18:00 – 22:00)",
        startTime: "18:00",
        endTime: "21:59",
      };
    case "night":
      return {
        startMins: 22 * 60,
        endMins: 5 * 60 + 59,
        isAllDay: false,
        label: "Night (22:00 – 06:00)",
        startTime: "22:00",
        endTime: "05:59",
      };
    case "custom_time": {
      const sStr = customStartTime || "00:00";
      const eStr = customEndTime || "23:59";
      const sMins = parseHhMmToMinutes(sStr, 0);
      const eMins = parseHhMmToMinutes(eStr, 1439);
      const isAllDay = sMins === 0 && eMins === 1439;
      return {
        startMins: sMins,
        endMins: eMins,
        isAllDay,
        label: isAllDay ? "All Timings (00:00 – 23:59)" : `Custom (${sStr} – ${eStr})`,
        startTime: sStr,
        endTime: eStr,
      };
    }
    case "all_day":
    default:
      return {
        startMins: 0,
        endMins: 1439,
        isAllDay: true,
        label: "All Timings (00:00 – 23:59)",
        startTime: "00:00",
        endTime: "23:59",
      };
  }
}

function isTimestampInTimeWindow(
  iso: string,
  timezone: string,
  win: { startMins: number; endMins: number; isAllDay: boolean },
): boolean {
  if (win.isAllDay) return true;
  const parts = getDatePartsInTimezone(iso, timezone);
  const mins = parts.hour * 60 + parts.minute;
  if (win.startMins <= win.endMins) {
    return mins >= win.startMins && mins <= win.endMins;
  }
  // Wrap-around overnight window (e.g. 22:00 -> 05:59)
  return mins >= win.startMins || mins <= win.endMins;
}

export function resolveDateRangeBounds(
  timeRange: AnalyticsTimeRange,
  customStart?: string,
  customEnd?: string,
): DateRangeBounds {
  const now = new Date();

  if (timeRange === "custom" && customStart && customEnd) {
    const orderedStart = customStart <= customEnd ? customStart : customEnd;
    const orderedEnd = customStart <= customEnd ? customEnd : customStart;
    return {
      startDate: orderedStart,
      endDate: orderedEnd,
      startIso: `${orderedStart}T00:00:00.000Z`,
      endIso: `${orderedEnd}T23:59:59.999Z`,
    };
  }

  if (timeRange === "yesterday") {
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    const dateStr = toLocalDateString(y);
    return {
      startDate: dateStr,
      endDate: dateStr,
      startIso: `${dateStr}T00:00:00.000Z`,
      endIso: `${dateStr}T23:59:59.999Z`,
    };
  }

  if (timeRange === "last_7_days") {
    const s = new Date(now);
    s.setDate(now.getDate() - 6);
    const startStr = toLocalDateString(s);
    const endStr = toLocalDateString(now);
    return {
      startDate: startStr,
      endDate: endStr,
      startIso: `${startStr}T00:00:00.000Z`,
      endIso: `${endStr}T23:59:59.999Z`,
    };
  }

  if (timeRange === "last_30_days") {
    const s = new Date(now);
    s.setDate(now.getDate() - 29);
    const startStr = toLocalDateString(s);
    const endStr = toLocalDateString(now);
    return {
      startDate: startStr,
      endDate: endStr,
      startIso: `${startStr}T00:00:00.000Z`,
      endIso: `${endStr}T23:59:59.999Z`,
    };
  }

  if (timeRange === "this_month") {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const startStr = toLocalDateString(first);
    const endStr = toLocalDateString(now);
    return {
      startDate: startStr,
      endDate: endStr,
      startIso: `${startStr}T00:00:00.000Z`,
      endIso: `${endStr}T23:59:59.999Z`,
    };
  }

  // Default: Today
  const dateStr = toLocalDateString(now);
  return {
    startDate: dateStr,
    endDate: dateStr,
    startIso: `${dateStr}T00:00:00.000Z`,
    endIso: `${dateStr}T23:59:59.999Z`,
  };
}

function resolvePreviousPeriodBounds(bounds: DateRangeBounds): DateRangeBounds {
  const startDateObj = new Date(`${bounds.startDate}T00:00:00.000Z`);
  const endDateObj = new Date(`${bounds.endDate}T00:00:00.000Z`);
  const spanDays = Math.max(
    1,
    Math.round((endDateObj.getTime() - startDateObj.getTime()) / (24 * 60 * 60 * 1000)) + 1,
  );
  const prevEnd = new Date(startDateObj.getTime() - 24 * 60 * 60 * 1000);
  const prevStart = new Date(prevEnd.getTime() - (spanDays - 1) * 24 * 60 * 60 * 1000);
  const prevStartStr = prevStart.toISOString().slice(0, 10);
  const prevEndStr = prevEnd.toISOString().slice(0, 10);
  return {
    startDate: prevStartStr,
    endDate: prevEndStr,
    startIso: `${prevStartStr}T00:00:00.000Z`,
    endIso: `${prevEndStr}T23:59:59.999Z`,
  };
}

export function formatDurationHoursMins(minutes: number): string {
  if (minutes <= 0 || isNaN(minutes)) return "0m";
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function computeHeatmapLevel(value: number, maxValue: number): HeatmapIntensityLevel {
  if (value <= 0 || maxValue <= 0) return 0;
  const ratio = value / maxValue;
  if (ratio >= 0.78) return 4; // Peak traffic
  if (ratio >= 0.5) return 3; // High traffic
  if (ratio >= 0.25) return 2; // Moderate traffic
  return 1; // Low traffic
}

function computeDelta(
  current: number,
  previous: number,
): { deltaPercent: number | null; trend: "up" | "down" | "flat" } {
  if (previous === 0 && current === 0) {
    return { deltaPercent: 0, trend: "flat" };
  }
  if (previous === 0 && current > 0) {
    return { deltaPercent: 100, trend: "up" };
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct > 0) return { deltaPercent: pct, trend: "up" };
  if (pct < 0) return { deltaPercent: pct, trend: "down" };
  return { deltaPercent: 0, trend: "flat" };
}

export function getVisitMatchedDurationMinutes(visit: VehicleMovementRecord): number | null {
  if (visit.missingEntry) return null;
  if (typeof visit.durationMinutes === "number" && visit.durationMinutes > 0) {
    return visit.durationMinutes;
  }
  if (visit.exitTimestamp) {
    const entryMs = new Date(visit.entryTimestamp).getTime();
    const exitMs = new Date(visit.exitTimestamp).getTime();
    if (Number.isFinite(entryMs) && Number.isFinite(exitMs) && exitMs > entryMs) {
      return Math.max(1, Math.round((exitMs - entryMs) / 60000));
    }
  }
  return null;
}

function matchesGlobalFiltersVisit(
  visit: VehicleMovementRecord,
  filters: AnalyticsGlobalFilters,
): boolean {
  if (filters.vehicleType && filters.vehicleType !== "ALL") {
    if (normalizeVehicleType(visit.vehicleType) !== filters.vehicleType) return false;
  }
  if (filters.vehicleColor && filters.vehicleColor !== "ALL") {
    if ((visit.vehicleColor || "Unknown") !== filters.vehicleColor) return false;
  }
  if (filters.cameraId && filters.cameraId !== "ALL") {
    if (visit.entryCameraId !== filters.cameraId && visit.exitCameraId !== filters.cameraId) {
      return false;
    }
  }
  if (filters.inOutStatus && filters.inOutStatus !== "ALL") {
    if (filters.inOutStatus === "IN" && visit.status !== "ACTIVE") return false;
    if (
      filters.inOutStatus === "OUT" &&
      visit.exitTimestamp === null &&
      visit.status !== "COMPLETED"
    ) {
      return false;
    }
    if (filters.inOutStatus === "UNMATCHED_EXIT" && !visit.missingEntry) return false;
  }
  if (filters.registrationNumber && filters.registrationNumber.trim().length > 0) {
    const needle = normalizePlateKey(filters.registrationNumber);
    const hay = normalizePlateKey(visit.normalizedPlate || visit.plateNumber);
    if (!hay.includes(needle)) return false;
  }
  return true;
}

function matchesGlobalFiltersDetection(
  det: DetectionRecord,
  filters: AnalyticsGlobalFilters,
  activePlateKeys: Set<string>,
): boolean {
  if (filters.vehicleType && filters.vehicleType !== "ALL") {
    if (normalizeVehicleType(det.vehicleType) !== filters.vehicleType) return false;
  }
  if (filters.vehicleColor && filters.vehicleColor !== "ALL") {
    if ((det.vehicleColor || "Unknown") !== filters.vehicleColor) return false;
  }
  if (filters.cameraId && filters.cameraId !== "ALL") {
    if (det.cameraId !== filters.cameraId) return false;
  }
  if (filters.inOutStatus && filters.inOutStatus !== "ALL") {
    const pKey = normalizePlateKey(det.plateNumber);
    if (filters.inOutStatus === "IN" && !activePlateKeys.has(pKey)) return false;
    if (filters.inOutStatus === "OUT" && activePlateKeys.has(pKey)) return false;
    if (filters.inOutStatus === "UNMATCHED_EXIT") return false;
  }
  if (filters.registrationNumber && filters.registrationNumber.trim().length > 0) {
    const needle = normalizePlateKey(filters.registrationNumber);
    const hay = normalizePlateKey(det.plateNumber);
    if (!hay.includes(needle)) return false;
  }
  return true;
}

/**
 * Deduplicates raw detection events to prevent duplicate camera frames within a 45s window
 * from inflating counts. Preserves unknown-plate detections individually unless explicitly suppressed.
 */
function deduplicateDetections(records: DetectionRecord[]): {
  deduplicated: DetectionRecord[];
  suppressedCount: number;
} {
  let suppressedCount = 0;
  const sorted = [...records].sort(
    (a, b) => new Date(a.detectionTimestamp).getTime() - new Date(b.detectionTimestamp).getTime(),
  );
  const lastSeenByKey = new Map<string, number>();
  const deduplicated: DetectionRecord[] = [];

  for (const rec of sorted) {
    if (rec.isDuplicateSuppressed) {
      suppressedCount += 1;
      continue;
    }
    const ts = new Date(rec.detectionTimestamp).getTime();
    if (!isUnknownPlateNumber(rec.plateNumber)) {
      const key = `${rec.cameraId}::${normalizePlateKey(rec.plateNumber)}`;
      const prevTs = lastSeenByKey.get(key);
      if (prevTs !== undefined && Math.abs(ts - prevTs) < 45_000) {
        suppressedCount += 1;
        continue;
      }
      lastSeenByKey.set(key, ts);
    }
    deduplicated.push(rec);
  }

  return { deduplicated, suppressedCount };
}

/**
 * Computes comprehensive enterprise analytics dataset using actual database/state records.
 * Integrates directly with Supabase when available, or executes against the active
 * persistent state records. Never returns hardcoded or random chart data.
 */
export async function computeOperationalAnalytics(params: {
  timeRange: AnalyticsTimeRange;
  customStart?: string;
  customEnd?: string;
  filters?: AnalyticsGlobalFilters;
  timezone?: string;
  supabaseClient?: SupabaseClient | null;
  localVisits: VehicleMovementRecord[];
  localDetections: DetectionRecord[];
  localVehicles: VehicleRecord[];
  localAlerts: SecurityAlert[];
  cameras: CameraRecord[];
  parkingCapacity?: number | null;
  zoneCapacities?: Record<string, number>;
}): Promise<OperationalAnalyticsReportData> {
  const {
    timeRange,
    customStart,
    customEnd,
    filters = {},
    timezone = "UTC",
    supabaseClient,
    localVisits,
    localDetections,
    localVehicles,
    localAlerts,
    cameras,
    parkingCapacity = null,
    zoneCapacities = {},
  } = params;

  const bounds = resolveDateRangeBounds(timeRange, customStart, customEnd);
  const prevBounds = resolvePreviousPeriodBounds(bounds);

  let visits = localVisits;
  let detections = localDetections;
  let vehicles = localVehicles;
  let alerts = localAlerts;

  // 1. Fetch live records from Supabase if client is active (including previous period for trends)
  if (supabaseClient) {
    try {
      const [visitsRes, detectionsRes, vehiclesRes, alertsRes] = await Promise.all([
        supabaseClient
          .from("visits")
          .select("*")
          .gte("entry_timestamp", prevBounds.startIso)
          .lte("entry_timestamp", bounds.endIso)
          .limit(3000),
        supabaseClient
          .from("detections")
          .select("*")
          .gte("detection_timestamp", prevBounds.startIso)
          .lte("detection_timestamp", bounds.endIso)
          .limit(3000),
        supabaseClient.from("vehicles").select("*").limit(1000),
        supabaseClient
          .from("security_alerts")
          .select("*")
          .gte("detection_timestamp", bounds.startIso)
          .lte("detection_timestamp", bounds.endIso)
          .limit(500),
      ]);

      if (visitsRes.data && visitsRes.data.length > 0) {
        visits = visitsRes.data.map((r) => ({
          id: String(r.id),
          plateNumber: String(r.plate_number),
          normalizedPlate: String(r.normalized_plate || r.plate_number),
          vehicleId: r.vehicle_id ? String(r.vehicle_id) : null,
          vehicleCategory: r.vehicle_category || "Visitor",
          ownerName: r.owner_name || null,
          departmentOrFlat: r.department_flat || null,
          vehicleType: normalizeVehicleType(r.vehicle_type),
          vehicleColor: (r.vehicle_color || "Unknown") as VehicleColor,
          entryTimestamp: String(r.entry_timestamp),
          entryCameraId: String(r.entry_camera_id),
          entryCameraName: String(r.entry_camera_name || r.entry_camera_id),
          entrySnapshotUrl: String(r.entry_snapshot_url || ""),
          exitTimestamp: r.exit_timestamp ? String(r.exit_timestamp) : null,
          exitCameraId: r.exit_camera_id ? String(r.exit_camera_id) : null,
          exitCameraName: r.exit_camera_name ? String(r.exit_camera_name) : null,
          exitSnapshotUrl: r.exit_snapshot_url ? String(r.exit_snapshot_url) : null,
          durationMinutes: r.duration_minutes ?? null,
          durationFormatted: r.duration_minutes
            ? formatDurationHoursMins(r.duration_minutes)
            : null,
          status: r.status || "COMPLETED",
          parkingCharge: Number(r.parking_charge ?? 0),
          isOverstay: Boolean(r.is_overstay),
          missingEntry: Boolean(r.missing_entry),
          barrierAction: r.barrier_action || "ALLOWED",
          notes: String(r.notes || ""),
          createdAt: String(r.created_at || r.entry_timestamp),
          updatedAt: String(r.updated_at || r.entry_timestamp),
        }));
      }

      if (detectionsRes.data && detectionsRes.data.length > 0) {
        detections = detectionsRes.data.map((d) => ({
          id: String(d.id),
          cameraId: String(d.camera_id),
          cameraName: String(d.camera_id),
          cameraLocation: "Main campus",
          zone: "Perimeter",
          plateNumber: String(d.plate_number),
          rawOcrText: String(d.raw_ocr_text || d.plate_number),
          confidence: Number(d.confidence ?? 95),
          confidenceTier:
            Number(d.confidence ?? 95) >= 90
              ? "high"
              : Number(d.confidence ?? 95) >= 75
                ? "medium"
                : "low",
          vehicleType: normalizeVehicleType(d.vehicle_type),
          vehicleColor: (d.vehicle_color || "Unknown") as VehicleColor,
          vehicleSnapshotUrl: String(d.vehicle_snapshot_url || ""),
          plateSnapshotUrl: String(d.plate_snapshot_url || ""),
          detectionTimestamp: String(d.detection_timestamp),
          verificationStatus: d.verification_status || "verified",
          processingStatus: "completed",
          source: "simulated",
          vehicleBBox: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
          plateBBox: { x: 0.4, y: 0.7, width: 0.2, height: 0.1 },
          formatType: "standard",
          isDuplicateSuppressed: Boolean(d.is_duplicate_suppressed),
          auditTrail: [],
          createdAt: String(d.created_at),
          updatedAt: String(d.updated_at),
        }));
      }

      if (vehiclesRes.data && vehiclesRes.data.length > 0) {
        vehicles = vehiclesRes.data.map((v) => ({
          id: String(v.id),
          registrationNumber: String(v.plate_number || v.registration_number),
          normalizedPlate: String(v.normalized_plate || v.plate_number),
          ownerName: String(v.owner_name || "Unknown"),
          contactNumber: String(v.contact_number || v.owner_contact || ""),
          departmentOrFlat: String(v.department_flat || ""),
          vehicleType: normalizeVehicleType(v.vehicle_type),
          vehicleColor: (v.vehicle_color || "White") as VehicleColor,
          vehicleCategory: v.vehicle_category || "Resident",
          registrationDate: String(v.registration_date || v.created_at?.slice(0, 10)),
          status: v.status || "Active",
          notes: String(v.notes || ""),
          createdAt: String(v.created_at),
          updatedAt: String(v.updated_at),
        }));
      }

      if (alertsRes.data && alertsRes.data.length > 0) {
        alerts = alertsRes.data.map((a) => ({
          id: String(a.id),
          vehicleNumber: String(a.vehicle_number),
          threatLevel: a.threat_level || "Warning",
          reason: String(a.reason),
          cameraId: String(a.camera_id),
          cameraName: String(a.camera_name || a.camera_id),
          location: String(a.location),
          zone: String(a.zone || "Perimeter"),
          detectionTimestamp: String(a.detection_timestamp),
          snapshotUrl: String(a.snapshot_url || ""),
          status: a.status || "UNACKNOWLEDGED",
          acknowledgedBy: a.acknowledged_by || null,
          acknowledgedAt: a.acknowledged_at || null,
          resolvedBy: a.resolved_by || null,
          resolvedAt: a.resolved_at || null,
          resolutionNotes: a.resolution_notes || null,
          barrierActionTaken: a.barrier_action_taken || "HELD_CLOSED",
          createdAt: String(a.created_at),
        }));
      }
    } catch {
      // Fallback seamlessly to local records
    }
  }

  return computeOperationalAnalyticsSync({
    timeRange,
    customStart,
    customEnd,
    filters,
    timezone,
    localVisits: visits,
    localDetections: detections,
    localVehicles: vehicles,
    localAlerts: alerts,
    cameras,
    parkingCapacity,
    zoneCapacities,
  });
}

/**
 * Synchronous core computation for local/in-memory analytics rendering without UI flicker.
 */
export function computeOperationalAnalyticsSync(params: {
  timeRange: AnalyticsTimeRange;
  customStart?: string | undefined;
  customEnd?: string | undefined;
  filters?: AnalyticsGlobalFilters | undefined;
  timezone?: string | undefined;
  localVisits: VehicleMovementRecord[];
  localDetections: DetectionRecord[];
  localVehicles: VehicleRecord[];
  localAlerts: SecurityAlert[];
  cameras: CameraRecord[];
  parkingCapacity?: number | null | undefined;
  zoneCapacities?: Record<string, number> | undefined;
}): OperationalAnalyticsReportData {
  const {
    timeRange,
    customStart,
    customEnd,
    filters = {},
    timezone = "UTC",
    localVisits,
    localDetections: detections,
    localVehicles: vehicles,
    localAlerts: alerts,
    cameras,
    parkingCapacity = null,
    zoneCapacities = {},
  } = params;
  // Held vehicles never entered, so they must not count as entries or occupancy.
  const visits = localVisits.filter((v) => !isBlockedAttemptVisit(v));

  const bounds = resolveDateRangeBounds(timeRange, customStart, customEnd);
  const prevBounds = resolvePreviousPeriodBounds(bounds);
  const startMs = new Date(bounds.startIso).getTime();
  const endMs = new Date(bounds.endIso).getTime();
  const prevStartMs = new Date(prevBounds.startIso).getTime();
  const prevEndMs = new Date(prevBounds.endIso).getTime();

  // Build active-inside plate set (for status filtering on raw detections)
  const allFilteredActiveVisits = visits.filter(
    (v) =>
      v.status === "ACTIVE" && matchesGlobalFiltersVisit(v, { ...filters, inOutStatus: "ALL" }),
  );
  const activePlateKeys = new Set(
    allFilteredActiveVisits
      .filter((v) => !isUnknownPlateNumber(v.normalizedPlate || v.plateNumber))
      .map((v) => normalizePlateKey(v.normalizedPlate || v.plateNumber)),
  );

  // 2. Scope records to date ranges, time-of-day window AND global filters
  const activeTimeWin = resolveTimeWindow(
    filters.timeWindowPreset,
    filters.startTime,
    filters.endTime,
  );

  const isTimestampInRange = (
    iso: string,
    rangeStart: number,
    rangeEnd: number,
    boundDates: DateRangeBounds,
  ) => {
    if (timezone === "UTC") {
      const t = new Date(iso).getTime();
      return t >= rangeStart && t <= rangeEnd;
    }
    const localDate = getDatePartsInTimezone(iso, timezone).dateStr;
    return localDate >= boundDates.startDate && localDate <= boundDates.endDate;
  };

  // Visits in date range (before time-of-day filter) for full 24h Shift & Timing Breakdown cards
  const dateScopedVisits = visits.filter(
    (v) =>
      isTimestampInRange(v.entryTimestamp, startMs, endMs, bounds) &&
      matchesGlobalFiltersVisit(v, filters),
  );

  const scopedVisits = dateScopedVisits.filter((v) =>
    isTimestampInTimeWindow(v.entryTimestamp, timezone, activeTimeWin),
  );

  const prevScopedVisits = visits.filter(
    (v) =>
      isTimestampInRange(v.entryTimestamp, prevStartMs, prevEndMs, prevBounds) &&
      matchesGlobalFiltersVisit(v, filters) &&
      isTimestampInTimeWindow(v.entryTimestamp, timezone, activeTimeWin),
  );

  const rawScopedDetections = detections.filter(
    (d) =>
      isTimestampInRange(d.detectionTimestamp, startMs, endMs, bounds) &&
      matchesGlobalFiltersDetection(d, filters, activePlateKeys) &&
      isTimestampInTimeWindow(d.detectionTimestamp, timezone, activeTimeWin),
  );
  const { deduplicated: scopedDetections, suppressedCount: duplicateSuppressedCount } =
    deduplicateDetections(rawScopedDetections);

  const scopedAlerts = alerts.filter((a) => {
    if (!isTimestampInRange(a.detectionTimestamp, startMs, endMs, bounds)) return false;
    if (!isTimestampInTimeWindow(a.detectionTimestamp, timezone, activeTimeWin)) return false;
    if (filters.cameraId && filters.cameraId !== "ALL" && a.cameraId !== filters.cameraId) {
      return false;
    }
    if (filters.registrationNumber && filters.registrationNumber.trim().length > 0) {
      const needle = normalizePlateKey(filters.registrationNumber);
      if (!normalizePlateKey(a.vehicleNumber).includes(needle)) return false;
    }
    return true;
  });

  // Compute Shift / Time-of-Day Breakdown across all 4 daily windows
  const shiftDefinitions: Array<{
    id: TimingPeriodStat["id"];
    label: string;
    timeRangeLabel: string;
    startTime: string;
    endTime: string;
    hours: number[];
  }> = [
    {
      id: "morning",
      label: "Morning Shift",
      timeRangeLabel: "06:00 – 12:00",
      startTime: "06:00",
      endTime: "11:59",
      hours: [6, 7, 8, 9, 10, 11],
    },
    {
      id: "afternoon",
      label: "Afternoon Shift",
      timeRangeLabel: "12:00 – 18:00",
      startTime: "12:00",
      endTime: "17:59",
      hours: [12, 13, 14, 15, 16, 17],
    },
    {
      id: "evening",
      label: "Evening Shift",
      timeRangeLabel: "18:00 – 22:00",
      startTime: "18:00",
      endTime: "21:59",
      hours: [18, 19, 20, 21],
    },
    {
      id: "night",
      label: "Night Shift",
      timeRangeLabel: "22:00 – 06:00",
      startTime: "22:00",
      endTime: "05:59",
      hours: [22, 23, 0, 1, 2, 3, 4, 5],
    },
  ];

  const totalDateScopedEvents = dateScopedVisits.reduce(
    (sum, v) => sum + (v.missingEntry ? 0 : 1) + (v.exitTimestamp ? 1 : 0),
    0,
  );

  const timingBreakdown: TimingPeriodStat[] = shiftDefinitions.map((shift) => {
    const hourSet = new Set(shift.hours);
    const hrBuckets = new Map<number, number>();
    let entries = 0;
    let exits = 0;
    const stayDurs: number[] = [];

    dateScopedVisits.forEach((v) => {
      if (!v.missingEntry) {
        const eh = getDatePartsInTimezone(v.entryTimestamp, timezone).hour;
        if (hourSet.has(eh)) {
          entries += 1;
          hrBuckets.set(eh, (hrBuckets.get(eh) ?? 0) + 1);
          const mins = getVisitMatchedDurationMinutes(v);
          if (mins !== null) stayDurs.push(mins);
        }
      }
      if (v.exitTimestamp) {
        const xh = getDatePartsInTimezone(v.exitTimestamp, timezone).hour;
        if (hourSet.has(xh)) {
          exits += 1;
          hrBuckets.set(xh, (hrBuckets.get(xh) ?? 0) + 1);
        }
      }
    });

    const total = entries + exits;
    let bestHr = -1;
    let bestVal = 0;
    hrBuckets.forEach((cnt, hr) => {
      if (cnt > bestVal) {
        bestVal = cnt;
        bestHr = hr;
      }
    });
    const avgM =
      stayDurs.length > 0 ? Math.round(stayDurs.reduce((a, b) => a + b, 0) / stayDurs.length) : 0;

    return {
      id: shift.id,
      label: shift.label,
      timeRangeLabel: shift.timeRangeLabel,
      startTime: shift.startTime,
      endTime: shift.endTime,
      entries,
      exits,
      total,
      percentage: totalDateScopedEvents > 0 ? Math.round((total / totalDateScopedEvents) * 100) : 0,
      averageStayFormatted: stayDurs.length > 0 ? formatDurationHoursMins(avgM) : "--",
      peakHour: bestHr >= 0 ? `${String(bestHr).padStart(2, "0")}:00` : "--",
    };
  });

  // Also compute Today bounds for IN/OUT today counters (in configured timezone)
  const todayDateInTz = getDatePartsInTimezone(new Date().toISOString(), timezone).dateStr;
  const todayBounds: DateRangeBounds = {
    startDate: todayDateInTz,
    endDate: todayDateInTz,
    startIso: `${todayDateInTz}T00:00:00.000Z`,
    endIso: `${todayDateInTz}T23:59:59.999Z`,
  };
  const todayStartMs = new Date(todayBounds.startIso).getTime();
  const todayEndMs = new Date(todayBounds.endIso).getTime();
  const enteredTodayCount = visits.filter(
    (v) =>
      !v.missingEntry &&
      matchesGlobalFiltersVisit(v, filters) &&
      isTimestampInRange(v.entryTimestamp, todayStartMs, todayEndMs, todayBounds) &&
      isTimestampInTimeWindow(v.entryTimestamp, timezone, activeTimeWin),
  ).length;
  const exitedTodayCount = visits.filter(
    (v) =>
      v.exitTimestamp !== null &&
      matchesGlobalFiltersVisit(v, filters) &&
      isTimestampInRange(v.exitTimestamp, todayStartMs, todayEndMs, todayBounds) &&
      isTimestampInTimeWindow(v.exitTimestamp, timezone, activeTimeWin),
  ).length;

  // 3. Compute Overall Vehicle Statistics (All 10 KPIs + Phase 5 Preserved Keys)
  const totalEntries = scopedVisits.filter((v) => !v.missingEntry).length;
  const matchedExits = scopedVisits.filter(
    (v) => v.exitTimestamp !== null && !v.missingEntry,
  ).length;
  const unmatchedExits = scopedVisits.filter((v) => v.missingEntry).length;
  // Count exits by when they happened, so vehicles that entered on an earlier day are included.
  const countExitsBetween = (from: number, to: number, range: DateRangeBounds) =>
    visits.filter(
      (v) =>
        v.exitTimestamp !== null &&
        matchesGlobalFiltersVisit(v, filters) &&
        isTimestampInRange(v.exitTimestamp, from, to, range) &&
        isTimestampInTimeWindow(v.exitTimestamp, timezone, activeTimeWin),
    ).length;
  const totalExits = countExitsBetween(startMs, endMs, bounds);

  const currentlyParked =
    filters.inOutStatus === "OUT" || filters.inOutStatus === "UNMATCHED_EXIT"
      ? 0
      : allFilteredActiveVisits.length;

  // Separate known plates vs unknown/unreadable plates
  const uniqueKnownPlates = new Set<string>();
  let unknownPlateDetections = 0;

  // Track historical plate visit counts across ALL visits to distinguish first-time vs repeat entries
  const plateVisitCountInScope = new Map<string, number>();
  const plateHistoricalPriorSet = new Set<string>();
  visits.forEach((v) => {
    const t = new Date(v.entryTimestamp).getTime();
    const plate = v.normalizedPlate || v.plateNumber;
    if (t < startMs && !isUnknownPlateNumber(plate)) {
      plateHistoricalPriorSet.add(normalizePlateKey(plate));
    }
  });

  scopedVisits.forEach((v) => {
    const plate = v.normalizedPlate || v.plateNumber;
    if (isUnknownPlateNumber(plate)) {
      unknownPlateDetections += 1;
    } else {
      const key = normalizePlateKey(plate);
      uniqueKnownPlates.add(key);
      plateVisitCountInScope.set(key, (plateVisitCountInScope.get(key) ?? 0) + 1);
    }
  });

  // Count detections whose plate isn't already represented by a visit (plus unknown plates)
  const visitPlateTimestamps = new Set(
    scopedVisits.map(
      (v) =>
        `${normalizePlateKey(v.normalizedPlate || v.plateNumber)}::${v.entryTimestamp.slice(0, 16)}`,
    ),
  );
  let extraDetectionEvents = 0;
  scopedDetections.forEach((d) => {
    if (isUnknownPlateNumber(d.plateNumber)) {
      unknownPlateDetections += 1;
      extraDetectionEvents += 1;
    } else {
      const key = normalizePlateKey(d.plateNumber);
      uniqueKnownPlates.add(key);
      if (!visitPlateTimestamps.has(`${key}::${d.detectionTimestamp.slice(0, 16)}`)) {
        extraDetectionEvents += 1;
      }
    }
  });

  const uniqueVehiclesDetected = uniqueKnownPlates.size;
  const totalVehiclesDetected = Math.max(
    scopedVisits.length,
    scopedDetections.length,
    scopedVisits.length + extraDetectionEvents,
  );
  const totalVehiclesToday = uniqueKnownPlates.size || totalEntries;

  // First-time vs Repeat Entries
  let firstTimeEntries = 0;
  let repeatEntries = 0;
  const seenInPeriod = new Set<string>();
  const chronologicalVisits = [...scopedVisits]
    .filter((v) => !v.missingEntry)
    .sort((a, b) => new Date(a.entryTimestamp).getTime() - new Date(b.entryTimestamp).getTime());

  for (const v of chronologicalVisits) {
    const plate = v.normalizedPlate || v.plateNumber;
    if (isUnknownPlateNumber(plate)) {
      firstTimeEntries += 1;
      continue;
    }
    const key = normalizePlateKey(plate);
    if (plateHistoricalPriorSet.has(key) || seenInPeriod.has(key)) {
      repeatEntries += 1;
    } else {
      firstTimeEntries += 1;
      seenInPeriod.add(key);
    }
  }

  // Vehicles Outside: distinct known vehicles seen in period or active registry that are NOT currently inside
  const knownOutsidePlates = new Set<string>();
  vehicles
    .filter((v) => v.status === "Active")
    .forEach((v) => {
      const key = normalizePlateKey(v.normalizedPlate || v.registrationNumber);
      if (key && !activePlateKeys.has(key)) knownOutsidePlates.add(key);
    });
  scopedVisits
    .filter((v) => v.exitTimestamp !== null)
    .forEach((v) => {
      const key = normalizePlateKey(v.normalizedPlate || v.plateNumber);
      if (key && !activePlateKeys.has(key)) knownOutsidePlates.add(key);
    });
  const vehiclesOutside = knownOutsidePlates.size;

  const registeredVehiclesCount = vehicles.filter((v) => v.status === "Active").length;
  const unregisteredVisitsCount = scopedVisits.filter(
    (v) => v.vehicleCategory === "Visitor" || v.vehicleCategory === "Unregistered",
  ).length;
  const blacklistIncidents = scopedAlerts.length;

  // 4. Stay Duration Analytics (matched entry + exit visits only)
  const matchedDurations: number[] = [];
  const durationBucketCounts: Record<StayDurationBucket["key"], number> = {
    lt_15m: 0,
    "15_30m": 0,
    "30_60m": 0,
    "1_2h": 0,
    "2_4h": 0,
    gt_4h: 0,
  };

  scopedVisits.forEach((v) => {
    const mins = getVisitMatchedDurationMinutes(v);
    if (mins !== null && mins > 0) {
      matchedDurations.push(mins);
      if (mins < 15) durationBucketCounts.lt_15m += 1;
      else if (mins < 30) durationBucketCounts["15_30m"] += 1;
      else if (mins < 60) durationBucketCounts["30_60m"] += 1;
      else if (mins < 120) durationBucketCounts["1_2h"] += 1;
      else if (mins <= 240) durationBucketCounts["2_4h"] += 1;
      else durationBucketCounts.gt_4h += 1;
    }
  });

  const avgDurationMinutes =
    matchedDurations.length > 0
      ? Math.round(matchedDurations.reduce((acc, m) => acc + m, 0) / matchedDurations.length)
      : 0;
  const minDurationMinutes = matchedDurations.length > 0 ? Math.min(...matchedDurations) : 0;
  const maxDurationMinutes = matchedDurations.length > 0 ? Math.max(...matchedDurations) : 0;

  const stayBucketDefs: Array<{ key: StayDurationBucket["key"]; label: string }> = [
    { key: "lt_15m", label: "< 15 min" },
    { key: "15_30m", label: "15–30 min" },
    { key: "30_60m", label: "30–60 min" },
    { key: "1_2h", label: "1–2 hours" },
    { key: "2_4h", label: "2–4 hours" },
    { key: "gt_4h", label: "> 4 hours" },
  ];

  const stayDuration: StayDurationAnalytics = {
    buckets: stayBucketDefs.map((b) => {
      const count = durationBucketCounts[b.key];
      return {
        key: b.key,
        label: b.label,
        count,
        percentage:
          matchedDurations.length > 0 ? Math.round((count / matchedDurations.length) * 100) : 0,
      };
    }),
    averageMinutes: avgDurationMinutes,
    averageFormatted: formatDurationHoursMins(avgDurationMinutes),
    minMinutes: minDurationMinutes,
    minFormatted: formatDurationHoursMins(minDurationMinutes),
    maxMinutes: maxDurationMinutes,
    maxFormatted: formatDurationHoursMins(maxDurationMinutes),
    sampleCount: matchedDurations.length,
  };

  // 5. Hourly Traffic Analytics (00:00 to 23:00 in configured timezone)
  const hourlyTrafficMap = new Map<number, { entries: number; exits: number }>();
  for (let h = 0; h < 24; h++) {
    hourlyTrafficMap.set(h, { entries: 0, exits: 0 });
  }

  scopedVisits.forEach((v) => {
    if (!v.missingEntry) {
      const entryHour = getDatePartsInTimezone(v.entryTimestamp, timezone).hour;
      const item = hourlyTrafficMap.get(entryHour);
      if (item) item.entries += 1;
    }
    if (v.exitTimestamp) {
      const exitHour = getDatePartsInTimezone(v.exitTimestamp, timezone).hour;
      const exitItem = hourlyTrafficMap.get(exitHour);
      if (exitItem) exitItem.exits += 1;
    }
  });

  const hourlyTraffic: HourlyTrafficDataPoint[] = Array.from(hourlyTrafficMap.entries()).map(
    ([hourNum, counts]) => ({
      hour: `${String(hourNum).padStart(2, "0")}:00`,
      entries: counts.entries,
      exits: counts.exits,
      total: counts.entries + counts.exits,
    }),
  );

  // Peak Traffic Hours
  const sortedHours = [...hourlyTraffic].sort((a, b) => b.total - a.total);
  const peakHours: PeakTrafficHour[] = sortedHours.slice(0, 3).map((item) => {
    const hNum = parseInt(item.hour.slice(0, 2), 10);
    let period: PeakTrafficHour["period"] = "Afternoon Normal";
    if (hNum >= 8 && hNum <= 11) period = "Morning Peak";
    else if (hNum >= 16 && hNum <= 20) period = "Evening Peak";
    else if (hNum >= 21 || hNum < 6) period = "Night Low";

    const nextHour = String((hNum + 1) % 24).padStart(2, "0");
    return {
      hour: `${item.hour} - ${nextHour}:00`,
      entryVolume: item.entries,
      exitVolume: item.exits,
      totalVolume: item.total,
      period,
    };
  });

  const topPeakHour = peakHours[0];
  const peakTrafficHour =
    topPeakHour && topPeakHour.totalVolume > 0 ? topPeakHour.hour : "No traffic";
  const peakTrafficVolume = topPeakHour?.totalVolume ?? 0;

  const kpis: AnalyticsKpiSummary = {
    totalVehiclesToday,
    totalEntries,
    totalExits,
    currentlyParked,
    registeredVehicles: registeredVehiclesCount,
    unregisteredVehicles: unregisteredVisitsCount,
    blacklistIncidents,
    averageParkingDurationMinutes: avgDurationMinutes,
    averageParkingDurationFormatted: formatDurationHoursMins(avgDurationMinutes),
    totalVehiclesDetected,
    currentlyInside: currentlyParked,
    vehiclesOutside,
    uniqueVehiclesDetected,
    unknownPlateDetections,
    repeatVehicleVisits: repeatEntries,
    peakTrafficHour,
    peakTrafficVolume,
    duplicateSuppressedCount,
  };

  // 6. Ingress vs Egress Summary (Side-by-Side)
  const prevTotalEntries = prevScopedVisits.filter((v) => !v.missingEntry).length;
  const prevTotalExits = countExitsBetween(prevStartMs, prevEndMs, prevBounds);
  const inTrend = computeDelta(totalEntries, prevTotalEntries);
  const outTrend = computeDelta(totalExits, prevTotalExits);

  const ingressEgress: IngressEgressSummary = {
    inVehicles: {
      totalEntered: totalEntries,
      enteredToday: enteredTodayCount,
      currentlyInside: currentlyParked,
      firstTimeEntries,
      repeatEntries,
      previousEntered: prevTotalEntries,
      trendPercent: inTrend.deltaPercent,
      trend: inTrend.trend,
    },
    outVehicles: {
      totalExited: totalExits,
      exitedToday: exitedTodayCount,
      matchedExits,
      unmatchedExits,
      averageStayMinutes: avgDurationMinutes,
      averageStayFormatted: formatDurationHoursMins(avgDurationMinutes),
      previousExited: prevTotalExits,
      trendPercent: outTrend.deltaPercent,
      trend: outTrend.trend,
    },
  };

  // 7. Traffic Flow Analytics
  const imbalance = totalEntries - totalExits;
  const imbalanceLabel: TrafficFlowAnalytics["imbalanceLabel"] =
    imbalance > 0 ? "Net Inflow" : imbalance < 0 ? "Net Outflow" : "Balanced";

  let runningOcc = 0;
  const hourlyFlow = hourlyTraffic.map((item) => {
    const netFlow = item.entries - item.exits;
    runningOcc = Math.max(0, runningOcc + netFlow);
    return {
      hour: item.hour,
      incoming: item.entries,
      outgoing: item.exits,
      netFlow,
      cumulativeOccupancy: runningOcc,
    };
  });

  const trafficFlow: TrafficFlowAnalytics = {
    totalIncoming: totalEntries,
    totalOutgoing: totalExits,
    currentOccupancy: currentlyParked,
    imbalance,
    imbalanceLabel,
    hourlyFlow,
  };

  // 8. Daily Traffic Trends (with Previous Period comparison)
  const dailyMap = new Map<string, { entries: number; exits: number }>();
  const cur = new Date(`${bounds.startDate}T00:00:00.000Z`);
  const endDateCursor = new Date(`${bounds.endDate}T00:00:00.000Z`);
  while (cur.getTime() <= endDateCursor.getTime()) {
    dailyMap.set(cur.toISOString().slice(0, 10), { entries: 0, exits: 0 });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  scopedVisits.forEach((v) => {
    if (!v.missingEntry) {
      const d = getDatePartsInTimezone(v.entryTimestamp, timezone).dateStr;
      const item = dailyMap.get(d);
      if (item) item.entries += 1;
    }
    if (v.exitTimestamp) {
      const xd = getDatePartsInTimezone(v.exitTimestamp, timezone).dateStr;
      const xItem = dailyMap.get(xd);
      if (xItem) xItem.exits += 1;
    }
  });

  // Seed previous period daily buckets aligned by index
  const prevDailyList: Array<{ entries: number; exits: number }> = [];
  const prevCur = new Date(`${prevBounds.startDate}T00:00:00.000Z`);
  const prevEndCursor = new Date(`${prevBounds.endDate}T00:00:00.000Z`);
  const prevDailyMap = new Map<string, { entries: number; exits: number }>();
  while (prevCur.getTime() <= prevEndCursor.getTime()) {
    prevDailyMap.set(prevCur.toISOString().slice(0, 10), { entries: 0, exits: 0 });
    prevCur.setUTCDate(prevCur.getUTCDate() + 1);
  }
  prevScopedVisits.forEach((v) => {
    if (!v.missingEntry) {
      const d = getDatePartsInTimezone(v.entryTimestamp, timezone).dateStr;
      const item = prevDailyMap.get(d);
      if (item) item.entries += 1;
    }
    if (v.exitTimestamp) {
      const xd = getDatePartsInTimezone(v.exitTimestamp, timezone).dateStr;
      const xItem = prevDailyMap.get(xd);
      if (xItem) xItem.exits += 1;
    }
  });
  prevDailyMap.forEach((val) => prevDailyList.push(val));

  const dailyTraffic: DailyTrafficDataPoint[] = Array.from(dailyMap.entries()).map(
    ([date, counts], idx) => {
      const dObj = new Date(`${date}T12:00:00.000Z`);
      const displayDate = dObj.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
      const prevCounts = prevDailyList[idx] ?? { entries: 0, exits: 0 };
      return {
        date,
        displayDate,
        entries: counts.entries,
        exits: counts.exits,
        total: counts.entries + counts.exits,
        previousEntries: prevCounts.entries,
        previousExits: prevCounts.exits,
        previousTotal: prevCounts.entries + prevCounts.exits,
      };
    },
  );

  // 9. Weekly Traffic Trends (Day of week)
  const weeklyMap = new Map<string, { entries: number; exits: number }>();
  SUNDAY_FIRST_DAYS.forEach((name) => weeklyMap.set(name, { entries: 0, exits: 0 }));

  scopedVisits.forEach((v) => {
    if (!v.missingEntry) {
      const dName = getDatePartsInTimezone(v.entryTimestamp, timezone).dayName;
      const item = weeklyMap.get(dName);
      if (item) item.entries += 1;
    }
    if (v.exitTimestamp) {
      const xdName = getDatePartsInTimezone(v.exitTimestamp, timezone).dayName;
      const xItem = weeklyMap.get(xdName);
      if (xItem) xItem.exits += 1;
    }
  });

  const weeklyTraffic: WeeklyTrafficDataPoint[] = SUNDAY_FIRST_DAYS.map((day) => {
    const c = weeklyMap.get(day) || { entries: 0, exits: 0 };
    return {
      day,
      entries: c.entries,
      exits: c.exits,
      total: c.entries + c.exits,
    };
  });

  // 10. Monthly Traffic Trends
  const monthlyMap = new Map<string, { entries: number; exits: number }>();
  MONTH_NAMES.forEach((m) => monthlyMap.set(m, { entries: 0, exits: 0 }));

  scopedVisits.forEach((v) => {
    if (!v.missingEntry) {
      const mIdx = getDatePartsInTimezone(v.entryTimestamp, timezone).monthIndex;
      const mName = MONTH_NAMES[mIdx]!;
      const item = monthlyMap.get(mName);
      if (item) item.entries += 1;
    }
    if (v.exitTimestamp) {
      const xmIdx = getDatePartsInTimezone(v.exitTimestamp, timezone).monthIndex;
      const xmName = MONTH_NAMES[xmIdx]!;
      const xItem = monthlyMap.get(xmName);
      if (xItem) xItem.exits += 1;
    }
  });

  const monthlyTraffic: MonthlyTrafficDataPoint[] = MONTH_NAMES.map((month) => {
    const c = monthlyMap.get(month) || { entries: 0, exits: 0 };
    return {
      month,
      entries: c.entries,
      exits: c.exits,
      total: c.entries + c.exits,
    };
  });

  // 11. Vehicle Classification Statistics (All 9 Categories + Previous Period Comparison)
  const typeCountMap = new Map<VehicleType, number>();
  const prevTypeCountMap = new Map<VehicleType, number>();
  ALL_VEHICLE_TYPES.forEach((t) => {
    typeCountMap.set(t, 0);
    prevTypeCountMap.set(t, 0);
  });

  scopedVisits.forEach((v) => {
    const t = normalizeVehicleType(v.vehicleType);
    typeCountMap.set(t, (typeCountMap.get(t) ?? 0) + 1);
  });

  prevScopedVisits.forEach((v) => {
    const t = normalizeVehicleType(v.vehicleType);
    prevTypeCountMap.set(t, (prevTypeCountMap.get(t) ?? 0) + 1);
  });

  const totalTyped = Array.from(typeCountMap.values()).reduce((a, b) => a + b, 0);
  const vehicleTypes: VehicleTypeDistribution[] = ALL_VEHICLE_TYPES.map((type) => {
    const count = typeCountMap.get(type) ?? 0;
    const previousCount = prevTypeCountMap.get(type) ?? 0;
    const delta = computeDelta(count, previousCount);
    return {
      type,
      label: VEHICLE_TYPE_LABELS[type],
      count,
      percentage: totalTyped > 0 ? Math.round((count / totalTyped) * 100) : 0,
      previousCount,
      deltaPercent: delta.deltaPercent,
      trend: delta.trend,
    };
  });

  // 12. Registered vs Unregistered & Category Breakdown
  let registeredCount = 0;
  let unregisteredCount = 0;
  const categoryCounts = {
    resident: 0,
    visitor: 0,
    employee: 0,
    vip: 0,
    delivery: 0,
    contractor: 0,
    commercial: 0,
  };

  scopedVisits.forEach((v) => {
    if (v.vehicleCategory === "Visitor" || v.vehicleCategory === "Unregistered") {
      unregisteredCount += 1;
      categoryCounts.visitor += 1;
    } else {
      registeredCount += 1;
      const catKey = v.vehicleCategory.toLowerCase() as keyof typeof categoryCounts;
      if (catKey in categoryCounts) {
        categoryCounts[catKey] += 1;
      }
    }
  });

  const totalRegUnreg = registeredCount + unregisteredCount || 1;
  const registeredVsUnregistered = {
    registered: registeredCount,
    unregistered: unregisteredCount,
    registeredPercentage:
      registeredCount + unregisteredCount > 0
        ? Math.round((registeredCount / totalRegUnreg) * 100)
        : 0,
  };

  // 13. Vehicle Color Distribution
  const colorMap = new Map<VehicleColor, number>();
  scopedVisits.forEach((v) => {
    const color = (v.vehicleColor || "Unknown") as VehicleColor;
    colorMap.set(color, (colorMap.get(color) ?? 0) + 1);
  });

  const totalColors = Array.from(colorMap.values()).reduce((a, b) => a + b, 0) || 1;
  const vehicleColors: VehicleColorDistribution[] = Array.from(colorMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([color, count]) => ({
      color,
      count,
      percentage: Math.round((count / totalColors) * 100),
    }));

  // 14. Camera-Wise Vehicle Traffic (with real computed peakHour)
  const cameraTraffic: CameraTrafficStat[] = cameras.map((cam) => {
    const camHourCounts = new Map<number, number>();
    let entries = 0;
    let exits = 0;

    scopedVisits.forEach((v) => {
      if (!v.missingEntry && (v.entryCameraId === cam.id || v.entryCameraId === cam.cameraId)) {
        entries += 1;
        const h = getDatePartsInTimezone(v.entryTimestamp, timezone).hour;
        camHourCounts.set(h, (camHourCounts.get(h) ?? 0) + 1);
      }
      if (v.exitTimestamp && (v.exitCameraId === cam.id || v.exitCameraId === cam.cameraId)) {
        exits += 1;
        const h = getDatePartsInTimezone(v.exitTimestamp, timezone).hour;
        camHourCounts.set(h, (camHourCounts.get(h) ?? 0) + 1);
      }
    });

    let bestHour = -1;
    let bestCount = 0;
    camHourCounts.forEach((cnt, hr) => {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestHour = hr;
      }
    });

    return {
      cameraId: cam.cameraId,
      cameraName: cam.name,
      location: cam.location,
      zone: cam.zone,
      direction: cam.direction,
      totalTraffic: entries + exits,
      entries,
      exits,
      peakHour: bestHour >= 0 ? `${String(bestHour).padStart(2, "0")}:00` : "--",
    };
  });

  // 15. Advanced Heatmaps (100% Real Data: Weekly Hourly, Camera/Zone Movement, Entry/Exit, Vehicle Type)
  const cellMap = new Map<string, { entries: number; exits: number }>();
  WEEKDAY_ORDER.forEach((day) => {
    for (let h = 0; h < 24; h++) {
      cellMap.set(`${day}::${h}`, { entries: 0, exits: 0 });
    }
  });

  const entryByHour = new Map<number, number>();
  const exitByHour = new Map<number, number>();
  const entryByDay = new Map<string, number>();
  const exitByDay = new Map<string, number>();

  scopedVisits.forEach((v) => {
    if (!v.missingEntry) {
      const p = getDatePartsInTimezone(v.entryTimestamp, timezone);
      const cell = cellMap.get(`${p.dayName}::${p.hour}`);
      if (cell) cell.entries += 1;
      entryByHour.set(p.hour, (entryByHour.get(p.hour) ?? 0) + 1);
      entryByDay.set(p.dayName, (entryByDay.get(p.dayName) ?? 0) + 1);
    }
    if (v.exitTimestamp) {
      const p = getDatePartsInTimezone(v.exitTimestamp, timezone);
      const cell = cellMap.get(`${p.dayName}::${p.hour}`);
      if (cell) cell.exits += 1;
      exitByHour.set(p.hour, (exitByHour.get(p.hour) ?? 0) + 1);
      exitByDay.set(p.dayName, (exitByDay.get(p.dayName) ?? 0) + 1);
    }
  });

  let maxTotalCell = 0;
  let maxEntryCell = 0;
  let maxExitCell = 0;
  cellMap.forEach((c) => {
    maxTotalCell = Math.max(maxTotalCell, c.entries + c.exits);
    maxEntryCell = Math.max(maxEntryCell, c.entries);
    maxExitCell = Math.max(maxExitCell, c.exits);
  });

  const weeklyHourly: WeeklyHourlyHeatmapCell[] = [];
  let peakSlot: HeatmapAnalytics["peakSlot"] = null;

  WEEKDAY_ORDER.forEach((day, dayIndex) => {
    for (let hour = 0; hour < 24; hour++) {
      const counts = cellMap.get(`${day}::${hour}`)!;
      const total = counts.entries + counts.exits;
      const hourLabel = `${String(hour).padStart(2, "0")}:00`;
      const cell: WeeklyHourlyHeatmapCell = {
        day,
        dayIndex,
        hour,
        hourLabel,
        total,
        entries: counts.entries,
        exits: counts.exits,
        level: computeHeatmapLevel(total, maxTotalCell),
        entryLevel: computeHeatmapLevel(counts.entries, maxEntryCell),
        exitLevel: computeHeatmapLevel(counts.exits, maxExitCell),
      };
      weeklyHourly.push(cell);
      if (total > 0 && (!peakSlot || total > peakSlot.total)) {
        peakSlot = { day, hourLabel, total };
      }
    }
  });

  const findTopKey = <T>(map: Map<T, number>): T | null => {
    let best: T | null = null;
    let maxVal = 0;
    map.forEach((v, k) => {
      if (v > maxVal) {
        maxVal = v;
        best = k;
      }
    });
    return best;
  };

  const peakEntryHrNum = findTopKey(entryByHour);
  const peakExitHrNum = findTopKey(exitByHour);
  const congestionPeriods = [...weeklyHourly]
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 5)
    .map((c) => ({
      day: c.day,
      hourLabel: c.hourLabel,
      entries: c.entries,
      exits: c.exits,
      total: c.total,
    }));

  // Camera & Zone Movement Concentration Heatmap (time-slot concentration per camera/zone)
  const totalAllCamTraffic = cameraTraffic.reduce((acc, c) => acc + c.totalTraffic, 0);
  let maxCamSlot = 0;
  const rawCamRows = cameras.map((cam) => {
    const slotCounts = TIME_BLOCKS.map(() => ({ entries: 0, exits: 0 }));
    scopedVisits.forEach((v) => {
      if (!v.missingEntry && (v.entryCameraId === cam.id || v.entryCameraId === cam.cameraId)) {
        const h = getDatePartsInTimezone(v.entryTimestamp, timezone).hour;
        const bIdx = Math.min(TIME_BLOCKS.length - 1, Math.floor(h / 4));
        slotCounts[bIdx]!.entries += 1;
      }
      if (v.exitTimestamp && (v.exitCameraId === cam.id || v.exitCameraId === cam.cameraId)) {
        const h = getDatePartsInTimezone(v.exitTimestamp, timezone).hour;
        const bIdx = Math.min(TIME_BLOCKS.length - 1, Math.floor(h / 4));
        slotCounts[bIdx]!.exits += 1;
      }
    });
    slotCounts.forEach((s) => {
      maxCamSlot = Math.max(maxCamSlot, s.entries + s.exits);
    });
    const entries = slotCounts.reduce((a, b) => a + b.entries, 0);
    const exits = slotCounts.reduce((a, b) => a + b.exits, 0);
    return { cam, slotCounts, entries, exits, total: entries + exits };
  });

  const cameraMovementRows: CameraMovementHeatmapRow[] = rawCamRows
    .sort((a, b) => b.total - a.total)
    .map(({ cam, slotCounts, entries, exits, total }) => ({
      cameraId: cam.cameraId,
      cameraName: cam.name,
      location: cam.location,
      zone: cam.zone,
      direction: cam.direction,
      entries,
      exits,
      totalTraffic: total,
      congestionShare: totalAllCamTraffic > 0 ? Math.round((total / totalAllCamTraffic) * 100) : 0,
      slots: TIME_BLOCKS.map((blk, i) => {
        const c = slotCounts[i]!;
        const count = c.entries + c.exits;
        return {
          slotLabel: blk.label,
          count,
          entries: c.entries,
          exits: c.exits,
          level: computeHeatmapLevel(count, maxCamSlot),
        };
      }),
    }));

  const zoneVolumeMap = new Map<string, number>();
  cameraMovementRows.forEach((r) => {
    zoneVolumeMap.set(r.zone, (zoneVolumeMap.get(r.zone) ?? 0) + r.totalTraffic);
  });
  const busiestZone = findTopKey(zoneVolumeMap) ?? "No active zone";
  const busiestCamera =
    cameraMovementRows[0] && cameraMovementRows[0].totalTraffic > 0
      ? `${cameraMovementRows[0].cameraName} (${cameraMovementRows[0].cameraId})`
      : "No traffic";

  // Vehicle Type Heatmap (by Time Block AND by Day of Week)
  const typeBlockMap = new Map<VehicleType, number[]>();
  const typeDayMap = new Map<VehicleType, Map<string, number>>();
  ALL_VEHICLE_TYPES.forEach((t) => {
    typeBlockMap.set(
      t,
      TIME_BLOCKS.map(() => 0),
    );
    const dm = new Map<string, number>();
    WEEKDAY_ORDER.forEach((d) => dm.set(d, 0));
    typeDayMap.set(t, dm);
  });

  scopedVisits.forEach((v) => {
    const t = normalizeVehicleType(v.vehicleType);
    const parts = getDatePartsInTimezone(v.entryTimestamp, timezone);
    const bIdx = Math.min(TIME_BLOCKS.length - 1, Math.floor(parts.hour / 4));
    const arr = typeBlockMap.get(t);
    if (arr) arr[bIdx] = (arr[bIdx] ?? 0) + 1;
    const dm = typeDayMap.get(t);
    if (dm) dm.set(parts.dayName, (dm.get(parts.dayName) ?? 0) + 1);
  });

  let maxTypeBlock = 0;
  let maxTypeDay = 0;
  typeBlockMap.forEach((arr) => arr.forEach((v) => (maxTypeBlock = Math.max(maxTypeBlock, v))));
  typeDayMap.forEach((dm) => dm.forEach((v) => (maxTypeDay = Math.max(maxTypeDay, v))));

  const vehicleTypeHeatmap: VehicleTypeHeatmapData = {
    timeBlockLabels: TIME_BLOCKS.map((b) => b.label),
    byTimeBlock: ALL_VEHICLE_TYPES.map((type) => {
      const arr = typeBlockMap.get(type)!;
      return {
        type,
        label: VEHICLE_TYPE_LABELS[type],
        total: arr.reduce((a, b) => a + b, 0),
        blocks: TIME_BLOCKS.map((blk, i) => ({
          blockLabel: blk.label,
          count: arr[i]!,
          level: computeHeatmapLevel(arr[i]!, maxTypeBlock),
        })),
      };
    }),
    dayLabels: [...WEEKDAY_ORDER],
    byDayOfWeek: ALL_VEHICLE_TYPES.map((type) => {
      const dm = typeDayMap.get(type)!;
      const counts = WEEKDAY_ORDER.map((day) => dm.get(day) ?? 0);
      return {
        type,
        label: VEHICLE_TYPE_LABELS[type],
        total: counts.reduce((a, b) => a + b, 0),
        days: WEEKDAY_ORDER.map((day, idx) => ({
          day,
          count: counts[idx]!,
          level: computeHeatmapLevel(counts[idx]!, maxTypeDay),
        })),
      };
    }),
  };

  const heatmaps: HeatmapAnalytics = {
    days: [...WEEKDAY_ORDER],
    hours: Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`),
    weeklyHourly,
    maxTotalCell,
    maxEntryCell,
    maxExitCell,
    peakSlot,
    entryExitSummary: {
      peakEntryHour:
        peakEntryHrNum !== null
          ? `${String(peakEntryHrNum).padStart(2, "0")}:00 - ${String((peakEntryHrNum + 1) % 24).padStart(2, "0")}:00`
          : "No entries",
      peakExitHour:
        peakExitHrNum !== null
          ? `${String(peakExitHrNum).padStart(2, "0")}:00 - ${String((peakExitHrNum + 1) % 24).padStart(2, "0")}:00`
          : "No exits",
      peakEntryDay: findTopKey(entryByDay) ?? "No entries",
      peakExitDay: findTopKey(exitByDay) ?? "No exits",
      congestionPeriods,
    },
    cameraMovement: {
      hasGeoCoordinates: false,
      slotLabels: TIME_BLOCKS.map((b) => b.label),
      rows: cameraMovementRows,
      busiestCamera,
      busiestZone,
    },
    vehicleTypeHeatmap,
  };

  // 16. Repeat Vehicle Analytics
  const plateStats = new Map<
    string,
    {
      displayPlate: string;
      vehicleType: VehicleType;
      vehicleCategory: string;
      visitCount: number;
      lastSeen: string;
      durations: number[];
    }
  >();

  visits.forEach((v) => {
    if (!matchesGlobalFiltersVisit(v, filters)) return;
    const rawPlate = v.normalizedPlate || v.plateNumber;
    if (isUnknownPlateNumber(rawPlate)) return;
    const key = normalizePlateKey(rawPlate);
    const existing = plateStats.get(key);
    const dur = getVisitMatchedDurationMinutes(v);
    if (!existing) {
      plateStats.set(key, {
        displayPlate: rawPlate,
        vehicleType: normalizeVehicleType(v.vehicleType),
        vehicleCategory: v.vehicleCategory,
        visitCount: 1,
        lastSeen: v.entryTimestamp,
        durations: dur !== null ? [dur] : [],
      });
    } else {
      existing.visitCount += 1;
      if (new Date(v.entryTimestamp).getTime() > new Date(existing.lastSeen).getTime()) {
        existing.lastSeen = v.entryTimestamp;
      }
      if (dur !== null) existing.durations.push(dur);
    }
  });

  const repeatPlateEntries = Array.from(plateStats.values())
    .filter((p) => p.visitCount >= 2)
    .sort((a, b) => b.visitCount - a.visitCount);

  const repeatVehicles: RepeatVehicleAnalytics = {
    uniqueKnownVehicles: plateStats.size,
    repeatVehiclesCount: repeatPlateEntries.length,
    repeatVisitEvents: repeatEntries,
    repeatRatePercentage:
      plateStats.size > 0 ? Math.round((repeatPlateEntries.length / plateStats.size) * 100) : 0,
    topRepeatVehicles: repeatPlateEntries.slice(0, 6).map((p) => {
      const avgM =
        p.durations.length > 0
          ? Math.round(p.durations.reduce((a, b) => a + b, 0) / p.durations.length)
          : 0;
      return {
        plateNumber: p.displayPlate,
        vehicleType: p.vehicleType,
        vehicleCategory: p.vehicleCategory,
        visitCount: p.visitCount,
        lastSeen: p.lastSeen,
        averageStayFormatted: p.durations.length > 0 ? formatDurationHoursMins(avgM) : "--",
      };
    }),
  };

  // 17. Parking & Vehicle Occupancy Analytics (Respects administrator-configured capacity)
  const overstay4hCount = scopedVisits.filter(
    (v) => v.isOverstay || (v.durationMinutes && v.durationMinutes > 240),
  ).length;
  const overstay12hCount = scopedVisits.filter(
    (v) => v.durationMinutes && v.durationMinutes > 720,
  ).length;

  const isCapacityConfigured = typeof parkingCapacity === "number" && parkingCapacity > 0;
  const configuredCapacity = isCapacityConfigured ? Math.round(parkingCapacity) : null;
  const availableCapacity =
    configuredCapacity !== null ? Math.max(0, configuredCapacity - currentlyParked) : null;
  const occupancyPercentage =
    configuredCapacity !== null
      ? Math.min(100, Math.round((currentlyParked / configuredCapacity) * 100))
      : 0;

  // Live average occupancy duration for currently inside vehicles
  const nowMs = Date.now();
  const liveElapsedList = allFilteredActiveVisits.map((v) =>
    Math.max(0, Math.round((nowMs - new Date(v.entryTimestamp).getTime()) / 60000)),
  );
  const averageLiveOccupancyMinutes =
    liveElapsedList.length > 0
      ? Math.round(liveElapsedList.reduce((a, b) => a + b, 0) / liveElapsedList.length)
      : 0;

  // Vehicle Type Occupancy (currently inside)
  const insideTypeMap = new Map<VehicleType, number>();
  allFilteredActiveVisits.forEach((v) => {
    const t = normalizeVehicleType(v.vehicleType);
    insideTypeMap.set(t, (insideTypeMap.get(t) ?? 0) + 1);
  });
  const vehicleTypeOccupancy = ALL_VEHICLE_TYPES.map((type) => {
    const count = insideTypeMap.get(type) ?? 0;
    return {
      type,
      label: VEHICLE_TYPE_LABELS[type],
      count,
      percentage: currentlyParked > 0 ? Math.round((count / currentlyParked) * 100) : 0,
    };
  }).filter((item) => item.count > 0);

  // Zone Occupancy Breakdown (only show capacity if explicitly configured in zoneCapacities)
  const zoneMap = new Map<string, { occupied: number; capacity: number | null }>();
  cameras.forEach((c) => {
    if (!zoneMap.has(c.zone)) {
      const zCap = zoneCapacities[c.zone];
      zoneMap.set(c.zone, {
        occupied: 0,
        capacity: typeof zCap === "number" && zCap > 0 ? zCap : null,
      });
    }
  });

  allFilteredActiveVisits.forEach((v) => {
    const cam = cameras.find((c) => c.cameraId === v.entryCameraId || c.id === v.entryCameraId);
    const zone = cam?.zone ?? "Campus Perimeter";
    const zCap = zoneCapacities[zone];
    const item = zoneMap.get(zone) ?? {
      occupied: 0,
      capacity: typeof zCap === "number" && zCap > 0 ? zCap : null,
    };
    item.occupied += 1;
    zoneMap.set(zone, item);
  });

  const locationWiseOccupancy = Array.from(zoneMap.entries()).map(([zone, data]) => ({
    zone,
    occupied: data.occupied,
    capacity: data.capacity,
    percentage:
      data.capacity !== null && data.capacity > 0
        ? Math.min(100, Math.round((data.occupied / data.capacity) * 100))
        : null,
  }));

  // Hourly occupancy curve derived strictly from real cumulative net flow (no artificial floor)
  const dailyParkingTrend = hourlyFlow.map((item) => ({
    hour: item.hour,
    occupancy:
      configuredCapacity !== null
        ? Math.min(configuredCapacity, item.cumulativeOccupancy)
        : item.cumulativeOccupancy,
  }));

  const parking: ParkingAnalyticsSummary = {
    averageDwellTimeMinutes: avgDurationMinutes,
    averageDwellTimeFormatted: formatDurationHoursMins(avgDurationMinutes),
    maximumDwellTimeMinutes: maxDurationMinutes,
    maximumDwellTimeFormatted: formatDurationHoursMins(maxDurationMinutes),
    currentOccupancy: currentlyParked,
    totalCapacity: configuredCapacity ?? 0,
    occupancyPercentage,
    overstay4hCount,
    overstay12hCount,
    locationWiseOccupancy,
    dailyParkingTrend,
    isCapacityConfigured,
    configuredCapacity,
    availableCapacity,
    averageLiveOccupancyMinutes,
    averageLiveOccupancyFormatted: formatDurationHoursMins(averageLiveOccupancyMinutes),
    vehicleTypeOccupancy,
  };

  // 18. Real-Time Monitoring Feed Data
  // Build lookup of latest confidence score by plate from detections
  const latestConfidenceByPlate = new Map<string, number>();
  scopedDetections.forEach((d) => {
    if (!isUnknownPlateNumber(d.plateNumber)) {
      latestConfidenceByPlate.set(normalizePlateKey(d.plateNumber), d.confidence);
    }
  });

  const mapVisitToLiveItem = (v: VehicleMovementRecord): LiveMonitoringVehicleItem => {
    const plate = v.normalizedPlate || v.plateNumber;
    const isUnknown = isUnknownPlateNumber(plate);
    const conf = isUnknown ? null : (latestConfidenceByPlate.get(normalizePlateKey(plate)) ?? null);
    const status: LiveMonitoringVehicleItem["status"] = v.missingEntry
      ? "UNMATCHED_EXIT"
      : v.status === "ACTIVE"
        ? "IN"
        : "OUT";

    const elapsedMins =
      status === "IN"
        ? Math.max(0, Math.round((nowMs - new Date(v.entryTimestamp).getTime()) / 60000))
        : null;

    return {
      id: v.id,
      plateNumber: isUnknown ? "UNKNOWN PLATE" : plate,
      isUnknownPlate: isUnknown,
      vehicleType: normalizeVehicleType(v.vehicleType),
      vehicleColor: v.vehicleColor || "Unknown",
      cameraId:
        status === "OUT" || status === "UNMATCHED_EXIT"
          ? v.exitCameraId || v.entryCameraId
          : v.entryCameraId,
      cameraName:
        status === "OUT" || status === "UNMATCHED_EXIT"
          ? v.exitCameraName || v.entryCameraName
          : v.entryCameraName,
      detectionTimestamp: v.exitTimestamp || v.entryTimestamp,
      entryTimestamp: v.missingEntry ? null : v.entryTimestamp,
      exitTimestamp: v.exitTimestamp,
      status,
      snapshotUrl: v.exitSnapshotUrl || v.entrySnapshotUrl || "",
      confidence: conf,
      durationFormatted: v.durationFormatted,
      elapsedFormatted: elapsedMins !== null ? formatDurationHoursMins(elapsedMins) : null,
      vehicleCategory: v.vehicleCategory,
    };
  };

  const latestEntries = [...scopedVisits]
    .filter((v) => !v.missingEntry)
    .sort((a, b) => new Date(b.entryTimestamp).getTime() - new Date(a.entryTimestamp).getTime())
    .slice(0, 8)
    .map(mapVisitToLiveItem);

  const latestExits = [...scopedVisits]
    .filter((v) => v.exitTimestamp !== null)
    .sort(
      (a, b) =>
        new Date(b.exitTimestamp || b.updatedAt).getTime() -
        new Date(a.exitTimestamp || a.updatedAt).getTime(),
    )
    .slice(0, 8)
    .map(mapVisitToLiveItem);

  // Merge recent visits & detections into unified live monitoring table
  const visitActivityItems = [...scopedVisits]
    .sort(
      (a, b) =>
        new Date(b.exitTimestamp || b.entryTimestamp).getTime() -
        new Date(a.exitTimestamp || a.entryTimestamp).getTime(),
    )
    .map(mapVisitToLiveItem);

  const detectionActivityItems: LiveMonitoringVehicleItem[] = [...scopedDetections]
    .sort(
      (a, b) => new Date(b.detectionTimestamp).getTime() - new Date(a.detectionTimestamp).getTime(),
    )
    .filter((d) => {
      const pKey = normalizePlateKey(d.plateNumber);
      return !scopedVisits.some(
        (v) =>
          normalizePlateKey(v.normalizedPlate || v.plateNumber) === pKey &&
          Math.abs(
            new Date(v.entryTimestamp).getTime() - new Date(d.detectionTimestamp).getTime(),
          ) < 120_000,
      );
    })
    .map((d) => {
      const isUnknown = isUnknownPlateNumber(d.plateNumber);
      const isInside = !isUnknown && activePlateKeys.has(normalizePlateKey(d.plateNumber));
      return {
        id: d.id,
        plateNumber: isUnknown ? "UNKNOWN PLATE" : d.plateNumber,
        isUnknownPlate: isUnknown,
        vehicleType: normalizeVehicleType(d.vehicleType),
        vehicleColor: d.vehicleColor || "Unknown",
        cameraId: d.cameraId,
        cameraName: d.cameraName,
        detectionTimestamp: d.detectionTimestamp,
        entryTimestamp: d.detectionTimestamp,
        exitTimestamp: null,
        status: isInside ? "IN" : "DETECTED",
        snapshotUrl: d.vehicleSnapshotUrl || d.plateSnapshotUrl || "",
        confidence: d.confidence,
        durationFormatted: null,
        elapsedFormatted: null,
        vehicleCategory: "ANPR Feed",
      };
    });

  const recentActivity = [...visitActivityItems, ...detectionActivityItems]
    .sort((a, b) => {
      const ta = new Date(a.exitTimestamp || a.entryTimestamp || 0).getTime();
      const tb = new Date(b.exitTimestamp || b.entryTimestamp || 0).getTime();
      return tb - ta;
    })
    .slice(0, 20);

  const liveMonitoring: LiveMonitoringSummary = {
    liveDetectedCount: totalVehiclesDetected,
    currentlyInsideCount: currentlyParked,
    latestEntries,
    latestExits,
    recentActivity,
  };

  return {
    timeRange,
    startDate: bounds.startDate,
    endDate: bounds.endDate,
    timezone,
    activeTimeWindowLabel: activeTimeWin.label,
    appliedFilters: filters,
    kpis,
    ingressEgress,
    stayDuration,
    timingBreakdown,
    trafficFlow,
    heatmaps,
    repeatVehicles,
    liveMonitoring,
    hourlyTraffic,
    dailyTraffic,
    weeklyTraffic,
    monthlyTraffic,
    peakHours,
    vehicleTypes,
    registeredVsUnregistered,
    residentVsVisitor: categoryCounts,
    vehicleColors,
    cameraTraffic,
    parking,
  };
}
