import { describe, expect, it } from "vitest";
import {
  ALL_VEHICLE_TYPES,
  normalizeVehicleType,
  type DetectionRecord,
} from "@/lib/anpr/anpr-types";
import {
  computeOperationalAnalytics,
  computeOperationalAnalyticsSync,
  isUnknownPlateNumber,
  resolveDateRangeBounds,
} from "@/lib/anpr/analytics-engine";
import { computeCommandCenterData } from "@/lib/anpr/command-center-engine";
import {
  exportReportToCsv,
  exportReportToExcel,
  exportReportToPdf,
  generateReportDataset,
} from "@/lib/anpr/export-service";
import type {
  SecurityAlert,
  VehicleMovementRecord,
  VehicleRecord,
} from "@/lib/anpr/registry-types";
import type { CameraRecord } from "@/lib/anpr/types";

describe("Enterprise ANPR Vehicle Intelligence Dashboard — Advanced Analytics & Exports", () => {
  const dayCurrent = "2026-11-30"; // Monday
  const dayPrevious = "2026-11-29"; // Sunday

  const cameras: CameraRecord[] = [
    {
      id: "cam-1",
      cameraId: "CAM-01",
      name: "North Entry",
      location: "Main Gate",
      zone: "Zone A",
      ipAddress: "192.168.1.10",
      streamType: "simulated",
      streamUrl: "",
      resolution: "1920x1080",
      fps: 30,
      direction: "Entry",
      status: "ONLINE",
      enabled: true,
      installationDate: "2026-01-01",
      lastHeartbeat: `${dayCurrent}T12:00:00.000Z`,
      description: "",
      createdAt: `${dayCurrent}T00:00:00.000Z`,
      updatedAt: `${dayCurrent}T00:00:00.000Z`,
    },
    {
      id: "cam-2",
      cameraId: "CAM-02",
      name: "North Exit",
      location: "Main Gate",
      zone: "Zone A",
      ipAddress: "192.168.1.11",
      streamType: "simulated",
      streamUrl: "",
      resolution: "1920x1080",
      fps: 30,
      direction: "Exit",
      status: "ONLINE",
      enabled: true,
      installationDate: "2026-01-01",
      lastHeartbeat: `${dayCurrent}T12:00:00.000Z`,
      description: "",
      createdAt: `${dayCurrent}T00:00:00.000Z`,
      updatedAt: `${dayCurrent}T00:00:00.000Z`,
    },
    {
      id: "cam-3",
      cameraId: "CAM-03",
      name: "Logistics Gate",
      location: "South Yard",
      zone: "Zone B",
      ipAddress: "192.168.1.12",
      streamType: "simulated",
      streamUrl: "",
      resolution: "1920x1080",
      fps: 25,
      direction: "Bidirectional",
      status: "ONLINE",
      enabled: true,
      installationDate: "2026-01-01",
      lastHeartbeat: `${dayCurrent}T12:00:00.000Z`,
      description: "",
      createdAt: `${dayCurrent}T00:00:00.000Z`,
      updatedAt: `${dayCurrent}T00:00:00.000Z`,
    },
  ];

  const vehicles: VehicleRecord[] = [
    {
      id: "VEH-1",
      registrationNumber: "TN 09 CK 1482",
      normalizedPlate: "TN 09 CK 1482",
      ownerName: "Dr. Sundaram",
      contactNumber: "+91 98401 11111",
      departmentOrFlat: "Tower A",
      vehicleType: "Car",
      vehicleColor: "White",
      vehicleCategory: "Resident",
      registrationDate: "2026-01-01",
      status: "Active",
      notes: "",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "VEH-2",
      registrationNumber: "KA 03 MN 9091",
      normalizedPlate: "KA 03 MN 9091",
      ownerName: "Priya",
      contactNumber: "+91 98401 22222",
      departmentOrFlat: "IT",
      vehicleType: "SUV",
      vehicleColor: "Black",
      vehicleCategory: "Employee",
      registrationDate: "2026-01-01",
      status: "Active",
      notes: "",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ];

  const visits: VehicleMovementRecord[] = [
    // Previous day visit by TN 09 CK 1482 (so today's entry is a Repeat entry!)
    {
      id: "V-PREV-1",
      plateNumber: "TN 09 CK 1482",
      normalizedPlate: "TN 09 CK 1482",
      vehicleId: "VEH-1",
      vehicleCategory: "Resident",
      ownerName: "Dr. Sundaram",
      departmentOrFlat: "Tower A",
      vehicleType: "Car",
      vehicleColor: "White",
      entryTimestamp: `${dayPrevious}T08:00:00.000Z`,
      entryCameraId: "CAM-01",
      entryCameraName: "North Entry",
      entrySnapshotUrl: "",
      exitTimestamp: `${dayPrevious}T09:00:00.000Z`,
      exitCameraId: "CAM-02",
      exitCameraName: "North Exit",
      exitSnapshotUrl: "",
      durationMinutes: 60,
      durationFormatted: "1h",
      status: "COMPLETED",
      parkingCharge: 0,
      isOverstay: false,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "",
      createdAt: `${dayPrevious}T08:00:00.000Z`,
      updatedAt: `${dayPrevious}T09:00:00.000Z`,
    },
    // Current day: 10m stay (<15m bucket), Repeat Car
    {
      id: "V-1",
      plateNumber: "TN 09 CK 1482",
      normalizedPlate: "TN 09 CK 1482",
      vehicleId: "VEH-1",
      vehicleCategory: "Resident",
      ownerName: "Dr. Sundaram",
      departmentOrFlat: "Tower A",
      vehicleType: "Car",
      vehicleColor: "White",
      entryTimestamp: `${dayCurrent}T09:00:00.000Z`,
      entryCameraId: "CAM-01",
      entryCameraName: "North Entry",
      entrySnapshotUrl: "",
      exitTimestamp: `${dayCurrent}T09:10:00.000Z`,
      exitCameraId: "CAM-02",
      exitCameraName: "North Exit",
      exitSnapshotUrl: "",
      durationMinutes: 10,
      durationFormatted: "10m",
      status: "COMPLETED",
      parkingCharge: 0,
      isOverstay: false,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "",
      createdAt: `${dayCurrent}T09:00:00.000Z`,
      updatedAt: `${dayCurrent}T09:10:00.000Z`,
    },
    // Current day: 25m stay (15-30m bucket), Auto Rickshaw
    {
      id: "V-2",
      plateNumber: "KA 01 AR 4411",
      normalizedPlate: "KA 01 AR 4411",
      vehicleId: null,
      vehicleCategory: "Visitor",
      ownerName: null,
      departmentOrFlat: null,
      vehicleType: "Auto Rickshaw",
      vehicleColor: "Yellow",
      entryTimestamp: `${dayCurrent}T09:15:00.000Z`,
      entryCameraId: "CAM-01",
      entryCameraName: "North Entry",
      entrySnapshotUrl: "",
      exitTimestamp: `${dayCurrent}T09:40:00.000Z`,
      exitCameraId: "CAM-02",
      exitCameraName: "North Exit",
      exitSnapshotUrl: "",
      durationMinutes: 25,
      durationFormatted: "25m",
      status: "COMPLETED",
      parkingCharge: 40,
      isOverstay: false,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "",
      createdAt: `${dayCurrent}T09:15:00.000Z`,
      updatedAt: `${dayCurrent}T09:40:00.000Z`,
    },
    // Current day: 300m stay (>4h bucket), Truck at Logistics Gate
    {
      id: "V-3",
      plateNumber: "MH 04 TR 7788",
      normalizedPlate: "MH 04 TR 7788",
      vehicleId: null,
      vehicleCategory: "Commercial",
      ownerName: "Logistics Corp",
      departmentOrFlat: "Dock 1",
      vehicleType: "Truck",
      vehicleColor: "Blue",
      entryTimestamp: `${dayCurrent}T10:00:00.000Z`,
      entryCameraId: "CAM-03",
      entryCameraName: "Logistics Gate",
      entrySnapshotUrl: "",
      exitTimestamp: `${dayCurrent}T15:00:00.000Z`,
      exitCameraId: "CAM-03",
      exitCameraName: "Logistics Gate",
      exitSnapshotUrl: "",
      durationMinutes: 300,
      durationFormatted: "5h",
      status: "COMPLETED",
      parkingCharge: 200,
      isOverstay: true,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "",
      createdAt: `${dayCurrent}T10:00:00.000Z`,
      updatedAt: `${dayCurrent}T15:00:00.000Z`,
    },
    // Current day: Currently Inside (ACTIVE) SUV
    {
      id: "V-4",
      plateNumber: "KA 03 MN 9091",
      normalizedPlate: "KA 03 MN 9091",
      vehicleId: "VEH-2",
      vehicleCategory: "Employee",
      ownerName: "Priya",
      departmentOrFlat: "IT",
      vehicleType: "SUV",
      vehicleColor: "Black",
      entryTimestamp: `${dayCurrent}T10:20:00.000Z`,
      entryCameraId: "CAM-01",
      entryCameraName: "North Entry",
      entrySnapshotUrl: "",
      exitTimestamp: null,
      exitCameraId: null,
      exitCameraName: null,
      exitSnapshotUrl: null,
      durationMinutes: null,
      durationFormatted: null,
      status: "ACTIVE",
      parkingCharge: 0,
      isOverstay: false,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "",
      createdAt: `${dayCurrent}T10:20:00.000Z`,
      updatedAt: `${dayCurrent}T10:20:00.000Z`,
    },
    // Current day: Unmatched Exit record (missingEntry: true) - must NOT inflate entries or distort avg stay!
    {
      id: "V-5",
      plateNumber: "DL 09 XY 3300",
      normalizedPlate: "DL 09 XY 3300",
      vehicleId: null,
      vehicleCategory: "Visitor",
      ownerName: null,
      departmentOrFlat: null,
      vehicleType: "Motorcycle",
      vehicleColor: "Red",
      entryTimestamp: `${dayCurrent}T11:30:00.000Z`,
      entryCameraId: "UNKNOWN",
      entryCameraName: "Unrecorded Entry Gate",
      entrySnapshotUrl: "",
      exitTimestamp: `${dayCurrent}T11:30:00.000Z`,
      exitCameraId: "CAM-02",
      exitCameraName: "North Exit",
      exitSnapshotUrl: "",
      durationMinutes: 0,
      durationFormatted: "0m (No Entry Record)",
      status: "COMPLETED",
      parkingCharge: 0,
      isOverstay: false,
      missingEntry: true,
      barrierAction: "ALLOWED",
      notes: "Unmatched exit",
      createdAt: `${dayCurrent}T11:30:00.000Z`,
      updatedAt: `${dayCurrent}T11:30:00.000Z`,
    },
  ];

  const detections: DetectionRecord[] = [
    // Valid detection
    {
      id: "D-1",
      cameraId: "CAM-01",
      cameraName: "North Entry",
      cameraLocation: "Main Gate",
      zone: "Zone A",
      plateNumber: "TN 09 CK 1482",
      rawOcrText: "TN 09 CK 1482",
      confidence: 98,
      confidenceTier: "high",
      vehicleType: "Car",
      vehicleColor: "White",
      vehicleSnapshotUrl: "",
      plateSnapshotUrl: "",
      detectionTimestamp: `${dayCurrent}T09:00:05.000Z`,
      verificationStatus: "verified",
      processingStatus: "completed",
      source: "real_ai",
      vehicleBBox: { x: 0, y: 0, width: 1, height: 1 },
      plateBBox: { x: 0, y: 0, width: 1, height: 1 },
      formatType: "standard",
      auditTrail: [],
      createdAt: `${dayCurrent}T09:00:05.000Z`,
      updatedAt: `${dayCurrent}T09:00:05.000Z`,
    },
    // Duplicate within 45s cooldown -> must be suppressed from inflating counts!
    {
      id: "D-2",
      cameraId: "CAM-01",
      cameraName: "North Entry",
      cameraLocation: "Main Gate",
      zone: "Zone A",
      plateNumber: "TN 09 CK 1482",
      rawOcrText: "TN 09 CK 1482",
      confidence: 96,
      confidenceTier: "high",
      vehicleType: "Car",
      vehicleColor: "White",
      vehicleSnapshotUrl: "",
      plateSnapshotUrl: "",
      detectionTimestamp: `${dayCurrent}T09:00:25.000Z`,
      verificationStatus: "verified",
      processingStatus: "completed",
      source: "real_ai",
      vehicleBBox: { x: 0, y: 0, width: 1, height: 1 },
      plateBBox: { x: 0, y: 0, width: 1, height: 1 },
      formatType: "standard",
      auditTrail: [],
      createdAt: `${dayCurrent}T09:00:25.000Z`,
      updatedAt: `${dayCurrent}T09:00:25.000Z`,
    },
    // Unknown/Unreadable plate -> must be tracked separately & NOT added to uniqueKnownPlates!
    {
      id: "D-3",
      cameraId: "CAM-03",
      cameraName: "Logistics Gate",
      cameraLocation: "South Yard",
      zone: "Zone B",
      plateNumber: "UNREADABLE",
      rawOcrText: "???",
      confidence: 42,
      confidenceTier: "low",
      vehicleType: "Other",
      vehicleColor: "Unknown",
      vehicleSnapshotUrl: "",
      plateSnapshotUrl: "",
      detectionTimestamp: `${dayCurrent}T12:15:00.000Z`,
      verificationStatus: "manual_verification_required",
      processingStatus: "completed",
      source: "real_ai",
      vehicleBBox: { x: 0, y: 0, width: 1, height: 1 },
      plateBBox: { x: 0, y: 0, width: 1, height: 1 },
      formatType: "unknown",
      auditTrail: [],
      createdAt: `${dayCurrent}T12:15:00.000Z`,
      updatedAt: `${dayCurrent}T12:15:00.000Z`,
    },
  ];

  const alerts: SecurityAlert[] = [];

  it("normalizes all 11 vehicle categories and isolates unknown registration numbers", () => {
    expect(ALL_VEHICLE_TYPES.length).toBe(11);
    expect(normalizeVehicleType("Two Wheeler")).toBe("Motorcycle");
    expect(normalizeVehicleType("Auto")).toBe("Auto Rickshaw");
    expect(normalizeVehicleType("Heavy Commercial")).toBe("Commercial");
    expect(normalizeVehicleType("Mysterious UFO")).toBe("Other");

    expect(isUnknownPlateNumber("UNREADABLE")).toBe(true);
    expect(isUnknownPlateNumber("UNKNOWN")).toBe(true);
    expect(isUnknownPlateNumber("")).toBe(true);
    expect(isUnknownPlateNumber("TN 09 CK 1482")).toBe(false);
  });

  it("resolves this_month date range cleanly", () => {
    const bounds = resolveDateRangeBounds("this_month");
    expect(bounds.startDate.endsWith("-01")).toBe(true);
    expect(bounds.startDate <= bounds.endDate).toBe(true);
  });

  it("accurately computes all 10 KPIs, IN/OUT counts, unmatched exits, duplicate suppression, and unknown plates", async () => {
    const res = await computeOperationalAnalytics({
      timeRange: "custom",
      customStart: dayCurrent,
      customEnd: dayCurrent,
      localVisits: visits,
      localDetections: detections,
      localVehicles: vehicles,
      localAlerts: alerts,
      cameras,
      parkingCapacity: null, // Unconfigured capacity must not be assumed!
    });

    // Matched entries = V-1, V-2, V-3, V-4 (4); V-5 is unmatched exit so NOT an entry
    expect(res.kpis.totalEntries).toBe(4);
    expect(res.kpis.totalExits).toBe(4); // V-1, V-2, V-3, V-5
    expect(res.ingressEgress.outVehicles.matchedExits).toBe(3);
    expect(res.ingressEgress.outVehicles.unmatchedExits).toBe(1);
    expect(res.kpis.currentlyInside).toBe(1); // V-4 ACTIVE
    expect(res.kpis.currentlyParked).toBe(1);

    // Repeat vs First-time: TN 09 CK 1482 visited on dayPrevious, so V-1 is repeat; V-2, V-3, V-4 are first-time
    expect(res.ingressEgress.inVehicles.repeatEntries).toBe(1);
    expect(res.ingressEgress.inVehicles.firstTimeEntries).toBe(3);

    // Duplicate suppression & unknown plate isolation
    expect(res.kpis.duplicateSuppressedCount).toBe(1);
    expect(res.kpis.unknownPlateDetections).toBe(1);
    expect(res.kpis.uniqueVehiclesDetected).toBe(5); // 5 valid plates, excluding UNREADABLE

    // Stay duration (matched only: 10m, 25m, 300m -> avg = 112m, min = 10m, max = 300m)
    expect(res.stayDuration.sampleCount).toBe(3);
    expect(res.stayDuration.minMinutes).toBe(10);
    expect(res.stayDuration.maxMinutes).toBe(300);
    expect(res.stayDuration.averageMinutes).toBe(112);
    expect(res.stayDuration.buckets.find((b) => b.key === "lt_15m")?.count).toBe(1);
    expect(res.stayDuration.buckets.find((b) => b.key === "15_30m")?.count).toBe(1);
    expect(res.stayDuration.buckets.find((b) => b.key === "gt_4h")?.count).toBe(1);

    // Unconfigured occupancy capacity must stay null (never assumed)
    expect(res.parking.isCapacityConfigured).toBe(false);
    expect(res.parking.configuredCapacity).toBeNull();
    expect(res.parking.availableCapacity).toBeNull();
    expect(res.parking.vehicleTypeOccupancy).toEqual([
      { type: "SUV", label: "SUVs", count: 1, percentage: 100 },
    ]);
  });

  it("computes all 11 vehicle classifications with previous-period deltas and respects global filters", async () => {
    const unfiltered = await computeOperationalAnalytics({
      timeRange: "custom",
      customStart: dayCurrent,
      customEnd: dayCurrent,
      localVisits: visits,
      localDetections: detections,
      localVehicles: vehicles,
      localAlerts: alerts,
      cameras,
    });

    expect(unfiltered.vehicleTypes.length).toBe(11);
    const carStat = unfiltered.vehicleTypes.find((v) => v.type === "Car")!;
    expect(carStat.count).toBe(1);
    expect(carStat.previousCount).toBe(1); // V-PREV-1 was also a Car
    expect(carStat.trend).toBe("flat");

    const autoStat = unfiltered.vehicleTypes.find((v) => v.type === "Auto Rickshaw")!;
    expect(autoStat.count).toBe(1);
    expect(autoStat.previousCount).toBe(0);
    expect(autoStat.trend).toBe("up");

    // Global filters: filter by Camera CAM-03 + Vehicle Color Blue
    const filtered = await computeOperationalAnalytics({
      timeRange: "custom",
      customStart: dayCurrent,
      customEnd: dayCurrent,
      filters: { cameraId: "CAM-03", vehicleColor: "Blue" },
      localVisits: visits,
      localDetections: detections,
      localVehicles: vehicles,
      localAlerts: alerts,
      cameras,
    });

    expect(filtered.kpis.totalEntries).toBe(1); // Only V-3 Truck
    expect(filtered.vehicleTypes.find((v) => v.type === "Truck")?.count).toBe(1);
    expect(filtered.vehicleTypes.find((v) => v.type === "Car")?.count).toBe(0);
  });

  it("builds all 4 real-data heatmaps without artificial values", async () => {
    const res = await computeOperationalAnalytics({
      timeRange: "custom",
      customStart: dayCurrent,
      customEnd: dayCurrent,
      localVisits: visits,
      localDetections: detections,
      localVehicles: vehicles,
      localAlerts: alerts,
      cameras,
    });

    // Weekly hourly: 7 days * 24 hours = 168 cells
    expect(res.heatmaps.weeklyHourly.length).toBe(168);
    // Monday 09:00 had V-1 entry+exit + V-2 entry+exit = 4 movements!
    const mon09 = res.heatmaps.weeklyHourly.find((c) => c.day === "Mon" && c.hour === 9)!;
    expect(mon09.entries).toBe(2);
    expect(mon09.exits).toBe(2);
    expect(mon09.total).toBe(4);
    expect(res.heatmaps.peakSlot?.day).toBe("Mon");
    expect(res.heatmaps.peakSlot?.hourLabel).toBe("09:00");

    // Camera movement concentration matrix (no fake geo coordinates)
    expect(res.heatmaps.cameraMovement.hasGeoCoordinates).toBe(false);
    expect(res.heatmaps.cameraMovement.rows.length).toBe(3);

    // Vehicle type heatmap covers all 11 classes
    expect(res.heatmaps.vehicleTypeHeatmap.byTimeBlock.length).toBe(11);
    expect(res.heatmaps.vehicleTypeHeatmap.byDayOfWeek.length).toBe(11);
  });

  it("generates all management reports and exports valid CSV, Excel (.xlsx), and PDF binary payloads", () => {
    const sources = { visits, detections, vehicles, alerts, cameras };
    const reportTypes = [
      "daily_movement",
      "weekly_vehicle",
      "monthly_vehicle",
      "vehicle_type_report",
      "entry_exit_summary",
      "stay_duration_report",
      "peak_traffic_report",
      "camera_analytics_report",
    ] as const;

    for (const reportType of reportTypes) {
      const report = generateReportDataset(
        {
          reportType,
          startDate: dayCurrent,
          endDate: dayCurrent,
        },
        sources,
        "Chief Commander Davis",
      );

      expect(report.summaryMetrics.length).toBeGreaterThan(0);
      expect(report.columns.length).toBeGreaterThan(0);

      // CSV verification
      const csv = exportReportToCsv(report);
      expect(csv).toContain(report.title);
      expect(csv).toContain(dayCurrent);

      // Genuine ZIP-based OOXML Excel (.xlsx) starts with PK\x03\x04
      const xlsx = exportReportToExcel(report);
      expect(xlsx.length).toBeGreaterThan(500);
      expect(xlsx[0]).toBe(0x50); // 'P'
      expect(xlsx[1]).toBe(0x4b); // 'K'
      expect(xlsx[2]).toBe(0x03);
      expect(xlsx[3]).toBe(0x04);

      // Genuine PDF 1.4 starts with %PDF-1.4
      const pdf = exportReportToPdf(report);
      const pdfHeader = new TextDecoder().decode(pdf.slice(0, 8));
      expect(pdfHeader).toBe("%PDF-1.4");
    }
  });

  it("computes all-timings shift breakdown and filters by Morning, Night wrap-around, and custom time windows", async () => {
    const nightVisit: VehicleMovementRecord = {
      ...visits[1]!,
      id: "V-NIGHT-1",
      plateNumber: "TN 01 NT 9001",
      normalizedPlate: "TN 01 NT 9001",
      entryTimestamp: `${dayCurrent}T23:10:00.000Z`,
      exitTimestamp: `${dayCurrent}T23:45:00.000Z`,
      durationMinutes: 35,
      durationFormatted: "35m",
      createdAt: `${dayCurrent}T23:10:00.000Z`,
      updatedAt: `${dayCurrent}T23:45:00.000Z`,
    };
    const extendedVisits = [...visits, nightVisit];

    const allDay = await computeOperationalAnalytics({
      timeRange: "custom",
      customStart: dayCurrent,
      customEnd: dayCurrent,
      filters: { timeWindowPreset: "all_day" },
      localVisits: extendedVisits,
      localDetections: detections,
      localVehicles: vehicles,
      localAlerts: alerts,
      cameras,
    });

    expect(allDay.timingBreakdown.length).toBe(4);
    expect(allDay.timingBreakdown.find((s) => s.id === "morning")?.entries).toBe(4);
    expect(allDay.timingBreakdown.find((s) => s.id === "night")?.entries).toBe(1);
    expect(allDay.activeTimeWindowLabel).toContain("00:00");

    // Filter to Night Shift (22:00 - 06:00 wrap-around) -> only nightVisit matches
    const nightOnly = await computeOperationalAnalytics({
      timeRange: "custom",
      customStart: dayCurrent,
      customEnd: dayCurrent,
      filters: { timeWindowPreset: "night" },
      localVisits: extendedVisits,
      localDetections: detections,
      localVehicles: vehicles,
      localAlerts: alerts,
      cameras,
    });
    expect(nightOnly.kpis.totalEntries).toBe(1);
    expect(nightOnly.kpis.totalExits).toBe(1);

    // Custom time window 09:00 - 09:30 -> V-1 (09:00) and V-2 (09:15) match
    const customWin = await computeOperationalAnalytics({
      timeRange: "custom",
      customStart: dayCurrent,
      customEnd: dayCurrent,
      filters: { timeWindowPreset: "custom_time", startTime: "09:00", endTime: "09:30" },
      localVisits: extendedVisits,
      localDetections: detections,
      localVehicles: vehicles,
      localAlerts: alerts,
      cameras,
    });
    expect(customWin.kpis.totalEntries).toBe(2);
    expect(customWin.activeTimeWindowLabel).toBe("Custom (09:00 – 09:30)");
  });

  it("computes Command Center 4x2 KPIs, Gate SLA <60s, Sankey flows, Calendar Heatmap, and AI insights", () => {
    const syncAnalytics = computeOperationalAnalyticsSync({
      timeRange: "custom",
      customStart: dayCurrent,
      customEnd: dayCurrent,
      timezone: "UTC",
      localVisits: visits,
      localDetections: detections,
      localVehicles: vehicles,
      localAlerts: alerts,
      cameras,
    });

    const cmd = computeCommandCenterData({
      analytics: syncAnalytics,
      timeRange: "custom",
      customStart: dayCurrent,
      customEnd: dayCurrent,
      filters: {},
      timezone: "UTC",
      cameras,
      healthById: {},
      cameraAlerts: [],
      detections,
      visits,
      vehicles,
      blacklist: [],
      securityAlerts: alerts,
      barrierGates: [],
      auditLogs: [],
      failureLogs: [],
    });

    // 4x2 KPI Grid
    expect(cmd.kpis.length).toBe(8);
    expect(cmd.kpis.every((k) => k.sparkline.length > 0)).toBe(true);

    // Gate Performance & SLA
    expect(cmd.gatePerformance.slaTargetSeconds).toBe(60);
    expect(cmd.gatePerformance.gates.length).toBe(cameras.length);
    expect(cmd.rightPanel.gateStatuses[0]?.gateCode).toBe("Gate A");

    // 35-day calendar heatmap & Sankey flows
    expect(cmd.trafficAnalytics.calendarHeatmap.length).toBe(35);
    expect(cmd.anprIntelligence.sankeyFlow.entryToZoneLinks.length).toBeGreaterThan(0);

    // Operational Insights & Scorecards
    expect(cmd.operationalInsights.aiInsights.length).toBeGreaterThan(0);
    expect(cmd.operationalInsights.scorecards.length).toBe(4);
    expect(cmd.gateMapNodes.length).toBe(cameras.length);
  });
});
