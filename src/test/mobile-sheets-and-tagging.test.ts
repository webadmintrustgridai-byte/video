import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DetectionRecord } from "../lib/anpr/anpr-types";
import {
  generateComprehensiveDailyReport,
  generateComprehensiveWeeklyReport,
  type ReportDataSources,
} from "../lib/anpr/export-service";
import { GoogleSheetsSyncService, googleSheetsSync } from "../lib/anpr/google-sheets-sync-service";
import {
  computeParkingDuration,
  getStayDurationTier,
  processMovementEvent,
} from "../lib/anpr/movement-engine";
import type {
  BlacklistRecord,
  SecurityAlert,
  VehicleMovementRecord,
  VehicleRecord,
} from "../lib/anpr/registry-types";
import type { CameraRecord } from "../lib/anpr/types";
import { VehicleTaggingEngine, vehicleTaggingEngine } from "../lib/anpr/vehicle-tagging-engine";

describe("Mobile, Google Sheets Integration, Duration Engine & Intelligent Tagging", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  // --------------------------------------------------------------------------
  // 1. Google Sheets Sync Engine & Offline Queue
  // --------------------------------------------------------------------------
  describe("Google Sheets Synchronization Engine (ANPR_VEHICLE_MONITORING_DATABASE)", () => {
    it("initializes with configuration, enqueues payloads, and tracks queue status", () => {
      // Pending mock fetch to retain items in queue
      vi.stubGlobal(
        "fetch",
        vi.fn().mockImplementation(() => new Promise(() => {})),
      );

      const service = new GoogleSheetsSyncService();
      service.configure("https://script.google.com/macros/s/TEST_DEPLOYMENT/exec");

      expect(service.isConfigured()).toBe(true);
      expect(service.getState().status).toBe("ONLINE");

      // Sync vehicle master
      service.syncVehicleMaster({
        vehicleId: "VEH-001",
        registrationNumber: "TN 09 CK 1482",
        ownerName: "Dr. A. Sharma",
        contactNumber: "+91 98401 22334",
        vehicleCategory: "Resident",
        vehicleType: "SUV",
        vehicleColor: "Silver",
        department: "Tower B - 402",
        registrationDate: "2026-01-15",
        authorizationStatus: "Active",
      });

      // Sync daily ingress/egress movement
      service.syncMovement({
        recordId: "MOV-100",
        date: "2026-11-30",
        vehicleNumber: "TN 09 CK 1482",
        vehicleType: "SUV",
        vehicleColor: "Silver",
        vehicleCategory: "Resident",
        entryTime: "2026-11-30T09:15:00.000Z",
        entryCamera: "North Gate Entry",
        exitTime: "2026-11-30T17:45:00.000Z",
        exitCamera: "North Gate Exit",
        totalStayDuration: "8h 30m",
        visitStatus: "COMPLETED",
        verificationStatus: "VERIFIED",
      });

      // Sync currently parked
      service.syncCurrentlyParked({
        vehicleNumber: "DL 01 AB 1234",
        vehicleType: "Sedan",
        vehicleColor: "White",
        vehicleCategory: "Visitor",
        entryDate: "2026-11-30",
        entryTime: "10:00:00",
        entryCamera: "South Gate",
        totalStayDuration: "2h 15m",
        parkingStatus: "Normal",
      });

      // Sync daily report
      service.syncDailyReport({
        reportDate: "2026-11-30",
        totalEntries: 42,
        totalExits: 38,
        currentlyParked: 4,
        registeredVehicles: 30,
        visitorVehicles: 10,
        unregisteredVehicles: 2,
        blacklistedDetections: 0,
        averageStayDuration: "3h 45m",
        maximumStayDuration: "9h 20m",
        minimumStayDuration: "12m",
      });

      // Sync vehicle tags
      service.syncVehicleTags({
        vehicleNumber: "TN 09 CK 1482",
        vehicleType: "SUV",
        vehicleColor: "Silver",
        vehicleCategory: "Resident",
        frequencyOfVisits: 8,
        averageStayDuration: "6h 15m",
        lastSeen: "2026-11-30T17:45:00.000Z",
        assignedTags: ["SUV", "Silver", "Resident", "Frequent Visitor", "Authorized"],
      });

      const queue = service.getPendingQueue();
      expect(queue.length).toBe(5);
      expect(queue[0]?.action).toBe("syncVehicleMaster");
      expect(queue[1]?.action).toBe("syncMovement");
      expect(queue[2]?.action).toBe("syncCurrentlyParked");
      expect(queue[3]?.action).toBe("syncDailyReport");
      expect(queue[4]?.action).toBe("syncVehicleTags");

      vi.unstubAllGlobals();
    });

    it("persists pending sync queue across restarts in localStorage", () => {
      // Pending mock fetch to avoid immediate auto-drain
      vi.stubGlobal(
        "fetch",
        vi.fn().mockImplementation(() => new Promise(() => {})),
      );

      const service1 = new GoogleSheetsSyncService();
      service1.configure("https://script.google.com/macros/s/TEST_DEPLOYMENT/exec");
      service1.syncMovement({
        recordId: "MOV-200",
        date: "2026-11-30",
        vehicleNumber: "MH 02 BB 5566",
        vehicleType: "Car",
        vehicleColor: "Red",
        vehicleCategory: "Visitor",
        entryTime: "2026-11-30T11:00:00.000Z",
        entryCamera: "Main Gate",
        visitStatus: "ACTIVE",
        verificationStatus: "UNVERIFIED",
      });

      // Create new service instance simulating page reload / restart
      const service2 = new GoogleSheetsSyncService();
      expect(service2.getPendingQueue().length).toBe(1);
      expect(
        (service2.getPendingQueue()[0]?.payload as { vehicleNumber?: string } | undefined)
          ?.vehicleNumber,
      ).toBe("MH 02 BB 5566");

      vi.unstubAllGlobals();
    });

    it("processes sync items via simulated network and updates sync status", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, success: true, action: "syncMovement" }),
      });
      vi.stubGlobal("fetch", mockFetch);

      const service = new GoogleSheetsSyncService();
      service.configure("https://script.google.com/macros/s/TEST_DEPLOYMENT/exec");

      service.syncMovement({
        recordId: "MOV-300",
        date: "2026-11-30",
        vehicleNumber: "KA 05 MN 9988",
        vehicleType: "Truck",
        vehicleColor: "Blue",
        vehicleCategory: "Commercial",
        entryTime: "2026-11-30T08:00:00.000Z",
        entryCamera: "Cargo Gate",
        visitStatus: "ACTIVE",
        verificationStatus: "VERIFIED",
      });

      await service.processQueue();

      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(service.getPendingQueue().length).toBe(0);
      expect(service.getState().status).toBe("SYNCED");
      expect(service.getState().syncedCount).toBeGreaterThanOrEqual(1);

      vi.unstubAllGlobals();
    });

    it("retains failed sync items in queue with retry backoff when offline or network fails", async () => {
      const mockFetch = vi
        .fn()
        .mockRejectedValue(new Error("Network timeout: 504 Gateway Timeout"));
      vi.stubGlobal("fetch", mockFetch);

      const service = new GoogleSheetsSyncService();
      service.configure("https://script.google.com/macros/s/TEST_DEPLOYMENT/exec");

      service.syncMovement({
        recordId: "MOV-400",
        date: "2026-11-30",
        vehicleNumber: "TS 09 EF 3344",
        vehicleType: "Car",
        vehicleColor: "Black",
        vehicleCategory: "Visitor",
        entryTime: "2026-11-30T14:00:00.000Z",
        entryCamera: "Gate 1",
        visitStatus: "ACTIVE",
        verificationStatus: "UNVERIFIED",
      });

      await service.processQueue();

      // Item should be retained in queue for exponential backoff retry
      expect(service.getPendingQueue().length).toBe(1);
      expect(service.getPendingQueue()[0]?.retryCount).toBe(1);
      expect(service.getState().status).toBe("ERROR");
      expect(service.getState().lastErrorMessage).toContain("Network timeout");

      vi.unstubAllGlobals();
    });
  });

  // --------------------------------------------------------------------------
  // 2. Stay Duration Calculation & Overstay Tiers
  // --------------------------------------------------------------------------
  describe("Stay Duration Calculation & Overstay Tiers", () => {
    it("computes duration in minutes and formatted strings for standard visits", () => {
      const entry = "2026-11-30T08:00:00.000Z";
      const exit = "2026-11-30T10:45:00.000Z";

      const result = computeParkingDuration(entry, exit);
      expect(result.durationMinutes).toBe(165);
      expect(result.durationFormatted).toBe("2h 45m");
    });

    it("accurately calculates stay duration across midnight and multi-day transitions", () => {
      const entry = "2026-11-30T22:30:00.000Z";
      const exit = "2026-12-01T04:15:00.000Z";

      const result = computeParkingDuration(entry, exit);
      expect(result.durationMinutes).toBe(345);
      expect(result.durationFormatted).toBe("5h 45m");
    });

    it("correctly categorizes elapsed minutes into business overstay tiers", () => {
      // Normal: 0 to 2 hours (<= 120 mins)
      expect(getStayDurationTier(45).tier).toBe("NORMAL");
      expect(getStayDurationTier(45).label).toBe("Normal (0-2h)");
      expect(getStayDurationTier(120).tier).toBe("NORMAL");

      // Extended: 2 to 5 hours (121 to 300 mins)
      expect(getStayDurationTier(121).tier).toBe("EXTENDED");
      expect(getStayDurationTier(180).tier).toBe("EXTENDED");
      expect(getStayDurationTier(180).label).toBe("Extended (2-5h)");
      expect(getStayDurationTier(300).tier).toBe("EXTENDED");

      // Long Stay: 5 to 12 hours (301 to 720 mins)
      expect(getStayDurationTier(301).tier).toBe("LONG_STAY");
      expect(getStayDurationTier(480).tier).toBe("LONG_STAY");
      expect(getStayDurationTier(480).label).toBe("Long Stay (5-12h)");
      expect(getStayDurationTier(720).tier).toBe("LONG_STAY");

      // Overstay: > 12 hours (> 720 mins)
      expect(getStayDurationTier(721).tier).toBe("OVERSTAY");
      expect(getStayDurationTier(1440).tier).toBe("OVERSTAY");
      expect(getStayDurationTier(721).label).toBe("Overstay (>12h)");
      expect(getStayDurationTier(721).badgeClass).toContain("text-destructive");
    });
  });

  // --------------------------------------------------------------------------
  // 3. Automated Ingress & Egress Processing
  // --------------------------------------------------------------------------
  describe("Automated Ingress/Egress Engine", () => {
    const entryCamera: CameraRecord = {
      id: "cam-entry-1",
      cameraId: "CAM-01",
      name: "Main Ingress Gate",
      location: "Gate 1",
      zone: "North",
      ipAddress: "192.168.1.101",
      streamType: "hls",
      streamUrl: "http://example.com/live.m3u8",
      resolution: "1920x1080",
      fps: 30,
      direction: "Entry",
      status: "ONLINE",
      enabled: true,
      installationDate: "2026-01-01",
      lastHeartbeat: new Date().toISOString(),
      description: "Main Vehicle Ingress Lane",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const exitCamera: CameraRecord = {
      id: "cam-exit-1",
      cameraId: "CAM-02",
      name: "Main Egress Gate",
      location: "Gate 2",
      zone: "South",
      ipAddress: "192.168.1.102",
      streamType: "hls",
      streamUrl: "http://example.com/live2.m3u8",
      resolution: "1920x1080",
      fps: 30,
      direction: "Exit",
      status: "ONLINE",
      enabled: true,
      installationDate: "2026-01-01",
      lastHeartbeat: new Date().toISOString(),
      description: "Main Vehicle Egress Lane",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const registeredVehicle: VehicleRecord = {
      id: "VEH-101",
      registrationNumber: "DL 03 CA 9900",
      normalizedPlate: "DL 03 CA 9900",
      ownerName: "Rajesh Kumar",
      contactNumber: "+91 99887 76655",
      departmentOrFlat: "Apt 501",
      vehicleType: "Car",
      vehicleColor: "White",
      vehicleCategory: "Resident",
      registrationDate: "2026-02-01",
      status: "Active",
      notes: "Resident vehicle",
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    };

    it("checks in an entering vehicle and records ACTIVE visit status", () => {
      const detection = {
        id: "det-101",
        detectionTimestamp: "2026-11-30T10:00:00.000Z",
        cameraId: entryCamera.id,
        cameraName: entryCamera.name,
        cameraLocation: entryCamera.location,
        zone: entryCamera.zone,
        plateNumber: "DL 03 CA 9900",
        rawOcrText: "DL 03 CA 9900",
        confidence: 94,
        confidenceTier: "high",
        plateBBox: { x: 10, y: 10, width: 100, height: 40 },
        vehicleBBox: { x: 5, y: 5, width: 200, height: 150 },
        vehicleType: "Car",
        vehicleColor: "White",
        vehicleSnapshotUrl: "data:image/jpeg;base64,full",
        plateSnapshotUrl: "data:image/jpeg;base64,plate",
        verificationStatus: "verified",
        processingStatus: "completed",
        source: "real_ai",
        formatType: "standard",
        auditTrail: [],
        createdAt: "2026-11-30T10:00:00.000Z",
        updatedAt: "2026-11-30T10:00:00.000Z",
      } as DetectionRecord;

      const result = processMovementEvent(
        detection,
        entryCamera,
        [registeredVehicle],
        [], // blacklist empty
        [], // active visits empty
        [], // completed visits empty
      );

      expect(result.newVisit).toBeDefined();
      expect(result.newVisit?.status).toBe("ACTIVE");
      expect(result.newVisit?.vehicleCategory).toBe("Resident");
      expect(result.newVisit?.ownerName).toBe("Rajesh Kumar");
      expect(result.barrierAction).toBe("OPEN");
    });

    it("checks out an exiting vehicle, calculates stay duration, and marks visit COMPLETED", () => {
      const activeVisit = {
        id: "mov-active-1",
        vehicleId: "VEH-101",
        plateNumber: "DL 03 CA 9900",
        normalizedPlate: "DL 03 CA 9900",
        vehicleType: "Car",
        vehicleColor: "White",
        vehicleCategory: "Resident",
        ownerName: "Rajesh Kumar",
        departmentOrFlat: "Apt 501",
        entryTimestamp: "2026-11-30T10:00:00.000Z",
        entryCameraId: entryCamera.id,
        entryCameraName: entryCamera.name,
        entrySnapshotUrl: "data:image/jpeg;base64,full",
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
        createdAt: "2026-11-30T10:00:00.000Z",
        updatedAt: "2026-11-30T10:00:00.000Z",
      } as VehicleMovementRecord;

      const exitDetection = {
        id: "det-102",
        detectionTimestamp: "2026-11-30T13:30:00.000Z",
        cameraId: exitCamera.id,
        cameraName: exitCamera.name,
        cameraLocation: exitCamera.location,
        zone: exitCamera.zone,
        plateNumber: "DL 03 CA 9900",
        rawOcrText: "DL 03 CA 9900",
        confidence: 95,
        confidenceTier: "high",
        plateBBox: { x: 10, y: 10, width: 100, height: 40 },
        vehicleBBox: { x: 5, y: 5, width: 200, height: 150 },
        vehicleType: "Car",
        vehicleColor: "White",
        vehicleSnapshotUrl: "data:image/jpeg;base64,exit-full",
        plateSnapshotUrl: "data:image/jpeg;base64,exit-plate",
        verificationStatus: "verified",
        processingStatus: "completed",
        source: "real_ai",
        formatType: "standard",
        auditTrail: [],
        createdAt: "2026-11-30T13:30:00.000Z",
        updatedAt: "2026-11-30T13:30:00.000Z",
      } as DetectionRecord;

      const result = processMovementEvent(
        exitDetection,
        exitCamera,
        [registeredVehicle],
        [], // blacklist empty
        [activeVisit], // active visits
        [], // completed visits
      );

      expect(result.updatedVisit?.status).toBe("COMPLETED");
      expect(result.updatedVisit?.durationMinutes).toBe(210); // 3.5 hours = 210 mins
      expect(result.updatedVisit?.durationFormatted).toBe("3h 30m");
      expect(result.barrierAction).toBe("OPEN");
    });

    it("debounces rapid duplicate detections (< 45s cooldown) on the same lane", () => {
      const activeVisit = {
        id: "mov-active-dup",
        vehicleId: "VEH-101",
        plateNumber: "DL 03 CA 9900",
        normalizedPlate: "DL 03 CA 9900",
        vehicleType: "Car",
        vehicleColor: "White",
        vehicleCategory: "Resident",
        ownerName: "Rajesh Kumar",
        departmentOrFlat: "Apt 501",
        entryTimestamp: "2026-11-30T10:00:00.000Z",
        entryCameraId: entryCamera.id,
        entryCameraName: entryCamera.name,
        entrySnapshotUrl: "data:image/jpeg;base64,full",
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
        createdAt: "2026-11-30T10:00:00.000Z",
        updatedAt: "2026-11-30T10:00:00.000Z",
      } as VehicleMovementRecord;

      // Duplicate detection 15 seconds after entry
      const dupDetection = {
        id: "det-103",
        detectionTimestamp: "2026-11-30T10:00:15.000Z",
        cameraId: entryCamera.id,
        cameraName: entryCamera.name,
        cameraLocation: entryCamera.location,
        zone: entryCamera.zone,
        plateNumber: "DL 03 CA 9900",
        rawOcrText: "DL 03 CA 9900",
        confidence: 93,
        confidenceTier: "high",
        plateBBox: { x: 10, y: 10, width: 100, height: 40 },
        vehicleBBox: { x: 5, y: 5, width: 200, height: 150 },
        vehicleType: "Car",
        vehicleColor: "White",
        vehicleSnapshotUrl: "data:image/jpeg;base64,full",
        plateSnapshotUrl: "data:image/jpeg;base64,plate",
        verificationStatus: "verified",
        processingStatus: "completed",
        source: "real_ai",
        formatType: "standard",
        auditTrail: [],
        createdAt: "2026-11-30T10:00:15.000Z",
        updatedAt: "2026-11-30T10:00:15.000Z",
      } as DetectionRecord;

      const result = processMovementEvent(
        dupDetection,
        entryCamera,
        [registeredVehicle],
        [], // blacklist
        [activeVisit], // active visits
        [],
      );

      expect(result.barrierAction).toBe("NONE");
      expect(result.actionReason.toLowerCase()).toContain("debounced");
    });
  });

  // --------------------------------------------------------------------------
  // 4. Intelligent Vehicle Tagging Engine
  // --------------------------------------------------------------------------
  describe("Intelligent Vehicle Tagging across 5 Dimensions", () => {
    const mockSources = {
      vehicles: [
        {
          id: "VEH-1",
          registrationNumber: "KA 01 MJ 1122",
          normalizedPlate: "KA01MJ1122",
          ownerName: "Anil Kapoor",
          contactNumber: "+91 98888 11111",
          departmentOrFlat: "Flat 204",
          vehicleType: "Sedan" as unknown as VehicleRecord["vehicleType"],
          vehicleColor: "Black",
          vehicleCategory: "Resident",
          registrationDate: "2026-01-01",
          status: "Active",
          notes: "",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ] as VehicleRecord[],
      visits: [
        // 5 visits for KA 01 MJ 1122 -> Should trigger "Frequent Visitor"
        {
          id: "v1",
          plateNumber: "KA 01 MJ 1122",
          normalizedPlate: "KA01MJ1122",
          vehicleType: "Sedan",
          vehicleColor: "Black",
          vehicleCategory: "Resident",
          entryTimestamp: "2026-11-20T09:00:00.000Z",
          exitTimestamp: "2026-11-20T17:00:00.000Z",
          durationMinutes: 480,
          entryCameraId: "cam1",
          entryCameraName: "Gate 1",
          entrySnapshotUrl: "",
          status: "COMPLETED",
          createdAt: "2026-11-20T09:00:00.000Z",
        },
        {
          id: "v2",
          plateNumber: "KA 01 MJ 1122",
          normalizedPlate: "KA01MJ1122",
          vehicleType: "Sedan",
          vehicleColor: "Black",
          vehicleCategory: "Resident",
          entryTimestamp: "2026-11-21T09:00:00.000Z",
          exitTimestamp: "2026-11-21T17:00:00.000Z",
          durationMinutes: 480,
          entryCameraId: "cam1",
          entryCameraName: "Gate 1",
          entrySnapshotUrl: "",
          status: "COMPLETED",
          createdAt: "2026-11-21T09:00:00.000Z",
        },
        {
          id: "v3",
          plateNumber: "KA 01 MJ 1122",
          normalizedPlate: "KA01MJ1122",
          vehicleType: "Sedan",
          vehicleColor: "Black",
          vehicleCategory: "Resident",
          entryTimestamp: "2026-11-22T09:00:00.000Z",
          exitTimestamp: "2026-11-22T17:00:00.000Z",
          durationMinutes: 480,
          entryCameraId: "cam1",
          entryCameraName: "Gate 1",
          entrySnapshotUrl: "",
          status: "COMPLETED",
          createdAt: "2026-11-22T09:00:00.000Z",
        },
        {
          id: "v4",
          plateNumber: "KA 01 MJ 1122",
          normalizedPlate: "KA01MJ1122",
          vehicleType: "Sedan",
          vehicleColor: "Black",
          vehicleCategory: "Resident",
          entryTimestamp: "2026-11-23T09:00:00.000Z",
          exitTimestamp: "2026-11-23T17:00:00.000Z",
          durationMinutes: 480,
          entryCameraId: "cam1",
          entryCameraName: "Gate 1",
          entrySnapshotUrl: "",
          status: "COMPLETED",
          createdAt: "2026-11-23T09:00:00.000Z",
        },
        {
          id: "v5",
          plateNumber: "KA 01 MJ 1122",
          normalizedPlate: "KA01MJ1122",
          vehicleType: "Sedan",
          vehicleColor: "Black",
          vehicleCategory: "Resident",
          entryTimestamp: "2026-11-24T09:00:00.000Z",
          exitTimestamp: "2026-11-24T17:00:00.000Z",
          durationMinutes: 480,
          entryCameraId: "cam1",
          entryCameraName: "Gate 1",
          entrySnapshotUrl: "",
          status: "COMPLETED",
          createdAt: "2026-11-24T09:00:00.000Z",
        },
      ] as unknown as VehicleMovementRecord[],
      alerts: [] as SecurityAlert[],
    };

    it("generates tags covering Type, Color, Category, Activity, and Security", () => {
      const profile = vehicleTaggingEngine.generateProfile("KA 01 MJ 1122", mockSources);

      expect(profile.plateNumber).toBe("KA 01 MJ 1122");
      expect(profile.frequencyOfVisits).toBe(5);
      expect(profile.assignedTags).toContain("Sedan"); // Type dimension
      expect(profile.assignedTags).toContain("Black"); // Color dimension
      expect(profile.assignedTags).toContain("Resident"); // Category dimension
      expect(profile.assignedTags).toContain("Frequent Visitor"); // Activity dimension (>= 5 visits)
      expect(profile.assignedTags).toContain("Authorized"); // Security dimension
    });

    it("tags first-time visitors with 1 visit", () => {
      const singleVisitSources = {
        ...mockSources,
        vehicles: [] as VehicleRecord[],
        visits: [
          {
            id: "v-single",
            plateNumber: "HR 26 DA 4433",
            normalizedPlate: "HR26DA4433",
            vehicleType: "Car",
            vehicleColor: "White",
            vehicleCategory: "Visitor" as const,
            entryTimestamp: "2026-11-30T11:00:00.000Z",
            entryCameraId: "cam1",
            entryCameraName: "Gate 1",
            entrySnapshotUrl: "",
            status: "ACTIVE" as const,
            createdAt: "2026-11-30T11:00:00.000Z",
          },
        ] as unknown as VehicleMovementRecord[],
      };

      const profile = vehicleTaggingEngine.generateProfile("HR 26 DA 4433", singleVisitSources);
      expect(profile.assignedTags).toContain("First-Time Visitor");
      expect(profile.assignedTags).toContain("Under Review");
    });

    it("tags overstay vehicles when elapsed stay exceeds 12 hours (> 720 mins)", () => {
      const overstaySources = {
        ...mockSources,
        visits: [
          {
            id: "v-overstay",
            plateNumber: "UP 16 AB 9999",
            normalizedPlate: "UP16AB9999",
            vehicleType: "Truck",
            vehicleColor: "Grey",
            vehicleCategory: "Commercial" as const,
            entryTimestamp: new Date(Date.now() - 15 * 3600 * 1000).toISOString(), // 15 hrs ago
            durationMinutes: 900,
            isOverstay: true,
            entryCameraId: "cam1",
            entryCameraName: "Gate 1",
            entrySnapshotUrl: "",
            status: "ACTIVE" as const,
            createdAt: new Date().toISOString(),
          },
        ] as unknown as VehicleMovementRecord[],
      };

      const profile = vehicleTaggingEngine.generateProfile("UP 16 AB 9999", overstaySources);
      expect(profile.assignedTags).toContain("Overstay Vehicle");
    });

    it("allows manual operator tag assignments and merges them into assigned tags", async () => {
      await vehicleTaggingEngine.setManualTags(
        "KA 01 MJ 1122",
        ["VIP Resident", "Executive Pass"],
        {
          userId: "sec-op-1",
          userName: "Officer Singh",
          userRole: "SECURITY_SUPERVISOR",
        },
      );

      const profile = vehicleTaggingEngine.generateProfile("KA 01 MJ 1122", mockSources);
      expect(profile.assignedTags).toContain("VIP Resident");
      expect(profile.assignedTags).toContain("Executive Pass");
      expect(profile.manualTags).toEqual(["VIP Resident", "Executive Pass"]);

      // Verify multi-tag filter matching
      expect(vehicleTaggingEngine.matchesTags(profile, ["VIP Resident", "Resident"])).toBe(true);
      expect(vehicleTaggingEngine.matchesTags(profile, ["VIP Resident", "Blacklisted"])).toBe(
        false,
      );
    });
  });

  // --------------------------------------------------------------------------
  // 5. Automated Daily & Weekly Report Generation
  // --------------------------------------------------------------------------
  describe("Automated Daily & Weekly Report Generation", () => {
    const reportSources: ReportDataSources = {
      cameras: [
        {
          id: "cam-1",
          cameraId: "CAM-01",
          name: "Main Entry",
          location: "North Gate",
          zone: "North",
          ipAddress: "192.168.1.1",
          streamType: "hls",
          streamUrl: "http://example.com/hls1",
          resolution: "1920x1080",
          fps: 30,
          direction: "Entry",
          status: "ONLINE",
          enabled: true,
          installationDate: "2026-01-01",
          lastHeartbeat: new Date().toISOString(),
          description: "",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      vehicles: [
        {
          id: "veh-1",
          registrationNumber: "TN 09 CK 1482",
          normalizedPlate: "TN09CK1482",
          ownerName: "Owner 1",
          contactNumber: "123",
          departmentOrFlat: "Unit 1",
          vehicleType: "SUV",
          vehicleColor: "Silver",
          vehicleCategory: "Resident",
          registrationDate: "2026-01-01",
          status: "Active",
          notes: "",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      visits: [
        {
          id: "vis-1",
          plateNumber: "TN 09 CK 1482",
          normalizedPlate: "TN09CK1482",
          vehicleId: "veh-1",
          ownerName: "Owner 1",
          departmentOrFlat: "Unit 1",
          vehicleType: "SUV",
          vehicleColor: "Silver",
          vehicleCategory: "Resident",
          entryTimestamp: "2026-11-30T09:00:00.000Z",
          exitTimestamp: "2026-11-30T17:00:00.000Z",
          exitCameraId: "cam-1",
          exitCameraName: "Main Entry",
          exitSnapshotUrl: null,
          durationMinutes: 480,
          durationFormatted: "8h",
          entryCameraId: "cam-1",
          entryCameraName: "Main Entry",
          entrySnapshotUrl: "",
          status: "COMPLETED",
          parkingCharge: 0,
          isOverstay: false,
          missingEntry: false,
          barrierAction: "ALLOWED",
          notes: "",
          createdAt: "2026-11-30T09:00:00.000Z",
          updatedAt: "2026-11-30T17:00:00.000Z",
        },
        {
          id: "vis-2",
          plateNumber: "DL 01 AB 9988",
          normalizedPlate: "DL01AB9988",
          vehicleId: null,
          ownerName: null,
          departmentOrFlat: null,
          vehicleType: "Car",
          vehicleColor: "White",
          vehicleCategory: "Visitor",
          entryTimestamp: "2026-11-30T10:30:00.000Z",
          exitTimestamp: "2026-11-30T12:00:00.000Z",
          exitCameraId: "cam-1",
          exitCameraName: "Main Entry",
          exitSnapshotUrl: null,
          durationMinutes: 90,
          durationFormatted: "1h 30m",
          entryCameraId: "cam-1",
          entryCameraName: "Main Entry",
          entrySnapshotUrl: "",
          status: "COMPLETED",
          parkingCharge: 40,
          isOverstay: false,
          missingEntry: false,
          barrierAction: "ALLOWED",
          notes: "",
          createdAt: "2026-11-30T10:30:00.000Z",
          updatedAt: "2026-11-30T12:00:00.000Z",
        },
        {
          id: "vis-3",
          plateNumber: "KA 05 CD 1122",
          normalizedPlate: "KA05CD1122",
          vehicleId: null,
          ownerName: null,
          departmentOrFlat: null,
          vehicleType: "Motorcycle",
          vehicleColor: "Black",
          vehicleCategory: "Visitor",
          entryTimestamp: "2026-11-30T14:00:00.000Z",
          exitTimestamp: null,
          exitCameraId: null,
          exitCameraName: null,
          exitSnapshotUrl: null,
          durationMinutes: null,
          durationFormatted: null,
          entryCameraId: "cam-1",
          entryCameraName: "Main Entry",
          entrySnapshotUrl: "",
          status: "ACTIVE",
          parkingCharge: 0,
          isOverstay: false,
          missingEntry: false,
          barrierAction: "ALLOWED",
          notes: "",
          createdAt: "2026-11-30T14:00:00.000Z",
          updatedAt: "2026-11-30T14:00:00.000Z",
        },
      ],
      detections: [],
      alerts: [],
    };

    it("generates a Comprehensive Daily Report with exact 11 KPI schema for DAILY_REPORT sheet", () => {
      const daily = generateComprehensiveDailyReport("2026-11-30", reportSources);

      expect(daily.reportDate).toBe("2026-11-30");
      expect(daily.totalEntries).toBe(3);
      expect(daily.totalExits).toBe(2);
      expect(daily.currentlyParked).toBe(1);
      expect(daily.registeredVehicles).toBe(1);
      expect(daily.visitorVehicles).toBe(2);
      expect(daily.totalUniqueVehicles).toBe(3);
      expect(daily.averageStayDuration).toBe("4h 45m"); // (480 + 90) / 2 = 285 mins = 4h 45m
      expect(daily.maximumStayDuration).toBe("8h");
      expect(daily.minimumStayDuration).toBe("1h 30m");
    });

    it("generates a Comprehensive Weekly Report with exact 10 metric schema for WEEKLY_REPORT sheet", () => {
      const weekly = generateComprehensiveWeeklyReport("2026-11-24", reportSources);

      expect(weekly.weekStartDate).toBe("2026-11-24");
      expect(weekly.totalWeeklyIngress).toBe(3);
      expect(weekly.totalWeeklyEgress).toBe(2);
      expect(weekly.totalUniqueVehicles).toBe(3);
      expect(weekly.totalVisitorVehicles).toBe(2);
      expect(weekly.averageDailyTraffic).toBe(0.4); // 3 entries / 7 days = 0.4
      expect(weekly.averageStayDuration).toBe("4h 45m");
      expect(weekly.maximumStayDuration).toBe("8h");
      expect(weekly.dailyTrafficComparison).toHaveLength(7); // Mon to Sun
    });
  });
});
