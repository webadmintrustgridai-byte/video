import {
  Camera,
  Car,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  Eye,
  Image as ImageIcon,
  Info,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Smartphone,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useMemo, useRef, useState, type MouseEvent } from "react";
import { toast } from "sonner";

import { cameraTable } from "@/lib/anpr/detail-table";
import { countOnlineCameras } from "@/lib/anpr/location-summary";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useOptionalANPR } from "@/lib/anpr/anpr-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { formatRelativeHeartbeat } from "@/lib/anpr/camera-health-engine";
import { inScope, type CameraScope } from "@/lib/anpr/location-scope";
import { listActiveMobileStreamIds } from "@/lib/anpr/live-mobile-stream";
import {
  GRID_SLOT_COUNTS,
  STREAM_TYPE_LABELS,
  type CameraRecord,
  type CameraSourceCategory,
  type GridLayout,
} from "@/lib/anpr/types";
import { useOptionalVideoEvidence } from "@/lib/anpr/video-evidence-context";
import { CameraStatusBadge, StreamProtocolBadge } from "./camera-status-badge";
import { StatRow } from "./ops-ui";
import { CameraStreamPlayer, type CameraStreamPlayerHandle } from "./camera-stream-player";

const GRID_OPTIONS: GridLayout[] = ["1x1", "2x2", "3x3", "4x4"];

const GRID_CAMERA_COUNT_LABEL: Record<GridLayout, string> = {
  "1x1": "1 Camera",
  "2x2": "4 Cameras",
  "3x3": "9 Cameras",
  "4x4": "16 Cameras",
};

const SOURCE_FILTER_OPTIONS: CameraSourceCategory[] = [
  "CCTV Cameras",
  "Mobile Phone Streams",
  "Drone Cameras",
  "ANPR Cameras",
  "IP Cameras",
  "RTSP Streams",
  "WebRTC Streams",
];

function matchesSourceCategory(
  camera: CameraRecord,
  filter: "ALL" | CameraSourceCategory,
): boolean {
  if (filter === "ALL") return true;
  if (camera.sourceCategory === filter) return true;
  switch (filter) {
    case "Mobile Phone Streams":
      return camera.streamType === "mobile_stream";
    case "Drone Cameras":
      return /drone|uav/i.test(camera.name);
    case "RTSP Streams":
      return camera.streamType === "rtsp_gateway";
    case "WebRTC Streams":
      return camera.streamType === "webrtc" || camera.gatewayProtocol === "webrtc";
    case "ANPR Cameras":
      return (
        /anpr|gate|entry|exit|weighbridge/i.test(`${camera.name} ${camera.zone}`) ||
        camera.streamType === "simulated"
      );
    case "IP Cameras":
      return camera.streamType === "hls" || camera.streamType === "rtsp_gateway";
    case "CCTV Cameras":
      return (
        camera.streamType === "simulated" ||
        camera.streamType === "uploaded_video" ||
        camera.streamType === "hls"
      );
    default:
      return true;
  }
}

const GRID_CLASS_BY_LAYOUT: Record<GridLayout, string> = {
  "1x1": "grid-cols-1",
  "2x2": "grid-cols-1 md:grid-cols-2",
  "3x3": "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3",
  "4x4": "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4",
};

interface CameraMonitorTileProps {
  slotIndex: number;
  camera: CameraRecord;
  allCameras: CameraRecord[];
  clock: string;
  compact: boolean;
  globalRefreshNonce: number;
  onSelectCamera: (cameraRecordId: string) => void;
  onInspectDetails?: ((camera: CameraRecord) => void) | undefined;
  onSelectGate?: ((camera: CameraRecord) => void) | undefined;
}

function CameraMonitorTile({
  slotIndex,
  camera,
  allCameras,
  clock,
  compact,
  globalRefreshNonce,
  onSelectCamera,
  onInspectDetails,
  onSelectGate,
}: CameraMonitorTileProps) {
  const {
    healthById,
    faultModes,
    gatewayConfig,
    uploadedBlobUrls,
    reportStreamTelemetry,
    addSnapshot,
  } = useCameraPlatform();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<CameraStreamPlayerHandle | null>(null);
  const anpr = useOptionalANPR();
  const videoEvidence = useOptionalVideoEvidence();

  const [muted, setMuted] = useState(true);
  const [localRecordingOverride, setLocalRecordingOverride] = useState<boolean | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragOriginRef = useRef<{
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [localRefreshNonce, setLocalRefreshNonce] = useState(0);
  const [isExpandedModal, setIsExpandedModal] = useState(false);

  const health = healthById[camera.id];
  const faultMode = faultModes[camera.id] ?? "none";
  const status = health?.status ?? camera.status;

  const isRecording = videoEvidence
    ? Boolean(videoEvidence.recordingCameraIds[camera.cameraId])
    : (localRecordingOverride ?? (camera.enabled && status === "ONLINE"));

  const cameraDetectionsCount =
    anpr?.detections.filter((d) => d.cameraId === camera.cameraId).length ?? 0;
  const vehicleCount = Math.max(cameraDetectionsCount, camera.demoDetections ?? 0);

  function handleToggleRecording() {
    if (videoEvidence) {
      videoEvidence.toggleCameraRecording(camera.cameraId);
      toast.success(
        isRecording
          ? `Paused NVR recording for ${camera.cameraId}`
          : `Recording active for ${camera.cameraId}`,
      );
      return;
    }
    setLocalRecordingOverride((prev) => !(prev ?? (camera.enabled && status === "ONLINE")));
  }

  function adjustZoom(delta: number) {
    setZoom((prev) => {
      const next = Math.min(4, Math.max(1, Number((prev + delta).toFixed(1))));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  }

  function resetZoom() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function handleMouseDown(e: MouseEvent<HTMLDivElement>) {
    if (zoom <= 1) return;
    setIsDragging(true);
    dragOriginRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  }

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    if (!isDragging || !dragOriginRef.current) return;
    const dx = (e.clientX - dragOriginRef.current.startX) / zoom;
    const dy = (e.clientY - dragOriginRef.current.startY) / zoom;
    const maxOffset = (zoom - 1) * 110;
    setPan({
      x: Math.max(-maxOffset, Math.min(maxOffset, dragOriginRef.current.panX + dx)),
      y: Math.max(-maxOffset, Math.min(maxOffset, dragOriginRef.current.panY + dy)),
    });
  }

  function handleMouseUp() {
    setIsDragging(false);
    dragOriginRef.current = null;
  }

  function handleSnapshot() {
    const captured = playerRef.current?.captureSnapshot();
    if (!captured) {
      toast.error(`Unable to capture snapshot from ${camera.cameraId}`);
      return;
    }

    addSnapshot({
      cameraId: camera.cameraId,
      cameraName: camera.name,
      dataUrl: captured.dataUrl,
      resolution: captured.resolution,
    });

    try {
      const link = document.createElement("a");
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      link.href = captured.dataUrl;
      link.download = `${camera.cameraId}_${ts}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      // Download skipped in non-DOM test environments; snapshot still stored in gallery
    }

    toast.success(`Snapshot captured · ${camera.cameraId}`, {
      description: `${camera.name} (${captured.resolution}) saved to snapshot gallery.`,
    });
  }

  async function handleScanAnpr() {
    const captured = playerRef.current?.captureSnapshot();
    if (!captured) {
      toast.error(`Unable to capture frame from ${camera.cameraId}`);
      return;
    }
    if (!anpr) {
      toast.info("ANPR pipeline inactive");
      return;
    }
    toast.loading(`Analyzing frame from ${camera.cameraId} with ANPR...`, {
      id: `anpr-${camera.id}`,
    });
    const enqueued = await anpr.captureAndProcessFromDataUrl(camera.id, captured.dataUrl, true);
    if (enqueued) {
      toast.success(`ANPR scan triggered for ${camera.cameraId}`, { id: `anpr-${camera.id}` });
    } else {
      toast.info(`Frame processed (motion/duplicate threshold applied)`, {
        id: `anpr-${camera.id}`,
      });
    }
  }

  async function handleFullscreenToggle() {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
        return;
      }
      if (typeof el.requestFullscreen === "function") {
        await el.requestFullscreen();
        return;
      }
    } catch {
      // Fallback to modal fullscreen below
    }
    setIsExpandedModal((prev) => !prev);
  }

  function handleRefreshStream() {
    setLocalRefreshNonce((n) => n + 1);
    playerRef.current?.forceReconnect();
  }

  const tileBody = (
    <div
      ref={containerRef}
      data-testid={`camera-tile-${slotIndex}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-border/80 bg-card"
    >
      {/* Video Viewport */}
      <div
        className={`relative aspect-video overflow-hidden bg-muted ${
          zoom > 1 ? (isDragging ? "cursor-grabbing" : "cursor-grab") : ""
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onDoubleClick={resetZoom}
      >
        <CameraStreamPlayer
          ref={playerRef}
          camera={camera}
          gatewayConfig={gatewayConfig}
          uploadedBlobUrls={uploadedBlobUrls}
          faultMode={faultMode}
          muted={muted}
          zoom={zoom}
          pan={pan}
          refreshNonce={globalRefreshNonce + localRefreshNonce}
          onTelemetry={(report) => reportStreamTelemetry(camera.id, report)}
        />

        {/* Top HUD Strip */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2">
          {/* A solid backing keeps the labels readable on any picture. */}
          <div className="flex flex-wrap items-center gap-1.5 [&>span]:bg-background/90">
            <CameraStatusBadge status={status} enabled={camera.enabled} compact={compact} />
            <StreamProtocolBadge
              streamType={camera.streamType}
              {...(camera.gatewayProtocol ? { gatewayProtocol: camera.gatewayProtocol } : {})}
            />
            <span
              className={`inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                isRecording
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-400"
                  : "border-border/60 bg-background/85 text-muted-foreground"
              }`}
            >
              <Circle
                className={`size-2 ${isRecording ? "animate-pulse fill-rose-500 text-rose-700 dark:text-rose-400" : "fill-muted-foreground/40 text-muted-foreground"}`}
                aria-hidden="true"
              />
              {isRecording ? "REC" : "IDLE"}
            </span>
            {zoom > 1 && (
              <span className="rounded-sm border border-primary/40 bg-background/90 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-primary">
                {zoom.toFixed(1)}× ZOOM
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {camera.enabled && status === "ONLINE" && health && !compact && (
              <span className="hidden rounded-sm border border-border/60 bg-background/85 px-1.5 py-0.5 font-mono text-[9px] tabular-nums text-foreground sm:inline">
                {health.currentFps} FPS · {health.latencyMs}ms
              </span>
            )}
            <span className="rounded-sm bg-background/85 px-1.5 py-0.5 font-mono text-[9px] tabular-nums text-foreground">
              {clock || "--:--:--"}
            </span>
          </div>
        </div>

        {/* Bottom HUD Metadata Strip: Camera Name, Gate Name, Vehicle Count & Camera ID */}
        <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-end justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="max-w-44 truncate rounded-sm border border-border/60 bg-background/88 px-1.5 py-0.5 text-[10px] font-medium text-foreground">
              {camera.name}
            </span>
            {onSelectGate ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectGate(camera);
                }}
                className="pointer-events-auto rounded-sm border border-primary/30 bg-background/88 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-primary hover:bg-primary/15"
                title={`Open Gate Detail for ${camera.zone}`}
              >
                {camera.zone}
              </button>
            ) : (
              <span className="rounded-sm border border-border/60 bg-background/88 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground">
                {camera.zone}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-sm border border-border/60 bg-background/88 px-1.5 py-0.5 font-mono text-[9px] tabular-nums text-foreground">
              <Car className="size-2.5 text-primary" aria-hidden="true" />
              {vehicleCount}
            </span>
          </div>

          <div className="shrink-0 rounded-sm border border-border/60 bg-background/85 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-foreground">
            {camera.cameraId}
          </div>
        </div>

        {/* Toggleable Camera Information HUD */}
        {showInfo && (
          <div
            role="region"
            aria-label={`Camera information for ${camera.cameraId}`}
            className="absolute inset-x-2 bottom-2 top-10 z-10 overflow-y-auto rounded-md border border-border/90 bg-background/92 p-3 text-[11px] backdrop-blur-sm"
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-1.5">
              <span className="font-mono font-semibold text-primary">
                {camera.cameraId} · {camera.name}
              </span>
              {onInspectDetails && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-6 px-2 text-[10px]"
                  onClick={() => onInspectDetails(camera)}
                >
                  Full details
                </Button>
              )}
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
              <div>
                <dt className="text-muted-foreground">Zone / Location</dt>
                <dd className="truncate text-foreground">
                  {camera.zone} · {camera.location}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">IP Address</dt>
                <dd className="font-mono text-foreground">{camera.ipAddress}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Protocol</dt>
                <dd className="text-foreground">{STREAM_TYPE_LABELS[camera.streamType]}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Resolution / Dir</dt>
                <dd className="font-mono text-foreground">
                  {camera.resolution} · {camera.direction}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Live FPS / Latency</dt>
                <dd className="font-mono text-foreground">
                  {health?.currentFps ?? 0}/{camera.fps} FPS · {health?.latencyMs ?? 0}ms
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Uptime / Heartbeat</dt>
                <dd className="font-mono text-foreground">
                  {health?.uptimePercent ?? 0}% ·{" "}
                  {formatRelativeHeartbeat(health?.lastHeartbeat ?? camera.lastHeartbeat)}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </div>

      {/* Camera Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/80 bg-ops-panel/70 px-2.5 py-2">
        <div className="min-w-0 flex-1">
          <Select value={camera.id} onValueChange={onSelectCamera}>
            <SelectTrigger
              aria-label={`Select camera for slot ${slotIndex + 1}`}
              className="h-7 max-w-48 border-border/70 bg-card px-2 text-[11px]"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {allCameras.map((option) => (
                <SelectItem key={option.id} value={option.id} className="text-xs">
                  {option.cameraId} · {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            title="Zoom out"
            aria-label={`Zoom out ${camera.cameraId}`}
            disabled={zoom <= 1}
            onClick={() => adjustZoom(-0.5)}
          >
            <ZoomOut className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            title="Zoom in"
            aria-label={`Zoom in ${camera.cameraId}`}
            disabled={zoom >= 4}
            onClick={() => adjustZoom(0.5)}
          >
            <ZoomIn className="size-3.5" aria-hidden="true" />
          </Button>
          {zoom > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7"
              title="Reset zoom"
              aria-label={`Reset zoom ${camera.cameraId}`}
              onClick={resetZoom}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            title="Capture snapshot"
            aria-label={`Capture snapshot from ${camera.cameraId}`}
            onClick={handleSnapshot}
          >
            <Camera className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            title="Scan vehicle & plate with ANPR"
            aria-label={`Run ANPR on ${camera.cameraId}`}
            onClick={handleScanAnpr}
          >
            <ScanLine className="size-3.5 text-primary" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            title={muted ? "Unmute audio" : "Mute audio"}
            aria-label={muted ? `Unmute ${camera.cameraId}` : `Mute ${camera.cameraId}`}
            aria-pressed={!muted}
            onClick={() => setMuted((m) => !m)}
          >
            {muted ? (
              <VolumeX className="size-3.5 text-muted-foreground" aria-hidden="true" />
            ) : (
              <Volume2 className="size-3.5 text-primary" aria-hidden="true" />
            )}
          </Button>
          <Button
            type="button"
            variant={isRecording ? "secondary" : "ghost"}
            size="icon"
            className="size-7"
            title={isRecording ? "Stop recording" : "Start recording"}
            aria-label={`Toggle recording for ${camera.cameraId}`}
            aria-pressed={isRecording}
            onClick={handleToggleRecording}
          >
            <Circle
              className={`size-3 ${isRecording ? "fill-rose-500 text-rose-700 dark:text-rose-400" : "text-muted-foreground"}`}
              aria-hidden="true"
            />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            title="Refresh stream"
            aria-label={`Refresh stream for ${camera.cameraId}`}
            onClick={handleRefreshStream}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant={showInfo ? "secondary" : "ghost"}
            size="icon"
            className="size-7"
            title="Camera information"
            aria-label={`Toggle camera information for ${camera.cameraId}`}
            aria-pressed={showInfo}
            onClick={() => setShowInfo((v) => !v)}
          >
            <Info className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7"
            title="Fullscreen"
            aria-label={`Fullscreen ${camera.cameraId}`}
            onClick={() => void handleFullscreenToggle()}
          >
            {isExpandedModal ? (
              <Minimize2 className="size-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="size-3.5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {tileBody}
      <Dialog open={isExpandedModal} onOpenChange={setIsExpandedModal}>
        <DialogContent className="max-w-5xl border-border bg-card p-4 text-foreground">
          <DialogHeader>
            <DialogTitle className="font-mono text-sm">
              {camera.cameraId} · {camera.name} (Expanded View)
            </DialogTitle>
            <DialogDescription className="text-xs">
              {camera.zone} · {camera.location} · {camera.resolution} @ {camera.fps} FPS
            </DialogDescription>
          </DialogHeader>
          <div className="aspect-video overflow-hidden rounded-md border border-border">
            <CameraStreamPlayer
              camera={camera}
              gatewayConfig={gatewayConfig}
              uploadedBlobUrls={uploadedBlobUrls}
              faultMode={faultMode}
              muted={muted}
              zoom={zoom}
              pan={pan}
              refreshNonce={globalRefreshNonce + localRefreshNonce}
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

interface MultiCameraWallProps {
  clock: string;
  compactHeader?: boolean;
  cameraScope?: CameraScope;
  onAddCamera?: (() => void) | undefined;
  onInspectCamera?: ((camera: CameraRecord) => void) | undefined;
  onSelectGate?: ((camera: CameraRecord) => void) | undefined;
  onOpenMobileCapture?: (() => void) | undefined;
}

export function MultiCameraWall({
  clock,
  compactHeader = false,
  cameraScope = null,
  onAddCamera,
  onInspectCamera,
  onSelectGate,
  onOpenMobileCapture,
}: MultiCameraWallProps) {
  const {
    cameras: allCameras,
    zones: allZones,
    snapshots,
    gridLayout,
    slotAssignments,
    setGridLayout,
    setSlotCamera,
    healthById,
  } = useCameraPlatform();
  const cameras = useMemo(
    () => allCameras.filter((c) => inScope(cameraScope, c.cameraId)),
    [allCameras, cameraScope],
  );
  const zones = cameraScope ? [...new Set(cameras.map((c) => c.zone))] : allZones;

  const [zoneFilter, setZoneFilter] = useState<string>("ALL");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | CameraSourceCategory>("ALL");
  const [page, setPage] = useState(0);
  const [globalRefreshNonce, setGlobalRefreshNonce] = useState(0);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [isFocusedMode, setIsFocusedMode] = useState(false);
  const [focusedCameraIndex, setFocusedCameraIndex] = useState(0);
  const [isWallFullscreen, setIsWallFullscreen] = useState(false);

  const activeMobileStreams = listActiveMobileStreamIds();
  const enabled = cameras.filter((c) => c.enabled);
  const { online } = countOnlineCameras(enabled, healthById);
  const isOnline = (c: CameraRecord) => countOnlineCameras([c], healthById).online > 0;

  const filteredCameras = useMemo(() => {
    return cameras.filter((c) => {
      const zoneOk = zoneFilter === "ALL" || c.zone === zoneFilter;
      const sourceOk = matchesSourceCategory(c, sourceFilter);
      return zoneOk && sourceOk;
    });
  }, [cameras, zoneFilter, sourceFilter]);

  const slotCount = GRID_SLOT_COUNTS[gridLayout];
  const totalPages = Math.max(1, Math.ceil(filteredCameras.length / slotCount));
  const safePage = Math.min(page, totalPages - 1);

  const slots = useMemo(() => {
    const start = safePage * slotCount;
    const result: Array<{ slotIndex: number; camera: CameraRecord | null }> = [];
    for (let i = 0; i < slotCount; i++) {
      const globalSlot = start + i;
      const explicitId = slotAssignments[globalSlot];
      const explicitCam = explicitId
        ? (filteredCameras.find((c) => c.id === explicitId) ?? null)
        : null;
      const defaultCam = filteredCameras[globalSlot] ?? null;
      result.push({
        slotIndex: globalSlot,
        camera: explicitCam ?? defaultCam,
      });
    }
    return result;
  }, [filteredCameras, safePage, slotAssignments, slotCount]);

  function handleChangeLayout(next: GridLayout) {
    setGridLayout(next);
    setPage(0);
  }

  return (
    <section
      id="camera-wall"
      data-fullscreen-wall={isWallFullscreen ? "true" : "false"}
      className={
        isWallFullscreen
          ? "fixed inset-0 z-50 space-y-3 overflow-y-auto bg-background p-4 sm:p-6"
          : "scroll-mt-24 space-y-3"
      }
      aria-label="Multi-camera monitoring wall"
    >
      {!isWallFullscreen && !compactHeader && cameras.length > 0 && (
        <StatRow
          label="Camera figures"
          stats={[
            {
              label: "Cameras",
              details: () => cameraTable(cameras, healthById),
              value: cameras.length,
              icon: Camera,
              tone: "navy",
            },
            {
              label: "Online",
              details: () => cameraTable(enabled.filter(isOnline), healthById),
              value: online,
              icon: Wifi,
              tone: "success",
            },
            {
              label: "Offline",
              details: () =>
                cameraTable(
                  enabled.filter((c) => !isOnline(c)),
                  healthById,
                ),
              value: enabled.length - online,
              note: "or with a fault",
              icon: WifiOff,
              alert: enabled.length > online,
            },
            {
              label: "Phones sending",
              details: () =>
                cameraTable(
                  cameras.filter((c) => activeMobileStreams.includes(c.id)),
                  healthById,
                ),
              value: activeMobileStreams.length,
              note: "live video now",
              icon: Smartphone,
              tone: "info",
            },
          ]}
        />
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {compactHeader ? (
              <h2 className="text-sm font-semibold text-foreground">Live Camera Wall</h2>
            ) : (
              <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
                Live Monitoring Center
              </h1>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-sm bg-secondary px-2 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
              <span className="size-1.5 rounded-full bg-ops-positive" />
              {clock || "--:--:--"}
            </span>
            <span className="rounded-sm border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-primary">
              {GRID_CAMERA_COUNT_LABEL[gridLayout]}
            </span>
            {activeMobileStreams.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-sm border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                <Smartphone className="size-3" aria-hidden="true" />
                {activeMobileStreams.length} Live Phone Stream
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {filteredCameras.length} camera{filteredCameras.length === 1 ? "" : "s"} shown
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Zone Filter */}
          <Select
            value={zoneFilter}
            onValueChange={(v) => {
              setZoneFilter(v);
              setPage(0);
            }}
          >
            <SelectTrigger aria-label="Filter wall by zone" className="h-8 w-36 bg-card text-xs">
              <SelectValue placeholder="All zones" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">
                All zones
              </SelectItem>
              {zones.map((z) => (
                <SelectItem key={z} value={z} className="text-xs">
                  {z}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Grid Selector: 1x1, 2x2, 3x3, 4x4 */}
          <div
            className="flex items-center rounded-md border border-border/80 bg-card p-0.5"
            role="group"
            aria-label="Camera grid layout"
          >
            {GRID_OPTIONS.map((option) => (
              <Button
                key={option}
                type="button"
                variant={gridLayout === option ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={gridLayout === option}
                title={GRID_CAMERA_COUNT_LABEL[option]}
                onClick={() => handleChangeLayout(option)}
                className="h-7 px-2 font-mono text-[11px]"
              >
                {option}
              </Button>
            ))}
          </div>

          {/* Pagination if needed */}
          {totalPages > 1 && (
            <div className="flex items-center gap-1 rounded-md border border-border/80 bg-card px-1 py-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-6"
                disabled={safePage === 0}
                aria-label="Previous camera wall page"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
              >
                <ChevronLeft className="size-3.5" aria-hidden="true" />
              </Button>
              <span className="px-1 font-mono text-[10px] text-muted-foreground">
                {safePage + 1}/{totalPages}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-6"
                disabled={safePage >= totalPages - 1}
                aria-label="Next camera wall page"
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              >
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => setGlobalRefreshNonce((n) => n + 1)}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Refresh all</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => setIsGalleryOpen(true)}
          >
            <ImageIcon className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Snapshots</span>
            {snapshots.length > 0 && (
              <span className="rounded-sm bg-primary/15 px-1 font-mono text-[10px] text-primary">
                {snapshots.length}
              </span>
            )}
          </Button>

          <Button
            type="button"
            variant={isFocusedMode ? "secondary" : "outline"}
            size="sm"
            className="h-8 text-xs gap-1.5"
            onClick={() => setIsFocusedMode((prev) => !prev)}
            title="Toggle single-camera focused mode for mobile or detailed inspection"
          >
            <Smartphone className="size-3.5 text-primary" aria-hidden="true" />
            <span>{isFocusedMode ? "Grid Mode" : "Focused View"}</span>
          </Button>

          <Button
            type="button"
            variant={isWallFullscreen ? "secondary" : "outline"}
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => setIsWallFullscreen((prev) => !prev)}
          >
            {isWallFullscreen ? (
              <Minimize2 className="size-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="size-3.5" aria-hidden="true" />
            )}
            <span>{isWallFullscreen ? "Exit Full Wall" : "Full Screen Wall"}</span>
          </Button>

          {onOpenMobileCapture && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 border-emerald-600/35 text-xs text-emerald-700 hover:bg-emerald-500/10 dark:border-emerald-500/40 dark:text-emerald-400"
              onClick={onOpenMobileCapture}
            >
              <Smartphone className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Phone Stream</span>
            </Button>
          )}
        </div>
      </div>

      {/* Stream Source Category Filter Bar (horizontally scrollable on mobile) */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto rounded-lg border border-border/70 bg-ops-panel/70 p-2 sm:flex-wrap sm:overflow-visible"
        role="group"
        aria-label="Filter monitoring wall by stream source"
      >
        <button
          type="button"
          onClick={() => {
            setSourceFilter("ALL");
            setPage(0);
          }}
          className={`shrink-0 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
            sourceFilter === "ALL"
              ? "bg-primary text-primary-foreground"
              : "border border-border/70 bg-card text-muted-foreground hover:text-foreground"
          }`}
        >
          All Sources ({cameras.length})
        </button>
        {SOURCE_FILTER_OPTIONS.map((src) => {
          const count = cameras.filter((c) => matchesSourceCategory(c, src)).length;
          return (
            <button
              key={src}
              type="button"
              onClick={() => {
                setSourceFilter(src);
                setPage(0);
              }}
              className={`shrink-0 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                sourceFilter === src
                  ? "bg-primary text-primary-foreground"
                  : "border border-border/70 bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {src} ({count})
            </button>
          );
        })}
      </div>

      {/* Main View: Single-Camera Focused Mode or Multi-Camera Grid */}
      {isFocusedMode ? (
        <div className="space-y-3" data-testid="focused-camera-view">
          {/* Focused Mode Navigation Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-card p-2 sm:p-3">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-3 gap-1 min-w-[44px]"
                disabled={filteredCameras.length <= 1}
                onClick={() =>
                  setFocusedCameraIndex((idx) => (idx <= 0 ? filteredCameras.length - 1 : idx - 1))
                }
              >
                <ChevronLeft className="size-4" />
                <span className="hidden sm:inline text-xs">Prev</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 px-3 gap-1 min-w-[44px]"
                disabled={filteredCameras.length <= 1}
                onClick={() =>
                  setFocusedCameraIndex((idx) => (idx >= filteredCameras.length - 1 ? 0 : idx + 1))
                }
              >
                <span className="hidden sm:inline text-xs">Next</span>
                <ChevronRight className="size-4" />
              </Button>
              <span className="font-mono text-xs font-semibold text-foreground px-1">
                Camera {Math.min(focusedCameraIndex + 1, filteredCameras.length)} of{" "}
                {filteredCameras.length}
              </span>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Select
                value={filteredCameras[focusedCameraIndex]?.id ?? ""}
                onValueChange={(val) => {
                  const idx = filteredCameras.findIndex((c) => c.id === val);
                  if (idx >= 0) setFocusedCameraIndex(idx);
                }}
              >
                <SelectTrigger
                  aria-label="Select camera feed"
                  className="h-9 w-full sm:w-64 bg-card text-xs"
                >
                  <SelectValue placeholder="Switch camera..." />
                </SelectTrigger>
                <SelectContent>
                  {filteredCameras.map((cam, idx) => (
                    <SelectItem key={cam.id} value={cam.id} className="text-xs">
                      #{idx + 1} · {cam.cameraId} · {cam.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Quick camera switch pills */}
          {filteredCameras.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
              {filteredCameras.map((cam, idx) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => setFocusedCameraIndex(idx)}
                  className={`shrink-0 rounded-full px-3 py-1 font-mono text-[11px] transition-all ${
                    idx === focusedCameraIndex
                      ? "bg-primary text-primary-foreground font-bold shadow-sm"
                      : "border border-border/80 bg-card/80 text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`}
                >
                  {cam.cameraId}
                </button>
              ))}
            </div>
          )}

          {/* Single Camera Focused Tile */}
          {filteredCameras.length > 0 && filteredCameras[focusedCameraIndex] ? (
            <CameraMonitorTile
              key={`focused-${filteredCameras[focusedCameraIndex].id}`}
              slotIndex={focusedCameraIndex}
              camera={filteredCameras[focusedCameraIndex]}
              allCameras={cameras}
              clock={clock}
              compact={false}
              globalRefreshNonce={globalRefreshNonce}
              onSelectCamera={(camId) => {
                const idx = filteredCameras.findIndex((c) => c.id === camId);
                if (idx >= 0) setFocusedCameraIndex(idx);
              }}
              {...(onInspectCamera ? { onInspectDetails: onInspectCamera } : {})}
              {...(onSelectGate ? { onSelectGate } : {})}
            />
          ) : (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              No cameras available in selected zone.
            </div>
          )}
        </div>
      ) : (
        /* Multi-Camera Grid */
        <div
          data-testid="multi-camera-grid"
          data-grid-layout={gridLayout}
          className={`grid gap-3 ${GRID_CLASS_BY_LAYOUT[gridLayout]}`}
        >
          {slots.map(({ slotIndex, camera }) =>
            camera ? (
              <CameraMonitorTile
                key={`${slotIndex}-${camera.id}`}
                slotIndex={slotIndex}
                camera={camera}
                allCameras={cameras}
                clock={clock}
                compact={gridLayout === "3x3" || gridLayout === "4x4"}
                globalRefreshNonce={globalRefreshNonce}
                onSelectCamera={(camId) => setSlotCamera(slotIndex, camId)}
                {...(onInspectCamera ? { onInspectDetails: onInspectCamera } : {})}
                {...(onSelectGate ? { onSelectGate } : {})}
              />
            ) : (
              <div
                key={`empty-slot-${slotIndex}`}
                className="flex aspect-video flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border/80 bg-ops-panel/50 p-4 text-center"
              >
                <p className="font-mono text-[10px] uppercase text-muted-foreground">
                  Slot {String(slotIndex + 1).padStart(2, "0")} · Unassigned
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {cameras.length > 0 && (
                    <Select onValueChange={(camId) => setSlotCamera(slotIndex, camId)}>
                      <SelectTrigger
                        aria-label={`Assign camera to slot ${slotIndex + 1}`}
                        className="h-7 w-40 bg-card text-[11px]"
                      >
                        <SelectValue placeholder="Assign camera…" />
                      </SelectTrigger>
                      <SelectContent>
                        {cameras.map((cam) => (
                          <SelectItem key={cam.id} value={cam.id} className="text-xs">
                            {cam.cameraId} · {cam.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {onAddCamera && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px]"
                      onClick={onAddCamera}
                    >
                      <Plus className="size-3" aria-hidden="true" />
                      Add
                    </Button>
                  )}
                </div>
              </div>
            ),
          )}
        </div>
      )}

      {/* Snapshot Gallery Dialog */}
      <Dialog open={isGalleryOpen} onOpenChange={setIsGalleryOpen}>
        <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto border-border bg-card text-foreground">
          <DialogHeader>
            <DialogTitle className="text-base">Captured Snapshots</DialogTitle>
            <DialogDescription className="text-xs">
              Session forensic snapshots captured from live video tiles.
            </DialogDescription>
          </DialogHeader>

          {snapshots.length === 0 ? (
            <div className="rounded-md border border-dashed border-border/80 bg-ops-panel py-12 text-center text-xs text-muted-foreground">
              Click the camera snapshot icon on any live feed to capture a frame.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {snapshots.map((snap) => (
                <article
                  key={snap.id}
                  className="overflow-hidden rounded-md border border-border/80 bg-ops-panel"
                >
                  <img
                    src={snap.dataUrl}
                    alt={`Snapshot from ${snap.cameraId} at ${snap.capturedAt}`}
                    className="aspect-video w-full object-cover"
                  />
                  <div className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
                    <div>
                      <p className="font-mono font-semibold text-foreground">
                        {snap.cameraId} · {snap.cameraName}
                      </p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {snap.resolution} · {snap.capturedAt.slice(11, 19)} UTC
                      </p>
                    </div>
                    <a
                      href={snap.dataUrl}
                      download={`${snap.cameraId}_${snap.capturedAt.slice(0, 19).replace(/[:T]/g, "-")}.png`}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card px-2 text-[10px] text-foreground hover:bg-secondary"
                    >
                      <Download className="size-3" aria-hidden="true" />
                      PNG
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
