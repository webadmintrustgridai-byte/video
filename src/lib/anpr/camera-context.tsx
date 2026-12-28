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

import {
  APPS_SCRIPT_CHANGED,
  AppsScriptClient,
  getEnvAppsScriptConfig,
  isValidAppsScriptUrl,
  type AppsScriptHealthResponse,
} from "./apps-script-client";
import {
  createInitialHealth,
  evaluateCameraHealthTick,
  isRepeatCameraAlert,
} from "./camera-health-engine";
import { createDefaultCameras, EXTRA_FLEET_CAMERAS } from "./default-cameras";
import { DEFAULT_GATEWAY_CONFIG } from "./gateway";
import type {
  AppsScriptConfig,
  CameraAlert,
  CameraFormInput,
  CameraHealthMetrics,
  CameraRecord,
  CapturedSnapshot,
  GatewayConfig,
  GridLayout,
  SimulatedFaultMode,
  StreamTelemetryReport,
  UploadedVideoAsset,
} from "./types";
import { BY_ID, isShared, useSharedList } from "./use-shared-list";

const STORAGE_KEYS = {
  CAMERAS: "gatewatch_p2_cameras_v1",
  ALERTS: "gatewatch_p2_alerts_v1",
  GATEWAY: "gatewatch_p2_gateway_v1",
  APPS_SCRIPT: "gatewatch_p2_apps_script_v1",
} as const;

export type StorageSyncMode = "local" | "apps_script" | "apps_script_error";

export interface CameraPlatformContextValue {
  cameras: CameraRecord[];
  healthById: Record<string, CameraHealthMetrics>;
  alerts: CameraAlert[];
  unreadAlertCount: number;
  snapshots: CapturedSnapshot[];
  uploadedVideos: UploadedVideoAsset[];
  uploadedBlobUrls: Record<string, string>;
  faultModes: Record<string, SimulatedFaultMode>;
  gatewayConfig: GatewayConfig;
  appsScriptConfig: AppsScriptConfig;
  syncMode: StorageSyncMode;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  isSyncing: boolean;
  healthCheckIntervalSec: number;
  isHealthPollingPaused: boolean;
  gridLayout: GridLayout;
  slotAssignments: Record<number, string>;
  zones: string[];

  // Camera CRUD
  addCamera: (input: CameraFormInput) => Promise<CameraRecord>;
  updateCamera: (id: string, patch: Partial<CameraFormInput>) => Promise<CameraRecord>;
  deleteCamera: (id: string) => Promise<void>;
  toggleCameraEnabled: (id: string, enabled: boolean) => Promise<void>;
  assignCameraZone: (id: string, zone: string, location: string) => Promise<void>;
  addSampleFleet: () => Promise<number>;

  // Streaming & Telemetry
  reportStreamTelemetry: (cameraRecordId: string, report: StreamTelemetryReport) => void;
  setCameraFaultMode: (cameraRecordId: string, mode: SimulatedFaultMode) => void;
  runHealthSweepNow: () => void;
  setHealthCheckIntervalSec: (seconds: number) => void;
  setHealthPollingPaused: (paused: boolean) => void;

  // Multi-camera wall
  setGridLayout: (layout: GridLayout) => void;
  setSlotCamera: (slotIndex: number, cameraRecordId: string) => void;
  focusCameraInWall: (cameraRecordId: string) => void;

  // Media assets & Snapshots
  registerUploadedVideo: (file: File) => UploadedVideoAsset;
  addSnapshot: (snapshot: Omit<CapturedSnapshot, "id" | "capturedAt">) => CapturedSnapshot;

  // Alerts
  acknowledgeAlert: (alertId: string) => void;
  acknowledgeAllAlerts: () => void;
  clearAlerts: () => void;

  // Gateway & Apps Script Settings
  updateGatewayConfig: (config: GatewayConfig) => void;
  updateAppsScriptConfig: (config: AppsScriptConfig) => void;
  testAppsScriptConnection: (override?: AppsScriptConfig) => Promise<AppsScriptHealthResponse>;
  syncFromAppsScript: () => Promise<void>;
  pushCamerasToAppsScript: () => Promise<void>;
}

export const CameraPlatformContext = createContext<CameraPlatformContextValue | null>(null);

function safeReadJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private-browsing exceptions
  }
}

function createInitialHealthMap(list: CameraRecord[]): Record<string, CameraHealthMetrics> {
  const now = new Date();
  const map: Record<string, CameraHealthMetrics> = {};
  for (const cam of list) {
    map[cam.id] = createInitialHealth(cam, now);
  }
  return map;
}

function createInitialFaultModes(list: CameraRecord[]): Record<string, SimulatedFaultMode> {
  const modes: Record<string, SimulatedFaultMode> = {};
  for (const cam of list) {
    if (cam.streamType === "simulated" && cam.status === "OFFLINE") {
      modes[cam.id] = "offline";
    }
  }
  return modes;
}

function createDefaultAlerts(): CameraAlert[] {
  return [
    {
      id: "alert-seed-cam04",
      cameraId: "CAM-04",
      cameraName: "Logistics yard",
      zone: "South Yard",
      severity: "warning",
      eventType: "offline",
      message: "CAM-04 (Logistics yard) is currently OFFLINE in South Yard.",
      acknowledged: false,
      createdAt: "2026-11-30T13:00:00.000Z",
    },
  ];
}

export function CameraPlatformProvider({
  children,
  initialHealthIntervalSec = 5,
}: {
  children: ReactNode;
  initialHealthIntervalSec?: number;
}) {
  const initialCameras = useMemo(() => (isShared() ? [] : createDefaultCameras()), []);

  const [cameras, setCameras] = useState<CameraRecord[]>(initialCameras);
  const [healthById, setHealthById] = useState<Record<string, CameraHealthMetrics>>(() =>
    createInitialHealthMap(initialCameras),
  );
  const [alerts, setAlerts] = useState<CameraAlert[]>(() =>
    isShared() ? [] : createDefaultAlerts(),
  );
  const [snapshots, setSnapshots] = useState<CapturedSnapshot[]>([]);
  const [uploadedVideos, setUploadedVideos] = useState<UploadedVideoAsset[]>([]);
  const [faultModes, setFaultModes] = useState<Record<string, SimulatedFaultMode>>(() =>
    createInitialFaultModes(initialCameras),
  );
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfig>(DEFAULT_GATEWAY_CONFIG);
  const [appsScriptConfig, setAppsScriptConfig] =
    useState<AppsScriptConfig>(getEnvAppsScriptConfig);
  const [syncMode, setSyncMode] = useState<StorageSyncMode>("local");
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [healthCheckIntervalSec, setHealthCheckIntervalSec] = useState(initialHealthIntervalSec);
  const [isHealthPollingPaused, setHealthPollingPaused] = useState(false);
  const [gridLayout, setGridLayout] = useState<GridLayout>("2x2");
  const [slotAssignments, setSlotAssignments] = useState<Record<number, string>>({});
  const [hydrated, setHydrated] = useState(false);

  const showSharedCameras = useCallback((next: CameraRecord[]) => {
    setCameras(next);
    setHealthById((prev) => {
      const now = new Date();
      const added = next.filter((cam) => !prev[cam.id]);
      if (added.length === 0) return prev;
      return {
        ...prev,
        ...Object.fromEntries(added.map((cam) => [cam.id, createInitialHealth(cam, now)])),
      };
    });
  }, []);
  // Each screen works out for itself whether it can reach a camera.
  useSharedList("cameras", cameras, showSharedCameras, {
    ...BY_ID,
    ignore: ["status", "lastHeartbeat"],
    onlyHere: (cam) => cam.streamUrl.startsWith("blob:"),
  });

  const liveTelemetryRef = useRef<Record<string, StreamTelemetryReport>>({});
  const camerasRef = useRef<CameraRecord[]>(cameras);
  const healthByIdRef = useRef<Record<string, CameraHealthMetrics>>(healthById);
  const faultModesRef = useRef<Record<string, SimulatedFaultMode>>(faultModes);
  const appsScriptClientRef = useRef<AppsScriptClient>(new AppsScriptClient(appsScriptConfig));
  const uploadedBlobUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    camerasRef.current = cameras;
  }, [cameras]);

  useEffect(() => {
    healthByIdRef.current = healthById;
  }, [healthById]);

  useEffect(() => {
    faultModesRef.current = faultModes;
  }, [faultModes]);

  useEffect(() => {
    appsScriptClientRef.current = new AppsScriptClient(appsScriptConfig);
    if (!isValidAppsScriptUrl(appsScriptConfig.webAppUrl)) {
      setSyncMode("local");
    }
  }, [appsScriptConfig]);

  // Client-only hydration from localStorage to avoid SSR hydration mismatches
  useEffect(() => {
    const savedCameras = isShared() ? null : safeReadJson<CameraRecord[]>(STORAGE_KEYS.CAMERAS);
    if (savedCameras && Array.isArray(savedCameras) && savedCameras.length > 0) {
      setCameras(savedCameras);
      setHealthById(createInitialHealthMap(savedCameras));
      setFaultModes(createInitialFaultModes(savedCameras));
    }

    const savedAlerts = isShared() ? null : safeReadJson<CameraAlert[]>(STORAGE_KEYS.ALERTS);
    if (savedAlerts && Array.isArray(savedAlerts)) {
      setAlerts(savedAlerts);
    }

    const savedGateway = safeReadJson<GatewayConfig>(STORAGE_KEYS.GATEWAY);
    if (savedGateway && savedGateway.hlsBaseUrl) {
      setGatewayConfig({ ...DEFAULT_GATEWAY_CONFIG, ...savedGateway });
    }

    const savedAppsScript = safeReadJson<AppsScriptConfig>(STORAGE_KEYS.APPS_SCRIPT);
    if (savedAppsScript && savedAppsScript.webAppUrl) {
      setAppsScriptConfig(savedAppsScript);
    }

    setHydrated(true);
  }, []);

  // Persist changes back to localStorage after hydration
  useEffect(() => {
    if (!hydrated || isShared()) return;
    safeWriteJson(STORAGE_KEYS.CAMERAS, cameras);
  }, [cameras, hydrated]);

  useEffect(() => {
    if (!hydrated || isShared()) return;
    safeWriteJson(STORAGE_KEYS.ALERTS, alerts.slice(0, 100));
  }, [alerts, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    safeWriteJson(STORAGE_KEYS.GATEWAY, gatewayConfig);
  }, [gatewayConfig, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    safeWriteJson(STORAGE_KEYS.APPS_SCRIPT, appsScriptConfig);
    window.dispatchEvent(new Event(APPS_SCRIPT_CHANGED));
  }, [appsScriptConfig, hydrated]);

  // Revoke object URLs on provider unmount
  useEffect(() => {
    const urls = uploadedBlobUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  const syncFromAppsScript = useCallback(async () => {
    const client = appsScriptClientRef.current;
    if (!client.isConfigured) {
      setSyncMode("local");
      return;
    }

    setIsSyncing(true);
    setLastSyncError(null);
    try {
      const [remoteCameras, remoteAlerts] = await Promise.all([
        client.listCameras(),
        client.listAlerts(50).catch(() => []),
      ]);

      if (remoteCameras.length > 0) {
        setCameras(remoteCameras);
        setHealthById((prev) => {
          const next: Record<string, CameraHealthMetrics> = {};
          const now = new Date();
          for (const cam of remoteCameras) {
            next[cam.id] = prev[cam.id] ?? createInitialHealth(cam, now);
          }
          return next;
        });
      }
      if (remoteAlerts.length > 0) {
        setAlerts(remoteAlerts);
      }
      setSyncMode("apps_script");
      setLastSyncAt(new Date().toISOString());
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to sync from Apps Script";
      setSyncMode("apps_script_error");
      setLastSyncError(message);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Auto-sync once Apps Script config is hydrated and valid
  useEffect(() => {
    if (!hydrated) return;
    if (isValidAppsScriptUrl(appsScriptConfig.webAppUrl)) {
      void syncFromAppsScript();
    }
  }, [hydrated, appsScriptConfig.webAppUrl, syncFromAppsScript]);

  const alertsRef = useRef(alerts);
  useEffect(() => {
    alertsRef.current = alerts;
  }, [alerts]);

  const emitAlert = useCallback((alert: CameraAlert) => {
    if (isRepeatCameraAlert(alert, alertsRef.current)) return;
    alertsRef.current = [alert, ...alertsRef.current].slice(0, 100);
    setAlerts((prev) => [alert, ...prev].slice(0, 100));

    if (alert.eventType === "offline" || alert.eventType === "error") {
      toast.error(
        `${alert.cameraId} · ${alert.eventType === "offline" ? "Camera Offline" : "Stream Error"}`,
        {
          description: alert.message,
        },
      );
    } else if (alert.eventType === "lagging") {
      toast.warning(`${alert.cameraId} · Stream Lagging`, {
        description: alert.message,
      });
    } else if (alert.eventType === "recovered") {
      toast.success(`${alert.cameraId} · Camera Recovered`, {
        description: alert.message,
      });
    }

    const client = appsScriptClientRef.current;
    if (client.isConfigured) {
      void client.recordAlert(alert).catch(() => {});
    }
  }, []);

  const runHealthSweepNow = useCallback(() => {
    const now = new Date();
    const currentCameras = camerasRef.current;
    const triggeredAlerts: CameraAlert[] = [];
    const statusUpdates: Record<string, { status: CameraRecord["status"]; lastHeartbeat: string }> =
      {};
    const heartbeatBatch: Array<{
      id: string;
      cameraId: string;
      status: CameraRecord["status"];
      fps: number;
      latencyMs: number;
      uptimePercent: number;
      connectionFailures: number;
      reconnectionCount: number;
      lastHeartbeat: string;
      recordedAt: string;
    }> = [];

    setHealthById((prevMap) => {
      const nextMap: Record<string, CameraHealthMetrics> = {};
      for (const cam of currentCameras) {
        const telemetry = liveTelemetryRef.current[cam.id];
        const faultMode = faultModesRef.current[cam.id] ?? "none";
        const { metrics, alert } = evaluateCameraHealthTick(
          cam,
          prevMap[cam.id],
          telemetry,
          faultMode,
          healthCheckIntervalSec,
          now,
        );

        // Consume one-shot delta counters after applying
        if (telemetry && (telemetry.connectionFailureDelta || telemetry.reconnectionDelta)) {
          liveTelemetryRef.current[cam.id] = {
            ...telemetry,
            connectionFailureDelta: 0,
            reconnectionDelta: 0,
          };
        }

        nextMap[cam.id] = metrics;
        statusUpdates[cam.id] = {
          status: metrics.status,
          lastHeartbeat: metrics.lastHeartbeat,
        };
        if (alert) {
          triggeredAlerts.push(alert);
        }

        heartbeatBatch.push({
          id: cam.id,
          cameraId: cam.cameraId,
          status: metrics.status,
          fps: metrics.currentFps,
          latencyMs: metrics.latencyMs,
          uptimePercent: metrics.uptimePercent,
          connectionFailures: metrics.connectionFailures,
          reconnectionCount: metrics.reconnectionCount,
          lastHeartbeat: metrics.lastHeartbeat,
          recordedAt: now.toISOString(),
        });
      }
      return nextMap;
    });

    setCameras((prev) =>
      prev.map((cam) => {
        const update = statusUpdates[cam.id];
        if (!update) return cam;
        if (cam.status === update.status && cam.lastHeartbeat === update.lastHeartbeat) {
          return cam;
        }
        return {
          ...cam,
          status: update.status,
          lastHeartbeat: update.lastHeartbeat,
        };
      }),
    );

    for (const alert of triggeredAlerts) {
      emitAlert(alert);
    }

    const client = appsScriptClientRef.current;
    if (client.isConfigured && heartbeatBatch.length > 0) {
      void client.recordHeartbeats(heartbeatBatch).catch(() => {});
    }
  }, [emitAlert, healthCheckIntervalSec]);

  useEffect(() => {
    if (isHealthPollingPaused) return;
    const ms = Math.max(2000, healthCheckIntervalSec * 1000);
    const timer = window.setInterval(runHealthSweepNow, ms);
    return () => window.clearInterval(timer);
  }, [healthCheckIntervalSec, isHealthPollingPaused, runHealthSweepNow]);

  const reportStreamTelemetry = useCallback(
    (cameraRecordId: string, report: StreamTelemetryReport) => {
      const prevReport = liveTelemetryRef.current[cameraRecordId];
      liveTelemetryRef.current[cameraRecordId] = {
        ...prevReport,
        ...report,
        connectionFailureDelta:
          (prevReport?.connectionFailureDelta ?? 0) + (report.connectionFailureDelta ?? 0),
        reconnectionDelta: (prevReport?.reconnectionDelta ?? 0) + (report.reconnectionDelta ?? 0),
      };

      const camera = camerasRef.current.find((c) => c.id === cameraRecordId);
      if (!camera) return;

      // Immediately reflect status transitions without waiting for next 5s tick
      if (
        report.status !== camera.status ||
        report.reconnectionDelta ||
        report.connectionFailureDelta
      ) {
        const now = new Date();
        const previousMetrics = healthByIdRef.current[cameraRecordId];
        const { metrics, alert } = evaluateCameraHealthTick(
          camera,
          previousMetrics,
          liveTelemetryRef.current[cameraRecordId],
          faultModesRef.current[cameraRecordId] ?? "none",
          1,
          now,
        );
        if (liveTelemetryRef.current[cameraRecordId]) {
          liveTelemetryRef.current[cameraRecordId] = {
            ...liveTelemetryRef.current[cameraRecordId],
            connectionFailureDelta: 0,
            reconnectionDelta: 0,
          };
        }

        healthByIdRef.current = { ...healthByIdRef.current, [cameraRecordId]: metrics };
        setHealthById((prevMap) => ({ ...prevMap, [cameraRecordId]: metrics }));

        setCameras((prev) =>
          prev.map((cam) =>
            cam.id === cameraRecordId
              ? { ...cam, status: metrics.status, lastHeartbeat: metrics.lastHeartbeat }
              : cam,
          ),
        );

        if (alert) {
          emitAlert(alert);
        }
      }
    },
    [emitAlert],
  );

  const setCameraFaultMode = useCallback(
    (cameraRecordId: string, mode: SimulatedFaultMode) => {
      faultModesRef.current = { ...faultModesRef.current, [cameraRecordId]: mode };
      setFaultModes((prev) => ({ ...prev, [cameraRecordId]: mode }));

      const camera = camerasRef.current.find((c) => c.id === cameraRecordId);
      if (!camera) return;

      const now = new Date();
      const previousMetrics = healthByIdRef.current[cameraRecordId];
      const { metrics, alert } = evaluateCameraHealthTick(
        camera,
        previousMetrics,
        mode === "none"
          ? { status: "ONLINE", fps: camera.fps, latencyMs: 55, error: null }
          : undefined,
        mode,
        1,
        now,
      );

      healthByIdRef.current = { ...healthByIdRef.current, [cameraRecordId]: metrics };
      setHealthById((prevMap) => ({ ...prevMap, [cameraRecordId]: metrics }));

      setCameras((prev) =>
        prev.map((cam) =>
          cam.id === cameraRecordId
            ? { ...cam, status: metrics.status, lastHeartbeat: metrics.lastHeartbeat }
            : cam,
        ),
      );

      if (alert) {
        emitAlert(alert);
      }
    },
    [emitAlert],
  );

  const addCamera = useCallback(async (input: CameraFormInput): Promise<CameraRecord> => {
    const normalizedId = input.cameraId.trim().toUpperCase();
    const duplicate = camerasRef.current.find((c) => c.cameraId.toUpperCase() === normalizedId);
    if (duplicate) {
      throw new Error(`Camera ID "${normalizedId}" already exists.`);
    }

    const now = new Date().toISOString();
    const localRecord: CameraRecord = {
      ...input,
      id: `cam-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      cameraId: normalizedId,
      status: input.enabled
        ? input.streamType === "simulated" || input.streamType === "uploaded_video"
          ? "ONLINE"
          : "CONNECTING"
        : "OFFLINE",
      lastHeartbeat: now,
      createdAt: now,
      updatedAt: now,
    };

    setCameras((prev) => [...prev, localRecord]);
    setHealthById((prev) => ({
      ...prev,
      [localRecord.id]: createInitialHealth(localRecord),
    }));

    const client = appsScriptClientRef.current;
    if (client.isConfigured) {
      try {
        const remote = await client.createCamera({
          ...input,
          cameraId: normalizedId,
          id: localRecord.id,
        });
        setCameras((prev) =>
          prev.map((c) => (c.id === localRecord.id ? { ...localRecord, ...remote } : c)),
        );
        setSyncMode("apps_script");
        setLastSyncAt(new Date().toISOString());
        toast.success(`Camera ${normalizedId} saved to Google Sheets`);
        return { ...localRecord, ...remote };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Apps Script write failed";
        setSyncMode("apps_script_error");
        setLastSyncError(msg);
        toast.warning(`Saved ${normalizedId} locally (Apps Script sync failed: ${msg})`);
      }
    } else {
      toast.success(`Camera ${normalizedId} added`);
    }

    return localRecord;
  }, []);

  const updateCamera = useCallback(
    async (id: string, patch: Partial<CameraFormInput>): Promise<CameraRecord> => {
      const existing = camerasRef.current.find((c) => c.id === id);
      if (!existing) throw new Error("Camera not found");

      const nextCameraId = patch.cameraId ? patch.cameraId.trim().toUpperCase() : existing.cameraId;

      const duplicate = camerasRef.current.find(
        (c) => c.id !== id && c.cameraId.toUpperCase() === nextCameraId,
      );
      if (duplicate) {
        throw new Error(`Camera ID "${nextCameraId}" is already assigned to another camera.`);
      }

      const updated: CameraRecord = {
        ...existing,
        ...patch,
        cameraId: nextCameraId,
        status:
          patch.enabled === false
            ? "OFFLINE"
            : patch.enabled === true && !existing.enabled
              ? "CONNECTING"
              : existing.status,
        updatedAt: new Date().toISOString(),
      };

      setCameras((prev) => prev.map((c) => (c.id === id ? updated : c)));
      setHealthById((prev) => {
        const cur = prev[id];
        if (!cur) return { ...prev, [id]: createInitialHealth(updated) };
        return {
          ...prev,
          [id]: { ...cur, cameraId: updated.cameraId, targetFps: updated.fps },
        };
      });

      const client = appsScriptClientRef.current;
      if (client.isConfigured) {
        try {
          await client.updateCamera(id, updated);
          setSyncMode("apps_script");
          setLastSyncAt(new Date().toISOString());
        } catch (err) {
          setSyncMode("apps_script_error");
          setLastSyncError(err instanceof Error ? err.message : "Apps Script update failed");
        }
      }

      toast.success(`Updated ${updated.cameraId} (${updated.name})`);
      return updated;
    },
    [],
  );

  const deleteCamera = useCallback(async (id: string) => {
    const target = camerasRef.current.find((c) => c.id === id);
    setCameras((prev) => prev.filter((c) => c.id !== id));
    setHealthById((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setFaultModes((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    delete liveTelemetryRef.current[id];

    const client = appsScriptClientRef.current;
    if (client.isConfigured) {
      try {
        await client.deleteCamera(id);
        setSyncMode("apps_script");
        setLastSyncAt(new Date().toISOString());
      } catch (err) {
        setSyncMode("apps_script_error");
        setLastSyncError(err instanceof Error ? err.message : "Apps Script delete failed");
      }
    }

    if (target) {
      toast.success(`Removed camera ${target.cameraId}`);
    }
  }, []);

  const toggleCameraEnabled = useCallback(async (id: string, enabled: boolean) => {
    const target = camerasRef.current.find((c) => c.id === id);
    if (!target) return;

    const nextStatus: CameraRecord["status"] = enabled
      ? target.streamType === "simulated" || target.streamType === "uploaded_video"
        ? "ONLINE"
        : "CONNECTING"
      : "OFFLINE";

    if (enabled && faultModesRef.current[id] === "offline") {
      faultModesRef.current = { ...faultModesRef.current, [id]: "none" };
      setFaultModes((prev) => ({ ...prev, [id]: "none" }));
    }

    setCameras((prev) =>
      prev.map((cam) =>
        cam.id === id
          ? { ...cam, enabled, status: nextStatus, updatedAt: new Date().toISOString() }
          : cam,
      ),
    );
    setHealthById((prev) => {
      const cur = prev[id];
      if (!cur) return prev;
      return {
        ...prev,
        [id]: {
          ...cur,
          status: nextStatus,
          currentFps: enabled ? cur.targetFps : 0,
          lastError: enabled ? null : "Camera disabled by operator",
        },
      };
    });

    const client = appsScriptClientRef.current;
    if (client.isConfigured) {
      try {
        await client.toggleCamera(id, enabled);
        setSyncMode("apps_script");
        setLastSyncAt(new Date().toISOString());
      } catch (err) {
        setSyncMode("apps_script_error");
        setLastSyncError(err instanceof Error ? err.message : "Apps Script toggle failed");
      }
    }

    toast.info(`${target.cameraId} ${enabled ? "enabled" : "disabled"}`);
  }, []);

  const assignCameraZone = useCallback(async (id: string, zone: string, location: string) => {
    const target = camerasRef.current.find((c) => c.id === id);
    if (!target) return;

    const updatedAt = new Date().toISOString();
    setCameras((prev) =>
      prev.map((cam) =>
        cam.id === id ? { ...cam, zone: zone.trim(), location: location.trim(), updatedAt } : cam,
      ),
    );

    const client = appsScriptClientRef.current;
    if (client.isConfigured) {
      try {
        await client.assignZone(id, location.trim(), zone.trim());
        setSyncMode("apps_script");
        setLastSyncAt(updatedAt);
      } catch (err) {
        setSyncMode("apps_script_error");
        setLastSyncError(err instanceof Error ? err.message : "Apps Script zone assign failed");
      }
    }

    toast.success(`Assigned ${target.cameraId} to ${zone.trim()} · ${location.trim()}`);
  }, []);

  const addSampleFleet = useCallback(async (): Promise<number> => {
    const existingIds = new Set(camerasRef.current.map((c) => c.cameraId.toUpperCase()));
    let nextNum = camerasRef.current.length + 1;
    let added = 0;

    for (const template of EXTRA_FLEET_CAMERAS) {
      let candidateId = `CAM-${String(nextNum).padStart(2, "0")}`;
      while (existingIds.has(candidateId)) {
        nextNum += 1;
        candidateId = `CAM-${String(nextNum).padStart(2, "0")}`;
      }
      existingIds.add(candidateId);
      await addCamera({ ...template, cameraId: candidateId });
      added += 1;
      nextNum += 1;
    }

    return added;
  }, [addCamera]);

  const setSlotCamera = useCallback((slotIndex: number, cameraRecordId: string) => {
    setSlotAssignments((prev) => ({ ...prev, [slotIndex]: cameraRecordId }));
  }, []);

  const focusCameraInWall = useCallback((cameraRecordId: string) => {
    setGridLayout("1x1");
    setSlotAssignments((prev) => ({ ...prev, 0: cameraRecordId }));
  }, []);

  const registerUploadedVideo = useCallback((file: File): UploadedVideoAsset => {
    const objectUrl = URL.createObjectURL(file);
    uploadedBlobUrlsRef.current.push(objectUrl);
    const asset: UploadedVideoAsset = {
      id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      url: objectUrl,
      sizeBytes: file.size,
      mimeType: file.type || "video/mp4",
      uploadedAt: new Date().toISOString(),
    };
    setUploadedVideos((prev) => [asset, ...prev]);
    return asset;
  }, []);

  const uploadedBlobUrls = useMemo(() => {
    const map: Record<string, string> = {};
    for (const asset of uploadedVideos) {
      map[asset.id] = asset.url;
      map[asset.url] = asset.url;
    }
    return map;
  }, [uploadedVideos]);

  const addSnapshot = useCallback(
    (snapshot: Omit<CapturedSnapshot, "id" | "capturedAt">): CapturedSnapshot => {
      const full: CapturedSnapshot = {
        ...snapshot,
        id: `snap-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        capturedAt: new Date().toISOString(),
      };
      setSnapshots((prev) => [full, ...prev].slice(0, 24));
      return full;
    },
    [],
  );

  const acknowledgeAlert = useCallback((alertId: string) => {
    setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, acknowledged: true } : a)));
    const client = appsScriptClientRef.current;
    if (client.isConfigured) {
      void client.acknowledgeAlert(alertId).catch(() => {});
    }
  }, []);

  const acknowledgeAllAlerts = useCallback(() => {
    setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: true })));
  }, []);

  const clearAlerts = useCallback(() => {
    setAlerts([]);
  }, []);

  const updateGatewayConfig = useCallback((config: GatewayConfig) => {
    setGatewayConfig(config);
    toast.success("MediaMTX Gateway configuration saved");
  }, []);

  const updateAppsScriptConfig = useCallback((config: AppsScriptConfig) => {
    setAppsScriptConfig(config);
    appsScriptClientRef.current = new AppsScriptClient(config);
    if (!isValidAppsScriptUrl(config.webAppUrl)) {
      setSyncMode("local");
      setLastSyncError(null);
      toast.info("Switched to local browser storage mode");
    } else {
      toast.success("Google Apps Script Web App URL saved");
    }
  }, []);

  const testAppsScriptConnection = useCallback(
    async (override?: AppsScriptConfig): Promise<AppsScriptHealthResponse> => {
      const cfg = override ?? appsScriptConfig;
      const client = new AppsScriptClient(cfg);
      const result = await client.checkHealth();
      if (result.ok) {
        setSyncMode("apps_script");
        setLastSyncAt(new Date().toISOString());
        setLastSyncError(null);
      } else {
        setSyncMode("apps_script_error");
        setLastSyncError(result.error ?? "Connection test failed");
      }
      return result;
    },
    [appsScriptConfig],
  );

  const pushCamerasToAppsScript = useCallback(async () => {
    const client = appsScriptClientRef.current;
    if (!client.isConfigured) {
      throw new Error("Configure a Google Apps Script Web App URL first.");
    }
    setIsSyncing(true);
    setLastSyncError(null);
    try {
      await client.seedDefaults(camerasRef.current);
      setSyncMode("apps_script");
      setLastSyncAt(new Date().toISOString());
      toast.success(`Synced ${camerasRef.current.length} cameras to Google Sheets`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to push cameras";
      setSyncMode("apps_script_error");
      setLastSyncError(message);
      toast.error(message);
      throw err;
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const unreadAlertCount = useMemo(() => alerts.filter((a) => !a.acknowledged).length, [alerts]);

  const zones = useMemo(() => {
    const set = new Set<string>([
      "Building A",
      "Building B",
      "East Wing",
      "Residential Block",
      "South Yard",
      "Perimeter",
    ]);
    for (const cam of cameras) {
      if (cam.zone.trim()) set.add(cam.zone.trim());
    }
    return Array.from(set).sort();
  }, [cameras]);

  const value: CameraPlatformContextValue = {
    cameras,
    healthById,
    alerts,
    unreadAlertCount,
    snapshots,
    uploadedVideos,
    uploadedBlobUrls,
    faultModes,
    gatewayConfig,
    appsScriptConfig,
    syncMode,
    lastSyncAt,
    lastSyncError,
    isSyncing,
    healthCheckIntervalSec,
    isHealthPollingPaused,
    gridLayout,
    slotAssignments,
    zones,
    addCamera,
    updateCamera,
    deleteCamera,
    toggleCameraEnabled,
    assignCameraZone,
    addSampleFleet,
    reportStreamTelemetry,
    setCameraFaultMode,
    runHealthSweepNow,
    setHealthCheckIntervalSec,
    setHealthPollingPaused,
    setGridLayout,
    setSlotCamera,
    focusCameraInWall,
    registerUploadedVideo,
    addSnapshot,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    clearAlerts,
    updateGatewayConfig,
    updateAppsScriptConfig,
    testAppsScriptConnection,
    syncFromAppsScript,
    pushCamerasToAppsScript,
  };

  return <CameraPlatformContext.Provider value={value}>{children}</CameraPlatformContext.Provider>;
}

export function useCameraPlatform(): CameraPlatformContextValue {
  const ctx = useContext(CameraPlatformContext);
  if (!ctx) {
    throw new Error("useCameraPlatform must be used within a CameraPlatformProvider");
  }
  return ctx;
}
