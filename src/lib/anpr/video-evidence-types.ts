export const FIELD_CAPTURE_CATEGORIES = [
  "Vehicle Entry",
  "Vehicle Exit",
  "Security Incident",
  "Visitor Vehicle",
  "Commercial Vehicle",
  "Heavy Vehicle",
  "Two Wheeler",
  "Unauthorized Vehicle",
  "Accident",
  "Queue Congestion",
  "Other",
] as const;

export type FieldCaptureCategory = (typeof FIELD_CAPTURE_CATEGORIES)[number];

export type EvidenceMediaType = "video" | "image" | "live_mobile_stream";

export type EvidenceSourceType =
  "mobile_camera" | "uploaded_file" | "cctv_recording" | "anpr_snapshot";

export type OfflineSyncStatus = "SYNCED" | "QUEUED_OFFLINE" | "SYNCING";

export interface GpsCoordinateSnapshot {
  lat: number;
  lng: number;
  accuracyMeters: number;
  label: string;
}

export interface VideoEvidenceRecord {
  id: string;
  mediaType: EvidenceMediaType;
  sourceType: EvidenceSourceType;
  title: string;
  mediaUrl: string;
  thumbnailUrl: string;
  durationSeconds?: number | undefined;
  fileSizeBytes?: number | undefined;
  mimeType?: string | undefined;
  vehicleNumber: string;
  normalizedPlate: string;
  gateId: string;
  gateName: string;
  cameraId: string;
  cameraName: string;
  incidentId?: string | undefined;
  incidentCategory: FieldCaptureCategory;
  location: string;
  gpsCoordinates?: GpsCoordinateSnapshot | undefined;
  capturedAt: string; // ISO timestamp
  dateStr: string; // YYYY-MM-DD
  timeStr: string; // HH:mm:ss
  notes: string;
  incidentRemarks: string;
  operatorName: string;
  syncStatus: OfflineSyncStatus;
  syncedAt?: string | undefined;
}

export const REALTIME_ALERT_CATEGORIES = [
  "Unauthorized Vehicle",
  "Blacklisted Vehicle",
  "Suspicious Activity",
  "Long Waiting Time",
  "Queue Overflow",
  "Camera Offline",
  "Security Check Missing",
  "Vehicle Overstay",
] as const;

export type RealTimeAlertCategory = (typeof REALTIME_ALERT_CATEGORIES)[number];

export interface RealTimePlatformAlert {
  id: string;
  category: RealTimeAlertCategory;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string;
  plateNumber: string;
  gateId: string;
  gateName: string;
  cameraId: string;
  incidentId?: string | undefined;
  timestamp: string;
  status: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED";
  sourceAlertId?: string | undefined;
  sourceKind: "security_alert" | "camera_alert" | "field_evidence" | "engine_rule";
}

export const INSIDE_OUTSIDE_FILTERS = [
  { id: "ALL", label: "All Vehicles" },
  { id: "INSIDE", label: "Currently Inside" },
  { id: "OUTSIDE", label: "Currently Outside" },
  { id: "OVERSTAYED", label: "Overstayed Vehicles" },
  { id: "BLOCKED", label: "Blocked Vehicles" },
  { id: "COMMERCIAL", label: "Commercial Vehicles" },
  { id: "HEAVY", label: "Heavy Vehicles" },
  { id: "PASSENGER", label: "Passenger Vehicles" },
  { id: "TWO_WHEELER", label: "Two Wheelers" },
] as const;

export type InsideOutsideFilterMode = (typeof INSIDE_OUTSIDE_FILTERS)[number]["id"];
