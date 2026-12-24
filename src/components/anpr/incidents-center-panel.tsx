import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  DoorClosed,
  FileImage,
  FileVideo2,
  Film,
  Search,
  ShieldAlert,
  Video,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useWhichApp } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";
import {
  REALTIME_ALERT_CATEGORIES,
  type RealTimeAlertCategory,
  type RealTimePlatformAlert,
  type VideoEvidenceRecord,
} from "@/lib/anpr/video-evidence-types";

export function RecordingsLibraryPanel({
  onSelectVehicle,
  onSelectGateCamera,
}: {
  onSelectVehicle: (plateNumber: string, tab?: "videos") => void;
  onSelectGateCamera: (cameraId: string) => void;
}) {
  const { cameras } = useCameraPlatform();
  const { evidenceList, recordingCameraIds, toggleCameraRecording } = useVideoEvidence();
  const isUserApp = useWhichApp() === "user";
  const [searchQuery, setSearchQuery] = useState("");
  const [gateFilter, setGateFilter] = useState("ALL");
  const [mediaFilter, setMediaFilter] = useState<"ALL" | "video" | "image">("ALL");

  const filteredMedia = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evidenceList.filter((item) => {
      if (gateFilter !== "ALL" && item.cameraId !== gateFilter && item.gateId !== gateFilter) {
        return false;
      }
      if (mediaFilter === "video" && item.mediaType === "image") return false;
      if (mediaFilter === "image" && item.mediaType !== "image") return false;
      if (!q) return true;
      return [
        item.title,
        item.vehicleNumber,
        item.gateName,
        item.incidentCategory,
        item.notes,
        item.incidentRemarks,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [evidenceList, searchQuery, gateFilter, mediaFilter]);

  return (
    <div className="space-y-4">
      <section className="ops-glass-card rounded-xl border border-border/80 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
              <Film className="size-5 text-primary" />
              Video Recordings &amp; Evidence Vault
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              Unified CCTV recordings, Mobile Field Capture PWA clips, and ANPR photo evidence
              linked to Vehicles, Gates &amp; Incidents
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {cameras.map((cam) => {
              const recOn = Boolean(recordingCameraIds[cam.cameraId]);
              return (
                <button
                  key={cam.id}
                  type="button"
                  disabled={isUserApp}
                  onClick={() => toggleCameraRecording(cam.cameraId)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[10px] ${
                    recOn
                      ? "border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-400"
                      : "border-border/70 bg-ops-panel text-muted-foreground"
                  }`}
                >
                  <span
                    className={`size-1.5 rounded-full ${recOn ? "bg-rose-500 animate-pulse" : "bg-muted-foreground"}`}
                  />
                  {cam.cameraId}: {recOn ? "REC ON" : "STANDBY"}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by vehicle plate, incident note, or camera..."
              className="h-8 pl-8 text-xs"
            />
          </div>
          <select
            aria-label="Filter recordings by gate"
            value={gateFilter}
            onChange={(e) => setGateFilter(e.target.value)}
            className="h-8 rounded-md border border-border bg-ops-panel px-2.5 text-xs text-foreground"
          >
            <option value="ALL">All Gates &amp; Cameras</option>
            {cameras.map((c) => (
              <option key={c.cameraId} value={c.cameraId}>
                {c.cameraId} · {c.name}
              </option>
            ))}
          </select>
          <div className="flex items-center rounded-md border border-border bg-ops-panel p-0.5 text-[11px]">
            {(["ALL", "video", "image"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setMediaFilter(mode)}
                className={`rounded px-2.5 py-1 font-medium uppercase ${
                  mediaFilter === mode
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground"
                }`}
              >
                {mode === "ALL" ? "All Media" : mode === "video" ? "Videos" : "Images"}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filteredMedia.map((item) => (
          <article
            key={item.id}
            className="ops-glass-card rounded-xl border border-border/80 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-primary">
                {item.mediaType === "image" ? (
                  <FileImage className="size-3.5" />
                ) : (
                  <FileVideo2 className="size-3.5" />
                )}
                {item.incidentCategory}
              </span>
              <Badge variant="outline" className="font-mono text-[9px]">
                {item.dateStr} {item.timeStr}
              </Badge>
            </div>

            {item.mediaType !== "image" && item.mediaUrl ? (
              <video
                src={item.mediaUrl}
                poster={item.thumbnailUrl || undefined}
                controls
                playsInline
                className="aspect-video w-full rounded-lg border border-border bg-black object-cover"
              />
            ) : item.thumbnailUrl ? (
              <img
                src={item.thumbnailUrl}
                alt={item.title}
                className="aspect-video w-full rounded-lg border border-border object-cover"
              />
            ) : null}

            <h3 className="truncate text-xs font-semibold text-foreground">{item.title}</h3>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              {item.vehicleNumber && item.vehicleNumber !== "UNSPECIFIED" ? (
                <button
                  type="button"
                  onClick={() => onSelectVehicle(item.vehicleNumber, "videos")}
                  className="font-mono font-bold text-primary hover:underline"
                >
                  {item.vehicleNumber} →
                </button>
              ) : (
                <span className="text-muted-foreground">No Plate Tagged</span>
              )}
              <button
                type="button"
                onClick={() => onSelectGateCamera(item.cameraId)}
                className="font-mono text-[10px] text-cyan-700 dark:text-cyan-400 hover:underline"
              >
                {item.gateName}
              </button>
            </div>

            {(item.incidentRemarks || item.notes) && (
              <p className="text-[11px] text-muted-foreground truncate">
                {item.incidentRemarks || item.notes}
              </p>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

export function IncidentsAndAlertsCenter({
  mode,
  realTimeAlerts,
  onSelectVehicle,
  onSelectGateCamera,
}: {
  mode: "incidents" | "alerts";
  realTimeAlerts: RealTimePlatformAlert[];
  onSelectVehicle: (plateNumber: string, tab?: "overview" | "videos") => void;
  onSelectGateCamera: (cameraId: string) => void;
}) {
  const { acknowledgeAlert: ackSecurityAlert, resolveAlert: resolveSecurityAlert } = useRegistry();
  const { acknowledgeAlert: ackCameraAlert } = useCameraPlatform();
  const { getMediaForIncident, getMediaForGate } = useVideoEvidence();

  const [selectedCategory, setSelectedCategory] = useState<RealTimeAlertCategory | "ALL">("ALL");
  const [inspectIncidentVideos, setInspectIncidentVideos] = useState<{
    title: string;
    items: VideoEvidenceRecord[];
  } | null>(null);

  const visibleAlerts = useMemo(() => {
    const base =
      mode === "incidents"
        ? realTimeAlerts.filter(
            (a) =>
              a.category === "Blacklisted Vehicle" ||
              a.category === "Unauthorized Vehicle" ||
              a.category === "Suspicious Activity" ||
              a.category === "Security Check Missing" ||
              a.category === "Vehicle Overstay" ||
              a.sourceKind === "field_evidence",
          )
        : realTimeAlerts;
    if (selectedCategory === "ALL") return base;
    return base.filter((a) => a.category === selectedCategory);
  }, [realTimeAlerts, mode, selectedCategory]);

  const handleOpenVideos = (alert: RealTimePlatformAlert) => {
    const byIncident = alert.incidentId ? getMediaForIncident(alert.incidentId) : [];
    const byPlate = alert.plateNumber ? getMediaForIncident(alert.plateNumber) : [];
    const byGate = getMediaForGate(alert.cameraId);
    const mergedMap = new Map<string, VideoEvidenceRecord>();
    [...byIncident, ...byPlate, ...byGate].forEach((m) => {
      if (m.mediaType !== "image") mergedMap.set(m.id, m);
    });
    setInspectIncidentVideos({
      title: `${alert.category}: ${alert.plateNumber || alert.gateName}`,
      items: Array.from(mergedMap.values()),
    });
  };

  return (
    <div className="space-y-4">
      <section className="ops-glass-card rounded-xl border border-border/80 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
              {mode === "incidents" ? (
                <ShieldAlert className="size-5 text-rose-700 dark:text-rose-400" />
              ) : (
                <BellRing className="size-5 text-amber-700 dark:text-amber-400" />
              )}
              {mode === "incidents"
                ? "Security & Video Incidents Center"
                : "Real-Time Command Center Alerts"}
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              Live automated rules covering unauthorized access, BOLO matches, tailgating, wait
              delays, queues, camera faults &amp; overstays
            </p>
          </div>
          <Badge variant="outline" className="font-mono text-xs">
            {visibleAlerts.length} Alert{visibleAlerts.length === 1 ? "" : "s"}
          </Badge>
        </div>

        {/* 8 Alert Category Pills */}
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/60 pt-3">
          <button
            type="button"
            onClick={() => setSelectedCategory("ALL")}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              selectedCategory === "ALL"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border/70 bg-ops-panel text-muted-foreground hover:text-foreground"
            }`}
          >
            All ({realTimeAlerts.length})
          </button>
          {REALTIME_ALERT_CATEGORIES.map((cat) => {
            const count = realTimeAlerts.filter((a) => a.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  selectedCategory === cat
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border/70 bg-ops-panel text-muted-foreground hover:text-foreground"
                }`}
              >
                {cat} ({count})
              </button>
            );
          })}
        </div>
      </section>

      <div className="space-y-2.5">
        {visibleAlerts.length > 0 ? (
          visibleAlerts.map((alert) => {
            const sevStyle =
              alert.severity === "critical"
                ? "border-rose-500/45 bg-rose-500/10"
                : alert.severity === "warning"
                  ? "border-amber-500/40 bg-amber-500/10"
                  : "border-border/80 bg-card";
            return (
              <article
                key={alert.id}
                className={`ops-glass-card rounded-xl border p-4 ${sevStyle}`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-foreground">
                        <AlertTriangle className="size-3.5 text-amber-700 dark:text-amber-400" />
                        {alert.category}
                      </span>
                      <Badge variant="outline" className="font-mono text-[9px]">
                        {alert.severity.toUpperCase()}
                      </Badge>
                      <Badge variant="outline" className="font-mono text-[9px]">
                        {alert.status}
                      </Badge>
                    </div>
                    <h3 className="text-sm font-semibold text-foreground">{alert.title}</h3>
                    <p className="text-xs text-muted-foreground">{alert.description}</p>
                    <div className="flex flex-wrap items-center gap-3 pt-1 font-mono text-[10px]">
                      {alert.plateNumber && alert.plateNumber !== "UNSPECIFIED" && (
                        <button
                          type="button"
                          onClick={() => onSelectVehicle(alert.plateNumber, "overview")}
                          className="font-bold text-primary hover:underline"
                        >
                          Vehicle: {alert.plateNumber} →
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectGateCamera(alert.cameraId)}
                        className="text-cyan-700 dark:text-cyan-400 hover:underline flex items-center gap-1"
                      >
                        <DoorClosed className="size-3" />
                        {alert.gateName}
                      </button>
                      <span className="text-muted-foreground">
                        {new Date(alert.timestamp).toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 gap-1 text-xs"
                      onClick={() => handleOpenVideos(alert)}
                    >
                      <Video className="size-3.5 text-primary" />
                      View All Videos
                    </Button>
                    {alert.sourceKind === "security_alert" &&
                      alert.sourceAlertId &&
                      alert.status === "ACTIVE" && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="h-8 text-xs"
                            onClick={() => ackSecurityAlert(alert.sourceAlertId!)}
                          >
                            Acknowledge
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() =>
                              resolveSecurityAlert(
                                alert.sourceAlertId!,
                                "Cleared after video & security audit",
                              )
                            }
                          >
                            Resolve
                          </Button>
                        </>
                      )}
                    {alert.sourceKind === "camera_alert" &&
                      alert.sourceAlertId &&
                      alert.status === "ACTIVE" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-8 text-xs"
                          onClick={() => ackCameraAlert(alert.sourceAlertId!)}
                        >
                          Ack Camera Alert
                        </Button>
                      )}
                  </div>
                </div>
              </article>
            );
          })
        ) : (
          <div className="ops-glass-card rounded-xl border border-emerald-500/30 p-8 text-center text-xs text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="mx-auto size-6 mb-2" />
            All perimeter lanes operating safely with zero active incidents in this category.
          </div>
        )}
      </div>

      {/* View All Videos Modal for Incident */}
      <Dialog
        open={Boolean(inspectIncidentVideos)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setInspectIncidentVideos(null);
        }}
      >
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto border-border bg-card p-5 text-foreground">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">
              Incident Video Evidence — {inspectIncidentVideos?.title}
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {inspectIncidentVideos?.items && inspectIncidentVideos.items.length > 0 ? (
              inspectIncidentVideos.items.map((vid) => (
                <div
                  key={vid.id}
                  className="rounded-lg border border-border/70 bg-ops-panel p-2.5 space-y-1.5"
                >
                  <video
                    src={vid.mediaUrl}
                    poster={vid.thumbnailUrl || undefined}
                    controls
                    playsInline
                    className="aspect-video w-full rounded border border-border bg-black object-cover"
                  />
                  <p className="text-xs font-semibold">{vid.title}</p>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {vid.gateName} · {vid.dateStr} {vid.timeStr}
                  </p>
                </div>
              ))
            ) : (
              <p className="col-span-full py-6 text-center text-xs text-muted-foreground">
                No recorded video clips attached to this incident yet.
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
