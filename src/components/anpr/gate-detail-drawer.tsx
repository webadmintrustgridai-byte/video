import { waitText } from "@/lib/anpr/command-center-engine";
import {
  Camera,
  Clock,
  DoorClosed,
  DoorOpen,
  FileVideo2,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useANPR } from "@/lib/anpr/anpr-context";
import type { CommandCenterGateMetric } from "@/lib/anpr/analytics-types";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";
import { CameraStreamPlayer } from "./camera-stream-player";

export function GateDetailDrawer({
  gateMetric,
  open,
  onOpenChange,
  onSelectVehicle,
}: {
  gateMetric: CommandCenterGateMetric | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectVehicle?: ((plateNumber: string) => void) | undefined;
}) {
  const { cameras, gatewayConfig, uploadedBlobUrls, faultModes } = useCameraPlatform();
  const { detections } = useANPR();
  const { visits, securityAlerts, barrierGates, operateGate } = useRegistry();
  const { currentUser, hasPermission } = useAuth();
  const { getMediaForGate } = useVideoEvidence();

  const [showAllVideos, setShowAllVideos] = useState(false);

  const gateContext = useMemo(() => {
    if (!gateMetric) return null;
    const camera = cameras.find((c) => c.cameraId === gateMetric.cameraId) ?? cameras[0] ?? null;
    const barrier =
      barrierGates.find((b) => b.cameraId === gateMetric.cameraId) ??
      barrierGates.find((b) => b.gateId === gateMetric.gateId) ??
      null;

    const waitingDetections = detections.filter(
      (d) =>
        !d.isDuplicateSuppressed &&
        d.cameraId === gateMetric.cameraId &&
        (d.verificationStatus === "manual_verification_required" ||
          d.verificationStatus === "review_recommended"),
    );
    const activeWaitingVisits = visits.filter(
      (v) =>
        v.entryCameraId === gateMetric.cameraId &&
        (v.barrierAction === "HELD" || v.status === "ACTIVE"),
    );

    const waitingPlatesMap = new Map<
      string,
      { plateNumber: string; reason: string; timestamp: string; type: string }
    >();
    for (const d of waitingDetections) {
      waitingPlatesMap.set(d.plateNumber, {
        plateNumber: d.plateNumber,
        reason: d.verificationStatus.replace(/_/g, " "),
        timestamp: d.detectionTimestamp,
        type: d.vehicleType,
      });
    }
    for (const v of activeWaitingVisits) {
      if (!waitingPlatesMap.has(v.plateNumber) && waitingPlatesMap.size < gateMetric.queueLength) {
        waitingPlatesMap.set(v.plateNumber, {
          plateNumber: v.plateNumber,
          reason: v.barrierAction === "HELD" ? "Barrier Held" : "Gate Clearance Queue",
          timestamp: v.entryTimestamp,
          type: v.vehicleType,
        });
      }
    }

    const gateIncidents = securityAlerts.filter(
      (a) => a.cameraId === gateMetric.cameraId || a.cameraName === gateMetric.name,
    );
    const gateMedia = getMediaForGate(gateMetric.cameraId);
    const gateVideos = gateMedia.filter(
      (m) => m.mediaType === "video" || m.mediaType === "live_mobile_stream",
    );

    return {
      camera,
      barrier,
      waitingVehicles: Array.from(waitingPlatesMap.values()),
      gateIncidents,
      gateVideos,
    };
  }, [gateMetric, cameras, barrierGates, detections, visits, securityAlerts, getMediaForGate]);

  if (!open || !gateMetric || !gateContext) return null;

  const canOperateGate = hasPermission("gates:control");
  const { camera, barrier, waitingVehicles, gateIncidents, gateVideos } = gateContext;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-5xl max-h-[92vh] overflow-y-auto border-border bg-card p-5 text-foreground"
        aria-label={`Gate Detail Page for ${gateMetric.gateCode}`}
      >
        <DialogHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="font-mono text-xl font-bold text-foreground">
                  {gateMetric.gateCode} · {gateMetric.name}
                </DialogTitle>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {gateMetric.status} · {gateMetric.cameraId}
                </Badge>
              </div>
              <DialogDescription className="text-xs text-muted-foreground mt-1">
                {gateMetric.zone} · Direction: {gateMetric.direction} · Barrier Mode:{" "}
                {gateMetric.barrierMode} ({gateMetric.barrierState})
              </DialogDescription>
            </div>
            <Button
              type="button"
              size="sm"
              className="gap-1.5 text-xs shrink-0"
              onClick={() => setShowAllVideos((v) => !v)}
            >
              <FileVideo2 className="size-4" />
              View All Videos ({gateVideos.length})
            </Button>
          </div>

          {/* Gate KPI Metrics */}
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-6 text-left">
            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Waiting Queue</p>
              <p className="font-mono text-lg font-bold text-amber-700 dark:text-amber-400">
                {gateMetric.queueLength}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Avg Wait Time</p>
              <p className="font-mono text-lg font-bold text-foreground">
                {waitText(gateMetric.avgWaitSeconds)}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Entry Count</p>
              <p className="font-mono text-lg font-bold text-cyan-700 dark:text-cyan-400">
                {gateMetric.inCount}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Exit Count</p>
              <p className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400">
                {gateMetric.outCount}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Security Status</p>
              <p className="font-mono text-xs font-bold text-foreground mt-1">
                {gateIncidents.some((i) => i.status !== "RESOLVED") ? "HOLD / ALERT" : "Nominal"}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Incidents</p>
              <p className="font-mono text-lg font-bold text-rose-700 dark:text-rose-400">
                {gateIncidents.length}
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* Live Camera Feed + Queue & Barrier Controls */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-border/70 bg-ops-panel/60 p-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold flex items-center gap-1.5">
                <Camera className="size-4 text-primary" />
                Live Gate Camera Feed ({gateMetric.cameraId})
              </h3>
              <span className="font-mono text-[10px] text-muted-foreground">
                {gateMetric.cameraHealthStatus} · {gateMetric.latencyMs}ms
              </span>
            </div>
            {camera ? (
              <div className="aspect-video overflow-hidden rounded-lg border border-border bg-black">
                <CameraStreamPlayer
                  camera={camera}
                  gatewayConfig={gatewayConfig}
                  uploadedBlobUrls={uploadedBlobUrls}
                  faultMode={faultModes[camera.id] ?? "none"}
                  muted
                  zoom={1}
                  pan={{ x: 0, y: 0 }}
                  refreshNonce={0}
                />
              </div>
            ) : (
              <div className="flex aspect-video items-center justify-center rounded-lg border border-border bg-secondary/40 text-xs text-muted-foreground">
                No camera assigned to this gate.
              </div>
            )}

            {barrier && canOperateGate && !barrier.isRealHardware && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 text-xs"
                  onClick={() =>
                    operateGate(barrier.gateId, "OPEN", currentUser?.fullName ?? "Operator")
                  }
                >
                  <DoorOpen className="size-3.5 text-emerald-700 dark:text-emerald-400" />
                  Open Barrier
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 text-xs"
                  onClick={() =>
                    operateGate(barrier.gateId, "CLOSE", currentUser?.fullName ?? "Operator")
                  }
                >
                  <DoorClosed className="size-3.5 text-amber-700 dark:text-amber-400" />
                  Close Barrier
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-xl border border-border/70 bg-ops-panel/60 p-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold flex items-center gap-1.5">
                <Users className="size-4 text-primary" />
                Waiting Queue &amp; Vehicles Waiting ({waitingVehicles.length})
              </h3>
              <span className="font-mono text-[10px] text-muted-foreground">
                <Timer className="mr-1 inline size-3" />
                {waitText(gateMetric.avgWaitSeconds)} Avg
              </span>
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {waitingVehicles.length > 0 ? (
                waitingVehicles.map((wv) => (
                  <div
                    key={wv.plateNumber}
                    className="flex items-center justify-between rounded-lg border border-border/70 bg-card/70 px-3 py-2 text-xs"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenChange(false);
                          onSelectVehicle?.(wv.plateNumber);
                        }}
                        className="font-mono font-bold text-primary hover:underline"
                      >
                        {wv.plateNumber}
                      </button>
                      <p className="text-[10px] text-muted-foreground">
                        {wv.type} · {wv.reason}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      <Clock className="mr-1 inline size-3" />
                      {new Date(wv.timestamp).toLocaleTimeString("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })}
                    </span>
                  </div>
                ))
              ) : (
                <p className="py-4 text-center text-xs text-muted-foreground">
                  No vehicles waiting in clearance queue at {gateMetric.gateCode}.
                </p>
              )}
            </div>

            <div className="border-t border-border/60 pt-2">
              <h4 className="mb-1.5 text-xs font-semibold flex items-center gap-1.5">
                <ShieldAlert className="size-3.5 text-rose-700 dark:text-rose-400" />
                Gate Security Incidents ({gateIncidents.length})
              </h4>
              {gateIncidents.length > 0 ? (
                gateIncidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded border border-rose-500/35 bg-rose-500/10 p-2 text-[11px] mb-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenChange(false);
                          onSelectVehicle?.(inc.vehicleNumber);
                        }}
                        className="font-mono font-bold text-rose-700 dark:text-rose-300 hover:underline"
                      >
                        {inc.vehicleNumber}
                      </button>
                      <span className="font-mono text-[9px] text-muted-foreground">
                        {inc.status}
                      </span>
                    </div>
                    <p className="text-foreground">{inc.reason}</p>
                  </div>
                ))
              ) : (
                <p className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="size-3.5" />
                  Zero active security incidents at {gateMetric.gateCode}.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Recent Videos Linked to Gate */}
        <div className="space-y-2 rounded-xl border border-border/70 bg-ops-panel/60 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold flex items-center gap-1.5">
              <FileVideo2 className="size-4 text-primary" />
              Recent Videos Captured at {gateMetric.gateCode} ({gateVideos.length})
            </h3>
            {gateVideos.length > 2 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-primary"
                onClick={() => setShowAllVideos((v) => !v)}
              >
                {showAllVideos ? "Show Latest 2" : `Show All ${gateVideos.length}`}
              </Button>
            )}
          </div>
          {gateVideos.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {(showAllVideos ? gateVideos : gateVideos.slice(0, 2)).map((vid) => (
                <div
                  key={vid.id}
                  className="rounded-lg border border-border/70 bg-card/70 p-2.5 space-y-1.5"
                >
                  <video
                    src={vid.mediaUrl}
                    poster={vid.thumbnailUrl || undefined}
                    controls
                    playsInline
                    className="aspect-video w-full rounded border border-border bg-black object-cover"
                  />
                  <p className="truncate text-xs font-semibold">{vid.title}</p>
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        onSelectVehicle?.(vid.vehicleNumber);
                      }}
                      className="font-mono font-bold text-primary hover:underline"
                    >
                      {vid.vehicleNumber}
                    </button>
                    <span className="font-mono">
                      {vid.dateStr} {vid.timeStr}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-4 text-center text-xs text-muted-foreground">
              No video recordings linked to {gateMetric.gateCode} yet.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
