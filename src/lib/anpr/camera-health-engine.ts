import type {
  CameraAlert,
  CameraHealthMetrics,
  CameraRecord,
  CameraStatus,
  HealthDataPoint,
  SimulatedFaultMode,
  StreamTelemetryReport,
} from "./types";

export const LAG_LATENCY_THRESHOLD_MS = 1500;
export const LAG_FPS_RATIO_THRESHOLD = 0.6;
export const MAX_HEALTH_HISTORY = 24;

function formatShortTime(date: Date): string {
  return date.toTimeString().slice(0, 8);
}

export function createInitialHealth(
  camera: CameraRecord,
  now: Date = new Date(),
): CameraHealthMetrics {
  const isOnline = camera.enabled && camera.status === "ONLINE";
  const initialFps = isOnline ? camera.fps : 0;
  const initialLatency = isOnline
    ? camera.streamType === "webrtc"
      ? 42
      : camera.streamType === "hls"
        ? 480
        : 65
    : 0;

  const initialPoint: HealthDataPoint = {
    timeLabel: formatShortTime(now),
    timestamp: now.toISOString(),
    fps: initialFps,
    latencyMs: initialLatency,
    status: camera.enabled ? camera.status : "OFFLINE",
  };

  return {
    cameraId: camera.cameraId,
    recordId: camera.id,
    status: camera.enabled ? camera.status : "OFFLINE",
    currentFps: initialFps,
    targetFps: camera.fps,
    latencyMs: initialLatency,
    uptimePercent: isOnline ? 100 : camera.status === "OFFLINE" ? 0 : 95,
    uptimeSeconds: isOnline ? 3600 : 0,
    lastHeartbeat: camera.lastHeartbeat || now.toISOString(),
    connectionFailures: camera.status === "OFFLINE" || camera.status === "ERROR" ? 1 : 0,
    reconnectionCount: 0,
    totalChecks: 1,
    successfulChecks: isOnline ? 1 : 0,
    retryAttempt: 0,
    nextRetryInMs: null,
    lastError: camera.status === "OFFLINE" ? "No heartbeat received from camera" : null,
    history: [initialPoint],
  };
}

export interface HealthEvaluationResult {
  metrics: CameraHealthMetrics;
  alert: CameraAlert | null;
}

/**
 * Evaluates a single periodic health tick for a camera, combining live player
 * telemetry (when mounted), simulated fault modes, and uptime/failure accounting.
 */
export function evaluateCameraHealthTick(
  camera: CameraRecord,
  previous: CameraHealthMetrics | undefined,
  liveTelemetry: StreamTelemetryReport | undefined,
  faultMode: SimulatedFaultMode,
  intervalSeconds: number = 5,
  now: Date = new Date(),
  randomFn: () => number = Math.random,
): HealthEvaluationResult {
  const prev = previous ?? createInitialHealth(camera, now);
  const isoNow = now.toISOString();

  // Disabled cameras are intentionally offline and do not generate outage alerts
  if (!camera.enabled) {
    const disabledMetrics: CameraHealthMetrics = {
      ...prev,
      cameraId: camera.cameraId,
      recordId: camera.id,
      targetFps: camera.fps,
      status: "OFFLINE",
      currentFps: 0,
      latencyMs: 0,
      nextRetryInMs: null,
      lastError: "Camera disabled by operator",
      history: appendHistory(prev.history, {
        timeLabel: formatShortTime(now),
        timestamp: isoNow,
        fps: 0,
        latencyMs: 0,
        status: "OFFLINE",
      }),
    };
    return { metrics: disabledMetrics, alert: null };
  }

  let nextStatus: CameraStatus = prev.status;
  let currentFps = prev.currentFps;
  let latencyMs = prev.latencyMs;
  let lastError: string | null = prev.lastError;
  let retryAttempt = liveTelemetry?.retryAttempt ?? prev.retryAttempt;
  let nextRetryInMs = liveTelemetry?.nextRetryInMs ?? prev.nextRetryInMs;
  let connectionFailures = prev.connectionFailures + (liveTelemetry?.connectionFailureDelta ?? 0);
  const reconnectionCount = prev.reconnectionCount + (liveTelemetry?.reconnectionDelta ?? 0);

  if (faultMode === "offline") {
    nextStatus = "OFFLINE";
    currentFps = 0;
    latencyMs = 0;
    lastError = "Camera heartbeat lost (offline fault active)";
    if (prev.status !== "OFFLINE") {
      connectionFailures += 1;
    }
  } else if (faultMode === "error") {
    nextStatus = "ERROR";
    currentFps = 0;
    latencyMs = 0;
    lastError = "Fatal media decode / network error";
    if (prev.status !== "ERROR") {
      connectionFailures += 1;
    }
  } else if (faultMode === "lagging") {
    nextStatus = "LAGGING";
    currentFps = Math.max(4, Math.round(camera.fps * 0.42 + (randomFn() * 3 - 1.5)));
    latencyMs = Math.round(1850 + randomFn() * 750);
    lastError = "High stream latency / frame drops detected";
  } else if (liveTelemetry) {
    nextStatus = liveTelemetry.status;
    currentFps =
      liveTelemetry.fps !== undefined
        ? Math.max(0, Math.round(liveTelemetry.fps))
        : nextStatus === "ONLINE"
          ? camera.fps
          : 0;
    latencyMs =
      liveTelemetry.latencyMs !== undefined
        ? Math.max(0, Math.round(liveTelemetry.latencyMs))
        : nextStatus === "ONLINE"
          ? 80
          : 0;
    lastError = liveTelemetry.error ?? (nextStatus === "ONLINE" ? null : prev.lastError);

    // Automatically escalate ONLINE -> LAGGING if telemetry crosses latency or FPS thresholds
    if (
      nextStatus === "ONLINE" &&
      (latencyMs > LAG_LATENCY_THRESHOLD_MS ||
        (camera.fps >= 10 && currentFps > 0 && currentFps < camera.fps * LAG_FPS_RATIO_THRESHOLD))
    ) {
      nextStatus = "LAGGING";
      lastError =
        latencyMs > LAG_LATENCY_THRESHOLD_MS
          ? `High stream latency (${latencyMs} ms)`
          : `Low frame rate (${currentFps}/${camera.fps} FPS)`;
    }

    if (
      (nextStatus === "OFFLINE" || nextStatus === "ERROR") &&
      prev.status !== "OFFLINE" &&
      prev.status !== "ERROR" &&
      !liveTelemetry.connectionFailureDelta
    ) {
      connectionFailures += 1;
    }
  } else {
    // Background health evaluation for unmounted cameras
    if (camera.streamType === "simulated" || camera.streamType === "uploaded_video") {
      if (camera.status === "OFFLINE" && prev.status === "OFFLINE" && faultMode === "none") {
        // Keep explicitly offline camera offline unless restored
        nextStatus = "OFFLINE";
        currentFps = 0;
        latencyMs = 0;
      } else {
        nextStatus = "ONLINE";
        const fpsJitter = Math.round((randomFn() * 2 - 1) * 1.4);
        currentFps = Math.max(1, Math.min(camera.fps, camera.fps + fpsJitter));
        latencyMs = Math.round(45 + randomFn() * 55);
        lastError = null;
        retryAttempt = 0;
        nextRetryInMs = null;
      }
    } else {
      // Unmounted HLS / WebRTC / Gateway camera retains last known status unless telemetry updates
      nextStatus = prev.status;
      if (nextStatus === "ONLINE") {
        currentFps = Math.max(1, camera.fps - Math.round(randomFn() * 2));
        latencyMs =
          camera.streamType === "webrtc"
            ? Math.round(45 + randomFn() * 45)
            : Math.round(360 + randomFn() * 240);
      }
    }
  }

  const isHealthyCheck = nextStatus === "ONLINE" || nextStatus === "LAGGING";
  const totalChecks = prev.totalChecks + 1;
  const successfulChecks = prev.successfulChecks + (isHealthyCheck ? 1 : 0);
  const uptimePercent = Number(((successfulChecks / totalChecks) * 100).toFixed(1));
  const uptimeSeconds = isHealthyCheck ? prev.uptimeSeconds + intervalSeconds : 0;
  const lastHeartbeat = isHealthyCheck ? isoNow : prev.lastHeartbeat;

  const updatedMetrics: CameraHealthMetrics = {
    cameraId: camera.cameraId,
    recordId: camera.id,
    status: nextStatus,
    currentFps,
    targetFps: camera.fps,
    latencyMs,
    uptimePercent,
    uptimeSeconds,
    lastHeartbeat,
    connectionFailures,
    reconnectionCount,
    totalChecks,
    successfulChecks,
    retryAttempt,
    nextRetryInMs,
    lastError,
    history: appendHistory(prev.history, {
      timeLabel: formatShortTime(now),
      timestamp: isoNow,
      fps: currentFps,
      latencyMs,
      status: nextStatus,
    }),
  };

  const alert = detectStatusTransitionAlert(camera, prev.status, nextStatus, lastError, isoNow);
  return { metrics: updatedMetrics, alert };
}

function appendHistory(history: HealthDataPoint[], next: HealthDataPoint): HealthDataPoint[] {
  const combined = [...history, next];
  return combined.length > MAX_HEALTH_HISTORY
    ? combined.slice(combined.length - MAX_HEALTH_HISTORY)
    : combined;
}

export function detectStatusTransitionAlert(
  camera: CameraRecord,
  previousStatus: CameraStatus,
  nextStatus: CameraStatus,
  errorDetail: string | null,
  timestamp: string,
): CameraAlert | null {
  if (previousStatus === nextStatus) return null;

  if (nextStatus === "OFFLINE") {
    return {
      id: `alert-${camera.cameraId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      cameraId: camera.cameraId,
      cameraName: camera.name,
      zone: camera.zone,
      severity: "critical",
      eventType: "offline",
      message: `${camera.cameraId} (${camera.name}) went OFFLINE in ${camera.zone}.${
        errorDetail ? ` ${errorDetail}` : ""
      }`,
      acknowledged: false,
      createdAt: timestamp,
    };
  }

  if (nextStatus === "ERROR") {
    return {
      id: `alert-${camera.cameraId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      cameraId: camera.cameraId,
      cameraName: camera.name,
      zone: camera.zone,
      severity: "critical",
      eventType: "error",
      message: `${camera.cameraId} (${camera.name}) reported a stream ERROR.${
        errorDetail ? ` ${errorDetail}` : ""
      }`,
      acknowledged: false,
      createdAt: timestamp,
    };
  }

  if (nextStatus === "LAGGING" && previousStatus === "ONLINE") {
    return {
      id: `alert-${camera.cameraId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      cameraId: camera.cameraId,
      cameraName: camera.name,
      zone: camera.zone,
      severity: "warning",
      eventType: "lagging",
      message: `${camera.cameraId} (${camera.name}) is LAGGING.${
        errorDetail ? ` ${errorDetail}` : ""
      }`,
      acknowledged: false,
      createdAt: timestamp,
    };
  }

  if (nextStatus === "ONLINE" && (previousStatus === "OFFLINE" || previousStatus === "ERROR")) {
    return {
      id: `alert-${camera.cameraId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      cameraId: camera.cameraId,
      cameraName: camera.name,
      zone: camera.zone,
      severity: "info",
      eventType: "recovered",
      message: `${camera.cameraId} (${camera.name}) reconnected and is back ONLINE.`,
      acknowledged: false,
      createdAt: timestamp,
    };
  }

  return null;
}

/**
 * A camera that keeps failing to reconnect drops offline on every retry. While its last alert is
 * still waiting for someone, repeating it adds nothing; once acknowledged, a new drop alerts again.
 */
export function isRepeatCameraAlert(next: CameraAlert, existing: CameraAlert[]): boolean {
  const last = existing.find((a) => a.cameraId === next.cameraId);
  return Boolean(last && last.eventType === next.eventType && !last.acknowledged);
}

export function formatUptimeDuration(seconds: number): string {
  if (seconds <= 0) return "0m";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function formatRelativeHeartbeat(isoString: string, nowMs: number = Date.now()): string {
  if (!isoString) return "Never";
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return isoString;
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 5) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}
