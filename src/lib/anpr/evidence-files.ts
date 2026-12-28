import type { SupabaseClient } from "@supabase/supabase-js";

import type { AppUser } from "./auth-types";
import {
  computeMediaSha256,
  resolveProtectedMediaPlayback,
  type CmsMediaRecord,
} from "./cms-media-service";
import { cameraKey } from "./location-scope";
import { deleteOfflineMediaBlob, loadOfflineMediaBlob } from "./offline-media-store";
import { withoutLinks } from "./shared-list";
import { getSupabaseClient } from "./supabase-client";
import type { VideoEvidenceRecord } from "./video-evidence-types";

const NOT_SENT = "Not saved. Check the connection and try again";

/** The database lets people open evidence by the location its folder is named after. */
async function folderFor(client: SupabaseClient, cameraId: string): Promise<string> {
  const { data, error } = await client.from("manufacturing_facilities").select("id,video_sources");
  if (error) throw new Error(NOT_SENT);
  const place = (data as Array<{ id: string; video_sources: Array<{ cameraId: string }> }>).find(
    (f) => f.video_sources.some((s) => cameraKey(s.cameraId) === cameraKey(cameraId)),
  );
  return place?.id ?? "no-location";
}

export async function uploadEvidenceFile(
  file: Blob,
  id: string,
  place: { facilityId?: string | undefined; cameraId?: string | undefined },
): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error(NOT_SENT);
  const folder = place.facilityId || (await folderFor(client, place.cameraId ?? ""));
  const ending = file.type.split("/")[1]?.replace(/\W.*/, "") || "bin";
  const path = `${folder}/${id}.${ending}`;
  const { error } = await client.storage
    .from("evidence")
    .upload(path, file, { contentType: file.type || "application/octet-stream" });
  // Already there: an earlier try arrived but its answer did not.
  if (error && !/exists/i.test(error.message)) throw new Error(NOT_SENT);
  return `storage:evidence/${path}`;
}

/** Sends the recording behind a captured item. Only then is the item marked as synced. */
export async function uploadCapture(item: VideoEvidenceRecord): Promise<VideoEvidenceRecord> {
  if (item.syncStatus === "SYNCED" && !item.mediaUrl.startsWith("blob:")) return item;
  const done = { ...item, syncStatus: "SYNCED" as const, syncedAt: new Date().toISOString() };
  if (!item.mediaUrl.startsWith("blob:")) return done;
  const file = await loadOfflineMediaBlob(item.id);
  // The recording was only in another browser or was cleared: keep the notes, say so.
  if (!file) return { ...done, mediaUrl: "", notes: `${item.notes} [File not available]`.trim() };
  const place = await uploadEvidenceFile(file, item.id, { cameraId: item.cameraId });
  await deleteOfflineMediaBlob(item.id).catch(() => undefined);
  return {
    ...done,
    mediaUrl: place,
    thumbnailUrl: item.thumbnailUrl.startsWith("blob:") ? place : item.thumbnailUrl,
  };
}

/** A file still on this computer is `offline:<id>`; one in the shared database is `storage:…`. */
export const isWaiting = (media: CmsMediaRecord) => media.storageRef.startsWith("offline:");

export async function uploadEvidence(media: CmsMediaRecord): Promise<CmsMediaRecord> {
  if (!isWaiting(media)) return media;
  const key = media.storageRef.slice("offline:".length);
  const file = await loadOfflineMediaBlob(key);
  if (!file) return { ...media, storageRef: "" };
  const place = await uploadEvidenceFile(file, key, { facilityId: media.locationId });
  await deleteOfflineMediaBlob(key).catch(() => undefined);
  return { ...media, storageRef: place };
}

const OPEN_SECONDS = 15 * 60;

/** Checks that the file may be opened, writes that to the audit log, and returns a short-lived link. */
export async function openEvidence(
  media: CmsMediaRecord,
  user: AppUser | null,
): Promise<{ url: string } | { problem: string }> {
  const allowed = await resolveProtectedMediaPlayback({
    media,
    actor: {
      userId: user?.id ?? "unknown",
      userName: user?.fullName ?? "Unknown",
      userRole: user?.role ?? "security_operator",
    },
  });
  if (!allowed.available) return { problem: allowed.message };
  if (isWaiting(media)) {
    const file = await loadOfflineMediaBlob(media.storageRef.slice("offline:".length));
    return file
      ? { url: URL.createObjectURL(file) }
      : { problem: "This file is on another computer and has not been sent yet" };
  }
  const [, bucket, path] = /^storage:([^/]+)\/(.+)$/.exec(withoutLinks(media.storageRef)) ?? [];
  const client = getSupabaseClient();
  if (!client || !bucket || !path) return { problem: "The file is not available" };
  const { data, error } = await client.storage.from(bucket).createSignedUrl(path, OPEN_SECONDS);
  return error ? { problem: "The file could not be opened. Try again" } : { url: data.signedUrl };
}

/** Whether the file is still exactly the one that was added. */
export async function isUnchanged(media: CmsMediaRecord, url: string): Promise<boolean> {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  return (await computeMediaSha256(bytes)) === media.sha256Hash;
}
