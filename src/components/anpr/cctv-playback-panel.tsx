import {
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  FastForward,
  Film,
  HardDrive,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  ScanLine,
  Sliders,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useANPR } from "@/lib/anpr/anpr-context";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import type { RecordedVideoSegment, TimelineDetectionMarker } from "@/lib/anpr/analytics-types";
import {
  buildTimelineMarkersForSegment,
  calculatePlaybackSeekSeconds,
  createDefaultRecordedSegments,
  findSegmentForTime,
  formatPlaybackTime,
} from "@/lib/anpr/playback-engine";
import { useRegistry } from "@/lib/anpr/registry-context";
import type { CameraRecord } from "@/lib/anpr/types";

export function CCTVPlaybackPanel() {
  const { cameras } = useCameraPlatform();
  const { detections: liveDetections } = useANPR();
  const { visits } = useRegistry();

  const [selectedCameraId, setSelectedCameraId] = useState<string>(
    cameras[0]?.cameraId || "CAM-01",
  );
  const [selectedDate, setSelectedDate] = useState<string>(
    new Date().toISOString().slice(0, 10),
  );
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(3600);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [activeDetectionToast, setActiveDetectionToast] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Generate NVR recorded segments for the selected date
  const allRecordedSegments = useMemo(
    () => createDefaultRecordedSegments(cameras, selectedDate),
    [cameras, selectedDate],
  );

  // Filter segments for the currently active camera
  const cameraSegments = useMemo(
    () => allRecordedSegments.filter((seg) => seg.cameraId === selectedCameraId),
    [allRecordedSegments, selectedCameraId],
  );

  const [activeSegmentIndex, setActiveSegmentIndex] = useState<number>(0);
  const activeSegment: RecordedVideoSegment | null = cameraSegments[activeSegmentIndex] ?? cameraSegments[0] ?? null;

  const activeCamera = useMemo(
    () => cameras.find((c) => c.cameraId === selectedCameraId || c.id === selectedCameraId) ?? cameras[0],
    [cameras, selectedCameraId],
  );

  // Timeline markers derived from real detections and visits
  const markers: TimelineDetectionMarker[] = useMemo(() => {
    if (!activeSegment) return [];
    return buildTimelineMarkersForSegment(liveDetections, activeSegment);
  }, [liveDetections, activeSegment]);

  // Sync playback speed to HTML5 video element
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  // Video time update handler
  function handleTimeUpdate() {
    if (videoRef.current) {
      const cur = videoRef.current.currentTime;
      setCurrentTime(cur);

      // Check if current playhead is within 10 seconds of any detection event
      const nearbyMarker = markers.find((m) => Math.abs(m.timeOffsetSeconds - cur) < 8);
      if (nearbyMarker) {
        setActiveDetectionToast(
          `Detected ${nearbyMarker.plateNumber} (${nearbyMarker.vehicleType}) · ${nearbyMarker.confidence}% confidence`,
        );
      } else {
        setActiveDetectionToast(null);
      }
    }
  }

  function handleLoadedMetadata() {
    if (videoRef.current) {
      setDuration(videoRef.current.duration || 3600);
    }
  }

  function togglePlay() {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play();
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  }

  function handleSeek(targetSeconds: number) {
    if (!videoRef.current) return;
    const clamped = Math.max(0, Math.min(duration, targetSeconds));
    videoRef.current.currentTime = clamped;
    setCurrentTime(clamped);
  }

  function handleJumpRelative(deltaSeconds: number) {
    if (!videoRef.current) return;
    handleSeek(videoRef.current.currentTime + deltaSeconds);
  }

  function handleFrameStep(frames: number) {
    if (!videoRef.current) return;
    const fps = activeCamera?.fps || 30;
    const delta = frames * (1 / fps);
    handleSeek(videoRef.current.currentTime + delta);
  }

  /**
   * Jump to Detection Event: Opens recorded video segment and seeks to 10 seconds before event.
   */
  function handleJumpToDetection(det: DetectionRecord) {
    // 1. Locate the recorded segment encompassing the detection timestamp
    const targetIso = det.detectionTimestamp;
    const foundSegment = findSegmentForTime(allRecordedSegments, det.cameraId, targetIso);

    if (foundSegment) {
      const segIdx = cameraSegments.findIndex((s) => s.id === foundSegment.id);
      if (segIdx >= 0 && segIdx !== activeSegmentIndex) {
        setActiveSegmentIndex(segIdx);
      }

      // 2. Compute 10-second pre-roll seek target
      const seekTarget = calculatePlaybackSeekSeconds(foundSegment, targetIso, 10);
      handleSeek(seekTarget);
      toast.success(`CCTV Scrub: Jumped to T-10s prior to event`, {
        description: `Plate ${det.plateNumber} at ${new Date(targetIso).toLocaleTimeString()}`,
      });

      if (videoRef.current && videoRef.current.paused) {
        videoRef.current.play();
        setIsPlaying(true);
      }
    } else {
      // Fallback: seek on current segment
      handleSeek(30);
      toast.info(`Playback focused near detection time: ${det.plateNumber}`);
    }
  }

  function toggleFullscreen() {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  }

  // Active wall clock timestamp represented by current video time
  const wallClockTime = useMemo(() => {
    if (!activeSegment) return "--:--:--";
    const startMs = new Date(activeSegment.startTime).getTime();
    const currentMs = startMs + currentTime * 1000;
    return new Date(currentMs).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  }, [activeSegment, currentTime]);

  return (
    <div className="space-y-6">
      {/* Top Header & Filtering */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
              CCTV Historical Playback
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-primary/35 bg-primary/10 px-2 py-1 font-mono text-[9px] font-semibold uppercase text-primary">
              <span className="size-1.5 rounded-full bg-primary animate-pulse" />
              Sample footage
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            Investigate past recorded CCTV video footage, scrub timeline, and inspect ANPR event markers · ±10s pre-roll review
          </p>
        </div>

        {/* Global Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Camera Selector */}
          <div className="flex max-w-full items-center gap-1.5 rounded-md border border-border/80 bg-card px-2.5 py-1 text-xs">
            <Camera className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <select
              id="cctv-camera-select"
              aria-label="Select CCTV Camera"
              value={selectedCameraId}
              onChange={(e) => {
                setSelectedCameraId(e.target.value);
                setActiveSegmentIndex(0);
              }}
              className="min-w-0 flex-1 bg-transparent font-medium text-foreground focus:outline-none cursor-pointer"
            >
              {cameras.map((c) => (
                <option key={c.id} value={c.cameraId} className="bg-popover text-popover-foreground">
                  {c.name} ({c.cameraId}) · {c.direction}
                </option>
              ))}
            </select>
          </div>

          {/* Date Picker */}
          <div className="flex items-center gap-1.5 rounded-md border border-border/80 bg-card px-2.5 py-1 text-xs">
            <Calendar className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <input
              type="date"
              id="cctv-date-picker"
              aria-label="Playback date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent font-mono text-xs text-foreground focus:outline-none cursor-pointer"
            />
          </div>

          <Badge variant="outline" className="h-8 gap-1 border-border/80 font-mono text-[10px] text-muted-foreground">
            <HardDrive className="size-3 text-primary" aria-hidden="true" />
            {activeSegment?.storageBackend === "local_test_clip" ? "Local Clip" : "Sample clip"}
          </Badge>
        </div>
      </div>

      {/* Main Viewport & Video Player Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Left Column: Player Viewport + Timeline Scrubbing */}
        <div className="space-y-3">
          <div
            ref={containerRef}
            className="group relative aspect-video w-full overflow-hidden rounded-lg border border-border/80 bg-black shadow-2xl"
          >
            {/* HTML5 Video Element */}
            {activeSegment ? (
              <video
                ref={videoRef}
                src={activeSegment.videoUrl}
                playsInline
                muted={isMuted}
                onTimeUpdate={handleTimeUpdate}
                onLoadedMetadata={handleLoadedMetadata}
                onEnded={() => setIsPlaying(false)}
                style={{ transform: `scale(${zoomLevel})` }}
                className="size-full object-contain transition-transform duration-200"
              />
            ) : (
              <div className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground">
                <Film className="size-8 opacity-40" />
                <p className="text-xs">No recorded video segment found for selected date and camera.</p>
              </div>
            )}

            {/* Top HUD Overlay */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between bg-gradient-to-b from-black/80 via-black/40 to-transparent p-4 text-white">
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold tracking-wide">
                    {activeCamera?.name || "CCTV Camera"}
                  </span>
                  <span className="rounded bg-black/60 px-1.5 py-0.5 font-mono text-[9px] uppercase text-primary border border-primary/40">
                    REC PLAYBACK
                  </span>
                </div>
                <p className="font-mono text-[10px] text-neutral-300">
                  Channel: {activeSegment?.nvrChannelId || "CH-01"} · {activeCamera?.location}
                </p>
              </div>

              <div className="text-right">
                <p className="font-mono text-sm font-semibold tabular-nums text-white">
                  {wallClockTime}
                </p>
                <p className="font-mono text-[9px] text-neutral-400">
                  {selectedDate} · {activeSegment?.fps || 30} FPS · {playbackSpeed}x Speed
                </p>
              </div>
            </div>

            {/* In-Frame Detection Alert Pill */}
            {activeDetectionToast && (
              <div className="pointer-events-none absolute bottom-16 left-4 z-20 flex items-center gap-2 rounded-md border border-ops-positive/50 bg-black/85 px-3 py-1.5 shadow-lg backdrop-blur">
                <ScanLine className="size-4 text-ops-positive animate-pulse" />
                <span className="font-mono text-xs font-semibold text-ops-positive">
                  {activeDetectionToast}
                </span>
              </div>
            )}

            {/* Digital Zoom Watermark */}
            {zoomLevel > 1 && (
              <div className="pointer-events-none absolute right-4 bottom-16 rounded bg-black/60 px-2 py-0.5 font-mono text-[10px] text-white">
                Zoom {zoomLevel}x
              </div>
            )}

            {/* Bottom Floating Quick Control Bar */}
            <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-y-1 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-3 text-white transition-opacity duration-200">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={togglePlay}
                  className="size-8 text-white hover:bg-white/20"
                  aria-label={isPlaying ? "Pause" : "Play"}
                >
                  {isPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleJumpRelative(-10)}
                  className="size-8 text-white hover:bg-white/20"
                  aria-label="Skip -10s"
                  title="Skip back 10 seconds"
                >
                  <RotateCcw className="size-3.5" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => handleJumpRelative(10)}
                  className="size-8 text-white hover:bg-white/20"
                  aria-label="Skip +10s"
                  title="Skip forward 10 seconds"
                >
                  <RotateCw className="size-3.5" />
                </Button>

                <div className="flex items-center gap-1 font-mono text-xs tabular-nums text-neutral-300">
                  <span>{formatPlaybackTime(currentTime)}</span>
                  <span>/</span>
                  <span>{formatPlaybackTime(duration)}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Frame Step */}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleFrameStep(-1)}
                  className="h-7 px-1.5 text-[10px] text-white hover:bg-white/20"
                  title="Step 1 frame backward"
                >
                  -1F
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleFrameStep(1)}
                  className="h-7 px-1.5 text-[10px] text-white hover:bg-white/20"
                  title="Step 1 frame forward"
                >
                  +1F
                </Button>

                {/* Speed Controls */}
                <div className="flex items-center rounded border border-white/20 bg-black/40">
                  {[0.5, 1, 2, 4, 8].map((speed) => (
                    <button
                      key={speed}
                      type="button"
                      onClick={() => setPlaybackSpeed(speed)}
                      className={`px-1.5 py-0.5 font-mono text-[9px] transition-colors ${
                        playbackSpeed === speed
                          ? "bg-primary font-bold text-primary-foreground"
                          : "text-neutral-300 hover:text-white"
                      }`}
                    >
                      {speed}x
                    </button>
                  ))}
                </div>

                {/* Digital Zoom */}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setZoomLevel((z) => (z >= 3 ? 1 : z + 0.5))}
                  className="size-8 text-white hover:bg-white/20"
                  aria-label="Toggle digital zoom"
                  title={`Zoom: ${zoomLevel}x`}
                >
                  <ZoomIn className="size-3.5" />
                </Button>

                {/* Audio */}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setIsMuted((m) => !m)}
                  className="size-8 text-white hover:bg-white/20"
                  aria-label={isMuted ? "Unmute" : "Mute"}
                >
                  {isMuted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
                </Button>

                {/* Fullscreen */}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={toggleFullscreen}
                  className="size-8 text-white hover:bg-white/20"
                  aria-label="Fullscreen"
                >
                  {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
                </Button>
              </div>
            </div>
          </div>

          {/* Interactive Timeline Scrubbing Bar */}
          <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <Clock className="size-3.5 text-primary" aria-hidden="true" />
                <span className="font-semibold text-foreground">Timeline Scrubbing</span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  Segment: {activeSegment?.startTime.slice(11, 16)} - {activeSegment?.endTime.slice(11, 16)}
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[10px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-ops-positive" />
                  Recorded Block
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-primary" />
                  ANPR Event
                </span>
              </div>
            </div>

            {/* Multi-Hour Segment Navigator */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[11px]">
              {cameraSegments.map((seg, idx) => (
                <button
                  key={seg.id}
                  type="button"
                  onClick={() => {
                    setActiveSegmentIndex(idx);
                    handleSeek(0);
                  }}
                  className={`flex shrink-0 items-center gap-1 rounded border px-2.5 py-1 font-mono transition-colors ${
                    activeSegmentIndex === idx
                      ? "border-primary bg-primary/10 text-primary font-bold"
                      : "border-border/60 bg-ops-panel text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span className="size-1.5 rounded-full bg-ops-positive" />
                  {seg.startTime.slice(11, 16)} - {seg.endTime.slice(11, 16)}
                </button>
              ))}
            </div>

            {/* High-Resolution Timeline Bar with Detection Marker Pins */}
            <div className="relative pt-2 pb-4">
              {/* Seek Slider Track */}
              <input
                type="range"
                min={0}
                max={duration || 3600}
                step={0.5}
                value={currentTime}
                onChange={(e) => handleSeek(parseFloat(e.target.value))}
                aria-label="Timeline seek"
                className="w-full accent-primary cursor-pointer h-2 bg-secondary rounded-lg appearance-none"
              />

              {/* Event Marker Pins Overlay */}
              <div className="relative w-full h-4 mt-1">
                {markers.map((marker) => {
                  const pct = Math.min(100, (marker.timeOffsetSeconds / (duration || 3600)) * 100);
                  return (
                    <button
                      key={marker.id}
                      type="button"
                      onClick={() => handleSeek(Math.max(0, marker.timeOffsetSeconds - 10))}
                      style={{ left: `${pct}%` }}
                      title={`${marker.plateNumber} (${marker.vehicleType}) at ${marker.timestamp.slice(11, 19)}`}
                      className="group absolute -translate-x-1/2 flex flex-col items-center hover:scale-125 transition-transform z-10"
                    >
                      <span className="size-2.5 rounded-full bg-primary ring-2 ring-background border border-primary-foreground shadow" />
                      <span className="hidden group-hover:block absolute top-4 z-30 rounded bg-popover px-1.5 py-0.5 font-mono text-[9px] font-semibold text-popover-foreground whitespace-nowrap shadow-md border border-border">
                        {marker.plateNumber} · -10s Jump
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Timeline Hours Labels */}
              <div className="flex justify-between font-mono text-[9px] text-muted-foreground">
                <span>00:00 (Start)</span>
                <span>15:00</span>
                <span>30:00</span>
                <span>45:00</span>
                <span>60:00 (End)</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Chronological Event Feed for Click-to-Play */}
        <div className="rounded-lg border border-border/80 bg-card flex flex-col h-[640px]">
          <div className="p-4 border-b border-border/70">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-foreground">Camera Event Markers</h3>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  Click any detection to seek footage 10s prior
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                {markers.length} events
              </Badge>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-border/60 p-2">
            {markers.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                <ScanLine className="mx-auto size-6 opacity-40 mb-2" />
                <p>No detection events recorded during this hour segment.</p>
                <p className="text-[10px] mt-1">Select another hour or switch camera.</p>
              </div>
            ) : (
              markers.map((marker) => (
                <article
                  key={marker.id}
                  onClick={() => handleSeek(Math.max(0, marker.timeOffsetSeconds - 10))}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-md hover:bg-ops-panel/80 transition-colors cursor-pointer text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-foreground">
                        {marker.plateNumber}
                      </span>
                      <span className="font-mono text-[9px] px-1 py-0.5 rounded bg-primary/10 text-primary">
                        {marker.confidence}%
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {marker.vehicleColor} {marker.vehicleType} · {marker.timestamp.slice(11, 19)}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-[10px] gap-1 shrink-0"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSeek(Math.max(0, marker.timeOffsetSeconds - 10));
                    }}
                  >
                    <Play className="size-2.5" />
                    -10s
                  </Button>
                </article>
              ))
            )}
          </div>

          <div className="p-3 border-t border-border/70 text-[10px] text-muted-foreground bg-ops-panel/50">
            Automated NVR seek buffers ±10s around verified license plate detections.
          </div>
        </div>
      </div>
    </div>
  );
}
