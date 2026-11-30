import { Camera, Edit3, Eye, Layers, MapPin, Plus, Radio, Search, Trash2, Tv } from "lucide-react";
import { useMemo, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { formatRelativeHeartbeat } from "@/lib/anpr/camera-health-engine";
import {
  STREAM_TYPE_LABELS,
  type CameraRecord,
  type CameraStatus,
  type StreamType,
} from "@/lib/anpr/types";
import { AssignZoneDialog } from "./assign-zone-dialog";
import { CameraDetailsDialog } from "./camera-details-dialog";
import { CameraFormDialog } from "./camera-form-dialog";
import { CameraStatusBadge, StreamProtocolBadge } from "./camera-status-badge";

interface CameraManagementPanelProps {
  onWatchCameraLive: (camera: CameraRecord) => void;
}

export function CameraManagementPanel({ onWatchCameraLive }: CameraManagementPanelProps) {
  const {
    cameras,
    healthById,
    zones,
    syncMode,
    toggleCameraEnabled,
    deleteCamera,
    addSampleFleet,
  } = useCameraPlatform();

  const [search, setSearch] = useState("");
  const [zoneFilter, setZoneFilter] = useState<string>("ALL");
  const [streamFilter, setStreamFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCamera, setEditingCamera] = useState<CameraRecord | null>(null);
  const [detailsCameraId, setDetailsCameraId] = useState<string | null>(null);
  const [assignZoneCameraId, setAssignZoneCameraId] = useState<string | null>(null);
  const [deletingCamera, setDeletingCamera] = useState<CameraRecord | null>(null);
  const [isLoadingFleet, setIsLoadingFleet] = useState(false);

  const detailsCamera = useMemo(
    () => cameras.find((c) => c.id === detailsCameraId) ?? null,
    [cameras, detailsCameraId],
  );

  const assignZoneCamera = useMemo(
    () => cameras.find((c) => c.id === assignZoneCameraId) ?? null,
    [cameras, assignZoneCameraId],
  );

  const filteredCameras = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cameras.filter((cam) => {
      const liveStatus: CameraStatus = healthById[cam.id]?.status ?? cam.status;
      if (zoneFilter !== "ALL" && cam.zone !== zoneFilter) return false;
      if (streamFilter !== "ALL" && cam.streamType !== streamFilter) return false;
      if (statusFilter === "DISABLED" && cam.enabled) return false;
      if (statusFilter !== "ALL" && statusFilter !== "DISABLED") {
        if (!cam.enabled || liveStatus !== statusFilter) return false;
      }
      if (!q) return true;
      return [
        cam.cameraId,
        cam.name,
        cam.zone,
        cam.location,
        cam.ipAddress,
        cam.direction,
        cam.description,
      ].some((field) => field.toLowerCase().includes(q));
    });
  }, [cameras, healthById, search, statusFilter, streamFilter, zoneFilter]);

  const counts = useMemo(() => {
    let online = 0;
    let offlineOrError = 0;
    let disabled = 0;
    for (const cam of cameras) {
      if (!cam.enabled) {
        disabled += 1;
        continue;
      }
      const st = healthById[cam.id]?.status ?? cam.status;
      if (st === "ONLINE" || st === "LAGGING") online += 1;
      else if (st === "OFFLINE" || st === "ERROR") offlineOrError += 1;
    }
    return { total: cameras.length, online, offlineOrError, disabled };
  }, [cameras, healthById]);

  function openAddDialog() {
    setEditingCamera(null);
    setIsFormOpen(true);
  }

  function openEditDialog(camera: CameraRecord) {
    setEditingCamera(camera);
    setIsFormOpen(true);
  }

  async function handleConfirmDelete() {
    if (!deletingCamera) return;
    await deleteCamera(deletingCamera.id);
    setDeletingCamera(null);
  }

  async function handleAddSampleFleet() {
    setIsLoadingFleet(true);
    try {
      await addSampleFleet();
    } finally {
      setIsLoadingFleet(false);
    }
  }

  return (
    <section className="space-y-5" aria-label="Camera management">
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
              Camera Management
            </h1>
            <span className="rounded-sm border border-border/80 bg-ops-panel px-2 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
              {syncMode === "apps_script" ? "Apps Script Sync" : "Local Store"}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground sm:text-sm">
            Register IP/HLS/WebRTC/Gateway cameras, assign buildings & zones, and control feed
            availability.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cameras.length < 9 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoadingFleet}
              onClick={handleAddSampleFleet}
            >
              <Layers className="size-3.5" aria-hidden="true" />
              {isLoadingFleet ? "Adding…" : "Add 5 Demo Cameras"}
            </Button>
          )}
          <Button type="button" size="sm" onClick={openAddDialog}>
            <Plus className="size-4" aria-hidden="true" />
            Add Camera
          </Button>
        </div>
      </div>

      {/* Inventory KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-lg border border-border/80 bg-card px-4 py-3">
          <p className="text-[11px] text-muted-foreground">Registered Cameras</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
            {String(counts.total).padStart(2, "0")}
          </p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            {zones.length} configured zones
          </p>
        </div>
        <div className="rounded-lg border border-border/80 bg-card px-4 py-3">
          <p className="text-[11px] text-muted-foreground">Online / Streaming</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-ops-positive">
            {String(counts.online).padStart(2, "0")}
          </p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Live heartbeat verified</p>
        </div>
        <div className="rounded-lg border border-border/80 bg-card px-4 py-3">
          <p className="text-[11px] text-muted-foreground">Offline / Error</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-ops-warning">
            {String(counts.offlineOrError).padStart(2, "0")}
          </p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Auto-reconnect active</p>
        </div>
        <div className="rounded-lg border border-border/80 bg-card px-4 py-3">
          <p className="text-[11px] text-muted-foreground">Disabled by Operator</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-muted-foreground">
            {String(counts.disabled).padStart(2, "0")}
          </p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Excluded from outage alerts</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-2.5 rounded-lg border border-border/80 bg-card p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-0 flex-1 sm:min-w-52">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, name, IP, zone, or location…"
            aria-label="Filter cameras"
            className="h-8 bg-ops-panel pl-8 text-xs"
          />
        </div>

        <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
          <Select value={zoneFilter} onValueChange={setZoneFilter}>
            <SelectTrigger aria-label="Filter by zone" className="h-8 bg-ops-panel text-xs sm:w-36">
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

          <Select value={streamFilter} onValueChange={setStreamFilter}>
            <SelectTrigger
              aria-label="Filter by stream type"
              className="h-8 bg-ops-panel text-xs sm:w-40"
            >
              <SelectValue placeholder="All streams" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">
                All protocols
              </SelectItem>
              {(Object.keys(STREAM_TYPE_LABELS) as StreamType[]).map((key) => (
                <SelectItem key={key} value={key} className="text-xs">
                  {STREAM_TYPE_LABELS[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger
              aria-label="Filter by status"
              className="h-8 bg-ops-panel text-xs sm:w-32"
            >
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">
                All statuses
              </SelectItem>
              <SelectItem value="ONLINE" className="text-xs">
                ONLINE
              </SelectItem>
              <SelectItem value="OFFLINE" className="text-xs">
                OFFLINE
              </SelectItem>
              <SelectItem value="CONNECTING" className="text-xs">
                CONNECTING
              </SelectItem>
              <SelectItem value="LAGGING" className="text-xs">
                LAGGING
              </SelectItem>
              <SelectItem value="ERROR" className="text-xs">
                ERROR
              </SelectItem>
              <SelectItem value="DISABLED" className="text-xs">
                DISABLED
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Desktop Data Table */}
      <div className="hidden overflow-hidden rounded-lg border border-border/80 bg-card lg:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/80 bg-ops-panel text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3">Camera</th>
                <th className="px-3 py-3">Zone & Location</th>
                <th className="px-3 py-3">Network & Stream</th>
                <th className="px-3 py-3">Spec & Dir</th>
                <th className="px-3 py-3">Status & Heartbeat</th>
                <th className="px-3 py-3 text-center">Enabled</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredCameras.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-muted-foreground">
                    No cameras match the active filters.
                  </td>
                </tr>
              ) : (
                filteredCameras.map((cam) => {
                  const health = healthById[cam.id];
                  const liveStatus = health?.status ?? cam.status;
                  return (
                    <tr key={cam.id} className="transition-colors hover:bg-ops-panel/50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary font-mono text-[10px] font-semibold text-primary">
                            <Camera className="size-3.5" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] font-semibold text-primary">
                                {cam.cameraId}
                              </span>
                              <span className="truncate font-medium text-foreground">
                                {cam.name}
                              </span>
                            </div>
                            <p className="mt-0.5 max-w-56 truncate text-[10px] text-muted-foreground">
                              {cam.description || `Installed ${cam.installationDate}`}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <p className="font-medium text-foreground">{cam.zone}</p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">{cam.location}</p>
                      </td>

                      <td className="px-3 py-3">
                        <div className="flex items-center gap-1.5">
                          <StreamProtocolBadge
                            streamType={cam.streamType}
                            {...(cam.gatewayProtocol
                              ? { gatewayProtocol: cam.gatewayProtocol }
                              : {})}
                          />
                          <span className="font-mono text-[11px] text-foreground">
                            {cam.ipAddress}
                          </span>
                        </div>
                        <p className="mt-1 max-w-48 truncate font-mono text-[10px] text-muted-foreground">
                          {cam.uploadedVideoName || cam.streamUrl}
                        </p>
                      </td>

                      <td className="px-3 py-3 font-mono text-[11px]">
                        <p className="text-foreground">
                          {cam.resolution} · {cam.fps}fps
                        </p>
                        <p className="mt-0.5 font-sans text-[10px] text-muted-foreground">
                          {cam.direction} · Inst. {cam.installationDate}
                        </p>
                      </td>

                      <td className="px-3 py-3">
                        <CameraStatusBadge status={liveStatus} enabled={cam.enabled} compact />
                        <p className="mt-1 font-mono text-[10px] tabular-nums text-muted-foreground">
                          {formatRelativeHeartbeat(health?.lastHeartbeat ?? cam.lastHeartbeat)}
                          {health && cam.enabled && liveStatus === "ONLINE"
                            ? ` · ${health.currentFps}fps · ${health.latencyMs}ms`
                            : ""}
                        </p>
                      </td>

                      <td className="px-3 py-3 text-center">
                        <Switch
                          checked={cam.enabled}
                          onCheckedChange={(checked) => void toggleCameraEnabled(cam.id, checked)}
                          aria-label={`Enable or disable ${cam.cameraId}`}
                        />
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            title="View camera details"
                            aria-label={`View details for ${cam.cameraId}`}
                            onClick={() => setDetailsCameraId(cam.id)}
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            title="Watch live in 1x1 wall"
                            aria-label={`Watch ${cam.cameraId} live`}
                            onClick={() => onWatchCameraLive(cam)}
                          >
                            <Tv className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            title="Assign location / zone"
                            aria-label={`Assign zone for ${cam.cameraId}`}
                            onClick={() => setAssignZoneCameraId(cam.id)}
                          >
                            <MapPin className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            title="Edit camera"
                            aria-label={`Edit ${cam.cameraId}`}
                            onClick={() => openEditDialog(cam)}
                          >
                            <Edit3 className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7 text-destructive hover:text-destructive"
                            title="Delete camera"
                            aria-label={`Delete ${cam.cameraId}`}
                            onClick={() => setDeletingCamera(cam)}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile & Tablet Card Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
        {filteredCameras.length === 0 ? (
          <div className="col-span-full rounded-lg border border-border/80 bg-card p-8 text-center text-xs text-muted-foreground">
            No cameras match the active filters.
          </div>
        ) : (
          filteredCameras.map((cam) => {
            const health = healthById[cam.id];
            const liveStatus = health?.status ?? cam.status;
            return (
              <article
                key={cam.id}
                className="flex flex-col justify-between rounded-lg border border-border/80 bg-card p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-primary">
                          {cam.cameraId}
                        </span>
                        <StreamProtocolBadge
                          streamType={cam.streamType}
                          {...(cam.gatewayProtocol ? { gatewayProtocol: cam.gatewayProtocol } : {})}
                        />
                      </div>
                      <h3 className="mt-1 truncate text-sm font-semibold text-foreground">
                        {cam.name}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {cam.zone} · {cam.location}
                      </p>
                    </div>
                    <Switch
                      checked={cam.enabled}
                      onCheckedChange={(checked) => void toggleCameraEnabled(cam.id, checked)}
                      aria-label={`Toggle ${cam.cameraId}`}
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <CameraStatusBadge status={liveStatus} enabled={cam.enabled} compact />
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {cam.ipAddress} · {cam.resolution} · {cam.fps}fps
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>
                      <Radio className="mr-1 inline size-3" aria-hidden="true" />
                      {cam.direction}
                    </span>
                    <span className="font-mono">
                      HB: {formatRelativeHeartbeat(health?.lastHeartbeat ?? cam.lastHeartbeat)}
                    </span>
                  </div>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 flex-1 text-[11px]"
                    onClick={() => setDetailsCameraId(cam.id)}
                  >
                    <Eye className="size-3" aria-hidden="true" />
                    Details
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 flex-1 text-[11px]"
                    onClick={() => setAssignZoneCameraId(cam.id)}
                  >
                    <MapPin className="size-3" aria-hidden="true" />
                    Zone
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 flex-1 text-[11px]"
                    onClick={() => openEditDialog(cam)}
                  >
                    <Edit3 className="size-3" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 text-destructive"
                    aria-label={`Delete ${cam.cameraId}`}
                    onClick={() => setDeletingCamera(cam)}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Dialogs */}
      <CameraFormDialog
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        editingCamera={editingCamera}
      />

      <CameraDetailsDialog
        camera={detailsCamera}
        open={Boolean(detailsCamera)}
        onOpenChange={(open) => {
          if (!open) setDetailsCameraId(null);
        }}
        onEdit={(cam) => openEditDialog(cam)}
        onAssignZone={(cam) => setAssignZoneCameraId(cam.id)}
        onWatchLive={(cam) => onWatchCameraLive(cam)}
      />

      <AssignZoneDialog
        camera={assignZoneCamera}
        open={Boolean(assignZoneCamera)}
        onOpenChange={(open) => {
          if (!open) setAssignZoneCameraId(null);
        }}
      />

      <AlertDialog
        open={Boolean(deletingCamera)}
        onOpenChange={(open) => {
          if (!open) setDeletingCamera(null);
        }}
      >
        <AlertDialogContent className="border-border bg-card text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base">
              Delete camera {deletingCamera?.cameraId}?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              This removes <strong>{deletingCamera?.name}</strong> from the camera inventory and
              monitoring wall. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void handleConfirmDelete()}
            >
              Delete Camera
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
