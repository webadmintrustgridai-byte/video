import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import campusEntryImage from "@/assets/camera-campus-entry.jpg";
import logisticsYardImage from "@/assets/camera-logistics-yard.jpg";
import parkingDeckImage from "@/assets/camera-parking-deck.jpg";
import westGateImage from "@/assets/camera-west-gate.jpg";
import type { DetectionRecord } from "./anpr-types";
import { useCameraPlatform } from "./camera-context";
import {
  DEFAULT_BARRIER_GATES,
  executeGateCommand,
  toggleGateOperationalMode,
} from "./barrier-controller";
import { computeCurrentlyParkedSummary, processMovementEvent } from "./movement-engine";
import { isBlockedAttemptVisit, isRepeatBlockedAlert } from "./gate-counts";
import { googleSheetsSync } from "./google-sheets-sync-service";
import type {
  AlertStatus,
  BarrierGateState,
  BlacklistRecord,
  CurrentlyParkedSummary,
  GateMode,
  ParkingFeeConfig,
  SecurityAlert,
  SecurityAuditLog,
  ThreatLevel,
  VehicleCategory,
  VehicleMovementRecord,
  VehicleRecord,
  VehicleStatus,
} from "./registry-types";
import { DEFAULT_PARKING_FEE_CONFIG } from "./registry-types";
import { plateKey } from "./registration";
import { alertAudio } from "./sound-effects";
import { loadAudit, onAuditAdded, writeAudit } from "./audit-db";
import { BY_ID, isShared, useKept, useKeptMap, useSharedList } from "./use-shared-list";
import { newUuid } from "./uuid";
import { vehicleTaggingEngine } from "./vehicle-tagging-engine";

export interface RegistryContextValue {
  vehicles: VehicleRecord[];
  visits: VehicleMovementRecord[];
  activeVisits: VehicleMovementRecord[];
  completedVisits: VehicleMovementRecord[];
  blacklist: BlacklistRecord[];
  securityAlerts: SecurityAlert[];
  activeFullScreenAlert: SecurityAlert | null;
  barrierGates: BarrierGateState[];
  auditLogs: SecurityAuditLog[];
  feeConfig: ParkingFeeConfig;
  currentlyParkedSummary: CurrentlyParkedSummary;

  // Vehicle Registry CRUD
  addVehicle: (
    input: Omit<VehicleRecord, "id" | "createdAt" | "updatedAt">,
  ) => Promise<VehicleRecord>;
  /** Adds the vehicles of an uploaded file together, with one line in the log. */
  addVehicles: (inputs: Array<Omit<VehicleRecord, "id" | "createdAt" | "updatedAt">>) => void;
  updateVehicle: (id: string, patch: Partial<VehicleRecord>) => Promise<VehicleRecord>;
  deleteVehicle: (id: string) => Promise<void>;
  /** Replaces the vehicles read from the shared Google Sheet. */
  setSharedVehicles: (shared: VehicleRecord[]) => void;
  toggleVehicleStatus: (id: string, status: VehicleStatus) => Promise<void>;

  // Movement & Visits
  recordMovementFromDetection: (detection: DetectionRecord) => void;
  manualCheckoutVisit: (visitId: string, notes?: string) => void;
  manualEditVisit: (visitId: string, patch: Partial<VehicleMovementRecord>) => void;

  // Blacklist Management
  addToBlacklist: (
    input: Omit<BlacklistRecord, "id" | "createdAt" | "updatedAt">,
  ) => Promise<BlacklistRecord>;
  updateBlacklist: (id: string, patch: Partial<BlacklistRecord>) => Promise<BlacklistRecord>;
  resolveBlacklist: (id: string, notes: string) => Promise<void>;
  deleteFromBlacklist: (id: string) => Promise<void>;

  // Security Alert Engine
  triggerSecurityAlert: (alert: SecurityAlert) => void;
  acknowledgeAlert: (alertId: string, operatorName?: string) => void;
  resolveAlert: (alertId: string, resolutionNotes: string, operatorName?: string) => void;
  dismissFullScreenAlert: () => void;

  // Barrier Gate Operations
  operateGate: (
    gateId: string,
    action: "OPEN" | "CLOSE" | "HOLD_CLOSED" | "EMERGENCY_LOCK",
    operatorName?: string,
    authorizationPin?: string,
    reason?: string,
  ) => boolean;
  setGateMode: (gateId: string, mode: GateMode, operatorName?: string) => void;

  // Audio Mute Toggle
  isAudioMuted: boolean;
  toggleAudioMute: () => void;
}

export const RegistryContext = createContext<RegistryContextValue | null>(null);

const STORAGE_KEYS = {
  VEHICLES: "gatewatch_p4_vehicles_v1",
  VISITS: "gatewatch_p4_visits_v1",
  BLACKLIST: "gatewatch_p4_blacklist_v1",
  ALERTS: "gatewatch_p4_alerts_v1",
  GATES: "gatewatch_p4_gates_v1",
  AUDITS: "gatewatch_p4_audits_v1",
};

function safeReadJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // quota exceeded fallback
  }
}

function createSeedVehicles(): VehicleRecord[] {
  const now = "2026-11-30T10:00:00.000Z";
  return [
    {
      id: "VEH-101",
      registrationNumber: "TN 09 CK 1482",
      normalizedPlate: "TN 09 CK 1482",
      ownerName: "Dr. Rajesh Sundaram",
      contactNumber: "+91 98401 22345",
      departmentOrFlat: "Tower A - Apt 501",
      vehicleType: "Car",
      vehicleColor: "White",
      vehicleCategory: "Resident",
      registrationDate: "2026-01-15",
      status: "Active",
      notes: "Senior resident; permanent RFID priority pass issued.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "VEH-102",
      registrationNumber: "KA 03 MN 9091",
      normalizedPlate: "KA 03 MN 9091",
      ownerName: "Priya Venkatesh",
      contactNumber: "+91 97412 88901",
      departmentOrFlat: "IT Systems & Infrastructure",
      vehicleType: "SUV",
      vehicleColor: "Black",
      vehicleCategory: "Employee",
      registrationDate: "2026-02-10",
      status: "Active",
      notes: "Staff parking access for Deck Level 2.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "VEH-103",
      registrationNumber: "DL 1C AA 1111",
      normalizedPlate: "DL 1C AA 1111",
      ownerName: "Hon. Vikramaditya Sen",
      contactNumber: "+91 98110 55432",
      departmentOrFlat: "Executive Boardroom",
      vehicleType: "SUV",
      vehicleColor: "Grey",
      vehicleCategory: "VIP",
      registrationDate: "2026-01-01",
      status: "Active",
      notes: "VIP dignitary pass; direct gate clearance without stop.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "VEH-104",
      registrationNumber: "MH 12 QX 6077",
      normalizedPlate: "MH 12 QX 6077",
      ownerName: "Suspect Vehicle Subject",
      contactNumber: "+91 00000 00000",
      departmentOrFlat: "External Offender",
      vehicleType: "Car",
      vehicleColor: "Silver",
      vehicleCategory: "Blacklisted",
      registrationDate: "2026-11-20",
      status: "Blacklisted",
      notes: "Stolen vehicle syndicate investigation (FIR #402/2026). HOLD GATE IMMEDIATELY.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "VEH-105",
      registrationNumber: "HR 26 DQ 5551",
      normalizedPlate: "HR 26 DQ 5551",
      ownerName: "BlueDart Express Courier",
      contactNumber: "+91 98100 44332",
      departmentOrFlat: "Logistics Hub Yard",
      vehicleType: "Commercial",
      vehicleColor: "White",
      vehicleCategory: "Delivery",
      registrationDate: "2026-03-01",
      status: "Active",
      notes: "Daily delivery courier; 45m unloading clearance.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "VEH-106",
      registrationNumber: "GJ 01 EV 8080",
      normalizedPlate: "GJ 01 EV 8080",
      ownerName: "Metro Campus Shuttle",
      contactNumber: "+91 94260 11223",
      departmentOrFlat: "Transport Services",
      vehicleType: "Bus",
      vehicleColor: "Green",
      vehicleCategory: "Commercial",
      registrationDate: "2026-01-10",
      status: "Active",
      notes: "Electric zero-emission campus shuttle.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "VEH-107",
      registrationNumber: "KL 07 BP 2214",
      normalizedPlate: "KL 07 BP 2214",
      ownerName: "Arun Nair",
      contactNumber: "+91 94470 33445",
      departmentOrFlat: "HVAC Engineering Contractor",
      vehicleType: "Motorcycle",
      vehicleColor: "Black",
      vehicleCategory: "Contractor",
      registrationDate: "2026-05-12",
      status: "Active",
      notes: "Facilities maintenance technician pass.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "VEH-108",
      registrationNumber: "22 BH 1234 AA",
      normalizedPlate: "22 BH 1234 AA",
      ownerName: "Commander S. K. Verma",
      contactNumber: "+91 98200 99887",
      departmentOrFlat: "Tower B - Apt 804",
      vehicleType: "Car",
      vehicleColor: "Blue",
      vehicleCategory: "Resident",
      registrationDate: "2026-04-18",
      status: "Active",
      notes: "Central Bharat Series registration pass.",
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createSeedBlacklist(): BlacklistRecord[] {
  const now = "2026-11-20T08:30:00.000Z";
  return [
    {
      id: "BL-001",
      vehicleNumber: "MH 12 QX 6077",
      normalizedPlate: "MH 12 QX 6077",
      reason:
        "Active Police BOLO: Vehicle reported stolen in vehicle theft syndicate case (FIR #402/2026). Hold gate immediately.",
      threatLevel: "Critical",
      addedBy: "Chief Security Officer (CSO)",
      addedDate: now,
      status: "ACTIVE",
      supportingEvidence:
        "National Crime Records Bureau Bulletin ref: NCRB-2026-9912. Local Police Station FIR copy on file.",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "BL-002",
      vehicleNumber: "DL 08 XY 9999",
      normalizedPlate: "DL 08 XY 9999",
      reason: "Repeated unauthorized barrier bypass and aggressive tailgating through Gate A exit.",
      threatLevel: "Warning",
      addedBy: "Security Supervisor Day Shift",
      addedDate: "2026-11-22T14:15:00.000Z",
      status: "ACTIVE",
      supportingEvidence: "CCTV security incident clips #INC-8821 and #INC-8840.",
      createdAt: "2026-11-22T14:15:00.000Z",
      updatedAt: "2026-11-22T14:15:00.000Z",
    },
    {
      id: "BL-003",
      vehicleNumber: "KA 51 Z 1234",
      normalizedPlate: "KA 51 Z 1234",
      reason: "Revoked contractor pass due to commercial dispute; denied automated gate entry.",
      threatLevel: "Informational",
      addedBy: "Vendor Registration Desk",
      addedDate: "2026-11-25T11:00:00.000Z",
      status: "ACTIVE",
      supportingEvidence: "Facilities department memo memo-FAC-2026-11.",
      createdAt: "2026-11-25T11:00:00.000Z",
      updatedAt: "2026-11-25T11:00:00.000Z",
    },
  ];
}

function createSeedVisits(): VehicleMovementRecord[] {
  const baseTime = new Date();
  const tMinusMinutes = (mins: number) => new Date(baseTime.getTime() - mins * 60000).toISOString();

  return [
    {
      id: "VISIT-SEED-01",
      plateNumber: "TN 09 CK 1482",
      normalizedPlate: "TN 09 CK 1482",
      vehicleId: "VEH-101",
      vehicleCategory: "Resident",
      ownerName: "Dr. Rajesh Sundaram",
      departmentOrFlat: "Tower A - Apt 501",
      vehicleType: "Car",
      vehicleColor: "White",
      entryTimestamp: tMinusMinutes(105), // entered 1h 45m ago
      entryCameraId: "CAM-01",
      entryCameraName: "North entrance",
      entrySnapshotUrl: campusEntryImage,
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
      notes: "Resident entry via North Lane 1.",
      createdAt: tMinusMinutes(105),
      updatedAt: tMinusMinutes(105),
    },
    {
      id: "VISIT-SEED-02",
      plateNumber: "KA 03 MN 9091",
      normalizedPlate: "KA 03 MN 9091",
      vehicleId: "VEH-102",
      vehicleCategory: "Employee",
      ownerName: "Priya Venkatesh",
      departmentOrFlat: "IT Systems & Infrastructure",
      vehicleType: "SUV",
      vehicleColor: "Black",
      entryTimestamp: tMinusMinutes(190), // entered 3h 10m ago
      entryCameraId: "CAM-02",
      entryCameraName: "Parking level 2",
      entrySnapshotUrl: parkingDeckImage,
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
      notes: "Staff parking access Level 2.",
      createdAt: tMinusMinutes(190),
      updatedAt: tMinusMinutes(190),
    },
    {
      id: "VISIT-SEED-03",
      plateNumber: "HR 26 DQ 5551",
      normalizedPlate: "HR 26 DQ 5551",
      vehicleId: "VEH-105",
      vehicleCategory: "Delivery",
      ownerName: "BlueDart Express Courier",
      departmentOrFlat: "Logistics Hub Yard",
      vehicleType: "Commercial",
      vehicleColor: "White",
      entryTimestamp: tMinusMinutes(35), // entered 35m ago
      entryCameraId: "CAM-01",
      entryCameraName: "North entrance",
      entrySnapshotUrl: campusEntryImage,
      exitTimestamp: null,
      exitCameraId: null,
      exitCameraName: null,
      exitSnapshotUrl: null,
      durationMinutes: null,
      durationFormatted: null,
      status: "ACTIVE",
      parkingCharge: 40,
      isOverstay: false,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "Unloading packages at Central Dock.",
      createdAt: tMinusMinutes(35),
      updatedAt: tMinusMinutes(35),
    },
    {
      id: "VISIT-SEED-04",
      plateNumber: "KL 07 BP 2214",
      normalizedPlate: "KL 07 BP 2214",
      vehicleId: "VEH-107",
      vehicleCategory: "Contractor",
      ownerName: "Arun Nair",
      departmentOrFlat: "HVAC Engineering Contractor",
      vehicleType: "Motorcycle",
      vehicleColor: "Black",
      entryTimestamp: tMinusMinutes(320), // entered 5h 20m ago (>4h overstay!)
      entryCameraId: "CAM-03",
      entryCameraName: "West gate",
      entrySnapshotUrl: westGateImage,
      exitTimestamp: null,
      exitCameraId: null,
      exitCameraName: null,
      exitSnapshotUrl: null,
      durationMinutes: null,
      durationFormatted: null,
      status: "ACTIVE",
      parkingCharge: 200,
      isOverstay: true,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "Exceeded 4hr contractor parking limit without extension.",
      createdAt: tMinusMinutes(320),
      updatedAt: tMinusMinutes(320),
    },
    {
      id: "VISIT-SEED-05",
      plateNumber: "DL 1C AA 1111",
      normalizedPlate: "DL 1C AA 1111",
      vehicleId: "VEH-103",
      vehicleCategory: "VIP",
      ownerName: "Hon. Vikramaditya Sen",
      departmentOrFlat: "Executive Boardroom",
      vehicleType: "SUV",
      vehicleColor: "Grey",
      entryTimestamp: tMinusMinutes(240),
      entryCameraId: "CAM-01",
      entryCameraName: "North entrance",
      entrySnapshotUrl: campusEntryImage,
      exitTimestamp: tMinusMinutes(30),
      exitCameraId: "CAM-01",
      exitCameraName: "North entrance",
      exitSnapshotUrl: campusEntryImage,
      durationMinutes: 210,
      durationFormatted: "3h 30m",
      status: "COMPLETED",
      parkingCharge: 0,
      isOverstay: false,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "Executive meeting completed.",
      createdAt: tMinusMinutes(240),
      updatedAt: tMinusMinutes(30),
    },
    {
      id: "VISIT-SEED-06",
      plateNumber: "WB 02 AB 4455",
      normalizedPlate: "WB 02 AB 4455",
      vehicleId: null,
      vehicleCategory: "Visitor",
      ownerName: "Guest Visitor",
      departmentOrFlat: "Tower B Visitor",
      vehicleType: "Truck",
      vehicleColor: "Yellow",
      entryTimestamp: tMinusMinutes(85),
      entryCameraId: "CAM-04",
      entryCameraName: "Logistics yard",
      entrySnapshotUrl: logisticsYardImage,
      exitTimestamp: tMinusMinutes(15),
      exitCameraId: "CAM-04",
      exitCameraName: "Logistics yard",
      exitSnapshotUrl: logisticsYardImage,
      durationMinutes: 70,
      durationFormatted: "1h 10m",
      status: "COMPLETED",
      parkingCharge: 40,
      isOverstay: false,
      missingEntry: false,
      barrierAction: "ALLOWED",
      notes: "Freight dock collection completed.",
      createdAt: tMinusMinutes(85),
      updatedAt: tMinusMinutes(15),
    },
  ];
}

function createSeedSecurityAlerts(): SecurityAlert[] {
  const now = new Date().toISOString();
  return [
    {
      id: "SEC-ALT-001",
      vehicleNumber: "MH 12 QX 6077",
      threatLevel: "Critical",
      reason: "Active Police BOLO: Stolen vehicle alert (FIR #402/2026). Barrier held closed.",
      cameraId: "CAM-03",
      cameraName: "West gate",
      location: "West gate · Residential entry",
      zone: "Residential Block",
      detectionTimestamp: now,
      snapshotUrl: westGateImage,
      status: "UNACKNOWLEDGED",
      acknowledgedBy: null,
      acknowledgedAt: null,
      resolvedBy: null,
      resolvedAt: null,
      resolutionNotes: null,
      barrierActionTaken: "HELD_CLOSED",
      createdAt: now,
    },
  ];
}

function createSeedAuditLogs(): SecurityAuditLog[] {
  const now = new Date().toISOString();
  return [
    {
      id: "AUD-SEED-01",
      timestamp: now,
      operatorId: "OP-01",
      operatorName: "Security Shift Commander",
      action: "blacklist_add",
      targetType: "blacklist",
      targetId: "MH 12 QX 6077",
      summary: "Added MH 12 QX 6077 to Critical Threat Blacklist based on FIR #402/2026.",
      details: { threatLevel: "Critical", vehicleNumber: "MH 12 QX 6077" },
    },
    {
      id: "AUD-SEED-02",
      timestamp: now,
      operatorId: "OP-01",
      operatorName: "Security Shift Commander",
      action: "gate_command",
      targetType: "gate",
      targetId: "GATE-03-ENTRY",
      summary: "Emergency lock engaged on West Gate entry lane following security alert.",
      details: { action: "EMERGENCY_LOCK", gateId: "GATE-03-ENTRY" },
    },
  ];
}

export function RegistryProvider({ children }: { children: ReactNode }) {
  const { cameras } = useCameraPlatform();

  const [vehicles, setVehicles] = useState<VehicleRecord[]>(() =>
    isShared() ? [] : safeReadJson<VehicleRecord[]>(STORAGE_KEYS.VEHICLES) || createSeedVehicles(),
  );
  useSharedList("vehicles", vehicles, setVehicles, BY_ID);

  const [visits, setVisits] = useKept<VehicleMovementRecord>(
    "visits",
    STORAGE_KEYS.VISITS,
    createSeedVisits,
    BY_ID,
  );

  const [blacklist, setBlacklist] = useKept<BlacklistRecord>(
    "blacklist",
    STORAGE_KEYS.BLACKLIST,
    createSeedBlacklist,
    BY_ID,
  );

  const [securityAlerts, setSecurityAlerts] = useKept<SecurityAlert>(
    "alerts",
    STORAGE_KEYS.ALERTS,
    createSeedSecurityAlerts,
    BY_ID,
  );

  const [barrierGates, setBarrierGates] = useKept<BarrierGateState>(
    "gates",
    STORAGE_KEYS.GATES,
    () => DEFAULT_BARRIER_GATES,
    { idOf: (gate) => gate.gateId },
  );

  // Tags are read by the tagging engine, which lives outside React.
  // What is on the screen now. A list cannot be read inside its own setter: that may run later.
  const latest = useRef({ vehicles, blacklist });
  latest.current = { vehicles, blacklist };
  const [tags, setTags] = useKeptMap<string[]>("vehicle_tags", "gatewatch_vehicle_tags_v7");
  useEffect(() => {
    if (isShared()) vehicleTaggingEngine.replaceManualTags(tags);
  }, [tags]);
  useEffect(() => {
    vehicleTaggingEngine.onTagsChanged = setTags;
    return () => {
      vehicleTaggingEngine.onTagsChanged = null;
    };
  }, [setTags]);

  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>(() =>
    isShared()
      ? []
      : safeReadJson<SecurityAuditLog[]>(STORAGE_KEYS.AUDITS) || createSeedAuditLogs(),
  );

  const [activeFullScreenAlert, setActiveFullScreenAlert] = useState<SecurityAlert | null>(null);
  const [feeConfig] = useState<ParkingFeeConfig>(DEFAULT_PARKING_FEE_CONFIG);
  const [isAudioMuted, setIsAudioMuted] = useState(false);

  // Sync state to localStorage
  useEffect(() => {
    if (isShared()) return;
    safeWriteJson(
      STORAGE_KEYS.VEHICLES,
      vehicles.filter((v) => !v.shared),
    );
  }, [vehicles]);

  useEffect(() => {
    if (!isShared()) safeWriteJson(STORAGE_KEYS.AUDITS, auditLogs);
  }, [auditLogs]);

  // With a shared database, the audit log is the one kept there.
  useEffect(() => {
    if (!isShared()) return;
    let current = true;
    const load = () => void loadAudit().then((logs) => current && setAuditLogs(logs));
    load();
    const stop = onAuditAdded(load);
    return () => {
      current = false;
      stop();
    };
  }, []);

  // Derived Parking State
  const activeVisits = useMemo(
    () => visits.filter((v) => v.status === "ACTIVE" && !isBlockedAttemptVisit(v)),
    [visits],
  );
  const completedVisits = useMemo(() => visits.filter((v) => v.status === "COMPLETED"), [visits]);
  const currentlyParkedSummary = useMemo(
    () => computeCurrentlyParkedSummary(activeVisits),
    [activeVisits],
  );

  const toggleAudioMute = useCallback(() => {
    setIsAudioMuted((prev) => {
      const next = !prev;
      alertAudio.setMuted(next);
      toast.info(next ? "Security alert audio muted" : "Security alert audio unmuted");
      return next;
    });
  }, []);

  // --------------------------------------------------------------------------
  // Audit Logger
  // --------------------------------------------------------------------------
  const logAudit = useCallback((entry: Omit<SecurityAuditLog, "id" | "timestamp">) => {
    if (isShared()) {
      void writeAudit({
        operator_id: entry.operatorId,
        operator_name: entry.operatorName,
        action: entry.action,
        target_type: entry.targetType,
        target_id: entry.targetId,
        summary: entry.summary,
        details: entry.details,
      });
      return;
    }
    const fullLog: SecurityAuditLog = {
      ...entry,
      id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
    };
    setAuditLogs((prev) => [fullLog, ...prev].slice(0, 200));
    googleSheetsSync.syncSecurityAudit(fullLog);
  }, []);

  // --------------------------------------------------------------------------
  // Vehicle Registry CRUD
  // --------------------------------------------------------------------------
  const addVehicle = useCallback(
    async (
      input: Omit<VehicleRecord, "id" | "createdAt" | "updatedAt">,
    ): Promise<VehicleRecord> => {
      const now = new Date().toISOString();
      const newVehicle: VehicleRecord = {
        ...input,
        // Long enough that two computers sharing a sheet do not pick the same one
        id: `VEH-${newUuid().slice(0, 8).toUpperCase()}`,
        createdAt: now,
        updatedAt: now,
      };

      setVehicles((prev) => [newVehicle, ...prev]);
      googleSheetsSync.syncVehicleMaster(newVehicle);
      logAudit({
        operatorId: "OP-01",
        operatorName: "Security Operator",
        action: "vehicle_created",
        targetType: "vehicle",
        targetId: newVehicle.id,
        summary: `Registered vehicle ${newVehicle.registrationNumber} (${newVehicle.vehicleCategory}) to ${newVehicle.ownerName}.`,
        details: { vehicle: newVehicle },
      });

      toast.success(`Vehicle ${newVehicle.registrationNumber} registered successfully`);
      return newVehicle;
    },
    [logAudit],
  );

  const addVehicles = useCallback(
    (inputs: Array<Omit<VehicleRecord, "id" | "createdAt" | "updatedAt">>) => {
      const now = new Date().toISOString();
      const added = inputs.map((input) => ({
        ...input,
        id: `VEH-${newUuid().slice(0, 8).toUpperCase()}`,
        createdAt: now,
        updatedAt: now,
      }));
      setVehicles((prev) => [...added, ...prev]);
      for (const vehicle of added) googleSheetsSync.syncVehicleMaster(vehicle);
      logAudit({
        operatorId: "OP-01",
        operatorName: "Security Operator",
        action: "vehicle_created",
        targetType: "vehicle",
        targetId: added[0]?.id ?? "",
        summary: `Registered ${added.length} vehicles from a file.`,
        details: { plates: added.map((v) => v.registrationNumber) },
      });
    },
    [logAudit],
  );

  const updateVehicle = useCallback(
    async (id: string, patch: Partial<VehicleRecord>): Promise<VehicleRecord> => {
      const now = new Date().toISOString();
      const target = latest.current.vehicles.find((v) => v.id === id);
      if (!target) {
        throw new Error(`Vehicle ${id} not found.`);
      }
      const updated: VehicleRecord = { ...target, ...patch, updatedAt: now };
      setVehicles((prev) =>
        prev.map((v) => (v.id === id ? { ...v, ...patch, updatedAt: now } : v)),
      );

      googleSheetsSync.syncVehicleMaster(updated);

      logAudit({
        operatorId: "OP-01",
        operatorName: "Security Operator",
        action: "vehicle_updated",
        targetType: "vehicle",
        targetId: id,
        summary: `Updated vehicle record for ${updated.registrationNumber}.`,
        details: { patch },
      });

      toast.success(`Vehicle ${updated.registrationNumber} updated`);
      return updated;
    },
    [logAudit],
  );

  const deleteVehicle = useCallback(
    async (id: string): Promise<void> => {
      const target = vehicles.find((v) => v.id === id);
      setVehicles((prev) => prev.filter((v) => v.id !== id));

      if (target) {
        if (target.shared) googleSheetsSync.enqueue("deleteVehicle", { id });
        logAudit({
          operatorId: "OP-01",
          operatorName: "Security Operator",
          action: "vehicle_deleted",
          targetType: "vehicle",
          targetId: id,
          summary: `Deleted vehicle record for ${target.registrationNumber} (${target.ownerName}).`,
          details: { deletedVehicle: target },
        });
        toast.info(`Vehicle ${target.registrationNumber} removed from registry`);
      }
    },
    [vehicles, logAudit],
  );

  const setSharedVehicles = useCallback((shared: VehicleRecord[]) => {
    const plates = new Set(shared.map((v) => v.normalizedPlate));
    setVehicles((prev) => {
      const own = prev.filter((v) => !v.shared && !plates.has(plateKey(v.registrationNumber)));
      return shared.length === 0 && own.length === prev.length ? prev : [...shared, ...own];
    });
  }, []);

  const toggleVehicleStatus = useCallback(
    async (id: string, status: VehicleStatus): Promise<void> => {
      await updateVehicle(id, { status });
    },
    [updateVehicle],
  );

  // --------------------------------------------------------------------------
  // Blacklist Management
  // --------------------------------------------------------------------------
  const addToBlacklist = useCallback(
    async (
      input: Omit<BlacklistRecord, "id" | "createdAt" | "updatedAt">,
    ): Promise<BlacklistRecord> => {
      const now = new Date().toISOString();
      const newEntry: BlacklistRecord = {
        ...input,
        // Four digits of the clock could match an older entry.
        id: `BL-${newUuid().slice(0, 8).toUpperCase()}`,
        createdAt: now,
        updatedAt: now,
      };

      setBlacklist((prev) => [newEntry, ...prev]);
      googleSheetsSync.syncBlacklist(newEntry);
      logAudit({
        operatorId: "OP-01",
        operatorName: input.addedBy,
        action: "blacklist_add",
        targetType: "blacklist",
        targetId: newEntry.vehicleNumber,
        summary: `Added ${newEntry.vehicleNumber} to Blacklist (${newEntry.threatLevel}): ${newEntry.reason}`,
        details: { blacklistEntry: newEntry },
      });

      toast.error(
        `Added ${newEntry.vehicleNumber} to Security Blacklist (${newEntry.threatLevel})`,
      );
      return newEntry;
    },
    [logAudit],
  );

  const updateBlacklist = useCallback(
    async (id: string, patch: Partial<BlacklistRecord>): Promise<BlacklistRecord> => {
      const now = new Date().toISOString();
      const target = latest.current.blacklist.find((b) => b.id === id);
      if (!target) {
        throw new Error(`Blacklist entry ${id} not found.`);
      }
      const updated: BlacklistRecord = { ...target, ...patch, updatedAt: now };
      setBlacklist((prev) =>
        prev.map((b) => (b.id === id ? { ...b, ...patch, updatedAt: now } : b)),
      );

      googleSheetsSync.syncBlacklist(updated);

      logAudit({
        operatorId: "OP-01",
        operatorName: "Security Officer",
        action: "blacklist_add",
        targetType: "blacklist",
        targetId: updated.vehicleNumber,
        summary: `Updated blacklist parameters for ${updated.vehicleNumber}.`,
        details: { patch },
      });

      toast.info(`Updated blacklist record for ${updated.vehicleNumber}`);
      return updated;
    },
    [logAudit],
  );

  const resolveBlacklist = useCallback(
    async (id: string, notes: string): Promise<void> => {
      const target = blacklist.find((b) => b.id === id);
      if (!target) return;

      const updated = await updateBlacklist(id, {
        status: "RESOLVED",
        supportingEvidence:
          `${target.supportingEvidence || ""}\n[Resolution notes]: ${notes}`.trim(),
      });

      logAudit({
        operatorId: "OP-01",
        operatorName: "Security Supervisor",
        action: "blacklist_remove",
        targetType: "blacklist",
        targetId: target.vehicleNumber,
        summary: `Resolved blacklist status for ${target.vehicleNumber}. Reason: ${notes}`,
        details: { resolutionNotes: notes },
      });

      toast.success(`Blacklist flag resolved for ${target.vehicleNumber}`);
    },
    [blacklist, updateBlacklist, logAudit],
  );

  const deleteFromBlacklist = useCallback(
    async (id: string): Promise<void> => {
      const target = blacklist.find((b) => b.id === id);
      setBlacklist((prev) => prev.filter((b) => b.id !== id));

      if (target) {
        logAudit({
          operatorId: "OP-01",
          operatorName: "Security Administrator",
          action: "blacklist_remove",
          targetType: "blacklist",
          targetId: target.vehicleNumber,
          summary: `Permanently expunged ${target.vehicleNumber} from blacklist database.`,
          details: { removedEntry: target },
        });
        toast.info(`Expunged ${target.vehicleNumber} from blacklist`);
      }
    },
    [blacklist, logAudit],
  );

  // --------------------------------------------------------------------------
  // Security Alert Engine
  // --------------------------------------------------------------------------
  const triggerSecurityAlert = useCallback(
    (alert: SecurityAlert) => {
      setSecurityAlerts((prev) => [alert, ...prev]);
      googleSheetsSync.syncSecurityAlert(alert);

      // Play audio chime / siren
      alertAudio.playAlertSound(alert.threatLevel);

      // Trigger full-screen alert overlay for Critical and Warning threats
      if (alert.threatLevel === "Critical" || alert.threatLevel === "Warning") {
        setActiveFullScreenAlert(alert);
      }

      logAudit({
        operatorId: "SYSTEM",
        operatorName: "ANPR Security Alert Engine",
        action: "alert_ack",
        targetType: "alert",
        targetId: alert.id,
        summary: `SECURITY ALERT: ${alert.threatLevel} alert triggered for ${alert.vehicleNumber} at ${alert.cameraName}.`,
        details: { alert },
      });

      toast.error(`SECURITY ALERT: ${alert.vehicleNumber} (${alert.threatLevel})`, {
        description: `${alert.reason} · Camera: ${alert.cameraName}`,
        duration: 8000,
      });
    },
    [logAudit],
  );

  const acknowledgeAlert = useCallback(
    (alertId: string, operatorName = "Security Operator") => {
      const now = new Date().toISOString();
      const target = securityAlerts.find((a) => a.id === alertId);
      setSecurityAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId
            ? {
                ...a,
                status: "ACKNOWLEDGED" as AlertStatus,
                acknowledgedBy: operatorName,
                acknowledgedAt: now,
              }
            : a,
        ),
      );
      if (target) {
        googleSheetsSync.syncSecurityAlert({
          ...target,
          status: "ACKNOWLEDGED",
          acknowledgedBy: operatorName,
          acknowledgedAt: now,
        });
      }

      logAudit({
        operatorId: "OP-01",
        operatorName,
        action: "alert_ack",
        targetType: "alert",
        targetId: alertId,
        summary: `${operatorName} acknowledged security alert ${alertId}.`,
        details: { alertId, operatorName },
      });

      toast.info(`Alert ${alertId} acknowledged by ${operatorName}`);
    },
    [securityAlerts, logAudit],
  );

  const resolveAlert = useCallback(
    (alertId: string, resolutionNotes: string, operatorName = "Security Supervisor") => {
      const now = new Date().toISOString();
      const target = securityAlerts.find((a) => a.id === alertId);
      setSecurityAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId
            ? {
                ...a,
                status: "RESOLVED" as AlertStatus,
                resolvedBy: operatorName,
                resolvedAt: now,
                resolutionNotes,
              }
            : a,
        ),
      );
      if (target) {
        googleSheetsSync.syncSecurityAlert({
          ...target,
          status: "RESOLVED",
          resolvedBy: operatorName,
          resolvedAt: now,
          resolutionNotes,
        });
      }

      if (activeFullScreenAlert?.id === alertId) {
        setActiveFullScreenAlert(null);
      }

      logAudit({
        operatorId: "OP-01",
        operatorName,
        action: "alert_resolve",
        targetType: "alert",
        targetId: alertId,
        summary: `${operatorName} resolved security alert ${alertId}. Action: ${resolutionNotes}`,
        details: { alertId, resolutionNotes, operatorName },
      });

      toast.success(`Security alert ${alertId} resolved`);
    },
    [securityAlerts, activeFullScreenAlert, logAudit],
  );

  const dismissFullScreenAlert = useCallback(() => {
    setActiveFullScreenAlert(null);
  }, []);

  // --------------------------------------------------------------------------
  // Barrier Gate Operations
  // --------------------------------------------------------------------------
  const operateGate = useCallback(
    (
      gateId: string,
      action: "OPEN" | "CLOSE" | "HOLD_CLOSED" | "EMERGENCY_LOCK",
      operatorName = "Security Operator",
      authorizationPin?: string,
      reason?: string,
    ): boolean => {
      const targetGate = barrierGates.find((g) => g.gateId === gateId);
      if (!targetGate) {
        toast.error(`Gate ${gateId} not found`);
        return false;
      }

      try {
        const { gate: updatedGate, auditLog } = executeGateCommand(targetGate, {
          gateId,
          action,
          operatorId: "OP-01",
          operatorName,
          authorizationPin,
          reason,
        });

        setBarrierGates((prev) => prev.map((g) => (g.gateId === gateId ? updatedGate : g)));
        googleSheetsSync.syncBarrierGate(updatedGate);
        logAudit(auditLog);
        toast.success(`Gate ${targetGate.name}: ${action} executed`);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Gate command failed";
        toast.error("Barrier Command Rejected", { description: msg });
        return false;
      }
    },
    [barrierGates, logAudit],
  );

  const setGateMode = useCallback(
    (gateId: string, mode: GateMode, operatorName = "Security Operator") => {
      const targetGate = barrierGates.find((g) => g.gateId === gateId);
      if (!targetGate) return;

      const { gate: updatedGate, auditLog } = toggleGateOperationalMode(
        targetGate,
        mode,
        operatorName,
      );
      setBarrierGates((prev) => prev.map((g) => (g.gateId === gateId ? updatedGate : g)));
      googleSheetsSync.syncBarrierGate(updatedGate);
      logAudit(auditLog);
      toast.info(`${targetGate.name} switched to ${mode} mode`);
    },
    [barrierGates, logAudit],
  );

  // --------------------------------------------------------------------------
  // Movement & Visits Engine
  // --------------------------------------------------------------------------
  const recordMovementFromDetection = useCallback(
    (detection: DetectionRecord) => {
      const camera = cameras.find(
        (c) => c.cameraId === detection.cameraId || c.id === detection.cameraId,
      ) ?? {
        id: detection.cameraId,
        cameraId: detection.cameraId,
        name: detection.cameraName,
        location: detection.cameraLocation,
        zone: detection.zone,
        ipAddress: "127.0.0.1",
        direction: "Bidirectional" as const,
        streamType: "simulated" as const,
        streamUrl: "",
        resolution: "1920x1080",
        fps: 30,
        status: "ONLINE" as const,
        enabled: true,
        installationDate: "2026-01-01",
        lastHeartbeat: new Date().toISOString(),
        description: "",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const result = processMovementEvent(
        detection,
        camera,
        vehicles,
        blacklist,
        activeVisits,
        visits,
        feeConfig,
      );

      if (result.securityAlert) {
        // The camera re-reads a waiting vehicle continuously; that is still one attempt.
        if (isRepeatBlockedAlert(result.securityAlert, securityAlerts)) return;
        triggerSecurityAlert(result.securityAlert);
        googleSheetsSync.syncDetection(detection);
      }

      if (result.updatedVisit && result.newVisit) {
        const closedPrior = result.updatedVisit;
        const openedNew = result.newVisit;
        setVisits((prev) => [
          openedNew,
          ...prev.map((v) => (v.id === closedPrior.id ? closedPrior : v)),
        ]);
        googleSheetsSync.syncMovement(closedPrior);
        googleSheetsSync.syncMovement(openedNew);
        googleSheetsSync.syncCurrentlyParked([
          openedNew,
          ...activeVisits.filter((v) => v.id !== closedPrior.id),
        ]);
        googleSheetsSync.syncDetection(detection);
        toast.warning(`Movement: ${openedNew.plateNumber} (${result.actionReason})`);
      } else if (result.newVisit) {
        setVisits((prev) => [result.newVisit!, ...prev]);
        googleSheetsSync.syncMovement(result.newVisit);
        googleSheetsSync.syncCurrentlyParked([result.newVisit, ...activeVisits]);
        googleSheetsSync.syncDetection(detection);
        toast.info(`Movement: ${result.newVisit.plateNumber} (${result.actionReason})`);
      } else if (result.updatedVisit) {
        setVisits((prev) =>
          prev.map((v) => (v.id === result.updatedVisit!.id ? result.updatedVisit! : v)),
        );
        googleSheetsSync.syncMovement(result.updatedVisit);
        googleSheetsSync.syncCurrentlyParked(
          activeVisits.filter((v) => v.id !== result.updatedVisit!.id),
        );
        googleSheetsSync.syncDetection(detection);
        toast.info(`Movement: ${result.updatedVisit.plateNumber} (${result.actionReason})`);
      }

      // Check corresponding barrier gate for automated actuation
      const gate = barrierGates.find(
        (g) => g.cameraId === camera.cameraId || g.cameraId === camera.id,
      );
      if (gate && gate.mode === "AUTOMATIC") {
        if (result.barrierAction === "OPEN") {
          operateGate(
            gate.gateId,
            "OPEN",
            "SYSTEM_AUTO_ANPR",
            undefined,
            "Automated ANPR Clearance",
          );
        } else if (result.barrierAction === "HOLD_CLOSED") {
          operateGate(
            gate.gateId,
            "HOLD_CLOSED",
            "SYSTEM_AUTO_ANPR",
            undefined,
            result.actionReason,
          );
        }
      }
    },
    [
      cameras,
      vehicles,
      blacklist,
      activeVisits,
      visits,
      feeConfig,
      securityAlerts,
      triggerSecurityAlert,
      barrierGates,
      operateGate,
    ],
  );

  const manualCheckoutVisit = useCallback(
    (visitId: string, notes = "Manual Checkout by Operator") => {
      const now = new Date().toISOString();
      setVisits((prev) =>
        prev.map((v) => {
          if (v.id !== visitId) return v;
          const durationMinutes = Math.max(
            0,
            Math.round((new Date(now).getTime() - new Date(v.entryTimestamp).getTime()) / 60000),
          );
          const hours = Math.floor(durationMinutes / 60);
          const mins = durationMinutes % 60;
          const durationFormatted = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

          const updatedRecord = {
            ...v,
            exitTimestamp: now,
            exitCameraId: "MANUAL-OPERATOR",
            exitCameraName: "Operator Manual Checkout Desk",
            status: "COMPLETED" as const,
            durationMinutes,
            durationFormatted,
            notes: `${v.notes || ""} [${notes}]`.trim(),
            updatedAt: now,
          };
          googleSheetsSync.syncMovement(updatedRecord);
          return updatedRecord;
        }),
      );

      googleSheetsSync.syncCurrentlyParked(activeVisits.filter((v) => v.id !== visitId));

      logAudit({
        operatorId: "OP-01",
        operatorName: "Security Operator",
        action: "manual_entry_exit_modification",
        targetType: "visit",
        targetId: visitId,
        summary: `Manually checked out active visit ${visitId}. Notes: ${notes}`,
        details: { visitId, notes },
      });

      toast.success("Vehicle checked out successfully");
    },
    [activeVisits, logAudit],
  );

  const manualEditVisit = useCallback(
    (visitId: string, patch: Partial<VehicleMovementRecord>) => {
      const now = new Date().toISOString();
      setVisits((prev) =>
        prev.map((v) => (v.id === visitId ? { ...v, ...patch, updatedAt: now } : v)),
      );

      logAudit({
        operatorId: "OP-01",
        operatorName: "Security Operator",
        action: "manual_entry_exit_modification",
        targetType: "visit",
        targetId: visitId,
        summary: `Manually modified visit record ${visitId}.`,
        details: { patch },
      });

      toast.info("Visit record updated");
    },
    [logAudit],
  );

  const value: RegistryContextValue = {
    vehicles,
    visits,
    activeVisits,
    completedVisits,
    blacklist,
    securityAlerts,
    activeFullScreenAlert,
    barrierGates,
    auditLogs,
    feeConfig,
    currentlyParkedSummary,
    addVehicle,
    addVehicles,
    updateVehicle,
    deleteVehicle,
    setSharedVehicles,
    toggleVehicleStatus,
    recordMovementFromDetection,
    manualCheckoutVisit,
    manualEditVisit,
    addToBlacklist,
    updateBlacklist,
    resolveBlacklist,
    deleteFromBlacklist,
    triggerSecurityAlert,
    acknowledgeAlert,
    resolveAlert,
    dismissFullScreenAlert,
    operateGate,
    setGateMode,
    isAudioMuted,
    toggleAudioMute,
  };

  return <RegistryContext.Provider value={value}>{children}</RegistryContext.Provider>;
}

export function useRegistry(): RegistryContextValue {
  const ctx = useContext(RegistryContext);
  if (!ctx) {
    throw new Error("useRegistry must be used within a RegistryProvider");
  }
  return ctx;
}
