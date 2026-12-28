import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import campusEntryImage from "@/assets/camera-campus-entry.jpg";
import logisticsYardImage from "@/assets/camera-logistics-yard.jpg";
import parkingDeckImage from "@/assets/camera-parking-deck.jpg";
import westGateImage from "@/assets/camera-west-gate.jpg";
import { normalizePlateKey } from "./analytics-engine";
import { googleSheetsSync } from "./google-sheets-sync-service";
import { saveOfflineMediaBlob } from "./offline-media-store";
import { uploadCapture } from "./evidence-files";
import { BY_ID, isShared, useSharedList } from "./use-shared-list";
import type {
  FieldCaptureCategory,
  GpsCoordinateSnapshot,
  VideoEvidenceRecord,
} from "./video-evidence-types";

const SAMPLE_VIDEO_CLIP =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4";
const SAMPLE_VIDEO_CLIP_ALT =
  "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4";

const STORAGE_KEY_EVIDENCE = "gatewatch_video_evidence_v1";
const STORAGE_KEY_REC_CAMERAS = "gatewatch_camera_recording_state_v1";

export interface CaptureEvidenceInput {
  mediaType: "video" | "image" | "live_mobile_stream";
  sourceType: "mobile_camera" | "uploaded_file" | "cctv_recording" | "anpr_snapshot";
  title: string;
  mediaUrl: string;
  thumbnailUrl?: string | undefined;
  mediaBlob?: Blob | undefined;
  durationSeconds?: number | undefined;
  fileSizeBytes?: number | undefined;
  mimeType?: string | undefined;
  vehicleNumber: string;
  gateId: string;
  gateName: string;
  cameraId: string;
  cameraName: string;
  incidentId?: string | undefined;
  incidentCategory: FieldCaptureCategory;
  location: string;
  gpsCoordinates?: GpsCoordinateSnapshot | undefined;
  notes: string;
  incidentRemarks: string;
  operatorName: string;
  capturedAt?: string | undefined;
}

export interface VideoEvidenceContextValue {
  evidenceList: VideoEvidenceRecord[];
  isOnline: boolean;
  isOfflineSimulated: boolean;
  setOfflineSimulated: (offline: boolean) => void;
  pendingSyncCount: number;
  recordingCameraIds: Record<string, boolean>;
  toggleCameraRecording: (cameraId: string) => void;
  captureAndLinkEvidence: (input: CaptureEvidenceInput) => Promise<VideoEvidenceRecord>;
  syncPendingEvidence: () => Promise<number>;
  getVideosForVehicle: (plateNumber: string) => VideoEvidenceRecord[];
  getMediaForVehicle: (plateNumber: string) => VideoEvidenceRecord[];
  getMediaForGate: (gateIdOrCameraId: string) => VideoEvidenceRecord[];
  getMediaForIncident: (incidentIdOrPlate: string) => VideoEvidenceRecord[];
  deleteEvidence: (id: string) => void;
}

export const VideoEvidenceContext = createContext<VideoEvidenceContextValue | null>(null);

function createSeedEvidence(): VideoEvidenceRecord[] {
  const now = Date.now();
  const isoMinus = (mins: number) => new Date(now - mins * 60_000).toISOString();
  const makeRec = (
    idx: number,
    opts: Omit<
      VideoEvidenceRecord,
      "normalizedPlate" | "dateStr" | "timeStr" | "syncStatus" | "syncedAt"
    >,
  ): VideoEvidenceRecord => {
    const dt = new Date(opts.capturedAt);
    const dateStr = dt.toISOString().slice(0, 10);
    const timeStr = dt.toISOString().slice(11, 19);
    return {
      ...opts,
      id: `EVID-SEED-0${idx}`,
      normalizedPlate: normalizePlateKey(opts.vehicleNumber),
      dateStr,
      timeStr,
      syncStatus: "SYNCED",
      syncedAt: opts.capturedAt,
    };
  };

  return [
    makeRec(1, {
      id: "EVID-SEED-01",
      mediaType: "video",
      sourceType: "cctv_recording",
      title: "North Gate Entry Lane ANPR Clip — TN 09 CK 1482",
      mediaUrl: SAMPLE_VIDEO_CLIP,
      thumbnailUrl: campusEntryImage,
      durationSeconds: 18,
      vehicleNumber: "TN 09 CK 1482",
      gateId: "GATE-01-ENTRY",
      gateName: "Gate A · North entrance",
      cameraId: "CAM-01",
      cameraName: "North entrance",
      incidentCategory: "Vehicle Entry",
      location: "Building A · Entry lane",
      gpsCoordinates: {
        lat: 12.9716,
        lng: 77.5946,
        accuracyMeters: 8,
        label: "12.9716° N, 77.5946° E",
      },
      capturedAt: isoMinus(105),
      notes: "Resident priority RFID + ANPR dual verification pass.",
      incidentRemarks: "Cleared automatically under 15s SLA.",
      operatorName: "Auto ANPR Engine",
    }),
    makeRec(2, {
      id: "EVID-SEED-02",
      mediaType: "video",
      sourceType: "cctv_recording",
      title: "Parking Ramp Entry Clip — KA 03 MN 9091",
      mediaUrl: SAMPLE_VIDEO_CLIP_ALT,
      thumbnailUrl: parkingDeckImage,
      durationSeconds: 22,
      vehicleNumber: "KA 03 MN 9091",
      gateId: "GATE-02-ENTRY",
      gateName: "Gate B · Parking level 2",
      cameraId: "CAM-02",
      cameraName: "Parking level 2",
      incidentCategory: "Vehicle Entry",
      location: "East wing · Ramp",
      capturedAt: isoMinus(190),
      notes: "Staff SUV entered Deck Level 2.",
      incidentRemarks: "",
      operatorName: "Auto ANPR Engine",
    }),
    makeRec(3, {
      id: "EVID-SEED-03",
      mediaType: "video",
      sourceType: "mobile_camera",
      title: "Security BOLO Hold Recording — MH 12 QX 6077",
      mediaUrl: SAMPLE_VIDEO_CLIP,
      thumbnailUrl: westGateImage,
      durationSeconds: 34,
      vehicleNumber: "MH 12 QX 6077",
      gateId: "GATE-03-ENTRY",
      gateName: "Gate C · West gate",
      cameraId: "CAM-03",
      cameraName: "West gate",
      incidentId: "SEC-ALT-001",
      incidentCategory: "Security Incident",
      location: "Residential block · Entry Barrier",
      gpsCoordinates: {
        lat: 12.9721,
        lng: 77.5951,
        accuracyMeters: 6,
        label: "12.9721° N, 77.5951° E",
      },
      capturedAt: isoMinus(44),
      notes: "Captured via Mobile Field Guard PWA during barrier lockdown.",
      incidentRemarks: "Critical Police BOLO FIR #402/2026 match; barrier held closed.",
      operatorName: "Security Guard S. Ramesh",
    }),
    makeRec(4, {
      id: "EVID-SEED-04",
      mediaType: "video",
      sourceType: "cctv_recording",
      title: "Freight Dock Inspection Clip — HR 26 DQ 5551",
      mediaUrl: SAMPLE_VIDEO_CLIP_ALT,
      thumbnailUrl: logisticsYardImage,
      durationSeconds: 27,
      vehicleNumber: "HR 26 DQ 5551",
      gateId: "GATE-04-COMMERCIAL",
      gateName: "Gate D · Logistics yard",
      cameraId: "CAM-04",
      cameraName: "Logistics yard",
      incidentCategory: "Commercial Vehicle",
      location: "Loading zone · South",
      capturedAt: isoMinus(85),
      notes: "BlueDart commercial courier unloading pass.",
      incidentRemarks: "",
      operatorName: "Auto ANPR Engine",
    }),
    makeRec(5, {
      id: "EVID-SEED-05",
      mediaType: "image",
      sourceType: "mobile_camera",
      title: "Two Wheeler Helmet & Plate Check — KL 07 BP 2214",
      mediaUrl: campusEntryImage,
      thumbnailUrl: campusEntryImage,
      vehicleNumber: "KL 07 BP 2214",
      gateId: "GATE-01-ENTRY",
      gateName: "Gate A · North entrance",
      cameraId: "CAM-01",
      cameraName: "North entrance",
      incidentCategory: "Two Wheeler",
      location: "Building A · Two Wheeler Lane",
      capturedAt: isoMinus(315),
      notes: "Contractor pass checked by morning shift guard.",
      incidentRemarks: "",
      operatorName: "Field Guard Patrol",
    }),
  ];
}

function readBlobAsDataUrl(blob: Blob): Promise<string | undefined> {
  if (typeof FileReader === "undefined" || blob.size > 2_500_000) {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => {
        resolve(typeof reader.result === "string" ? reader.result : undefined);
      };
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    } catch {
      resolve(undefined);
    }
  });
}

export function VideoEvidenceProvider({ children }: { children: ReactNode }) {
  const [evidenceList, setEvidenceList] = useState<VideoEvidenceRecord[]>(() => {
    if (isShared()) return [];
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY_EVIDENCE);
        if (raw) {
          const parsed = JSON.parse(raw) as VideoEvidenceRecord[];
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {
        /* Fallback to seed evidence */
      }
    }
    return createSeedEvidence();
  });
  useSharedList("captures", evidenceList, setEvidenceList, {
    ...BY_ID,
    cap: 150,
    limit: 150,
    prepare: uploadCapture,
  });

  const [recordingCameraIds, setRecordingCameraIds] = useState<Record<string, boolean>>(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY_REC_CAMERAS);
        if (raw) return JSON.parse(raw) as Record<string, boolean>;
      } catch {
        /* Fallback to default active recording state */
      }
    }
    return {
      "CAM-01": true,
      "CAM-02": true,
      "CAM-03": true,
      "CAM-04": false,
    };
  });

  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [isOfflineSimulated, setIsOfflineSimulated] = useState(false);

  const isOnline = browserOnline && !isOfflineSimulated;

  useEffect(() => {
    if (typeof window !== "undefined" && !isShared()) {
      try {
        window.localStorage.setItem(
          STORAGE_KEY_EVIDENCE,
          JSON.stringify(evidenceList.slice(0, 120)),
        );
      } catch {
        /* Ignore quota limits */
      }
    }
  }, [evidenceList]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY_REC_CAMERAS, JSON.stringify(recordingCameraIds));
      } catch {
        /* Ignore quota limits */
      }
    }
  }, [recordingCameraIds]);

  const syncPendingEvidence = useCallback(async (): Promise<number> => {
    // With a shared database an item is only marked as synced once its file has arrived.
    if (!isOnline || isShared()) return 0;
    const newlySynced: VideoEvidenceRecord[] = [];
    const nowIso = new Date().toISOString();
    setEvidenceList((prev) =>
      prev.map((item) => {
        if (item.syncStatus === "QUEUED_OFFLINE" || item.syncStatus === "SYNCING") {
          const syncedItem: VideoEvidenceRecord = {
            ...item,
            syncStatus: "SYNCED",
            syncedAt: nowIso,
          };
          newlySynced.push(syncedItem);
          return syncedItem;
        }
        return item;
      }),
    );
    newlySynced.forEach((item) => googleSheetsSync.syncVideoEvidence(item));
    if (newlySynced.length > 0) {
      toast.success(`Auto-Synced ${newlySynced.length} Offline Evidence Record(s)`, {
        description:
          "Captured videos, photos & incident telemetry synced to Command Center & Google Sheets.",
      });
    }
    return newlySynced.length;
  }, [isOnline]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => {
      setBrowserOnline(true);
    };
    const handleOffline = () => {
      setBrowserOnline(false);
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (isOnline) {
      void syncPendingEvidence();
    }
  }, [isOnline, syncPendingEvidence]);

  const pendingSyncCount = useMemo(
    () => evidenceList.filter((e) => e.syncStatus !== "SYNCED").length,
    [evidenceList],
  );

  const toggleCameraRecording = useCallback((cameraId: string) => {
    setRecordingCameraIds((prev) => ({
      ...prev,
      [cameraId]: !prev[cameraId],
    }));
  }, []);

  const captureAndLinkEvidence = useCallback(
    async (input: CaptureEvidenceInput): Promise<VideoEvidenceRecord> => {
      const capturedAt = input.capturedAt || new Date().toISOString();
      const dt = new Date(capturedAt);
      const id = `EVID-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

      if (input.mediaBlob) {
        await saveOfflineMediaBlob(id, input.mediaBlob);
      }

      const record: VideoEvidenceRecord = {
        id,
        mediaType: input.mediaType,
        sourceType: input.sourceType,
        title: input.title,
        mediaUrl: input.mediaUrl,
        thumbnailUrl: input.thumbnailUrl || input.mediaUrl,
        durationSeconds: input.durationSeconds,
        fileSizeBytes: input.fileSizeBytes,
        mimeType: input.mimeType,
        vehicleNumber: input.vehicleNumber.trim().toUpperCase(),
        normalizedPlate: normalizePlateKey(input.vehicleNumber),
        gateId: input.gateId,
        gateName: input.gateName,
        cameraId: input.cameraId,
        cameraName: input.cameraName,
        incidentId: input.incidentId,
        incidentCategory: input.incidentCategory,
        location: input.location,
        gpsCoordinates: input.gpsCoordinates,
        capturedAt,
        dateStr: dt.toISOString().slice(0, 10),
        timeStr: dt.toISOString().slice(11, 19),
        notes: input.notes,
        incidentRemarks: input.incidentRemarks,
        operatorName: input.operatorName,
        syncStatus: isOnline ? (isShared() ? "SYNCING" : "SYNCED") : "QUEUED_OFFLINE",
        syncedAt: isOnline && !isShared() ? capturedAt : undefined,
      };

      setEvidenceList((prev) => [record, ...prev].slice(0, 150));

      if (isShared()) {
        toast.success("Saved", {
          description: isOnline
            ? "Sending it to the shared database."
            : "It will be sent when the connection is back.",
        });
      } else if (isOnline) {
        void (async () => {
          const mediaDataBase64 = input.mediaBlob
            ? await readBlobAsDataUrl(input.mediaBlob)
            : undefined;
          googleSheetsSync.syncVideoEvidence({
            ...record,
            ...(mediaDataBase64 ? { mediaDataBase64 } : {}),
          });
        })();
        toast.success(`Captured & Linked ${input.mediaType.toUpperCase()}`, {
          description: `${record.vehicleNumber || record.gateName} · Synced immediately.`,
        });
      } else {
        toast.warning("Saved Offline (Auto-Sync Pending)", {
          description: "Stored locally in IndexedDB; will auto-sync when internet returns.",
        });
      }

      return record;
    },
    [isOnline],
  );

  const getVideosForVehicle = useCallback(
    (plateNumber: string) => {
      const key = normalizePlateKey(plateNumber);
      if (!key) return [];
      return evidenceList.filter(
        (e) =>
          e.normalizedPlate === key &&
          (e.mediaType === "video" || e.mediaType === "live_mobile_stream"),
      );
    },
    [evidenceList],
  );

  const getMediaForVehicle = useCallback(
    (plateNumber: string) => {
      const key = normalizePlateKey(plateNumber);
      if (!key) return [];
      return evidenceList.filter((e) => e.normalizedPlate === key);
    },
    [evidenceList],
  );

  const getMediaForGate = useCallback(
    (gateIdOrCameraId: string) => {
      const target = gateIdOrCameraId.trim().toUpperCase();
      if (!target) return [];
      return evidenceList.filter(
        (e) =>
          e.gateId.toUpperCase() === target ||
          e.cameraId.toUpperCase() === target ||
          e.gateName.toUpperCase().includes(target),
      );
    },
    [evidenceList],
  );

  const getMediaForIncident = useCallback(
    (incidentIdOrPlate: string) => {
      const q = incidentIdOrPlate.trim().toUpperCase();
      const plateKey = normalizePlateKey(incidentIdOrPlate);
      return evidenceList.filter(
        (e) =>
          e.id.toUpperCase() === q ||
          (e.incidentId && e.incidentId.toUpperCase() === q) ||
          (plateKey && e.normalizedPlate === plateKey),
      );
    },
    [evidenceList],
  );

  const deleteEvidence = useCallback((id: string) => {
    setEvidenceList((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const value: VideoEvidenceContextValue = {
    evidenceList,
    isOnline,
    isOfflineSimulated,
    setOfflineSimulated: setIsOfflineSimulated,
    pendingSyncCount,
    recordingCameraIds,
    toggleCameraRecording,
    captureAndLinkEvidence,
    syncPendingEvidence,
    getVideosForVehicle,
    getMediaForVehicle,
    getMediaForGate,
    getMediaForIncident,
    deleteEvidence,
  };

  return <VideoEvidenceContext.Provider value={value}>{children}</VideoEvidenceContext.Provider>;
}

export function useVideoEvidence(): VideoEvidenceContextValue {
  const ctx = useContext(VideoEvidenceContext);
  if (!ctx) {
    throw new Error("useVideoEvidence must be used within a VideoEvidenceProvider");
  }
  return ctx;
}

export function useOptionalVideoEvidence(): VideoEvidenceContextValue | null {
  return useContext(VideoEvidenceContext);
}
