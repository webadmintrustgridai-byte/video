import {
  ALL_VEHICLE_TYPES,
  normalizeVehicleType,
  VEHICLE_TYPE_LABELS,
  type DetectionRecord,
} from "./anpr-types";
import type { GeneratedReport, ReportFilterCriteria } from "./analytics-types";
import {
  formatDurationHoursMins,
  isUnknownPlateNumber,
  normalizePlateKey,
} from "./analytics-engine";
import { googleSheetsSync } from "./google-sheets-sync-service";
import { normalizeIndianPlateNumber } from "./indian-plate-normalizer";
import { generateReportPdfBytes } from "./pdf-generator";
import type { SecurityAlert, VehicleMovementRecord, VehicleRecord } from "./registry-types";
import type { CameraRecord } from "./types";
import { generateXlsxWorkbook } from "./xlsx-generator";

export interface ReportDataSources {
  visits: VehicleMovementRecord[];
  detections: DetectionRecord[];
  vehicles: VehicleRecord[];
  alerts: SecurityAlert[];
  cameras: CameraRecord[];
}

function getMatchedMinutes(v: VehicleMovementRecord): number | null {
  if (v.missingEntry) return null;
  if (typeof v.durationMinutes === "number" && v.durationMinutes > 0) return v.durationMinutes;
  if (v.exitTimestamp) {
    const diff = new Date(v.exitTimestamp).getTime() - new Date(v.entryTimestamp).getTime();
    if (diff > 0) return Math.max(1, Math.round(diff / 60000));
  }
  return null;
}

function classifyStayBucketLabel(mins: number): string {
  if (mins < 15) return "< 15 min";
  if (mins < 30) return "15–30 min";
  if (mins < 60) return "30–60 min";
  if (mins < 120) return "1–2 hours";
  if (mins <= 240) return "2–4 hours";
  return "> 4 hours";
}

export function generateReportDataset(
  filters: ReportFilterCriteria,
  sources: ReportDataSources,
  operatorName = "Security Operations",
): GeneratedReport {
  const now = new Date().toISOString();
  const startMs = new Date(
    `${filters.startDate}T${filters.startTime || "00:00"}:00.000Z`,
  ).getTime();
  const endMs = new Date(`${filters.endDate}T${filters.endTime || "23:59"}:59.999Z`).getTime();

  const targetPlateNormalized = filters.registrationNumber
    ? normalizeIndianPlateNumber(filters.registrationNumber).normalizedPlate
    : null;

  // Filter visits across all supported parameters
  const filteredVisits = sources.visits.filter((v) => {
    const entryMs = new Date(v.entryTimestamp).getTime();
    if (entryMs < startMs || entryMs > endMs) return false;

    if (filters.cameraId && filters.cameraId !== "ALL") {
      if (v.entryCameraId !== filters.cameraId && v.exitCameraId !== filters.cameraId) return false;
    }

    if (filters.vehicleCategory && filters.vehicleCategory !== "ALL") {
      if (v.vehicleCategory !== filters.vehicleCategory) return false;
    }

    if (filters.vehicleType && filters.vehicleType !== "ALL") {
      if (normalizeVehicleType(v.vehicleType) !== filters.vehicleType) return false;
    }

    if (filters.vehicleColor && filters.vehicleColor !== "ALL") {
      if ((v.vehicleColor || "Unknown") !== filters.vehicleColor) return false;
    }

    if (filters.inOutStatus && filters.inOutStatus !== "ALL") {
      if (filters.inOutStatus === "IN" && v.status !== "ACTIVE") return false;
      if (filters.inOutStatus === "OUT" && !v.exitTimestamp && v.status !== "COMPLETED")
        return false;
      if (filters.inOutStatus === "UNMATCHED_EXIT" && !v.missingEntry) return false;
    }

    if (targetPlateNormalized) {
      const p = v.normalizedPlate || v.plateNumber;
      if (
        !p.includes(targetPlateNormalized) &&
        !normalizePlateKey(p).includes(normalizePlateKey(targetPlateNormalized))
      ) {
        return false;
      }
    }

    return true;
  });

  // Filter alerts
  const filteredAlerts = sources.alerts.filter((a) => {
    const aMs = new Date(a.detectionTimestamp).getTime();
    if (aMs < startMs || aMs > endMs) return false;

    if (filters.cameraId && filters.cameraId !== "ALL") {
      if (a.cameraId !== filters.cameraId) return false;
    }

    if (filters.incidentSeverity && filters.incidentSeverity !== "ALL") {
      if (a.threatLevel !== filters.incidentSeverity) return false;
    }

    if (targetPlateNormalized) {
      if (!a.vehicleNumber.includes(targetPlateNormalized)) return false;
    }

    return true;
  });

  switch (filters.reportType) {
    case "daily_movement": {
      const durations = filteredVisits
        .map(getMatchedMinutes)
        .filter((d): d is number => d !== null);
      const avgDuration =
        durations.length > 0
          ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
          : 0;
      const totalCharges = filteredVisits.reduce((acc, v) => acc + (v.parkingCharge || 0), 0);

      return {
        reportType: "daily_movement",
        title: "Daily Vehicle Movement Report",
        description:
          "Comprehensive chronological movement records across all entry and exit lanes.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          {
            label: "Total Movements",
            value: filteredVisits.length,
            detail: "Recorded in date window",
          },
          {
            label: "Completed Visits",
            value: filteredVisits.filter((v) => v.status === "COMPLETED").length,
          },
          { label: "Average Duration", value: formatDurationHoursMins(avgDuration) },
          { label: "Total Parking Revenue", value: `₹${totalCharges.toLocaleString()}` },
        ],
        columns: [
          { key: "plateNumber", label: "License Plate" },
          { key: "vehicleType", label: "Vehicle Type" },
          { key: "category", label: "Category" },
          { key: "entryTime", label: "Entry Time" },
          { key: "entryCamera", label: "Entry Camera" },
          { key: "exitTime", label: "Exit Time" },
          { key: "duration", label: "Duration" },
          { key: "parkingCharge", label: "Fee (₹)", align: "right" },
          { key: "status", label: "Status" },
        ],
        records: filteredVisits.map((v) => ({
          id: v.id,
          plateNumber: v.normalizedPlate || v.plateNumber,
          vehicleType: VEHICLE_TYPE_LABELS[normalizeVehicleType(v.vehicleType)],
          category: v.vehicleCategory,
          entryTime: v.missingEntry
            ? "Unmatched Exit"
            : new Date(v.entryTimestamp).toLocaleString("en-IN"),
          entryCamera: v.entryCameraName || v.entryCameraId,
          exitTime: v.exitTimestamp
            ? new Date(v.exitTimestamp).toLocaleString("en-IN")
            : "Currently Inside",
          duration: v.durationMinutes ? formatDurationHoursMins(v.durationMinutes) : "--",
          parkingCharge: v.parkingCharge || 0,
          status: v.missingEntry ? "UNMATCHED_EXIT" : v.status,
          snapshotUrl: v.entrySnapshotUrl,
        })),
        totalRecords: filteredVisits.length,
      };
    }

    case "weekly_vehicle": {
      const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const byDay = days.map((dayName, idx) => {
        const dayVisits = filteredVisits.filter(
          (v) => new Date(v.entryTimestamp).getUTCDay() === idx,
        );
        const entries = dayVisits.filter((v) => !v.missingEntry).length;
        const exits = dayVisits.filter((v) => v.exitTimestamp !== null).length;
        const unique = new Set(
          dayVisits
            .filter((v) => !isUnknownPlateNumber(v.normalizedPlate || v.plateNumber))
            .map((v) => normalizePlateKey(v.normalizedPlate || v.plateNumber)),
        ).size;
        const durs = dayVisits.map(getMatchedMinutes).filter((d): d is number => d !== null);
        const avg = durs.length > 0 ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0;
        return {
          id: `day-${dayName}`,
          day: dayName,
          entries,
          exits,
          totalMovements: entries + exits,
          uniqueVehicles: unique,
          netFlow: entries - exits,
          avgStay: formatDurationHoursMins(avg),
        };
      });

      const totalIn = byDay.reduce((a, b) => a + b.entries, 0);
      const totalOut = byDay.reduce((a, b) => a + b.exits, 0);
      const peakDay = [...byDay].sort((a, b) => b.totalMovements - a.totalMovements)[0];

      return {
        reportType: "weekly_vehicle",
        title: "Weekly Vehicle Traffic Report",
        description:
          "Day-of-week ingress, egress, unique vehicle counts, and average stay durations.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Total Weekly Ingress", value: totalIn },
          { label: "Total Weekly Egress", value: totalOut },
          { label: "Daily Average Entries", value: Number((totalIn / 7).toFixed(1)) },
          {
            label: "Peak Traffic Day",
            value: peakDay && peakDay.totalMovements > 0 ? peakDay.day : "N/A",
          },
        ],
        columns: [
          { key: "day", label: "Day of Week" },
          { key: "entries", label: "Entries (IN)", align: "right" },
          { key: "exits", label: "Exits (OUT)", align: "right" },
          { key: "totalMovements", label: "Total Flow", align: "right" },
          { key: "uniqueVehicles", label: "Unique Vehicles", align: "right" },
          { key: "netFlow", label: "Net Balance", align: "right" },
          { key: "avgStay", label: "Avg Stay", align: "right" },
        ],
        records: byDay,
        totalRecords: byDay.length,
      };
    }

    case "monthly_vehicle": {
      const months = [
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
      ];
      const byMonth = months.map((monthName, idx) => {
        const mVisits = filteredVisits.filter(
          (v) => new Date(v.entryTimestamp).getUTCMonth() === idx,
        );
        const entries = mVisits.filter((v) => !v.missingEntry).length;
        const exits = mVisits.filter((v) => v.exitTimestamp !== null).length;
        const unique = new Set(
          mVisits
            .filter((v) => !isUnknownPlateNumber(v.normalizedPlate || v.plateNumber))
            .map((v) => normalizePlateKey(v.normalizedPlate || v.plateNumber)),
        ).size;
        const overstays = mVisits.filter((v) => v.isOverstay).length;
        const durs = mVisits.map(getMatchedMinutes).filter((d): d is number => d !== null);
        const avg = durs.length > 0 ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0;
        return {
          id: `month-${monthName}`,
          month: monthName,
          entries,
          exits,
          totalMovements: entries + exits,
          uniqueVehicles: unique,
          overstays,
          avgStay: formatDurationHoursMins(avg),
        };
      });

      const totalIn = byMonth.reduce((a, b) => a + b.entries, 0);
      const totalOut = byMonth.reduce((a, b) => a + b.exits, 0);
      const busiest = [...byMonth].sort((a, b) => b.totalMovements - a.totalMovements)[0];

      return {
        reportType: "monthly_vehicle",
        title: "Monthly Vehicle Traffic Report",
        description: "Month-by-month ingress, egress, unique fleet footprint, and overstay counts.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Total Period Ingress", value: totalIn },
          { label: "Total Period Egress", value: totalOut },
          { label: "Active Months", value: byMonth.filter((m) => m.totalMovements > 0).length },
          {
            label: "Peak Month",
            value: busiest && busiest.totalMovements > 0 ? busiest.month : "N/A",
          },
        ],
        columns: [
          { key: "month", label: "Month" },
          { key: "entries", label: "Entries (IN)", align: "right" },
          { key: "exits", label: "Exits (OUT)", align: "right" },
          { key: "totalMovements", label: "Total Volume", align: "right" },
          { key: "uniqueVehicles", label: "Unique Plates", align: "right" },
          { key: "overstays", label: "Overstays", align: "right" },
          { key: "avgStay", label: "Avg Stay", align: "right" },
        ],
        records: byMonth,
        totalRecords: byMonth.length,
      };
    }

    case "vehicle_type_report": {
      const totalAll = filteredVisits.length || 1;
      const rows = ALL_VEHICLE_TYPES.map((type) => {
        const list = filteredVisits.filter((v) => normalizeVehicleType(v.vehicleType) === type);
        const entries = list.filter((v) => !v.missingEntry).length;
        const exits = list.filter((v) => v.exitTimestamp !== null).length;
        const inside = list.filter((v) => v.status === "ACTIVE").length;
        const durs = list.map(getMatchedMinutes).filter((d): d is number => d !== null);
        const avg = durs.length > 0 ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0;
        return {
          id: `vtype-${type}`,
          vehicleType: VEHICLE_TYPE_LABELS[type],
          count: list.length,
          share: `${filteredVisits.length > 0 ? Math.round((list.length / totalAll) * 100) : 0}%`,
          entries,
          exits,
          currentlyInside: inside,
          avgStay: formatDurationHoursMins(avg),
        };
      });

      const topCategory = [...rows].sort((a, b) => b.count - a.count)[0];

      return {
        reportType: "vehicle_type_report",
        title: "Vehicle Classification & Type Report",
        description:
          "Breakdown of traffic share, ingress/egress, and stay durations across all 9 vehicle categories.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Total Classified Visits", value: filteredVisits.length },
          { label: "Active Categories", value: rows.filter((r) => r.count > 0).length },
          {
            label: "Dominant Category",
            value: topCategory && topCategory.count > 0 ? topCategory.vehicleType : "N/A",
          },
          { label: "Dominant Share", value: topCategory ? topCategory.share : "0%" },
        ],
        columns: [
          { key: "vehicleType", label: "Vehicle Category" },
          { key: "count", label: "Total Count", align: "right" },
          { key: "share", label: "Traffic Share", align: "right" },
          { key: "entries", label: "Entries (IN)", align: "right" },
          { key: "exits", label: "Exits (OUT)", align: "right" },
          { key: "currentlyInside", label: "Inside Now", align: "right" },
          { key: "avgStay", label: "Avg Stay", align: "right" },
        ],
        records: rows,
        totalRecords: rows.length,
      };
    }

    case "stay_duration_report": {
      const matched = filteredVisits
        .map((v) => ({ visit: v, mins: getMatchedMinutes(v) }))
        .filter(
          (item): item is { visit: VehicleMovementRecord; mins: number } => item.mins !== null,
        );

      const durs = matched.map((m) => m.mins);
      const avg = durs.length > 0 ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 0;
      const min = durs.length > 0 ? Math.min(...durs) : 0;
      const max = durs.length > 0 ? Math.max(...durs) : 0;

      return {
        reportType: "stay_duration_report",
        title: "Vehicle Stay Duration Analytics Report",
        description: "Matched entry-to-exit stay duration analysis grouped by duration tiers.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Matched Visits Analyzed", value: matched.length },
          { label: "Average Stay Duration", value: formatDurationHoursMins(avg) },
          { label: "Minimum Stay", value: formatDurationHoursMins(min) },
          { label: "Maximum Stay", value: formatDurationHoursMins(max) },
        ],
        columns: [
          { key: "plateNumber", label: "License Plate" },
          { key: "vehicleType", label: "Vehicle Type" },
          { key: "entryTime", label: "Entry Time" },
          { key: "exitTime", label: "Exit Time" },
          { key: "durationMinutes", label: "Minutes", align: "right" },
          { key: "durationFormatted", label: "Stay Duration" },
          { key: "durationTier", label: "Duration Bucket" },
        ],
        records: matched
          .sort((a, b) => b.mins - a.mins)
          .map(({ visit, mins }) => ({
            id: visit.id,
            plateNumber: visit.normalizedPlate || visit.plateNumber,
            vehicleType: VEHICLE_TYPE_LABELS[normalizeVehicleType(visit.vehicleType)],
            entryTime: new Date(visit.entryTimestamp).toLocaleString("en-IN"),
            exitTime: visit.exitTimestamp
              ? new Date(visit.exitTimestamp).toLocaleString("en-IN")
              : "--",
            durationMinutes: mins,
            durationFormatted: formatDurationHoursMins(mins),
            durationTier: classifyStayBucketLabel(mins),
            snapshotUrl: visit.entrySnapshotUrl,
          })),
        totalRecords: matched.length,
      };
    }

    case "peak_traffic_report": {
      const hourRows = Array.from({ length: 24 }, (_, h) => {
        const entries = filteredVisits.filter(
          (v) => !v.missingEntry && new Date(v.entryTimestamp).getUTCHours() === h,
        ).length;
        const exits = filteredVisits.filter(
          (v) => v.exitTimestamp && new Date(v.exitTimestamp).getUTCHours() === h,
        ).length;
        const total = entries + exits;
        const period =
          h >= 8 && h <= 11
            ? "Morning Peak"
            : h >= 16 && h <= 20
              ? "Evening Peak"
              : h >= 21 || h < 6
                ? "Night Low"
                : "Afternoon Normal";
        return {
          id: `hr-${h}`,
          timeSlot: `${String(h).padStart(2, "0")}:00 - ${String((h + 1) % 24).padStart(2, "0")}:00`,
          period,
          entries,
          exits,
          total,
          imbalance: entries - exits,
        };
      });

      const peakRow = [...hourRows].sort((a, b) => b.total - a.total)[0];
      const totalMovements = hourRows.reduce((a, b) => a + b.total, 0);

      return {
        reportType: "peak_traffic_report",
        title: "Peak Traffic & Hourly Intensity Report",
        description:
          "24-hour traffic throughput analysis identifying peak congestion slots and entry/exit imbalance.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          {
            label: "Peak Traffic Slot",
            value: peakRow && peakRow.total > 0 ? peakRow.timeSlot : "No traffic",
          },
          { label: "Peak Hour Volume", value: peakRow?.total ?? 0 },
          { label: "Total 24h Movements", value: totalMovements },
          { label: "Active Traffic Hours", value: hourRows.filter((r) => r.total > 0).length },
        ],
        columns: [
          { key: "timeSlot", label: "Hourly Window" },
          { key: "period", label: "Traffic Period" },
          { key: "entries", label: "Entries (IN)", align: "right" },
          { key: "exits", label: "Exits (OUT)", align: "right" },
          { key: "total", label: "Total Volume", align: "right" },
          { key: "imbalance", label: "Net Inflow", align: "right" },
        ],
        records: hourRows,
        totalRecords: hourRows.length,
      };
    }

    case "camera_analytics_report": {
      const camRows = sources.cameras.map((cam) => {
        const camHourCounts = new Map<number, number>();
        let entries = 0;
        let exits = 0;
        filteredVisits.forEach((v) => {
          if (!v.missingEntry && (v.entryCameraId === cam.id || v.entryCameraId === cam.cameraId)) {
            entries += 1;
            const hr = new Date(v.entryTimestamp).getUTCHours();
            camHourCounts.set(hr, (camHourCounts.get(hr) ?? 0) + 1);
          }
          if (v.exitTimestamp && (v.exitCameraId === cam.id || v.exitCameraId === cam.cameraId)) {
            exits += 1;
            const hr = new Date(v.exitTimestamp).getUTCHours();
            camHourCounts.set(hr, (camHourCounts.get(hr) ?? 0) + 1);
          }
        });
        let bestHr = -1;
        let bestCnt = 0;
        camHourCounts.forEach((cnt, hr) => {
          if (cnt > bestCnt) {
            bestCnt = cnt;
            bestHr = hr;
          }
        });
        const total = entries + exits;
        return {
          id: cam.id,
          cameraId: cam.cameraId,
          cameraName: cam.name,
          zone: cam.zone,
          location: cam.location,
          direction: cam.direction,
          entries,
          exits,
          totalTraffic: total,
          peakHour: bestHr >= 0 ? `${String(bestHr).padStart(2, "0")}:00` : "--",
          status: cam.status,
        };
      });

      const totalCamTraffic = camRows.reduce((a, b) => a + b.totalTraffic, 0);
      const busiest = [...camRows].sort((a, b) => b.totalTraffic - a.totalTraffic)[0];

      return {
        reportType: "camera_analytics_report",
        title: "Camera-Wise Analytics Report",
        description:
          "Gate and camera node throughput, directional balance, and peak operating hours.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Monitored Cameras", value: camRows.length },
          { label: "Total Camera Events", value: totalCamTraffic },
          {
            label: "Busiest Camera",
            value: busiest && busiest.totalTraffic > 0 ? busiest.cameraName : "N/A",
          },
          {
            label: "Online Nodes",
            value: sources.cameras.filter((c) => c.status === "ONLINE").length,
          },
        ],
        columns: [
          { key: "cameraId", label: "Camera ID" },
          { key: "cameraName", label: "Camera Name" },
          { key: "zone", label: "Zone" },
          { key: "direction", label: "Direction" },
          { key: "entries", label: "Entries (IN)", align: "right" },
          { key: "exits", label: "Exits (OUT)", align: "right" },
          { key: "totalTraffic", label: "Total Traffic", align: "right" },
          { key: "peakHour", label: "Peak Hour", align: "center" },
          { key: "status", label: "Status" },
        ],
        records: camRows,
        totalRecords: camRows.length,
      };
    }

    case "visitor_vehicles": {
      const visitors = filteredVisits.filter(
        (v) => v.vehicleCategory === "Visitor" || v.vehicleCategory === "Unregistered",
      );
      const totalRevenue = visitors.reduce((sum, v) => sum + (v.parkingCharge || 0), 0);

      return {
        reportType: "visitor_vehicles",
        title: "Visitor Vehicle & Guest Pass Report",
        description:
          "Traffic, dwell time, and parking charges for visiting and unregistered guest vehicles.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Visitor Trips", value: visitors.length },
          {
            label: "Active Visitors Inside",
            value: visitors.filter((v) => v.status === "ACTIVE").length,
          },
          {
            label: "Overstay Violations (>4h)",
            value: visitors.filter((v) => v.isOverstay).length,
          },
          { label: "Total Fees Collected", value: `₹${totalRevenue.toLocaleString()}` },
        ],
        columns: [
          { key: "plateNumber", label: "Vehicle Plate" },
          { key: "owner", label: "Visitor / Driver" },
          { key: "entryTime", label: "Entry Timestamp" },
          { key: "exitTime", label: "Exit Timestamp" },
          { key: "duration", label: "Dwell Time" },
          { key: "parkingCharge", label: "Charges (₹)", align: "right" },
          { key: "status", label: "Visit State" },
        ],
        records: visitors.map((v) => ({
          id: v.id,
          plateNumber: v.normalizedPlate || v.plateNumber,
          owner: v.ownerName || "Unregistered Guest",
          entryTime: new Date(v.entryTimestamp).toLocaleString("en-IN"),
          exitTime: v.exitTimestamp ? new Date(v.exitTimestamp).toLocaleString("en-IN") : "Active",
          duration: v.durationMinutes ? formatDurationHoursMins(v.durationMinutes) : "--",
          parkingCharge: v.parkingCharge || 0,
          status: v.status,
          snapshotUrl: v.entrySnapshotUrl,
        })),
        totalRecords: visitors.length,
      };
    }

    case "blacklist_incidents": {
      const criticalCount = filteredAlerts.filter((a) => a.threatLevel === "Critical").length;
      const warningCount = filteredAlerts.filter((a) => a.threatLevel === "Warning").length;

      return {
        reportType: "blacklist_incidents",
        title: "Blacklist & Security Threat Incident Report",
        description:
          "Flagged vehicles detected by ANPR, including police BOLO matches and barrier holds.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Total Incidents", value: filteredAlerts.length },
          { label: "Critical BOLO Threats", value: criticalCount, detail: "Immediate Lockdown" },
          { label: "Warnings", value: warningCount },
          {
            label: "Resolved Incidents",
            value: filteredAlerts.filter((a) => a.status === "RESOLVED").length,
          },
        ],
        columns: [
          { key: "vehicleNumber", label: "Target Plate" },
          { key: "threatLevel", label: "Threat Level" },
          { key: "reason", label: "Incident Reason / FIR" },
          { key: "location", label: "Camera Location" },
          { key: "timestamp", label: "Detection Time" },
          { key: "barrierAction", label: "Barrier Action" },
          { key: "status", label: "Resolution Status" },
        ],
        records: filteredAlerts.map((a) => ({
          id: a.id,
          vehicleNumber: a.vehicleNumber,
          threatLevel: a.threatLevel,
          reason: a.reason,
          location: a.location,
          timestamp: new Date(a.detectionTimestamp).toLocaleString("en-IN"),
          barrierAction: a.barrierActionTaken,
          status: a.status,
          snapshotUrl: a.snapshotUrl,
        })),
        totalRecords: filteredAlerts.length,
      };
    }

    case "overstay_12h": {
      const overstays = filteredVisits.filter(
        (v) =>
          (v.durationMinutes && v.durationMinutes > 720) || (v.status === "ACTIVE" && v.isOverstay),
      );

      return {
        reportType: "overstay_12h",
        title: "Overstay Vehicle Report (> 12 Hours)",
        description:
          "Vehicles exceeding extended parking dwell time thresholds requiring security review.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Overstay Count (>12h)", value: overstays.length },
          {
            label: "Still Parked On Premises",
            value: overstays.filter((v) => v.status === "ACTIVE").length,
          },
          {
            label: "Unregistered Overstays",
            value: overstays.filter((v) => v.vehicleCategory === "Visitor").length,
          },
          { label: "Accrued Penalties", value: `₹${(overstays.length * 300).toLocaleString()}` },
        ],
        columns: [
          { key: "plateNumber", label: "Vehicle Plate" },
          { key: "category", label: "Category" },
          { key: "owner", label: "Owner / Dept" },
          { key: "entryTime", label: "Entry Timestamp" },
          { key: "elapsedDuration", label: "Elapsed Duration" },
          { key: "status", label: "State" },
        ],
        records: overstays.map((v) => ({
          id: v.id,
          plateNumber: v.normalizedPlate || v.plateNumber,
          category: v.vehicleCategory,
          owner: `${v.ownerName || "Unknown"} (${v.departmentOrFlat || "N/A"})`,
          entryTime: new Date(v.entryTimestamp).toLocaleString("en-IN"),
          elapsedDuration: v.durationMinutes
            ? formatDurationHoursMins(v.durationMinutes)
            : "> 12 Hours",
          status: v.status,
          snapshotUrl: v.entrySnapshotUrl,
        })),
        totalRecords: overstays.length,
      };
    }

    case "camera_uptime": {
      const avgFps =
        sources.cameras.length > 0
          ? (
              sources.cameras.reduce((acc, c) => acc + (c.fps || 0), 0) / sources.cameras.length
            ).toFixed(1)
          : "0";
      const onlineCount = sources.cameras.filter((c) => c.status === "ONLINE").length;
      const availability =
        sources.cameras.length > 0
          ? `${Math.round((onlineCount / sources.cameras.length) * 100)}%`
          : "0%";

      return {
        reportType: "camera_uptime",
        title: "Camera Uptime & Stream Health Report",
        description:
          "Operational status, stream latency, frame rates, and availability for all CCTV nodes.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Total Cameras", value: sources.cameras.length },
          { label: "Online Cameras", value: onlineCount },
          { label: "Average FPS", value: `${avgFps} fps` },
          { label: "Fleet Availability", value: availability },
        ],
        columns: [
          { key: "cameraId", label: "Camera ID" },
          { key: "name", label: "Camera Name" },
          { key: "location", label: "Location" },
          { key: "zone", label: "Zone" },
          { key: "streamType", label: "Stream Type" },
          { key: "fps", label: "FPS", align: "center" },
          { key: "direction", label: "Direction" },
          { key: "status", label: "Health Status" },
        ],
        records: sources.cameras.map((c) => ({
          id: c.id,
          cameraId: c.cameraId,
          name: c.name,
          location: c.location,
          zone: c.zone,
          streamType: c.streamType.toUpperCase(),
          fps: c.fps,
          direction: c.direction,
          status: c.status,
        })),
        totalRecords: sources.cameras.length,
      };
    }

    case "registered_vehicles": {
      const regVehicles = sources.vehicles;
      return {
        reportType: "registered_vehicles",
        title: "Registered Vehicle Registry Report",
        description:
          "Authorized resident, employee, and VIP vehicles enrolled in the campus access database.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Total Registered Vehicles", value: regVehicles.length },
          {
            label: "Resident Permits",
            value: regVehicles.filter((v) => v.vehicleCategory === "Resident").length,
          },
          {
            label: "VIP Clearances",
            value: regVehicles.filter((v) => v.vehicleCategory === "VIP").length,
          },
          {
            label: "Active Permits",
            value: regVehicles.filter((v) => v.status === "Active").length,
          },
        ],
        columns: [
          { key: "registrationNumber", label: "Registration No." },
          { key: "ownerName", label: "Owner Name" },
          { key: "contactNumber", label: "Contact Phone" },
          { key: "departmentOrFlat", label: "Department / Flat" },
          { key: "category", label: "Category" },
          { key: "vehicleType", label: "Type" },
          { key: "status", label: "Pass Status" },
        ],
        records: regVehicles.map((v) => ({
          id: v.id,
          registrationNumber: v.registrationNumber,
          ownerName: v.ownerName,
          contactNumber: v.contactNumber,
          departmentOrFlat: v.departmentOrFlat,
          category: v.vehicleCategory,
          vehicleType: `${v.vehicleColor} ${v.vehicleType}`,
          status: v.status,
        })),
        totalRecords: regVehicles.length,
      };
    }

    case "unregistered_vehicles": {
      const unreg = filteredVisits.filter(
        (v) => v.vehicleCategory === "Visitor" || v.vehicleCategory === "Unregistered",
      );
      return {
        reportType: "unregistered_vehicles",
        title: "Unregistered Vehicle Entry Log Report",
        description:
          "Audit trail of vehicles entering campus premises without an existing master registry pass.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Unregistered Entries", value: unreg.length },
          {
            label: "Unique Unregistered Plates",
            value: new Set(unreg.map((v) => v.normalizedPlate)).size,
          },
          {
            label: "Reconciled Missing Entries",
            value: unreg.filter((v) => v.missingEntry).length,
          },
        ],
        columns: [
          { key: "plateNumber", label: "Detected Plate" },
          { key: "entryTime", label: "Entry Time" },
          { key: "entryCamera", label: "Entry Lane" },
          { key: "exitTime", label: "Exit Time" },
          { key: "duration", label: "Dwell Time" },
          { key: "status", label: "Status" },
        ],
        records: unreg.map((v) => ({
          id: v.id,
          plateNumber: v.normalizedPlate || v.plateNumber,
          entryTime: new Date(v.entryTimestamp).toLocaleString("en-IN"),
          entryCamera: v.entryCameraName || v.entryCameraId,
          exitTime: v.exitTimestamp
            ? new Date(v.exitTimestamp).toLocaleString("en-IN")
            : "Inside Premises",
          duration: v.durationMinutes ? formatDurationHoursMins(v.durationMinutes) : "--",
          status: v.status,
          snapshotUrl: v.entrySnapshotUrl,
        })),
        totalRecords: unreg.length,
      };
    }

    case "entry_exit_summary":
    default: {
      const summaryByLane = sources.cameras.map((cam) => {
        const laneEntries = filteredVisits.filter(
          (v) =>
            !v.missingEntry && (v.entryCameraId === cam.id || v.entryCameraId === cam.cameraId),
        ).length;
        const laneExits = filteredVisits.filter(
          (v) => v.exitTimestamp && (v.exitCameraId === cam.id || v.exitCameraId === cam.cameraId),
        ).length;
        const unmatched = filteredVisits.filter(
          (v) => v.missingEntry && (v.exitCameraId === cam.id || v.exitCameraId === cam.cameraId),
        ).length;
        return {
          id: cam.id,
          laneName: cam.name,
          cameraId: cam.cameraId,
          direction: cam.direction,
          zone: cam.zone,
          entries: laneEntries,
          exits: laneExits,
          unmatchedExits: unmatched,
          netFlow: laneEntries - laneExits,
        };
      });

      const totalLaneEntries = summaryByLane.reduce((a, b) => a + b.entries, 0);
      const totalLaneExits = summaryByLane.reduce((a, b) => a + b.exits, 0);

      return {
        reportType: "entry_exit_summary",
        title: "Ingress / Egress Lane Summary Report",
        description:
          "Comparative entry/exit throughput, unmatched exits, and net balance across physical gate lanes.",
        generatedAt: now,
        generatedBy: operatorName,
        filters,
        summaryMetrics: [
          { label: "Total Gate Inflow", value: totalLaneEntries },
          { label: "Total Gate Outflow", value: totalLaneExits },
          { label: "Active Inside Balance", value: totalLaneEntries - totalLaneExits },
          { label: "Monitoring Lanes", value: sources.cameras.length },
        ],
        columns: [
          { key: "laneName", label: "Gate Lane Name" },
          { key: "cameraId", label: "Camera ID" },
          { key: "direction", label: "Configured Direction" },
          { key: "zone", label: "Zone" },
          { key: "entries", label: "Inbound Entries", align: "right" },
          { key: "exits", label: "Outbound Exits", align: "right" },
          { key: "unmatchedExits", label: "Unmatched Exits", align: "right" },
          { key: "netFlow", label: "Net Volume", align: "right" },
        ],
        records: summaryByLane,
        totalRecords: summaryByLane.length,
      };
    }
  }
}

/**
 * Converts a GeneratedReport into properly formatted and escaped CSV text.
 */
export function exportReportToCsv(report: GeneratedReport): string {
  const lines: string[] = [];

  // Metadata headers
  lines.push(`"GATEWATCH OPERATIONAL INTELLIGENCE REPORT"`);
  lines.push(`"Report Title:","${report.title.replace(/"/g, '""')}"`);
  lines.push(`"Generated At:","${report.generatedAt}"`);
  lines.push(`"Generated By:","${report.generatedBy.replace(/"/g, '""')}"`);
  lines.push(`"Date Range:","${report.filters.startDate} to ${report.filters.endDate}"`);
  lines.push(
    `"Applied Filters:","Camera=${report.filters.cameraId || "ALL"}; Type=${report.filters.vehicleType || "ALL"}; Status=${report.filters.inOutStatus || "ALL"}; Color=${report.filters.vehicleColor || "ALL"}; Plate=${report.filters.registrationNumber || "ANY"}"`,
  );
  lines.push("");

  // Summary KPIs row
  const kpiHeaders = report.summaryMetrics.map((k) => `"${k.label.replace(/"/g, '""')}"`).join(",");
  const kpiValues = report.summaryMetrics
    .map((k) => `"${String(k.value).replace(/"/g, '""')}"`)
    .join(",");
  lines.push(kpiHeaders);
  lines.push(kpiValues);
  lines.push("");

  // Data Column Headers
  const colHeaders = report.columns.map((c) => `"${c.label.replace(/"/g, '""')}"`).join(",");
  lines.push(colHeaders);

  // Data Rows
  report.records.forEach((row) => {
    const rowValues = report.columns.map((col) => {
      const val = row[col.key];
      if (val === null || val === undefined) return '""';
      return `"${String(val).replace(/"/g, '""')}"`;
    });
    lines.push(rowValues.join(","));
  });

  return lines.join("\r\n");
}

/**
 * Exports a GeneratedReport into a real multi-sheet OOXML Excel (.xlsx) workbook.
 */
export function exportReportToExcel(report: GeneratedReport): Uint8Array {
  const summaryRows: Array<Array<string | number>> = [
    ["GATEWATCH ANPR VEHICLE INTELLIGENCE REPORT", report.title],
    ["Report Description", report.description],
    ["Generated At", report.generatedAt],
    ["Generated By", report.generatedBy],
    ["Date Range", `${report.filters.startDate} to ${report.filters.endDate}`],
    ["Camera Filter", report.filters.cameraId || "ALL"],
    ["Vehicle Type Filter", report.filters.vehicleType || "ALL"],
    ["IN / OUT Status Filter", report.filters.inOutStatus || "ALL"],
    ["Vehicle Color Filter", report.filters.vehicleColor || "ALL"],
    ["Plate Filter", report.filters.registrationNumber || "ANY"],
    [],
    ["SUMMARY METRIC", "VALUE", "DETAILS"],
    ...report.summaryMetrics.map((m) => [m.label, m.value, m.detail || ""]),
  ];

  const dataRows: Array<Array<string | number>> = [
    report.columns.map((c) => c.label),
    ...report.records.map((row) =>
      report.columns.map((col) => {
        const val = row[col.key];
        if (val === null || val === undefined) return "";
        if (typeof val === "number") return val;
        return String(val);
      }),
    ),
  ];

  return generateXlsxWorkbook([
    { name: "Summary & Filters", rows: summaryRows },
    { name: "Report Data", rows: dataRows },
  ]);
}

/**
 * Exports a GeneratedReport into a structured A4 landscape PDF byte buffer.
 */
export function exportReportToPdf(report: GeneratedReport): Uint8Array {
  return generateReportPdfBytes(report);
}

/**
 * Triggers a client-side file download of the CSV report.
 */
export function downloadCsvFile(filename: string, csvContent: string): void {
  if (typeof window === "undefined") return;

  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", filename.endsWith(".csv") ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Triggers a client-side file download of the Excel (.xlsx) workbook.
 */
export function downloadExcelFile(filename: string, xlsxBytes: Uint8Array): void {
  if (typeof window === "undefined") return;

  const blob = new Blob([xlsxBytes.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Triggers a client-side file download of the PDF document.
 */
export function downloadPdfFile(filename: string, pdfBytes: Uint8Array): void {
  if (typeof window === "undefined") return;

  const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ComprehensiveDailyReport {
  reportDate: string;
  totalEntries: number;
  totalExits: number;
  currentlyParked: number;
  totalUniqueVehicles: number;
  registeredVehicles: number;
  visitorVehicles: number;
  unregisteredVehicles: number;
  blacklistedDetections: number;
  averageStayDuration: string;
  maximumStayDuration: string;
  minimumStayDuration: string;
  overstayVehicles: number;
  vehicleTypeDistribution: Record<string, number>;
  vehicleColorDistribution: Record<string, number>;
  cameraTraffic: Array<{ cameraId: string; cameraName: string; entries: number; exits: number }>;
  detailedMovements: VehicleMovementRecord[];
}

/**
 * Module 7: Generates Comprehensive Daily Report and synchronizes to Google Sheets.
 */
export function generateComprehensiveDailyReport(
  targetDate: string,
  sources: ReportDataSources,
): ComprehensiveDailyReport {
  const dayStart = new Date(`${targetDate}T00:00:00.000Z`).getTime();
  const dayEnd = new Date(`${targetDate}T23:59:59.999Z`).getTime();

  const dayVisits = sources.visits.filter((v) => {
    const t = new Date(v.entryTimestamp).getTime();
    return t >= dayStart && t <= dayEnd;
  });

  const totalEntries = dayVisits.length;
  const exitsList = dayVisits.filter((v) => Boolean(v.exitTimestamp));
  const totalExits = exitsList.length;
  const currentlyParked = sources.visits.filter((v) => v.status === "ACTIVE").length;

  const uniquePlates = new Set(dayVisits.map((v) => v.plateNumber));
  const totalUniqueVehicles = uniquePlates.size;

  let registeredCount = 0;
  let visitorCount = 0;
  let unregisteredCount = 0;
  let overstayCount = 0;

  const durations: number[] = [];
  const typeDist: Record<string, number> = {};
  const colorDist: Record<string, number> = {};
  const camMap: Record<string, { name: string; entries: number; exits: number }> = {};

  sources.cameras.forEach((c) => {
    camMap[c.cameraId] = { name: c.name, entries: 0, exits: 0 };
  });

  dayVisits.forEach((v) => {
    if (
      v.vehicleCategory === "Resident" ||
      v.vehicleCategory === "Employee" ||
      v.vehicleCategory === "VIP"
    ) {
      registeredCount++;
    } else if (v.vehicleCategory === "Visitor") {
      visitorCount++;
    } else {
      unregisteredCount++;
    }

    if (v.isOverstay || (v.durationMinutes && v.durationMinutes > 720)) {
      overstayCount++;
    }

    if (v.durationMinutes && v.durationMinutes > 0) {
      durations.push(v.durationMinutes);
    }

    const t = v.vehicleType || "Car";
    typeDist[t] = (typeDist[t] || 0) + 1;

    const c = v.vehicleColor || "Unknown";
    colorDist[c] = (colorDist[c] || 0) + 1;

    if (v.entryCameraId && camMap[v.entryCameraId]) {
      camMap[v.entryCameraId]!.entries++;
    }
    if (v.exitCameraId && camMap[v.exitCameraId]) {
      camMap[v.exitCameraId]!.exits++;
    }
  });

  const blacklistedCount = sources.alerts.filter((a) => {
    const t = new Date(a.detectionTimestamp).getTime();
    return t >= dayStart && t <= dayEnd;
  }).length;

  const avgMins =
    durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;
  const maxMins = durations.length > 0 ? Math.max(...durations) : 0;
  const minMins = durations.length > 0 ? Math.min(...durations) : 0;

  const report: ComprehensiveDailyReport = {
    reportDate: targetDate,
    totalEntries,
    totalExits,
    currentlyParked,
    totalUniqueVehicles,
    registeredVehicles: registeredCount,
    visitorVehicles: visitorCount,
    unregisteredVehicles: unregisteredCount,
    blacklistedDetections: blacklistedCount,
    averageStayDuration: formatDurationHoursMins(avgMins),
    maximumStayDuration: formatDurationHoursMins(maxMins),
    minimumStayDuration: formatDurationHoursMins(minMins),
    overstayVehicles: overstayCount,
    vehicleTypeDistribution: typeDist,
    vehicleColorDistribution: colorDist,
    cameraTraffic: Object.entries(camMap).map(([id, d]) => ({
      cameraId: id,
      cameraName: d.name,
      entries: d.entries,
      exits: d.exits,
    })),
    detailedMovements: dayVisits,
  };

  // Synchronize to Google Sheets DAILY_REPORT sheet
  googleSheetsSync.syncDailyReport({
    reportDate: report.reportDate,
    totalEntries: report.totalEntries,
    totalExits: report.totalExits,
    currentlyParked: report.currentlyParked,
    registeredVehicles: report.registeredVehicles,
    visitorVehicles: report.visitorVehicles,
    unregisteredVehicles: report.unregisteredVehicles,
    blacklistedDetections: report.blacklistedDetections,
    averageStayDuration: report.averageStayDuration,
    maximumStayDuration: report.maximumStayDuration,
    minimumStayDuration: report.minimumStayDuration,
  });

  return report;
}

export interface ComprehensiveWeeklyReport {
  weekStartDate: string;
  weekEndDate: string;
  totalWeeklyIngress: number;
  totalWeeklyEgress: number;
  averageDailyTraffic: number;
  totalUniqueVehicles: number;
  dailyTrafficComparison: Array<{ day: string; date: string; entries: number; exits: number }>;
  peakTrafficDay: string;
  peakEntryTime: string;
  averageStayDuration: string;
  maximumStayDuration: string;
  totalVisitorVehicles: number;
  totalBlacklistIncidents: number;
  categoryDistribution: Record<string, number>;
  typeDistribution: Record<string, number>;
  colorDistribution: Record<string, number>;
}

/**
 * Module 8: Generates Comprehensive Weekly Report and synchronizes to Google Sheets.
 */
export function generateComprehensiveWeeklyReport(
  weekStartDate: string,
  endDateOrSources: string | ReportDataSources,
  optionalSources?: ReportDataSources,
): ComprehensiveWeeklyReport {
  let weekEndDate: string;
  let sources: ReportDataSources;

  if (typeof endDateOrSources === "string") {
    weekEndDate = endDateOrSources;
    sources = optionalSources!;
  } else {
    sources = endDateOrSources;
    const startObj = new Date(`${weekStartDate}T00:00:00.000Z`);
    const endObj = new Date(startObj.getTime() + 6 * 24 * 60 * 60 * 1000);
    weekEndDate = endObj.toISOString().slice(0, 10);
  }

  const startMs = new Date(`${weekStartDate}T00:00:00.000Z`).getTime();
  const endMs = new Date(`${weekEndDate}T23:59:59.999Z`).getTime();

  const weekVisits = sources.visits.filter((v) => {
    const t = new Date(v.entryTimestamp).getTime();
    return t >= startMs && t <= endMs;
  });

  const totalWeeklyIngress = weekVisits.length;
  const totalWeeklyEgress = weekVisits.filter((v) => Boolean(v.exitTimestamp)).length;
  const averageDailyTraffic = Number((totalWeeklyIngress / 7).toFixed(1));

  const uniquePlates = new Set(weekVisits.map((v) => v.plateNumber));
  const totalUniqueVehicles = uniquePlates.size;

  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const dayBuckets: Record<string, { entries: number; exits: number }> = {};
  days.forEach((d) => (dayBuckets[d] = { entries: 0, exits: 0 }));

  const hourBuckets: Record<number, number> = {};
  for (let i = 0; i < 24; i++) hourBuckets[i] = 0;

  let totalVisitors = 0;
  const durations: number[] = [];
  const catDist: Record<string, number> = {};
  const typeDist: Record<string, number> = {};
  const colorDist: Record<string, number> = {};

  weekVisits.forEach((v) => {
    const dateObj = new Date(v.entryTimestamp);
    const dayName = days[dateObj.getUTCDay()]!;
    dayBuckets[dayName]!.entries++;

    if (v.exitTimestamp) {
      const exitDate = new Date(v.exitTimestamp);
      const exitDay = days[exitDate.getUTCDay()]!;
      dayBuckets[exitDay]!.exits++;
    }

    const h = dateObj.getUTCHours();
    hourBuckets[h] = (hourBuckets[h] || 0) + 1;

    if (v.vehicleCategory === "Visitor") totalVisitors++;

    if (v.durationMinutes && v.durationMinutes > 0) durations.push(v.durationMinutes);

    catDist[v.vehicleCategory] = (catDist[v.vehicleCategory] || 0) + 1;
    typeDist[v.vehicleType] = (typeDist[v.vehicleType] || 0) + 1;
    colorDist[v.vehicleColor] = (colorDist[v.vehicleColor] || 0) + 1;
  });

  let peakDay = "Monday";
  let maxDayEntries = -1;
  Object.entries(dayBuckets).forEach(([d, counts]) => {
    if (counts.entries > maxDayEntries) {
      maxDayEntries = counts.entries;
      peakDay = d;
    }
  });

  let peakHour = 10;
  let maxHourEntries = -1;
  Object.entries(hourBuckets).forEach(([h, count]) => {
    if (count > maxHourEntries) {
      maxHourEntries = count;
      peakHour = Number(h);
    }
  });

  const peakEntryTime = `${String(peakHour).padStart(2, "0")}:00 - ${String((peakHour + 1) % 24).padStart(2, "0")}:00`;

  const totalBlacklistIncidents = sources.alerts.filter((a) => {
    const t = new Date(a.detectionTimestamp).getTime();
    return t >= startMs && t <= endMs;
  }).length;

  const avgMins =
    durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;
  const maxMins = durations.length > 0 ? Math.max(...durations) : 0;

  const report: ComprehensiveWeeklyReport = {
    weekStartDate,
    weekEndDate,
    totalWeeklyIngress,
    totalWeeklyEgress,
    averageDailyTraffic,
    totalUniqueVehicles,
    dailyTrafficComparison: Object.entries(dayBuckets).map(([day, counts]) => ({
      day,
      date: "",
      entries: counts.entries,
      exits: counts.exits,
    })),
    peakTrafficDay: peakDay,
    peakEntryTime,
    averageStayDuration: formatDurationHoursMins(avgMins),
    maximumStayDuration: formatDurationHoursMins(maxMins),
    totalVisitorVehicles: totalVisitors,
    totalBlacklistIncidents,
    categoryDistribution: catDist,
    typeDistribution: typeDist,
    colorDistribution: colorDist,
  };

  googleSheetsSync.syncWeeklyReport({
    weekStartDate: report.weekStartDate,
    weekEndDate: report.weekEndDate,
    totalEntries: report.totalWeeklyIngress,
    totalExits: report.totalWeeklyEgress,
    averageDailyTraffic: report.averageDailyTraffic,
    totalUniqueVehicles: report.totalUniqueVehicles,
    averageStayDuration: report.averageStayDuration,
    maximumStayDuration: report.maximumStayDuration,
    totalVisitorVehicles: report.totalVisitorVehicles,
    totalBlacklistIncidents: report.totalBlacklistIncidents,
  });

  return report;
}
