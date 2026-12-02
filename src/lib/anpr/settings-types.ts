// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: System Configuration & Enterprise Settings Types
// ============================================================================

export interface SystemConfiguration {
  // OCR & Computer Vision
  ocrConfidenceThreshold: number; // 50 - 95 (default: 75)
  frameCaptureIntervalSeconds: number; // 2 - 10 (default: 3)
  aiProvider: "yolo_v8_easyocr" | "cloud_vision" | "tesseract_embedded";
  motionTriggeredSampling: boolean;

  // CCTV Wall & Playback Preferences
  defaultCameraGrid: "1x1" | "2x2" | "3x3" | "4x4";
  streamReconnectMaxAttempts: number; // 3 - 15 (default: 8)
  lowLatencyWebRtcEnabled: boolean;
  enableDigitalZoom: boolean;

  // Storage & Data Retention Policies
  snapshotRetentionDays: number; // default: 90
  videoRetentionDays: number; // default: 30
  autoPurgeExpiredRecords: boolean;

  // Security Alerts & Barrier Gate
  alertSoundEnabled: boolean;
  alertSoundVolume: number; // 0 - 100 (default: 80)
  fullscreenCriticalAlert: boolean;
  barrierAutoCloseDelaySeconds: number; // default: 10

  // Localization & System Time
  timezone: string; // e.g. "Asia/Kolkata" or "UTC"
  dateFormat: "YYYY-MM-DD" | "DD/MM/YYYY" | "MM/DD/YYYY";
  timeFormat: "24h" | "12h";

  // Notification & SMTP Server
  emailAlertsEnabled: boolean;
  smtpServer: string;
  smtpPort: number;
  alertRecipientEmails: string[];

  // Webhooks
  webhookRetryCount: number;
  webhookTimeoutMs: number;

  // Parking & Tariff Configuration
  parkingCapacity: number | null; // Administrator-configured total monitoring/parking capacity (null = not configured)
  zoneCapacities: Record<string, number>; // Optional per-zone capacity overrides
  parkingGracePeriodMinutes: number;
  parkingHourlyRate: number;
  parkingMaxDailyRate: number;
  freeParkingCategories: string[];
}

export const DEFAULT_SYSTEM_CONFIG: SystemConfiguration = {
  ocrConfidenceThreshold: 75,
  frameCaptureIntervalSeconds: 3,
  aiProvider: "yolo_v8_easyocr",
  motionTriggeredSampling: true,

  defaultCameraGrid: "2x2",
  streamReconnectMaxAttempts: 8,
  lowLatencyWebRtcEnabled: true,
  enableDigitalZoom: true,

  snapshotRetentionDays: 90,
  videoRetentionDays: 30,
  autoPurgeExpiredRecords: true,

  alertSoundEnabled: true,
  alertSoundVolume: 80,
  fullscreenCriticalAlert: true,
  barrierAutoCloseDelaySeconds: 10,

  timezone: "Asia/Kolkata",
  dateFormat: "YYYY-MM-DD",
  timeFormat: "24h",

  emailAlertsEnabled: true,
  smtpServer: "smtp.internal.gatewatch:587",
  smtpPort: 587,
  alertRecipientEmails: ["security-ops@gatewatch.internal", "supervisor@gatewatch.internal"],

  webhookRetryCount: 3,
  webhookTimeoutMs: 5000,

  parkingCapacity: null,
  zoneCapacities: {},
  parkingGracePeriodMinutes: 20,
  parkingHourlyRate: 40,
  parkingMaxDailyRate: 300,
  freeParkingCategories: ["Resident", "Employee", "VIP"],
};
