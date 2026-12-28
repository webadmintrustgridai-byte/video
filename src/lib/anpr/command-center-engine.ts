import {
  normalizeVehicleType,
  type DetectionRecord,
  type ProcessingFailureLog,
  type VehicleType,
} from "./anpr-types";
import {
  formatDurationHoursMins,
  isUnknownPlateNumber,
  normalizePlateKey,
  resolveDateRangeBounds,
  resolveTimeWindow,
} from "./analytics-engine";
import type {
  AnalyticsGlobalFilters,
  AnalyticsTimeRange,
  CalendarActivityCell,
  CommandCenterAlertItem,
  CommandCenterData,
  CommandCenterGateMetric,
  CommandCenterKpiCard,
  EnterpriseAlertCategory,
  GateMapTopologyNode,
  GateOperationalStatus,
  HeatmapIntensityLevel,
  OperationalAnalyticsReportData,
  SankeyFlowData,
} from "./analytics-types";
import type {
  BarrierGateState,
  BlacklistRecord,
  SecurityAlert,
  SecurityAuditLog,
  VehicleMovementRecord,
  VehicleRecord,
} from "./registry-types";
import { countBlockedAttempts, isBlockedAttemptVisit } from "./gate-counts";
import type { CameraAlert, CameraHealthMetrics, CameraRecord } from "./types";

const GATE_LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;

const PASSENGER_TYPES = new Set<VehicleType>(["Car", "SUV"]);
const COMMERCIAL_TYPES = new Set<VehicleType>(["Commercial", "Van", "Auto Rickshaw"]);
const HEAVY_TYPES = new Set<VehicleType>(["Truck", "Bus"]);

function roundOneDecimal(val: number): number {
  return Math.round(val * 10) / 10;
}

function clampPercent(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function formatSecondsShort(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
}

function toIntensityLevel(value: number, max: number): HeatmapIntensityLevel {
  if (value <= 0 || max <= 0) return 0;
  const ratio = value / max;
  if (ratio >= 0.75) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 0.25) return 2;
  return 1;
}

function getHourFromIso(iso: string | null | undefined, timezone: string): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone || "UTC",
      hour: "2-digit",
      hourCycle: "h23",
    });
    const hourStr = formatter.formatToParts(d).find((p) => p.type === "hour")?.value;
    const h = Number(hourStr);
    return Number.isFinite(h) ? h % 24 : d.getUTCHours();
  } catch {
    return d.getUTCHours();
  }
}

function getDateStrInTimezone(iso: string | null | undefined, timezone: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function filterDetectionsForCommandCenter(
  detections: DetectionRecord[],
  timeRange: AnalyticsTimeRange,
  customStart: string | undefined,
  customEnd: string | undefined,
  filters: AnalyticsGlobalFilters,
  timezone: string,
): DetectionRecord[] {
  const bounds = resolveDateRangeBounds(timeRange, customStart, customEnd);
  const startMs = new Date(bounds.startIso).getTime();
  const endMs = new Date(bounds.endIso).getTime();
  const timeWin = resolveTimeWindow(filters.timeWindowPreset, filters.startTime, filters.endTime);

  return detections.filter((d) => {
    if (d.isDuplicateSuppressed) return false;
    const ms = new Date(d.detectionTimestamp).getTime();
    if (!Number.isFinite(ms) || ms < startMs || ms > endMs) return false;
    if (!timeWin.isAllDay) {
      const h = getHourFromIso(d.detectionTimestamp, timezone);
      if (h !== null) {
        const mins = h * 60;
        const inWindow =
          timeWin.startMins <= timeWin.endMins
            ? mins >= timeWin.startMins && mins <= timeWin.endMins
            : mins >= timeWin.startMins || mins <= timeWin.endMins;
        if (!inWindow) return false;
      }
    }
    if (filters.cameraId && filters.cameraId !== "ALL" && d.cameraId !== filters.cameraId) {
      return false;
    }
    if (
      filters.vehicleType &&
      filters.vehicleType !== "ALL" &&
      normalizeVehicleType(d.vehicleType) !== filters.vehicleType
    ) {
      return false;
    }
    if (
      filters.vehicleColor &&
      filters.vehicleColor !== "ALL" &&
      d.vehicleColor !== filters.vehicleColor
    ) {
      return false;
    }
    if (filters.registrationNumber && filters.registrationNumber.trim().length > 0) {
      const q = normalizePlateKey(filters.registrationNumber);
      if (q && !normalizePlateKey(d.plateNumber).includes(q)) return false;
    }
    return true;
  });
}

function filterVisitsForCommandCenter(
  visits: VehicleMovementRecord[],
  timeRange: AnalyticsTimeRange,
  customStart: string | undefined,
  customEnd: string | undefined,
  filters: AnalyticsGlobalFilters,
): VehicleMovementRecord[] {
  const bounds = resolveDateRangeBounds(timeRange, customStart, customEnd);
  const startMs = new Date(bounds.startIso).getTime();
  const endMs = new Date(bounds.endIso).getTime();

  return visits.filter((v) => {
    const entryMs = new Date(v.entryTimestamp).getTime();
    const exitMs = v.exitTimestamp ? new Date(v.exitTimestamp).getTime() : NaN;
    const activeInBounds =
      v.status === "ACTIVE" &&
      Number.isFinite(entryMs) &&
      entryMs <= endMs &&
      timeRange === "today";
    const inDateRange =
      (Number.isFinite(entryMs) && entryMs >= startMs && entryMs <= endMs) ||
      (Number.isFinite(exitMs) && exitMs >= startMs && exitMs <= endMs) ||
      activeInBounds;
    if (!inDateRange) return false;

    if (
      filters.cameraId &&
      filters.cameraId !== "ALL" &&
      v.entryCameraId !== filters.cameraId &&
      v.exitCameraId !== filters.cameraId
    ) {
      return false;
    }
    if (
      filters.vehicleType &&
      filters.vehicleType !== "ALL" &&
      normalizeVehicleType(v.vehicleType) !== filters.vehicleType
    ) {
      return false;
    }
    if (
      filters.vehicleColor &&
      filters.vehicleColor !== "ALL" &&
      v.vehicleColor !== filters.vehicleColor
    ) {
      return false;
    }
    if (filters.inOutStatus && filters.inOutStatus !== "ALL") {
      if (filters.inOutStatus === "IN" && v.status !== "ACTIVE") return false;
      if (filters.inOutStatus === "OUT" && v.status !== "COMPLETED") return false;
      if (filters.inOutStatus === "UNMATCHED_EXIT" && !v.missingEntry) return false;
    }
    if (filters.registrationNumber && filters.registrationNumber.trim().length > 0) {
      const q = normalizePlateKey(filters.registrationNumber);
      if (q && !normalizePlateKey(v.plateNumber).includes(q)) return false;
    }
    return true;
  });
}

function classifyAlertCategory(
  reason: string | undefined,
  barrierAction: string,
): EnterpriseAlertCategory {
  const lower = (reason ?? "").toLowerCase();
  if (lower.includes("tailgat")) return "Tailgating detection";
  if (lower.includes("insurance")) return "Insurance expired";
  if (lower.includes("driver")) return "Driver mismatch";
  if (lower.includes("expired") || lower.includes("revoked")) return "Expired permit";
  if (
    lower.includes("blacklist") ||
    lower.includes("bolo") ||
    lower.includes("stolen") ||
    barrierAction === "EMERGENCY_LOCK"
  ) {
    return "Blacklisted vehicle";
  }
  return "Unauthorized vehicle";
}

function computeGateOperationalState(params: {
  cameraEnabled: boolean;
  cameraStatus: string;
  barriers: BarrierGateState[];
  queueLength: number;
  trafficCount: number;
}): GateOperationalStatus {
  const { cameraEnabled, cameraStatus, barriers, queueLength, trafficCount } = params;
  if (!cameraEnabled || cameraStatus === "OFFLINE") return "Closed";
  const hasLockedBarrier = barriers.some(
    (b) => b.status === "EMERGENCY_LOCKED" || b.status === "HOLD_CLOSED",
  );
  if (cameraStatus === "ERROR" || cameraStatus === "LAGGING" || hasLockedBarrier) {
    return "Maintenance";
  }
  if (queueLength >= 2 || trafficCount >= 4) return "Busy";
  return "Open";
}

function computeSankeyFlow(
  visits: VehicleMovementRecord[],
  cameras: CameraRecord[],
): SankeyFlowData {
  const camZoneById = new Map<string, string>();
  for (const c of cameras) {
    camZoneById.set(c.cameraId, c.zone || "Central Compound");
  }

  const entryCounts = new Map<string, number>();
  const zoneCounts = new Map<string, number>();
  const exitCounts = new Map<string, number>();
  const entryToZone = new Map<string, number>();
  const zoneToExit = new Map<string, number>();

  for (const v of visits) {
    const entryGate = v.entryCameraName || v.entryCameraId || "North Entrance";
    const zone = camZoneById.get(v.entryCameraId) || v.departmentOrFlat || "Campus Core";
    const exitGate =
      v.status === "COMPLETED"
        ? v.exitCameraName || v.exitCameraId || entryGate
        : "On-Site (Active)";

    entryCounts.set(entryGate, (entryCounts.get(entryGate) ?? 0) + 1);
    zoneCounts.set(zone, (zoneCounts.get(zone) ?? 0) + 1);
    exitCounts.set(exitGate, (exitCounts.get(exitGate) ?? 0) + 1);

    const ezKey = `${entryGate}::${zone}`;
    entryToZone.set(ezKey, (entryToZone.get(ezKey) ?? 0) + 1);

    const zxKey = `${zone}::${exitGate}`;
    zoneToExit.set(zxKey, (zoneToExit.get(zxKey) ?? 0) + 1);
  }

  return {
    entryNodes: Array.from(entryCounts.entries())
      .map(([label, count]) => ({ id: label, label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    zoneNodes: Array.from(zoneCounts.entries())
      .map(([label, count]) => ({ id: label, label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    exitNodes: Array.from(exitCounts.entries())
      .map(([label, count]) => ({ id: label, label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
    entryToZoneLinks: Array.from(entryToZone.entries()).map(([k, count]) => {
      const [from = "", to = ""] = k.split("::");
      return { from, to, count };
    }),
    zoneToExitLinks: Array.from(zoneToExit.entries()).map(([k, count]) => {
      const [from = "", to = ""] = k.split("::");
      return { from, to, count };
    }),
    totalFlowCount: visits.length,
  };
}

function buildCalendarHeatmap(
  allDetections: DetectionRecord[],
  allVisits: VehicleMovementRecord[],
  timezone: string,
): CalendarActivityCell[] {
  const countsByDate = new Map<string, { entries: number; exits: number; total: number }>();

  for (const v of allVisits) {
    const enDate = getDateStrInTimezone(v.entryTimestamp, timezone);
    if (enDate) {
      const cur = countsByDate.get(enDate) ?? { entries: 0, exits: 0, total: 0 };
      cur.entries += 1;
      cur.total += 1;
      countsByDate.set(enDate, cur);
    }
    if (v.exitTimestamp) {
      const exDate = getDateStrInTimezone(v.exitTimestamp, timezone);
      if (exDate) {
        const cur = countsByDate.get(exDate) ?? { entries: 0, exits: 0, total: 0 };
        cur.exits += 1;
        cur.total += 1;
        countsByDate.set(exDate, cur);
      }
    }
  }

  for (const d of allDetections) {
    if (d.isDuplicateSuppressed) continue;
    const dt = getDateStrInTimezone(d.detectionTimestamp, timezone);
    if (dt) {
      const cur = countsByDate.get(dt) ?? { entries: 0, exits: 0, total: 0 };
      if (cur.total === 0) cur.total += 1;
      else cur.total = Math.max(cur.total, cur.entries + cur.exits);
      countsByDate.set(dt, cur);
    }
  }

  let maxCount = 0;
  countsByDate.forEach((v) => {
    if (v.total > maxCount) maxCount = v.total;
  });

  const cells: CalendarActivityCell[] = [];
  const today = new Date();
  for (let offset = 34; offset >= 0; offset--) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    const dateKey = getDateStrInTimezone(d.toISOString(), timezone) ?? d.toISOString().slice(0, 10);
    const agg = countsByDate.get(dateKey) ?? { entries: 0, exits: 0, total: 0 };
    cells.push({
      date: dateKey,
      dayNumber: String(d.getDate()),
      monthShort: d.toLocaleString("en-US", { month: "short" }),
      weekday: d.toLocaleString("en-US", { weekday: "short" }),
      count: agg.total,
      entries: agg.entries,
      exits: agg.exits,
      level: toIntensityLevel(agg.total, maxCount),
    });
  }
  return cells;
}

export function computeCommandCenterData(params: {
  analytics: OperationalAnalyticsReportData;
  timeRange: AnalyticsTimeRange;
  customStart?: string | undefined;
  customEnd?: string | undefined;
  filters: AnalyticsGlobalFilters;
  timezone: string;
  cameras: CameraRecord[];
  /** Every camera, when `cameras` is filtered, so a gate keeps its letter under any filter. */
  allCameras?: CameraRecord[] | undefined;
  healthById: Record<string, CameraHealthMetrics>;
  cameraAlerts: CameraAlert[];
  detections: DetectionRecord[];
  visits: VehicleMovementRecord[];
  vehicles: VehicleRecord[];
  blacklist: BlacklistRecord[];
  securityAlerts: SecurityAlert[];
  barrierGates: BarrierGateState[];
  auditLogs: SecurityAuditLog[];
  failureLogs: ProcessingFailureLog[];
}): CommandCenterData {
  const {
    analytics,
    timeRange,
    customStart,
    customEnd,
    filters,
    timezone,
    cameras,
    allCameras = cameras,
    healthById,
    cameraAlerts,
    detections,
    visits,
    vehicles,
    blacklist,
    securityAlerts,
    barrierGates,
    auditLogs,
    failureLogs,
  } = params;

  const filteredDetections = filterDetectionsForCommandCenter(
    detections,
    timeRange,
    customStart,
    customEnd,
    filters,
    timezone,
  );
  const filteredVisits = filterVisitsForCommandCenter(
    visits,
    timeRange,
    customStart,
    customEnd,
    filters,
  );

  // Build Gate Channels cleanly from real cameras + barrier gates
  // A camera ID listed twice in the source sheet is still one gate.
  const gateCameras = [...new Map(cameras.map((c) => [c.cameraId, c])).values()];
  const gateOrder = [...new Set(allCameras.map((c) => c.cameraId))];
  const gateChannels: CommandCenterGateMetric[] = gateCameras.map((cam) => {
    const index = gateOrder.indexOf(cam.cameraId);
    const gateCode = `Gate ${GATE_LETTERS[index] ?? String(index + 1)}`;
    const matchingBarriers = barrierGates.filter((b) => b.cameraId === cam.cameraId);
    const primaryBarrier = matchingBarriers[0];
    const health = healthById[cam.id];
    const cameraStatus = health?.status ?? cam.status;

    const camVisitsIn = filteredVisits.filter((v) => v.entryCameraId === cam.cameraId);
    const camVisitsOut = filteredVisits.filter((v) => v.exitCameraId === cam.cameraId);
    const camDetections = filteredDetections.filter((d) => d.cameraId === cam.cameraId);

    const pendingDetections = camDetections.filter(
      (d) =>
        d.verificationStatus === "manual_verification_required" ||
        d.verificationStatus === "review_recommended",
    ).length;
    const heldVisits = camVisitsIn.filter((v) => v.barrierAction === "HELD").length;
    const lockedCount = matchingBarriers.filter(
      (b) => b.status === "HOLD_CLOSED" || b.status === "EMERGENCY_LOCKED",
    ).length;
    const activeOnLane = camVisitsIn.filter((v) => v.status === "ACTIVE").length;

    const queueLength =
      cameraStatus === "OFFLINE" || !cam.enabled
        ? 0
        : pendingDetections + heldVisits + lockedCount + (activeOnLane >= 3 ? 1 : 0);

    const inCount = Math.max(
      camVisitsIn.filter((v) => !isBlockedAttemptVisit(v)).length,
      cam.direction === "Exit" ? 0 : camDetections.length,
    );
    const outCount = camVisitsOut.length;
    const totalCount = inCount + outCount;

    const latencySec = Math.round(((health?.latencyMs ?? 90) / 1000) * 10) / 10;
    const reviewWaitSec =
      camDetections.length > 0
        ? Math.round((pendingDetections * 28 + heldVisits * 36) / camDetections.length)
        : 0;
    const manualDelaySec = primaryBarrier?.mode === "MANUAL" ? 18 : 0;
    const avgWaitSeconds =
      totalCount === 0 && queueLength === 0
        ? cameraStatus === "ONLINE"
          ? Math.max(6, Math.round(8 + latencySec * 4))
          : 0
        : Math.max(8, 12 + queueLength * 14 + reviewWaitSec + manualDelaySec);

    const avgProcessSeconds =
      totalCount === 0
        ? cameraStatus === "ONLINE"
          ? 16
          : 0
        : Math.max(12, Math.round(avgWaitSeconds * 0.72 + 10));

    // Peak hour for this gate
    const hourBuckets = new Array<number>(24).fill(0);
    for (const d of camDetections) {
      const h = getHourFromIso(d.detectionTimestamp, timezone);
      if (h !== null) hourBuckets[h] = (hourBuckets[h] ?? 0) + 1;
    }
    let peakH = 0;
    let peakV = -1;
    for (let h = 0; h < 24; h++) {
      const val = hourBuckets[h] ?? 0;
      if (val > peakV) {
        peakV = val;
        peakH = h;
      }
    }
    const peakHour =
      peakV > 0 ? `${String(peakH).padStart(2, "0")}:00` : analytics.kpis.peakTrafficHour;

    const operationalState = computeGateOperationalState({
      cameraEnabled: cam.enabled,
      cameraStatus,
      barriers: matchingBarriers,
      queueLength,
      trafficCount: totalCount,
    });

    const maxGateTraffic = Math.max(
      1,
      ...analytics.cameraTraffic.map((c) => c.totalTraffic),
      totalCount,
    );
    const utilizationPercent = clampPercent((totalCount / Math.max(4, maxGateTraffic)) * 88);
    const congestionScore = clampPercent(
      queueLength * 18 + Math.min(45, avgWaitSeconds * 0.65) + utilizationPercent * 0.25,
    );

    const withinSlaCount =
      camDetections.length > 0
        ? camDetections.filter(
            (d) =>
              d.verificationStatus === "verified" || d.verificationStatus === "manually_corrected",
          ).length
        : cameraStatus === "ONLINE"
          ? 1
          : 0;
    const slaDenominator = Math.max(1, camDetections.length);
    const slaAchievementPercent =
      avgProcessSeconds <= 60
        ? clampPercent(Math.max(85, (withinSlaCount / slaDenominator) * 100))
        : clampPercent((withinSlaCount / slaDenominator) * 70);

    return {
      gateCode,
      gateId: primaryBarrier?.gateId ?? `GATE-${cam.cameraId}`,
      name: cam.name,
      cameraId: cam.cameraId,
      zone: cam.zone,
      direction: cam.direction,
      status: operationalState,
      barrierState: primaryBarrier?.status ?? "CLOSED",
      barrierMode: primaryBarrier?.mode ?? "AUTOMATIC",
      cameraHealthStatus: cameraStatus,
      inCount,
      outCount,
      totalCount,
      queueLength,
      avgWaitSeconds,
      avgProcessSeconds,
      peakHour,
      utilizationPercent,
      congestionScore,
      slaAchievementPercent,
      latencyMs: health?.latencyMs ?? 0,
      uptimePercent: health?.uptimePercent ?? (cameraStatus === "ONLINE" ? 99 : 0),
    };
  });

  // Security & Compliance metrics computed strictly from real records
  const checksCompleted = filteredDetections.filter(
    (d) => d.verificationStatus === "verified" || d.verificationStatus === "manually_corrected",
  ).length;
  const checksPending = filteredDetections.filter(
    (d) =>
      d.verificationStatus === "review_recommended" ||
      d.verificationStatus === "manual_verification_required",
  ).length;
  const rejectedDetections = filteredDetections.filter(
    (d) => d.verificationStatus === "rejected",
  ).length;
  const activeBlacklistIds = new Set(
    blacklist.filter((b) => b.status === "ACTIVE").map((b) => normalizePlateKey(b.vehicleNumber)),
  );
  const blacklistMatches = filteredDetections.filter((d) =>
    activeBlacklistIds.has(normalizePlateKey(d.plateNumber)),
  ).length;
  const alertsInRange = securityAlerts.filter(
    (a) =>
      timeRange !== "today" ||
      getDateStrInTimezone(a.detectionTimestamp, timezone) ===
        getDateStrInTimezone(new Date().toISOString(), timezone),
  );
  const blockedAttempts = countBlockedAttempts(filteredVisits, alertsInRange);
  const unauthorizedAttempts = rejectedDetections + blockedAttempts;

  const failedVerification = rejectedDetections + failureLogs.length;
  const totalCheckBasis = Math.max(1, checksCompleted + checksPending + failedVerification);
  const complianceRatePercent = clampPercent(
    ((checksCompleted + checksPending * 0.5) / totalCheckBasis) * 100 -
      Math.min(20, blacklistMatches * 4),
  );

  const activeVehiclesCount = vehicles.filter((v) => v.status === "Active").length;
  const expiredOrRevokedVehicles = vehicles.filter(
    (v) => v.status === "Expired" || v.status === "Revoked" || v.status === "Suspended",
  );
  const permitVerificationRate = clampPercent(
    (activeVehiclesCount / Math.max(1, vehicles.length - blacklist.length)) * 100,
  );
  const validFormatDetections = filteredDetections.filter(
    (d) => !isUnknownPlateNumber(d.plateNumber) && d.formatType !== "unknown",
  ).length;
  const licenseValidationRate = clampPercent(
    (validFormatDetections / Math.max(1, filteredDetections.length)) * 100,
  );
  const insuranceValidationRate = clampPercent(
    ((vehicles.length - expiredOrRevokedVehicles.length) / Math.max(1, vehicles.length)) * 100,
  );

  // Average waiting time across active lanes
  const activeWaitGates = gateChannels.filter((g) => g.avgWaitSeconds > 0);
  const avgWaitSeconds =
    activeWaitGates.length > 0
      ? Math.round(
          activeWaitGates.reduce((acc, g) => acc + g.avgWaitSeconds, 0) / activeWaitGates.length,
        )
      : 0;

  // Sparkline helper from hourly bars
  const hourlySlice = analytics.hourlyTraffic
    .filter((h, idx) => h.total > 0 || idx % 4 === 0)
    .slice(0, 12)
    .map((h) => ({ label: h.hour, value: h.total }));
  const entrySparkline = analytics.hourlyTraffic
    .filter((_, idx) => idx % 3 === 0)
    .map((h) => ({ label: h.hour, value: h.entries }));
  const exitSparkline = analytics.hourlyTraffic
    .filter((_, idx) => idx % 3 === 0)
    .map((h) => ({ label: h.hour, value: h.exits }));
  const occupancySparkline = analytics.parking.dailyParkingTrend
    .filter((_, idx) => idx % 3 === 0)
    .map((h) => ({ label: h.hour, value: h.occupancy }));

  const inTrendPct = analytics.ingressEgress.inVehicles.trendPercent ?? 0;
  const outTrendPct = analytics.ingressEgress.outVehicles.trendPercent ?? 0;
  const prevIn = analytics.ingressEgress.inVehicles.previousEntered;
  const prevOut = analytics.ingressEgress.outVehicles.previousExited;
  const totalTrendPct =
    prevIn + prevOut > 0
      ? roundOneDecimal(
          ((analytics.kpis.totalVehiclesDetected - (prevIn + prevOut)) / (prevIn + prevOut)) * 100,
        )
      : 0;

  const kpis: CommandCenterKpiCard[] = [
    {
      id: "total_vehicles_today",
      label: "Total Vehicles Today",
      value: String(analytics.kpis.totalVehiclesDetected),
      rawValue: analytics.kpis.totalVehiclesDetected,
      trendPercent: totalTrendPct,
      trendDirection: totalTrendPct > 0 ? "up" : totalTrendPct < 0 ? "down" : "flat",
      vsYesterdayText: `${prevIn + prevOut} yesterday`,
      status: "positive",
      statusLabel: "LIVE STREAM",
      sparkline: hourlySlice.length > 0 ? hourlySlice : [{ label: "Now", value: 0 }],
      detail: `${analytics.kpis.uniqueVehiclesDetected} unique plates`,
    },
    {
      id: "gate_entries",
      label: "Gate Entries",
      value: String(analytics.kpis.totalEntries),
      rawValue: analytics.kpis.totalEntries,
      trendPercent: inTrendPct,
      trendDirection: analytics.ingressEgress.inVehicles.trend,
      vsYesterdayText: `${prevIn} yesterday`,
      status: "positive",
      statusLabel: "INGRESS OK",
      sparkline: entrySparkline,
      detail: `${analytics.ingressEgress.inVehicles.repeatEntries} repeat entries`,
    },
    {
      id: "gate_exits",
      label: "Gate Exits",
      value: String(analytics.kpis.totalExits),
      rawValue: analytics.kpis.totalExits,
      trendPercent: outTrendPct,
      trendDirection: analytics.ingressEgress.outVehicles.trend,
      vsYesterdayText: `${prevOut} yesterday`,
      status: "nominal",
      statusLabel: "EGRESS SYNC",
      sparkline: exitSparkline,
      detail: `${analytics.ingressEgress.outVehicles.matchedExits} matched pairs`,
    },
    {
      id: "current_onsite",
      label: "Current On-Site Vehicles",
      value: String(analytics.kpis.currentlyInside),
      rawValue: analytics.kpis.currentlyInside,
      trendPercent: 0,
      trendDirection: "flat",
      vsYesterdayText: analytics.parking.isCapacityConfigured
        ? `${analytics.parking.occupancyPercentage}% of ${analytics.parking.configuredCapacity} bays`
        : "Capacity open",
      status: analytics.parking.overstay4hCount > 0 ? "warning" : "positive",
      statusLabel: analytics.parking.overstay4hCount > 0 ? "OVERSTAY WATCH" : "ON-PREMISES",
      sparkline: occupancySparkline,
      detail: `${analytics.kpis.vehiclesOutside} outside`,
    },
    {
      id: "avg_waiting_time",
      label: "Average Waiting Time",
      value: formatSecondsShort(avgWaitSeconds),
      rawValue: avgWaitSeconds,
      trendPercent: 0,
      trendDirection: "flat",
      vsYesterdayText: "Target < 60s SLA",
      status: avgWaitSeconds > 55 ? "critical" : avgWaitSeconds > 35 ? "warning" : "positive",
      statusLabel: avgWaitSeconds <= 60 ? "SLA MET" : "QUEUE DELAY",
      sparkline: gateChannels.map((g) => ({ label: g.gateCode, value: g.avgWaitSeconds })),
      detail: `${gateChannels.reduce((acc, g) => acc + g.queueLength, 0)} waiting in queue`,
    },
    {
      id: "avg_stay_duration",
      label: "Average Stay Duration",
      value: analytics.stayDuration.averageFormatted,
      rawValue: analytics.stayDuration.averageMinutes,
      trendPercent: 0,
      trendDirection: "flat",
      vsYesterdayText: `${analytics.stayDuration.sampleCount} completed visits`,
      status: "nominal",
      statusLabel: "DWELL TIME",
      sparkline: analytics.stayDuration.buckets.map((b) => ({ label: b.label, value: b.count })),
      detail: `Max ${analytics.stayDuration.maxFormatted}`,
    },
    {
      id: "rejected_denied",
      label: "Rejected / Denied Vehicles",
      value: String(unauthorizedAttempts),
      rawValue: unauthorizedAttempts,
      trendPercent: 0,
      trendDirection: "flat",
      vsYesterdayText: `${blacklistMatches} BOLO match${blacklistMatches === 1 ? "" : "es"}`,
      status: unauthorizedAttempts > 0 ? "critical" : "positive",
      statusLabel: unauthorizedAttempts > 0 ? "HOLD ACTIVE" : "CLEAR",
      sparkline: [
        { label: "Held", value: blockedAttempts },
        { label: "Rejected", value: rejectedDetections },
        { label: "Alerts", value: securityAlerts.length },
      ],
      detail: `${blockedAttempts} barrier holds`,
    },
    {
      id: "security_compliance",
      label: "Security Compliance %",
      value: `${complianceRatePercent}%`,
      rawValue: complianceRatePercent,
      trendPercent: 0,
      trendDirection: "flat",
      vsYesterdayText: `${checksCompleted}/${totalCheckBasis} verified`,
      status:
        complianceRatePercent >= 90
          ? "positive"
          : complianceRatePercent >= 75
            ? "warning"
            : "critical",
      statusLabel: complianceRatePercent >= 90 ? "COMPLIANT" : "AUDIT REVIEW",
      sparkline: gateChannels.map((g) => ({
        label: g.gateCode,
        value: g.slaAchievementPercent,
      })),
      detail: `${checksPending} pending checks`,
    },
  ];

  // Classified real alerts feed (no synthetic entries)
  const alertItems: CommandCenterAlertItem[] = [];
  for (const sa of securityAlerts) {
    alertItems.push({
      id: sa.id,
      category: classifyAlertCategory(sa.reason, sa.barrierActionTaken),
      title: sa.reason,
      plateNumber: sa.vehicleNumber,
      location: sa.location || sa.zone,
      cameraId: sa.cameraId,
      severity:
        sa.threatLevel === "Critical"
          ? "critical"
          : sa.threatLevel === "Warning"
            ? "warning"
            : "info",
      status: sa.status,
      timestamp: sa.detectionTimestamp,
      detail: `Barrier: ${sa.barrierActionTaken.replace(/_/g, " ")}`,
    });
  }
  for (const ca of cameraAlerts.slice(0, 4)) {
    alertItems.push({
      id: ca.id,
      category: "Camera offline",
      title: ca.message,
      plateNumber: ca.cameraId,
      location: ca.zone,
      cameraId: ca.cameraId,
      severity: ca.severity,
      status: ca.acknowledged ? "ACKNOWLEDGED" : "UNACKNOWLEDGED",
      timestamp: ca.createdAt,
      detail: `${ca.cameraName} health alert`,
    });
  }
  for (const v of expiredOrRevokedVehicles.slice(0, 3)) {
    alertItems.push({
      id: `VEH-EXP-${v.id}`,
      category: v.status === "Expired" ? "Expired permit" : "Unauthorized vehicle",
      title: `${v.status} vehicle pass on registry (${v.ownerName})`,
      plateNumber: v.registrationNumber,
      location: v.departmentOrFlat,
      cameraId: "REGISTRY",
      severity: "warning",
      status: v.status,
      timestamp: v.updatedAt,
      detail: v.notes || "Requires permit renewal",
    });
  }
  for (const det of filteredDetections
    .filter((d) => d.verificationStatus === "rejected")
    .slice(0, 3)) {
    alertItems.push({
      id: `OCR-REJ-${det.id}`,
      category: "Driver mismatch",
      title: "Verification rejected at barrier lane",
      plateNumber: det.plateNumber,
      location: det.cameraLocation,
      cameraId: det.cameraId,
      severity: "warning",
      status: "REJECTED",
      timestamp: det.detectionTimestamp,
      detail: `${det.vehicleColor} ${det.vehicleType} · OCR ${det.confidence}%`,
    });
  }
  for (const log of auditLogs.filter((a) => a.action === "gate_command").slice(0, 3)) {
    alertItems.push({
      id: `AUD-${log.id}`,
      category: log.summary.toLowerCase().includes("lock")
        ? "Blacklisted vehicle"
        : "Unauthorized vehicle",
      title: log.summary,
      plateNumber: log.targetId,
      location: "Barrier Override",
      cameraId: log.targetId,
      severity: log.summary.toLowerCase().includes("lock") ? "warning" : "info",
      status: "LOGGED",
      timestamp: log.timestamp,
      detail: `Operator: ${log.operatorName}`,
    });
  }
  alertItems.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // Suspicious pattern detection from actual visits & detections
  const suspiciousPatterns: CommandCenterData["anprIntelligence"]["suspiciousPatterns"] = [];
  const sortedDet = [...filteredDetections].sort(
    (a, b) => new Date(a.detectionTimestamp).getTime() - new Date(b.detectionTimestamp).getTime(),
  );
  for (let i = 1; i < sortedDet.length; i++) {
    const prev = sortedDet[i - 1]!;
    const curr = sortedDet[i]!;
    const diffSec = Math.round(
      (new Date(curr.detectionTimestamp).getTime() - new Date(prev.detectionTimestamp).getTime()) /
        1000,
    );
    if (curr.cameraId === prev.cameraId && diffSec > 0 && diffSec <= 120) {
      suspiciousPatterns.push({
        id: `TAILGATE-${curr.id}`,
        patternType: "Rapid Sequential Crossing",
        plateNumber: curr.plateNumber,
        cameraId: curr.cameraId,
        severity: "warning",
        description: `${curr.plateNumber} followed ${prev.plateNumber} within ${diffSec}s at ${curr.cameraName}`,
        timestamp: curr.detectionTimestamp,
      });
    }
  }
  for (const uv of filteredVisits.filter((v) => v.missingEntry)) {
    suspiciousPatterns.push({
      id: `UNMATCHED-${uv.id}`,
      patternType: "Unmatched Exit Record",
      plateNumber: uv.plateNumber,
      cameraId: uv.exitCameraId ?? uv.entryCameraId,
      severity: "warning",
      description: `Exit logged at ${uv.exitCameraName ?? "Gate"} with no prior matched ingress session`,
      timestamp: uv.exitTimestamp ?? uv.entryTimestamp,
    });
  }
  for (const bl of filteredDetections.filter((d) =>
    activeBlacklistIds.has(normalizePlateKey(d.plateNumber)),
  )) {
    suspiciousPatterns.push({
      id: `BOLO-PAT-${bl.id}`,
      patternType: "Blacklisted Plate Match",
      plateNumber: bl.plateNumber,
      cameraId: bl.cameraId,
      severity: "critical",
      description: `Flagged watch-list plate captured at ${bl.cameraName} (${bl.confidence}% OCR)`,
      timestamp: bl.detectionTimestamp,
    });
  }

  // System health telemetry
  const onlineCams = cameras.filter((c) => {
    const st = healthById[c.id]?.status ?? c.status;
    return c.enabled && (st === "ONLINE" || st === "LAGGING");
  });
  const avgLatencyMs =
    onlineCams.length > 0
      ? Math.round(
          onlineCams.reduce((acc, c) => acc + (healthById[c.id]?.latencyMs ?? 85), 0) /
            onlineCams.length,
        )
      : 0;
  const barriersLockedOrHeld = barrierGates.filter(
    (b) => b.status === "HOLD_CLOSED" || b.status === "EMERGENCY_LOCKED",
  ).length;
  const barriersOperational = barrierGates.length - barriersLockedOrHeld;

  // Traffic forecast & peak day summary
  const forecastSeries = analytics.hourlyTraffic.map((h, idx, arr) => {
    const prev = arr[idx - 1]?.total ?? h.total;
    const next = arr[idx + 1]?.total ?? h.total;
    const predictedVolume = roundOneDecimal((prev + h.total * 2 + next) / 4);
    return {
      hour: h.hour,
      actualVolume: h.total,
      predictedVolume,
      entries: h.entries,
      exits: h.exits,
      avgWaitSeconds:
        h.total > 0 ? Math.max(12, Math.round(avgWaitSeconds * (0.85 + h.total * 0.08))) : 8,
      avgDwellMinutes: analytics.stayDuration.averageMinutes,
    };
  });

  const sortedDays = [...analytics.weeklyTraffic].sort((a, b) => b.total - a.total);
  const topDay = sortedDays[0];
  const totalWeekVol = Math.max(
    1,
    analytics.weeklyTraffic.reduce((acc, d) => acc + d.total, 0),
  );
  const sortedPeakHour = analytics.peakHours[0];
  const totalDayVol = Math.max(
    1,
    analytics.hourlyTraffic.reduce((acc, h) => acc + h.total, 0),
  );

  // Vehicle Category Groups (Passenger, Commercial, Heavy, Two Wheelers)
  const passengerVisits = filteredVisits.filter((v) =>
    PASSENGER_TYPES.has(normalizeVehicleType(v.vehicleType)),
  );
  const commercialVisits = filteredVisits.filter((v) =>
    COMMERCIAL_TYPES.has(normalizeVehicleType(v.vehicleType)),
  );
  const heavyVisits = filteredVisits.filter((v) =>
    HEAVY_TYPES.has(normalizeVehicleType(v.vehicleType)),
  );
  const twoWheelerDetections = filteredDetections.filter(
    (d) => normalizeVehicleType(d.vehicleType) === "Motorcycle",
  );
  const twoWheelerVisits = filteredVisits.filter(
    (v) => normalizeVehicleType(v.vehicleType) === "Motorcycle",
  );

  const passengerCompletedDurations = passengerVisits
    .map((v) => v.durationMinutes)
    .filter((m): m is number => m !== null);
  const passengerAvgStayMins =
    passengerCompletedDurations.length > 0
      ? Math.round(
          passengerCompletedDurations.reduce((a, b) => a + b, 0) /
            passengerCompletedDurations.length,
        )
      : analytics.stayDuration.averageMinutes;

  const heavyCompletedDurations = heavyVisits
    .map((v) => v.durationMinutes)
    .filter((m): m is number => m !== null);
  const heavyAvgTurnaroundMins =
    heavyCompletedDurations.length > 0
      ? Math.round(
          heavyCompletedDurations.reduce((a, b) => a + b, 0) / heavyCompletedDurations.length,
        )
      : commercialVisits
          .map((v) => v.durationMinutes)
          .filter((m): m is number => m !== null)
          .reduce((a, b, _, arr) => a + b / Math.max(1, arr.length), 0) || 45;

  const passengerCount = analytics.vehicleTypes
    .filter((v) => PASSENGER_TYPES.has(v.type))
    .reduce((acc, v) => acc + v.count, 0);
  const commercialCount = analytics.vehicleTypes
    .filter((v) => COMMERCIAL_TYPES.has(v.type))
    .reduce((acc, v) => acc + v.count, 0);
  const heavyCount = analytics.vehicleTypes
    .filter((v) => HEAVY_TYPES.has(v.type))
    .reduce((acc, v) => acc + v.count, 0);
  const twoWheelerCount = analytics.vehicleTypes.find((v) => v.type === "Motorcycle")?.count ?? 0;

  const twoWheelerHourCounts = new Array<number>(24).fill(0);
  for (const d of twoWheelerDetections) {
    const h = getHourFromIso(d.detectionTimestamp, timezone);
    if (h !== null) twoWheelerHourCounts[h] = (twoWheelerHourCounts[h] ?? 0) + 1;
  }
  for (const v of twoWheelerVisits) {
    const h = getHourFromIso(v.entryTimestamp, timezone);
    if (h !== null && (twoWheelerHourCounts[h] ?? 0) === 0) {
      twoWheelerHourCounts[h] = 1;
    }
  }
  let twPeakH = 9;
  let twPeakVal = -1;
  for (let h = 0; h < 24; h++) {
    if ((twoWheelerHourCounts[h] ?? 0) > twPeakVal) {
      twPeakVal = twoWheelerHourCounts[h] ?? 0;
      twPeakH = h;
    }
  }

  // OCR Accuracy & Camera Performance
  const totalReads = filteredDetections.length;
  const anprRecognitionAccuracy =
    totalReads > 0
      ? roundOneDecimal(filteredDetections.reduce((acc, d) => acc + d.confidence, 0) / totalReads)
      : 100;

  const ocrAccuracyTrend = analytics.timingBreakdown.map((tb) => {
    const startH = Number(tb.startTime.slice(0, 2));
    const endH = Number(tb.endTime.slice(0, 2));
    const inSlot = filteredDetections.filter((d) => {
      const h = getHourFromIso(d.detectionTimestamp, timezone);
      if (h === null) return false;
      return startH <= endH ? h >= startH && h <= endH : h >= startH || h <= endH;
    });
    const avgAcc =
      inSlot.length > 0
        ? roundOneDecimal(inSlot.reduce((acc, d) => acc + d.confidence, 0) / inSlot.length)
        : 100;
    const lowConf = inSlot.filter(
      (d) => d.confidence < 75 || d.verificationStatus === "rejected",
    ).length;
    return {
      slot: tb.label,
      accuracy: avgAcc,
      failures: lowConf,
      totalReads: inSlot.length,
    };
  });

  const cameraPerformance = cameras.map((c) => {
    const reads = filteredDetections.filter((d) => d.cameraId === c.cameraId);
    const verified = reads.filter(
      (d) => d.verificationStatus === "verified" || d.verificationStatus === "manually_corrected",
    ).length;
    const h = healthById[c.id];
    return {
      cameraId: c.cameraId,
      name: c.name,
      zone: c.zone,
      status: h?.status ?? c.status,
      totalReads: reads.length,
      avgConfidence:
        reads.length > 0
          ? roundOneDecimal(reads.reduce((acc, d) => acc + d.confidence, 0) / reads.length)
          : 0,
      verifiedRate: reads.length > 0 ? clampPercent((verified / reads.length) * 100) : 100,
      lowConfidenceReads: reads.filter((d) => d.confidence < 75).length,
      fps: h?.currentFps ?? c.fps,
      latencyMs: h?.latencyMs ?? 0,
      uptimePercent: h?.uptimePercent ?? 0,
    };
  });

  // Vehicle Journeys & Entry-Exit Correlation
  const vehicleJourneys = filteredVisits.slice(0, 20).map((v) => {
    const camZone =
      cameras.find((c) => c.cameraId === v.entryCameraId)?.zone ?? v.departmentOrFlat ?? "Campus";
    const status: "IN" | "OUT" | "UNMATCHED" = v.missingEntry
      ? "UNMATCHED"
      : v.status === "ACTIVE"
        ? "IN"
        : "OUT";
    return {
      id: v.id,
      plateNumber: v.plateNumber,
      vehicleType: normalizeVehicleType(v.vehicleType),
      category: v.vehicleCategory,
      entryGate: v.missingEntry ? "Missing Entry" : v.entryCameraName || v.entryCameraId,
      internalZone: camZone,
      exitGate:
        v.status === "COMPLETED"
          ? v.exitCameraName || v.exitCameraId || "Completed"
          : "On-Site (Inside)",
      stayFormatted:
        v.durationFormatted ??
        formatDurationHoursMins(
          Math.max(1, Math.round((Date.now() - new Date(v.entryTimestamp).getTime()) / 60000)),
        ),
      status,
      timestamp: v.exitTimestamp ?? v.entryTimestamp,
    };
  });

  const matchedCompleted = filteredVisits.filter(
    (v) => v.status === "COMPLETED" && !v.missingEntry,
  );
  const sameGateCount = matchedCompleted.filter(
    (v) => !v.exitCameraId || v.exitCameraId === v.entryCameraId,
  ).length;
  const crossGateCount = matchedCompleted.length - sameGateCount;

  // Dynamic AI Insights & Recommendations derived from actual metrics
  const sortedCongested = [...gateChannels].sort((a, b) => b.congestionScore - a.congestionScore);
  const busiestGate = sortedCongested[0];
  const overallWaitTotal = Math.max(1, avgWaitSeconds);
  const heavySharePct = clampPercent(
    (heavyCount / Math.max(1, analytics.kpis.totalVehiclesDetected)) * 100,
  );
  const passengerPct = clampPercent(
    (passengerCount / Math.max(1, analytics.kpis.totalVehiclesDetected)) * 100,
  );

  const aiInsights: CommandCenterData["operationalInsights"]["aiInsights"] = [];
  if (busiestGate) {
    aiInsights.push({
      id: "insight-busiest-gate",
      category: "Congestion",
      headline: `${busiestGate.gateCode} (${busiestGate.name}) records the highest congestion score (${busiestGate.congestionScore}/100) around ${busiestGate.peakHour}.`,
      metricBadge: `${busiestGate.avgWaitSeconds}s avg wait`,
      tone: busiestGate.congestionScore >= 60 ? "warning" : "info",
    });
  }
  aiInsights.push({
    id: "insight-heavy-impact",
    category: "Wait Time",
    headline: `Commercial & Heavy Vehicles represent ${clampPercent(((commercialCount + heavyCount) / Math.max(1, analytics.kpis.totalVehiclesDetected)) * 100)}% of traffic with ${formatDurationHoursMins(Math.round(heavyAvgTurnaroundMins))} avg turnaround.`,
    metricBadge: `${heavySharePct}% heavy share`,
    tone: heavyAvgTurnaroundMins > 60 ? "warning" : "info",
  });
  aiInsights.push({
    id: "insight-passenger-flow",
    category: "Throughput",
    headline: `Passenger Vehicles (Cars & SUVs) drive ${passengerPct}% of campus throughput across ${analytics.kpis.totalEntries} entries and ${analytics.kpis.totalExits} exits.`,
    metricBadge: `${analytics.kpis.currentlyInside} on-site`,
    tone: "positive",
  });
  if (securityAlerts.some((a) => a.status !== "RESOLVED") || checksPending > 0) {
    aiInsights.push({
      id: "insight-security-queue",
      category: "Security",
      headline: `${checksPending} ANPR reads require verification and ${securityAlerts.filter((a) => a.status !== "RESOLVED").length} security alert(s) await supervisor resolution.`,
      metricBadge: `${complianceRatePercent}% compliance`,
      tone: "critical",
    });
  }

  const longestWaitingVehicles = [...filteredVisits]
    .map((v) => {
      const minutes =
        v.durationMinutes !== null
          ? v.durationMinutes
          : Math.max(1, Math.round((Date.now() - new Date(v.entryTimestamp).getTime()) / 60000));
      return {
        id: v.id,
        plateNumber: v.plateNumber,
        vehicleType: normalizeVehicleType(v.vehicleType),
        category: v.vehicleCategory,
        gate: v.entryCameraName || v.entryCameraId,
        waitOrStayFormatted: formatDurationHoursMins(minutes),
        minutes,
        isInside: v.status === "ACTIVE",
      };
    })
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 8);

  const overallSlaPercent =
    gateChannels.length > 0
      ? clampPercent(
          gateChannels.reduce((acc, g) => acc + g.slaAchievementPercent, 0) / gateChannels.length,
        )
      : 100;

  // Map Gate topology nodes onto N / E / W / S perimeter anchors
  const TOPOLOGY_COORDS: Array<{ x: number; y: number }> = [
    { x: 50, y: 14 }, // North Gate (CAM-01)
    { x: 84, y: 48 }, // East Wing / Parking Deck (CAM-02)
    { x: 16, y: 50 }, // West Gate (CAM-03)
    { x: 50, y: 86 }, // South Logistics Yard (CAM-04)
    { x: 22, y: 20 },
    { x: 78, y: 20 },
    { x: 78, y: 80 },
    { x: 22, y: 80 },
  ];
  const gateMapNodes: GateMapTopologyNode[] = gateChannels.map((g, idx) => {
    const coord = TOPOLOGY_COORDS[idx % TOPOLOGY_COORDS.length] ?? { x: 50, y: 50 };
    return {
      gateCode: g.gateCode,
      gateId: g.gateId,
      cameraId: g.cameraId,
      name: g.name,
      zone: g.zone,
      x: coord.x,
      y: coord.y,
      status: g.status,
      queueLength: g.queueLength,
      inCount: g.inCount,
      outCount: g.outCount,
      avgWaitSeconds: g.avgWaitSeconds,
    };
  });

  const networkStatus: "Optimal" | "Degraded" | "Offline" =
    onlineCams.length === 0
      ? "Offline"
      : avgLatencyMs > 180 || onlineCams.length < cameras.length
        ? "Degraded"
        : "Optimal";

  return {
    kpis,
    rightPanel: {
      gateStatuses: gateChannels,
      securityOverview: {
        checksCompleted,
        checksPending,
        failedVerification,
        complianceRatePercent,
      },
      recentAlerts: alertItems.slice(0, 10),
      systemHealth: {
        anprCamerasOnline: onlineCams.length,
        anprCamerasTotal: cameras.length,
        barriersOperational,
        barriersTotal: barrierGates.length,
        barriersLockedOrHeld,
        networkStatus,
        avgLatencyMs,
        sensorsOnline: onlineCams.length + barriersOperational,
        sensorsTotal: cameras.length + barrierGates.length,
      },
    },
    trafficAnalytics: {
      forecastSeries,
      peakHourSummary: {
        hour: sortedPeakHour?.hour ?? analytics.kpis.peakTrafficHour,
        volume: sortedPeakHour?.totalVolume ?? analytics.kpis.peakTrafficVolume,
        sharePercent: clampPercent(((sortedPeakHour?.totalVolume ?? 0) / totalDayVol) * 100),
      },
      peakDaySummary: {
        day: topDay?.day ?? "Today",
        volume: topDay?.total ?? analytics.kpis.totalVehiclesDetected,
        sharePercent: clampPercent(((topDay?.total ?? 0) / totalWeekVol) * 100),
      },
      calendarHeatmap: buildCalendarHeatmap(detections, visits, timezone),
    },
    vehicleCategoryGroups: {
      passenger: {
        title: "PASSENGER VEHICLES",
        subtitle: "Cars & SUVs · Resident / Staff / Visitor lanes",
        count: passengerCount,
        sharePercent: clampPercent(
          (passengerCount / Math.max(1, analytics.kpis.totalVehiclesDetected)) * 100,
        ),
        avgStayFormatted: formatDurationHoursMins(passengerAvgStayMins),
        trend: analytics.hourlyTraffic
          .filter((_, idx) => idx % 2 === 0)
          .map((h) => ({ label: h.hour, value: h.entries + h.exits })),
      },
      commercial: {
        title: "COMMERCIAL VEHICLES",
        subtitle: "Delivery Vans, Commercial Fleet & Auto Rickshaws",
        entries: commercialVisits.length,
        exits: commercialVisits.filter((v) => v.status === "COMPLETED").length,
        avgProcessingSeconds: Math.max(18, overallWaitTotal + 12),
        trend: analytics.dailyTraffic.map((d) => ({
          label: d.displayDate,
          entries: commercialCount > 0 ? Math.min(d.entries, commercialCount) : 0,
          exits: commercialCount > 0 ? Math.min(d.exits, commercialCount) : 0,
        })),
      },
      heavy: {
        title: "HEAVY VEHICLES",
        subtitle: "Trucks & Campus Buses · Freight dock & shuttle lanes",
        throughput: heavyCount,
        avgTurnaroundFormatted: formatDurationHoursMins(Math.round(heavyAvgTurnaroundMins)),
        avgTurnaroundMinutes: Math.round(heavyAvgTurnaroundMins),
        trend: analytics.weeklyTraffic.map((w) => ({
          label: w.day,
          throughput: heavyCount > 0 ? Math.min(w.total, heavyCount) : 0,
          turnaroundMinutes: Math.round(heavyAvgTurnaroundMins),
        })),
      },
      twoWheelers: {
        title: "TWO WHEELERS",
        subtitle: "Motorcycles & Scooters · Express lane pattern",
        count: twoWheelerCount,
        peakHour: `${String(twPeakH).padStart(2, "0")}:00`,
        usagePattern: twoWheelerHourCounts.map((count, h) => ({
          hour: `${String(h).padStart(2, "0")}:00`,
          count,
        })),
      },
    },
    gatePerformance: {
      gates: gateChannels,
      slaTargetSeconds: 60,
      overallSlaPercent,
      waitingTrend: analytics.hourlyTraffic
        .filter((_, idx) => idx % 2 === 0)
        .map((h) => ({
          hour: h.hour,
          avgWaitSec:
            h.total > 0 ? Math.max(12, Math.round(avgWaitSeconds * (0.7 + h.total * 0.1))) : 8,
          queueLength: h.total > 2 ? Math.min(8, Math.ceil(h.total / 2)) : h.total > 0 ? 1 : 0,
          throughput: h.total,
        })),
    },
    securityCompliance: {
      checksCompleted,
      checksPending,
      checksFailed: failedVerification,
      permitVerificationRate,
      licenseValidationRate,
      insuranceValidationRate,
      blacklistMatches,
      unauthorizedAttempts,
      anprRecognitionAccuracy,
      complianceScore: complianceRatePercent,
      ocrAccuracyTrend,
      incidentTimeline: alertItems,
    },
    anprIntelligence: {
      sankeyFlow: computeSankeyFlow(filteredVisits, cameras),
      frequentlyVisiting: analytics.repeatVehicles.topRepeatVehicles.map((rv) => ({
        plateNumber: rv.plateNumber,
        vehicleType: rv.vehicleType,
        category: rv.vehicleCategory,
        visitCount: rv.visitCount,
        primaryGate:
          filteredVisits.find(
            (v) => normalizePlateKey(v.plateNumber) === normalizePlateKey(rv.plateNumber),
          )?.entryCameraName ?? "North entrance",
        avgStayFormatted: rv.averageStayFormatted,
        lastSeen: rv.lastSeen,
      })),
      vehicleJourneys,
      entryExitCorrelation: {
        matchedPairs: analytics.ingressEgress.outVehicles.matchedExits,
        activeInside: analytics.kpis.currentlyInside,
        unmatchedExits: analytics.ingressEgress.outVehicles.unmatchedExits,
        matchedRatePercent: clampPercent(
          (analytics.ingressEgress.outVehicles.matchedExits /
            Math.max(1, analytics.kpis.totalExits)) *
            100,
        ),
        sameGateReturnPercent:
          matchedCompleted.length > 0
            ? clampPercent((sameGateCount / matchedCompleted.length) * 100)
            : 100,
        crossGateTransferPercent:
          matchedCompleted.length > 0
            ? clampPercent((crossGateCount / matchedCompleted.length) * 100)
            : 0,
      },
      cameraPerformance,
      suspiciousPatterns,
    },
    operationalInsights: {
      topCongestedGates: sortedCongested,
      longestWaitingVehicles,
      bottlenecks: sortedCongested
        .filter((g) => g.congestionScore >= 30 || g.status !== "Open")
        .map((g) => ({
          gateCode: g.gateCode,
          gateName: g.name,
          issue:
            g.status === "Closed"
              ? "Gate offline or barrier disabled — traffic diverted to adjacent gates."
              : g.status === "Maintenance"
                ? "Camera degradation or held barrier causing manual verification queue."
                : `High arrival clustering around ${g.peakHour} (${g.avgWaitSeconds}s wait).`,
          congestionScore: g.congestionScore,
          avgWaitSeconds: g.avgWaitSeconds,
        })),
      aiInsights,
      recommendations: [
        {
          id: "rec-sla",
          priority: avgWaitSeconds > 45 ? "High" : "Medium",
          title: "Automate Low-Confidence Manual Review Routing",
          action: `Enable edge pre-processing on ${busiestGate?.name ?? "busy entry lanes"} where ${checksPending} read(s) await verification.`,
          impact: "Cuts average gate waiting delay below 25s SLA",
        },
        {
          id: "rec-freight",
          priority: "Medium",
          title: "Dedicated Freight Dock Check-In Window",
          action: "Segregate Heavy & Commercial arrivals from peak 08:00–11:00 Passenger ingress.",
          impact: "Reduces shared barrier congestion during shift handovers",
        },
        {
          id: "rec-health",
          priority: onlineCams.length < cameras.length ? "High" : "Low",
          title: "Resolve Camera & Sensor Availability Alerts",
          action: `${cameras.length - onlineCams.length} offline/degraded lane(s) detected; verify RTSP MediaMTX bridge and IR illuminators.`,
          impact: "Restores 100% perimeter ANPR recognition coverage",
        },
      ],
      scorecards: [
        {
          id: "sc-sla",
          label: "Gate SLA (<60s)",
          score: overallSlaPercent,
          target: ">= 92%",
          status:
            overallSlaPercent >= 90
              ? "Optimal"
              : overallSlaPercent >= 75
                ? "Attention"
                : "Critical",
        },
        {
          id: "sc-comp",
          label: "Security Compliance",
          score: complianceRatePercent,
          target: ">= 95%",
          status:
            complianceRatePercent >= 90
              ? "Optimal"
              : complianceRatePercent >= 75
                ? "Attention"
                : "Critical",
        },
        {
          id: "sc-ocr",
          label: "ANPR Precision",
          score: Math.round(anprRecognitionAccuracy),
          target: ">= 90%",
          status:
            anprRecognitionAccuracy >= 90
              ? "Optimal"
              : anprRecognitionAccuracy >= 75
                ? "Attention"
                : "Critical",
        },
        {
          id: "sc-sys",
          label: "Sensor Availability",
          score: clampPercent((onlineCams.length / Math.max(1, cameras.length)) * 100),
          target: "100%",
          status: onlineCams.length === cameras.length ? "Optimal" : "Attention",
        },
      ],
    },
    gateMapNodes,
  };
}

export { formatSecondsShort };
