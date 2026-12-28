import type { CameraRecord } from "./types";
import type { DetectionRecord } from "./anpr-types";
import { normalizeIndianPlateNumber } from "./indian-plate-normalizer";
import type {
  BarrierGateState,
  BlacklistRecord,
  CurrentlyParkedSummary,
  ParkingFeeConfig,
  SecurityAlert,
  SecurityAuditLog,
  VehicleCategory,
  VehicleMovementRecord,
  VehicleRecord,
} from "./registry-types";
import { DEFAULT_PARKING_FEE_CONFIG } from "./registry-types";

/**
 * Calculates elapsed parking duration in minutes and a clean human-readable string.
 */
export function computeParkingDuration(
  entryIso: string,
  exitIso: string,
): { durationMinutes: number; durationFormatted: string } {
  const entryMs = new Date(entryIso).getTime();
  const exitMs = new Date(exitIso).getTime();
  const diffMs = Math.max(0, exitMs - entryMs);
  const durationMinutes = Math.round(diffMs / (1000 * 60));

  const hours = Math.floor(durationMinutes / 60);
  const mins = durationMinutes % 60;

  let durationFormatted = "";
  if (hours > 0 && mins > 0) {
    durationFormatted = `${hours}h ${mins}m`;
  } else if (hours > 0) {
    durationFormatted = `${hours}h`;
  } else {
    durationFormatted = `${mins}m`;
  }

  return { durationMinutes, durationFormatted };
}

export type OverstayTier = "NORMAL" | "EXTENDED" | "LONG_STAY" | "OVERSTAY";

/**
 * Classifies stay duration into business tiers:
 * - 0–2 hours (<=120m): Normal
 * - 2–5 hours (121-300m): Extended
 * - 5–12 hours (301-720m): Long Stay
 * - More than 12 hours (>720m): Overstay
 */
export function getStayDurationTier(durationMinutes: number): {
  tier: OverstayTier;
  label: string;
  badgeClass: string;
} {
  if (durationMinutes <= 120) {
    return {
      tier: "NORMAL",
      label: "Normal (0-2h)",
      badgeClass: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
    };
  }
  if (durationMinutes <= 300) {
    return {
      tier: "EXTENDED",
      label: "Extended (2-5h)",
      badgeClass: "border-sky-500/40 bg-sky-500/10 text-sky-400",
    };
  }
  if (durationMinutes <= 720) {
    return {
      tier: "LONG_STAY",
      label: "Long Stay (5-12h)",
      badgeClass: "border-amber-500/40 bg-amber-500/10 text-amber-400",
    };
  }
  return {
    tier: "OVERSTAY",
    label: "Overstay (>12h)",
    badgeClass: "border-destructive/60 bg-destructive/15 text-destructive font-bold",
  };
}

/**
 * Calculates parking fee based on vehicle category, elapsed duration, and fee configuration.
 */
export function computeParkingFee(
  category: VehicleCategory | "Unregistered",
  durationMinutes: number,
  config: ParkingFeeConfig = DEFAULT_PARKING_FEE_CONFIG,
): number {
  if (category !== "Unregistered" && config.freeCategories.includes(category)) {
    return 0.0;
  }

  if (durationMinutes <= config.gracePeriodMinutes) {
    return 0.0;
  }

  const billableMinutes = durationMinutes - config.gracePeriodMinutes;
  // Multi-day stays (>24h) apply maxDailyRate per completed 24h day + remainder capped at maxDailyRate
  if (billableMinutes > 1440) {
    const fullDays = Math.floor(billableMinutes / 1440);
    const remMinutes = billableMinutes % 1440;
    const remHours = Math.ceil(remMinutes / 60);
    const remCharge = Math.min(config.maxDailyRate, remHours * config.hourlyRate);
    return fullDays * config.maxDailyRate + remCharge;
  }
  const billableHours = Math.ceil(billableMinutes / 60);
  const totalCharge = billableHours * config.hourlyRate;

  return Math.min(config.maxDailyRate, totalCharge);
}

/**
 * Evaluates whether a currently parked vehicle has exceeded the overstay threshold.
 * Visitors / Delivery: > 4 hours (240 mins)
 * Residents / Employees: > 72 hours (4320 mins)
 */
export function checkIsOverstay(
  category: VehicleCategory | "Unregistered",
  durationMinutes: number,
  overstayThresholdMinutes = 240,
): boolean {
  if (category === "Resident" || category === "Employee" || category === "VIP") {
    return durationMinutes > 4320; // 72 hours
  }
  return durationMinutes > overstayThresholdMinutes;
}

export interface MovementProcessingResult {
  newVisit?: VehicleMovementRecord | undefined;
  updatedVisit?: VehicleMovementRecord | undefined;
  securityAlert?: SecurityAlert | undefined;
  auditLog?: SecurityAuditLog | undefined;
  barrierAction: "OPEN" | "HOLD_CLOSED" | "NONE";
  actionReason: string;
}

/**
 * Automated Vehicle Movement Engine.
 * Reconciles incoming camera ANPR detections with the vehicle registry,
 * tracks Entry/Exit movements, computes parking metrics, handles duplicate/missing events,
 * and triggers immediate security alerts on blacklisted plates.
 */
export function processMovementEvent(
  detection: DetectionRecord,
  camera: CameraRecord,
  registry: VehicleRecord[],
  blacklist: BlacklistRecord[],
  activeVisits: VehicleMovementRecord[],
  allVisits: VehicleMovementRecord[],
  feeConfig: ParkingFeeConfig = DEFAULT_PARKING_FEE_CONFIG,
): MovementProcessingResult {
  const norm = normalizeIndianPlateNumber(detection.plateNumber);
  const targetPlate = norm.normalizedPlate;
  const targetPlateCompact = targetPlate.replace(/\s+/g, "");
  const now = detection.detectionTimestamp || new Date().toISOString();

  // 1. Check Blacklist Engine First
  const blacklisted = blacklist.find(
    (b) =>
      b.status === "ACTIVE" &&
      (b.normalizedPlate === targetPlate ||
        b.vehicleNumber.replace(/\s+/g, "") === targetPlateCompact),
  );

  let securityAlert: SecurityAlert | undefined;
  if (blacklisted) {
    securityAlert = {
      id: `SEC-ALT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      vehicleNumber: targetPlate,
      threatLevel: blacklisted.threatLevel,
      reason: blacklisted.reason,
      cameraId: camera.cameraId,
      cameraName: camera.name,
      location: camera.location,
      zone: camera.zone,
      detectionTimestamp: now,
      snapshotUrl: detection.vehicleSnapshotUrl,
      status: "UNACKNOWLEDGED",
      acknowledgedBy: null,
      acknowledgedAt: null,
      resolvedBy: null,
      resolvedAt: null,
      resolutionNotes: null,
      barrierActionTaken: "HELD_CLOSED",
      createdAt: now,
    };
  }

  // 2. Lookup in Vehicle Registry
  const registeredVehicle = registry.find(
    (v) =>
      v.status === "Active" &&
      (v.normalizedPlate === targetPlate ||
        v.registrationNumber.replace(/\s+/g, "") === targetPlateCompact),
  );

  const category: VehicleCategory | "Unregistered" = registeredVehicle
    ? registeredVehicle.vehicleCategory
    : "Visitor";

  // 3. Resolve Camera Direction (Entry, Exit, or Bidirectional)
  const existingActiveVisit = activeVisits.find(
    (v) =>
      v.normalizedPlate === targetPlate || v.plateNumber.replace(/\s+/g, "") === targetPlateCompact,
  );

  let resolvedDirection: "Entry" | "Exit" = "Entry";
  if (camera.direction === "Exit") {
    resolvedDirection = "Exit";
  } else if (camera.direction === "Entry") {
    resolvedDirection = "Entry";
  } else {
    // Bidirectional camera: If already parked inside -> vehicle is exiting; otherwise entering
    resolvedDirection = existingActiveVisit ? "Exit" : "Entry";
  }

  // A held vehicle has not crossed the gate in either direction. Record the attempt through the
  // alert only: no visit is opened, and a vehicle already inside stays inside.
  if (blacklisted) {
    return {
      barrierAction: "HOLD_CLOSED",
      actionReason: `Blacklisted vehicle detected (${blacklisted.threatLevel}): Barrier Held Closed`,
      securityAlert,
    };
  }

  // Debounce duplicate events within 45 seconds at the same gate
  const visitsToCheck = [...allVisits, ...activeVisits];
  const recentMatchingVisit = visitsToCheck.find((v) => {
    const isSamePlate =
      v.normalizedPlate === targetPlate || v.plateNumber.replace(/\s+/g, "") === targetPlateCompact;
    if (!isSamePlate) return false;

    const checkTimestamp = resolvedDirection === "Entry" ? v.entryTimestamp : v.exitTimestamp;
    if (!checkTimestamp) return false;
    const deltaMs = Math.abs(new Date(now).getTime() - new Date(checkTimestamp).getTime());
    return deltaMs < 45000;
  });

  if (recentMatchingVisit) {
    return {
      barrierAction: "NONE",
      actionReason: "Duplicate detection debounced (<45s cooldown)",
    };
  }

  // 4. Handle ENTRY
  if (resolvedDirection === "Entry") {
    // If vehicle is already active without a recorded exit (outside 45s debounce),
    // preserve the original session as UNRESOLVED_MISSING_EXIT (never fabricate exitTimestamp
    // or overwrite original entryTimestamp!) and open a fresh ACTIVE visit + warning alert.
    if (existingActiveVisit) {
      const closedUnresolved: VehicleMovementRecord = {
        ...existingActiveVisit,
        status: "COMPLETED",
        sessionStatus: "UNRESOLVED_MISSING_EXIT",
        missingExit: true,
        exitTimestamp: null,
        durationMinutes: null,
        durationFormatted: "Unresolved (Missing Exit)",
        notes:
          `${existingActiveVisit.notes || ""} [Closed as Unresolved Missing Exit on re-entry at ${now}]`.trim(),
        updatedAt: now,
      };

      const freshVisit: VehicleMovementRecord = {
        id: `VISIT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        plateNumber: targetPlate,
        normalizedPlate: targetPlate,
        vehicleId: registeredVehicle?.id ?? null,
        vehicleCategory: category,
        ownerName: registeredVehicle?.ownerName ?? null,
        departmentOrFlat: registeredVehicle?.departmentOrFlat ?? null,
        vehicleType: detection.vehicleType,
        vehicleColor: detection.vehicleColor,
        entryTimestamp: now,
        entryCameraId: camera.cameraId,
        entryCameraName: camera.name,
        entrySnapshotUrl: detection.vehicleSnapshotUrl,
        exitTimestamp: null,
        exitCameraId: null,
        exitCameraName: null,
        exitSnapshotUrl: null,
        durationMinutes: null,
        durationFormatted: null,
        status: "ACTIVE",
        sessionStatus: "ACTIVE",
        parkingCharge: 0,
        isOverstay: false,
        missingEntry: false,
        missingExit: false,
        barrierAction: "ALLOWED",
        notes: registeredVehicle
          ? `Registered ${registeredVehicle.vehicleCategory} re-entry (prior exit missing).`
          : "Visitor re-entry (prior exit missing).",
        createdAt: now,
        updatedAt: now,
      };

      const unresolvedExitAlert: SecurityAlert = {
        id: `SEC-UNRES-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        vehicleNumber: targetPlate,
        threatLevel: "Warning",
        reason: `Potential anti-passback / missing exit: ${targetPlate} re-entered at ${camera.name} without a recorded exit from ${existingActiveVisit.entryCameraName}.`,
        cameraId: camera.cameraId,
        cameraName: camera.name,
        location: camera.location,
        zone: camera.zone,
        detectionTimestamp: now,
        snapshotUrl: detection.vehicleSnapshotUrl,
        status: "UNACKNOWLEDGED",
        acknowledgedBy: null,
        acknowledgedAt: null,
        resolvedBy: null,
        resolvedAt: null,
        resolutionNotes: null,
        barrierActionTaken: "NONE",
        createdAt: now,
      };

      return {
        updatedVisit: closedUnresolved,
        newVisit: freshVisit,
        barrierAction: "OPEN",
        actionReason: "Prior session marked Unresolved (Missing Exit); new active visit opened",
        securityAlert: securityAlert ?? unresolvedExitAlert,
      };
    }

    // Create fresh Active visit
    const newVisit: VehicleMovementRecord = {
      id: `VISIT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      plateNumber: targetPlate,
      normalizedPlate: targetPlate,
      vehicleId: registeredVehicle?.id ?? null,
      vehicleCategory: category,
      ownerName: registeredVehicle?.ownerName ?? null,
      departmentOrFlat: registeredVehicle?.departmentOrFlat ?? null,
      vehicleType: detection.vehicleType,
      vehicleColor: detection.vehicleColor,
      entryTimestamp: now,
      entryCameraId: camera.cameraId,
      entryCameraName: camera.name,
      entrySnapshotUrl: detection.vehicleSnapshotUrl,
      exitTimestamp: null,
      exitCameraId: null,
      exitCameraName: null,
      exitSnapshotUrl: null,
      durationMinutes: null,
      durationFormatted: null,
      status: "ACTIVE",
      sessionStatus: "ACTIVE",
      parkingCharge: 0,
      isOverstay: false,
      missingEntry: false,
      missingExit: false,
      barrierAction: "ALLOWED",
      notes: registeredVehicle
        ? `Registered ${registeredVehicle.vehicleCategory} entry.`
        : "Unregistered visitor entry.",
      createdAt: now,
      updatedAt: now,
    };

    return {
      newVisit,
      barrierAction: "OPEN",
      actionReason: `Vehicle Entry authorized for ${targetPlate}`,
      securityAlert,
    };
  }

  // 5. Handle EXIT
  if (resolvedDirection === "Exit") {
    if (existingActiveVisit) {
      const { durationMinutes, durationFormatted } = computeParkingDuration(
        existingActiveVisit.entryTimestamp,
        now,
      );
      const charge = computeParkingFee(
        existingActiveVisit.vehicleCategory,
        durationMinutes,
        feeConfig,
      );
      const isOverstay = checkIsOverstay(existingActiveVisit.vehicleCategory, durationMinutes);

      const isOvernight = existingActiveVisit.entryTimestamp.slice(0, 10) !== now.slice(0, 10);

      const completedVisit: VehicleMovementRecord = {
        ...existingActiveVisit,
        exitTimestamp: now,
        exitCameraId: camera.cameraId,
        exitCameraName: camera.name,
        exitSnapshotUrl: detection.vehicleSnapshotUrl,
        durationMinutes,
        durationFormatted,
        status: "COMPLETED",
        sessionStatus: "COMPLETED",
        isOvernight,
        parkingCharge: charge,
        isOverstay,
        updatedAt: now,
      };

      return {
        updatedVisit: completedVisit,
        barrierAction: "OPEN",
        actionReason: `Vehicle Exit completed: ${durationFormatted} parking (Fee: ₹${charge})`,
        securityAlert,
      };
    }

    // Missing Entry Record Handling (Vehicle exits without recorded entry)
    const missingEntryVisit: VehicleMovementRecord = {
      id: `VISIT-MISSING-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      plateNumber: targetPlate,
      normalizedPlate: targetPlate,
      vehicleId: registeredVehicle?.id ?? null,
      vehicleCategory: category,
      ownerName: registeredVehicle?.ownerName ?? null,
      departmentOrFlat: registeredVehicle?.departmentOrFlat ?? null,
      vehicleType: detection.vehicleType,
      vehicleColor: detection.vehicleColor,
      entryTimestamp: now,
      entryCameraId: "UNKNOWN",
      entryCameraName: "Unrecorded Entry Gate",
      entrySnapshotUrl: detection.vehicleSnapshotUrl,
      exitTimestamp: now,
      exitCameraId: camera.cameraId,
      exitCameraName: camera.name,
      exitSnapshotUrl: detection.vehicleSnapshotUrl,
      durationMinutes: null,
      durationFormatted: "Unresolved (Missing Entry)",
      status: "COMPLETED",
      sessionStatus: "UNRESOLVED_MISSING_ENTRY",
      parkingCharge: 0,
      isOverstay: false,
      missingEntry: true,
      missingExit: false,
      barrierAction: "ALLOWED",
      notes: "Exit detected without matching entry visit; automatically reconciled.",
      createdAt: now,
      updatedAt: now,
    };

    return {
      newVisit: missingEntryVisit,
      barrierAction: "OPEN",
      actionReason: "Exit completed with reconciled missing entry record",
      securityAlert,
    };
  }

  return {
    barrierAction: "NONE",
    actionReason: "No movement transition triggered",
  };
}

/**
 * Calculates real-time parking summary metrics for Currently Parked Dashboard
 */
export function computeCurrentlyParkedSummary(
  activeVisits: VehicleMovementRecord[],
): CurrentlyParkedSummary {
  let registeredCount = 0;
  let visitorCount = 0;
  let unregisteredCount = 0;
  let overstayCount = 0;
  let totalMinutes = 0;
  const nowMs = Date.now();

  for (const v of activeVisits) {
    const elapsedMinutes = Math.max(
      0,
      Math.round((nowMs - new Date(v.entryTimestamp).getTime()) / (1000 * 60)),
    );
    totalMinutes += elapsedMinutes;

    if (
      v.vehicleId !== null ||
      v.vehicleCategory === "Resident" ||
      v.vehicleCategory === "Employee" ||
      v.vehicleCategory === "VIP" ||
      v.vehicleCategory === "Contractor" ||
      v.vehicleCategory === "Delivery" ||
      v.vehicleCategory === "Commercial"
    ) {
      registeredCount += 1;
    } else if (v.vehicleCategory === "Visitor") {
      visitorCount += 1;
    } else {
      unregisteredCount += 1;
    }

    if (v.isOverstay || checkIsOverstay(v.vehicleCategory, elapsedMinutes)) {
      overstayCount += 1;
    }
  }

  const totalInside = activeVisits.length;
  const averageDurationMinutes = totalInside > 0 ? Math.round(totalMinutes / totalInside) : 0;

  return {
    totalInside,
    registeredCount,
    visitorCount,
    unregisteredCount,
    overstayCount,
    averageDurationMinutes,
  };
}
