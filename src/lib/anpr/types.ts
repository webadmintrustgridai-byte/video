export type CameraStatus = "ONLINE" | "OFFLINE" | "CONNECTING" | "LAGGING" | "ERROR";

export type CameraDirection = "Entry" | "Exit" | "Bidirectional";

export type StreamType =
  "hls" | "webrtc" | "rtsp_gateway" | "simulated" | "uploaded_video" | "mobile_stream";

export type CameraSourceCategory =
  | "CCTV Cameras"
  | "Mobile Phone Streams"
  | "Drone Cameras"
  | "ANPR Cameras"
  | "IP Cameras"
  | "RTSP Streams"
  | "WebRTC Streams";

export type GatewayProtocol = "hls" | "webrtc";

export type GridLayout = "1x1" | "2x2" | "3x3" | "4x4";

export type SimulatedFaultMode = "none" | "offline" | "lagging" | "error";

export interface CameraRecord {
  id: string;
  cameraId: string;
  name: string;
  location: string;
  zone: string;
  ipAddress: string;
  streamType: StreamType;
  streamUrl: string;
  rtspSourceUrl?: string;
  gatewayProtocol?: GatewayProtocol;
  resolution: string;
  fps: number;
  direction: CameraDirection;
  status: CameraStatus;
  enabled: boolean;
  installationDate: string;
  lastHeartbeat: string;
  description: string;
  previewImage?: string;
  uploadedVideoName?: string;
  scene?: string;
  sourceCategory?: CameraSourceCategory;
  demoDetections?: number;
  createdAt: string;
  updatedAt: string;
}

export type CameraFormInput = Omit<
  CameraRecord,
  "id" | "status" | "lastHeartbeat" | "createdAt" | "updatedAt"
> & {
  status?: CameraStatus;
};

export interface HealthDataPoint {
  timeLabel: string;
  timestamp: string;
  fps: number;
  latencyMs: number;
  status: CameraStatus;
}

export interface CameraHealthMetrics {
  cameraId: string;
  recordId: string;
  status: CameraStatus;
  currentFps: number;
  targetFps: number;
  latencyMs: number;
  uptimePercent: number;
  uptimeSeconds: number;
  lastHeartbeat: string;
  connectionFailures: number;
  reconnectionCount: number;
  totalChecks: number;
  successfulChecks: number;
  retryAttempt: number;
  nextRetryInMs: number | null;
  lastError: string | null;
  history: HealthDataPoint[];
}

export interface StreamTelemetryReport {
  status: CameraStatus;
  fps?: number;
  latencyMs?: number;
  error?: string | null;
  retryAttempt?: number;
  nextRetryInMs?: number | null;
  connectionFailureDelta?: number;
  reconnectionDelta?: number;
}

export interface CameraAlert {
  id: string;
  cameraId: string;
  cameraName: string;
  zone: string;
  severity: "critical" | "warning" | "info";
  eventType: "offline" | "error" | "lagging" | "recovered";
  message: string;
  acknowledged: boolean;
  createdAt: string;
}

export interface GatewayConfig {
  hlsBaseUrl: string;
  webrtcBaseUrl: string;
  apiBaseUrl: string;
  stunServers: string[];
}

export interface AppsScriptConfig {
  webAppUrl: string;
  apiKey: string;
}

export interface CapturedSnapshot {
  id: string;
  cameraId: string;
  cameraName: string;
  dataUrl: string;
  capturedAt: string;
  resolution: string;
}

export interface UploadedVideoAsset {
  id: string;
  name: string;
  url: string;
  sizeBytes: number;
  mimeType: string;
  uploadedAt: string;
}

export const STREAM_TYPE_LABELS: Record<StreamType, string> = {
  hls: "HLS (.m3u8)",
  webrtc: "WebRTC (WHEP)",
  rtsp_gateway: "RTSP via MediaMTX Gateway",
  simulated: "Simulated CCTV Feed",
  uploaded_video: "Uploaded Test Video",
  mobile_stream: "Mobile Phone Live Stream",
};

export const RESOLUTION_PRESETS = [
  "3840x2160",
  "2560x1440",
  "1920x1080",
  "1280x720",
  "854x480",
] as const;

export const FPS_PRESETS = [15, 20, 24, 25, 30, 60] as const;

export const DIRECTION_OPTIONS: readonly CameraDirection[] = [
  "Entry",
  "Exit",
  "Bidirectional",
] as const;

export const GRID_SLOT_COUNTS: Record<GridLayout, number> = {
  "1x1": 1,
  "2x2": 4,
  "3x3": 9,
  "4x4": 16,
};
