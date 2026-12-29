import { describe, expect, it } from "vitest";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import {
  computeOperationalAnalytics,
  formatDurationHoursMins,
  resolveDateRangeBounds,
} from "@/lib/anpr/analytics-engine";
import type { ReportFilterCriteria } from "@/lib/anpr/analytics-types";
import { exportReportToCsv, generateReportDataset } from "@/lib/anpr/export-service";
import {
  buildTimelineMarkersForSegment,
  calculatePlaybackSeekSeconds,
  createDefaultRecordedSegments,
  findSegmentForTime,
  formatPlaybackTime,
} from "@/lib/anpr/playback-engine";
import type {
  SecurityAlert,
  VehicleMovementRecord,
  VehicleRecord,
} from "@/lib/anpr/registry-types";
import type { CameraRecord } from "@/lib/anpr/types";

describe("Phase 5: Operational Analytics, CCTV Playback, Reports & Notifications", () => {
  const baseDate = "2026-11-30";
  const tHour = (h: number) => `${baseDate}T${String(h).padStart(2, "0")}:15:00.000Z`;

  const sampleCameras: CameraRecord[] = [
    {
      id: "CAM-01",
      cameraId: "CAM-01",
      name: "North entrance",
      location: "Building A",
      zone: "Perimeter",
      ipAddress: "192.168.1.101",
      streamType: "simulated",
      streamUrl: "",
      resolution: "1920x1080",
      fps: 30,
      direction: "Entry",
      status: "ONLINE",
      enabled: true,
      installationDate: "2026-01-01",
      lastHeartbeat: `${baseDate}T12:00:00.000Z`,
      description: "Primary gate entry camera",
      createdAt: `${baseDate}T12:00:00.000Z`,
      updatedAt: `${baseDate}T12:00:00.000Z`,
    },
    {
      id: "CAM-02",
      cameraId: "CAM-02",
      name: "North exit",
      location: "Building A",
      zone: "Perimeter",
      ipAddress: "192.168.1.102",
      streamType: "simulated",
      streamUrl: "",
      resolution: "1920x1080",
      fps: 30,
      direction: "Exit",
      status: "ONLINE",
      enabled: true,
      installationDate: "2026-01-01",
      lastHeartbeat: `${baseDate}T12:00:00.000Z`,
      description: "Primary gate exit camera",
      createdAt: `${baseDate}T12:00:00.000Z`,
      updatedAt: `${baseDate}T12:00:00.000Z`,
    },
  ];

  const sampleVehicles: VehicleRecord[] = [
    {
      id: "VEH-01",
      registrationNumber: "MH 12 AB 1234",
      normalizedPlate: "MH 12 AB 1234",
      ownerName: "Dr. Rajesh Sharma",
      contactNumber: "+91 98201 11223",
      departmentOrFlat: "Flat 402 - Wing A",
      vehicleType: "Car",
      vehicleColor: "White",
      vehicleCategory: "Resident",
      registrationDate: "2026-01-15",
      status: "Active",
      notes: "Resident permit holder",
      createdAt: "2026-01-15T10:00:00.000Z",
      updatedAt: "2026-01-15T10:00:00.000Z",
    },
    {
      id: "VEH-02",
      registrationNumber: "DL 01 CA 9988",
      normalizedPlate: "DL 01 CA 9988",
      ownerName: "VIP Ministry Transport",
      contactNumber: "+91 99100 22334",
      departmentOrFlat: "Directorate General",
      vehicleType: "SUV",
      vehicleColor: "Black",
      vehicleCategory: "VIP",
      registrationDate: "2026-02-01",
      status: "Active",
      notes: "VIP Priority Clearance",
      createdAt: "2026-02-01T10:00:00.000Z",
      updatedAt: "2026-02-01T10:00:00.000Z",
    },
  ];

  const sampleVisits: VehicleMovementRecord[] = [
    {
      id: "V-01",
      plateNumber: "MH 12 AB 1234",
      normalizedPlate: "MH 12 AB 1234",
      vehicleId: "VEH-01",
      vehicleCategory: "Resident",
      ownerName: "Dr. Rajesh Sharma",
      departmentOrFlat: "Flat 402 - Wing A",
      vehicleType: "Car",
      vehicleColor: "White",
      entryTimestamp: tHour(9),
      entryCameraId: "CAM-01",
      entryCameraName: "North entrance",
      entrySnapshotUrl: "data:image/jpeg;base64,snap1",
      exitTimestamp: tHour(11),
      exitCameraId: "CAM-02",
      exitCameraName: "North exit",
      exitSnapshotUrl: "data:image/jpeg;base64,snap2",
      durationMinutes: 120,
      durationFormatted: "2h",
      status: "COMPLETED",
      parkingCharge: 0,
      isOverstay: false,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "Resident entry",
      createdAt: tHour(9),
      updatedAt: tHour(11),
    },
    {
      id: "V-02",
      plateNumber: "HR 26 DA 3322",
      normalizedPlate: "HR 26 DA 3322",
      vehicleId: null,
      vehicleCategory: "Visitor",
      ownerName: "Guest Visitor",
      departmentOrFlat: "Guest",
      vehicleType: "Car",
      vehicleColor: "Silver",
      entryTimestamp: tHour(10),
      entryCameraId: "CAM-01",
      entryCameraName: "North entrance",
      entrySnapshotUrl: "data:image/jpeg;base64,snap3",
      exitTimestamp: tHour(11),
      exitCameraId: "CAM-02",
      exitCameraName: "North exit",
      exitSnapshotUrl: "data:image/jpeg;base64,snap4",
      durationMinutes: 60,
      durationFormatted: "1h",
      status: "COMPLETED",
      parkingCharge: 40,
      isOverstay: false,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "Visitor trip",
      createdAt: tHour(10),
      updatedAt: tHour(11),
    },
    {
      id: "V-03",
      plateNumber: "KA 05 MN 5544",
      normalizedPlate: "KA 05 MN 5544",
      vehicleId: null,
      vehicleCategory: "Delivery",
      ownerName: "Amazon Logistics",
      departmentOrFlat: "Logistics",
      vehicleType: "Van",
      vehicleColor: "Silver",
      entryTimestamp: tHour(10),
      entryCameraId: "CAM-01",
      entryCameraName: "North entrance",
      entrySnapshotUrl: "data:image/jpeg;base64,snap5",
      exitTimestamp: null,
      exitCameraId: null,
      exitCameraName: null,
      exitSnapshotUrl: null,
      durationMinutes: null,
      durationFormatted: null,
      status: "ACTIVE", // Currently Parked
      parkingCharge: 0,
      isOverstay: false,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "Parcel drop inside campus",
      createdAt: tHour(10),
      updatedAt: tHour(10),
    },
    {
      id: "V-04",
      plateNumber: "WB 02 CD 9900",
      normalizedPlate: "WB 02 CD 9900",
      vehicleId: null,
      vehicleCategory: "Visitor",
      ownerName: "Contractor Rep",
      departmentOrFlat: "Facility Ops",
      vehicleType: "Truck",
      vehicleColor: "Blue",
      entryTimestamp: "2026-11-29T08:00:00.000Z", // Entered yesterday
      entryCameraId: "CAM-01",
      entryCameraName: "North entrance",
      entrySnapshotUrl: "data:image/jpeg;base64,snap6",
      exitTimestamp: null,
      exitCameraId: null,
      exitCameraName: null,
      exitSnapshotUrl: null,
      durationMinutes: 800, // > 12 hours
      durationFormatted: "13h 20m",
      status: "ACTIVE", // Overstay > 12h
      parkingCharge: 300,
      isOverstay: true,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "Heavy equipment staging",
      createdAt: "2026-11-29T08:00:00.000Z",
      updatedAt: "2026-11-29T08:00:00.000Z",
    },
  ];

  const sampleDetections: DetectionRecord[] = [
    {
      id: "DET-01",
      cameraId: "CAM-01",
      cameraName: "North entrance",
      cameraLocation: "Building A",
      zone: "Perimeter",
      plateNumber: "MH 12 AB 1234",
      rawOcrText: "MH 12 AB 1234",
      confidence: 98,
      confidenceTier: "high",
      vehicleType: "Car",
      vehicleColor: "White",
      vehicleSnapshotUrl: "data:image/jpeg;base64,snap1",
      plateSnapshotUrl: "data:image/jpeg;base64,plate1",
      detectionTimestamp: tHour(9),
      verificationStatus: "verified",
      processingStatus: "completed",
      source: "real_ai",
      vehicleBBox: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
      plateBBox: { x: 0.4, y: 0.7, width: 0.2, height: 0.1 },
      formatType: "standard",
      auditTrail: [],
      createdAt: tHour(9),
      updatedAt: tHour(9),
    },
    {
      id: "DET-02",
      cameraId: "CAM-01",
      cameraName: "North entrance",
      cameraLocation: "Building A",
      zone: "Perimeter",
      plateNumber: "HR 26 DA 3322",
      rawOcrText: "HR 26 DA 3322",
      confidence: 94,
      confidenceTier: "high",
      vehicleType: "Car",
      vehicleColor: "Silver",
      vehicleSnapshotUrl: "data:image/jpeg;base64,snap3",
      plateSnapshotUrl: "data:image/jpeg;base64,plate2",
      detectionTimestamp: tHour(10),
      verificationStatus: "verified",
      processingStatus: "completed",
      source: "real_ai",
      vehicleBBox: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
      plateBBox: { x: 0.4, y: 0.7, width: 0.2, height: 0.1 },
      formatType: "standard",
      auditTrail: [],
      createdAt: tHour(10),
      updatedAt: tHour(10),
    },
  ];

  const sampleAlerts: SecurityAlert[] = [
    {
      id: "ALT-01",
      vehicleNumber: "MH 12 QX 6077",
      threatLevel: "Critical",
      reason: "Active Police BOLO: Vehicle reported stolen (FIR #402/2026)",
      cameraId: "CAM-01",
      cameraName: "North entrance",
      location: "Building A · Entry lane",
      zone: "Perimeter",
      detectionTimestamp: tHour(11),
      snapshotUrl: "data:image/jpeg;base64,boloSnap",
      status: "UNACKNOWLEDGED",
      acknowledgedBy: null,
      acknowledgedAt: null,
      resolvedBy: null,
      resolvedAt: null,
      resolutionNotes: null,
      barrierActionTaken: "HELD_CLOSED",
      createdAt: tHour(11),
    },
  ];

  // =========================================================================
  // 1. Analytics Engine & KPI Calculations
  // =========================================================================
  describe("1. Operational Analytics Engine & KPI Aggregation", () => {
    it("resolves date range bounds accurately for all preset options", () => {
      const todayBounds = resolveDateRangeBounds("today");
      const now = new Date();
      const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      expect(todayBounds.startDate).toBe(localToday);

      const yesterdayBounds = resolveDateRangeBounds("yesterday");
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      const expectedYesterday = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
      expect(yesterdayBounds.startDate).toBe(expectedYesterday);

      const customBounds = resolveDateRangeBounds("custom", "2026-11-01", "2026-11-15");
      expect(customBounds.startDate).toBe("2026-11-01");
      expect(customBounds.endDate).toBe("2026-11-15");
    });

    it("formats parking dwell times in hours and minutes cleanly", () => {
      expect(formatDurationHoursMins(0)).toBe("0m");
      expect(formatDurationHoursMins(45)).toBe("45m");
      expect(formatDurationHoursMins(90)).toBe("1h 30m");
      expect(formatDurationHoursMins(120)).toBe("2h");
    });

    it("computes accurate operational analytics KPIs from real records", async () => {
      const result = await computeOperationalAnalytics({
        timeRange: "custom",
        customStart: baseDate,
        customEnd: baseDate,
        localVisits: sampleVisits,
        localDetections: sampleDetections,
        localVehicles: sampleVehicles,
        localAlerts: sampleAlerts,
        cameras: sampleCameras,
        parkingCapacity: 100,
      });

      // 3 visits on 2026-11-30 (V-01, V-02, V-03)
      expect(result.kpis.totalEntries).toBe(3);
      expect(result.kpis.totalExits).toBe(2); // V-01 and V-02 completed
      expect(result.kpis.currentlyParked).toBe(2); // V-03 and V-04 are ACTIVE
      expect(result.kpis.registeredVehicles).toBe(2); // VEH-01 and VEH-02
      expect(result.kpis.unregisteredVehicles).toBe(1); // V-02 visitor
      expect(result.kpis.blacklistIncidents).toBe(1); // ALT-01
      expect(result.kpis.averageParkingDurationMinutes).toBe(90); // (120 + 60) / 2 = 90
      expect(result.kpis.averageParkingDurationFormatted).toBe("1h 30m");
    });
  });

  // =========================================================================
  // 2. Traffic Analytics
  // =========================================================================
  describe("2. Traffic Volume & Peak Hour Analytics", () => {
    it("generates 24 hourly traffic data points and computes peak traffic hour", async () => {
      const result = await computeOperationalAnalytics({
        timeRange: "custom",
        customStart: baseDate,
        customEnd: baseDate,
        localVisits: sampleVisits,
        localDetections: sampleDetections,
        localVehicles: sampleVehicles,
        localAlerts: sampleAlerts,
        cameras: sampleCameras,
      });

      expect(result.hourlyTraffic.length).toBe(24);

      // Hour 10:00 had 2 entries (V-02 and V-03)
      const hour10 = result.hourlyTraffic.find((h) => h.hour === "10:00");
      expect(hour10?.entries).toBe(2);

      // Hour 11:00 had 2 exits (V-01 and V-02)
      const hour11 = result.hourlyTraffic.find((h) => h.hour === "11:00");
      expect(hour11?.exits).toBe(2);

      // Peak hour identification
      expect(result.peakHours.length).toBeGreaterThan(0);
      expect(result.peakHours[0]?.period).toBeDefined();
    });
  });

  // =========================================================================
  // 3. Vehicle & Parking Analytics
  // =========================================================================
  describe("3. Vehicle Demographics & Parking Occupancy", () => {
    it("computes vehicle type breakdown and parking occupancy rate", async () => {
      const result = await computeOperationalAnalytics({
        timeRange: "custom",
        customStart: baseDate,
        customEnd: baseDate,
        localVisits: sampleVisits,
        localDetections: sampleDetections,
        localVehicles: sampleVehicles,
        localAlerts: sampleAlerts,
        cameras: sampleCameras,
        parkingCapacity: 50,
      });

      // Parking capacity 50, 2 active vehicles -> 4%
      expect(result.parking.currentOccupancy).toBe(2);
      expect(result.parking.totalCapacity).toBe(50);
      expect(result.parking.occupancyPercentage).toBe(4);

      // Overstay detection
      expect(result.parking.overstay4hCount).toBe(0); // On 2026-11-30 no visits > 4h
    });
  });

  // =========================================================================
  // 4. CCTV Historical Playback Engine
  // =========================================================================
  describe("4. CCTV Historical Playback Engine", () => {
    it("generates default recorded NVR video segments for cameras", () => {
      const segments = createDefaultRecordedSegments(sampleCameras, baseDate);
      expect(segments.length).toBeGreaterThan(0);
      expect(segments[0]?.durationSeconds).toBe(3600);
      expect(segments[0]?.cameraId).toBe("CAM-01");
    });

    it("locates the exact video segment encompassing a detection timestamp", () => {
      const segments = createDefaultRecordedSegments(sampleCameras, baseDate);
      // Detection at 10:15 should be found in 10:00 - 11:00 segment
      const found = findSegmentForTime(segments, "CAM-01", tHour(10));
      expect(found).not.toBeNull();
      expect(found?.startTime).toBe(`${baseDate}T10:00:00.000Z`);
    });

    it("calculates seek target position 10 seconds prior to detection event", () => {
      const segments = createDefaultRecordedSegments(sampleCameras, baseDate);
      const segment = segments.find((s) => s.startTime === `${baseDate}T10:00:00.000Z`)!;

      // Event at 10:15:00 is 900 seconds into segment. 10s pre-roll seek = 890 seconds.
      const seekTarget = calculatePlaybackSeekSeconds(segment, tHour(10), 10);
      expect(seekTarget).toBe(890);

      // Event at 10:00:05 (5 seconds into segment) should clamp to 0 seconds.
      const earlySeek = calculatePlaybackSeekSeconds(segment, `${baseDate}T10:00:05.000Z`, 10);
      expect(earlySeek).toBe(0);
    });

    it("builds timeline detection markers on segment with relative offsets", () => {
      const segments = createDefaultRecordedSegments(sampleCameras, baseDate);
      const segment = segments.find((s) => s.startTime === `${baseDate}T10:00:00.000Z`)!;

      const markers = buildTimelineMarkersForSegment(sampleDetections, segment);
      expect(markers.length).toBe(1); // DET-02 at 10:15
      expect(markers[0]?.plateNumber).toBe("HR 26 DA 3322");
      expect(markers[0]?.timeOffsetSeconds).toBe(900);
    });

    it("formats playback seconds into HH:MM:SS string", () => {
      expect(formatPlaybackTime(0)).toBe("00:00:00");
      expect(formatPlaybackTime(65)).toBe("00:01:05");
      expect(formatPlaybackTime(3665)).toBe("01:01:05");
    });
  });

  // =========================================================================
  // 5. Reports & Export Functionality
  // =========================================================================
  describe("5. Operational Reports & CSV Export", () => {
    it("generates the Daily Vehicle Movement Report", () => {
      const filters: ReportFilterCriteria = {
        reportType: "daily_movement",
        startDate: baseDate,
        endDate: baseDate,
      };

      const report = generateReportDataset(filters, {
        visits: sampleVisits,
        detections: sampleDetections,
        vehicles: sampleVehicles,
        alerts: sampleAlerts,
        cameras: sampleCameras,
      });

      expect(report.title).toBe("Daily Vehicle Movement Report");
      expect(report.records.length).toBe(3);
      expect(report.summaryMetrics.length).toBeGreaterThan(0);
    });

    it("generates the Blacklist Incident Report with critical threat counts", () => {
      const filters: ReportFilterCriteria = {
        reportType: "blacklist_incidents",
        startDate: baseDate,
        endDate: baseDate,
      };

      const report = generateReportDataset(filters, {
        visits: sampleVisits,
        detections: sampleDetections,
        vehicles: sampleVehicles,
        alerts: sampleAlerts,
        cameras: sampleCameras,
      });

      expect(report.title).toBe("Blacklist & Security Threat Incident Report");
      expect(report.records.length).toBe(1);
      expect(report.records[0]?.["threatLevel"]).toBe("Critical");
    });

    it("generates Overstay Report (>12h) correctly", () => {
      const filters: ReportFilterCriteria = {
        reportType: "overstay_12h",
        startDate: "2026-11-28",
        endDate: baseDate,
      };

      const report = generateReportDataset(filters, {
        visits: sampleVisits,
        detections: sampleDetections,
        vehicles: sampleVehicles,
        alerts: sampleAlerts,
        cameras: sampleCameras,
      });

      expect(report.title).toContain("Overstay Vehicle Report");
      expect(report.records.length).toBe(1); // V-04 (13h 20m)
      expect(report.records[0]?.["plateNumber"]).toBe("WB 02 CD 9900");
    });

    it("exports report to properly escaped CSV format", () => {
      const filters: ReportFilterCriteria = {
        reportType: "daily_movement",
        startDate: baseDate,
        endDate: baseDate,
      };

      const report = generateReportDataset(filters, {
        visits: sampleVisits,
        detections: sampleDetections,
        vehicles: sampleVehicles,
        alerts: sampleAlerts,
        cameras: sampleCameras,
      });

      const csv = exportReportToCsv(report);
      expect(csv).toContain("TRUSTGRID.AI OPERATIONAL INTELLIGENCE REPORT");
      expect(csv).toContain("Daily Vehicle Movement Report");
      expect(csv).toContain("MH 12 AB 1234");
      expect(csv).toContain("HR 26 DA 3322");
    });
  });
});
