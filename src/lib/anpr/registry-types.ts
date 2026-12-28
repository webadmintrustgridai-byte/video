import type { VehicleColor, VehicleType } from "./anpr-types";

export type VehicleCategory =
  | "Resident"
  | "Employee"
  | "Visitor"
  | "VIP"
  | "Delivery"
  | "Contractor"
  | "Commercial"
  | "Blacklisted";

export type VehicleStatus = "Active" | "Suspended" | "Expired" | "Revoked" | "Blacklisted";

export type ThreatLevel = "Critical" | "Warning" | "Informational";

export type VisitStatus = "ACTIVE" | "COMPLETED";

export type PresenceSessionStatus =
  "ACTIVE" | "COMPLETED" | "UNRESOLVED_MISSING_EXIT" | "UNRESOLVED_MISSING_ENTRY" | "ESTIMATED";

export type AlertStatus = "UNACKNOWLEDGED" | "ACKNOWLEDGED" | "RESOLVED";

export type GateStatus = "CLOSED" | "OPEN" | "HOLD_CLOSED" | "EMERGENCY_LOCKED";

export type GateAction = "OPEN" | "CLOSE" | "HOLD_CLOSED" | "EMERGENCY_LOCK";

export type GateMode = "AUTOMATIC" | "MANUAL";

export type AuditActionType =
  | "manual_plate_correction"
  | "blacklist_add"
  | "blacklist_remove"
  | "alert_ack"
  | "alert_resolve"
  | "gate_command"
  | "manual_entry_exit_modification"
  | "vehicle_created"
  | "vehicle_updated"
  | "vehicle_deleted";

export interface VehicleRecord {
  id: string; // e.g. "VEH-001"
  registrationNumber: string; // Indian Plate Number
  normalizedPlate: string;
  ownerName: string;
  contactNumber: string;
  departmentOrFlat: string;
  vehicleType: VehicleType;
  vehicleColor: VehicleColor;
  vehicleCategory: VehicleCategory;
  registrationDate: string; // ISO date
  status: VehicleStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
  /** Read from the shared Google Sheet, so it is not kept in this browser. */
  shared?: boolean;
}

export interface VehicleMovementRecord {
  id: string; // e.g. "VISIT-001"
  plateNumber: string;
  normalizedPlate: string;
  vehicleId: string | null;
  vehicleCategory: VehicleCategory | "Unregistered";
  ownerName: string | null;
  departmentOrFlat: string | null;
  vehicleType: VehicleType;
  vehicleColor: VehicleColor;
  entryTimestamp: string;
  entryCameraId: string;
  entryCameraName: string;
  entrySnapshotUrl: string;
  exitTimestamp: string | null;
  exitCameraId: string | null;
  exitCameraName: string | null;
  exitSnapshotUrl: string | null;
  durationMinutes: number | null;
  durationFormatted: string | null;
  status: VisitStatus;
  parkingCharge: number;
  isOverstay: boolean;
  missingEntry: boolean;
  missingExit?: boolean | undefined;
  sessionStatus?: PresenceSessionStatus | undefined;
  isOvernight?: boolean | undefined;
  verificationStatus?:
    | "auto_verified"
    | "manual_verified"
    | "manually_corrected"
    | "unverified"
    | "rejected"
    | undefined;
  registrationSource?: string | undefined;
  barrierAction: "ALLOWED" | "HELD" | "MANUAL_OPEN";
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface BlacklistRecord {
  id: string; // e.g. "BL-001"
  vehicleNumber: string;
  normalizedPlate: string;
  reason: string;
  threatLevel: ThreatLevel;
  addedBy: string;
  addedDate: string;
  status: "ACTIVE" | "RESOLVED" | "EXPIRED";
  supportingEvidence: string;
  createdAt: string;
  updatedAt: string;
}

export interface SecurityAlert {
  id: string; // e.g. "SEC-ALT-001"
  vehicleNumber: string;
  threatLevel: ThreatLevel;
  reason: string;
  cameraId: string;
  cameraName: string;
  location: string;
  zone: string;
  detectionTimestamp: string;
  snapshotUrl: string;
  status: AlertStatus;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  resolutionNotes: string | null;
  barrierActionTaken: "HELD_CLOSED" | "EMERGENCY_LOCK" | "MANUAL_RELEASE" | "NONE";
  createdAt: string;
}

export interface BarrierGateState {
  gateId: string; // e.g. "GATE-ENTRY-01"
  name: string;
  cameraId: string;
  direction: "Entry" | "Exit";
  status: GateStatus;
  mode: GateMode;
  isRealHardware: boolean; // false for simulation, true when paired with physical controller
  hardwareConfirmed: boolean;
  lastAction: string;
  lastActionBy: string;
  lastActionAt: string;
}

export interface SecurityAuditLog {
  id: string; // e.g. "AUD-001"
  timestamp: string;
  operatorId: string;
  operatorName: string;
  action: AuditActionType;
  targetType: "vehicle" | "blacklist" | "alert" | "gate" | "visit";
  targetId: string;
  summary: string;
  details: Record<string, any>;
}

export interface ParkingFeeConfig {
  gracePeriodMinutes: number; // e.g. 15 min free
  hourlyRate: number; // e.g. ₹40 / hr
  maxDailyRate: number; // e.g. ₹300 / day
  freeCategories: VehicleCategory[]; // Resident, Employee, VIP free
}

export const DEFAULT_PARKING_FEE_CONFIG: ParkingFeeConfig = {
  gracePeriodMinutes: 20,
  hourlyRate: 40,
  maxDailyRate: 300,
  freeCategories: ["Resident", "Employee", "VIP"],
};

export interface CurrentlyParkedSummary {
  totalInside: number;
  registeredCount: number;
  visitorCount: number;
  unregisteredCount: number;
  overstayCount: number;
  averageDurationMinutes: number;
}
