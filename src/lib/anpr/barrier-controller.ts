import type {
  BarrierGateState,
  GateAction,
  GateMode,
  GateStatus,
  SecurityAuditLog,
} from "./registry-types";
import { alertAudio } from "./sound-effects";

export const DEFAULT_BARRIER_GATES: BarrierGateState[] = [
  {
    gateId: "GATE-01-ENTRY",
    name: "North Entrance Barrier (Lane 1)",
    cameraId: "CAM-01",
    direction: "Entry",
    status: "CLOSED",
    mode: "AUTOMATIC",
    isRealHardware: false, // Simulated barrier
    hardwareConfirmed: true,
    lastAction: "System initialization",
    lastActionBy: "SYSTEM",
    lastActionAt: "2026-11-30T12:00:00.000Z",
  },
  {
    gateId: "GATE-01-EXIT",
    name: "North Entrance Barrier (Lane 2)",
    cameraId: "CAM-01",
    direction: "Exit",
    status: "CLOSED",
    mode: "AUTOMATIC",
    isRealHardware: false, // Simulated barrier
    hardwareConfirmed: true,
    lastAction: "System initialization",
    lastActionBy: "SYSTEM",
    lastActionAt: "2026-11-30T12:00:00.000Z",
  },
  {
    gateId: "GATE-02-ENTRY",
    name: "Parking Deck 2 Access Barrier",
    cameraId: "CAM-02",
    direction: "Entry",
    status: "CLOSED",
    mode: "AUTOMATIC",
    isRealHardware: false, // Simulated barrier
    hardwareConfirmed: true,
    lastAction: "System initialization",
    lastActionBy: "SYSTEM",
    lastActionAt: "2026-11-30T12:00:00.000Z",
  },
  {
    gateId: "GATE-03-ENTRY",
    name: "West Gate Residential Barrier",
    cameraId: "CAM-03",
    direction: "Entry",
    status: "CLOSED",
    mode: "AUTOMATIC",
    isRealHardware: false, // Simulated barrier
    hardwareConfirmed: true,
    lastAction: "System initialization",
    lastActionBy: "SYSTEM",
    lastActionAt: "2026-11-30T12:00:00.000Z",
  },
  {
    gateId: "GATE-04-COMMERCIAL",
    name: "Logistics Yard Freight Barrier",
    cameraId: "CAM-04",
    direction: "Entry",
    status: "CLOSED",
    mode: "MANUAL",
    isRealHardware: true, // Configured for Physical Hardware Controller
    hardwareConfirmed: true,
    lastAction: "System initialization",
    lastActionBy: "SECURITY_OPERATIONS",
    lastActionAt: "2026-11-30T12:00:00.000Z",
  },
];

export interface GateCommandRequest {
  gateId: string;
  action: "OPEN" | "CLOSE" | "HOLD_CLOSED" | "EMERGENCY_LOCK";
  operatorId: string;
  operatorName: string;
  authorizationPin?: string | undefined;
  reason?: string | undefined;
}

export interface GateCommandResult {
  success: boolean;
  gate: BarrierGateState;
  auditLog: SecurityAuditLog;
  requiresHardwareConfirmation?: boolean;
}

const AUTHORIZED_HARDWARE_PINS = new Set(["9944", "8822", "OPERATOR-SECURE-KEY"]);

/**
 * Executes a barrier gate operation.
 * Separates simulated barriers from real hardware integration:
 * Real hardware gates REQUIRE an authenticated PIN / authorized confirmation code.
 */
export function executeGateCommand(
  gate: BarrierGateState,
  request: GateCommandRequest,
): GateCommandResult {
  const now = new Date().toISOString();

  // Enforce hardware authentication boundary
  if (gate.isRealHardware) {
    const pin = request.authorizationPin?.trim();
    if (!pin || !AUTHORIZED_HARDWARE_PINS.has(pin)) {
      throw new Error(
        `Hardware command rejected: Physical Barrier ${gate.gateId} requires authorized PIN confirmation.`,
      );
    }
  }

  let nextStatus: GateStatus = gate.status;
  if (request.action === "OPEN") {
    nextStatus = "OPEN";
    alertAudio.playGateSound("OPEN");
  } else if (request.action === "CLOSE") {
    nextStatus = "CLOSED";
    alertAudio.playGateSound("HOLD");
  } else if (request.action === "HOLD_CLOSED") {
    nextStatus = "HOLD_CLOSED";
    alertAudio.playGateSound("HOLD");
  } else if (request.action === "EMERGENCY_LOCK") {
    nextStatus = "EMERGENCY_LOCKED";
    alertAudio.playGateSound("LOCK");
  }

  const updatedGate: BarrierGateState = {
    ...gate,
    status: nextStatus,
    lastAction: `${request.action}${request.reason ? `: ${request.reason}` : ""}`,
    lastActionBy: request.operatorName,
    lastActionAt: now,
    hardwareConfirmed: true,
  };

  const auditLog: SecurityAuditLog = {
    id: `AUD-GATE-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    operatorId: request.operatorId,
    operatorName: request.operatorName,
    action: "gate_command",
    targetType: "gate",
    targetId: gate.gateId,
    summary: `${request.operatorName} executed ${request.action} on ${gate.name} (${gate.isRealHardware ? "Physical Hardware" : "Simulated Barrier"}).`,
    details: {
      action: request.action,
      previousStatus: gate.status,
      newStatus: nextStatus,
      isRealHardware: gate.isRealHardware,
      reason: request.reason ?? "Operator Manual Control",
    },
  };

  return {
    success: true,
    gate: updatedGate,
    auditLog,
  };
}

/**
 * Toggles barrier between AUTOMATIC ANPR mode and MANUAL operator control
 */
export function toggleGateOperationalMode(
  gate: BarrierGateState,
  mode: GateMode,
  operatorName: string,
): { gate: BarrierGateState; auditLog: SecurityAuditLog } {
  const now = new Date().toISOString();
  const updatedGate: BarrierGateState = {
    ...gate,
    mode,
    lastAction: `Switched mode to ${mode}`,
    lastActionBy: operatorName,
    lastActionAt: now,
  };

  const auditLog: SecurityAuditLog = {
    id: `AUD-MODE-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    operatorId: "OP-01",
    operatorName,
    action: "gate_command",
    targetType: "gate",
    targetId: gate.gateId,
    summary: `${operatorName} set ${gate.name} operational mode to ${mode}.`,
    details: {
      previousMode: gate.mode,
      newMode: mode,
    },
  };

  return { gate: updatedGate, auditLog };
}
