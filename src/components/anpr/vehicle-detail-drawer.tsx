import {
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useANPR } from "@/lib/anpr/anpr-context";
import { formatDurationHoursMins, normalizePlateKey } from "@/lib/anpr/analytics-engine";
import { normalizeVehicleType, VEHICLE_TYPE_LABELS } from "@/lib/anpr/anpr-types";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";

export type VehicleDetailTabId =
  "overview" | "images" | "videos" | "gate_activity" | "security_checks" | "movement_history";

const VEHICLE_DETAIL_TABS: Array<{
  id: VehicleDetailTabId;
  label: string;
  icon: typeof Car;
}> = [
  { id: "overview", label: "Overview", icon: Car },
  { id: "images", label: "Images", icon: ImageIcon },
  { id: "videos", label: "Videos", icon: FileVideo2 },
  { id: "gate_activity", label: "Gate Activity", icon: DoorOpen },
  { id: "security_checks", label: "Security Checks", icon: ShieldCheck },
  { id: "movement_history", label: "Movement History", icon: History },
];

export function VehicleDetailDrawer({
  plateNumber,
  initialTab = "overview",
  open,
  onOpenChange,
  onSelectGateCamera,
}: {
  plateNumber: string | null;
  initialTab?: VehicleDetailTabId | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectGateCamera?: ((cameraId: string) => void) | undefined;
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
        ? "BLOCKED"
        : activeVisit?.isOverstay
          ? "OVERSTAYED"
          : activeVisit
            ? "INSIDE"
            : "OUTSIDE";

    const securityStatus = matchingBlacklist
      ? `Blacklisted (${matchingBlacklist.threatLevel})`
      : regVehicle?.status === "Expired" || regVehicle?.status === "Revoked"
        ? `Denied (${regVehicle.status} Permit)`
        : matchingAlerts.some((a) => a.status === "UNACKNOWLEDGED")
          ? "Security Alert Active"
          : latestDet?.verificationStatus === "manual_verification_required" ||
              latestDet?.verificationStatus === "review_recommended"
            ? "Security Check Pending"
            : "Verified & Cleared";

    const currentLocation = activeVisit
      ? `${activeVisit.entryCameraName} Compound (${regVehicle?.departmentOrFlat || latestDet?.zone || "Active Zone"})`
      : latestVisit?.exitCameraName
        ? `Departed via ${latestVisit.exitCameraName}`
        : latestDet?.cameraLocation || "Perimeter Archive";

    const gateUsed = latestVisit
      ? latestVisit.exitCameraName
        ? `${latestVisit.entryCameraName} → ${latestVisit.exitCameraName}`
        : latestVisit.entryCameraName
      : latestDet?.cameraName || "N/A";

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
      linkedVideos,
      linkedImages,
      linkedMedia,
      latestDet,
    };
  }, [
    plateNumber,
    plateKey,
    vehicles,
    visits,
    detections,
    blacklist,
    securityAlerts,
    getMediaForVehicle,
  ]);

  if (!open || !plateNumber || !profile) return null;

  const statusBadgeClass =
    profile.currentStatus === "BLOCKED"
      ? "border-rose-500/40 bg-rose-500/15 text-rose-400"
      : profile.currentStatus === "OVERSTAYED"
        ? "border-amber-500/40 bg-amber-500/15 text-amber-400"
        : profile.currentStatus === "INSIDE"
          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
          : "border-cyan-500/40 bg-cyan-500/15 text-cyan-400";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-5xl max-h-[92vh] overflow-y-auto border-border bg-card p-5 text-foreground"
        aria-label={`Vehicle Detail Page for ${profile.displayPlate}`}
      >
        <DialogHeader className="border-b border-border/70 pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="font-mono text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  {profile.displayPlate}
                </DialogTitle>
                <span
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${statusBadgeClass}`}
                >
                  {profile.currentStatus}
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {profile.vehicleColor} {profile.vehicleTypeLabel}
                </Badge>
              </div>
              <DialogDescription className="text-xs text-muted-foreground">
                Complete Vehicle Lifecycle · Entry/Exit Timeline, Gate Activity, Linked Videos,
                Photos &amp; Security Checks
              </DialogDescription>
            </div>

            <Button
              type="button"
              size="sm"
              className="gap-1.5 text-xs shrink-0"
              onClick={() => setActiveTab("videos")}
            >
              <Video className="size-4" />
              View All Videos ({profile.linkedVideos.length})
            </Button>
          </div>

          {/* Vehicle Metadata Summary Grid */}
          <div className="mt-3 grid grid-cols-2 gap-2 text-left sm:grid-cols-4">
            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2.5">
              <p className="text-[9px] uppercase text-muted-foreground">Entry / Exit Time</p>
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
                  : profile.currentStatus === "INSIDE"
                    ? "On-Premises"
                    : "—"}
              </p>
            </div>

            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2.5">
              <p className="text-[9px] uppercase text-muted-foreground">
                Current Location &amp; Gate
              </p>
              <p className="mt-0.5 truncate text-[11px] font-semibold text-foreground">
                <MapPin className="mr-1 inline size-3 text-primary" />
                {profile.currentLocation}
              </p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">
                Gate: {profile.gateUsed}
              </p>
            </div>

            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2.5">
              <p className="text-[9px] uppercase text-muted-foreground">Driver Details</p>
              <p className="mt-0.5 truncate text-[11px] font-semibold text-foreground">
                <User className="mr-1 inline size-3 text-primary" />
                {profile.driverName}
              </p>
              <p className="truncate font-mono text-[10px] text-muted-foreground">
                {profile.driverContact} · {profile.departmentOrFlat}
              </p>
            </div>

            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2.5">
              <p className="text-[9px] uppercase text-muted-foreground">Security Status</p>
              <p className="mt-0.5 text-[11px] font-semibold text-foreground">
                {profile.securityStatus}
              </p>
              <p className="font-mono text-[10px] text-muted-foreground">
                {profile.linkedVideos.length} Videos ·{" "}
                {profile.linkedImages.length + profile.matchingDetections.length} Images
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* 6 Tabs inside Vehicle Page */}
        <nav
          role="tablist"
          aria-label="Vehicle Detail Tabs"
          className="flex items-center gap-1 overflow-x-auto rounded-lg border border-border/80 bg-ops-panel p-1"
        >
          {VEHICLE_DETAIL_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const count =
              tab.id === "videos"
                ? profile.linkedVideos.length
                : tab.id === "images"
                  ? profile.linkedImages.length + profile.matchingDetections.length
                  : tab.id === "movement_history"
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
                  <span className="rounded bg-background/30 px-1 font-mono text-[10px]">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-border/70 bg-ops-panel/60 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground font-mono">
                Vehicle Registration &amp; Operational Profile
              </h3>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-[10px] text-muted-foreground">Vehicle Number</dt>
                  <dd className="font-mono font-bold text-foreground">{profile.displayPlate}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-muted-foreground">Classification</dt>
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
                  <dd className="font-mono font-bold text-cyan-400">
                    {profile.matchingVisits.length}
                  </dd>
                </div>
              </dl>
              {profile.regVehicle?.notes && (
                <p className="rounded border border-border/60 bg-card/60 p-2 text-[11px] text-muted-foreground">
                  {profile.regVehicle.notes}
                </p>
              )}
              {profile.matchingBlacklist && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
                  <p className="font-mono font-bold uppercase flex items-center gap-1.5">
                    <ShieldAlert className="size-4" />
                    ACTIVE BLACKLIST HOLD ({profile.matchingBlacklist.threatLevel})
                  </p>
                  <p className="mt-1">{profile.matchingBlacklist.reason}</p>
                </div>
              )}
            </div>

            <div className="space-y-3 rounded-xl border border-border/70 bg-ops-panel/60 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground font-mono">
                Latest ANPR Snapshot Preview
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

        {/* TAB 2: IMAGES */}
        {activeTab === "images" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {profile.linkedImages.map((img) => (
              <div
                key={img.id}
                className="rounded-xl border border-border/70 bg-ops-panel/60 p-2.5 space-y-1.5"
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
                className="rounded-xl border border-border/70 bg-ops-panel/60 p-2.5 space-y-1.5"
              >
                <img
                  src={det.vehicleSnapshotUrl}
                  alt={`${det.plateNumber} at ${det.cameraName}`}
                  className="aspect-video w-full rounded-lg border border-border object-cover"
                />
                <p className="truncate text-xs font-semibold text-foreground">
                  ANPR Optical Frame ({det.confidence}% OCR)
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

        {/* TAB 3: VIDEOS */}
        {activeTab === "videos" && (
          <div className="space-y-3">
            {profile.linkedVideos.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {profile.linkedVideos.map((vid) => (
                  <article
                    key={vid.id}
                    className="rounded-xl border border-border/70 bg-ops-panel/70 p-3 space-y-2"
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
                    {(vid.incidentRemarks || vid.notes) && (
                      <p className="text-[11px] text-muted-foreground">
                        {vid.incidentRemarks || vid.notes}
                      </p>
                    )}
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
                  Capture or upload video from the Mobile Capture PWA and attach this vehicle plate.
                </p>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: GATE ACTIVITY */}
        {activeTab === "gate_activity" && (
          <div className="space-y-2">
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
                          <span className="font-mono font-semibold text-emerald-400">
                            {v.exitCameraName}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                      Entered {new Date(v.entryTimestamp).toLocaleString("en-IN")}
                      {v.exitTimestamp
                        ? ` · Exited ${new Date(v.exitTimestamp).toLocaleString("en-IN")}`
                        : " · Still inside perimeter"}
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

        {/* TAB 5: SECURITY CHECKS */}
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
                  {profile.matchingBlacklist ? "FLAGGED BLACKLIST" : "Clear (No BOLO Hit)"}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-3">
                <p className="text-[10px] uppercase text-muted-foreground">ANPR Verifications</p>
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
                    <p className="font-mono font-bold text-rose-400">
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
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-400">
                <CheckCircle2 className="size-4" />
                <span>Zero active security holds or BOLO alerts for {profile.displayPlate}.</span>
              </div>
            )}
          </div>
        )}

        {/* TAB 6: MOVEMENT HISTORY */}
        {activeTab === "movement_history" && (
          <div className="overflow-x-auto">
            {profile.matchingVisits.length > 0 ? (
              <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border/70 font-mono text-[10px] uppercase text-muted-foreground">
                    <th className="py-2 pr-3">Session ID</th>
                    <th className="px-2 py-2">Entry</th>
                    <th className="px-2 py-2">Exit</th>
                    <th className="px-2 py-2">Duration</th>
                    <th className="px-2 py-2">Status</th>
                    <th className="pl-2 py-2 text-right">Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {profile.matchingVisits.map((v) => {
                    const liveMins =
                      v.durationMinutes ??
                      Math.max(
                        1,
                        Math.round((Date.now() - new Date(v.entryTimestamp).getTime()) / 60000),
                      );
                    return (
                      <tr key={v.id}>
                        <td className="py-2 pr-3 font-mono text-[11px] font-semibold">{v.id}</td>
                        <td className="px-2 py-2 font-mono text-[10px]">
                          {new Date(v.entryTimestamp).toLocaleString("en-IN")}
                          <div className="text-muted-foreground">{v.entryCameraName}</div>
                        </td>
                        <td className="px-2 py-2 font-mono text-[10px]">
                          {v.exitTimestamp
                            ? new Date(v.exitTimestamp).toLocaleString("en-IN")
                            : "Inside"}
                          {v.exitCameraName && (
                            <div className="text-muted-foreground">{v.exitCameraName}</div>
                          )}
                        </td>
                        <td className="px-2 py-2 font-mono">
                          <Clock className="mr-1 inline size-3 text-muted-foreground" />
                          {v.durationFormatted ?? formatDurationHoursMins(liveMins)}
                        </td>
                        <td className="px-2 py-2 font-mono text-[10px]">
                          {v.isOverstay ? "OVERSTAY" : v.status}
                        </td>
                        <td className="pl-2 py-2 text-right font-mono">₹{v.parkingCharge}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No historical visit sessions recorded for {profile.displayPlate}.
              </p>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
