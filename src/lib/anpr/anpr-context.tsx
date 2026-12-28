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
import type {
  AuditLogEntry,
  DetectionRecord,
  PipelineConfig,
  ProcessingFailureLog,
  VehicleType,
  VerificationStatus,
} from "./anpr-types";
import { DEFAULT_PIPELINE_CONFIG } from "./anpr-types";
import { useCameraPlatform } from "./camera-context";
import { computeMotionDelta, DetectionProcessingQueue } from "./detection-queue";
import { normalizeIndianPlateNumber } from "./indian-plate-normalizer";
import {
  getEnvSupabaseConfig,
  getSupabaseClient,
  insertDetectionToSupabase,
  subscribeToDetectionsRealtime,
  uploadSnapshotToSupabase,
  type SupabaseConfig,
} from "./supabase-client";
import { BY_ID, isShared, useSharedList } from "./use-shared-list";

export interface ANPRContextValue {
  detections: DetectionRecord[];
  pipelineConfig: PipelineConfig;
  failureLogs: ProcessingFailureLog[];
  supabaseConfig: SupabaseConfig;
  isSupabaseConnected: boolean;
  isProcessingActive: boolean;
  unreviewedCount: number;

  // Actions
  updatePipelineConfig: (patch: Partial<PipelineConfig>) => void;
  updateSupabaseConfig: (config: SupabaseConfig) => void;
  captureAndProcessCameraFrame: (
    cameraRecordId: string,
    canvas: HTMLCanvasElement,
    forceProcess?: boolean,
  ) => boolean;
  captureAndProcessFromDataUrl: (
    cameraRecordId: string,
    dataUrl: string,
    forceProcess?: boolean,
  ) => Promise<boolean>;
  correctDetectionOcr: (
    detectionId: string,
    newPlateNumber: string,
    newVehicleType?: VehicleType,
    newStatus?: VerificationStatus,
    reason?: string,
    operatorName?: string,
  ) => void;
  markVerificationStatus: (detectionId: string, status: VerificationStatus) => void;
  deleteDetection: (detectionId: string) => void;
  clearDetections: () => void;
  clearFailureLogs: () => void;
  triggerManualTestDetection: (cameraId?: string) => Promise<DetectionRecord | null>;
}

export const ANPRContext = createContext<ANPRContextValue | null>(null);

const STORAGE_KEYS = {
  DETECTIONS: "gatewatch_p3_detections_v1",
  CONFIG: "gatewatch_p3_pipeline_config_v1",
  SUPABASE: "gatewatch_p3_supabase_config_v1",
};

function createInitialDetections(): DetectionRecord[] {
  const now = new Date();
  const tMinusMinutes = (mins: number) => new Date(now.getTime() - mins * 60000).toISOString();
  const t1 = tMinusMinutes(105);
  const t2 = tMinusMinutes(190);
  const t3 = tMinusMinutes(45);
  const t4 = tMinusMinutes(320);
  const t5 = tMinusMinutes(60);

  return [
    {
      id: "det-seed-01",
      cameraId: "CAM-01",
      cameraName: "North entrance",
      cameraLocation: "Building A · Entry lane",
      zone: "Building A",
      plateNumber: "TN 09 CK 1482",
      rawOcrText: "TN 09 CK 1482",
      confidence: 98,
      confidenceTier: "high",
      vehicleType: "Car",
      vehicleColor: "White",
      vehicleSnapshotUrl: campusEntryImage,
      plateSnapshotUrl: campusEntryImage,
      detectionTimestamp: t1,
      verificationStatus: "verified",
      processingStatus: "completed",
      source: "simulated",
      vehicleBBox: { x: 0.22, y: 0.28, width: 0.56, height: 0.58 },
      plateBBox: { x: 0.38, y: 0.68, width: 0.24, height: 0.12 },
      formatType: "standard",
      auditTrail: [],
      createdAt: t1,
      updatedAt: t1,
    },
    {
      id: "det-seed-02",
      cameraId: "CAM-02",
      cameraName: "Parking level 2",
      cameraLocation: "East wing · Ramp",
      zone: "East Wing",
      plateNumber: "KA 03 MN 9091",
      rawOcrText: "KA 03 MN 9091",
      confidence: 94,
      confidenceTier: "high",
      vehicleType: "SUV",
      vehicleColor: "Black",
      vehicleSnapshotUrl: parkingDeckImage,
      plateSnapshotUrl: parkingDeckImage,
      detectionTimestamp: t2,
      verificationStatus: "verified",
      processingStatus: "completed",
      source: "simulated",
      vehicleBBox: { x: 0.2, y: 0.25, width: 0.6, height: 0.6 },
      plateBBox: { x: 0.4, y: 0.65, width: 0.22, height: 0.11 },
      formatType: "standard",
      auditTrail: [],
      createdAt: t2,
      updatedAt: t2,
    },
    {
      id: "det-seed-03",
      cameraId: "CAM-03",
      cameraName: "West gate",
      cameraLocation: "Residential block · Exit",
      zone: "Residential Block",
      plateNumber: "MH 12 QX 6077",
      rawOcrText: "MH 12 QX 6077",
      confidence: 81,
      confidenceTier: "medium",
      vehicleType: "Car",
      vehicleColor: "Silver",
      vehicleSnapshotUrl: westGateImage,
      plateSnapshotUrl: westGateImage,
      detectionTimestamp: t3,
      verificationStatus: "review_recommended",
      processingStatus: "completed",
      source: "simulated",
      vehicleBBox: { x: 0.25, y: 0.3, width: 0.5, height: 0.55 },
      plateBBox: { x: 0.42, y: 0.7, width: 0.2, height: 0.1 },
      formatType: "standard",
      auditTrail: [],
      createdAt: t3,
      updatedAt: t3,
    },
    {
      id: "det-seed-04",
      cameraId: "CAM-01",
      cameraName: "North entrance",
      cameraLocation: "Building A · Entry lane",
      zone: "Building A",
      plateNumber: "KL 07 BP 2214",
      rawOcrText: "KL 07 BP 2214",
      confidence: 97,
      confidenceTier: "high",
      vehicleType: "Motorcycle",
      vehicleColor: "Black",
      vehicleSnapshotUrl: campusEntryImage,
      plateSnapshotUrl: campusEntryImage,
      detectionTimestamp: t4,
      verificationStatus: "verified",
      processingStatus: "completed",
      source: "simulated",
      vehicleBBox: { x: 0.3, y: 0.35, width: 0.4, height: 0.5 },
      plateBBox: { x: 0.44, y: 0.72, width: 0.16, height: 0.08 },
      formatType: "standard",
      auditTrail: [],
      createdAt: t4,
      updatedAt: t4,
    },
    {
      id: "det-seed-05",
      cameraId: "CAM-04",
      cameraName: "Logistics yard",
      cameraLocation: "Loading zone · South",
      zone: "South Yard",
      plateNumber: "UP 16 Z 9999",
      rawOcrText: "UP 16 Z 9999",
      confidence: 72,
      confidenceTier: "low",
      vehicleType: "Commercial",
      vehicleColor: "White",
      vehicleSnapshotUrl: logisticsYardImage,
      plateSnapshotUrl: logisticsYardImage,
      detectionTimestamp: t5,
      verificationStatus: "manual_verification_required",
      processingStatus: "completed",
      source: "simulated",
      vehicleBBox: { x: 0.2, y: 0.2, width: 0.6, height: 0.65 },
      plateBBox: { x: 0.4, y: 0.75, width: 0.22, height: 0.12 },
      formatType: "standard",
      auditTrail: [],
      createdAt: t5,
      updatedAt: t5,
    },
  ];
}

/** Read by the camera software on this computer, not received from another one. */
const madeHere = new Set<string>();
/**
 * Each detection becomes one movement. With a shared database every open screen receives it, so
 * only the computer that read the plate may record the movement.
 */
export const recordsMovementOf = (detectionId: string) => !isShared() || madeHere.has(detectionId);

export function ANPRProvider({ children }: { children: ReactNode }) {
  const { cameras } = useCameraPlatform();

  const [detections, setDetections] = useState<DetectionRecord[]>(() => {
    if (isShared()) return [];
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEYS.DETECTIONS);
        if (raw) return JSON.parse(raw) as DetectionRecord[];
      } catch {
        /* Fallback to seeded detections if localStorage JSON is unreadable */
      }
    }
    return createInitialDetections();
  });
  useSharedList("detections", detections, setDetections, {
    ...BY_ID,
    cap: 200,
    limit: 200,
    quiet: true,
  });

  const [pipelineConfig, setPipelineConfig] = useState<PipelineConfig>(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEYS.CONFIG);
        if (raw) return { ...DEFAULT_PIPELINE_CONFIG, ...JSON.parse(raw) };
      } catch {
        /* Fallback to default pipeline configuration */
      }
    }
    return DEFAULT_PIPELINE_CONFIG;
  });

  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig>(getEnvSupabaseConfig);
  const [failureLogs, setFailureLogs] = useState<ProcessingFailureLog[]>([]);
  const [isProcessingActive, setIsProcessingActive] = useState(false);

  const prevMotionFrameMap = useRef<Map<string, ImageData>>(new Map());
  const supabaseClient = useMemo(() => getSupabaseClient(supabaseConfig), [supabaseConfig]);

  // Persist detections
  useEffect(() => {
    if (typeof window === "undefined" || isShared()) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.DETECTIONS,
        JSON.stringify(detections.slice(0, 100)),
      );
    } catch {
      /* Ignore storage quota limits */
    }
  }, [detections]);

  // Persist pipeline config
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(pipelineConfig));
    } catch {
      /* Ignore storage quota limits */
    }
  }, [pipelineConfig]);

  const handleNewDetectionRecord = useCallback(
    async (record: DetectionRecord) => {
      madeHere.add(record.id);
      // Deduplicate if already present by id
      setDetections((prev) => {
        if (prev.some((d) => d.id === record.id)) return prev;
        return [record, ...prev].slice(0, 200);
      });

      if (record.isDuplicateSuppressed) {
        return; // Don't send toast notification if duplicate within cooldown window
      }

      // Upload snapshots to Supabase storage bucket if configured
      if (pipelineConfig.saveSnapshotsToSupabase && supabaseClient && !isShared()) {
        try {
          const [vUrl, pUrl] = await Promise.all([
            uploadSnapshotToSupabase(
              record.vehicleSnapshotUrl,
              "vehicle",
              record.cameraId,
              supabaseClient,
            ),
            uploadSnapshotToSupabase(
              record.plateSnapshotUrl,
              "plate",
              record.cameraId,
              supabaseClient,
            ),
          ]);
          record.vehicleSnapshotUrl = vUrl;
          record.plateSnapshotUrl = pUrl;
        } catch {
          /* Retain inline snapshot data URLs when Supabase upload fails */
        }
      }

      // Persist to Supabase detections table if connected
      if (supabaseClient && !isShared()) {
        void insertDetectionToSupabase(record, supabaseClient);
      }

      // Toast notification for operator
      if (record.confidenceTier === "high") {
        toast.success(`Vehicle Detected · ${record.plateNumber}`, {
          description: `${record.vehicleColor} ${record.vehicleType} at ${record.cameraName} (${record.confidence}% conf)`,
        });
      } else if (record.confidenceTier === "medium") {
        toast.info(`Plate Review · ${record.plateNumber}`, {
          description: `${record.vehicleType} at ${record.cameraName} (${record.confidence}% conf)`,
        });
      } else {
        toast.warning(`Manual Verification Needed`, {
          description: `Low confidence OCR (${record.confidence}%) on ${record.cameraName}`,
        });
      }
    },
    [pipelineConfig.saveSnapshotsToSupabase, supabaseClient],
  );

  const handleFailureLog = useCallback((log: ProcessingFailureLog) => {
    setFailureLogs((prev) => [log, ...prev].slice(0, 50));
    toast.error(`ANPR Processing Error (${log.cameraId})`, {
      description: log.error,
    });
  }, []);

  const queueRef = useRef<DetectionProcessingQueue | null>(null);

  useEffect(() => {
    queueRef.current = new DetectionProcessingQueue(
      pipelineConfig,
      handleNewDetectionRecord,
      handleFailureLog,
    );
  }, [pipelineConfig, handleNewDetectionRecord, handleFailureLog]);

  // Realtime Supabase Subscription
  useEffect(() => {
    if (!supabaseClient || isShared()) return;
    const channel = subscribeToDetectionsRealtime(supabaseClient, (record) => {
      setDetections((prev) => {
        if (prev.some((d) => d.id === record.id)) return prev;
        return [record, ...prev].slice(0, 200);
      });
    });
    return () => {
      if (channel) void channel.unsubscribe();
    };
  }, [supabaseClient]);

  const updatePipelineConfig = useCallback((patch: Partial<PipelineConfig>) => {
    setPipelineConfig((prev) => ({ ...prev, ...patch }));
    toast.success("AI Pipeline configuration updated");
  }, []);

  const updateSupabaseConfig = useCallback((config: SupabaseConfig) => {
    setSupabaseConfig(config);
    if (config.url && config.anonKey) {
      toast.success("Supabase connection configured");
    }
  }, []);

  const captureAndProcessCameraFrame = useCallback(
    (cameraRecordId: string, canvas: HTMLCanvasElement, forceProcess = false): boolean => {
      if (!queueRef.current) return false;
      const camera = cameras.find((c) => c.id === cameraRecordId);
      if (!camera || !camera.enabled) return false;
      // Sample readings must never reach a real database, where they could raise alerts.
      if (isShared() && pipelineConfig.aiProvider !== "edge_yolo") return false;

      // Check motion detection
      if (!forceProcess && pipelineConfig.motionDetectionEnabled) {
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          const prevImg = prevMotionFrameMap.current.get(cameraRecordId) ?? null;
          const { currentImgData, hasMotion } = computeMotionDelta(
            ctx,
            canvas.width,
            canvas.height,
            prevImg,
            pipelineConfig.motionSensitivity,
          );
          prevMotionFrameMap.current.set(cameraRecordId, currentImgData);
          if (!hasMotion) {
            return false; // Skip frame: no significant motion detected, saving compute/API quota
          }
        }
      }

      setIsProcessingActive(true);
      const enqueued = queueRef.current.enqueue({
        cameraId: camera.cameraId,
        cameraName: camera.name,
        cameraLocation: camera.location,
        zone: camera.zone,
        frameCanvas: canvas,
        capturedAt: new Date().toISOString(),
      });

      setTimeout(() => setIsProcessingActive(false), 800);
      return enqueued;
    },
    [
      cameras,
      pipelineConfig.aiProvider,
      pipelineConfig.motionDetectionEnabled,
      pipelineConfig.motionSensitivity,
    ],
  );

  const captureAndProcessFromDataUrl = useCallback(
    async (cameraRecordId: string, dataUrl: string, forceProcess = false): Promise<boolean> => {
      return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || 640;
          canvas.height = img.naturalHeight || 360;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(false);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const result = captureAndProcessCameraFrame(cameraRecordId, canvas, forceProcess);
          resolve(result);
        };
        img.onerror = () => {
          resolve(false);
        };
        img.src = dataUrl;
      });
    },
    [captureAndProcessCameraFrame],
  );

  const correctDetectionOcr = useCallback(
    (
      detectionId: string,
      newPlateNumber: string,
      newVehicleType?: VehicleType,
      newStatus: VerificationStatus = "manually_corrected",
      reason = "Operator manual correction",
      operatorName = "Security Operator",
    ) => {
      const normalized = normalizeIndianPlateNumber(newPlateNumber);
      const now = new Date().toISOString();

      setDetections((prev) =>
        prev.map((item) => {
          if (item.id !== detectionId) return item;

          const auditEntry: AuditLogEntry = {
            id: `audit-${Date.now()}`,
            operatorId: "OP-01",
            operatorName,
            timestamp: now,
            action: "ocr_correction",
            previousValue: item.plateNumber,
            newValue: normalized.normalizedPlate,
            reason: reason || "Operator manual review",
          };

          return {
            ...item,
            plateNumber: normalized.normalizedPlate,
            vehicleType: newVehicleType ?? item.vehicleType,
            verificationStatus: newStatus,
            confidence: Math.max(item.confidence, 99),
            confidenceTier: "high",
            formatType: normalized.formatType,
            auditTrail: [auditEntry, ...item.auditTrail],
            updatedAt: now,
          };
        }),
      );

      toast.success(`OCR Updated · ${normalized.normalizedPlate}`, {
        description: `Correction logged in audit trail.`,
      });
    },
    [],
  );

  const markVerificationStatus = useCallback((detectionId: string, status: VerificationStatus) => {
    setDetections((prev) =>
      prev.map((item) =>
        item.id === detectionId ? { ...item, verificationStatus: status } : item,
      ),
    );
    toast.info(`Status updated to ${status}`);
  }, []);

  const deleteDetection = useCallback((detectionId: string) => {
    setDetections((prev) => prev.filter((d) => d.id !== detectionId));
    toast.success("Detection removed from feed");
  }, []);

  const clearDetections = useCallback(() => {
    setDetections([]);
    toast.info("Cleared live detections");
  }, []);

  const clearFailureLogs = useCallback(() => {
    setFailureLogs([]);
    queueRef.current?.clearFailureLogs();
    toast.info("Cleared failure logs");
  }, []);

  const triggerManualTestDetection = useCallback(
    async (cameraId?: string): Promise<DetectionRecord | null> => {
      const targetCam = cameraId
        ? (cameras.find((c) => c.cameraId === cameraId || c.id === cameraId) ?? cameras[0])
        : cameras[0];

      if (!targetCam) return null;

      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      // Draw background
      ctx.fillStyle = "#162028";
      ctx.fillRect(0, 0, 640, 360);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 24px monospace";
      ctx.fillText(`${targetCam.cameraId} · LIVE TEST VEHICLE`, 140, 180);

      const captured = captureAndProcessCameraFrame(targetCam.id, canvas, true);
      return captured ? (detections[0] ?? null) : null;
    },
    [cameras, captureAndProcessCameraFrame, detections],
  );

  const unreviewedCount = useMemo(
    () => detections.filter((d) => d.verificationStatus === "manual_verification_required").length,
    [detections],
  );

  const value: ANPRContextValue = {
    detections,
    pipelineConfig,
    failureLogs,
    supabaseConfig,
    isSupabaseConnected: Boolean(supabaseClient),
    isProcessingActive,
    unreviewedCount,
    updatePipelineConfig,
    updateSupabaseConfig,
    captureAndProcessCameraFrame,
    captureAndProcessFromDataUrl,
    correctDetectionOcr,
    markVerificationStatus,
    deleteDetection,
    clearDetections,
    clearFailureLogs,
    triggerManualTestDetection,
  };

  return <ANPRContext.Provider value={value}>{children}</ANPRContext.Provider>;
}

export function useANPR(): ANPRContextValue {
  const ctx = useContext(ANPRContext);
  if (!ctx) {
    throw new Error("useANPR must be used within an ANPRProvider");
  }
  return ctx;
}

export function useOptionalANPR(): ANPRContextValue | null {
  return useContext(ANPRContext);
}
