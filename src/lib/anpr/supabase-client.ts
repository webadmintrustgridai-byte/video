import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import type { DetectionRecord } from "./anpr-types";

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

const STORAGE_BUCKET = "vehicle-snapshots";

export function getEnvSupabaseConfig(): SupabaseConfig {
  // Named one by one: reading the whole object copies every setting in .env into the public build.
  return {
    url: (import.meta.env.VITE_SUPABASE_URL ?? "").trim(),
    // Lovable uses the newer name for the same public key.
    anonKey: (
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      ""
    ).trim(),
  };
}

export function isValidSupabaseUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

let cachedClient: SupabaseClient | null = null;
let currentConfigKey = "";

export function getSupabaseClient(config?: SupabaseConfig): SupabaseClient | null {
  const effective = config ?? getEnvSupabaseConfig();
  if (!isValidSupabaseUrl(effective.url) || !effective.anonKey) {
    return null;
  }

  const key = `${effective.url}::${effective.anonKey}`;
  if (cachedClient && currentConfigKey === key) {
    return cachedClient;
  }

  try {
    cachedClient = createClient(effective.url, effective.anonKey, {
      auth: { persistSession: true },
      realtime: { params: { eventsPerSecond: 10 } },
    });
    currentConfigKey = key;
    return cachedClient;
  } catch (_err) {
    return null;
  }
}

/**
 * Uploads a Base64 data URL to the Supabase `vehicle-snapshots` storage bucket.
 * Returns public URL if successful, otherwise falls back to the original data URL.
 */
export async function uploadSnapshotToSupabase(
  dataUrl: string,
  prefix: "vehicle" | "plate",
  cameraId: string,
  client: SupabaseClient | null,
): Promise<string> {
  if (!client || !dataUrl.startsWith("data:")) {
    return dataUrl;
  }

  try {
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) return dataUrl;
    const contentType = match[1]!;
    const base64Data = match[2]!;

    const byteCharacters = atob(base64Data);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: contentType });

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `${cameraId}/${prefix}_${timestamp}_${Math.random().toString(36).slice(2, 6)}.jpg`;

    const { data, error } = await client.storage
      .from(STORAGE_BUCKET)
      .upload(filename, blob, { contentType, upsert: true });

    if (error || !data) {
      return dataUrl;
    }

    const { data: publicUrlData } = client.storage.from(STORAGE_BUCKET).getPublicUrl(filename);

    return publicUrlData.publicUrl || dataUrl;
  } catch (_e) {
    return dataUrl;
  }
}

/**
 * Persists an ANPR detection record to Supabase `detections` table.
 */
export async function insertDetectionToSupabase(
  detection: DetectionRecord,
  client: SupabaseClient | null,
): Promise<boolean> {
  if (!client) return false;

  try {
    const { error } = await client.from("detections").insert({
      id: detection.id,
      camera_id: detection.cameraId,
      plate_number: detection.plateNumber,
      raw_ocr_text: detection.rawOcrText,
      confidence: detection.confidence,
      vehicle_type: detection.vehicleType,
      vehicle_color: detection.vehicleColor,
      vehicle_snapshot_url: detection.vehicleSnapshotUrl,
      plate_snapshot_url: detection.plateSnapshotUrl,
      detection_timestamp: detection.detectionTimestamp,
      verification_status: detection.verificationStatus,
      processing_status: detection.processingStatus,
      source: detection.source,
      format_type: detection.formatType,
      vehicle_bbox: detection.vehicleBBox,
      plate_bbox: detection.plateBBox,
      audit_trail: detection.auditTrail,
      is_duplicate_suppressed: detection.isDuplicateSuppressed ?? false,
      retry_count: detection.retryCount ?? 0,
      created_at: detection.createdAt,
      updated_at: detection.updatedAt,
    });

    return !error;
  } catch {
    return false;
  }
}

/**
 * Subscribes to Realtime insertions/updates on the `detections` table.
 */
export function subscribeToDetectionsRealtime(
  client: SupabaseClient | null,
  onNewDetection: (record: DetectionRecord) => void,
): RealtimeChannel | null {
  if (!client) return null;

  try {
    const channel = client
      .channel("public:detections-live")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "detections" },
        (payload) => {
          const row = payload.new as Record<string, unknown>;
          const mapped: DetectionRecord = {
            id: String(row["id"]),
            cameraId: String(row["camera_id"]),
            cameraName: String(row["camera_id"]),
            cameraLocation: "Campus Gate",
            zone: "Perimeter",
            plateNumber: String(row["plate_number"]),
            rawOcrText: String(row["raw_ocr_text"]),
            confidence: Number(row["confidence"] ?? 90),
            confidenceTier:
              Number(row["confidence"] ?? 90) >= 90
                ? "high"
                : Number(row["confidence"] ?? 90) >= 75
                  ? "medium"
                  : "low",
            vehicleType: (row["vehicle_type"] as DetectionRecord["vehicleType"]) ?? "Car",
            vehicleColor: (row["vehicle_color"] as DetectionRecord["vehicleColor"]) ?? "White",
            vehicleSnapshotUrl: String(row["vehicle_snapshot_url"] ?? ""),
            plateSnapshotUrl: String(row["plate_snapshot_url"] ?? ""),
            detectionTimestamp: String(row["detection_timestamp"] ?? new Date().toISOString()),
            verificationStatus:
              (row["verification_status"] as DetectionRecord["verificationStatus"]) ?? "verified",
            processingStatus: "completed",
            source: (row["source"] as DetectionRecord["source"]) ?? "real_ai",
            vehicleBBox: (row["vehicle_bbox"] as DetectionRecord["vehicleBBox"]) ?? {
              x: 0.2,
              y: 0.2,
              width: 0.6,
              height: 0.6,
            },
            plateBBox: (row["plate_bbox"] as DetectionRecord["plateBBox"]) ?? {
              x: 0.38,
              y: 0.68,
              width: 0.24,
              height: 0.12,
            },
            formatType: String(row["format_type"] ?? "standard"),
            auditTrail: (row["audit_trail"] as DetectionRecord["auditTrail"]) ?? [],
            createdAt: String(row["created_at"] ?? new Date().toISOString()),
            updatedAt: String(row["updated_at"] ?? new Date().toISOString()),
          };
          onNewDetection(mapped);
        },
      )
      .subscribe();

    return channel;
  } catch {
    return null;
  }
}
