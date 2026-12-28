// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Google Sheets Automatic Synchronization Service & Offline Queue
// ============================================================================

import { useEffect, useState } from "react";
import { isValidAppsScriptUrl, readSavedAppsScriptConfig } from "./apps-script-client";
import { noteSheetRefusal, readSheetSession } from "./sheet-session";
import type { DetectionRecord } from "./anpr-types";
import type {
  BarrierGateState,
  BlacklistRecord,
  SecurityAlert,
  SecurityAuditLog,
  VehicleMovementRecord,
  VehicleRecord,
} from "./registry-types";
import type { VideoEvidenceRecord } from "./video-evidence-types";

export interface SyncMovementInput extends Omit<
  Partial<VehicleMovementRecord>,
  "verificationStatus"
> {
  recordId?: string | undefined;
  date?: string | undefined;
  vehicleNumber?: string | undefined;
  entryTime?: string | undefined;
  entryCamera?: string | undefined;
  exitTime?: string | undefined;
  exitCamera?: string | undefined;
  totalStayDuration?: string | undefined;
  visitStatus?: string | undefined;
  verificationStatus?: string | undefined;
}

export interface SyncVehicleMasterInput extends Partial<VehicleRecord> {
  vehicleId?: string;
  department?: string;
  authorizationStatus?: string;
}

export interface CurrentlyParkedSheetRow {
  vehicleNumber: string;
  vehicleType: string;
  vehicleColor: string;
  vehicleCategory: string;
  entryDate: string;
  entryTime: string;
  entryCamera: string;
  totalStayDuration: string;
  parkingStatus: string;
}

export type SheetsSyncStatus = "IDLE" | "SYNCING" | "SUCCESS" | "SYNCED" | "ONLINE" | "ERROR";

export interface SyncQueueItem {
  id: string;
  action:
    | "syncDetection"
    | "syncMovement"
    | "syncCurrentlyParked"
    | "syncVehicleMaster"
    | "deleteVehicle"
    | "syncDailyReport"
    | "syncWeeklyReport"
    | "syncVehicleTags"
    | "syncVideoEvidence"
    | "syncBlacklist"
    | "syncSecurityAlert"
    | "syncBarrierGate"
    | "syncSecurityAudit";
  payload: unknown;
  retryCount: number;
  addedAt: string;
}

const ACTION_PAYLOAD_KEYS: Record<SyncQueueItem["action"], string> = {
  syncDetection: "detection",
  syncMovement: "movement",
  syncCurrentlyParked: "parkedVehicles",
  syncVehicleMaster: "vehicle",
  deleteVehicle: "vehicle",
  syncDailyReport: "report",
  syncWeeklyReport: "report",
  syncVehicleTags: "tagRecord",
  syncVideoEvidence: "evidence",
  syncBlacklist: "blacklist",
  syncSecurityAlert: "securityAlert",
  syncBarrierGate: "gate",
  syncSecurityAudit: "audit",
};

export interface GoogleSheetsSyncState {
  isConfigured: boolean;
  status: SheetsSyncStatus;
  lastSyncTimestamp: string | null;
  lastErrorMessage: string | null;
  pendingQueueLength: number;
  syncedCount: number;
}

const QUEUE_STORAGE_KEY = "gatewatch_sheets_sync_queue_v7";
const STATE_STORAGE_KEY = "gatewatch_sheets_sync_state_v7";

export class GoogleSheetsSyncService {
  private queue: SyncQueueItem[] = [];
  private isProcessing = false;
  private activeProcessPromise: Promise<void> | null = null;
  private status: SheetsSyncStatus = "IDLE";
  private lastSyncTimestamp: string | null = null;
  private lastErrorMessage: string | null = null;
  private syncedCount = 0;
  private customUrl: string | null = null;
  private listeners = new Set<(state: GoogleSheetsSyncState) => void>();

  constructor() {
    this.loadPersistedState();
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => {
        void this.processQueue();
      });
    }
  }

  public configure(url: string): void {
    this.customUrl = url;
    this.status = "ONLINE";
    this.notify();
  }

  public isConfigured(): boolean {
    return this.getState().isConfigured;
  }

  public getPendingQueue(): SyncQueueItem[] {
    return [...this.queue];
  }

  public clearQueue(): void {
    this.queue = [];
    this.persistQueue();
    this.notify();
  }

  private loadPersistedState() {
    if (typeof window === "undefined") return;
    try {
      const rawQueue = localStorage.getItem(QUEUE_STORAGE_KEY);
      if (rawQueue) {
        this.queue = JSON.parse(rawQueue);
      }
      const rawState = localStorage.getItem(STATE_STORAGE_KEY);
      if (rawState) {
        const parsed = JSON.parse(rawState);
        this.lastSyncTimestamp = parsed.lastSyncTimestamp || null;
        this.syncedCount = parsed.syncedCount || 0;
      }
    } catch {
      // Ignore parse failure
    }
  }

  private persistQueue() {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(this.queue));
      localStorage.setItem(
        STATE_STORAGE_KEY,
        JSON.stringify({
          lastSyncTimestamp: this.lastSyncTimestamp,
          syncedCount: this.syncedCount,
        }),
      );
    } catch {
      // Ignore quota failure
    }
  }

  public getState(): GoogleSheetsSyncState {
    const config = readSavedAppsScriptConfig();
    const effectiveUrl = this.customUrl || config.webAppUrl;
    return {
      isConfigured: isValidAppsScriptUrl(effectiveUrl),
      status: this.status,
      lastSyncTimestamp: this.lastSyncTimestamp,
      lastErrorMessage: this.lastErrorMessage,
      pendingQueueLength: this.queue.length,
      syncedCount: this.syncedCount,
    };
  }

  public subscribe(listener: (state: GoogleSheetsSyncState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const state = this.getState();
    this.listeners.forEach((fn) => fn(state));
  }

  /**
   * Enqueues an item for Google Sheets synchronization
   */
  public enqueue(action: SyncQueueItem["action"], payload: unknown): void {
    const item: SyncQueueItem = {
      id: `SYNC-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      payload,
      retryCount: 0,
      addedAt: new Date().toISOString(),
    };

    // Deduplicate identical active parked syncs
    if (action === "syncCurrentlyParked") {
      this.queue = this.queue.filter((q) => q.action !== "syncCurrentlyParked");
    }

    this.queue.push(item);
    this.persistQueue();
    this.notify();

    void this.processQueue();
  }

  /**
   * Sends HTTP request to Google Apps Script Web App
   */
  private async dispatchPost(action: string, payload: Record<string, unknown>): Promise<boolean> {
    const config = readSavedAppsScriptConfig();
    const targetUrl = this.customUrl || config.webAppUrl;
    if (!isValidAppsScriptUrl(targetUrl)) {
      return false; // Skip network call if not configured
    }

    const session = readSheetSession(targetUrl)?.session;
    const body = {
      action,
      apiKey: config.apiKey,
      ...(session ? { session } : {}),
      ...payload,
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    try {
      const res = await fetch(targetUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      clearTimeout(timeout);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      }

      const envelope = (await res.json()) as { ok?: boolean; success?: boolean; error?: string };
      if (envelope.ok === false || envelope.success === false) {
        noteSheetRefusal(envelope.error);
        throw new Error(envelope.error || "Google Apps Script rejected operation.");
      }

      return true;
    } catch (err: unknown) {
      clearTimeout(timeout);
      this.lastErrorMessage = err instanceof Error ? err.message : "Sync failed";
      return false;
    }
  }

  /**
   * Processes the synchronization queue sequentially with auto-retry
   */
  public async processQueue(): Promise<void> {
    if (this.activeProcessPromise) {
      return this.activeProcessPromise;
    }
    if (this.queue.length === 0) return;
    // Offline, keep everything waiting. Trying anyway would use up the retries and drop records.
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;

    this.activeProcessPromise = this.executeQueueProcessing();
    return this.activeProcessPromise;
  }

  private async executeQueueProcessing(): Promise<void> {
    this.isProcessing = true;
    this.status = "SYNCING";
    this.notify();

    try {
      const config = readSavedAppsScriptConfig();
      const targetUrl = this.customUrl || config.webAppUrl;
      if (!isValidAppsScriptUrl(targetUrl)) {
        // Keep items safely queued until a valid Apps Script endpoint is configured
        // instead of silently dropping records and claiming they were synced.
        this.status = "IDLE";
        this.lastErrorMessage = "Google Sheets Web App URL not configured";
        this.persistQueue();
        return;
      }

      while (this.queue.length > 0) {
        const current = this.queue[0];
        if (!current) break;
        const wrapperKey = ACTION_PAYLOAD_KEYS[current.action];
        const payloadWrapper: Record<string, unknown> = { [wrapperKey]: current.payload };

        const ok = await this.dispatchPost(current.action, payloadWrapper);

        if (ok) {
          this.queue.shift();
          this.syncedCount += 1;
          this.lastSyncTimestamp = new Date().toISOString();
          this.lastErrorMessage = null;
          this.persistQueue();
        } else if (/role does not allow/.test(this.lastErrorMessage ?? "")) {
          // Trying again cannot help, and it would hold up everything behind it.
          this.queue.shift();
          this.persistQueue();
        } else if (this.lastErrorMessage === "Sign in again") {
          break; // Kept until someone signs in
        } else {
          current.retryCount += 1;
          if (current.retryCount >= 5) {
            this.queue.shift();
            this.persistQueue();
          }
          break;
        }
      }

      this.status = this.queue.length > 0 ? "ERROR" : "SYNCED";
      this.persistQueue();
    } finally {
      this.isProcessing = false;
      this.activeProcessPromise = null;
      this.notify();
    }
  }

  // Convenience helper methods:
  public syncDetection(detection: DetectionRecord) {
    this.enqueue("syncDetection", {
      id: detection.id,
      detectionDate: detection.detectionTimestamp.slice(0, 10),
      detectionTime: new Date(detection.detectionTimestamp).toLocaleTimeString("en-IN", {
        hour12: false,
      }),
      cameraId: detection.cameraId,
      cameraLocation: detection.cameraLocation || "",
      plateNumber: detection.plateNumber,
      vehicleType: detection.vehicleType,
      vehicleColor: detection.vehicleColor,
      confidence: detection.confidence,
      vehicleSnapshotUrl: detection.vehicleSnapshotUrl,
      plateSnapshotUrl: detection.plateSnapshotUrl,
      verificationStatus: detection.verificationStatus.toUpperCase(),
    });
  }

  public syncMovement(movement: SyncMovementInput) {
    this.enqueue("syncMovement", {
      recordId: movement.recordId || movement.id,
      id: movement.recordId || movement.id,
      date: movement.date || (movement.entryTimestamp || new Date().toISOString()).slice(0, 10),
      vehicleNumber: movement.vehicleNumber || movement.plateNumber,
      plateNumber: movement.vehicleNumber || movement.plateNumber,
      vehicleType: movement.vehicleType,
      vehicleColor: movement.vehicleColor,
      vehicleCategory: movement.vehicleCategory,
      entryTime:
        movement.entryTime ||
        (movement.entryTimestamp
          ? new Date(movement.entryTimestamp).toLocaleTimeString("en-IN", { hour12: false })
          : ""),
      entryCamera: movement.entryCamera || movement.entryCameraName,
      exitTime:
        movement.exitTime ||
        (movement.exitTimestamp
          ? new Date(movement.exitTimestamp).toLocaleTimeString("en-IN", { hour12: false })
          : ""),
      exitCamera: movement.exitCamera || movement.exitCameraName || "",
      totalStayDuration: movement.totalStayDuration || movement.durationFormatted || "",
      visitStatus: movement.visitStatus || movement.status,
      verificationStatus: movement.verificationStatus || "VERIFIED",
    });
  }

  public syncCurrentlyParked(
    input: VehicleMovementRecord[] | CurrentlyParkedSheetRow | CurrentlyParkedSheetRow[],
    nowMs: number = Date.now(),
  ) {
    if (Array.isArray(input) && input.length > 0 && "plateNumber" in input[0]!) {
      const visits = input as VehicleMovementRecord[];
      const formatted = visits.map((v) => {
        const elapsedMins = Math.max(
          0,
          Math.round((nowMs - new Date(v.entryTimestamp).getTime()) / 60000),
        );
        const hours = Math.floor(elapsedMins / 60);
        const mins = elapsedMins % 60;
        const durationFormatted = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

        return {
          vehicleNumber: v.plateNumber,
          vehicleType: v.vehicleType,
          vehicleColor: v.vehicleColor,
          vehicleCategory: v.vehicleCategory,
          entryDate: v.entryTimestamp.slice(0, 10),
          entryTime: new Date(v.entryTimestamp).toLocaleTimeString("en-IN", { hour12: false }),
          entryCamera: v.entryCameraName,
          totalStayDuration: durationFormatted,
          parkingStatus: v.isOverstay ? "OVERSTAY" : "ACTIVE",
        };
      });
      this.enqueue("syncCurrentlyParked", formatted);
    } else {
      this.enqueue("syncCurrentlyParked", input);
    }
  }

  public syncVehicleMaster(vehicle: SyncVehicleMasterInput) {
    this.enqueue("syncVehicleMaster", {
      vehicleId: vehicle.vehicleId || vehicle.id,
      registrationNumber: vehicle.registrationNumber,
      ownerName: vehicle.ownerName,
      contactNumber: vehicle.contactNumber,
      vehicleCategory: vehicle.vehicleCategory,
      vehicleType: vehicle.vehicleType,
      vehicleColor: vehicle.vehicleColor,
      department: vehicle.department || vehicle.departmentOrFlat,
      registrationDate: vehicle.registrationDate,
      authorizationStatus: vehicle.authorizationStatus || vehicle.status,
      createdAt: vehicle.createdAt || new Date().toISOString(),
    });
  }

  public syncDailyReport(report: {
    reportDate: string;
    totalEntries: number;
    totalExits: number;
    currentlyParked: number;
    registeredVehicles: number;
    visitorVehicles: number;
    unregisteredVehicles: number;
    blacklistedDetections: number;
    averageStayDuration: string;
    maximumStayDuration: string;
    minimumStayDuration: string;
  }) {
    this.enqueue("syncDailyReport", report);
  }

  public syncWeeklyReport(report: {
    weekStartDate: string;
    weekEndDate: string;
    totalEntries: number;
    totalExits: number;
    averageDailyTraffic: number;
    totalUniqueVehicles: number;
    averageStayDuration: string;
    maximumStayDuration: string;
    totalVisitorVehicles: number;
    totalBlacklistIncidents: number;
  }) {
    this.enqueue("syncWeeklyReport", report);
  }

  public syncVehicleTags(tagRecord: {
    vehicleNumber: string;
    vehicleType: string;
    vehicleColor: string;
    vehicleCategory: string;
    frequencyOfVisits: number;
    averageStayDuration: string;
    lastSeen: string;
    assignedTags: string[];
  }) {
    this.enqueue("syncVehicleTags", tagRecord);
  }

  public syncVideoEvidence(
    evidence: VideoEvidenceRecord & { mediaDataBase64?: string | undefined },
  ) {
    const { mediaUrl, thumbnailUrl, ...rest } = evidence;
    const inlineCandidate =
      evidence.mediaDataBase64 ??
      (mediaUrl.startsWith("data:") && mediaUrl.length <= 3_500_000 ? mediaUrl : undefined) ??
      (thumbnailUrl.startsWith("data:") && thumbnailUrl.length <= 1_500_000
        ? thumbnailUrl
        : undefined);

    this.enqueue("syncVideoEvidence", {
      ...rest,
      mediaUrl: mediaUrl.startsWith("data:") ? "" : mediaUrl,
      thumbnailUrl: thumbnailUrl.startsWith("data:") ? "" : thumbnailUrl,
      ...(inlineCandidate ? { mediaDataBase64: inlineCandidate } : {}),
    });
  }

  public syncBlacklist(record: BlacklistRecord) {
    this.enqueue("syncBlacklist", record);
  }

  public syncSecurityAlert(alert: SecurityAlert) {
    this.enqueue("syncSecurityAlert", alert);
  }

  public syncBarrierGate(gate: BarrierGateState) {
    this.enqueue("syncBarrierGate", gate);
  }

  public syncSecurityAudit(audit: SecurityAuditLog) {
    this.enqueue("syncSecurityAudit", audit);
  }

  /**
   * Manual Trigger: Flush all pending items immediately
   */
  public async syncNow(): Promise<void> {
    await this.processQueue();
  }
}

export const googleSheetsSync = new GoogleSheetsSyncService();

/**
 * React hook to subscribe to Google Sheets synchronization status
 */
export function useSyncState(): GoogleSheetsSyncState {
  const [state, setState] = useState<GoogleSheetsSyncState>(googleSheetsSync.getState());

  useEffect(() => {
    return googleSheetsSync.subscribe(setState);
  }, []);

  return state;
}
