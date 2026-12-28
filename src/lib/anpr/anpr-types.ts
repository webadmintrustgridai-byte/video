export type VehicleType =
  | "Car"
  | "SUV"
  | "Truck"
  | "Bus"
  | "Motorcycle"
  | "Van"
  | "Auto Rickshaw"
  | "Commercial"
  | "Ambulance"
  | "Fire vehicle"
  | "Other";

export const ALL_VEHICLE_TYPES: readonly VehicleType[] = [
  "Motorcycle",
  "Car",
  "SUV",
  "Bus",
  "Truck",
  "Van",
  "Auto Rickshaw",
  "Commercial",
  "Ambulance",
  "Fire vehicle",
  "Other",
] as const;

export const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  Motorcycle: "Two Wheelers",
  Car: "Cars",
  SUV: "SUVs",
  Bus: "Buses",
  Truck: "Trucks",
  Van: "Vans",
  "Auto Rickshaw": "Auto Rickshaws",
  Commercial: "Heavy Commercial",
  Ambulance: "Ambulances",
  "Fire vehicle": "Fire vehicles",
  Other: "Other / Unknown",
};

export function normalizeVehicleType(raw: string | null | undefined): VehicleType {
  if (!raw) return "Other";
  const v = raw.trim().toLowerCase();
  if (v === "car" || v === "sedan" || v === "hatchback" || v === "coupe") return "Car";
  if (v === "suv" || v === "muv" || v === "crossover" || v === "jeep") return "SUV";
  if (
    v === "motorcycle" ||
    v === "bike" ||
    v === "scooter" ||
    v === "two wheeler" ||
    v === "two-wheeler" ||
    v === "2w"
  ) {
    return "Motorcycle";
  }
  if (v === "ambulance") return "Ambulance";
  if (v === "fire vehicle" || v === "fire truck" || v === "fire engine") return "Fire vehicle";
  if (v === "bus" || v === "shuttle" || v === "coach") return "Bus";
  if (v === "truck" || v === "lorry" || v === "tipper") return "Truck";
  if (v === "van" || v === "minivan" || v === "tempo" || v === "pickup") return "Van";
  if (
    v === "auto rickshaw" ||
    v === "auto-rickshaw" ||
    v === "autorickshaw" ||
    v === "auto" ||
    v === "rickshaw" ||
    v === "3w" ||
    v === "three wheeler"
  ) {
    return "Auto Rickshaw";
  }
  if (
    v === "commercial" ||
    v === "heavy commercial" ||
    v === "hcv" ||
    v === "lcv" ||
    v === "trailer" ||
    v === "tanker"
  ) {
    return "Commercial";
  }
  return "Other";
}

export type VehicleColor =
  "White" | "Silver" | "Black" | "Grey" | "Blue" | "Red" | "Yellow" | "Green" | "Brown" | "Unknown";

export type ConfidenceTier = "high" | "medium" | "low";

export type VerificationStatus =
  | "verified"
  | "review_recommended"
  | "manual_verification_required"
  | "manually_corrected"
  | "rejected";

export type ProcessingStatus = "queued" | "processing" | "completed" | "failed" | "retrying";

export type AIProviderType =
  "builtin_cv_ocr" | "edge_yolo" | "cloud_vision" | "simulated_benchmark";

export interface BoundingBox {
  x: number; // 0 to 1 normalized, or pixel coordinates
  y: number;
  width: number;
  height: number;
}

export interface PlateNormalizationResult {
  normalizedPlate: string;
  rawOcrText: string;
  isValidIndianFormat: boolean;
  stateCode: string | null;
  rtoCode: string | null;
  series: string | null;
  uniqueNumber: string | null;
  formatType: "standard" | "bharat_series" | "commercial" | "electric" | "vintage" | "unknown";
  confidenceAdjustment: number;
  notes: string[];
}

export interface PreprocessingOptions {
  resizeWidth?: number;
  resizeHeight?: number;
  contrastEnhancement?: boolean;
  contrastMultiplier?: number; // e.g. 1.2 to 2.0
  noiseReduction?: boolean;
  sharpening?: boolean;
  lowLightEnhancement?: boolean;
  gammaCorrection?: number; // e.g. 1.4 for night shots
  angleDeskew?: boolean;
  angleDegrees?: number;
}

export interface PreprocessingResult {
  preprocessedDataUrl: string;
  croppedPlateDataUrl: string;
  brightness: number;
  contrastRatio: number;
  isLowLight: boolean;
  isAngled: boolean;
  deskewAngle: number;
}

export interface DetectedVehicleResult {
  vehicleType: VehicleType;
  vehicleColor: VehicleColor;
  vehicleConfidence: number;
  vehicleBBox: BoundingBox;
  plateBBox: BoundingBox;
  rawOcrText: string;
  plateNumber: string;
  ocrConfidence: number;
  overallConfidence: number;
  normalization: PlateNormalizationResult;
  preprocessing: PreprocessingResult;
  source: "real_ai" | "simulated";
  detectionTimestamp: string;
}

export interface AuditLogEntry {
  id: string;
  operatorId: string;
  operatorName: string;
  timestamp: string;
  action: "ocr_correction" | "status_change" | "vehicle_type_correction";
  previousValue: string;
  newValue: string;
  reason: string;
}

export interface DetectionRecord {
  id: string;
  cameraId: string;
  cameraName: string;
  cameraLocation: string;
  zone: string;
  plateNumber: string;
  rawOcrText: string;
  confidence: number;
  confidenceTier: ConfidenceTier;
  vehicleType: VehicleType;
  vehicleColor: VehicleColor;
  vehicleSnapshotUrl: string;
  plateSnapshotUrl: string;
  detectionTimestamp: string;
  verificationStatus: VerificationStatus;
  processingStatus: ProcessingStatus;
  source: "real_ai" | "simulated";
  vehicleBBox: BoundingBox;
  plateBBox: BoundingBox;
  formatType: string;
  isDuplicateSuppressed?: boolean;
  retryCount?: number;
  auditTrail: AuditLogEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PipelineConfig {
  samplingIntervalSec: number; // 2 to 5 seconds
  motionDetectionEnabled: boolean;
  motionSensitivity: number; // 10 to 50 threshold
  minVehicleConfidence: number; // e.g. 50
  highConfidenceThreshold: number; // 90
  mediumConfidenceThreshold: number; // 75
  duplicateCooldownSec: number; // e.g. 30 seconds
  aiProvider: AIProviderType;
  edgeYoloEndpoint: string;
  cloudVisionApiKey?: string;
  autoProcessEnabled: boolean;
  maxRetryAttempts: number;
  saveSnapshotsToSupabase: boolean;
}

export interface ProcessingFailureLog {
  id: string;
  cameraId: string;
  timestamp: string;
  error: string;
  retryAttempt: number;
  frameSampleTime: string;
  status: "failed" | "retried" | "dropped";
}

export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  samplingIntervalSec: 3,
  motionDetectionEnabled: true,
  motionSensitivity: 25,
  minVehicleConfidence: 55,
  highConfidenceThreshold: 90,
  mediumConfidenceThreshold: 75,
  duplicateCooldownSec: 25,
  aiProvider: "builtin_cv_ocr",
  edgeYoloEndpoint: "http://localhost:5000/api/v1/detect",
  autoProcessEnabled: true,
  maxRetryAttempts: 3,
  saveSnapshotsToSupabase: false,
};
