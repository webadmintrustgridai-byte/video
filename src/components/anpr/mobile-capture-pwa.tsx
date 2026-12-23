import {
  Camera,
  CheckCircle2,
  CircleDot,
  Clock,
  CloudOff,
  FileImage,
  FileVideo2,
  FlipHorizontal,
  MapPin,
  Radio,
  RefreshCw,
  ShieldAlert,
  Square,
  Upload,
  Video,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { registerMobileMediaStream, stopMobileMediaStream } from "@/lib/anpr/live-mobile-stream";
import { ExponentialBackoffController } from "@/lib/anpr/reconnect-backoff";
import { useFacilities } from "@/lib/anpr/facility-context";
import {
  buildPhonePath,
  publishWhip,
  whipUrl,
  type PublishState,
  type WhipSession,
} from "@/lib/anpr/whip-publisher";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";
import {
  FIELD_CAPTURE_CATEGORIES,
  type FieldCaptureCategory,
  type GpsCoordinateSnapshot,
} from "@/lib/anpr/video-evidence-types";

const PHONE_ID_KEY = "gatewatch_phone_id_v1";

/** Stable per device, so a phone keeps its place on the wall after a reload. */
function readPhoneId(): string {
  if (typeof window === "undefined") return "phone";
  let id = window.localStorage.getItem(PHONE_ID_KEY);
  if (!id) {
    id = `phone-${Math.random().toString(36).slice(2, 7)}`;
    window.localStorage.setItem(PHONE_ID_KEY, id);
  }
  return id;
}

/** The two address mistakes that stop a phone from ever reaching the gateway. */
function describeGatewayProblem(gatewayUrl: string): string | null {
  if (typeof window === "undefined") return null;
  const isLoopback = (host: string) => host === "localhost" || host === "127.0.0.1";
  try {
    const gateway = new URL(gatewayUrl);
    if (isLoopback(gateway.hostname) && !isLoopback(window.location.hostname)) {
      return "This address points to the phone itself. Enter the gateway computer's address.";
    }
    if (
      window.location.protocol === "https:" &&
      gateway.protocol === "http:" &&
      !isLoopback(gateway.hostname)
    ) {
      return "This page is secure, so the browser blocks an http:// gateway. Use an https:// address.";
    }
    return null;
  } catch {
    return "Enter a full address, such as https://gateway.example.com:8889.";
  }
}

const PUBLISH_LABEL: Record<PublishState, string> = {
  connecting: "Connecting to the control room…",
  live: "Live. The control room can see this camera.",
  interrupted: "Connection interrupted. Waiting for it to recover…",
  failed: "Not reaching the control room.",
  closed: "Not streaming.",
};

export function MobileCapturePWA({
  standaloneRoute = false,
  onSelectVehicle,
}: {
  standaloneRoute?: boolean | undefined;
  onSelectVehicle?: ((plateNumber: string) => void) | undefined;
}) {
  const { cameras, addCamera, focusCameraInWall, gatewayConfig, updateGatewayConfig } =
    useCameraPlatform();
  const { facilities, selectedFacility } = useFacilities();
  const { vehicles, barrierGates, triggerSecurityAlert } = useRegistry();
  const { currentUser } = useAuth();
  const {
    evidenceList,
    isOnline,
    isOfflineSimulated,
    setOfflineSimulated,
    pendingSyncCount,
    captureAndLinkEvidence,
    syncPendingEvidence,
  } = useVideoEvidence();

  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [isStreamingLive, setIsStreamingLive] = useState(false);
  const [liveCameraId] = useState("MOB-GUARD-01");
  const [phoneId] = useState(readPhoneId);
  const [siteCode, setSiteCode] = useState(
    () =>
      (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("site")) ||
      selectedFacility?.facilityId ||
      "",
  );
  const [gatewayUrl, setGatewayUrl] = useState(gatewayConfig.webrtcBaseUrl);
  const [publishState, setPublishState] = useState<PublishState>("closed");
  const [publishError, setPublishError] = useState<string | null>(null);
  const publishSessionRef = useRef<WhipSession | null>(null);
  const publishAttemptRef = useRef(0);
  const publishBackoffRef = useRef(new ExponentialBackoffController());

  const gatewayHint = describeGatewayProblem(gatewayUrl);

  // The saved gateway address arrives after the first render.
  useEffect(() => setGatewayUrl(gatewayConfig.webrtcBaseUrl), [gatewayConfig.webrtcBaseUrl]);

  const stopPublishing = useCallback(() => {
    publishAttemptRef.current += 1;
    publishBackoffRef.current.reset();
    void publishSessionRef.current?.close();
    publishSessionRef.current = null;
    setPublishState("closed");
    setPublishError(null);
  }, []);

  const startPublishing = async (stream: MediaStream) => {
    // Anything still running for an older attempt must stop touching the state.
    const attempt = ++publishAttemptRef.current;
    const isCurrent = () => attempt === publishAttemptRef.current;
    void publishSessionRef.current?.close();
    publishSessionRef.current = null;

    const retry = (message: string) => {
      const next = publishBackoffRef.current.schedule(() => {
        if (isCurrent()) void startPublishing(stream);
      });
      setPublishState("failed");
      setPublishError(next.scheduled ? `${message} Trying again…` : message);
    };

    try {
      const session = await publishWhip(
        whipUrl(gatewayUrl, buildPhonePath(siteCode, phoneId)),
        stream,
        gatewayConfig.stunServers,
        (state) => {
          if (!isCurrent()) return;
          if (state === "failed") {
            retry("The connection dropped.");
            return;
          }
          setPublishState(state);
          if (state === "live") {
            publishBackoffRef.current.reset();
            setPublishError(null);
          }
        },
      );
      if (isCurrent()) publishSessionRef.current = session;
      else void session.close();
    } catch (error) {
      if (isCurrent()) {
        retry(error instanceof Error ? error.message : "Could not start the stream.");
      }
    }
  };

  useEffect(() => stopPublishing, [stopPublishing]);

  // Capture Metadata State
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [selectedGateId, setSelectedGateId] = useState(
    () => barrierGates[0]?.gateId ?? "GATE-01-ENTRY",
  );
  const [locationText, setLocationText] = useState("North Gate · Field Patrol");
  const [category, setCategory] = useState<FieldCaptureCategory>("Vehicle Entry");
  const [notes, setNotes] = useState("");
  const [incidentRemarks, setIncidentRemarks] = useState("");
  const [gpsCoords, setGpsCoords] = useState<GpsCoordinateSnapshot | undefined>(undefined);
  const [gpsStatus, setGpsStatus] = useState<string>("Acquiring GPS...");
  const [liveTimestamp, setLiveTimestamp] = useState<string>(() => new Date().toISOString());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setLiveTimestamp(new Date().toISOString());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isRecording) {
      setRecordingSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordingSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const captureGpsLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsStatus("GPS unavailable on device (using gate location)");
      return;
    }
    setGpsStatus("Locating...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const snap: GpsCoordinateSnapshot = {
          lat: Math.round(pos.coords.latitude * 10000) / 10000,
          lng: Math.round(pos.coords.longitude * 10000) / 10000,
          accuracyMeters: Math.round(pos.coords.accuracy || 10),
          label: `${pos.coords.latitude.toFixed(4)}°, ${pos.coords.longitude.toFixed(4)}°`,
        };
        setGpsCoords(snap);
        setGpsStatus(`GPS Locked (${snap.label} ±${snap.accuracyMeters}m)`);
      },
      () => {
        setGpsStatus("GPS permission denied (using manual gate location)");
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  }, []);

  useEffect(() => {
    captureGpsLocation();
  }, [captureGpsLocation]);

  const gateOptions = useMemo(() => {
    return barrierGates.map((g, idx) => {
      const letter = ["A", "B", "C", "D", "E", "F"][idx] ?? String(idx + 1);
      return {
        gateId: g.gateId,
        gateName: `Gate ${letter} · ${g.name}`,
        cameraId: g.cameraId,
        cameraName: g.name,
      };
    });
  }, [barrierGates]);

  const selectedGateMeta = useMemo(
    () =>
      gateOptions.find((g) => g.gateId === selectedGateId) ??
      gateOptions[0] ?? {
        gateId: "GATE-01-ENTRY",
        gateName: "Gate A · North entrance",
        cameraId: "CAM-01",
        cameraName: "North entrance",
      },
    [gateOptions, selectedGateId],
  );

  const stopCameraHardware = useCallback(() => {
    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          /* Ignore track stop */
        }
      });
      activeStreamRef.current = null;
    }
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
    setCameraActive(false);
    setIsRecording(false);
    stopPublishing();
    if (isStreamingLive) {
      stopMobileMediaStream(liveCameraId);
      setIsStreamingLive(false);
    }
  }, [isStreamingLive, liveCameraId, stopPublishing]);

  useEffect(() => {
    return () => {
      if (activeStreamRef.current) {
        activeStreamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            /* Ignore */
          }
        });
      }
      stopMobileMediaStream(liveCameraId);
    };
  }, [liveCameraId]);

  const startCameraHardware = async (overrideFacing = facingMode): Promise<MediaStream | null> => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setCameraError(
        "Live device camera API unavailable in this browser context. Use Upload Video/Image below or open /capture on Android/iPhone.",
      );
      return null;
    }
    try {
      setCameraError(null);
      if (activeStreamRef.current) {
        activeStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: overrideFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      activeStreamRef.current = stream;
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
        await videoPreviewRef.current.play().catch(() => {});
      }
      setCameraActive(true);
      return stream;
    } catch {
      setCameraError(
        "Camera permission blocked or no camera detected. You can still upload existing videos & photos with full GPS and offline queue support.",
      );
      return null;
    }
  };

  const maybeTriggerIncidentAlert = useCallback(
    (savedId: string, plate: string, snapUrl: string) => {
      if (
        category === "Security Incident" ||
        category === "Unauthorized Vehicle" ||
        category === "Accident" ||
        category === "Queue Congestion"
      ) {
        triggerSecurityAlert({
          id: `SEC-MOB-${savedId}`,
          vehicleNumber: plate || "UNIDENTIFIED",
          threatLevel:
            category === "Accident" || category === "Security Incident" ? "Critical" : "Warning",
          reason: `${category}: ${incidentRemarks || notes || "Field guard mobile report"}`,
          cameraId: selectedGateMeta.cameraId,
          cameraName: selectedGateMeta.gateName,
          location: locationText,
          zone: selectedGateMeta.gateName,
          detectionTimestamp: liveTimestamp,
          snapshotUrl: snapUrl,
          status: "UNACKNOWLEDGED",
          acknowledgedBy: null,
          acknowledgedAt: null,
          resolvedBy: null,
          resolvedAt: null,
          resolutionNotes: null,
          barrierActionTaken: "NONE",
          createdAt: liveTimestamp,
        });
      }
    },
    [
      category,
      incidentRemarks,
      liveTimestamp,
      locationText,
      notes,
      selectedGateMeta,
      triggerSecurityAlert,
    ],
  );

  const handleToggleRecording = async () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    const stream = activeStreamRef.current ?? (await startCameraHardware());
    if (!stream) return;

    if (typeof MediaRecorder === "undefined") {
      toast.error("MediaRecorder is not supported in this browser; upload a clip instead.");
      return;
    }

    recordedChunksRef.current = [];
    try {
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || "video/webm",
        });
        const objectUrl =
          typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
            ? URL.createObjectURL(blob)
            : "";
        const duration = Math.max(1, recordingSec);
        void captureAndLinkEvidence({
          mediaType: "video",
          sourceType: "mobile_camera",
          title: `${category} · Field Recording (${vehicleNumber || selectedGateMeta.gateName})`,
          mediaUrl: objectUrl,
          thumbnailUrl: "",
          mediaBlob: blob,
          durationSeconds: duration,
          fileSizeBytes: blob.size,
          mimeType: blob.type,
          vehicleNumber: vehicleNumber || "UNSPECIFIED",
          gateId: selectedGateMeta.gateId,
          gateName: selectedGateMeta.gateName,
          cameraId: selectedGateMeta.cameraId,
          cameraName: selectedGateMeta.cameraName,
          incidentCategory: category,
          location: locationText,
          gpsCoordinates: gpsCoords,
          notes,
          incidentRemarks,
          operatorName: currentUser?.fullName ?? "Field Guard",
          capturedAt: liveTimestamp,
        }).then((saved) => {
          maybeTriggerIncidentAlert(saved.id, saved.vehicleNumber, saved.thumbnailUrl);
        });
      };
      mediaRecorderRef.current = recorder;
      recorder.start(500);
      setIsRecording(true);
      toast.info("Recording mobile video evidence...");
    } catch {
      toast.error("Unable to initialize MediaRecorder on this device.");
    }
  };

  const handleCapturePhoto = async () => {
    const stream = activeStreamRef.current ?? (await startCameraHardware());
    let dataUrl = "";
    if (videoPreviewRef.current && videoPreviewRef.current.videoWidth > 0) {
      const canvas = document.createElement("canvas");
      canvas.width = videoPreviewRef.current.videoWidth;
      canvas.height = videoPreviewRef.current.videoHeight;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(videoPreviewRef.current, 0, 0, canvas.width, canvas.height);
        dataUrl = canvas.toDataURL("image/jpeg", 0.88);
      }
    } else if (!stream) {
      return;
    }

    if (!dataUrl) {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#0b1324";
        ctx.fillRect(0, 0, 640, 360);
        ctx.fillStyle = "#38bdf8";
        ctx.font = "16px monospace";
        ctx.fillText(`FIELD SNAPSHOT · ${vehicleNumber || selectedGateMeta.gateName}`, 24, 175);
      }
      dataUrl = canvas.toDataURL("image/png");
    }

    const saved = await captureAndLinkEvidence({
      mediaType: "image",
      sourceType: "mobile_camera",
      title: `${category} Photo · ${vehicleNumber || selectedGateMeta.gateName}`,
      mediaUrl: dataUrl,
      thumbnailUrl: dataUrl,
      vehicleNumber: vehicleNumber || "UNSPECIFIED",
      gateId: selectedGateMeta.gateId,
      gateName: selectedGateMeta.gateName,
      cameraId: selectedGateMeta.cameraId,
      cameraName: selectedGateMeta.cameraName,
      incidentCategory: category,
      location: locationText,
      gpsCoordinates: gpsCoords,
      notes,
      incidentRemarks,
      operatorName: currentUser?.fullName ?? "Field Guard",
      capturedAt: liveTimestamp,
    });
    maybeTriggerIncidentAlert(saved.id, saved.vehicleNumber, saved.thumbnailUrl);
  };

  const handleToggleMobileLiveStream = async () => {
    if (isStreamingLive) {
      stopPublishing();
      stopMobileMediaStream(liveCameraId);
      setIsStreamingLive(false);
      toast.info("Stopped Mobile Live Stream broadcast.");
      return;
    }

    const stream = activeStreamRef.current ?? (await startCameraHardware());
    if (!stream) return;

    registerMobileMediaStream(liveCameraId, stream);
    setIsStreamingLive(true);
    void startPublishing(stream);
    const exists = cameras.some((c) => c.cameraId === liveCameraId);
    if (!exists) {
      const added = await addCamera({
        cameraId: liveCameraId,
        name: `Mobile Guard Stream (${currentUser?.fullName?.split(" ")[0] ?? "Patrol"})`,
        location: locationText,
        zone: selectedGateMeta.gateName,
        ipAddress: "127.0.0.1",
        streamType: "mobile_stream",
        streamUrl: `mobile://${liveCameraId.toLowerCase()}`,
        sourceCategory: "Mobile Phone Streams",
        resolution: "1280x720",
        fps: 30,
        direction: "Bidirectional",
        enabled: true,
        installationDate: new Date().toISOString().slice(0, 10),
        description: "Live field officer mobile PWA camera broadcast.",
      });
      focusCameraInWall(added.id);
    }

    await captureAndLinkEvidence({
      mediaType: "live_mobile_stream",
      sourceType: "mobile_camera",
      title: `Live Mobile Broadcast · ${selectedGateMeta.gateName}`,
      mediaUrl: `mobile://${liveCameraId.toLowerCase()}`,
      thumbnailUrl: "",
      vehicleNumber: vehicleNumber || "PATROL-LIVE",
      gateId: selectedGateMeta.gateId,
      gateName: selectedGateMeta.gateName,
      cameraId: liveCameraId,
      cameraName: "Mobile Guard Live Cam",
      incidentCategory: category,
      location: locationText,
      gpsCoordinates: gpsCoords,
      notes: notes || "Live mobile stream connected to Live Monitoring Center",
      incidentRemarks,
      operatorName: currentUser?.fullName ?? "Field Guard",
      capturedAt: liveTimestamp,
    });
  };

  const handleUploadFile = async (e: ChangeEvent<HTMLInputElement>, type: "video" | "image") => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    const objectUrl =
      typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(file)
        : "";

    const saved = await captureAndLinkEvidence({
      mediaType: type,
      sourceType: "uploaded_file",
      title: `${category} · ${file.name}`,
      mediaUrl: objectUrl,
      thumbnailUrl: type === "image" ? objectUrl : "",
      mediaBlob: file,
      fileSizeBytes: file.size,
      mimeType: file.type,
      vehicleNumber: vehicleNumber || "UNSPECIFIED",
      gateId: selectedGateMeta.gateId,
      gateName: selectedGateMeta.gateName,
      cameraId: selectedGateMeta.cameraId,
      cameraName: selectedGateMeta.cameraName,
      incidentCategory: category,
      location: locationText,
      gpsCoordinates: gpsCoords,
      notes,
      incidentRemarks,
      operatorName: currentUser?.fullName ?? "Field Guard",
      capturedAt: liveTimestamp,
    });
    maybeTriggerIncidentAlert(saved.id, saved.vehicleNumber, saved.thumbnailUrl);
  };

  return (
    <div className="space-y-4">
      {/* PWA Header & Connectivity / Sync Bar */}
      <section className="ops-glass-card rounded-xl border border-border/80 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg border border-primary/40 bg-primary/15 text-primary">
                <Camera className="size-4" />
              </span>
              <div>
                <h1 className="text-lg font-bold text-foreground sm:text-xl">
                  Take a photo or video
                </h1>
                <p className="text-[11px] text-muted-foreground">
                  Saved with the gate, place and time. Works without internet and is sent later.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold ${
                isOnline
                  ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                  : "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400"
              }`}
            >
              {isOnline ? <Wifi className="size-3.5" /> : <WifiOff className="size-3.5" />}
              {isOnline ? "ONLINE · AUTO-SYNC READY" : "OFFLINE · LOCAL QUEUE"}
            </span>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-[11px]"
              onClick={() => setOfflineSimulated(!isOfflineSimulated)}
            >
              <CloudOff className="size-3.5 mr-1" />
              {isOfflineSimulated ? "Go Online (Resume Sync)" : "Test Offline Queue"}
            </Button>

            {pendingSyncCount > 0 && (
              <Button
                type="button"
                size="sm"
                className="h-8 text-[11px]"
                disabled={!isOnline}
                onClick={() => void syncPendingEvidence()}
              >
                <RefreshCw className="size-3.5 mr-1" />
                Sync Now ({pendingSyncCount})
              </Button>
            )}

            {standaloneRoute && (
              <a
                href="/"
                className="inline-flex h-8 items-center rounded-md border border-primary/40 bg-primary/15 px-3 text-xs font-semibold text-primary hover:bg-primary/25"
              >
                Command Center →
              </a>
            )}
          </div>
        </div>
      </section>

      {/* Main Mobile-First Two-Column Capture Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: Live Camera Viewfinder & Action Deck */}
        <section className="ops-glass-card rounded-xl border border-border/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground font-mono">
              Camera Capture &amp; Live Stream Viewfinder
            </h2>
            <div className="flex items-center gap-1.5">
              {isRecording && (
                <Badge className="bg-rose-600 text-white font-mono text-[10px] animate-pulse">
                  ● REC {String(Math.floor(recordingSec / 60)).padStart(2, "0")}:
                  {String(recordingSec % 60).padStart(2, "0")}
                </Badge>
              )}
              {isStreamingLive && (
                <Badge className="bg-emerald-600 text-white font-mono text-[10px]">
                  <Radio className="size-3 mr-1 animate-pulse" />
                  {publishState === "live" ? "LIVE" : "THIS DEVICE ONLY"}
                </Badge>
              )}
            </div>
          </div>

          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-border/80 bg-black flex items-center justify-center">
            <video
              ref={videoPreviewRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full object-cover"
            />
            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center bg-slate-950/85">
                <Video className="size-8 text-cyan-700 dark:text-cyan-400 opacity-85" />
                <p className="text-xs font-semibold text-white">
                  {cameraError
                    ? "Camera Hardware Fallback Mode"
                    : "Tap Enable Camera for Mobile Capture"}
                </p>
                <p className="max-w-xs text-[11px] text-slate-600 dark:text-slate-300">
                  {cameraError ??
                    "Supports Android Chrome, iOS Safari, front/rear switching, live streaming, and offline video capture."}
                </p>
                <Button
                  type="button"
                  size="sm"
                  className="mt-1 h-10 px-4"
                  onClick={() => void startCameraHardware()}
                >
                  <Camera className="size-4 mr-1.5" />
                  Enable Device Camera
                </Button>
              </div>
            )}

            {/* Live Overlay Stamp */}
            {cameraActive && (
              <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-2 rounded-md bg-black/65 px-2.5 py-1 font-mono text-[10px] text-white backdrop-blur-xs">
                <span>{new Date(liveTimestamp).toLocaleString("en-IN")}</span>
                <span>{gpsCoords ? gpsCoords.label : locationText}</span>
              </div>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="pwa-site">Location code</Label>
              <Input
                id="pwa-site"
                list="pwa-site-options"
                value={siteCode}
                disabled={isStreamingLive}
                onChange={(e) => setSiteCode(e.target.value.toUpperCase())}
                placeholder="MDU-01"
                className="h-11"
              />
              <datalist id="pwa-site-options">
                {facilities.map((f) => (
                  <option key={f.id} value={f.facilityId}>
                    {f.name}
                  </option>
                ))}
              </datalist>
            </div>
            <div className="space-y-1">
              <Label htmlFor="pwa-gateway">Video gateway address</Label>
              <Input
                id="pwa-gateway"
                type="url"
                value={gatewayUrl}
                disabled={isStreamingLive}
                onChange={(e) => setGatewayUrl(e.target.value)}
                onBlur={() => {
                  if (gatewayUrl !== gatewayConfig.webrtcBaseUrl) {
                    updateGatewayConfig({ ...gatewayConfig, webrtcBaseUrl: gatewayUrl });
                  }
                }}
                className="h-11"
              />
            </div>
          </div>
          {gatewayHint && <p className="text-sm text-muted-foreground">{gatewayHint}</p>}
          {isStreamingLive && (
            <p
              role="status"
              className={`rounded-md border p-3 text-sm ${
                publishState === "live"
                  ? "border-emerald-500/50 bg-emerald-500/10"
                  : "border-amber-500/50 bg-amber-500/10"
              }`}
            >
              {PUBLISH_LABEL[publishState]}
              {publishError && <span className="block text-muted-foreground">{publishError}</span>}
            </p>
          )}

          {/* Primary Touch-Friendly Controls (44px+ touch targets) */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Button
              type="button"
              variant={isRecording ? "destructive" : "default"}
              className="h-11 text-xs font-semibold"
              onClick={() => void handleToggleRecording()}
            >
              {isRecording ? (
                <>
                  <Square className="size-4 mr-1.5" />
                  Stop Recording
                </>
              ) : (
                <>
                  <CircleDot className="size-4 mr-1.5" />
                  Capture Video
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="secondary"
              className="h-11 text-xs font-semibold"
              onClick={() => void handleCapturePhoto()}
            >
              <Camera className="size-4 mr-1.5" />
              Capture Image
            </Button>

            <Button
              type="button"
              variant={isStreamingLive ? "destructive" : "outline"}
              className="h-11 text-xs font-semibold col-span-2 sm:col-span-1"
              onClick={() => void handleToggleMobileLiveStream()}
            >
              <Radio className="size-4 mr-1.5" />
              {isStreamingLive ? "End Live Stream" : "Go Live Stream"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => {
                const next = facingMode === "environment" ? "user" : "environment";
                setFacingMode(next);
                if (!cameraActive) return;
                void startCameraHardware(next).then((stream) => {
                  if (!stream || !isStreamingLive) return;
                  registerMobileMediaStream(liveCameraId, stream);
                  void startPublishing(stream);
                });
              }}
            >
              <FlipHorizontal className="size-3.5 mr-1" />
              Flip ({facingMode === "environment" ? "Rear" : "Front"})
            </Button>

            {cameraActive && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9 text-xs text-rose-700 dark:text-rose-400"
                onClick={stopCameraHardware}
              >
                Release Camera
              </Button>
            )}

            <input
              ref={videoFileInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              aria-label="Upload Existing Video"
              onChange={(e) => void handleUploadFile(e, "video")}
            />
            <input
              ref={imageFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label="Upload Existing Image"
              onChange={(e) => void handleUploadFile(e, "image")}
            />

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => videoFileInputRef.current?.click()}
            >
              <Upload className="size-3.5 mr-1 text-cyan-700 dark:text-cyan-400" />
              Upload Video
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => imageFileInputRef.current?.click()}
            >
              <FileImage className="size-3.5 mr-1 text-emerald-700 dark:text-emerald-400" />
              Upload Image
            </Button>
          </div>
        </section>

        {/* Right: Metadata Attachment Form */}
        <section className="ops-glass-card rounded-xl border border-border/80 p-4 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground font-mono">
            Attach Vehicle, Gate, Category &amp; Location Metadata
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="pwa-vehicle-number" className="text-xs">
                Vehicle Number
              </Label>
              <Input
                id="pwa-vehicle-number"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                placeholder="e.g. TN 09 CK 1482"
                className="h-10 font-mono text-xs"
              />
              <div className="flex flex-wrap gap-1 pt-1">
                {vehicles.slice(0, 4).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setVehicleNumber(v.registrationNumber)}
                    className="rounded border border-border/70 bg-ops-panel px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground hover:text-primary"
                  >
                    {v.registrationNumber}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="pwa-gate-number" className="text-xs">
                Gate Number
              </Label>
              <select
                id="pwa-gate-number"
                value={selectedGateId}
                onChange={(e) => setSelectedGateId(e.target.value)}
                className="h-10 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
              >
                {gateOptions.map((g) => (
                  <option key={g.gateId} value={g.gateId}>
                    {g.gateName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="pwa-category" className="text-xs">
                Incident / Capture Category
              </Label>
              <select
                id="pwa-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as FieldCaptureCategory)}
                className="h-10 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
              >
                {FIELD_CAPTURE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="pwa-location" className="text-xs">
                  Location &amp; GPS
                </Label>
                <button
                  type="button"
                  onClick={captureGpsLocation}
                  className="inline-flex items-center gap-1 text-[10px] text-primary hover:underline"
                >
                  <MapPin className="size-3" />
                  Capture GPS
                </button>
              </div>
              <Input
                id="pwa-location"
                value={locationText}
                onChange={(e) => setLocationText(e.target.value)}
                placeholder="North Gate Barrier Lane 1"
                className="h-10 text-xs"
              />
              <p className="font-mono text-[9px] text-muted-foreground">{gpsStatus}</p>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="pwa-notes" className="text-xs">
              Field Notes
            </Label>
            <Input
              id="pwa-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Driver verification / gate clearance observations..."
              className="h-10 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="pwa-incident-remarks" className="text-xs">
              Incident Remarks (if exception / hold / security flag)
            </Label>
            <Input
              id="pwa-incident-remarks"
              value={incidentRemarks}
              onChange={(e) => setIncidentRemarks(e.target.value)}
              placeholder="Describe unauthorized attempt, permit mismatch, tailgating, or congestion..."
              className="h-10 text-xs"
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/70 bg-ops-panel/70 px-3 py-2 font-mono text-[10px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5 text-primary" />
              Timestamp: {new Date(liveTimestamp).toLocaleString("en-IN")}
            </span>
            <span>Operator: {currentUser?.fullName ?? "Field Guard"}</span>
          </div>
        </section>
      </div>

      {/* Captured & Offline-Queued Field Evidence Library */}
      <section className="ops-glass-card rounded-xl border border-border/80 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Captured Evidence &amp; Offline Sync Queue ({evidenceList.length})
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Every video &amp; photo is linked to its Vehicle, Gate, Date, Time &amp; Incident
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {evidenceList.slice(0, 9).map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-border/70 bg-ops-panel/60 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-primary">
                  {item.mediaType === "video" || item.mediaType === "live_mobile_stream" ? (
                    <FileVideo2 className="size-3.5" />
                  ) : (
                    <FileImage className="size-3.5" />
                  )}
                  {item.incidentCategory}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                    item.syncStatus === "SYNCED"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                  }`}
                >
                  {item.syncStatus === "SYNCED" ? (
                    <CheckCircle2 className="size-3" />
                  ) : (
                    <ShieldAlert className="size-3" />
                  )}
                  {item.syncStatus}
                </span>
              </div>

              {item.mediaType === "video" && item.mediaUrl ? (
                <video
                  src={item.mediaUrl}
                  poster={item.thumbnailUrl || undefined}
                  controls
                  playsInline
                  className="aspect-video w-full rounded-lg border border-border/60 bg-black object-cover"
                />
              ) : item.thumbnailUrl ? (
                <img
                  src={item.thumbnailUrl}
                  alt={item.title}
                  className="aspect-video w-full rounded-lg border border-border/60 object-cover"
                />
              ) : null}

              <p className="truncate text-xs font-semibold text-foreground">{item.title}</p>
              <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-muted-foreground">
                {item.vehicleNumber ? (
                  <button
                    type="button"
                    onClick={() => onSelectVehicle?.(item.vehicleNumber)}
                    className="font-mono font-bold text-primary hover:underline"
                  >
                    {item.vehicleNumber}
                  </button>
                ) : (
                  <span>Unlinked</span>
                )}
                <span className="font-mono">
                  {item.gateName} · {item.dateStr} {item.timeStr}
                </span>
              </div>
              {(item.notes || item.incidentRemarks) && (
                <p className="truncate text-[10px] text-muted-foreground">
                  {item.incidentRemarks || item.notes}
                </p>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
