import type { VehicleColor, VehicleType } from "./anpr-types";
import type { ThreatLevel, VehicleCategory } from "./registry-types";

// ============================================================================
// 1. Operational Analytics KPI & Aggregations
// ============================================================================

export type AnalyticsTimeRange =
  "today" | "yesterday" | "last_7_days" | "last_30_days" | "this_month" | "custom";

export type InOutFilterStatus = "ALL" | "IN" | "OUT" | "UNMATCHED_EXIT";

export type TimeWindowPreset =
  "all_day" | "morning" | "afternoon" | "evening" | "night" | "custom_time";

export interface AnalyticsGlobalFilters {
  vehicleType?: VehicleType | "ALL" | undefined;
  inOutStatus?: InOutFilterStatus | undefined;
  cameraId?: string | undefined; // "ALL" or specific cameraId
  registrationNumber?: string | undefined;
  vehicleColor?: VehicleColor | "ALL" | undefined;
  timeWindowPreset?: TimeWindowPreset | undefined;
  startTime?: string | undefined; // "HH:mm"
  endTime?: string | undefined; // "HH:mm"
}

export interface TimingPeriodStat {
  id: "morning" | "afternoon" | "evening" | "night";
  label: string;
  timeRangeLabel: string;
  startTime: string;
  endTime: string;
  entries: number;
  exits: number;
  total: number;
  percentage: number;
  averageStayFormatted: string;
  peakHour: string;
}

export interface AnalyticsKpiSummary {
  // Preserved Phase 5 keys
  totalVehiclesToday: number;
  totalEntries: number;
  totalExits: number;
  currentlyParked: number;
  registeredVehicles: number;
  unregisteredVehicles: number;
  blacklistIncidents: number;
  averageParkingDurationMinutes: number;
  averageParkingDurationFormatted: string;

  // Advanced Enterprise Intelligence KPIs
  totalVehiclesDetected: number;
  currentlyInside: number;
  vehiclesOutside: number;
  uniqueVehiclesDetected: number;
  unknownPlateDetections: number;
  repeatVehicleVisits: number;
  peakTrafficHour: string;
  peakTrafficVolume: number;
  duplicateSuppressedCount: number;
}

export interface HourlyTrafficDataPoint {
  hour: string; // "00:00" through "23:00"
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
  previousTotal?: number | undefined;
  previousEntries?: number | undefined;
  previousExits?: number | undefined;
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
  label: string;
  count: number;
  percentage: number;
  previousCount: number;
  deltaPercent: number | null;
  trend: "up" | "down" | "flat";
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
  direction?: string | undefined;
  totalTraffic: number;
  entries: number;
  exits: number;
  peakHour: string;
}

export interface IngressEgressSummary {
  inVehicles: {
    totalEntered: number;
    enteredToday: number;
    currentlyInside: number;
    firstTimeEntries: number;
    repeatEntries: number;
    previousEntered: number;
    trendPercent: number | null;
    trend: "up" | "down" | "flat";
  };
  outVehicles: {
    totalExited: number;
    exitedToday: number;
    matchedExits: number;
    unmatchedExits: number;
    averageStayMinutes: number;
    averageStayFormatted: string;
    previousExited: number;
    trendPercent: number | null;
    trend: "up" | "down" | "flat";
  };
}

export interface StayDurationBucket {
  key: "lt_15m" | "15_30m" | "30_60m" | "1_2h" | "2_4h" | "gt_4h";
  label: string;
  count: number;
  percentage: number;
}

export interface StayDurationAnalytics {
  buckets: StayDurationBucket[];
  averageMinutes: number;
  averageFormatted: string;
  minMinutes: number;
  minFormatted: string;
  maxMinutes: number;
  maxFormatted: string;
  sampleCount: number;
}

export interface TrafficFlowAnalytics {
  totalIncoming: number;
  totalOutgoing: number;
  currentOccupancy: number;
  imbalance: number;
  imbalanceLabel: "Net Inflow" | "Net Outflow" | "Balanced";
  hourlyFlow: Array<{
    hour: string;
    incoming: number;
    outgoing: number;
    netFlow: number;
    cumulativeOccupancy: number;
  }>;
}

export type HeatmapIntensityLevel = 0 | 1 | 2 | 3 | 4;

export interface WeeklyHourlyHeatmapCell {
  day: string; // "Mon".."Sun"
  dayIndex: number; // 0..6
  hour: number; // 0..23
  hourLabel: string; // "00:00"
  total: number;
  entries: number;
  exits: number;
  level: HeatmapIntensityLevel;
  entryLevel: HeatmapIntensityLevel;
  exitLevel: HeatmapIntensityLevel;
}

export interface CameraMovementHeatmapRow {
  cameraId: string;
  cameraName: string;
  location: string;
  zone: string;
  direction: string;
  entries: number;
  exits: number;
  totalTraffic: number;
  congestionShare: number;
  slots: Array<{
    slotLabel: string;
    count: number;
    entries: number;
    exits: number;
    level: HeatmapIntensityLevel;
  }>;
}

export interface VehicleTypeHeatmapData {
  timeBlockLabels: string[];
  byTimeBlock: Array<{
    type: VehicleType;
    label: string;
    total: number;
    blocks: Array<{
      blockLabel: string;
      count: number;
      level: HeatmapIntensityLevel;
    }>;
  }>;
  dayLabels: string[];
  byDayOfWeek: Array<{
    type: VehicleType;
    label: string;
    total: number;
    days: Array<{
      day: string;
      count: number;
      level: HeatmapIntensityLevel;
    }>;
  }>;
}

export interface HeatmapAnalytics {
  days: string[];
  hours: string[];
  weeklyHourly: WeeklyHourlyHeatmapCell[];
  maxTotalCell: number;
  maxEntryCell: number;
  maxExitCell: number;
  peakSlot: {
    day: string;
    hourLabel: string;
    total: number;
  } | null;
  entryExitSummary: {
    peakEntryHour: string;
    peakExitHour: string;
    peakEntryDay: string;
    peakExitDay: string;
    congestionPeriods: Array<{
      day: string;
      hourLabel: string;
      entries: number;
      exits: number;
      total: number;
    }>;
  };
  cameraMovement: {
    hasGeoCoordinates: boolean;
    slotLabels: string[];
    rows: CameraMovementHeatmapRow[];
    busiestCamera: string;
    busiestZone: string;
  };
  vehicleTypeHeatmap: VehicleTypeHeatmapData;
}

export interface RepeatVehicleAnalytics {
  uniqueKnownVehicles: number;
  repeatVehiclesCount: number;
  repeatVisitEvents: number;
  repeatRatePercentage: number;
  topRepeatVehicles: Array<{
    plateNumber: string;
    vehicleType: VehicleType;
    vehicleCategory: string;
    visitCount: number;
    lastSeen: string;
    averageStayFormatted: string;
  }>;
}

export interface LiveMonitoringVehicleItem {
  id: string;
  plateNumber: string;
  isUnknownPlate: boolean;
  vehicleType: VehicleType;
  vehicleColor: VehicleColor;
  cameraId: string;
  cameraName: string;
  detectionTimestamp: string | null;
  entryTimestamp: string | null;
  exitTimestamp: string | null;
  status: "IN" | "OUT" | "UNMATCHED_EXIT" | "DETECTED";
  snapshotUrl: string;
  confidence: number | null;
  durationFormatted: string | null;
  elapsedFormatted: string | null;
  vehicleCategory: string;
}

export interface LiveMonitoringSummary {
  liveDetectedCount: number;
  currentlyInsideCount: number;
  latestEntries: LiveMonitoringVehicleItem[];
  latestExits: LiveMonitoringVehicleItem[];
  recentActivity: LiveMonitoringVehicleItem[];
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
    capacity: number | null;
    percentage: number | null;
  }>;
  dailyParkingTrend: Array<{
    hour: string;
    occupancy: number;
  }>;

  // Extended Occupancy Intelligence
  isCapacityConfigured: boolean;
  configuredCapacity: number | null;
  availableCapacity: number | null;
  averageLiveOccupancyMinutes: number;
  averageLiveOccupancyFormatted: string;
  vehicleTypeOccupancy: Array<{
    type: VehicleType;
    label: string;
    count: number;
    percentage: number;
  }>;
}

export interface OperationalAnalyticsReportData {
  timeRange: AnalyticsTimeRange;
  startDate: string;
  endDate: string;
  timezone: string;
  activeTimeWindowLabel: string;
  appliedFilters: AnalyticsGlobalFilters;
  kpis: AnalyticsKpiSummary;
  ingressEgress: IngressEgressSummary;
  stayDuration: StayDurationAnalytics;
  timingBreakdown: TimingPeriodStat[];
  trafficFlow: TrafficFlowAnalytics;
  heatmaps: HeatmapAnalytics;
  repeatVehicles: RepeatVehicleAnalytics;
  liveMonitoring: LiveMonitoringSummary;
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
  | "weekly_vehicle"
  | "monthly_vehicle"
  | "vehicle_type_report"
  | "entry_exit_summary"
  | "stay_duration_report"
  | "peak_traffic_report"
  | "camera_analytics_report"
  | "visitor_vehicles"
  | "blacklist_incidents"
  | "overstay_12h"
  | "camera_uptime"
  | "registered_vehicles"
  | "unregistered_vehicles";

export interface ReportFilterCriteria {
  reportType: ReportType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  startTime?: string | undefined; // HH:mm
  endTime?: string | undefined; // HH:mm
  cameraId?: string | undefined; // "ALL" or specific ID
  vehicleCategory?: string | undefined; // "ALL" or specific category
  vehicleType?: VehicleType | "ALL" | undefined;
  inOutStatus?: InOutFilterStatus | undefined;
  vehicleColor?: VehicleColor | "ALL" | undefined;
  registrationNumber?: string | undefined;
  incidentSeverity?: string | undefined; // "ALL" or "Critical", "Warning", etc.
  timezone?: string | undefined;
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
  metadata?:
    | {
        plateNumber?: string;
        cameraId?: string;
        location?: string;
        threatLevel?: string;
        snapshotUrl?: string;
        overstayDuration?: string;
      }
    | undefined;
}

export interface WebhookEndpoint {
  id: string;
  name: string;
  url: string;
  secretToken: string;
  subscribedEvents: Array<
    "detections" | "blacklist_alert" | "overstay" | "gate_emergency" | "camera_offline"
  >;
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
  status: "SUCCESS" | "FAILED" | "NOT_SENT";
  /** Null when nothing was sent. */
  responseCode: number | null;
  sentAt: string;
  errorDetails?: string | undefined;
}

// ============================================================================
// 5. Enterprise Operations Command Center Models
// ============================================================================

export type CommandCenterTabId =
  "overview" | "traffic" | "categories" | "gates" | "security" | "intelligence" | "insights";

export type CommandCenterKpiStatus = "positive" | "nominal" | "warning" | "critical";

export interface CommandCenterKpiCard {
  id:
    | "total_vehicles_today"
    | "gate_entries"
    | "gate_exits"
    | "current_onsite"
    | "avg_waiting_time"
    | "avg_stay_duration"
    | "rejected_denied"
    | "security_compliance";
  label: string;
  value: string;
  rawValue: number;
  trendPercent: number;
  trendDirection: "up" | "down" | "flat";
  vsYesterdayText: string;
  status: CommandCenterKpiStatus;
  statusLabel: string;
  sparkline: Array<{ label: string; value: number }>;
  detail: string;
}

export type GateOperationalStatus = "Open" | "Busy" | "Maintenance" | "Closed";

export interface CommandCenterGateMetric {
  gateCode: string; // "Gate A", "Gate B", ...
  gateId: string;
  name: string;
  cameraId: string;
  zone: string;
  direction: string;
  status: GateOperationalStatus;
  barrierState: string;
  barrierMode: string;
  cameraHealthStatus: string;
  inCount: number;
  outCount: number;
  totalCount: number;
  queueLength: number;
  avgWaitSeconds: number;
  avgProcessSeconds: number;
  peakHour: string;
  utilizationPercent: number;
  congestionScore: number;
  slaAchievementPercent: number;
  latencyMs: number;
  uptimePercent: number;
}

export type EnterpriseAlertCategory =
  | "Unauthorized vehicle"
  | "Expired permit"
  | "Blacklisted vehicle"
  | "Tailgating detection"
  | "Insurance expired"
  | "Driver mismatch"
  | "OCR fault"
  | "Camera offline";

export interface CommandCenterAlertItem {
  id: string;
  category: EnterpriseAlertCategory;
  title: string;
  plateNumber: string;
  location: string;
  cameraId: string;
  severity: "critical" | "warning" | "info";
  status: string;
  timestamp: string;
  detail: string;
}

export interface CommandCenterRightPanelData {
  gateStatuses: CommandCenterGateMetric[];
  securityOverview: {
    checksCompleted: number;
    checksPending: number;
    failedVerification: number;
    complianceRatePercent: number;
  };
  recentAlerts: CommandCenterAlertItem[];
  systemHealth: {
    anprCamerasOnline: number;
    anprCamerasTotal: number;
    barriersOperational: number;
    barriersTotal: number;
    barriersLockedOrHeld: number;
    networkStatus: "Optimal" | "Degraded" | "Offline";
    avgLatencyMs: number;
    sensorsOnline: number;
    sensorsTotal: number;
  };
}

export interface CalendarActivityCell {
  date: string; // YYYY-MM-DD
  dayNumber: string;
  monthShort: string;
  weekday: string;
  count: number;
  entries: number;
  exits: number;
  level: HeatmapIntensityLevel;
}

export interface SankeyFlowData {
  entryNodes: Array<{ id: string; label: string; count: number }>;
  zoneNodes: Array<{ id: string; label: string; count: number }>;
  exitNodes: Array<{ id: string; label: string; count: number }>;
  entryToZoneLinks: Array<{ from: string; to: string; count: number }>;
  zoneToExitLinks: Array<{ from: string; to: string; count: number }>;
  totalFlowCount: number;
}

export interface GateMapTopologyNode {
  gateCode: string;
  gateId: string;
  cameraId: string;
  name: string;
  zone: string;
  x: number; // 0..100 SVG coordinate
  y: number; // 0..100 SVG coordinate
  status: GateOperationalStatus;
  queueLength: number;
  inCount: number;
  outCount: number;
  avgWaitSeconds: number;
}

export interface CommandCenterData {
  kpis: CommandCenterKpiCard[];
  rightPanel: CommandCenterRightPanelData;
  trafficAnalytics: {
    forecastSeries: Array<{
      hour: string;
      actualVolume: number;
      predictedVolume: number;
      entries: number;
      exits: number;
      avgWaitSeconds: number;
      avgDwellMinutes: number;
    }>;
    peakHourSummary: {
      hour: string;
      volume: number;
      sharePercent: number;
    };
    peakDaySummary: {
      day: string;
      volume: number;
      sharePercent: number;
    };
    calendarHeatmap: CalendarActivityCell[];
  };
  vehicleCategoryGroups: {
    passenger: {
      title: string;
      subtitle: string;
      count: number;
      sharePercent: number;
      avgStayFormatted: string;
      trend: Array<{ label: string; value: number }>;
    };
    commercial: {
      title: string;
      subtitle: string;
      entries: number;
      exits: number;
      avgProcessingSeconds: number;
      trend: Array<{ label: string; entries: number; exits: number }>;
    };
    heavy: {
      title: string;
      subtitle: string;
      throughput: number;
      avgTurnaroundFormatted: string;
      avgTurnaroundMinutes: number;
      trend: Array<{ label: string; throughput: number; turnaroundMinutes: number }>;
    };
    twoWheelers: {
      title: string;
      subtitle: string;
      count: number;
      peakHour: string;
      usagePattern: Array<{ hour: string; count: number }>;
    };
  };
  gatePerformance: {
    gates: CommandCenterGateMetric[];
    slaTargetSeconds: number;
    overallSlaPercent: number;
    waitingTrend: Array<Record<string, string | number>>;
  };
  securityCompliance: {
    checksCompleted: number;
    checksPending: number;
    checksFailed: number;
    permitVerificationRate: number;
    licenseValidationRate: number;
    insuranceValidationRate: number;
    blacklistMatches: number;
    unauthorizedAttempts: number;
    anprRecognitionAccuracy: number;
    complianceScore: number;
    ocrAccuracyTrend: Array<{
      slot: string;
      accuracy: number;
      failures: number;
      totalReads: number;
    }>;
    incidentTimeline: CommandCenterAlertItem[];
  };
  anprIntelligence: {
    sankeyFlow: SankeyFlowData;
    frequentlyVisiting: Array<{
      plateNumber: string;
      vehicleType: VehicleType;
      category: string;
      visitCount: number;
      primaryGate: string;
      avgStayFormatted: string;
      lastSeen: string;
    }>;
    vehicleJourneys: Array<{
      id: string;
      plateNumber: string;
      vehicleType: VehicleType;
      category: string;
      entryGate: string;
      internalZone: string;
      exitGate: string;
      stayFormatted: string;
      status: "IN" | "OUT" | "UNMATCHED";
      timestamp: string;
    }>;
    entryExitCorrelation: {
      matchedPairs: number;
      activeInside: number;
      unmatchedExits: number;
      matchedRatePercent: number;
      sameGateReturnPercent: number;
      crossGateTransferPercent: number;
    };
    cameraPerformance: Array<{
      cameraId: string;
      name: string;
      zone: string;
      status: string;
      totalReads: number;
      avgConfidence: number;
      verifiedRate: number;
      lowConfidenceReads: number;
      fps: number;
      latencyMs: number;
      uptimePercent: number;
    }>;
    suspiciousPatterns: Array<{
      id: string;
      patternType: string;
      plateNumber: string;
      cameraId: string;
      severity: "critical" | "warning" | "info";
      description: string;
      timestamp: string;
    }>;
  };
  operationalInsights: {
    topCongestedGates: CommandCenterGateMetric[];
    longestWaitingVehicles: Array<{
      id: string;
      plateNumber: string;
      vehicleType: VehicleType;
      category: string;
      gate: string;
      waitOrStayFormatted: string;
      minutes: number;
      isInside: boolean;
    }>;
    bottlenecks: Array<{
      gateCode: string;
      gateName: string;
      issue: string;
      congestionScore: number;
      avgWaitSeconds: number;
    }>;
    aiInsights: Array<{
      id: string;
      category: "Congestion" | "Wait Time" | "Throughput" | "Security";
      headline: string;
      metricBadge: string;
      tone: "warning" | "positive" | "info" | "critical";
    }>;
    recommendations: Array<{
      id: string;
      priority: "High" | "Medium" | "Low";
      title: string;
      action: string;
      impact: string;
    }>;
    scorecards: Array<{
      id: string;
      label: string;
      score: number;
      target: string;
      status: "Optimal" | "Attention" | "Critical";
    }>;
  };
  gateMapNodes: GateMapTopologyNode[];
}
