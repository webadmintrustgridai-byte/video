import type { VehicleColor, VehicleType } from "./anpr-types";
import type { ThreatLevel, VehicleCategory, VisitStatus } from "./registry-types";

// ============================================================================
// 1. Operational Analytics KPI & Aggregations
// ============================================================================

export interface AnalyticsKpiSummary {
  totalVehiclesToday: number;
  totalEntries: number;
  totalExits: number;
  currentlyParked: number;
  registeredVehicles: number;
  unregisteredVehicles: number;
  blacklistIncidents: number;
  averageParkingDurationMinutes: number;
  averageParkingDurationFormatted: string;
}

export interface HourlyTrafficDataPoint {
  hour: string; // "00" through "23"
  entries: number;
  exits: number;
  total: number;
}

export interface DailyTrafficDataPoint {
  date: string; // "YYYY-MM-DD"
  displayDate: string; // e.g. "Nov 28"
  entries: number;
  exits: number;
  total: number;
}

export interface WeeklyTrafficDataPoint {
  day: string; // "Mon", "Tue", ...
  entries: number;
  exits: number;
  total: number;
}

export interface MonthlyTrafficDataPoint {
  month: string; // "Jan", "Feb", ...
  entries: number;
  exits: number;
  total: number;
}

export interface PeakTrafficHour {
  hour: string; // e.g. "10:00 - 11:00"
  entryVolume: number;
  exitVolume: number;
  totalVolume: number;
  period: "Morning Peak" | "Afternoon Normal" | "Evening Peak" | "Night Low";
}

export interface VehicleTypeDistribution {
  type: VehicleType;
  count: number;
  percentage: number;
}

export interface VehicleColorDistribution {
  color: VehicleColor;
  count: number;
  percentage: number;
}

export interface CameraTrafficStat {
  cameraId: string;
  cameraName: string;
  location: string;
  zone: string;
  totalTraffic: number;
  entries: number;
  exits: number;
  peakHour: string;
}

export interface ParkingAnalyticsSummary {
  averageDwellTimeMinutes: number;
  averageDwellTimeFormatted: string;
  maximumDwellTimeMinutes: number;
  maximumDwellTimeFormatted: string;
  currentOccupancy: number;
  totalCapacity: number;
  occupancyPercentage: number;
  overstay4hCount: number;
  overstay12hCount: number;
  locationWiseOccupancy: Array<{
    zone: string;
    occupied: number;
    capacity: number;
    percentage: number;
  }>;
  dailyParkingTrend: Array<{
    hour: string;
    occupancy: number;
  }>;
}

export interface OperationalAnalyticsReportData {
  timeRange: "today" | "yesterday" | "last_7_days" | "last_30_days" | "custom";
  startDate: string;
  endDate: string;
  kpis: AnalyticsKpiSummary;
  hourlyTraffic: HourlyTrafficDataPoint[];
  dailyTraffic: DailyTrafficDataPoint[];
  weeklyTraffic: WeeklyTrafficDataPoint[];
  monthlyTraffic: MonthlyTrafficDataPoint[];
  peakHours: PeakTrafficHour[];
  vehicleTypes: VehicleTypeDistribution[];
  registeredVsUnregistered: {
    registered: number;
    unregistered: number;
    registeredPercentage: number;
  };
  residentVsVisitor: {
    resident: number;
    visitor: number;
    employee: number;
    vip: number;
    delivery: number;
    contractor: number;
    commercial: number;
  };
  vehicleColors: VehicleColorDistribution[];
  cameraTraffic: CameraTrafficStat[];
  parking: ParkingAnalyticsSummary;
}

// ============================================================================
// 2. CCTV Historical Playback Models
// ============================================================================

export interface RecordedVideoSegment {
  id: string; // e.g. "REC-CAM01-20261130-120000"
  cameraId: string;
  cameraName: string;
  location: string;
  startTime: string; // ISO
  endTime: string; // ISO
  durationSeconds: number;
  videoUrl: string;
  fileSizeBytes: number;
  resolution: string;
  fps: number;
  nvrChannelId?: string | undefined;
  storageBackend: "supabase_storage" | "nvr_rtsp_archive" | "local_test_clip" | "simulated";
}

export interface TimelineDetectionMarker {
  id: string;
  detectionId: string;
  timestamp: string; // ISO
  timeOffsetSeconds: number; // offset from video start time
  plateNumber: string;
  normalizedPlate: string;
  vehicleType: VehicleType;
  vehicleColor: VehicleColor;
  confidence: number;
  snapshotUrl: string;
  isBlacklisted: boolean;
  threatLevel?: ThreatLevel | undefined;
  category: VehicleCategory | "Unregistered";
  cameraName: string;
}

// ============================================================================
// 3. Operational Reports & Filtering
// ============================================================================

export type ReportType =
  | "daily_movement"
  | "visitor_vehicles"
  | "blacklist_incidents"
  | "overstay_12h"
  | "camera_uptime"
  | "registered_vehicles"
  | "unregistered_vehicles"
  | "entry_exit_summary";

export interface ReportFilterCriteria {
  reportType: ReportType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  startTime?: string | undefined; // HH:mm
  endTime?: string | undefined; // HH:mm
  cameraId?: string | undefined; // "ALL" or specific ID
  vehicleCategory?: string | undefined; // "ALL" or specific category
  registrationNumber?: string | undefined;
  incidentSeverity?: string | undefined; // "ALL" or "Critical", "Warning", etc.
}

export interface GeneratedReport {
  reportType: ReportType;
  title: string;
  description: string;
  generatedAt: string;
  generatedBy: string;
  filters: ReportFilterCriteria;
  summaryMetrics: Array<{
    label: string;
    value: string | number;
    detail?: string;
  }>;
  columns: Array<{
    key: string;
    label: string;
    align?: "left" | "center" | "right";
  }>;
  records: Array<Record<string, unknown>>;
  totalRecords: number;
}

// ============================================================================
// 4. Notification Center & Webhooks
// ============================================================================

export type NotificationCategory = "Critical" | "Warning" | "Informational";
export type NotificationChannel = "in_app" | "email" | "webhook";
export type NotificationStatus = "UNACKNOWLEDGED" | "ACKNOWLEDGED" | "RESOLVED";

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  channel: NotificationChannel;
  isRead: boolean;
  status: NotificationStatus;
  acknowledgedBy?: string | null | undefined;
  acknowledgedAt?: string | null | undefined;
  resolvedBy?: string | null | undefined;
  resolvedAt?: string | null | undefined;
  resolutionNotes?: string | null | undefined;
  createdAt: string;
  metadata?: {
    plateNumber?: string;
    cameraId?: string;
    location?: string;
    threatLevel?: string;
    snapshotUrl?: string;
    overstayDuration?: string;
  } | undefined;
}

export interface WebhookEndpoint {
  id: string;
  name: string;
  url: string;
  secretToken: string;
  subscribedEvents: Array<"detections" | "blacklist_alert" | "overstay" | "gate_emergency" | "camera_offline">;
  enabled: boolean;
  createdAt: string;
  lastPingAt?: string | null | undefined;
  lastStatus?: number | null | undefined;
}

export interface WebhookDeliveryLog {
  id: string;
  webhookId: string;
  webhookName: string;
  event: string;
  payload: Record<string, unknown>;
  status: "SUCCESS" | "FAILED";
  responseCode: number;
  sentAt: string;
  errorDetails?: string | undefined;
}
