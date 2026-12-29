// ============================================================================
// Enterprise Security Intelligence Platform — Phase 10 QA Validation Suite
// Covers ALL 25 Mandatory Functional & Edge-Case Scenarios (Section 37),
// Performance & Scalability Benchmarks (Section 38), Security / RBAC / PII /
// Cryptographic Audit Integrity, CMS Security, Service Worker & SQL Migrations.
// ============================================================================

import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import { auditService } from "@/lib/anpr/audit-service";
import {
  addVideoBookmark,
  attachCmsMediaToIncident,
  registerCmsMediaEvidence,
  resolveProtectedMediaPlayback,
} from "@/lib/anpr/cms-media-service";
import {
  computeTieredOperationalAnalytics,
  ENTERPRISE_REPORT_CATALOG,
  generateEnterpriseReport,
} from "@/lib/anpr/enterprise-reports-engine";
import type { ManufacturingFacility } from "@/lib/anpr/facility-types";
import {
  createManagedIncident,
  evaluateIncidentSla,
  updateManagedIncidentWithLock,
} from "@/lib/anpr/incident-workflow-engine";
import { normalizeIndianPlateNumber } from "@/lib/anpr/indian-plate-normalizer";
import {
  buildRelationshipCorrelationGraph,
  runUnifiedIntelligenceSearch,
} from "@/lib/anpr/intelligence-search-engine";
import {
  buildBulkImportErrorCsv,
  DEFAULT_ORG_ID,
  evaluateVehicleAccessPermission,
  parseBulkEmployeeImport,
  parseBulkVehicleImport,
  recordVehicleAssociationChange,
  toEnterpriseVehicleClass,
} from "@/lib/anpr/master-data-engine";
import type { EmployeeMasterRecord, VehicleAccessPermission } from "@/lib/anpr/master-data-types";
import {
  DEFAULT_ANOMALY_RULES,
  evaluateAttributeMismatches,
  evaluateOperationalAnomalies,
  markAlertAsFalsePositive,
  mergeDeduplicatedAlert,
  type SiteCoordinates,
} from "@/lib/anpr/mismatch-anomaly-engine";
import { computeParkingFee, processMovementEvent } from "@/lib/anpr/movement-engine";
import { OfflineSyncEngine } from "@/lib/anpr/offline-sync-engine";
import {
  DEFAULT_PARKING_FEE_CONFIG,
  type VehicleMovementRecord,
  type VehicleRecord,
} from "@/lib/anpr/registry-types";
import type { CameraRecord } from "@/lib/anpr/types";
import {
  buildVehicleMonthlyCalendar,
  computeSummedDailyDwellByDate,
  computeVehicle360Profile,
} from "@/lib/anpr/vehicle-intelligence-engine";
import { EMPTY_KYC, type VisitorRecord } from "@/lib/anpr/visitor-engine";
import {
  allocateDecoupledParkingSlot,
  buildApprovalWorkflow,
  computeVisitor360Profile,
  computeVisitorQueueMetrics,
  decideApprovalStep,
  evaluateVisitorGateCheckIn,
  handleDecoupledCheckoutOrVehicleExit,
  maskEmail,
  maskPhone,
  type ParkingSlotRecord,
  type VisitorAppointmentRecord,
} from "@/lib/anpr/visitor-lifecycle-engine";
import { signProtectedMediaToken, verifyProtectedMediaToken } from "@/lib/cms-server";

function makeCamera(
  id: string,
  name: string,
  direction: CameraRecord["direction"],
  location = "Plant Alpha",
): CameraRecord {
  return {
    id,
    cameraId: id,
    name,
    location,
    zone: "Perimeter",
    ipAddress: "10.0.0.10",
    streamType: "hls",
    streamUrl: `https://stream.internal/${id}.m3u8`,
    resolution: "1920x1080",
    fps: 25,
    direction,
    status: "ONLINE",
    enabled: true,
    installationDate: "2026-01-01",
    lastHeartbeat: "2026-11-30T10:00:00.000Z",
    description: name,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeDetection(
  overrides: Partial<DetectionRecord> & { id: string; plateNumber: string },
): DetectionRecord {
  const ts = overrides.detectionTimestamp ?? "2026-11-30T09:00:00.000Z";
  return {
    cameraId: "CAM-01",
    cameraName: "Main Entry Gate",
    cameraLocation: "Plant Alpha",
    zone: "Perimeter",
    rawOcrText: overrides.plateNumber,
    confidence: 95,
    confidenceTier: "high",
    formatType: "standard",
    vehicleType: "Car",
    vehicleColor: "White",
    vehicleSnapshotUrl: "https://media.internal/veh.jpg",
    plateSnapshotUrl: "https://media.internal/plate.jpg",
    detectionTimestamp: ts,
    verificationStatus: "verified",
    processingStatus: "completed",
    source: "real_ai",
    vehicleBBox: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
    plateBBox: { x: 0.2, y: 0.4, width: 0.2, height: 0.08 },
    isDuplicateSuppressed: false,
    auditTrail: [],
    createdAt: ts,
    updatedAt: ts,
    ...overrides,
  };
}

function makeVehicle(
  overrides: Partial<VehicleRecord> & { id: string; registrationNumber: string },
): VehicleRecord {
  return {
    normalizedPlate: overrides.registrationNumber,
    ownerName: "Aarav Menon",
    contactNumber: "+91 98401 11223",
    departmentOrFlat: "Engineering",
    vehicleType: "Car",
    vehicleColor: "White",
    vehicleCategory: "Employee",
    registrationDate: "2026-01-01",
    status: "Active",
    notes: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeFacility(id: string, name: string, cameraId: string): ManufacturingFacility {
  return {
    id,
    facilityId: id,
    name,
    companyName: name,
    category: "Manufacturing Facility",
    description: name,
    status: "ACTIVE",
    contactName: "Site Ops",
    contactEmail: "ops@example.com",
    contactPhone: "+91 90000 00000",
    country: "India",
    state: "Tamil Nadu",
    city: "Chennai",
    address: "Industrial Estate",
    latitude: 13.08,
    longitude: 80.27,
    locationType: "Both",
    locations: [],
    videoSources: [
      {
        id: `VS-${cameraId}`,
        sourceId: `VS-${cameraId}`,
        cameraId,
        category: "ANPR Cameras",
        locationId: id,
        sourceLocation: name,
        recordingStatus: "Recording",
        monitoringStatus: "Active",
      },
    ],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeAppointment(
  overrides: Partial<VisitorAppointmentRecord> = {},
): VisitorAppointmentRecord {
  const now = "2026-11-30T09:00:00.000Z";
  return {
    id: "APT-1",
    visitorId: "VIS-1",
    visitorName: "Priya Nair",
    phone: "+91 98765 43210",
    email: "priya.nair@acme.example",
    organization: "Acme Audits",
    purpose: "Annual ISO Safety Inspection",
    hostEmployee: "Dr. Karthik",
    visitingDepartment: "Operations",
    locationId: "FAC-A",
    locationName: "Plant Alpha",
    appointmentType: "scheduled",
    groupId: null,
    recurrenceRule: null,
    expectedArrival: "2026-11-30T10:00:00.000Z",
    expectedDeparture: "2026-11-30T14:00:00.000Z",
    vehicleNumber: "TN 09 AB 1234",
    parkingRequired: true,
    idProofType: "Aadhaar (Last 4)",
    idVerificationStatus: "verified",
    emergencyContact: "+91 90000 11111",
    consentAcknowledged: true,
    consentAt: now,
    passCode: "PASS-2026-001",
    passExpiresAt: "2026-11-30T18:00:00.000Z",
    passRevokedAt: null,
    passRevocationReason: null,
    lifecycleStage: "approved",
    approvals: [],
    arrivedAt: null,
    verifiedAt: null,
    checkInAt: null,
    checkOutAt: null,
    cancelledReason: null,
    rescheduledFromId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("Phase 10 QA Validation — All 25 Mandatory Edge-Case Scenarios (Section 37)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("TC-01: Same vehicle enters multiple times in one day — sums valid dwell intervals, never lastExit - firstEntry", () => {
    // Visit 1: 09:00–11:00 IST (120 min), Visit 2: 14:00–16:00 IST (120 min) => Sum = 240 min (NOT 420 min!)
    const visits: VehicleMovementRecord[] = [
      {
        id: "M-1",
        plateNumber: "TN 09 CK 1482",
        normalizedPlate: "TN 09 CK 1482",
        vehicleId: "V1",
        vehicleCategory: "Employee",
        ownerName: "Aarav",
        departmentOrFlat: "Eng",
        vehicleType: "Car",
        vehicleColor: "White",
        entryTimestamp: "2026-11-30T03:30:00.000Z", // 09:00 IST
        entryCameraId: "CAM-01",
        entryCameraName: "North Entry",
        entrySnapshotUrl: "",
        exitTimestamp: "2026-11-30T05:30:00.000Z", // 11:00 IST
        exitCameraId: "CAM-02",
        exitCameraName: "North Exit",
        exitSnapshotUrl: null,
        durationMinutes: 120,
        durationFormatted: "2h",
        status: "COMPLETED",
        parkingCharge: 0,
        isOverstay: false,
        missingEntry: false,
        barrierAction: "ALLOWED",
        notes: "",
        createdAt: "2026-11-30T03:30:00.000Z",
        updatedAt: "2026-11-30T05:30:00.000Z",
      },
      {
        id: "M-2",
        plateNumber: "TN 09 CK 1482",
        normalizedPlate: "TN 09 CK 1482",
        vehicleId: "V1",
        vehicleCategory: "Employee",
        ownerName: "Aarav",
        departmentOrFlat: "Eng",
        vehicleType: "Car",
        vehicleColor: "White",
        entryTimestamp: "2026-11-30T08:30:00.000Z", // 14:00 IST
        entryCameraId: "CAM-01",
        entryCameraName: "North Entry",
        entrySnapshotUrl: "",
        exitTimestamp: "2026-11-30T10:30:00.000Z", // 16:00 IST
        exitCameraId: "CAM-02",
        exitCameraName: "North Exit",
        exitSnapshotUrl: null,
        durationMinutes: 120,
        durationFormatted: "2h",
        status: "COMPLETED",
        parkingCharge: 0,
        isOverstay: false,
        missingEntry: false,
        barrierAction: "ALLOWED",
        notes: "",
        createdAt: "2026-11-30T08:30:00.000Z",
        updatedAt: "2026-11-30T10:30:00.000Z",
      },
    ];

    const dwellByDate = computeSummedDailyDwellByDate(visits, "Asia/Kolkata");
    expect(dwellByDate.get("2026-11-30")?.minutes).toBe(240);

    const profile = computeVehicle360Profile({
      plateNumber: "TN 09 CK 1482",
      vehicles: [makeVehicle({ id: "V1", registrationNumber: "TN 09 CK 1482" })],
      visits,
      detections: [],
      blacklist: [],
      alerts: [],
      incidents: [],
      cameras: [
        makeCamera("CAM-01", "North Entry", "Entry"),
        makeCamera("CAM-02", "North Exit", "Exit"),
      ],
      timeZone: "Asia/Kolkata",
      nowMs: new Date("2026-11-30T12:00:00.000Z").getTime(),
    });
    expect(profile.totalVisits).toBe(2);
    expect(profile.totalTimeOnPremisesMinutes).toBe(240);

    const cal = buildVehicleMonthlyCalendar({
      year: 2026,
      monthIndex0: 10, // November
      movementRows: profile.movementHistory,
      dailyDwell: dwellByDate,
      outageWindows: [],
      timeZone: "Asia/Kolkata",
    });
    const nov30 = cal.find((d) => d.date === "2026-11-30");
    expect(nov30?.kind).toBe("multiple_visits");
    expect(nov30?.summedDwellMinutes).toBe(240);
  });

  it("TC-02: Vehicle enters today and exits tomorrow — overnight splitting and multi-day fee calculation", () => {
    const camIn = makeCamera("CAM-01", "Main Entry", "Entry");
    const camOut = makeCamera("CAM-02", "Main Exit", "Exit");
    const entryDet = makeDetection({
      id: "D-OV1",
      plateNumber: "MH 12 OV 1001",
      cameraId: "CAM-01",
      detectionTimestamp: "2026-11-30T16:30:00.000Z", // 22:00 IST Nov 30
    });
    const inRes = processMovementEvent(entryDet, camIn, [], [], [], [], DEFAULT_PARKING_FEE_CONFIG);
    expect(inRes.newVisit?.status).toBe("ACTIVE");

    const exitDet = makeDetection({
      id: "D-OV2",
      plateNumber: "MH 12 OV 1001",
      cameraId: "CAM-02",
      detectionTimestamp: "2026-12-01T02:30:00.000Z", // 08:00 IST Dec 1 (10h total: 2h Day1 + 8h Day2)
    });
    const outRes = processMovementEvent(
      exitDet,
      camOut,
      [],
      [],
      [inRes.newVisit!],
      [inRes.newVisit!],
      DEFAULT_PARKING_FEE_CONFIG,
    );
    expect(outRes.updatedVisit?.status).toBe("COMPLETED");
    expect(outRes.updatedVisit?.isOvernight).toBe(true);
    expect(outRes.updatedVisit?.durationMinutes).toBe(600);

    const split = computeSummedDailyDwellByDate([outRes.updatedVisit!], "Asia/Kolkata");
    expect(split.get("2026-11-30")?.minutes).toBe(120);
    expect(split.get("2026-12-01")?.minutes).toBe(480);

    // Multi-day fee (>24h): 36 hours (2160 mins) should exceed single-day cap (300)
    const multiDayFee = computeParkingFee("Visitor", 2160, {
      gracePeriodMinutes: 20,
      hourlyRate: 40,
      maxDailyRate: 300,
      freeCategories: ["Employee", "Resident", "VIP"],
    });
    expect(multiDayFee).toBe(600);
  });

  it("TC-03: Vehicle exits through a different gate — accurately links cross-gate movement", () => {
    const northIn = makeCamera("CAM-N", "North Entry Gate", "Entry");
    const southOut = makeCamera("CAM-S", "South Exit Gate", "Exit");
    const d1 = makeDetection({
      id: "D-X1",
      plateNumber: "KA 01 CG 5555",
      cameraId: "CAM-N",
      detectionTimestamp: "2026-11-30T09:00:00.000Z",
    });
    const d2 = makeDetection({
      id: "D-X2",
      plateNumber: "KA 01 CG 5555",
      cameraId: "CAM-S",
      detectionTimestamp: "2026-11-30T10:30:00.000Z",
    });

    const r1 = processMovementEvent(d1, northIn, [], [], [], [], DEFAULT_PARKING_FEE_CONFIG);
    const r2 = processMovementEvent(
      d2,
      southOut,
      [],
      [],
      [r1.newVisit!],
      [r1.newVisit!],
      DEFAULT_PARKING_FEE_CONFIG,
    );

    expect(r2.updatedVisit?.entryCameraId).toBe("CAM-N");
    expect(r2.updatedVisit?.exitCameraId).toBe("CAM-S");
    expect(r2.updatedVisit?.durationMinutes).toBe(90);
    expect(r2.updatedVisit?.status).toBe("COMPLETED");
  });

  it("TC-04: Duplicate ANPR detections — deduplicates alerts and avoids inflating counts", () => {
    const reg = makeVehicle({
      id: "V-DUP",
      registrationNumber: "DL 04 DP 7777",
      vehicleType: "Car",
    });
    const det1 = makeDetection({
      id: "DD-1",
      plateNumber: "DL 04 DP 7777",
      vehicleType: "Truck",
      detectionTimestamp: "2026-11-30T10:00:00.000Z",
    });
    const det2 = makeDetection({
      id: "DD-2",
      plateNumber: "DL 04 DP 7777",
      vehicleType: "Truck",
      detectionTimestamp: "2026-11-30T10:00:05.000Z",
    });

    const a1 = evaluateAttributeMismatches({
      detection: det1,
      registeredVehicle: reg,
      historicalDetections: [],
    });
    const a2 = evaluateAttributeMismatches({
      detection: det2,
      registeredVehicle: reg,
      historicalDetections: [det1],
    });

    let list = mergeDeduplicatedAlert([], a1[0]!);
    list = mergeDeduplicatedAlert(list, a2[0]!);
    expect(list).toHaveLength(1);
    expect(list[0]?.occurrenceCount).toBe(2);
  });

  it("TC-05: Missing entry or missing exit — labels Unresolved instead of fabricating timestamps", () => {
    const camIn = makeCamera("CAM-01", "North Entry", "Entry");
    const camOut = makeCamera("CAM-02", "North Exit", "Exit");

    // Case A: Exit without prior entry
    const orphanExit = makeDetection({
      id: "D-ME",
      plateNumber: "KA 03 ME 2026",
      cameraId: "CAM-02",
      detectionTimestamp: "2026-11-30T12:00:00.000Z",
    });
    const meRes = processMovementEvent(
      orphanExit,
      camOut,
      [],
      [],
      [],
      [],
      DEFAULT_PARKING_FEE_CONFIG,
    );
    expect(meRes.newVisit?.missingEntry).toBe(true);
    expect(meRes.newVisit?.sessionStatus).toBe("UNRESOLVED_MISSING_ENTRY");
    expect(meRes.newVisit?.durationMinutes).toBeNull();

    // Case B: Repeated entry without prior exit
    const entry1 = makeDetection({
      id: "D-RE1",
      plateNumber: "KA 03 RE 2026",
      cameraId: "CAM-01",
      detectionTimestamp: "2026-11-30T08:00:00.000Z",
    });
    const r1 = processMovementEvent(entry1, camIn, [], [], [], [], DEFAULT_PARKING_FEE_CONFIG);
    const entry2 = makeDetection({
      id: "D-RE2",
      plateNumber: "KA 03 RE 2026",
      cameraId: "CAM-01",
      detectionTimestamp: "2026-11-30T11:00:00.000Z",
    });
    const r2 = processMovementEvent(
      entry2,
      camIn,
      [],
      [],
      [r1.newVisit!],
      [r1.newVisit!],
      DEFAULT_PARKING_FEE_CONFIG,
    );

    expect(r2.updatedVisit?.missingExit).toBe(true);
    expect(r2.updatedVisit?.exitTimestamp).toBeNull();
    expect(r2.updatedVisit?.sessionStatus).toBe("UNRESOLVED_MISSING_EXIT");
    expect(r2.newVisit?.status).toBe("ACTIVE");
    expect(r2.securityAlert).not.toBeNull();
  });

  it("TC-06: Same plate appears on different vehicle types — flags Critical vehicle_type_mismatch with non-accusatory notice", () => {
    const reg = makeVehicle({
      id: "V-6",
      registrationNumber: "TN 01 AA 1111",
      vehicleType: "Car",
      vehicleColor: "White",
    });
    const det = makeDetection({
      id: "D-6",
      plateNumber: "TN 01 AA 1111",
      vehicleType: "Truck",
      vehicleColor: "White",
      confidence: 94,
    });
    const alerts = evaluateAttributeMismatches({
      detection: det,
      registeredVehicle: reg,
      historicalDetections: [],
    });
    const typeAlert = alerts.find((a) => a.alertType === "vehicle_type_mismatch");
    expect(typeAlert).toBeDefined();
    expect(typeAlert?.severity).toBe("Critical");
    expect(typeAlert?.expectedAttributes["vehicleType"]).toBe("Car");
    expect(typeAlert?.observedAttributes["vehicleType"]).toBe("Truck");
    expect(typeAlert?.verificationNotice).toContain("Not proof of criminal activity");
  });

  it("TC-07: Vehicle colour changes due to lighting — suppresses confusable low-lux White/Silver noise but flags daylight White->Red", () => {
    const reg = makeVehicle({
      id: "V-7",
      registrationNumber: "MH 02 CL 2222",
      vehicleType: "Car",
      vehicleColor: "White",
    });
    const nightSilver = makeDetection({
      id: "D-7N",
      plateNumber: "MH 02 CL 2222",
      vehicleType: "Car",
      vehicleColor: "Silver",
      confidence: 92,
    });
    const nightAlerts = evaluateAttributeMismatches({
      detection: nightSilver,
      registeredVehicle: reg,
      historicalDetections: [],
      lightingCondition: "low_lux",
    });
    expect(nightAlerts.filter((a) => a.alertType === "vehicle_color_mismatch")).toHaveLength(0);

    const dayRed = makeDetection({
      id: "D-7D",
      plateNumber: "MH 02 CL 2222",
      vehicleType: "Car",
      vehicleColor: "Red",
      confidence: 92,
    });
    const dayAlerts = evaluateAttributeMismatches({
      detection: dayRed,
      registeredVehicle: reg,
      historicalDetections: [],
      lightingCondition: "daylight",
    });
    expect(dayAlerts.filter((a) => a.alertType === "vehicle_color_mismatch")).toHaveLength(1);

    // Confirmed repaint suppresses future alerts
    const repaintedAlerts = evaluateAttributeMismatches({
      detection: dayRed,
      registeredVehicle: reg,
      historicalDetections: [],
      lightingCondition: "daylight",
      confirmedRepaintColors: ["Red"],
    });
    expect(repaintedAlerts.filter((a) => a.alertType === "vehicle_color_mismatch")).toHaveLength(0);
  });

  it("TC-08: Vehicle registration incorrectly recognized — OCR normalization & repeated low-confidence alert", () => {
    const norm = normalizeIndianPlateNumber("mh12ab1234");
    expect(norm.normalizedPlate).toBe("MH 12 AB 1234");

    const low1 = makeDetection({ id: "LC-1", plateNumber: "TN 09 XX 0001", confidence: 55 });
    const low2 = makeDetection({ id: "LC-2", plateNumber: "TN 09 XX 0001", confidence: 58 });
    const low3 = makeDetection({ id: "LC-3", plateNumber: "TN 09 XX 0001", confidence: 61 });

    const alerts = evaluateAttributeMismatches({
      detection: low3,
      registeredVehicle: null,
      historicalDetections: [low1, low2],
      rules: DEFAULT_ANOMALY_RULES,
    });
    expect(alerts.some((a) => a.alertType === "low_confidence_repeat")).toBe(true);
  });

  it("TC-09 & TC-10: Walk-in visitor without appointment & early arrival warning", () => {
    const walkIn = makeAppointment({
      id: "APT-WALKIN",
      appointmentType: "walk_in",
      lifecycleStage: "pending_approval",
      arrivedAt: "2026-11-30T09:10:00.000Z",
      approvals: buildApprovalWorkflow({
        appointmentId: "APT-WALKIN",
        hostName: "Dr. Karthik",
        requiredStages: ["host", "security"],
      }),
    });
    const blocked = evaluateVisitorGateCheckIn(walkIn, "2026-11-30T09:15:00.000Z");
    expect(blocked.allowed).toBe(false);
    expect(blocked.blockReason).toContain("Pending required approval");

    const metrics = computeVisitorQueueMetrics([walkIn], {
      nowMs: new Date("2026-11-30T09:30:00.000Z").getTime(),
      waitMinutesThreshold: 15,
    });
    expect(metrics.awaitingApprovalCount).toBe(1);
    expect(metrics.waitingAtGateCount).toBe(1);
    expect(metrics.queueAlertTriggered).toBe(true);

    // TC-10: Visitor arrives 90 mins early
    const earlyApt = makeAppointment({ expectedArrival: "2026-11-30T11:00:00.000Z" });
    const earlyRes = evaluateVisitorGateCheckIn(earlyApt, "2026-11-30T09:30:00.000Z");
    expect(earlyRes.allowed).toBe(true);
    expect(earlyRes.earlyArrivalMinutes).toBe(90);
    expect(earlyRes.warning).toContain("before scheduled time");
  });

  it("TC-11: Visitor stays more than 24 hours — multi-day visit supported & overstay detected only past approved departure", () => {
    const multiDay = makeAppointment({
      id: "APT-48H",
      appointmentType: "multi_day",
      lifecycleStage: "checked_in",
      expectedArrival: "2026-11-29T09:00:00.000Z",
      expectedDeparture: "2026-12-01T17:00:00.000Z", // 56h approved stay
      passExpiresAt: "2026-12-01T18:00:00.000Z",
      checkInAt: "2026-11-29T09:05:00.000Z",
    });

    // At 30 hours in (still within approved 56h window) -> NOT overstaying
    const midStay = computeVisitorQueueMetrics([multiDay], {
      nowMs: new Date("2026-11-30T15:00:00.000Z").getTime(),
    });
    expect(midStay.currentlyInsideCount).toBe(1);
    expect(midStay.overstayingCount).toBe(0);

    // Past expectedDeparture -> flagged as overstaying
    const lateStay = computeVisitorQueueMetrics([multiDay], {
      nowMs: new Date("2026-12-01T19:00:00.000Z").getTime(),
    });
    expect(lateStay.overstayingCount).toBe(1);
  });

  it("TC-12: Visitor arrives in unregistered vehicle — classified Unregistered and alerts security", () => {
    expect(toEnterpriseVehicleClass("Unregistered")).toBe("Unregistered");
    const alerts = evaluateOperationalAnomalies({
      plateNumber: "KL 07 ZZ 9090",
      vehicleClass: "Unregistered",
      locationId: "FAC-A",
      locationName: "Plant Alpha",
      gateId: "CAM-01",
      cameraId: "CAM-01",
      cameraName: "Main Entry",
      timestamp: "2026-11-30T10:00:00.000Z",
      snapshotUrl: null,
      blacklist: [],
      permissions: [],
      activeVisits: [],
    });
    expect(alerts.some((a) => a.alertType === "unregistered_vehicle")).toBe(true);
  });

  it("TC-13 & TC-14: Visitor changes vehicle preserving history; multiple visitors in one vehicle share single parking slot", () => {
    const step1 = recordVehicleAssociationChange([], {
      organizationId: DEFAULT_ORG_ID,
      vehicleId: "VEH-OLD",
      normalizedPlate: "TN09AA1111",
      subjectType: "visitor",
      subjectId: "VIS-1",
      subjectName: "Priya Nair",
      associationRole: "primary_driver",
      validUntil: null,
      changeReason: "Initial registration",
      actorName: "Guard",
      replaceExistingForRole: true,
    });
    const step2 = recordVehicleAssociationChange(step1.next, {
      organizationId: DEFAULT_ORG_ID,
      vehicleId: "VEH-NEW",
      normalizedPlate: "TN09AA1111",
      subjectType: "visitor",
      subjectId: "VIS-2",
      subjectName: "Rohan Das",
      associationRole: "primary_driver",
      validUntil: null,
      changeReason: "Changed driver",
      actorName: "Guard",
      replaceExistingForRole: true,
    });
    expect(step2.next).toHaveLength(2);
    expect(step2.next.filter((x) => !x.isActive && x.revokedAt !== null)).toHaveLength(1);
    expect(step2.next.filter((x) => x.isActive)).toHaveLength(1);

    // TC-14: Two visitors arrive in one vehicle -> single parking slot reused
    const slots: ParkingSlotRecord[] = [
      {
        id: "S1",
        locationId: "FAC-A",
        zoneName: "Visitor Bay",
        slotCode: "V-01",
        slotType: "visitor",
        status: "available",
        reservedFor: null,
      },
      {
        id: "S2",
        locationId: "FAC-A",
        zoneName: "Visitor Bay",
        slotCode: "V-02",
        slotType: "visitor",
        status: "available",
        reservedFor: null,
      },
    ];
    const p1 = allocateDecoupledParkingSlot({
      slots,
      sessions: [],
      locationId: "FAC-A",
      plateNumber: "TN 09 GP 4444",
      visitorId: "VIS-1",
      visitorName: "Visitor One",
    });
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;

    const p2 = allocateDecoupledParkingSlot({
      slots: p1.slots,
      sessions: p1.sessions,
      locationId: "FAC-A",
      plateNumber: "TN 09 GP 4444",
      visitorId: "VIS-2",
      visitorName: "Visitor Two",
    });
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;
    expect(p2.allocated.slotCode).toBe("V-01");
    expect(p2.slots.filter((s) => s.status === "occupied")).toHaveLength(1);
  });

  it("TC-15: Visitor checks out without vehicle exiting — parking slot stays occupied until vehicle actually exits", () => {
    const slots: ParkingSlotRecord[] = [
      {
        id: "S1",
        locationId: "FAC-A",
        zoneName: "Visitor Bay",
        slotCode: "V-01",
        slotType: "visitor",
        status: "available",
        reservedFor: null,
      },
    ];
    const alloc = allocateDecoupledParkingSlot({
      slots,
      sessions: [],
      locationId: "FAC-A",
      plateNumber: "KA 05 DC 8888",
      visitorId: "VIS-15",
      visitorName: "Neha Rao",
    });
    expect(alloc.ok).toBe(true);
    if (!alloc.ok) return;

    // Visitor checks out on foot while vehicle is still inside
    const checkout = handleDecoupledCheckoutOrVehicleExit({
      trigger: "visitor_checkout",
      plateNumber: "KA 05 DC 8888",
      vehicleStillInside: true,
      slots: alloc.slots,
      sessions: alloc.sessions,
    });
    expect(checkout.slotReleased).toBe(false);
    expect(checkout.slots[0]?.status).toBe("occupied");
    expect(checkout.notice).toContain("remains occupied");

    // Later, vehicle exits via ANPR gate -> slot is cleanly released
    const exit = handleDecoupledCheckoutOrVehicleExit({
      trigger: "vehicle_exit",
      plateNumber: "KA 05 DC 8888",
      slots: checkout.slots,
      sessions: checkout.sessions,
    });
    expect(exit.slotReleased).toBe(true);
    expect(exit.slots[0]?.status).toBe("available");
  });

  it("TC-16: Camera goes offline during vehicle movement — calendar marks monitoring_unavailable, NEVER false absence", () => {
    const cal = buildVehicleMonthlyCalendar({
      year: 2026,
      monthIndex0: 10, // November
      movementRows: [],
      dailyDwell: new Map(),
      outageWindows: [
        {
          cameraId: "CAM-01",
          startedAt: "2026-11-18T06:00:00.000Z",
          endedAt: "2026-11-18T18:00:00.000Z",
        },
      ],
      expectedWeekdays: [1, 2, 3, 4, 5],
      timeZone: "Asia/Kolkata",
    });
    const nov18 = cal.find((d) => d.date === "2026-11-18");
    expect(nov18?.kind).toBe("monitoring_unavailable");
    expect(nov18?.monitoringUnavailable).toBe(true);
    expect(nov18?.scheduleDeviation).toBe(false);
  });

  it("TC-17 & TC-18: Mobile offline capture, duplicate-submit prevention & idempotent sync on reconnect", async () => {
    const engine = new OfflineSyncEngine();
    engine.clearAll();

    const first = await engine.enqueueEvent({
      kind: "gate_vehicle_entry",
      idempotencyKey: "idem-tc17-001",
      payload: { plateNumber: "TN 09 OF 1234" },
    });
    const dup = await engine.enqueueEvent({
      kind: "gate_vehicle_entry",
      idempotencyKey: "idem-tc17-001",
      payload: { plateNumber: "TN 09 OF 1234" },
    });
    expect(first.enqueued).toBe(true);
    expect(dup.enqueued).toBe(false);
    expect(engine.getPendingCount()).toBe(1);

    // Offline -> stays safely queued
    const offlineAttempt = await engine.syncAll(async () => ({ ok: true }), false);
    expect(offlineAttempt.applied).toBe(0);
    expect(offlineAttempt.remaining).toBe(1);

    // Reconnected -> idempotent sync succeeds and drains queue
    const delivered: string[] = [];
    const onlineResult = await engine.syncAll(async (item) => {
      delivered.push(item.idempotencyKey);
      return { ok: true };
    }, true);
    expect(onlineResult.applied).toBe(1);
    expect(onlineResult.remaining).toBe(0);
    expect(delivered).toEqual(["idem-tc17-001"]);
  });

  it("TC-19: Duplicate registration attempted — bulk CSV detects DB & in-file duplicates and produces error CSV", () => {
    const existing = [makeVehicle({ id: "V-EX", registrationNumber: "MH 12 AB 1234" })];
    const csv = [
      "plate_number,vehicle_class,vehicle_type,vehicle_color,make,model,owner_name,contact,department",
      "MH 12 AB 1234,Employee,Car,White,Honda,City,Dup Existing,+919800000001,Ops",
      "KA 01 ZZ 9999,Contractor,Van,Silver,Tata,Ace,Fresh Owner,+919800000002,Maint",
      "KA 01 ZZ 9999,Contractor,Van,Silver,Tata,Ace,Dup In File,+919800000003,Maint",
      ",Visitor,Car,Black,Maruti,Swift,Missing Plate,+919800000004,Guest",
    ].join("\n");

    const res = parseBulkVehicleImport(csv, existing);
    expect(res.validRecords).toHaveLength(1);
    expect(res.duplicateRows).toHaveLength(2);
    expect(res.errors.length).toBeGreaterThanOrEqual(1);
    const errCsv = buildBulkImportErrorCsv(res);
    expect(errCsv).toContain("MH 12 AB 1234");
  });

  it("TC-20: Unauthorized user attempts cross-client access — global search enforces strict tenant & role isolation", () => {
    const facA = makeFacility("FAC-A", "Client Alpha Plant", "CAM-A1");
    const facB = makeFacility("FAC-B", "Client Beta Plant", "CAM-B1");

    const secretVisitor: VisitorRecord = {
      id: "V-SEC",
      name: "Client Secret Visitor",
      phone: "+91 99999 88888",
      company: "Client Beta",
      purpose: "Audit",
      host: "Boss",
      vehicleNumber: "",
      facilityId: "FAC-B",
      status: "inside",
      expectedAt: "2026-11-30T09:00:00.000Z",
      checkInAt: "2026-11-30T09:00:00.000Z",
      checkOutAt: null,
      deniedReason: "",
      kyc: EMPTY_KYC,
      createdAt: "2026-11-30T09:00:00.000Z",
    };

    const emp: EmployeeMasterRecord = {
      id: "EMP-1",
      organizationId: DEFAULT_ORG_ID,
      companyId: null,
      employeeCode: "CLIENT-001",
      fullName: "Client Beta Manager",
      email: "m@beta.example",
      phone: "+91 90000 00000",
      department: "Ops",
      designation: "Mgr",
      locationId: "FAC-B",
      canApproveVisitors: true,
      status: "ACTIVE",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const clientResults = runUnifiedIntelligenceSearch(
      {
        term: "Client",
        role: "client",
        allowedFacilityIds: ["FAC-A"],
      },
      {
        vehicles: [],
        visits: [],
        visitors: [secretVisitor],
        registrations: [],
        employees: [emp],
        companies: [],
        incidents: [],
        facilities: [facA, facB],
        cameras: [
          makeCamera("CAM-A1", "Client Alpha Cam", "Entry", "Client Alpha Plant"),
          makeCamera("CAM-B1", "Client Beta Cam", "Entry", "Client Beta Plant"),
        ],
      },
    );

    expect(clientResults.byCategory.location.map((l) => l.id)).toEqual(["FAC-A"]);
    expect(clientResults.byCategory.visitor).toHaveLength(0);
    expect(clientResults.byCategory.employee).toHaveLength(0);
    expect(clientResults.byCategory.company).toHaveLength(0);
    expect(clientResults.byCategory.pass).toHaveLength(0);
  });

  it("TC-21: Expired vehicle authorization is detected — permission evaluator & operational anomaly alert", () => {
    const perms: VehicleAccessPermission[] = [
      {
        id: "PERM-1",
        organizationId: DEFAULT_ORG_ID,
        vehicleId: "V-EXP",
        normalizedPlate: "DL01EX9999",
        locationId: "FAC-A",
        allowedGateIds: ["CAM-01"],
        allowedDays: [1, 2, 3, 4, 5, 6, 7],
        allowedStartTime: "06:00",
        allowedEndTime: "22:00",
        validFrom: "2026-01-01T00:00:00.000Z",
        validUntil: "2026-10-01T00:00:00.000Z", // Expired
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ];
    const evalRes = evaluateVehicleAccessPermission({
      plate: "DL 01 EX 9999",
      locationId: "FAC-A",
      gateId: "CAM-01",
      atIso: "2026-11-30T10:00:00.000Z",
      permissions: perms,
    });
    expect(evalRes.authorized).toBe(false);
    expect(evalRes.reason).toBe("EXPIRED");

    const alerts = evaluateOperationalAnomalies({
      plateNumber: "DL 01 EX 9999",
      vehicleClass: "Employee",
      locationId: "FAC-A",
      locationName: "Plant Alpha",
      gateId: "CAM-01",
      cameraId: "CAM-01",
      cameraName: "Main Entry",
      timestamp: "2026-11-30T10:00:00.000Z",
      snapshotUrl: null,
      blacklist: [],
      permissions: perms,
      activeVisits: [],
    });
    expect(alerts.some((a) => a.alertType === "expired_authorization")).toBe(true);
  });

  it("TC-22: Visitor approval rejected or revoked — mandates reason, revokes pass, blocks gate entry", () => {
    const steps = buildApprovalWorkflow({
      appointmentId: "APT-22",
      hostName: "Host Manager",
      requiredStages: ["host", "security"],
    });
    const apt = makeAppointment({
      id: "APT-22",
      lifecycleStage: "pending_approval",
      approvals: steps,
    });

    // Missing reason rejected
    const noReason = decideApprovalStep(apt, steps[0]!.id, "rejected", "Host Manager", "");
    expect(noReason.ok).toBe(false);

    // Valid rejection revokes pass
    const rejected = decideApprovalStep(
      apt,
      steps[0]!.id,
      "rejected",
      "Host Manager",
      "Meeting cancelled",
    );
    expect(rejected.ok).toBe(true);
    if (!rejected.ok) return;
    expect(rejected.appointment.lifecycleStage).toBe("rejected");
    expect(rejected.appointment.passRevokedAt).not.toBeNull();

    const gateCheck = evaluateVisitorGateCheckIn(rejected.appointment);
    expect(gateCheck.allowed).toBe(false);
    expect(gateCheck.blockReason).toContain("revoked");
  });

  it("TC-23: CMS video unavailable / retention expired / legal-hold preservation", async () => {
    const media = await registerCmsMediaEvidence({
      organizationId: DEFAULT_ORG_ID,
      locationId: "FAC-A",
      plateNumber: "TN 09 CM 2323",
      cameraId: "CAM-01",
      mediaType: "cctv_clip",
      storageProvider: "wordpress_cms",
      storageRef: "wp://private/media/991",
      mimeType: "video/mp4",
      fileSizeBytes: 512000,
      contentForHash: "synthetic-mp4-header-bytes",
      retentionDays: 30,
      createdBy: "SOC Operator",
    });
    expect(media.sha256Hash).toMatch(/^[a-f0-9]{64}$/);

    // CMS unreachable -> honest structured error with hash intact
    const down = await resolveProtectedMediaPlayback({
      media,
      actor: { userId: "u1", userName: "Officer", userRole: "security_supervisor" },
      cmsReachable: false,
    });
    expect(down.available).toBe(false);
    expect(down.reason).toBe("CMS_UNREACHABLE");
    expect(down.sha256Hash).toBe(media.sha256Hash);

    // Retention expired without legal hold
    const expired = await resolveProtectedMediaPlayback({
      media,
      actor: { userId: "u1", userName: "Officer", userRole: "security_supervisor" },
      cmsReachable: true,
      nowIso: new Date(Date.now() + 45 * 86400 * 1000).toISOString(),
    });
    expect(expired.available).toBe(false);
    expect(expired.reason).toBe("RETENTION_EXPIRED");

    // Attach to incident -> automatic legal hold preserves playback past 45 days + bookmarks supported
    const heldList = attachCmsMediaToIncident([media], media.id, "INC-23");
    const bookmarked = addVideoBookmark(heldList, media.id, 14, "Plate entered lane", "Officer");
    expect(bookmarked[0]?.legalHold).toBe(true);
    expect(bookmarked[0]?.bookmarks).toHaveLength(1);

    const heldPlayback = await resolveProtectedMediaPlayback({
      media: bookmarked[0]!,
      actor: { userId: "u1", userName: "Officer", userRole: "security_supervisor" },
      cmsReachable: true,
      nowIso: new Date(Date.now() + 45 * 86400 * 1000).toISOString(),
    });
    expect(heldPlayback.available).toBe(true);
    expect(heldPlayback.signedUrl).toContain("/api/cms-media?");
  });

  it("TC-24: Alert marked as false positive — updates disposition and false-positive trend analytics", () => {
    const reg = makeVehicle({
      id: "V-24",
      registrationNumber: "TN 09 FP 2424",
      vehicleType: "Car",
    });
    const det = makeDetection({
      id: "D-24",
      plateNumber: "TN 09 FP 2424",
      vehicleType: "Truck",
    });
    const [alert] = evaluateAttributeMismatches({
      detection: det,
      registeredVehicle: reg,
      historicalDetections: [],
    });
    expect(alert).toBeDefined();

    const updated = markAlertAsFalsePositive(
      [alert!],
      alert!.id,
      "vehicle_classifier_error",
      "Roof rack confused classifier",
      "Supervisor",
    );
    expect(updated[0]?.status).toBe("false_positive");
    expect(updated[0]?.falsePositiveReason).toBe("vehicle_classifier_error");

    const tiered = computeTieredOperationalAnalytics({
      visits: [],
      cameras: [],
      healthById: {},
      mismatchAlerts: updated,
    });
    expect(tiered.falsePositiveRatePercent).toBe(100);
    expect(tiered.forecastAvailable).toBe(false);
  });

  it("TC-25: Multiple security operators update the same incident — optimistic version lock prevents lost updates & enforces Supervisor closure", () => {
    const inc = createManagedIncident({
      category: "Vehicle Type Mismatch",
      title: "Possible Plate Swap",
      description: "Car plate observed on commercial van",
      locationId: "FAC-A",
      locationName: "Plant Alpha",
      severity: "Critical",
      actorName: "Operator A",
      vehiclePlate: "TN 01 AA 1111",
    });
    expect(inc.version).toBe(1);

    // Operator A saves first (v1 -> v2)
    const opA = updateManagedIncidentWithLock(inc, 1, {
      nextStage: "investigating",
      assignedOfficer: "Operator A",
      actionTaken: "Reviewing CCTV footage",
      actorName: "Operator A",
      actorRole: "security_operator",
    });
    expect(opA.ok).toBe(true);
    if (!opA.ok) return;
    expect(opA.incident.version).toBe(2);

    // Operator B attempts stale save with v1 -> conflict caught cleanly!
    const opB = updateManagedIncidentWithLock(opA.incident, 1, {
      nextStage: "resolved",
      actionTaken: "Cleared at gate",
      actorName: "Operator B",
      actorRole: "security_operator",
    });
    expect(opB.ok).toBe(false);
    if (!opB.ok) {
      expect(opB.conflict).toBe(true);
      expect(opB.latestServerRecord?.version).toBe(2);
    }

    // Resolve (v2 -> v3), then Guard tries to Close Critical -> denied; Supervisor succeeds (v3 -> v4)
    const resolved = updateManagedIncidentWithLock(opA.incident, 2, {
      nextStage: "resolved",
      actionTaken: "Verified legitimate temporary permit",
      actorName: "Operator A",
      actorRole: "security_operator",
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;

    const guardClose = updateManagedIncidentWithLock(resolved.incident, 3, {
      nextStage: "closed",
      actorName: "Operator A",
      actorRole: "security_operator",
    });
    expect(guardClose.ok).toBe(false);

    const supClose = updateManagedIncidentWithLock(resolved.incident, 3, {
      nextStage: "closed",
      actorName: "Chief Supervisor",
      actorRole: "security_supervisor",
    });
    expect(supClose.ok).toBe(true);
    if (supClose.ok) {
      expect(supClose.incident.stage).toBe("closed");
      expect(supClose.incident.closureApprovedBy).toBe("Chief Supervisor");
      expect(evaluateIncidentSla(supClose.incident).statusLabel).toBe("Met / Completed");
    }
  });
});

describe("Phase 10 Enterprise Intelligence, Security, Privacy, Reports & Section 38 Scalability", () => {
  it("detects potential cloned plate via Haversine impossible cross-location travel", () => {
    const chennai: SiteCoordinates = {
      locationId: "FAC-CHN",
      locationName: "Chennai Hub",
      latitude: 13.0827,
      longitude: 80.2707,
    };
    const bengaluru: SiteCoordinates = {
      locationId: "FAC-BLR",
      locationName: "Bengaluru Hub",
      latitude: 12.9716,
      longitude: 77.5946,
    };

    const det1 = makeDetection({
      id: "CL-1",
      plateNumber: "TN 09 CL 9999",
      cameraId: "CAM-CHN",
      detectionTimestamp: "2026-11-30T10:00:00.000Z",
    });
    const det2 = makeDetection({
      id: "CL-2",
      plateNumber: "TN 09 CL 9999",
      cameraId: "CAM-BLR",
      detectionTimestamp: "2026-11-30T10:30:00.000Z",
    });

    const alerts = evaluateAttributeMismatches({
      detection: det2,
      registeredVehicle: null,
      historicalDetections: [det1],
      currentSite: bengaluru,
      previousSiteByCameraId: new Map([
        ["CAM-CHN", chennai],
        ["CAM-BLR", bengaluru],
      ]),
    });
    const clone = alerts.find((a) => a.alertType === "cloned_plate_impossible_travel");
    expect(clone).toBeDefined();
    expect(clone?.severity).toBe("Critical");
  });

  it("enforces FIPS 180-4 SHA-256 hash-chained audit logs, PII masking, anti-bias Visitor 360°, and verified correlation graph", async () => {
    localStorage.clear();
    const rec1 = await auditService.log({
      userId: "u-admin",
      userName: "Admin User",
      userRole: "admin",
      action: "REPORT_EXPORT",
      category: "SECURITY",
      entity: "REPORT",
      entityId: "R-1",
      summary: "Exported compliance report",
    });
    expect(rec1.checksum).toMatch(/^sha256-[a-f0-9]{64}$/);
    expect(() => auditService.delete()).toThrow(/immutable/i);

    expect(maskPhone("+91 98765 43210")).toContain("3210");
    expect(maskPhone("+91 98765 43210")).not.toContain("98765");
    expect(maskEmail("priya.nair@acme.example")).toBe("p***@acme.example");

    const v360 = computeVisitor360Profile({
      visitorPhoneOrName: "Priya Nair",
      legacyVisitors: [],
      appointments: Array.from({ length: 12 }, (_, i) =>
        makeAppointment({
          id: `APT-F${i}`,
          checkInAt: "2026-11-20T09:00:00.000Z",
          checkOutAt: "2026-11-20T10:00:00.000Z",
          lifecycleStage: "closed",
        }),
      ),
      facilityNamesById: new Map([["FAC-A", "Plant Alpha"]]),
    });
    expect(v360.totalVisits).toBe(12);
    expect(v360.objectiveAnalysisNotice.toLowerCase()).toContain("suspicious");

    const graph = buildRelationshipCorrelationGraph("TN 09 AB 1234", {
      vehicles: [makeVehicle({ id: "V1", registrationNumber: "TN 09 AB 1234" })],
      associations: [],
      visitors: [],
      visits: [],
      alerts: [],
      incidents: [],
      evidence: [],
      cameras: [],
    });
    expect(graph.nodes.length).toBeGreaterThanOrEqual(2);
    expect(graph.nonInferenceDisclaimer).toContain("Never infers");
  });

  it("generates all 18 mandatory enterprise reports and verifies HMAC signed CMS playback tokens", () => {
    expect(ENTERPRISE_REPORT_CATALOG).toHaveLength(18);
    for (const item of ENTERPRISE_REPORT_CATALOG) {
      const out = generateEnterpriseReport({
        reportId: item.id,
        startDate: "2026-11-01",
        endDate: "2026-11-30",
        timeZone: "Asia/Kolkata",
        role: "security_operator",
        visits: [],
        vehicles: [],
        visitors: [],
        cameras: [],
        healthById: {},
        facilities: [],
        securityAlerts: [],
        incidents: [],
      });
      expect(out.headers.length).toBeGreaterThan(0);
      expect(out.piiMasked).toBe(true);
    }

    const secret = "unit-test-hmac-secret-key";
    const futureExp = Math.floor(Date.now() / 1000) + 300;
    const token = signProtectedMediaToken("CMS-123", futureExp, secret);
    expect(verifyProtectedMediaToken("CMS-123", futureExp, token, secret)).toBe(true);
    expect(verifyProtectedMediaToken("CMS-123", futureExp - 600, token, secret)).toBe(false);
    expect(verifyProtectedMediaToken("CMS-999", futureExp, token, secret)).toBe(false);
  });

  it("verifies Service Worker sensitive-endpoint exclusions and versioned non-destructive SQL migrations 000–010", () => {
    const swPath = path.resolve(process.cwd(), "public/sw.js");
    const swContent = fs.readFileSync(swPath, "utf8");
    expect(swContent).toContain("rest\\/v1");
    expect(swContent).toContain("auth\\/v1");
    expect(swContent).toContain("storage\\/v1");
    expect(swContent).toContain("mp4");

    const migDir = path.resolve(process.cwd(), "docs/database/migrations");
    const files = fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    expect(files.map((f) => f.slice(0, 3))).toEqual([
      "000",
      "001",
      "002",
      "003",
      "004",
      "005",
      "006",
      "007",
      "008",
      "009",
      "010",
    ]);

    const rlsSql = fs.readFileSync(path.join(migDir, files[5]!), "utf8").toLowerCase();
    expect(rlsSql).toContain("enable row level security");
    expect(rlsSql).toContain("public = false");
    expect(rlsSql).toContain("run_dpdp_retention_purge");
    const sharedSql = fs.readFileSync(path.join(migDir, files[6]!), "utf8").toLowerCase();
    expect(sharedSql).toContain("search_security_intelligence");
    // The file people paste into Supabase holds the latest version of every script.
    const all = fs.readFileSync(path.resolve(migDir, "../setup-all.sql"), "utf8");
    for (const f of files) {
      const text = fs.readFileSync(path.join(migDir, f), "utf8").replaceAll("\r\n", "\n").trim();
      expect(all.replaceAll("\r\n", "\n")).toContain(text);
    }
  });

  it("Section 38 Scalability Benchmark: processes 10,000 historical movements + 500 bulk CSV rows within enterprise latency budgets", () => {
    const bigVisits: VehicleMovementRecord[] = [];
    const baseMs = new Date("2026-09-01T04:00:00.000Z").getTime();
    for (let i = 0; i < 10_000; i++) {
      const isTarget = i % 20 === 0; // 500 visits for target plate across 90 days
      const tIn = new Date(baseMs + i * 6 * 60_000).toISOString();
      const tOut = new Date(baseMs + (i * 6 + 45) * 60_000).toISOString();
      bigVisits.push({
        id: `BM-${i}`,
        plateNumber: isTarget ? "TN 09 BM 1000" : `TN 09 XX ${String((i % 9000) + 1000)}`,
        normalizedPlate: isTarget ? "TN 09 BM 1000" : `TN 09 XX ${String((i % 9000) + 1000)}`,
        vehicleId: isTarget ? "V-BM" : null,
        vehicleCategory: "Employee",
        ownerName: "Benchmark Driver",
        departmentOrFlat: "Plant",
        vehicleType: "Car",
        vehicleColor: "White",
        entryTimestamp: tIn,
        entryCameraId: "CAM-01",
        entryCameraName: "Main Entry",
        entrySnapshotUrl: "",
        exitTimestamp: tOut,
        exitCameraId: "CAM-02",
        exitCameraName: "Main Exit",
        exitSnapshotUrl: null,
        durationMinutes: 45,
        durationFormatted: "45m",
        status: "COMPLETED",
        parkingCharge: 0,
        isOverstay: false,
        missingEntry: false,
        barrierAction: "ALLOWED",
        notes: "",
        createdAt: tIn,
        updatedAt: tOut,
      });
    }

    const t0 = performance.now();
    const prof = computeVehicle360Profile({
      plateNumber: "TN 09 BM 1000",
      vehicles: [makeVehicle({ id: "V-BM", registrationNumber: "TN 09 BM 1000" })],
      visits: bigVisits,
      detections: [],
      blacklist: [],
      alerts: [],
      incidents: [],
      cameras: [
        makeCamera("CAM-01", "Main Entry", "Entry"),
        makeCamera("CAM-02", "Main Exit", "Exit"),
      ],
      timeZone: "Asia/Kolkata",
      nowMs: new Date("2026-11-30T10:00:00.000Z").getTime(),
    });
    const v360ElapsedMs = performance.now() - t0;
    expect(prof.totalVisits).toBe(500);
    expect(v360ElapsedMs).toBeLessThan(1500);

    // 500-row bulk employee CSV import benchmark
    const empLines = ["employee_code,full_name,email,phone,department,designation"];
    for (let i = 0; i < 500; i++) {
      empLines.push(
        `EMP-${1000 + i},Employee ${i},emp${i}@corp.example,+9198000${String(i).padStart(5, "0")},Ops,Engineer`,
      );
    }
    const t1 = performance.now();
    const empImport = parseBulkEmployeeImport(empLines.join("\n"), [], DEFAULT_ORG_ID, "FAC-A");
    const csvElapsedMs = performance.now() - t1;
    expect(empImport.validRecords).toHaveLength(500);
    expect(csvElapsedMs).toBeLessThan(500);

    // 1,000-record search benchmark
    const t2 = performance.now();
    const searchRes = runUnifiedIntelligenceSearch(
      { term: "TN 09 BM 1000", role: "admin" },
      {
        vehicles: [makeVehicle({ id: "V-BM", registrationNumber: "TN 09 BM 1000" })],
        visits: bigVisits.slice(0, 1000),
        visitors: [],
        registrations: [],
        employees: empImport.validRecords,
        companies: [],
        incidents: [],
        facilities: [],
        cameras: [],
      },
    );
    const searchElapsedMs = performance.now() - t2;
    expect(searchRes.total).toBeGreaterThan(0);
    expect(searchElapsedMs).toBeLessThan(500);
  });
});
