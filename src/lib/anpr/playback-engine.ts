import type { DetectionRecord } from "./anpr-types";
import type { RecordedVideoSegment, TimelineDetectionMarker } from "./analytics-types";
import type { CameraRecord } from "./types";

const PUBLIC_SAMPLE_RECORDING_URL =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";

/**
 * Builds default 1-hour NVR recorded segments for active CCTV cameras on a given date.
 */
export function createDefaultRecordedSegments(
  cameras: CameraRecord[],
  targetDate = new Date().toISOString().slice(0, 10),
): RecordedVideoSegment[] {
  const segments: RecordedVideoSegment[] = [];

  const hoursToGenerate = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

  cameras.forEach((cam) => {
    hoursToGenerate.forEach((h) => {
      const startHourStr = String(h).padStart(2, "0");
      const endHourStr = String(h + 1).padStart(2, "0");
      const startIso = `${targetDate}T${startHourStr}:00:00.000Z`;
      const endIso = `${targetDate}T${endHourStr}:00:00.000Z`;

      segments.push({
        id: `REC-${cam.cameraId}-${targetDate.replace(/-/g, "")}-${startHourStr}00`,
        cameraId: cam.cameraId,
        cameraName: cam.name,
        location: cam.location,
        startTime: startIso,
        endTime: endIso,
        durationSeconds: 3600,
        videoUrl:
          cam.streamType === "uploaded_video" && cam.streamUrl
            ? cam.streamUrl
            : PUBLIC_SAMPLE_RECORDING_URL,
        fileSizeBytes: 245_000_000, // ~245 MB
        resolution: cam.resolution || "1920x1080",
        fps: cam.fps || 30,
        nvrChannelId: `CH-${cam.cameraId.slice(-2)}`,
        storageBackend:
          cam.streamType === "uploaded_video" ? "local_test_clip" : "nvr_rtsp_archive",
      });
    });
  });

  return segments;
}

/**
 * Finds the recorded video segment encompassing the targeted timestamp.
 */
export function findSegmentForTime(
  segments: RecordedVideoSegment[],
  cameraId: string,
  targetIso: string,
): RecordedVideoSegment | null {
  const targetMs = new Date(targetIso).getTime();

  return (
    segments.find((seg) => {
      const isMatchCam = seg.cameraId === cameraId;
      if (!isMatchCam) return false;

      const sMs = new Date(seg.startTime).getTime();
      const eMs = new Date(seg.endTime).getTime();
      return targetMs >= sMs && targetMs <= eMs;
    }) ?? null
  );
}

/**
 * Calculates video seek time 10 seconds before an event (or 0 if within first 10s).
 */
export function calculatePlaybackSeekSeconds(
  segment: RecordedVideoSegment,
  eventIso: string,
  leadSeconds = 10,
): number {
  const startMs = new Date(segment.startTime).getTime();
  const eventMs = new Date(eventIso).getTime();
  const rawOffsetSeconds = Math.max(0, (eventMs - startMs) / 1000);

  // Return 10 seconds before event, or 0 if within lead window
  return Math.max(0, rawOffsetSeconds - leadSeconds);
}

/**
 * Maps ANPR detection events onto a video segment timeline.
 */
export function buildTimelineMarkersForSegment(
  detections: DetectionRecord[],
  segment: RecordedVideoSegment,
): TimelineDetectionMarker[] {
  const segStartMs = new Date(segment.startTime).getTime();
  const segEndMs = new Date(segment.endTime).getTime();

  return detections
    .filter((det) => {
      const matchesCam = det.cameraId === segment.cameraId || det.cameraName === segment.cameraName;
      if (!matchesCam) return false;

      const detMs = new Date(det.detectionTimestamp).getTime();
      return detMs >= segStartMs && detMs <= segEndMs;
    })
    .map((det) => {
      const detMs = new Date(det.detectionTimestamp).getTime();
      const timeOffsetSeconds = Math.max(0, Math.round((detMs - segStartMs) / 1000));

      return {
        id: `M-${det.id}`,
        detectionId: det.id,
        timestamp: det.detectionTimestamp,
        timeOffsetSeconds,
        plateNumber: det.plateNumber,
        normalizedPlate: det.plateNumber,
        vehicleType: det.vehicleType,
        vehicleColor: det.vehicleColor,
        confidence: det.confidence,
        snapshotUrl: det.vehicleSnapshotUrl,
        isBlacklisted: false,
        category: "Visitor" as const,
        cameraName: segment.cameraName,
      };
    })
    .sort((a, b) => a.timeOffsetSeconds - b.timeOffsetSeconds);
}

/**
 * Formats seconds into HH:MM:SS
 */
export function formatPlaybackTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;

  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}
