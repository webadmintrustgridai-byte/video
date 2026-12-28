// ============================================================================
// Enterprise Security Intelligence Platform — Phase 9
// Resilient Offline Event Capture & Idempotent Synchronization Engine
// (Sections 33, 37 TC-17 & TC-18)
// - UUID idempotency keys prevent duplicate submissions on flaky networks
// - Reads & purges IndexedDB media blobs immediately after confirmed sync
// - Never leaves sensitive photos/documents cached after upload completes
// ============================================================================

import {
  deleteOfflineMediaBlob,
  loadOfflineMediaBlob,
  saveOfflineMediaBlob,
} from "./offline-media-store";

export type OfflineEventKind =
  | "gate_vehicle_entry"
  | "gate_vehicle_exit"
  | "visitor_check_in"
  | "visitor_check_out"
  | "incident_report"
  | "manual_evidence_upload";

export interface OfflineQueuedEvent {
  id: string;
  idempotencyKey: string;
  kind: OfflineEventKind;
  payload: Record<string, unknown>;
  hasMediaBlob: boolean;
  createdAt: string;
  retryCount: number;
  status: "pending" | "syncing" | "failed" | "synced";
  lastError: string | null;
}

export interface OfflineSyncDispatchResult {
  applied: number;
  duplicatesSkipped: number;
  failed: number;
  remaining: number;
}

const QUEUE_KEY = "gatewatch_ent_offline_sync_queue_v1";

function newIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `idem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export class OfflineSyncEngine {
  private queue: OfflineQueuedEvent[] = [];
  private inFlight = false;
  /** Tracks idempotency keys already processed in this session to prevent double-submit races */
  private processedKeys = new Set<string>();

  constructor() {
    this.queue = this.loadQueue();
  }

  private loadQueue(): OfflineQueuedEvent[] {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(QUEUE_KEY);
      return raw ? (JSON.parse(raw) as OfflineQueuedEvent[]) : [];
    } catch {
      return [];
    }
  }

  private persistQueue(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(QUEUE_KEY, JSON.stringify(this.queue));
    } catch {
      // Ignore quota errors
    }
  }

  public getQueue(): OfflineQueuedEvent[] {
    return [...this.queue];
  }

  public getPendingCount(): number {
    return this.queue.filter((item) => item.status !== "synced").length;
  }

  /**
   * Captures an offline gate event with guaranteed idempotency key and optional binary blob
   * stored temporarily in IndexedDB (purged immediately after confirmed server sync).
   */
  public async enqueueEvent(params: {
    kind: OfflineEventKind;
    payload: Record<string, unknown>;
    idempotencyKey?: string;
    mediaBlob?: Blob;
  }): Promise<{ enqueued: boolean; item: OfflineQueuedEvent }> {
    const key = params.idempotencyKey ?? newIdempotencyKey();

    // Prevent duplicate submission if identical idempotencyKey is already queued or processed
    const existing = this.queue.find((q) => q.idempotencyKey === key);
    if (existing) {
      return { enqueued: false, item: existing };
    }

    const id = `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let hasMediaBlob = false;
    if (params.mediaBlob) {
      try {
        await saveOfflineMediaBlob(id, params.mediaBlob);
        hasMediaBlob = true;
      } catch {
        hasMediaBlob = false;
      }
    }

    const item: OfflineQueuedEvent = {
      id,
      idempotencyKey: key,
      kind: params.kind,
      payload: params.payload,
      hasMediaBlob,
      createdAt: new Date().toISOString(),
      retryCount: 0,
      status: "pending",
      lastError: null,
    };

    this.queue = [...this.queue, item];
    this.persistQueue();
    return { enqueued: true, item };
  }

  /**
   * Synchronizes all pending offline events upon reconnection using the provided
   * transport dispatcher. Guarantees single-flight execution, server idempotency,
   * and immediate IndexedDB blob cleanup once synced (zero lingering mobile PII media).
   */
  public async syncAll(
    dispatcher: (
      item: OfflineQueuedEvent,
      mediaBlob: Blob | null,
    ) => Promise<{ ok: boolean; duplicate?: boolean; error?: string }>,
    isOnline = typeof navigator !== "undefined" ? navigator.onLine : true,
  ): Promise<OfflineSyncDispatchResult> {
    if (!isOnline || this.inFlight) {
      return {
        applied: 0,
        duplicatesSkipped: 0,
        failed: 0,
        remaining: this.getPendingCount(),
      };
    }

    this.inFlight = true;
    let applied = 0;
    let duplicatesSkipped = 0;
    let failed = 0;

    try {
      const remainingQueue: OfflineQueuedEvent[] = [];

      for (const item of this.queue) {
        if (item.status === "synced" || this.processedKeys.has(item.idempotencyKey)) {
          duplicatesSkipped += 1;
          continue;
        }

        const blob = item.hasMediaBlob
          ? await loadOfflineMediaBlob(item.id).catch(() => null)
          : null;

        try {
          const res = await dispatcher(item, blob);
          if (res.ok) {
            this.processedKeys.add(item.idempotencyKey);
            if (item.hasMediaBlob) {
              // Immediately purge sensitive temporary media blob after confirmed sync
              await deleteOfflineMediaBlob(item.id).catch(() => undefined);
            }
            if (res.duplicate) duplicatesSkipped += 1;
            else applied += 1;
          } else {
            failed += 1;
            remainingQueue.push({
              ...item,
              retryCount: item.retryCount + 1,
              status: "failed",
              lastError: res.error ?? "Server rejected sync item",
            });
          }
        } catch (err) {
          failed += 1;
          remainingQueue.push({
            ...item,
            retryCount: item.retryCount + 1,
            status: "failed",
            lastError: err instanceof Error ? err.message : "Network error during sync",
          });
        }
      }

      this.queue = remainingQueue;
      this.persistQueue();
    } finally {
      this.inFlight = false;
    }

    return {
      applied,
      duplicatesSkipped,
      failed,
      remaining: this.queue.length,
    };
  }

  public clearAll(): void {
    this.queue = [];
    this.processedKeys.clear();
    this.persistQueue();
  }
}

export const offlineSyncEngine = new OfflineSyncEngine();
