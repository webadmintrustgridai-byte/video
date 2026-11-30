import { describe, expect, it } from "vitest";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import { normalizeIndianPlateNumber } from "@/lib/anpr/indian-plate-normalizer";
import {
  executeGateCommand,
  toggleGateOperationalMode,
  DEFAULT_BARRIER_GATES,
} from "@/lib/anpr/barrier-controller";
import {
  computeParkingDuration,
  computeParkingFee,
  checkIsOverstay,
  processMovementEvent,
} from "@/lib/anpr/movement-engine";
import type {
  BarrierGateState,
  BlacklistRecord,
  ParkingFeeConfig,
  VehicleMovementRecord,
  VehicleRecord,
} from "@/lib/anpr/registry-types";
import type { CameraRecord } from "@/lib/anpr/types";

describe("Phase 4: Vehicle Registry, Movement Engine & Security Systems", () => {
  const sampleFeeConfig: ParkingFeeConfig = {
    gracePeriodMinutes: 20,
    hourlyRate: 40,
    maxDailyRate: 300,
    freeCategories: ["Resident", "Employee", "VIP"],
  };

  const entryCamera: CameraRecord = {
    id: "CAM-01",
    cameraId: "CAM-01",
    name: "North Entrance Lane 1",
    location: "Main Gate North",
    zone: "Perimeter",
    ipAddress: "192.168.1.101",
    streamType: "simulated",
    streamUrl: "",
    resolution: "1920x1080",
    fps: 30,
    direction: "Entry",
    status: "ONLINE",
    enabled: true,
    installationDate: "2026-01-10",
    lastHeartbeat: new Date().toISOString(),
    description: "North Entry CCTV",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const exitCamera: CameraRecord = {
    id: "CAM-02",
    cameraId: "CAM-02",
    name: "North Exit Lane 2",
    location: "Main Gate North",
    zone: "Perimeter",
    ipAddress: "192.168.1.102",
    streamType: "simulated",
    streamUrl: "",
    resolution: "1920x1080",
    fps: 30,
    direction: "Exit",
    status: "ONLINE",
    enabled: true,
    installationDate: "2026-01-10",
    lastHeartbeat: new Date().toISOString(),
    description: "North Exit CCTV",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const bidirectionalCamera: CameraRecord = {
    id: "CAM-03",
    cameraId: "CAM-03",
    name: "West Gate Access",
    location: "West Gate",
    zone: "Residential Block",
    ipAddress: "192.168.1.103",
    streamType: "simulated",
    streamUrl: "",
    resolution: "1920x1080",
    fps: 30,
    direction: "Bidirectional",
    status: "ONLINE",
    enabled: true,
    installationDate: "2026-01-15",
    lastHeartbeat: new Date().toISOString(),
    description: "Residential Gate",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const sampleRegistry: VehicleRecord[] = [
    {
      id: "VEH-001",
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
      id: "VEH-002",
      registrationNumber: "DL 01 CA 9988",
      normalizedPlate: "DL 01 CA 9988",
      ownerName: "Ministry of Transport VIP",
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
    {
      id: "VEH-003",
      registrationNumber: "KA 05 MN 5544",
      normalizedPlate: "KA 05 MN 5544",
      ownerName: "Amazon Logistics Courier",
      contactNumber: "+91 94480 88776",
      departmentOrFlat: "Parcel Delivery Wing",
      vehicleType: "Van",
      vehicleColor: "Silver",
      vehicleCategory: "Delivery",
      registrationDate: "2026-03-10",
      status: "Active",
      notes: "Authorized Delivery Partner",
      createdAt: "2026-03-10T10:00:00.000Z",
      updatedAt: "2026-03-10T10:00:00.000Z",
    },
  ];

  const sampleBlacklist: BlacklistRecord[] = [
    {
      id: "BL-001",
      vehicleNumber: "MH 12 QX 6077",
      normalizedPlate: "MH 12 QX 6077",
      reason: "Active Police BOLO: Stolen vehicle alert (FIR #402/2026). Hold gate immediately.",
      threatLevel: "Critical",
      addedBy: "Chief Security Officer",
      addedDate: "2026-11-20T08:30:00.000Z",
      status: "ACTIVE",
      supportingEvidence: "NCRB Bulletin ref: NCRB-2026-9912",
      createdAt: "2026-11-20T08:30:00.000Z",
      updatedAt: "2026-11-20T08:30:00.000Z",
    },
  ];

  function createMockDetection(
    plate: string,
    camera: CameraRecord,
    timestamp = new Date().toISOString(),
  ): DetectionRecord {
    return {
      id: `DET-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      cameraId: camera.cameraId,
      cameraName: camera.name,
      cameraLocation: camera.location,
      zone: camera.zone,
      plateNumber: plate,
      rawOcrText: plate,
      confidence: 96,
      confidenceTier: "high",
      vehicleType: "Car",
      vehicleColor: "White",
      detectionTimestamp: timestamp,
      vehicleSnapshotUrl: "data:image/jpeg;base64,mockVehicle",
      plateSnapshotUrl: "data:image/jpeg;base64,mockPlate",
      processingStatus: "completed",
      verificationStatus: "verified",
      source: "real_ai",
      vehicleBBox: { x: 0.2, y: 0.2, width: 0.6, height: 0.6 },
      plateBBox: { x: 0.4, y: 0.7, width: 0.2, height: 0.1 },
      formatType: "standard",
      auditTrail: [],
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  }

  // =========================================================================
  // 1. Indian Plate Number Normalization & Registry Matching
  // =========================================================================
  describe("1. Indian Plate Normalization & Registry Categories", () => {
    it("normalizes standard, spaces, lowercase, and Bharat Series plates", () => {
      expect(normalizeIndianPlateNumber("mh12ab1234").normalizedPlate).toBe("MH 12 AB 1234");
      expect(normalizeIndianPlateNumber("DL-01-CA-9988").normalizedPlate).toBe("DL 01 CA 9988");
      expect(normalizeIndianPlateNumber("22bh1234aa").normalizedPlate).toBe("22 BH 1234 AA");
      expect(normalizeIndianPlateNumber("KA05MN5544").normalizedPlate).toBe("KA 05 MN 5544");
    });

    it("verifies vehicle category assignments in the registry", () => {
      const resident = sampleRegistry.find((v) => v.vehicleCategory === "Resident");
      const vip = sampleRegistry.find((v) => v.vehicleCategory === "VIP");
      const delivery = sampleRegistry.find((v) => v.vehicleCategory === "Delivery");

      expect(resident?.registrationNumber).toBe("MH 12 AB 1234");
      expect(vip?.registrationNumber).toBe("DL 01 CA 9988");
      expect(delivery?.registrationNumber).toBe("KA 05 MN 5544");
    });
  });

  // =========================================================================
  // 2. Automated Entry Tracking
  // =========================================================================
  describe("2. Automated Entry Tracking", () => {
    it("creates an ACTIVE visit record when an entry camera detects a registered vehicle", () => {
      const detection = createMockDetection("MH 12 AB 1234", entryCamera);
      const result = processMovementEvent(
        detection,
        entryCamera,
        sampleRegistry,
        sampleBlacklist,
        [], // active visits
        [], // all visits
        sampleFeeConfig,
      );

      expect(result.newVisit).toBeDefined();
      expect(result.newVisit?.status).toBe("ACTIVE");
      expect(result.newVisit?.plateNumber).toBe("MH 12 AB 1234");
      expect(result.newVisit?.vehicleCategory).toBe("Resident");
      expect(result.newVisit?.ownerName).toBe("Dr. Rajesh Sharma");
      expect(result.newVisit?.departmentOrFlat).toBe("Flat 402 - Wing A");
      expect(result.newVisit?.entryCameraId).toBe(entryCamera.cameraId);
      expect(result.barrierAction).toBe("OPEN");
      expect(result.securityAlert).toBeUndefined();
    });

    it("creates an ACTIVE visit record for unregistered visitor vehicle with category Visitor", () => {
      const detection = createMockDetection("HR 26 DA 3322", entryCamera);
      const result = processMovementEvent(
        detection,
        entryCamera,
        sampleRegistry,
        sampleBlacklist,
        [],
        [],
        sampleFeeConfig,
      );

      expect(result.newVisit).toBeDefined();
      expect(result.newVisit?.status).toBe("ACTIVE");
      expect(result.newVisit?.plateNumber).toBe("HR 26 DA 3322");
      expect(result.newVisit?.vehicleCategory).toBe("Visitor");
      expect(result.newVisit?.ownerName).toBeNull();
      expect(result.barrierAction).toBe("OPEN");
    });
  });

  // =========================================================================
  // 3. Automated Exit Tracking, Duration & Parking Fees
  // =========================================================================
  describe("3. Automated Exit Tracking & Duration Calculation", () => {
    it("computes duration string and minutes accurately", () => {
      const entryTime = "2026-11-30T10:00:00.000Z";
      const exitTime = "2026-11-30T11:45:00.000Z";
      const { durationMinutes, durationFormatted } = computeParkingDuration(entryTime, exitTime);

      expect(durationMinutes).toBe(105);
      expect(durationFormatted).toBe("1h 45m");
    });

    it("computes zero parking fees for Resident, Employee, and VIP categories", () => {
      expect(computeParkingFee("Resident", 180, sampleFeeConfig)).toBe(0);
      expect(computeParkingFee("VIP", 300, sampleFeeConfig)).toBe(0);
      expect(computeParkingFee("Employee", 600, sampleFeeConfig)).toBe(0);
    });

    it("computes parking fees for Visitors with grace period and hourly rate", () => {
      // Grace period is 20 minutes -> duration 15 minutes is ₹0
      expect(computeParkingFee("Visitor", 15, sampleFeeConfig)).toBe(0);

      // Duration 60 minutes: (60 - 20) = 40 min chargeable -> 1 hour * ₹40 = ₹40
      expect(computeParkingFee("Visitor", 60, sampleFeeConfig)).toBe(40);

      // Duration 105 minutes: (105 - 20) = 85 min chargeable -> 2 hours * ₹40 = ₹80
      expect(computeParkingFee("Visitor", 105, sampleFeeConfig)).toBe(80);

      // Daily maximum cap test: 12 hours * 40 = 480 -> capped at maxDailyRate ₹300
      expect(computeParkingFee("Visitor", 720, sampleFeeConfig)).toBe(300);
    });

    it("matches active visit on Exit camera, records exit timestamp, calculates duration and completes visit", () => {
      const entryTime = "2026-11-30T10:00:00.000Z";
      const exitTime = "2026-11-30T11:45:00.000Z";

      const existingActiveVisit: VehicleMovementRecord = {
        id: "VISIT-TEST-01",
        plateNumber: "HR 26 DA 3322",
        normalizedPlate: "HR 26 DA 3322",
        vehicleId: null,
        vehicleCategory: "Visitor",
        ownerName: null,
        departmentOrFlat: null,
        vehicleType: "Car",
        vehicleColor: "White",
        entryTimestamp: entryTime,
        entryCameraId: "CAM-01",
        entryCameraName: "North Entrance Lane 1",
        entrySnapshotUrl: "data:image/jpeg;base64,entrySnapshot",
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
        notes: "Visitor entry",
        createdAt: entryTime,
        updatedAt: entryTime,
      };

      const exitDetection = createMockDetection("HR 26 DA 3322", exitCamera, exitTime);
      const result = processMovementEvent(
        exitDetection,
        exitCamera,
        sampleRegistry,
        sampleBlacklist,
        [existingActiveVisit],
        [existingActiveVisit],
        sampleFeeConfig,
      );

      expect(result.updatedVisit).toBeDefined();
      expect(result.updatedVisit?.status).toBe("COMPLETED");
      expect(result.updatedVisit?.exitCameraId).toBe(exitCamera.cameraId);
      expect(result.updatedVisit?.exitTimestamp).toBe(exitTime);
      expect(result.updatedVisit?.durationMinutes).toBe(105);
      expect(result.updatedVisit?.durationFormatted).toBe("1h 45m");
      expect(result.updatedVisit?.parkingCharge).toBe(80);
      expect(result.barrierAction).toBe("OPEN");
    });
  });

  // =========================================================================
  // 4. Directional Resolution & Bidirectional Cameras
  // =========================================================================
  describe("4. Directional Handling & Bidirectional Cameras", () => {
    it("treats Bidirectional camera detection as Entry when vehicle is not currently inside", () => {
      const detection = createMockDetection("KA 05 MN 5544", bidirectionalCamera);
      const result = processMovementEvent(
        detection,
        bidirectionalCamera,
        sampleRegistry,
        sampleBlacklist,
        [], // no active visits inside
        [],
        sampleFeeConfig,
      );

      expect(result.newVisit).toBeDefined();
      expect(result.newVisit?.status).toBe("ACTIVE");
      expect(result.newVisit?.entryCameraId).toBe(bidirectionalCamera.cameraId);
    });

    it("treats Bidirectional camera detection as Exit when vehicle already has an active visit", () => {
      const entryTime = "2026-11-30T09:00:00.000Z";
      const exitTime = "2026-11-30T10:30:00.000Z";

      const activeDeliveryVisit: VehicleMovementRecord = {
        id: "VISIT-DEL-01",
        plateNumber: "KA 05 MN 5544",
        normalizedPlate: "KA 05 MN 5544",
        vehicleId: "VEH-003",
        vehicleCategory: "Delivery",
        ownerName: "Amazon Logistics Courier",
        departmentOrFlat: "Parcel Delivery Wing",
        vehicleType: "Van",
        vehicleColor: "Silver",
        entryTimestamp: entryTime,
        entryCameraId: "CAM-01",
        entryCameraName: "North Entrance Lane 1",
        entrySnapshotUrl: "data:image/jpeg;base64,entrySnapshot",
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
        notes: "Parcel drop",
        createdAt: entryTime,
        updatedAt: entryTime,
      };

      const exitDetection = createMockDetection("KA 05 MN 5544", bidirectionalCamera, exitTime);
      const result = processMovementEvent(
        exitDetection,
        bidirectionalCamera,
        sampleRegistry,
        sampleBlacklist,
        [activeDeliveryVisit],
        [activeDeliveryVisit],
        sampleFeeConfig,
      );

      expect(result.updatedVisit).toBeDefined();
      expect(result.updatedVisit?.status).toBe("COMPLETED");
      expect(result.updatedVisit?.durationFormatted).toBe("1h 30m");
    });
  });

  // =========================================================================
  // 5. Edge Cases: Debouncing & Missing Entry Reconciliation
  // =========================================================================
  describe("5. Edge Cases: Debounce & Missing Entry Reconciliation", () => {
    it("debounces duplicate detections occurring within 45 seconds", () => {
      const now = new Date().toISOString();
      const recentVisit: VehicleMovementRecord = {
        id: "VISIT-REC-01",
        plateNumber: "MH 12 AB 1234",
        normalizedPlate: "MH 12 AB 1234",
        vehicleId: "VEH-001",
        vehicleCategory: "Resident",
        ownerName: "Dr. Rajesh Sharma",
        departmentOrFlat: "Flat 402 - Wing A",
        vehicleType: "Car",
        vehicleColor: "White",
        entryTimestamp: now,
        entryCameraId: "CAM-01",
        entryCameraName: "North Entrance Lane 1",
        entrySnapshotUrl: "data:image/jpeg;base64,snapshot",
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
        notes: "Recent entry",
        createdAt: now,
        updatedAt: now,
      };

      // Second detection 10 seconds later
      const duplicateDetection = createMockDetection(
        "MH 12 AB 1234",
        entryCamera,
        new Date(Date.now() + 10000).toISOString(),
      );

      const result = processMovementEvent(
        duplicateDetection,
        entryCamera,
        sampleRegistry,
        sampleBlacklist,
        [recentVisit],
        [recentVisit],
        sampleFeeConfig,
      );

      expect(result.actionReason).toContain("debounced");
      expect(result.newVisit).toBeUndefined();
      expect(result.updatedVisit).toBeUndefined();
      expect(result.barrierAction).toBe("NONE");
    });

    it("reconciles missing entry when vehicle is detected at Exit with no active visit", () => {
      const now = new Date().toISOString();
      const exitDetection = createMockDetection("WB 02 CD 7788", exitCamera, now);

      const result = processMovementEvent(
        exitDetection,
        exitCamera,
        sampleRegistry,
        sampleBlacklist,
        [], // no active visits
        [],
        sampleFeeConfig,
      );

      expect(result.newVisit).toBeDefined();
      expect(result.newVisit?.status).toBe("COMPLETED");
      expect(result.newVisit?.missingEntry).toBe(true);
      expect(result.newVisit?.exitCameraId).toBe(exitCamera.cameraId);
      expect(result.actionReason).toContain("reconciled missing entry");
    });

    it("flags visits over 4 hours as overstay", () => {
      expect(checkIsOverstay("Visitor", 300, 240)).toBe(true); // 5 hours > 4 hours threshold
      expect(checkIsOverstay("Visitor", 120, 240)).toBe(false); // 2 hours < 4 hours threshold
      expect(checkIsOverstay("Resident", 300, 240)).toBe(false); // Residents not overstay at 5 hours
    });
  });

  // =========================================================================
  // 6. Blacklist Detection & Security Alert Engine
  // =========================================================================
  describe("6. Blacklist Detection & Security Alerts", () => {
    it("triggers an immediate Security Alert and holds the barrier closed on blacklisted plate detection", () => {
      const detection = createMockDetection("MH 12 QX 6077", entryCamera);
      const result = processMovementEvent(
        detection,
        entryCamera,
        sampleRegistry,
        sampleBlacklist,
        [],
        [],
        sampleFeeConfig,
      );

      expect(result.securityAlert).toBeDefined();
      expect(result.securityAlert?.threatLevel).toBe("Critical");
      expect(result.securityAlert?.vehicleNumber).toBe("MH 12 QX 6077");
      expect(result.securityAlert?.status).toBe("UNACKNOWLEDGED");
      expect(result.securityAlert?.barrierActionTaken).toBe("HELD_CLOSED");
      expect(result.barrierAction).toBe("HOLD_CLOSED");
      expect(result.actionReason).toContain("Blacklisted vehicle detected");
    });
  });

  // =========================================================================
  // 7. Barrier Gate Controller (Simulated vs Real Physical Hardware)
  // =========================================================================
  describe("7. Barrier Gate Controller (Simulated vs Real Hardware)", () => {
    const simulatedGate: BarrierGateState = {
      gateId: "GATE-01-ENTRY",
      name: "North Entrance Barrier (Lane 1)",
      cameraId: "CAM-01",
      direction: "Entry",
      status: "CLOSED",
      mode: "AUTOMATIC",
      isRealHardware: false, // Simulated
      hardwareConfirmed: true,
      lastAction: "System start",
      lastActionBy: "SYSTEM",
      lastActionAt: new Date().toISOString(),
    };

    const physicalHardwareGate: BarrierGateState = {
      gateId: "GATE-04-COMMERCIAL",
      name: "Logistics Yard Freight Barrier",
      cameraId: "CAM-04",
      direction: "Entry",
      status: "CLOSED",
      mode: "MANUAL",
      isRealHardware: true, // Physical hardware controller integration
      hardwareConfirmed: true,
      lastAction: "System start",
      lastActionBy: "SYSTEM",
      lastActionAt: new Date().toISOString(),
    };

    it("allows simulated barrier gate commands without PIN authorization", () => {
      const result = executeGateCommand(simulatedGate, {
        gateId: simulatedGate.gateId,
        action: "OPEN",
        operatorId: "OP-01",
        operatorName: "Security Operator",
      });

      expect(result.success).toBe(true);
      expect(result.gate.status).toBe("OPEN");
      expect(result.auditLog.action).toBe("gate_command");
    });

    it("rejects physical hardware commands when authorization PIN is missing or invalid", () => {
      expect(() => {
        executeGateCommand(physicalHardwareGate, {
          gateId: physicalHardwareGate.gateId,
          action: "OPEN",
          operatorId: "OP-01",
          operatorName: "Security Operator",
          // Omitted PIN
        });
      }).toThrow(/requires authorized PIN confirmation/i);

      expect(() => {
        executeGateCommand(physicalHardwareGate, {
          gateId: physicalHardwareGate.gateId,
          action: "OPEN",
          operatorId: "OP-01",
          operatorName: "Security Operator",
          authorizationPin: "0000", // Wrong PIN
        });
      }).toThrow(/requires authorized PIN confirmation/i);
    });

    it("accepts physical hardware commands when valid supervisor PIN (9944) is supplied", () => {
      const result = executeGateCommand(physicalHardwareGate, {
        gateId: physicalHardwareGate.gateId,
        action: "OPEN",
        operatorId: "OP-01",
        operatorName: "Shift Supervisor",
        authorizationPin: "9944",
        reason: "Freight carrier authorized delivery",
      });

      expect(result.success).toBe(true);
      expect(result.gate.status).toBe("OPEN");
      expect(result.auditLog.details["isRealHardware"]).toBe(true);
      expect(result.auditLog.details["action"]).toBe("OPEN");
    });

    it("toggles gate operational mode between AUTOMATIC and MANUAL with audit logging", () => {
      const result = toggleGateOperationalMode(simulatedGate, "MANUAL", "Operator A");
      expect(result.gate.mode).toBe("MANUAL");
      expect(result.auditLog.summary).toContain("operational mode to MANUAL");
    });
  });
});
