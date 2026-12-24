import {
  Activity,
  Calendar,
  Compass,
  Edit3,
  ExternalLink,
  Gauge,
  Globe,
  MapPin,
  Network,
  Radio,
  Server,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { formatRelativeHeartbeat, formatUptimeDuration } from "@/lib/anpr/camera-health-engine";
import { resolvePlaybackSource } from "@/lib/anpr/gateway";
import { STREAM_TYPE_LABELS, type CameraRecord, type SimulatedFaultMode } from "@/lib/anpr/types";
import { CameraStatusBadge, StreamProtocolBadge } from "./camera-status-badge";
import { CameraStreamPlayer } from "./camera-stream-player";

interface CameraDetailsDialogProps {
  camera: CameraRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (camera: CameraRecord) => void;
  onAssignZone: (camera: CameraRecord) => void;
  onWatchLive: (camera: CameraRecord) => void;
  readOnly?: boolean;
}

export function CameraDetailsDialog({
  camera,
  open,
  onOpenChange,
  onEdit,
  onAssignZone,
  onWatchLive,
  readOnly = false,
}: CameraDetailsDialogProps) {
  const {
    healthById,
    faultModes,
    gatewayConfig,
    uploadedBlobUrls,
    toggleCameraEnabled,
    setCameraFaultMode,
    reportStreamTelemetry,
  } = useCameraPlatform();

  if (!camera) return null;

  const health = healthById[camera.id];
  const faultMode = faultModes[camera.id] ?? "none";
  const resolved = resolvePlaybackSource(camera, gatewayConfig, uploadedBlobUrls);

  const specRows = [
    { label: "Camera ID", value: camera.cameraId, icon: Radio, mono: true },
    { label: "Building / Zone", value: camera.zone, icon: MapPin, mono: false },
    { label: "Location", value: camera.location, icon: MapPin, mono: false },
    { label: "IP Address", value: camera.ipAddress, icon: Network, mono: true },
    {
      label: "Stream Type",
      value: STREAM_TYPE_LABELS[camera.streamType],
      icon: Server,
      mono: false,
    },
    { label: "Resolution", value: camera.resolution, icon: Gauge, mono: true },
    { label: "Target FPS", value: `${camera.fps} FPS`, icon: Activity, mono: true },
    { label: "Direction", value: camera.direction, icon: Compass, mono: false },
    { label: "Installation Date", value: camera.installationDate, icon: Calendar, mono: true },
    {
      label: "Last Heartbeat",
      value: `${formatRelativeHeartbeat(health?.lastHeartbeat ?? camera.lastHeartbeat)} (${(
        health?.lastHeartbeat ?? camera.lastHeartbeat
      )
        .slice(0, 19)
        .replace("T", " ")})`,
      icon: Globe,
      mono: true,
    },
  ];

  const faultButtons: Array<{ mode: SimulatedFaultMode; label: string }> = [
    { mode: "none", label: "Normal" },
    { mode: "lagging", label: "Simulate Lag" },
    { mode: "offline", label: "Simulate Offline" },
    { mode: "error", label: "Simulate Error" },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto border-border bg-card p-0 text-foreground">
        <DialogHeader className="border-b border-border/80 px-5 py-4 pr-12 text-left sm:px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <DialogTitle className="text-base font-semibold">{camera.name}</DialogTitle>
            <span className="rounded-sm bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-foreground">
              {camera.cameraId}
            </span>
            <CameraStatusBadge status={health?.status ?? camera.status} enabled={camera.enabled} />
            <StreamProtocolBadge
              streamType={camera.streamType}
              {...(camera.gatewayProtocol ? { gatewayProtocol: camera.gatewayProtocol } : {})}
            />
          </div>
          <DialogDescription className="mt-1 text-xs">
            {camera.zone} · {camera.location}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[1.1fr_0.9fr]">
          {/* Left: Live Stream Preview + Diagnostics */}
          <div className="space-y-4">
            <div className="aspect-video overflow-hidden rounded-lg border border-border/80 bg-muted">
              <CameraStreamPlayer
                camera={camera}
                gatewayConfig={gatewayConfig}
                uploadedBlobUrls={uploadedBlobUrls}
                faultMode={faultMode}
                muted={true}
                zoom={1}
                pan={{ x: 0, y: 0 }}
                refreshNonce={0}
                onTelemetry={(report) => reportStreamTelemetry(camera.id, report)}
              />
            </div>

            {/* Live Health Counters */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-md border border-border/80 bg-ops-panel p-2.5">
                <p className="text-[10px] uppercase text-muted-foreground">Live FPS</p>
                <p className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                  {health?.currentFps ?? 0}
                  <span className="text-[10px] text-muted-foreground">/{camera.fps}</span>
                </p>
              </div>
              <div className="rounded-md border border-border/80 bg-ops-panel p-2.5">
                <p className="text-[10px] uppercase text-muted-foreground">Latency</p>
                <p className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                  {health?.latencyMs ?? 0} ms
                </p>
              </div>
              <div className="rounded-md border border-border/80 bg-ops-panel p-2.5">
                <p className="text-[10px] uppercase text-muted-foreground">Uptime</p>
                <p className="mt-1 font-mono text-base font-semibold tabular-nums text-ops-positive">
                  {health ? `${health.uptimePercent}%` : "—"}
                </p>
                <p className="font-mono text-[9px] text-muted-foreground">
                  {health ? formatUptimeDuration(health.uptimeSeconds) : "0m"}
                </p>
              </div>
              <div className="rounded-md border border-border/80 bg-ops-panel p-2.5">
                <p className="text-[10px] uppercase text-muted-foreground">Reconnects</p>
                <p className="mt-1 font-mono text-base font-semibold tabular-nums text-foreground">
                  {health?.reconnectionCount ?? 0}
                </p>
                <p className="font-mono text-[9px] text-muted-foreground">
                  {health?.connectionFailures ?? 0} failures
                </p>
              </div>
            </div>

            {/* Stream Routing Details */}
            <div className="rounded-md border border-border/80 bg-ops-panel p-3 text-xs">
              <p className="font-semibold text-foreground">Stream Routing</p>
              <p className="mt-1 break-all font-mono text-[11px] text-primary">
                {resolved.playbackUrl || camera.streamUrl || "—"}
              </p>
              {camera.rtspSourceUrl && (
                <p className="mt-1.5 break-all font-mono text-[10px] text-muted-foreground">
                  Upstream RTSP (Gateway ingest only): {camera.rtspSourceUrl}
                </p>
              )}
              {resolved.gatewayNote && (
                <p className="mt-1 text-[10px] text-muted-foreground">{resolved.gatewayNote}</p>
              )}
            </div>

            {/* Fault Injection QA Controls */}
            {!readOnly && (
              <div className="rounded-md border border-border/80 bg-ops-panel p-3">
                <p className="text-[11px] font-semibold text-foreground">
                  Health & Failover Testing
                </p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  Test offline alerts, lag detection, and exponential backoff reconnects directly on
                  this camera.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {faultButtons.map((btn) => (
                    <Button
                      key={btn.mode}
                      type="button"
                      size="sm"
                      variant={faultMode === btn.mode ? "default" : "outline"}
                      className="h-7 text-[11px]"
                      onClick={() => setCameraFaultMode(camera.id, btn.mode)}
                    >
                      {btn.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Complete 14-Field Specification */}
          <div className="flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-md border border-border/80 bg-ops-panel px-3.5 py-2.5">
                <div>
                  <p className="text-xs font-medium text-foreground">Operational State</p>
                  <p className="text-[10px] text-muted-foreground">
                    {camera.enabled
                      ? "Camera active in live grid & health checks"
                      : "Camera paused"}
                  </p>
                </div>
                <Switch
                  disabled={readOnly}
                  checked={camera.enabled}
                  onCheckedChange={(checked) => void toggleCameraEnabled(camera.id, checked)}
                  aria-label={`Toggle ${camera.cameraId}`}
                />
              </div>

              <div className="divide-y divide-border/60 rounded-md border border-border/80 bg-ops-panel/60">
                {specRows.map((row) => {
                  const Icon = row.icon;
                  return (
                    <div
                      key={row.label}
                      className="flex items-start justify-between gap-3 px-3.5 py-2"
                    >
                      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Icon className="size-3 shrink-0" aria-hidden="true" />
                        {row.label}
                      </span>
                      <span
                        className={`text-right text-[11px] text-foreground ${
                          row.mono ? "font-mono tabular-nums" : ""
                        }`}
                      >
                        {row.value}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-md border border-border/80 bg-ops-panel/60 p-3">
                <p className="text-[10px] font-semibold uppercase text-muted-foreground">
                  Description
                </p>
                <p className="mt-1 text-xs leading-5 text-foreground">
                  {camera.description || "No description recorded."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-3">
              {!readOnly && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onAssignZone(camera);
                  }}
                >
                  <MapPin className="size-3.5" aria-hidden="true" />
                  Assign Zone
                </Button>
              )}
              {!readOnly && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onEdit(camera);
                  }}
                >
                  <Edit3 className="size-3.5" aria-hidden="true" />
                  Edit Camera
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  onOpenChange(false);
                  onWatchLive(camera);
                }}
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                Open in 1×1 Wall
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
