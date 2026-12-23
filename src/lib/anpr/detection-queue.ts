import type {
  ConfidenceTier,
  DetectionRecord,
  PipelineConfig,
  ProcessingFailureLog,
  VerificationStatus,
} from "./anpr-types";
import { detectVehicleAndPlate } from "./vehicle-detector";

export interface QueueJob {
  id: string;
  cameraId: string;
  cameraName: string;
  cameraLocation: string;
  zone: string;
  frameCanvas: HTMLCanvasElement;
  capturedAt: string;
  attempt: number;
}

export interface MotionDetectionState {
  lastImageData: ImageData | null;
  lastMotionScore: number;
}

/**
 * Computes frame motion difference between current canvas and previous sample.
 * Returns percentage (0 to 100) of pixels with significant luminance delta.
 */
export function computeMotionDelta(
  currentCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  previousImgData: ImageData | null,
  sensitivityThreshold = 25,
): { score: number; currentImgData: ImageData; hasMotion: boolean } {
  const currentImgData = currentCtx.getImageData(0, 0, width, height);
  if (!previousImgData) {
    return { score: 100, currentImgData, hasMotion: true }; // First frame always processes
  }

  const curr = currentImgData.data;
  const prev = previousImgData.data;
  let changedPixels = 0;
  const totalSampled = (width * height) / 16; // sample every 4th pixel for high speed

  for (let i = 0; i < curr.length; i += 16) {
    const diffR = Math.abs(curr[i]! - prev[i]!);
    const diffG = Math.abs(curr[i + 1]! - prev[i + 1]!);
    const diffB = Math.abs(curr[i + 2]! - prev[i + 2]!);
    const delta = (diffR + diffG + diffB) / 3;
    if (delta > sensitivityThreshold) {
      changedPixels += 1;
    }
  }

  const score = Math.round((changedPixels / totalSampled) * 100);
  const hasMotion = score >= 4; // At least 4% pixel change indicates moving vehicle

  return { score, currentImgData, hasMotion };
}

/**
 * Assigns confidence tier and initial verification status based on thresholds.
 * Thresholds: 90-100% High, 75-89% Medium, <75% Manual Verification Required.
 */
export function evaluateConfidenceTier(
  confidence: number,
  config: PipelineConfig,
): { tier: ConfidenceTier; status: VerificationStatus } {
  if (confidence >= config.highConfidenceThreshold) {
    return { tier: "high", status: "verified" };
  }
  if (confidence >= config.mediumConfidenceThreshold) {
    return { tier: "medium", status: "review_recommended" };
  }
  return { tier: "low", status: "manual_verification_required" };
}

/**
 * Detection Queue & Background Processing Worker.
 * Handles rate-limiting, motion filtering, duplicate suppression, retries, and failure logs.
 */
export class DetectionProcessingQueue {
  private queue: QueueJob[] = [];
  private isProcessing = false;
  private recentDetections: Map<string, number> = new Map(); // key: `${cameraId}:${plateNumber}` -> timestamp ms
  private failureLogs: ProcessingFailureLog[] = [];
  private readonly config: PipelineConfig;
  private readonly onDetection: (detection: DetectionRecord) => void;
  private readonly onFailure: (log: ProcessingFailureLog) => void;

  constructor(
    config: PipelineConfig,
    onDetection: (detection: DetectionRecord) => void,
    onFailure: (log: ProcessingFailureLog) => void = () => {},
  ) {
    this.config = config;
    this.onDetection = onDetection;
    this.onFailure = onFailure;
  }

  get queueLength(): number {
    return this.queue.length;
  }

  get failures(): ProcessingFailureLog[] {
    return [...this.failureLogs];
  }

  isDuplicateSuppressed(plateNumber: string, cameraId: string): boolean {
    const key = `${cameraId}:${plateNumber}`;
    const lastSeen = this.recentDetections.get(key);
    if (!lastSeen) return false;
    return Date.now() - lastSeen < this.config.duplicateCooldownSec * 1000;
  }

  enqueue(job: Omit<QueueJob, "id" | "attempt">): boolean {
    // Avoid memory bloat: drop extra frames if queue has > 6 pending items
    if (this.queue.length >= 6) {
      return false;
    }

    const fullJob: QueueJob = {
      ...job,
      id: `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      attempt: 1,
    };

    this.queue.push(fullJob);
    void this.processNext();
    return true;
  }

  clearQueue(): void {
    this.queue = [];
  }

  clearFailureLogs(): void {
    this.failureLogs = [];
  }

  private async processNext(): Promise<void> {
    if (this.isProcessing || this.queue.length === 0) return;
    this.isProcessing = true;

    const job = this.queue.shift();
    if (!job) {
      this.isProcessing = false;
      return;
    }

    try {
      const results = await detectVehicleAndPlate(job.frameCanvas, this.config, {
        cameraId: job.cameraId,
        location: job.cameraLocation,
        zone: job.zone,
      });

      const now = Date.now();
      const cooldownMs = this.config.duplicateCooldownSec * 1000;

      for (const res of results) {
        const dupKey = `${job.cameraId}:${res.plateNumber}`;
        const lastSeen = this.recentDetections.get(dupKey);
        const isDuplicate = lastSeen !== undefined && now - lastSeen < cooldownMs;

        // Update last seen
        this.recentDetections.set(dupKey, now);

        // Clean up stale duplicate cache keys
        if (this.recentDetections.size > 200) {
          for (const [key, ts] of this.recentDetections.entries()) {
            if (now - ts > cooldownMs * 2) {
              this.recentDetections.delete(key);
            }
          }
        }

        const { tier, status } = evaluateConfidenceTier(res.overallConfidence, this.config);

        const record: DetectionRecord = {
          id: `det-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          cameraId: job.cameraId,
          cameraName: job.cameraName,
          cameraLocation: job.cameraLocation,
          zone: job.zone,
          plateNumber: res.plateNumber,
          rawOcrText: res.rawOcrText,
          confidence: res.overallConfidence,
          confidenceTier: tier,
          vehicleType: res.vehicleType,
          vehicleColor: res.vehicleColor,
          vehicleSnapshotUrl: res.preprocessing.preprocessedDataUrl,
          plateSnapshotUrl: res.preprocessing.croppedPlateDataUrl,
          detectionTimestamp: res.detectionTimestamp,
          verificationStatus: status,
          processingStatus: "completed",
          source: res.source,
          vehicleBBox: res.vehicleBBox,
          plateBBox: res.plateBBox,
          formatType: res.normalization.formatType,
          isDuplicateSuppressed: isDuplicate,
          retryCount: job.attempt - 1,
          auditTrail: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        // Notify listener
        this.onDetection(record);
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Vehicle detection failed";

      // Retry mechanism with exponential backoff if below max attempts
      if (job.attempt < this.config.maxRetryAttempts) {
        job.attempt += 1;
        // Re-enqueue with slight delay
        setTimeout(
          () => {
            this.queue.push(job);
            void this.processNext();
          },
          Math.min(5000, 1000 * Math.pow(2, job.attempt)),
        );
      } else {
        const failureLog: ProcessingFailureLog = {
          id: `fail-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          cameraId: job.cameraId,
          timestamp: new Date().toISOString(),
          error: errorMsg,
          retryAttempt: job.attempt,
          frameSampleTime: job.capturedAt,
          status: "failed",
        };
        this.failureLogs.unshift(failureLog);
        this.failureLogs = this.failureLogs.slice(0, 50);
        this.onFailure(failureLog);
      }
    } finally {
      this.isProcessing = false;
      if (this.queue.length > 0) {
        void this.processNext();
      }
    }
  }
}
