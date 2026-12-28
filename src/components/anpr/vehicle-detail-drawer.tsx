import {
  AlertTriangle,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  DoorOpen,
  FileVideo2,
  History,
  Image as ImageIcon,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  User,
  Video,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useANPR } from "@/lib/anpr/anpr-context";
import { formatDurationHoursMins, normalizePlateKey } from "@/lib/anpr/analytics-engine";
import { normalizeVehicleType, VEHICLE_TYPE_LABELS } from "@/lib/anpr/anpr-types";
import { useRegistry } from "@/lib/anpr/registry-context";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";

export type VehicleDetailTabId =
  "overview" | "timeline" | "videos" | "images" | "incidents" | "security_checks" | "gate_activity";

const VEHICLE_DETAIL_TABS: Array<{
  id: VehicleDetailTabId;
  label: string;
  icon: typeof Car;
}> = [
  { id: "overview", label: "Overview", icon: Car },
  { id: "timeline", label: "Timeline", icon: History },
  { id: "videos", label: "Videos", icon: FileVideo2 },
  { id: "images", label: "Images", icon: ImageIcon },
  { id: "incidents", label: "Incidents", icon: AlertTriangle },
  { id: "security_checks", label: "Security", icon: ShieldCheck },
  { id: "gate_activity", label: "Gate Activity", icon: DoorOpen },
];

export function VehicleDetailDrawer({
  plateNumber,
  initialTab = "overview",
  open,
  onOpenChange,
  onSelectGateCamera,
  incidents = [],
  onSelectIncident,
  onOpenFull360,
}: {
  plateNumber: string | null;
  initialTab?: VehicleDetailTabId | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectGateCamera?: ((cameraId: string) => void) | undefined;
  incidents?: EnterpriseIncidentRecord[] | undefined;
  onSelectIncident?: ((incident: EnterpriseIncidentRecord) => void) | undefined;
  onOpenFull360?: ((plateNumber: string) => void) | undefined;
}) {
  const { detections } = useANPR();
  const { vehicles, visits, blacklist, securityAlerts, acknowledgeAlert } = useRegistry();
  const { getMediaForVehicle } = useVideoEvidence();

  const [activeTab, setActiveTab] = useState<VehicleDetailTabId>(initialTab);
  useEffect(() => {
    if (open) setActiveTab(initialTab);
  }, [open, initialTab, plateNumber]);

  const plateKey = normalizePlateKey(plateNumber);

  const profile = useMemo(() => {
    if (!plateNumber || !plateKey) return null;

    const regVehicle = vehicles.find(
      (v) => normalizePlateKey(v.normalizedPlate || v.registrationNumber) === plateKey,
    );
    const matchingVisits = visits
      .filter((v) => normalizePlateKey(v.normalizedPlate || v.plateNumber) === plateKey)
      .sort((a, b) => new Date(b.entryTimestamp).getTime() - new Date(a.entryTimestamp).getTime());
    const matchingDetections = detections
      .filter((d) => normalizePlateKey(d.plateNumber) === plateKey)
      .sort(
        (a, b) =>
          new Date(b.detectionTimestamp).getTime() - new Date(a.detectionTimestamp).getTime(),
      );
    const matchingBlacklist = blacklist.find(
      (b) => normalizePlateKey(b.vehicleNumber) === plateKey && b.status === "ACTIVE",
    );
    const matchingAlerts = securityAlerts.filter(
      (a) => normalizePlateKey(a.vehicleNumber) === plateKey,
    );
    const matchingIncidents = incidents.filter(
      (inc) => normalizePlateKey(inc.vehicleNumber) === plateKey,
    );
    const linkedMedia = getMediaForVehicle(plateNumber);
    const linkedVideos = linkedMedia.filter(
      (m) => m.mediaType === "video" || m.mediaType === "live_mobile_stream",
    );
    const linkedImages = linkedMedia.filter((m) => m.mediaType === "image");

    const latestVisit = matchingVisits[0];
    const latestDet = matchingDetections[0];
    const activeVisit = matchingVisits.find((v) => v.status === "ACTIVE");

    const rawType =
      regVehicle?.vehicleType ?? latestVisit?.vehicleType ?? latestDet?.vehicleType ?? "Car";
    const vehicleTypeLabel = VEHICLE_TYPE_LABELS[normalizeVehicleType(rawType)];
    const vehicleColor =
      regVehicle?.vehicleColor ?? latestVisit?.vehicleColor ?? latestDet?.vehicleColor ?? "Unknown";

    const currentStatus =
      matchingBlacklist || regVehicle?.status === "Blacklisted"
        ? "Blocked"
        : activeVisit?.isOverstay
          ? "Overstayed"
          : latestDet &&
              (latestDet.verificationStatus === "manual_verification_required" ||
                latestDet.verificationStatus === "review_recommended")
            ? "Waiting"
            : activeVisit
              ? "Inside"
              : "Outside";

    const securityStatus = matchingBlacklist
      ? `Blacklisted (${matchingBlacklist.threatLevel})`
      : regVehicle?.status === "Expired" || regVehicle?.status === "Revoked"
        ? `Denied (${regVehicle.status} Permit)`
        : matchingAlerts.some((a) => a.status === "UNACKNOWLEDGED")
          ? "Security Alert Active"
          : currentStatus === "Waiting"
            ? "Security Check Pending"
            : "Verified & Cleared";

    const currentLocation = activeVisit
      ? `${activeVisit.entryCameraName} Compound (${regVehicle?.departmentOrFlat || latestDet?.zone || "Active Zone"})`
      : latestVisit?.exitCameraName
        ? `Departed via ${latestVisit.exitCameraName}`
        : latestDet?.cameraLocation || "Perimeter Archive";

    const gateUsed = latestVisit
      ? latestVisit.exitCameraName
        ? `${latestVisit.entryCameraName} -> ${latestVisit.exitCameraName}`
        : latestVisit.entryCameraName
      : latestDet?.cameraName || "N/A";

    const timelineItems: Array<{
      id: string;
      kind: string;
      timestamp: string;
      title: string;
      detail: string;
      tone: "info" | "warning" | "critical" | "positive";
    }> = [];

    for (const v of matchingVisits) {
      timelineItems.push({
        id: `in-${v.id}`,
        kind: "Entry",
        timestamp: v.entryTimestamp,
        title: `Entered via ${v.entryCameraName}`,
        detail: `Barrier ${v.barrierAction} · ${v.vehicleCategory}`,
        tone: v.barrierAction === "HELD" ? "critical" : "positive",
      });
      if (v.exitTimestamp) {
        timelineItems.push({
          id: `out-${v.id}`,
          kind: "Exit",
          timestamp: v.exitTimestamp,
          title: `Exited via ${v.exitCameraName ?? v.entryCameraName}`,
          detail: `Stay ${v.durationFormatted ?? formatDurationHoursMins(v.durationMinutes ?? 0)}`,
          tone: "info",
        });
      }
    }
    for (const d of matchingDetections) {
      timelineItems.push({
        id: `det-${d.id}`,
        kind: "ANPR",
        timestamp: d.detectionTimestamp,
        title: `OCR Read ${d.confidence}% at ${d.cameraName}`,
        detail: d.verificationStatus.replace(/_/g, " "),
        tone: d.verificationStatus === "manual_verification_required" ? "warning" : "info",
      });
    }
    for (const m of linkedMedia) {
      timelineItems.push({
        id: `vid-${m.id}`,
        kind: m.mediaType === "image" ? "Photo" : "Video",
        timestamp: m.capturedAt,
        title: m.title,
        detail: `${m.incidentCategory} at ${m.gateName}`,
        tone: "info",
      });
    }
    for (const inc of matchingIncidents) {
      timelineItems.push({
        id: `inc-${inc.id}`,
        kind: inc.severity,
        timestamp: inc.timestamp,
        title: `[${inc.category}] ${inc.title}`,
        detail: inc.description,
        tone: inc.severity === "Critical" ? "critical" : "warning",
      });
    }

    timelineItems.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    return {
      displayPlate: regVehicle?.registrationNumber ?? latestVisit?.plateNumber ?? plateNumber,
      vehicleTypeLabel,
      vehicleColor,
      regVehicle,
      entryTime: latestVisit?.entryTimestamp ?? latestDet?.detectionTimestamp ?? null,
      exitTime: latestVisit?.exitTimestamp ?? null,
      currentStatus,
      currentLocation,
      gateUsed,
      securityStatus,
      driverName: regVehicle?.ownerName ?? latestVisit?.ownerName ?? "Unregistered Visitor",
      driverContact: regVehicle?.contactNumber ?? "Not Registered",
      departmentOrFlat:
        regVehicle?.departmentOrFlat ?? latestVisit?.departmentOrFlat ?? "Visitor Bay",
      matchingVisits,
      matchingDetections,
      matchingBlacklist,
      matchingAlerts,
      matchingIncidents,
      linkedVideos,
      linkedImages,
      linkedMedia,
      latestDet,
      timelineItems,
    };
  }, [
    plateNumber,
    plateKey,
    vehicles,
    visits,
    detections,
    blacklist,
    securityAlerts,
    incidents,
    getMediaForVehicle,
  ]);

  if (!open || !plateNumber || !profile) return null;

  const statusBadgeClass =
    profile.currentStatus === "Blocked"
      ? "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300"
      : profile.currentStatus === "Overstayed"
        ? "border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300"
        : profile.currentStatus === "Waiting"
          ? "border-orange-500/40 bg-orange-500/12 text-orange-700 dark:text-orange-300"
          : profile.currentStatus === "Inside"
            ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
            : "border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto border-border bg-card p-6 text-foreground sm:max-w-3xl lg:max-w-4xl"
        aria-label={`Vehicle Details Slide-Over for ${profile.displayPlate}`}
      >
        <SheetHeader className="border-b border-border/70 pb-4 pr-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle className="font-mono text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  {profile.displayPlate}
                </SheetTitle>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${statusBadgeClass}`}
                >
                  {profile.currentStatus}
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {profile.vehicleColor} {profile.vehicleTypeLabel}
                </Badge>
              </div>
              <SheetDescription className="text-xs text-muted-foreground">
                Visits, photos, videos and alerts for this vehicle.
              </SheetDescription>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              {onOpenFull360 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1.5 text-xs"
                  onClick={() => onOpenFull360(profile.displayPlate)}
                >
                  Open Full Vehicle 360°
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                className="gap-1.5 text-xs"
                onClick={() => setActiveTab("videos")}
              >
                <Video className="size-4" />
                View All Videos ({profile.linkedVideos.length})
              </Button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 text-left sm:grid-cols-4">
            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2.5">
              <p className="text-[10px] uppercase text-muted-foreground">Entry / Exit</p>
              <p className="mt-0.5 font-mono text-[11px] font-semibold text-foreground">
                In:{" "}
                {profile.entryTime
                  ? new Date(profile.entryTime).toLocaleString("en-IN", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })
                  : "—"}
              </p>
              <p className="font-mono text-[10px] text-muted-foreground">
                Out:{" "}
                {profile.exitTime
                  ? new Date(profile.exitTime).toLocaleString("en-IN", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })
                  : profile.currentStatus === "Inside"
                    ? "On-Premises"
                    : "—"}
              </p>
            </div>

            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2.5">
              <p className="text-[10px] uppercase text-muted-foreground">Location &amp; Gate</p>
              <p className="mt-0.5 truncate text-[11px] font-semibold text-foreground">
                <MapPin className="mr-1 inline size-3 text-primary" />
                {profile.currentLocation}
              </p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">
                {profile.gateUsed}
              </p>
            </div>

            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2.5">
              <p className="text-[10px] uppercase text-muted-foreground">Driver / Owner</p>
              <p className="mt-0.5 truncate text-[11px] font-semibold text-foreground">
                <User className="mr-1 inline size-3 text-primary" />
                {profile.driverName}
              </p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">
                {profile.driverContact}
              </p>
            </div>

            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2.5">
              <p className="text-[10px] uppercase text-muted-foreground">Security Status</p>
              <p className="mt-0.5 text-[11px] font-semibold text-foreground">
                {profile.securityStatus}
              </p>
              <p className="font-mono text-[10px] text-muted-foreground">
                {profile.matchingIncidents.length} Incidents · {profile.linkedVideos.length} Videos
              </p>
            </div>
          </div>
        </SheetHeader>

        {/* 7 Tabs inside Vehicle Details Slide-Over */}
        <nav
          role="tablist"
          aria-label="Vehicle Detail Tabs"
          className="my-4 flex items-center gap-1 overflow-x-auto rounded-lg border border-border/80 bg-ops-panel p-1"
        >
          {VEHICLE_DETAIL_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const count =
              tab.id === "timeline"
                ? profile.timelineItems.length
                : tab.id === "videos"
                  ? profile.linkedVideos.length
                  : tab.id === "images"
                    ? profile.linkedImages.length + profile.matchingDetections.length
                    : tab.id === "incidents"
                      ? profile.matchingIncidents.length
                      : tab.id === "gate_activity"
                        ? profile.matchingVisits.length
                        : undefined;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                }`}
              >
                <Icon className="size-3.5" />
                <span>{tab.label}</span>
                {count !== undefined && (
                  <span className="rounded bg-background/25 px-1 font-mono text-[10px]">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* 1. OVERVIEW */}
        {activeTab === "overview" && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-border/70 bg-ops-panel/60 p-4">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Registration &amp; Operational Profile
              </h3>
              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[10px] text-muted-foreground">Vehicle Number</dt>
                  <dd className="font-mono font-bold text-foreground">{profile.displayPlate}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Type</dt>
                  <dd className="font-semibold text-foreground">{profile.vehicleTypeLabel}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Registry Category</dt>
                  <dd className="text-foreground">
                    {profile.regVehicle?.vehicleCategory ?? "Visitor / Temporary"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Total Logged Visits</dt>
                  <dd className="font-mono font-bold text-primary">
                    {profile.matchingVisits.length}
                  </dd>
                </div>
              </dl>
              {profile.regVehicle?.notes && (
                <p className="rounded border border-border/60 bg-card/70 p-2.5 text-[11px] text-muted-foreground">
                  {profile.regVehicle.notes}
                </p>
              )}
              {profile.matchingBlacklist && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                  <p className="flex items-center gap-1.5 font-mono font-bold uppercase">
                    <ShieldAlert className="size-4" />
                    Active Blacklist Hold ({profile.matchingBlacklist.threatLevel})
                  </p>
                  <p className="mt-1">{profile.matchingBlacklist.reason}</p>
                </div>
              )}
            </div>

            <div className="space-y-3 rounded-xl border border-border/70 bg-ops-panel/60 p-4">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Latest ANPR Snapshot
              </h3>
              {profile.latestDet?.vehicleSnapshotUrl || profile.linkedImages[0]?.thumbnailUrl ? (
                <img
                  src={
                    profile.latestDet?.vehicleSnapshotUrl || profile.linkedImages[0]?.thumbnailUrl
                  }
                  alt={profile.displayPlate}
                  className="aspect-video w-full rounded-lg border border-border object-cover"
                />
              ) : (
                <div className="flex aspect-video items-center justify-center rounded-lg border border-border bg-secondary/40 text-xs text-muted-foreground">
                  No recent camera image captured
                </div>
              )}
              {profile.latestDet && (
                <p className="font-mono text-[10px] text-muted-foreground">
                  Camera: {profile.latestDet.cameraId} · {profile.latestDet.cameraName} · OCR{" "}
                  {profile.latestDet.confidence}%
                </p>
              )}
            </div>
          </div>
        )}

        {/* 2. TIMELINE */}
        {activeTab === "timeline" && (
          <div className="space-y-2.5">
            {profile.timelineItems.length > 0 ? (
              profile.timelineItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border/70 bg-ops-panel/60 px-3.5 py-2.5 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="outline"
                        className={`font-mono text-[9px] uppercase ${
                          item.tone === "critical"
                            ? "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                            : item.tone === "warning"
                              ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                              : item.tone === "positive"
                                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : "border-primary/40 bg-primary/10 text-primary"
                        }`}
                      >
                        {item.kind}
                      </Badge>
                      <span className="font-semibold text-foreground">{item.title}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">{item.detail}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                    {new Date(item.timestamp).toLocaleString("en-IN", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </span>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No chronological events recorded for {profile.displayPlate}.
              </p>
            )}
          </div>
        )}

        {/* 3. VIDEOS */}
        {activeTab === "videos" && (
          <div className="space-y-3">
            {profile.linkedVideos.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {profile.linkedVideos.map((vid) => (
                  <article
                    key={vid.id}
                    className="space-y-2 rounded-xl border border-border/70 bg-ops-panel/70 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="font-mono text-[9px] uppercase">
                        {vid.incidentCategory}
                      </Badge>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {vid.dateStr} · {vid.timeStr}
                      </span>
                    </div>
                    <video
                      src={vid.mediaUrl}
                      poster={vid.thumbnailUrl || undefined}
                      controls
                      playsInline
                      className="aspect-video w-full rounded-lg border border-border bg-black object-cover"
                    />
                    <p className="text-xs font-semibold text-foreground">{vid.title}</p>
                    <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-muted-foreground">
                      <span>
                        <Camera className="mr-1 inline size-3 text-primary" />
                        {vid.gateName}
                      </span>
                      <span>By: {vid.operatorName}</span>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-border/70 bg-ops-panel/60 py-10 text-center">
                <FileVideo2 className="mx-auto size-7 text-muted-foreground/60" />
                <p className="mt-2 text-xs font-medium text-foreground">
                  No videos linked to {profile.displayPlate} yet
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Capture or upload clips in the Mobile Capture PWA and tag this plate.
                </p>
              </div>
            )}
          </div>
        )}

        {/* 4. IMAGES */}
        {activeTab === "images" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {profile.linkedImages.map((img) => (
              <div
                key={img.id}
                className="space-y-1.5 rounded-xl border border-border/70 bg-ops-panel/60 p-2.5"
              >
                <img
                  src={img.thumbnailUrl || img.mediaUrl}
                  alt={img.title}
                  className="aspect-video w-full rounded-lg border border-border object-cover"
                />
                <p className="truncate text-xs font-semibold text-foreground">{img.title}</p>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {img.gateName} · {img.dateStr} {img.timeStr}
                </p>
              </div>
            ))}
            {profile.matchingDetections.map((det) => (
              <div
                key={det.id}
                className="space-y-1.5 rounded-xl border border-border/70 bg-ops-panel/60 p-2.5"
              >
                <img
                  src={det.vehicleSnapshotUrl}
                  alt={`${det.plateNumber} at ${det.cameraName}`}
                  className="aspect-video w-full rounded-lg border border-border object-cover"
                />
                <p className="truncate text-xs font-semibold text-foreground">
                  ANPR Frame ({det.confidence}% OCR)
                </p>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {det.cameraId} · {det.cameraName} ·{" "}
                  {new Date(det.detectionTimestamp).toLocaleString("en-IN")}
                </p>
              </div>
            ))}
            {profile.linkedImages.length === 0 && profile.matchingDetections.length === 0 && (
              <p className="col-span-full py-8 text-center text-xs text-muted-foreground">
                No images recorded for {profile.displayPlate} yet.
              </p>
            )}
          </div>
        )}

        {/* 5. INCIDENTS */}
        {activeTab === "incidents" && (
          <div className="space-y-2.5">
            {profile.matchingIncidents.length > 0 ? (
              profile.matchingIncidents.map((inc) => (
                <div
                  key={inc.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-ops-panel/60 px-3.5 py-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] text-muted-foreground">{inc.id}</span>
                      <Badge
                        variant="outline"
                        className={`font-mono text-[9px] uppercase ${
                          inc.severity === "Critical"
                            ? "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300"
                            : "border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {inc.severity}
                      </Badge>
                      <span className="font-semibold text-foreground">{inc.category}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">{inc.description}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {inc.gateName} · Assigned: {inc.assignedUser} · {inc.status}
                    </p>
                  </div>
                  {onSelectIncident && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => {
                        onOpenChange(false);
                        onSelectIncident(inc);
                      }}
                    >
                      Inspect Incident
                    </Button>
                  )}
                </div>
              ))
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="size-4" />
                <span>No open or historical incidents linked to {profile.displayPlate}.</span>
              </div>
            )}
          </div>
        )}

        {/* 6. SECURITY */}
        {activeTab === "security_checks" && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Permit Registry</p>
                <p className="mt-1 text-xs font-bold text-foreground">
                  {profile.regVehicle
                    ? `${profile.regVehicle.status} (${profile.regVehicle.vehicleCategory})`
                    : "Visitor / Unregistered"}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Blacklist Screening</p>
                <p className="mt-1 text-xs font-bold text-foreground">
                  {profile.matchingBlacklist ? "Flagged Blacklist" : "Clear (No BOLO Hit)"}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-3">
                <p className="text-[10px] uppercase text-muted-foreground">ANPR Verification</p>
                <p className="mt-1 font-mono text-xs font-bold text-foreground">
                  {
                    profile.matchingDetections.filter(
                      (d) =>
                        d.verificationStatus === "verified" ||
                        d.verificationStatus === "manually_corrected",
                    ).length
                  }
                  /{profile.matchingDetections.length} Verified
                </p>
              </div>
            </div>

            {profile.matchingAlerts.length > 0 ? (
              profile.matchingAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-mono font-bold text-rose-700 dark:text-rose-400">
                      {alert.threatLevel} · {alert.status}
                    </p>
                    <p className="text-foreground">{alert.reason}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {alert.cameraName} ·{" "}
                      {new Date(alert.detectionTimestamp).toLocaleString("en-IN")}
                    </p>
                  </div>
                  {alert.status === "UNACKNOWLEDGED" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      onClick={() => acknowledgeAlert(alert.id)}
                    >
                      Acknowledge Alert
                    </Button>
                  )}
                </div>
              ))
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="size-4" />
                <span>Zero active security holds for {profile.displayPlate}.</span>
              </div>
            )}
          </div>
        )}

        {/* 7. GATE ACTIVITY */}
        {activeTab === "gate_activity" && (
          <div className="space-y-2.5">
            {profile.matchingVisits.length > 0 ? (
              profile.matchingVisits.map((v) => (
                <div
                  key={v.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-ops-panel/60 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onOpenChange(false);
                          onSelectGateCamera?.(v.entryCameraId);
                        }}
                        className="font-mono font-bold text-primary hover:underline"
                      >
                        {v.entryCameraName} ({v.entryCameraId})
                      </button>
                      {v.exitCameraName && (
                        <>
                          <span className="text-muted-foreground">→</span>
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                            {v.exitCameraName}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                      Entered {new Date(v.entryTimestamp).toLocaleString("en-IN")} · Dwell{" "}
                      <Clock className="mx-0.5 inline size-3" />
                      {v.durationFormatted ??
                        formatDurationHoursMins(
                          v.durationMinutes ??
                            Math.max(
                              1,
                              Math.round(
                                (Date.now() - new Date(v.entryTimestamp).getTime()) / 60000,
                              ),
                            ),
                        )}
                    </p>
                  </div>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    Barrier: {v.barrierAction}
                  </Badge>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No gate crossing records found for {profile.displayPlate}.
              </p>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
