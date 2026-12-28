// ============================================================================
// Enterprise Security Intelligence Platform — Phase 5
// Vehicle Attribute Mismatch, Cloned Plate (Impossible Travel), Operational
// Anomalies & Centralized 13-Class Alert Deduplication Engine
// (Sections 17, 18, 28)
// ============================================================================

import type { DetectionRecord, VehicleColor, VehicleType } from "./anpr-types";
import type {
  EnterpriseVehicleClass,
  OrganizationRecord,
  VehicleAccessPermission,
} from "./master-data-types";
import { compactPlateKey, evaluateVehicleAccessPermission } from "./master-data-engine";
import type { BlacklistRecord, VehicleMovementRecord, VehicleRecord } from "./registry-types";

export type AlertSeverityLevel = "Informational" | "Low" | "Medium" | "High" | "Critical";

export type EnterpriseAlertType =
  | "vehicle_type_mismatch"
  | "vehicle_color_mismatch"
  | "cloned_plate_impossible_travel"
  | "low_confidence_repeat"
  | "unauthorized_vehicle_entry"
  | "after_hours_entry"
  | "unauthorized_gate"
  | "unauthorized_location"
  | "expired_authorization"
  | "excessive_parking_duration"
  | "unresolved_movement"
  | "schedule_deviation"
  | "watchlisted_vehicle"
  | "anti_passback"
  | "repeated_denied"
  | "unregistered_vehicle"
  | "visitor_overstay"
  | "expired_visitor_pass"
  | "restricted_area_access"
  | "camera_offline"
  | "sensor_failure"
  | "excessive_gate_queue"
  | "parking_capacity_exceeded";

export type FalsePositiveCategory =
  | "lighting_glare"
  | "ocr_misread"
  | "authorized_repaint"
  | "camera_angle"
  | "vehicle_classifier_error"
  | "sensor_noise"
  | "other";

export type LightingCondition = "daylight" | "normal" | "low_lux" | "night_ir" | "glare";

export interface AnomalyRuleConfig {
  id: string;
  ruleCode: string;
  name: string;
  alertType: EnterpriseAlertType;
  enabled: boolean;
  severity: AlertSeverityLevel;
  appliesToClasses: EnterpriseVehicleClass[]; // empty = all classes
  locationIds: string[]; // empty = all locations
  minAnprConfidence: number; // default 75
  minAttributeConfidence: number; // default 75
  maxPlausibleSpeedKmh?: number; // default 140
  maxParkingMinutes?: number; // default 720
  lowConfidenceRepeatThreshold?: number; // default 3
  suppressLowLuxColorMismatch?: boolean; // default true
}

export interface EnterpriseAlertRecord {
  id: string;
  dedupKey: string;
  alertType: EnterpriseAlertType;
  severity: AlertSeverityLevel;
  status:
    | "open"
    | "acknowledged"
    | "assigned"
    | "escalated"
    | "false_positive"
    | "converted_to_incident"
    | "closed";
  occurrenceCount: number;
  plateNumber: string;
  locationId: string;
  locationName: string;
  cameraId: string;
  cameraName: string;
  timestamp: string;
  lastSeenAt: string;
  title: string;
  description: string;
  expectedAttributes: Record<string, string | number | null>;
  observedAttributes: Record<string, string | number | null>;
  previousImageUrl: string | null;
  currentImageUrl: string | null;
  plateCropUrl: string | null;
  confidence: number;
  recommendedAction: string;
  verificationNotice: string;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  assignedTo: string | null;
  falsePositiveReason: FalsePositiveCategory | null;
  falsePositiveNotes: string | null;
  linkedIncidentId: string | null;
}

export const DEFAULT_ANOMALY_RULES: AnomalyRuleConfig[] = [
  {
    id: "RULE-TYPE-MISMATCH",
    ruleCode: "ATTR_TYPE_MISMATCH",
    name: "Vehicle Type Mismatch (e.g. Car Plate on Truck/Van)",
    alertType: "vehicle_type_mismatch",
    enabled: true,
    severity: "High",
    appliesToClasses: [],
    locationIds: [],
    minAnprConfidence: 80,
    minAttributeConfidence: 75,
  },
  {
    id: "RULE-COLOR-MISMATCH",
    ruleCode: "ATTR_COLOR_MISMATCH",
    name: "Vehicle Colour Discrepancy (Lighting-Tolerant)",
    alertType: "vehicle_color_mismatch",
    enabled: true,
    severity: "Medium",
    appliesToClasses: [],
    locationIds: [],
    minAnprConfidence: 80,
    minAttributeConfidence: 75,
    suppressLowLuxColorMismatch: true,
  },
  {
    id: "RULE-CLONED-TRAVEL",
    ruleCode: "CLONED_IMPOSSIBLE_TRAVEL",
    name: "Potential Cloned Plate (Impossible Cross-Location Travel)",
    alertType: "cloned_plate_impossible_travel",
    enabled: true,
    severity: "Critical",
    appliesToClasses: [],
    locationIds: [],
    minAnprConfidence: 85,
    minAttributeConfidence: 0,
    maxPlausibleSpeedKmh: 140,
  },
  {
    id: "RULE-LOW-CONF",
    ruleCode: "LOW_CONF_REPEAT",
    name: "Repeated Low-Confidence / Obscured Number Plate",
    alertType: "low_confidence_repeat",
    enabled: true,
    severity: "Low",
    appliesToClasses: [],
    locationIds: [],
    minAnprConfidence: 0,
    minAttributeConfidence: 0,
    lowConfidenceRepeatThreshold: 3,
  },
  {
    id: "RULE-EXPIRED-AUTH",
    ruleCode: "EXPIRED_VEHICLE_PERMIT",
    name: "Vehicle Entry After Access Expiry",
    alertType: "expired_authorization",
    enabled: true,
    severity: "High",
    appliesToClasses: [],
    locationIds: [],
    minAnprConfidence: 75,
    minAttributeConfidence: 0,
  },
  {
    id: "RULE-AFTER-HOURS",
    ruleCode: "AFTER_HOURS_ENTRY",
    name: "Unexpected After-Hours Vehicle Entry",
    alertType: "after_hours_entry",
    enabled: true,
    severity: "Medium",
    appliesToClasses: ["Contractor", "Vendor", "Delivery", "Visitor"],
    locationIds: [],
    minAnprConfidence: 75,
    minAttributeConfidence: 0,
  },
  {
    id: "RULE-LONG-PARKING",
    ruleCode: "EXCESSIVE_PARKING",
    name: "Unusually Long Parking Duration",
    alertType: "excessive_parking_duration",
    enabled: true,
    severity: "Medium",
    appliesToClasses: ["Visitor", "Delivery", "Contractor"],
    locationIds: [],
    minAnprConfidence: 70,
    minAttributeConfidence: 0,
    maxParkingMinutes: 720,
  },
];

/**
 * Color groups that frequently confuse cameras under sodium-vapor, IR, or low-lux night lighting.
 */
const LIGHTING_CONFUSABLE_GROUPS: ReadonlyArray<ReadonlySet<string>> = [
  new Set(["white", "silver", "grey", "gray"]),
  new Set(["black", "blue", "brown", "grey", "gray"]),
  new Set(["red", "brown"]),
];

export function areColorsConfusableUnderPoorLighting(colorA: string, colorB: string): boolean {
  const a = colorA.trim().toLowerCase();
  const b = colorB.trim().toLowerCase();
  if (a === b || a === "unknown" || b === "unknown") return true;
  return LIGHTING_CONFUSABLE_GROUPS.some((grp) => grp.has(a) && grp.has(b));
}

/**
 * Great-circle Haversine distance in kilometers between two GPS coordinates.
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface SiteCoordinates {
  locationId: string;
  locationName: string;
  latitude: number | null;
  longitude: number | null;
}

const VERIFICATION_DISCLAIMER =
  "Potential discrepancy requiring officer verification (account for OCR errors, lighting conditions, camera angles, or legitimate vehicle changes). Not proof of criminal activity.";

/**
 * Evaluates Section 17 attribute mismatches & cloned-plate anomalies for a detection.
 */
export function evaluateAttributeMismatches(params: {
  detection: DetectionRecord;
  registeredVehicle: VehicleRecord | null;
  historicalDetections: DetectionRecord[];
  rules?: AnomalyRuleConfig[];
  lightingCondition?: LightingCondition;
  vehicleTypeConfidence?: number;
  vehicleColorConfidence?: number;
  currentSite?: SiteCoordinates;
  previousSiteByCameraId?: Map<string, SiteCoordinates>;
  confirmedRepaintColors?: string[];
}): EnterpriseAlertRecord[] {
  const rules = params.rules ?? DEFAULT_ANOMALY_RULES;
  const det = params.detection;
  const plateKey = compactPlateKey(det.plateNumber);
  const lighting = params.lightingCondition ?? "normal";
  const typeConf = params.vehicleTypeConfidence ?? det.confidence;
  const colorConf = params.vehicleColorConfidence ?? det.confidence;
  const alerts: EnterpriseAlertRecord[] = [];

  const prevSamePlate = params.historicalDetections
    .filter((d) => d.id !== det.id && compactPlateKey(d.plateNumber) === plateKey)
    .sort(
      (a, b) => new Date(b.detectionTimestamp).getTime() - new Date(a.detectionTimestamp).getTime(),
    );

  const baselineDet =
    prevSamePlate.find(
      (d) => d.verificationStatus === "verified" || d.verificationStatus === "manually_corrected",
    ) ?? prevSamePlate[0];

  const expectedType: VehicleType | null =
    params.registeredVehicle?.vehicleType ?? baselineDet?.vehicleType ?? null;
  const expectedColor: VehicleColor | null =
    params.registeredVehicle?.vehicleColor ?? baselineDet?.vehicleColor ?? null;

  // 1. Vehicle Type Mismatch (e.g., registered Car plate detected on a Truck or Van)
  const typeRule = rules.find((r) => r.alertType === "vehicle_type_mismatch" && r.enabled);
  if (
    typeRule &&
    expectedType &&
    det.vehicleType !== "Other" &&
    expectedType !== "Other" &&
    det.vehicleType !== expectedType &&
    det.confidence >= typeRule.minAnprConfidence &&
    typeConf >= typeRule.minAttributeConfidence
  ) {
    // Escalate severity when light passenger plate appears on heavy/cargo class
    const majorClassShift =
      (["Car", "SUV", "Motorcycle"].includes(expectedType) &&
        ["Truck", "Van", "Bus", "Commercial"].includes(det.vehicleType)) ||
      (["Truck", "Bus", "Commercial"].includes(expectedType) &&
        ["Car", "Motorcycle"].includes(det.vehicleType));

    alerts.push({
      id: `ALR-TYPE-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      dedupKey: `type_mismatch:${plateKey}:${det.vehicleType}`,
      alertType: "vehicle_type_mismatch",
      severity: majorClassShift ? "Critical" : typeRule.severity,
      status: "open",
      occurrenceCount: 1,
      plateNumber: det.plateNumber,
      locationId: params.currentSite?.locationId ?? det.cameraLocation,
      locationName: params.currentSite?.locationName ?? det.cameraLocation,
      cameraId: det.cameraId,
      cameraName: det.cameraName,
      timestamp: det.detectionTimestamp,
      lastSeenAt: det.detectionTimestamp,
      title: `Vehicle Type Mismatch: ${det.plateNumber} (${expectedType} → ${det.vehicleType})`,
      description: `Registered/baseline ${expectedType} plate ${det.plateNumber} was observed on a ${det.vehicleType} at ${det.cameraName} (ANPR ${det.confidence}%, Type ${typeConf}%).`,
      expectedAttributes: { vehicleType: expectedType, vehicleColor: expectedColor },
      observedAttributes: {
        vehicleType: det.vehicleType,
        vehicleColor: det.vehicleColor,
        lightingCondition: lighting,
      },
      previousImageUrl: baselineDet?.vehicleSnapshotUrl ?? null,
      currentImageUrl: det.vehicleSnapshotUrl,
      plateCropUrl: det.plateSnapshotUrl,
      confidence: Math.min(det.confidence, typeConf),
      recommendedAction:
        "Compare baseline vs current images side-by-side; verify registration card or correct OCR/classifier misread.",
      verificationNotice: VERIFICATION_DISCLAIMER,
      acknowledgedBy: null,
      acknowledgedAt: null,
      assignedTo: null,
      falsePositiveReason: null,
      falsePositiveNotes: null,
      linkedIncidentId: null,
    });
  }

  // 2. Vehicle Colour Mismatch (Accounting for Low-Lux Lighting & Legitimate Repaints)
  const colorRule = rules.find((r) => r.alertType === "vehicle_color_mismatch" && r.enabled);
  if (
    colorRule &&
    expectedColor &&
    expectedColor !== "Unknown" &&
    det.vehicleColor !== "Unknown" &&
    det.vehicleColor.toLowerCase() !== expectedColor.toLowerCase() &&
    !(params.confirmedRepaintColors ?? [])
      .map((c) => c.toLowerCase())
      .includes(det.vehicleColor.toLowerCase()) &&
    det.confidence >= colorRule.minAnprConfidence &&
    colorConf >= colorRule.minAttributeConfidence
  ) {
    const isPoorLighting =
      lighting === "low_lux" || lighting === "night_ir" || lighting === "glare";
    const isConfusable = areColorsConfusableUnderPoorLighting(expectedColor, det.vehicleColor);

    // Suppress noisy low-lux color shift when lighting makes White/Silver/Grey indistinguishable
    if (!(isPoorLighting && isConfusable && (colorRule.suppressLowLuxColorMismatch ?? true))) {
      alerts.push({
        id: `ALR-COLOR-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        dedupKey: `color_mismatch:${plateKey}:${det.vehicleColor}`,
        alertType: "vehicle_color_mismatch",
        severity: isPoorLighting || isConfusable ? "Informational" : colorRule.severity,
        status: "open",
        occurrenceCount: 1,
        plateNumber: det.plateNumber,
        locationId: params.currentSite?.locationId ?? det.cameraLocation,
        locationName: params.currentSite?.locationName ?? det.cameraLocation,
        cameraId: det.cameraId,
        cameraName: det.cameraName,
        timestamp: det.detectionTimestamp,
        lastSeenAt: det.detectionTimestamp,
        title: `Vehicle Colour Discrepancy: ${det.plateNumber} (${expectedColor} → ${det.vehicleColor})`,
        description: `Expected ${expectedColor} vehicle observed as ${det.vehicleColor} under ${lighting} lighting at ${det.cameraName}.`,
        expectedAttributes: { vehicleType: expectedType, vehicleColor: expectedColor },
        observedAttributes: {
          vehicleType: det.vehicleType,
          vehicleColor: det.vehicleColor,
          lightingCondition: lighting,
        },
        previousImageUrl: baselineDet?.vehicleSnapshotUrl ?? null,
        currentImageUrl: det.vehicleSnapshotUrl,
        plateCropUrl: det.plateSnapshotUrl,
        confidence: Math.min(det.confidence, colorConf),
        recommendedAction:
          "Inspect lighting conditions and side-by-side frames; mark as Authorized Repaint or False Positive (Lighting) if benign.",
        verificationNotice: VERIFICATION_DISCLAIMER,
        acknowledgedBy: null,
        acknowledgedAt: null,
        assignedTo: null,
        falsePositiveReason: null,
        falsePositiveNotes: null,
        linkedIncidentId: null,
      });
    }
  }

  // 3. Geographically Incompatible Locations (Potential Cloned Number Plate)
  const cloneRule = rules.find(
    (r) => r.alertType === "cloned_plate_impossible_travel" && r.enabled,
  );
  if (
    cloneRule &&
    params.currentSite?.latitude != null &&
    params.currentSite?.longitude != null &&
    params.previousSiteByCameraId &&
    det.confidence >= cloneRule.minAnprConfidence
  ) {
    const maxSpeed = cloneRule.maxPlausibleSpeedKmh ?? 140;
    const prev = prevSamePlate.find((d) => d.confidence >= cloneRule.minAnprConfidence);
    if (prev) {
      const prevSite = params.previousSiteByCameraId.get(prev.cameraId);
      if (
        prevSite &&
        prevSite.locationId !== params.currentSite.locationId &&
        prevSite.latitude != null &&
        prevSite.longitude != null
      ) {
        const distKm = haversineDistanceKm(
          prevSite.latitude,
          prevSite.longitude,
          params.currentSite.latitude,
          params.currentSite.longitude,
        );
        const deltaHours =
          Math.abs(
            new Date(det.detectionTimestamp).getTime() -
              new Date(prev.detectionTimestamp).getTime(),
          ) / 3_600_000;
        const requiredKmh = deltaHours > 0 ? distKm / deltaHours : distKm > 2 ? 9999 : 0;

        if (distKm >= 5 && requiredKmh > maxSpeed) {
          alerts.push({
            id: `ALR-CLONE-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            dedupKey: `cloned_plate:${plateKey}:${prevSite.locationId}:${params.currentSite.locationId}`,
            alertType: "cloned_plate_impossible_travel",
            severity: "Critical",
            status: "open",
            occurrenceCount: 1,
            plateNumber: det.plateNumber,
            locationId: params.currentSite.locationId,
            locationName: params.currentSite.locationName,
            cameraId: det.cameraId,
            cameraName: det.cameraName,
            timestamp: det.detectionTimestamp,
            lastSeenAt: det.detectionTimestamp,
            title: `Potential Cloned Plate (Impossible Travel): ${det.plateNumber}`,
            description: `Detected at ${prevSite.locationName} and ${params.currentSite.locationName} (${Math.round(distKm)} km apart) within ${Math.round(deltaHours * 60)} min (implied ${Math.round(requiredKmh)} km/h > ${maxSpeed} km/h limit).`,
            expectedAttributes: {
              previousLocation: prevSite.locationName,
              previousTime: prev.detectionTimestamp,
              maxPlausibleKmh: maxSpeed,
            },
            observedAttributes: {
              currentLocation: params.currentSite.locationName,
              currentTime: det.detectionTimestamp,
              distanceKm: Math.round(distKm),
              impliedSpeedKmh: Math.round(requiredKmh),
            },
            previousImageUrl: prev.vehicleSnapshotUrl,
            currentImageUrl: det.vehicleSnapshotUrl,
            plateCropUrl: det.plateSnapshotUrl,
            confidence: Math.min(det.confidence, prev.confidence),
            recommendedAction:
              "Compare both site photos immediately; check for OCR misread on either site before escalating to SOC Incident.",
            verificationNotice: VERIFICATION_DISCLAIMER,
            acknowledgedBy: null,
            acknowledgedAt: null,
            assignedTo: null,
            falsePositiveReason: null,
            falsePositiveNotes: null,
            linkedIncidentId: null,
          });
        }
      }
    }
  }

  // 4. Repeated Low-Confidence / Obscured Plate Detections
  const lowConfRule = rules.find((r) => r.alertType === "low_confidence_repeat" && r.enabled);
  if (lowConfRule && det.confidence < 75) {
    const threshold = lowConfRule.lowConfidenceRepeatThreshold ?? 3;
    const recentLow = [det, ...prevSamePlate].filter((d) => d.confidence < 75);
    if (recentLow.length >= threshold) {
      alerts.push({
        id: `ALR-LOWC-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        dedupKey: `low_conf:${plateKey}:${det.cameraId}`,
        alertType: "low_confidence_repeat",
        severity: lowConfRule.severity,
        status: "open",
        occurrenceCount: recentLow.length,
        plateNumber: det.plateNumber,
        locationId: params.currentSite?.locationId ?? det.cameraLocation,
        locationName: params.currentSite?.locationName ?? det.cameraLocation,
        cameraId: det.cameraId,
        cameraName: det.cameraName,
        timestamp: det.detectionTimestamp,
        lastSeenAt: det.detectionTimestamp,
        title: `Repeated Low-Confidence / Obscured Plate: ${det.plateNumber}`,
        description: `${recentLow.length} low-confidence (<75%) reads observed. Plate may be damaged, obscured, or camera focus/lighting needs calibration.`,
        expectedAttributes: { minConfidence: 75 },
        observedAttributes: { confidence: det.confidence, occurrences: recentLow.length },
        previousImageUrl: prevSamePlate[0]?.vehicleSnapshotUrl ?? null,
        currentImageUrl: det.vehicleSnapshotUrl,
        plateCropUrl: det.plateSnapshotUrl,
        confidence: det.confidence,
        recommendedAction:
          "Inspect plate crop for damage/obstruction or schedule camera lens check.",
        verificationNotice: VERIFICATION_DISCLAIMER,
        acknowledgedBy: null,
        acknowledgedAt: null,
        assignedTo: null,
        falsePositiveReason: null,
        falsePositiveNotes: null,
        linkedIncidentId: null,
      });
    }
  }

  return alerts;
}

/**
 * Evaluates Section 18 operational anomalies (after-hours, expired authorization,
 * unauthorized gate/location, unregistered entry, watchlisted vehicle, anti-passback).
 */
export function evaluateOperationalAnomalies(params: {
  plateNumber: string;
  vehicleClass: EnterpriseVehicleClass;
  locationId: string;
  locationName: string;
  gateId: string;
  cameraId: string;
  cameraName: string;
  timestamp: string;
  snapshotUrl: string | null;
  permissions: VehicleAccessPermission[];
  organization?: OrganizationRecord;
  blacklist: BlacklistRecord[];
  activeVisits: VehicleMovementRecord[];
  rules?: AnomalyRuleConfig[];
}): EnterpriseAlertRecord[] {
  const alerts: EnterpriseAlertRecord[] = [];
  const plateKey = compactPlateKey(params.plateNumber);
  const rules = params.rules ?? DEFAULT_ANOMALY_RULES;

  const makeAlert = (
    alertType: EnterpriseAlertType,
    severity: AlertSeverityLevel,
    title: string,
    description: string,
    recommendedAction: string,
  ): EnterpriseAlertRecord => ({
    id: `ALR-OPS-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    dedupKey: `${alertType}:${plateKey}:${params.locationId}`,
    alertType,
    severity,
    status: "open",
    occurrenceCount: 1,
    plateNumber: params.plateNumber,
    locationId: params.locationId,
    locationName: params.locationName,
    cameraId: params.cameraId,
    cameraName: params.cameraName,
    timestamp: params.timestamp,
    lastSeenAt: params.timestamp,
    title,
    description,
    expectedAttributes: { locationId: params.locationId, gateId: params.gateId },
    observedAttributes: { vehicleClass: params.vehicleClass, timestamp: params.timestamp },
    previousImageUrl: null,
    currentImageUrl: params.snapshotUrl,
    plateCropUrl: null,
    confidence: 100,
    recommendedAction,
    verificationNotice:
      "Operational anomaly alert for supervisor verification; avoid automatic punitive decisions without review.",
    acknowledgedBy: null,
    acknowledgedAt: null,
    assignedTo: null,
    falsePositiveReason: null,
    falsePositiveNotes: null,
    linkedIncidentId: null,
  });

  // Watchlist check
  const bl = params.blacklist.find(
    (b) =>
      b.status === "ACTIVE" && compactPlateKey(b.normalizedPlate || b.vehicleNumber) === plateKey,
  );
  if (bl) {
    alerts.push(
      makeAlert(
        "watchlisted_vehicle",
        bl.threatLevel === "Critical" ? "Critical" : "High",
        `Watchlisted Vehicle Detected: ${params.plateNumber}`,
        bl.reason,
        "Hold barrier closed and notify Site Supervisor immediately.",
      ),
    );
  }

  // Permission check (expired, unauthorized location, unauthorized gate)
  const permCheck = evaluateVehicleAccessPermission({
    plate: params.plateNumber,
    locationId: params.locationId,
    gateId: params.gateId,
    atIso: params.timestamp,
    permissions: params.permissions,
  });
  if (!permCheck.authorized) {
    if (permCheck.reason === "EXPIRED") {
      alerts.push(
        makeAlert(
          "expired_authorization",
          "High",
          `Expired Vehicle Authorization: ${params.plateNumber}`,
          `Vehicle access permit expired on ${permCheck.matchedPermission?.validUntil?.slice(0, 10) ?? "prior date"}.`,
          "Verify renewal status with Customer Admin before permitting entry.",
        ),
      );
    } else if (permCheck.reason === "UNAUTHORIZED_LOCATION") {
      alerts.push(
        makeAlert(
          "unauthorized_location",
          "High",
          `Unauthorized Location Access: ${params.plateNumber}`,
          `Vehicle is registered for other sites but lacks access permission at ${params.locationName}.`,
          "Confirm temporary cross-site authorization with Security Supervisor.",
        ),
      );
    } else if (permCheck.reason === "UNAUTHORIZED_GATE") {
      alerts.push(
        makeAlert(
          "unauthorized_gate",
          "Medium",
          `Unauthorized Gate Usage: ${params.plateNumber}`,
          `Vehicle used gate ${params.gateId}, which is outside its permitted lanes.`,
          "Redirect driver to authorized gate lane or verify temporary gate override.",
        ),
      );
    }
  }

  // After-hours check against Organization operating hours
  const afterHoursRule = rules.find((r) => r.alertType === "after_hours_entry" && r.enabled);
  if (
    afterHoursRule &&
    params.organization &&
    !params.organization.operatingHours.allow24x7 &&
    (afterHoursRule.appliesToClasses.length === 0 ||
      afterHoursRule.appliesToClasses.includes(params.vehicleClass))
  ) {
    const dt = new Date(params.timestamp);
    const hhmm = `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
    const start = params.organization.operatingHours.weekdayStart;
    const end = params.organization.operatingHours.weekdayEnd;
    if (hhmm < start || hhmm > end) {
      alerts.push(
        makeAlert(
          "after_hours_entry",
          afterHoursRule.severity,
          `After-Hours Vehicle Entry: ${params.plateNumber}`,
          `Detected at ${hhmm}, outside configured site operating hours (${start}–${end}).`,
          "Verify after-hours work permit or emergency clearance.",
        ),
      );
    }
  }

  // Unregistered vehicle entry check (Section 18 / TC-12)
  const unregRule = rules.find((r) => r.alertType === "unregistered_vehicle");
  if (params.vehicleClass === "Unregistered" && (!unregRule || unregRule.enabled)) {
    alerts.push(
      makeAlert(
        "unregistered_vehicle",
        unregRule?.severity ?? "Low",
        `Unregistered Vehicle Entry: ${params.plateNumber}`,
        `Vehicle ${params.plateNumber} is not registered in centralized master data or active visitor passes at ${params.locationName}.`,
        "Verify driver credentials at gate and register temporary or visitor pass if authorized.",
      ),
    );
  }

  // Anti-passback violation (already active inside premises)
  const alreadyInside = params.activeVisits.find(
    (v) =>
      v.status === "ACTIVE" && compactPlateKey(v.normalizedPlate || v.plateNumber) === plateKey,
  );
  if (alreadyInside) {
    alerts.push(
      makeAlert(
        "anti_passback",
        "Medium",
        `Potential Anti-Passback Violation: ${params.plateNumber}`,
        `Vehicle entered again while already marked inside since ${alreadyInside.entryTimestamp}.`,
        "Verify whether prior exit was missed or a duplicate plate is in use.",
      ),
    );
  }

  return alerts;
}

/**
 * Deduplicates incoming alerts against existing open alerts with identical dedupKey (Section 28).
 */
export function mergeDeduplicatedAlert(
  existing: EnterpriseAlertRecord[],
  incoming: EnterpriseAlertRecord,
): EnterpriseAlertRecord[] {
  const idx = existing.findIndex(
    (a) =>
      a.dedupKey === incoming.dedupKey &&
      (a.status === "open" || a.status === "acknowledged" || a.status === "assigned"),
  );
  if (idx < 0) return [incoming, ...existing];
  return existing.map((a, i) =>
    i === idx
      ? {
          ...a,
          occurrenceCount: a.occurrenceCount + 1,
          lastSeenAt: incoming.timestamp,
          currentImageUrl: incoming.currentImageUrl ?? a.currentImageUrl,
        }
      : a,
  );
}

/**
 * Marks an alert as a verified False Positive with structured root-cause reason (Section 28 / TC-24).
 */
export function markAlertAsFalsePositive(
  alerts: EnterpriseAlertRecord[],
  alertId: string,
  reason: FalsePositiveCategory,
  notes: string,
  actorName: string,
): EnterpriseAlertRecord[] {
  const now = new Date().toISOString();
  return alerts.map((a) =>
    a.id === alertId
      ? {
          ...a,
          status: "false_positive",
          falsePositiveReason: reason,
          falsePositiveNotes: notes.trim() || reason.replace(/_/g, " "),
          acknowledgedBy: a.acknowledgedBy ?? actorName,
          acknowledgedAt: a.acknowledgedAt ?? now,
        }
      : a,
  );
}
