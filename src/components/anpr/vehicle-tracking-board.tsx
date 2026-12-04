import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Camera,
  Car,
  CheckCircle2,
  ChevronRight,
  Clock,
  DoorClosed,
  DoorOpen,
  FileSpreadsheet,
  FileVideo2,
  Flame,
  ScanLine,
  Search,
  ShieldAlert,
  Smartphone,
  Timer,
  Truck,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useANPR } from "@/lib/anpr/anpr-context";
import {
  VEHICLE_TYPE_LABELS,
  normalizeVehicleType,
  type DetectionRecord,
  type VehicleType,
} from "@/lib/anpr/anpr-types";
import type { CommandCenterGateMetric } from "@/lib/anpr/analytics-types";
import { normalizePlateKey } from "@/lib/anpr/analytics-engine";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";
import {
  INSIDE_OUTSIDE_FILTERS,
  type InsideOutsideFilterMode,
} from "@/lib/anpr/video-evidence-types";

const PASSENGER_SET = new Set<VehicleType>(["Car", "SUV"]);
const COMMERCIAL_SET = new Set<VehicleType>(["Commercial", "Van", "Auto Rickshaw"]);
const HEAVY_SET = new Set<VehicleType>(["Truck", "Bus"]);

export interface UnifiedVehicleTrackingRow {
  key: string;
  plateNumber: string;
  normalizedPlate: string;
  vehicleType: VehicleType;
  vehicleColor: string;
  status: "INSIDE" | "OUTSIDE" | "OVERSTAYED" | "BLOCKED";
  gateName: string;
  cameraId: string;
  cameraLocation: string;
  lastTimestamp: string;
  entryTime?: string | undefined;
  exitTime?: string | undefined;
  dwellLabel: string;
  driverName?: string | undefined;
  isRegistered: boolean;
  isBlacklisted: boolean;
  confidence?: number | undefined;
  verificationLabel: string;
  videoCount: number;
  imageCount: number;
  linkedDetection?: DetectionRecord | undefined;
}

export function QuickActionCommandStrip({
  activeFilter,
  insideCount,
  outsideCount,
  alertsCount,
  queueCount,
  onFilterVehicles,
  onOpenLiveCameras,
  onOpenAlerts,
  onOpenGateQueues,
  onOpenReports,
  onOpenHeatMaps,
  onOpenMobileCapture,
}: {
  activeFilter: InsideOutsideFilterMode;
  insideCount: number;
  outsideCount: number;
  alertsCount: number;
  queueCount: number;
  onFilterVehicles: (mode: InsideOutsideFilterMode) => void;
  onOpenLiveCameras: () => void;
  onOpenAlerts: () => void;
  onOpenGateQueues: () => void;
  onOpenReports: () => void;
  onOpenHeatMaps: () => void;
  onOpenMobileCapture: () => void;
}) {
  const buttons: Array<{
    id: string;
    label: string;
    sublabel: string;
    icon: typeof Car;
    active?: boolean;
    isNav?: boolean;
    tone: string;
    onClick: () => void;
  }> = [
    {
      id: "qa-inside",
      label: "Vehicles Inside",
      sublabel: `${insideCount} on-site`,
      icon: DoorOpen,
      active: activeFilter === "INSIDE",
      tone: "border-emerald-600/35 bg-emerald-50/80 text-emerald-700 hover:bg-emerald-100/80 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:bg-emerald-500/15",
      onClick: () => onFilterVehicles("INSIDE"),
    },
    {
      id: "qa-outside",
      label: "Vehicles Outside",
      sublabel: `${outsideCount} exited`,
      icon: DoorClosed,
      active: activeFilter === "OUTSIDE",
      tone: "border-sky-600/35 bg-sky-50/80 text-sky-700 hover:bg-sky-100/80 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-400 dark:hover:bg-sky-500/15",
      onClick: () => onFilterVehicles("OUTSIDE"),
    },
    {
      id: "qa-cameras",
      label: "Live Cameras",
      sublabel: "Open monitoring wall",
      icon: Camera,
      isNav: true,
      tone: "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15",
      onClick: onOpenLiveCameras,
    },
    {
      id: "qa-alerts",
      label: "Security Alerts",
      sublabel: `${alertsCount} active alerts`,
      icon: ShieldAlert,
      isNav: true,
      tone:
        alertsCount > 0
          ? "border-rose-600/40 bg-rose-50/90 text-rose-700 hover:bg-rose-100/80 dark:border-rose-500/50 dark:bg-rose-500/15 dark:text-rose-400 dark:hover:bg-rose-500/20"
          : "border-border/80 bg-card text-foreground hover:bg-secondary",
      onClick: onOpenAlerts,
    },
    {
      id: "qa-queues",
      label: "Gate Queues",
      sublabel: `${queueCount} waiting now`,
      icon: Users,
      isNav: true,
      tone: "border-amber-600/35 bg-amber-50/85 text-amber-800 hover:bg-amber-100/80 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-400 dark:hover:bg-amber-500/15",
      onClick: onOpenGateQueues,
    },
    {
      id: "qa-commercial",
      label: "Commercial Vehicles",
      sublabel: "Fleet & delivery",
      icon: Truck,
      active: activeFilter === "COMMERCIAL",
      tone: "border-pink-600/35 bg-pink-50/80 text-pink-700 hover:bg-pink-100/80 dark:border-pink-500/40 dark:bg-pink-500/10 dark:text-pink-400 dark:hover:bg-pink-500/15",
      onClick: () => onFilterVehicles("COMMERCIAL"),
    },
    {
      id: "qa-heavy",
      label: "Heavy Vehicles",
      sublabel: "Trucks & buses",
      icon: Truck,
      active: activeFilter === "HEAVY",
      tone: "border-red-600/35 bg-red-50/80 text-red-700 hover:bg-red-100/80 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/15",
      onClick: () => onFilterVehicles("HEAVY"),
    },
    {
      id: "qa-passenger",
      label: "Passenger Vehicles",
      sublabel: "Cars & SUVs",
      icon: Car,
      active: activeFilter === "PASSENGER",
      tone: "border-indigo-600/35 bg-indigo-50/80 text-indigo-700 hover:bg-indigo-100/80 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-400 dark:hover:bg-indigo-500/15",
      onClick: () => onFilterVehicles("PASSENGER"),
    },
    {
      id: "qa-reports",
      label: "Reports",
      sublabel: "Exports & audit",
      icon: FileSpreadsheet,
      isNav: true,
      tone: "border-border/80 bg-card text-foreground hover:bg-secondary",
      onClick: onOpenReports,
    },
    {
      id: "qa-heatmaps",
      label: "Heat Maps",
      sublabel: "24h intensity",
      icon: Flame,
      isNav: true,
      tone: "border-orange-600/35 bg-orange-50/80 text-orange-700 hover:bg-orange-100/80 dark:border-orange-500/40 dark:bg-orange-500/10 dark:text-orange-400 dark:hover:bg-orange-500/15",
      onClick: onOpenHeatMaps,
    },
    {
      id: "qa-mobile",
      label: "Mobile Capture PWA",
      sublabel: "Field phone stream",
      icon: Smartphone,
      isNav: true,
      tone: "border-cyan-600/35 bg-cyan-50/80 text-cyan-800 hover:bg-cyan-100/80 dark:border-cyan-500/40 dark:bg-cyan-500/10 dark:text-cyan-400 dark:hover:bg-cyan-500/15",
      onClick: onOpenMobileCapture,
    },
  ];

  return (
    <section
      aria-label="Quick command actions"
      className="rounded-xl border border-border/90 bg-card p-3 shadow-xs"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Quick Actions
          </span>
          <span className="hidden text-[11px] text-muted-foreground sm:inline">
            · Tap any button below to view matching vehicles or open its live screen
          </span>
        </div>
        <span className="font-mono text-[9px] text-primary md:hidden">Swipe horizontally →</span>
      </div>
      <div className="flex snap-x items-stretch gap-2 overflow-x-auto pb-1.5 md:grid md:grid-cols-3 md:overflow-visible md:pb-0 lg:grid-cols-4 xl:grid-cols-6">
        {buttons.map((btn) => {
          const Icon = btn.icon;
          return (
            <button
              key={btn.id}
              type="button"
              onClick={btn.onClick}
              aria-pressed={btn.active}
              className={`group flex min-h-[52px] min-w-[168px] shrink-0 snap-start items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-all md:min-w-0 md:shrink ${
                btn.active ? "ring-2 ring-primary/70 shadow-sm " : ""
              }${btn.tone}`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold leading-snug">{btn.label}</p>
                  <p className="font-mono text-[9px] opacity-85">{btn.sublabel}</p>
                </div>
              </div>
              {btn.active ? (
                <span className="shrink-0 rounded bg-primary px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase text-primary-foreground">
                  Open
                </span>
              ) : btn.isNav ? (
                <ChevronRight
                  className="size-3.5 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
                  aria-hidden="true"
                />
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function formatDwellMinutes(mins: number): string {
  if (mins <= 0) return "--";
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function useUnifiedVehicleTrackingData({
  gateMetrics = [],
}: {
  gateMetrics?: CommandCenterGateMetric[] | undefined;
}) {
  const { detections } = useANPR();
  const { cameras } = useCameraPlatform();
  const { visits, vehicles, blacklist } = useRegistry();
  const { getMediaForVehicle } = useVideoEvidence();

  const cameraDirectionById = useMemo(
    () => new Map(cameras.map((c) => [c.cameraId, c.direction])),
    [cameras],
  );

  const blockedSet = useMemo(() => {
    const s = new Set<string>();
    blacklist
      .filter((b) => b.status === "ACTIVE")
      .forEach((b) => s.add(normalizePlateKey(b.normalizedPlate || b.vehicleNumber)));
    return s;
  }, [blacklist]);

  const registeredMap = useMemo(() => {
    const map = new Map<string, (typeof vehicles)[number]>();
    vehicles.forEach((v) =>
      map.set(normalizePlateKey(v.normalizedPlate || v.registrationNumber), v),
    );
    return map;
  }, [vehicles]);

  const latestVisitByPlate = useMemo(() => {
    const map = new Map<string, (typeof visits)[number]>();
    visits.forEach((v) => {
      const key = normalizePlateKey(v.normalizedPlate || v.plateNumber);
      if (!map.has(key)) map.set(key, v);
    });
    return map;
  }, [visits]);

  const summaryCounts = useMemo(() => {
    let inside = 0;
    let exitedToday = 0;
    let overstayed = 0;
    const todayKey = new Date().toISOString().slice(0, 10);
    visits.forEach((v) => {
      if (v.status === "ACTIVE") {
        inside += 1;
        if (v.isOverstay) overstayed += 1;
      }
      if (v.status === "COMPLETED" && (v.exitTimestamp ?? v.entryTimestamp).startsWith(todayKey)) {
        exitedToday += 1;
      }
    });
    const waitingQueue = gateMetrics.reduce((acc, g) => acc + g.queueLength, 0);
    return {
      inside,
      outside: Math.max(exitedToday, visits.filter((v) => v.status === "COMPLETED").length),
      overstayed,
      blocked: blockedSet.size,
      waitingQueue,
    };
  }, [visits, gateMetrics, blockedSet]);

  const allUnifiedRows = useMemo<UnifiedVehicleTrackingRow[]>(() => {
    const rowMap = new Map<string, UnifiedVehicleTrackingRow>();

    detections
      .filter((d) => !d.isDuplicateSuppressed)
      .forEach((d) => {
        const norm = normalizePlateKey(d.plateNumber);
        if (!norm || rowMap.has(norm)) return;
        const visit = latestVisitByPlate.get(norm);
        const reg = registeredMap.get(norm);
        const isBlacklisted = blockedSet.has(norm);
        const media = getMediaForVehicle(d.plateNumber);
        const camDir = cameraDirectionById.get(d.cameraId);

        let status: UnifiedVehicleTrackingRow["status"] = "OUTSIDE";
        if (isBlacklisted) status = "BLOCKED";
        else if (visit?.status === "ACTIVE" && visit.isOverstay) status = "OVERSTAYED";
        else if (visit?.status === "ACTIVE" || camDir === "Entry") status = "INSIDE";

        rowMap.set(norm, {
          key: d.id,
          plateNumber: d.plateNumber,
          normalizedPlate: norm,
          vehicleType: normalizeVehicleType(d.vehicleType),
          vehicleColor: d.vehicleColor,
          status,
          gateName: visit?.entryCameraName || d.zone,
          cameraId: d.cameraId,
          cameraLocation: d.cameraLocation,
          lastTimestamp: d.detectionTimestamp,
          entryTime: visit?.entryTimestamp,
          exitTime: visit?.exitTimestamp ?? undefined,
          dwellLabel: visit
            ? formatDwellMinutes(
                visit.status === "COMPLETED"
                  ? (visit.durationMinutes ?? 0)
                  : Math.max(
                      1,
                      Math.round((Date.now() - new Date(visit.entryTimestamp).getTime()) / 60000),
                    ),
              )
            : "--",
          driverName: reg?.ownerName,
          isRegistered: Boolean(reg),
          isBlacklisted,
          confidence: d.confidence,
          verificationLabel: d.verificationStatus.replace(/_/g, " "),
          videoCount: media.filter((m) => m.mediaType !== "image").length,
          imageCount: media.filter((m) => m.mediaType === "image").length,
          linkedDetection: d,
        });
      });

    visits.forEach((v) => {
      const norm = normalizePlateKey(v.normalizedPlate || v.plateNumber);
      if (!norm || rowMap.has(norm)) return;
      const reg = registeredMap.get(norm);
      const isBlacklisted = blockedSet.has(norm);
      const media = getMediaForVehicle(v.plateNumber);

      let status: UnifiedVehicleTrackingRow["status"] = "OUTSIDE";
      if (isBlacklisted) status = "BLOCKED";
      else if (v.status === "ACTIVE" && v.isOverstay) status = "OVERSTAYED";
      else if (v.status === "ACTIVE") status = "INSIDE";

      rowMap.set(norm, {
        key: v.id,
        plateNumber: v.plateNumber,
        normalizedPlate: norm,
        vehicleType: normalizeVehicleType(v.vehicleType),
        vehicleColor: v.vehicleColor || reg?.vehicleColor || "Silver",
        status,
        gateName: v.entryCameraName,
        cameraId: v.entryCameraId,
        cameraLocation: v.entryCameraName,
        lastTimestamp: v.exitTimestamp ?? v.entryTimestamp,
        entryTime: v.entryTimestamp,
        exitTime: v.exitTimestamp ?? undefined,
        dwellLabel: formatDwellMinutes(
          v.status === "COMPLETED"
            ? (v.durationMinutes ?? 0)
            : Math.max(1, Math.round((Date.now() - new Date(v.entryTimestamp).getTime()) / 60000)),
        ),
        driverName: reg?.ownerName,
        isRegistered: Boolean(reg),
        isBlacklisted,
        verificationLabel: status === "BLOCKED" ? "BLACKLISTED" : status,
        videoCount: media.filter((m) => m.mediaType !== "image").length,
        imageCount: media.filter((m) => m.mediaType === "image").length,
      });
    });

    blacklist
      .filter((b) => b.status === "ACTIVE")
      .forEach((b) => {
        const norm = normalizePlateKey(b.normalizedPlate || b.vehicleNumber);
        if (!norm || rowMap.has(norm)) return;
        const reg = registeredMap.get(norm);
        const media = getMediaForVehicle(b.vehicleNumber);
        rowMap.set(norm, {
          key: b.id,
          plateNumber: b.vehicleNumber,
          normalizedPlate: norm,
          vehicleType: normalizeVehicleType(reg?.vehicleType ?? "Car"),
          vehicleColor: reg?.vehicleColor ?? "Unknown",
          status: "BLOCKED",
          gateName: "Perimeter Security",
          cameraId: "CAM-01",
          cameraLocation: b.reason,
          lastTimestamp: b.createdAt,
          dwellLabel: "--",
          isRegistered: Boolean(reg),
          isBlacklisted: true,
          verificationLabel: `${b.threatLevel} BOLO`,
          videoCount: media.filter((m) => m.mediaType !== "image").length,
          imageCount: media.filter((m) => m.mediaType === "image").length,
        });
      });

    return Array.from(rowMap.values()).sort(
      (a, b) => new Date(b.lastTimestamp).getTime() - new Date(a.lastTimestamp).getTime(),
    );
  }, [
    detections,
    visits,
    registeredMap,
    blockedSet,
    latestVisitByPlate,
    blacklist,
    getMediaForVehicle,
    cameraDirectionById,
  ]);

  return {
    detections,
    blockedSet,
    registeredMap,
    latestVisitByPlate,
    cameraDirectionById,
    getMediaForVehicle,
    summaryCounts,
    allUnifiedRows,
  };
}

function filterUnifiedRows({
  allUnifiedRows,
  filterMode,
  searchTerm,
  selectedCameraId = "ALL",
  selectedVehicleType = "ALL",
}: {
  allUnifiedRows: UnifiedVehicleTrackingRow[];
  filterMode: InsideOutsideFilterMode;
  searchTerm: string;
  selectedCameraId?: string | undefined;
  selectedVehicleType?: VehicleType | "ALL" | undefined;
}) {
  const query = searchTerm.trim().toLowerCase();
  return allUnifiedRows.filter((row) => {
    if (selectedCameraId !== "ALL" && row.cameraId !== selectedCameraId) return false;
    if (selectedVehicleType !== "ALL" && row.vehicleType !== selectedVehicleType) return false;

    if (filterMode === "INSIDE" && row.status !== "INSIDE" && row.status !== "OVERSTAYED") {
      return false;
    }
    if (filterMode === "OUTSIDE" && row.status !== "OUTSIDE") return false;
    if (filterMode === "OVERSTAYED" && row.status !== "OVERSTAYED") return false;
    if (filterMode === "BLOCKED" && !row.isBlacklisted) return false;
    if (filterMode === "COMMERCIAL" && !COMMERCIAL_SET.has(row.vehicleType)) return false;
    if (filterMode === "HEAVY" && !HEAVY_SET.has(row.vehicleType)) return false;
    if (filterMode === "PASSENGER" && !PASSENGER_SET.has(row.vehicleType)) return false;
    if (filterMode === "TWO_WHEELER" && row.vehicleType !== "Motorcycle") return false;

    if (!query) return true;
    return [
      row.plateNumber,
      row.vehicleType,
      VEHICLE_TYPE_LABELS[row.vehicleType],
      row.gateName,
      row.cameraId,
      row.cameraLocation,
      row.driverName ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(query);
  });
}

const SPOTLIGHT_META: Record<
  InsideOutsideFilterMode,
  { title: string; subtitle: string; badgeClass: string }
> = {
  ALL: {
    title: "All Tracked Vehicles",
    subtitle: "Complete fleet & visitor vehicle stream",
    badgeClass: "border-primary/40 bg-primary/10 text-primary",
  },
  INSIDE: {
    title: "Vehicles Currently Inside Premises",
    subtitle: "Active vehicles currently parked or moving inside site gates",
    badgeClass:
      "border-emerald-600/35 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-400",
  },
  OUTSIDE: {
    title: "Vehicles Outside / Exited",
    subtitle: "Vehicles that have exited or are currently off-premises",
    badgeClass:
      "border-sky-600/35 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-400",
  },
  OVERSTAYED: {
    title: "Overstayed Vehicles",
    subtitle: "Vehicles exceeding allowed parking dwell duration threshold",
    badgeClass: "border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400",
  },
  BLOCKED: {
    title: "Blocked / Blacklisted Vehicles",
    subtitle: "Restricted plates flagged under BOLO or access hold",
    badgeClass: "border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400",
  },
  COMMERCIAL: {
    title: "Commercial Fleet & Delivery Vehicles",
    subtitle: "Vans, commercial goods carriers, and auto rickshaws",
    badgeClass:
      "border-pink-600/35 bg-pink-50 text-pink-700 dark:border-pink-500/40 dark:bg-pink-500/15 dark:text-pink-400",
  },
  HEAVY: {
    title: "Heavy Vehicles (Trucks & Buses)",
    subtitle: "Heavy transport trucks, tankers, and shuttle buses",
    badgeClass:
      "border-red-600/35 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-400",
  },
  PASSENGER: {
    title: "Passenger Vehicles (Cars & SUVs)",
    subtitle: "Resident, employee, VIP, and visitor cars & SUVs",
    badgeClass:
      "border-indigo-600/35 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-400",
  },
  TWO_WHEELER: {
    title: "Two Wheelers",
    subtitle: "Motorcycles and scooters detected across entry/exit lanes",
    badgeClass:
      "border-cyan-600/35 bg-cyan-50 text-cyan-700 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-400",
  },
};

export function QuickFilterSpotlightPanel({
  filterMode,
  selectedCameraId = "ALL",
  selectedVehicleType = "ALL",
  onClose,
  onOpenFullTracking,
  onSelectVehicle,
  onSelectGateCamera,
}: {
  filterMode: InsideOutsideFilterMode;
  selectedCameraId?: string | undefined;
  selectedVehicleType?: VehicleType | "ALL" | undefined;
  onClose: () => void;
  onOpenFullTracking: () => void;
  onSelectVehicle: (plateNumber: string, tab?: "overview" | "videos" | "images") => void;
  onSelectGateCamera?: ((cameraId: string) => void) | undefined;
}) {
  const { allUnifiedRows } = useUnifiedVehicleTrackingData({});
  const [localQuery, setLocalQuery] = useState("");

  const matchingRows = useMemo(
    () =>
      filterUnifiedRows({
        allUnifiedRows,
        filterMode,
        searchTerm: localQuery,
        selectedCameraId,
        selectedVehicleType,
      }),
    [allUnifiedRows, filterMode, localQuery, selectedCameraId, selectedVehicleType],
  );

  const meta = SPOTLIGHT_META[filterMode];

  return (
    <section
      aria-label="Quick action results"
      className="ops-glass-card rounded-xl border-2 border-primary/40 p-4 shadow-md"
    >
      <div className="flex flex-col justify-between gap-3 border-b border-border/70 pb-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${meta.badgeClass}`}
            >
              {matchingRows.length} VEHICLE{matchingRows.length === 1 ? "" : "S"}
            </span>
            <h2 className="text-sm font-bold text-foreground sm:text-base">{meta.title}</h2>
          </div>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {meta.subtitle} · Tap any plate for 6-tab lifecycle details &amp; linked videos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Filter shown plates..."
              aria-label="Filter spotlight vehicles"
              className="h-8 w-full pl-8 text-xs sm:w-44"
            />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={onOpenFullTracking}
          >
            Full Tracking Page
            <ChevronRight className="ml-1 size-3.5" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground"
            onClick={onClose}
            aria-label="Close quick filter view"
          >
            <X className="size-3.5" aria-hidden="true" />
            <span>Close</span>
          </Button>
        </div>
      </div>

      {matchingRows.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground">
          No vehicles match this category right now. Clear search or check another vehicle filter.
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {matchingRows.slice(0, 9).map((row) => {
            const ts = new Date(row.entryTime ?? row.lastTimestamp).toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            });
            return (
              <article
                key={row.key}
                className="flex flex-col justify-between gap-2.5 rounded-lg border border-border/80 bg-ops-panel/60 p-3 transition-colors hover:border-primary/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectVehicle(row.plateNumber, "overview")}
                      className="font-mono text-sm font-bold text-primary hover:underline"
                    >
                      {row.plateNumber}
                    </button>
                    <p className="mt-0.5 text-[11px] text-foreground">
                      {row.vehicleColor} {VEHICLE_TYPE_LABELS[row.vehicleType]}
                      {row.driverName ? ` · ${row.driverName}` : ""}
                    </p>
                  </div>
                  <Badge
                    variant={
                      row.status === "BLOCKED" || row.status === "OVERSTAYED"
                        ? "destructive"
                        : row.status === "INSIDE"
                          ? "default"
                          : "secondary"
                    }
                    className="font-mono text-[9px]"
                  >
                    {row.status}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2 text-[10px] text-muted-foreground">
                  {onSelectGateCamera ? (
                    <button
                      type="button"
                      onClick={() => onSelectGateCamera(row.cameraId)}
                      className="truncate font-mono text-cyan-700 hover:underline dark:text-cyan-400"
                    >
                      {row.gateName}
                    </button>
                  ) : (
                    <span className="truncate font-mono">{row.gateName}</span>
                  )}
                  <span className="shrink-0 font-mono">
                    {ts} · Stay {row.dwellLabel}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-8 flex-1 text-[11px]"
                    onClick={() => onSelectVehicle(row.plateNumber, "overview")}
                  >
                    View Profile
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1 px-2.5 font-mono text-[10px]"
                    onClick={() => onSelectVehicle(row.plateNumber, "videos")}
                  >
                    <FileVideo2 className="size-3 text-primary" aria-hidden="true" />
                    <span>Videos ({row.videoCount})</span>
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function InsideOutsideTrackingBoard({
  compactOverviewMode = false,
  filterMode,
  onFilterModeChange,
  searchTerm,
  onSearchTermChange,
  selectedCameraId = "ALL",
  selectedVehicleType = "ALL",
  gateMetrics = [],
  onSelectVehicle,
  onSelectDetection,
  onSelectGateCamera,
  onViewAll,
}: {
  compactOverviewMode?: boolean;
  filterMode: InsideOutsideFilterMode;
  onFilterModeChange: (mode: InsideOutsideFilterMode) => void;
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  selectedCameraId?: string | undefined;
  selectedVehicleType?: VehicleType | "ALL" | undefined;
  gateMetrics?: CommandCenterGateMetric[] | undefined;
  onSelectVehicle: (plateNumber: string, tab?: "overview" | "videos" | "images") => void;
  onSelectDetection?: ((detection: DetectionRecord) => void) | undefined;
  onSelectGateCamera?: ((cameraId: string) => void) | undefined;
  onViewAll?: (() => void) | undefined;
}) {
  const {
    detections,
    blockedSet,
    registeredMap,
    latestVisitByPlate,
    cameraDirectionById,
    getMediaForVehicle,
    summaryCounts,
    allUnifiedRows,
  } = useUnifiedVehicleTrackingData({ gateMetrics });

  const rowsToDisplay = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    // Critical compatibility invariant for existing Tab 1 Overview search tests:
    // When compactOverviewMode is active and filterMode is "ALL", preserve exact
    // sliced detection ordering and global filters so initial screen renders unique seed plates.
    if (compactOverviewMode && filterMode === "ALL") {
      const matchingDetections = detections
        .filter((d) => !d.isDuplicateSuppressed)
        .filter((d) => {
          if (selectedCameraId !== "ALL" && d.cameraId !== selectedCameraId) return false;
          if (
            selectedVehicleType !== "ALL" &&
            normalizeVehicleType(d.vehicleType) !== selectedVehicleType
          ) {
            return false;
          }
          if (!query) return true;
          return [
            d.plateNumber,
            d.vehicleType,
            VEHICLE_TYPE_LABELS[normalizeVehicleType(d.vehicleType)],
            d.cameraName,
            d.cameraLocation,
            d.zone,
            d.vehicleColor,
          ]
            .join(" ")
            .toLowerCase()
            .includes(query);
        })
        .slice(0, 8);

      return matchingDetections.map((d) => {
        const norm = normalizePlateKey(d.plateNumber);
        const visit = latestVisitByPlate.get(norm);
        const reg = registeredMap.get(norm);
        const isBlacklisted = blockedSet.has(norm);
        const media = getMediaForVehicle(d.plateNumber);
        const camDir = cameraDirectionById.get(d.cameraId);

        let status: UnifiedVehicleTrackingRow["status"] = "OUTSIDE";
        if (isBlacklisted) status = "BLOCKED";
        else if (visit?.status === "ACTIVE" && visit.isOverstay) status = "OVERSTAYED";
        else if (visit?.status === "ACTIVE" || camDir === "Entry") status = "INSIDE";

        return {
          key: d.id,
          plateNumber: d.plateNumber,
          normalizedPlate: norm,
          vehicleType: normalizeVehicleType(d.vehicleType),
          vehicleColor: d.vehicleColor,
          status,
          gateName: d.cameraName,
          cameraId: d.cameraId,
          cameraLocation: d.cameraLocation,
          lastTimestamp: d.detectionTimestamp,
          entryTime: visit?.entryTimestamp,
          exitTime: visit?.exitTimestamp ?? undefined,
          dwellLabel: visit
            ? formatDwellMinutes(
                visit.status === "COMPLETED"
                  ? (visit.durationMinutes ?? 0)
                  : Math.max(
                      1,
                      Math.round((Date.now() - new Date(visit.entryTimestamp).getTime()) / 60000),
                    ),
              )
            : "--",
          driverName: reg?.ownerName,
          isRegistered: Boolean(reg),
          isBlacklisted,
          confidence: d.confidence,
          verificationLabel: d.verificationStatus.replace(/_/g, " "),
          videoCount: media.filter((m) => m.mediaType !== "image").length,
          imageCount: media.filter((m) => m.mediaType === "image").length,
          linkedDetection: d,
        } satisfies UnifiedVehicleTrackingRow;
      });
    }

    const filtered = filterUnifiedRows({
      allUnifiedRows,
      filterMode,
      searchTerm,
      selectedCameraId,
      selectedVehicleType,
    });

    return compactOverviewMode ? filtered.slice(0, 12) : filtered;
  }, [
    compactOverviewMode,
    filterMode,
    searchTerm,
    detections,
    selectedCameraId,
    selectedVehicleType,
    allUnifiedRows,
    latestVisitByPlate,
    registeredMap,
    blockedSet,
    getMediaForVehicle,
    cameraDirectionById,
  ]);

  return (
    <section
      className="ops-glass-card rounded-xl border border-border/80"
      aria-label="Inside Outside Vehicle Tracking"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3.5 sm:px-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">Recent vehicle events</h2>
            <Badge
              variant="outline"
              className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400"
            >
              {summaryCounts.inside} Inside
            </Badge>
            <Badge
              variant="outline"
              className="font-mono text-[10px] text-sky-700 dark:text-sky-400"
            >
              {summaryCounts.outside} Exited
            </Badge>
            {summaryCounts.overstayed > 0 && (
              <Badge variant="destructive" className="font-mono text-[10px]">
                {summaryCounts.overstayed} Overstayed
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            One-click Inside / Outside tracking · click any vehicle plate to open complete 6-tab
            history, photos &amp; videos
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={
              compactOverviewMode ? "flex items-center gap-2 md:hidden" : "flex items-center gap-2"
            }
          >
            <Search className="size-3.5 text-muted-foreground" aria-hidden="true" />
            <Input
              id={compactOverviewMode ? "mobile-event-search" : "tracking-board-search"}
              autoComplete="off"
              value={searchTerm}
              onChange={(event) => onSearchTermChange(event.target.value)}
              placeholder="Search plate, gate, driver..."
              aria-label={
                compactOverviewMode
                  ? "Search demo vehicle events mobile"
                  : "Search vehicle tracking board"
              }
              className="h-8 w-40 border-border/70 bg-ops-panel text-xs sm:w-52"
            />
          </div>
          {onViewAll && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onViewAll}
              className="hidden text-xs text-muted-foreground hover:text-primary sm:inline-flex"
            >
              View all
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {/* Executive Quick Answer Strip + 9 1-Click Toggle Filters */}
      <div className="space-y-2.5 border-b border-border/70 bg-ops-panel/50 px-4 py-3 sm:px-5">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
          role="group"
          aria-label="One-click vehicle state and category filter"
        >
          {INSIDE_OUTSIDE_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filterMode === f.id}
              onClick={() => onFilterModeChange(f.id)}
              className={`shrink-0 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                filterMode === f.id
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "border border-border/80 bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-3 lg:grid-cols-6">
          <div className="flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-2.5 py-1.5">
            <DoorOpen
              className="size-3.5 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <span className="text-muted-foreground">Inside:</span>
            <span className="font-mono font-bold text-foreground">{summaryCounts.inside}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-2.5 py-1.5">
            <DoorClosed className="size-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span className="text-muted-foreground">Outside:</span>
            <span className="font-mono font-bold text-foreground">{summaryCounts.outside}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-2.5 py-1.5">
            <Timer className="size-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span className="text-muted-foreground">Overstayed:</span>
            <span className="font-mono font-bold text-foreground">{summaryCounts.overstayed}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-2.5 py-1.5">
            <AlertTriangle
              className="size-3.5 text-rose-600 dark:text-rose-400"
              aria-hidden="true"
            />
            <span className="text-muted-foreground">Blocked:</span>
            <span className="font-mono font-bold text-foreground">{summaryCounts.blocked}</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-2.5 py-1.5">
            <Users className="size-3.5 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
            <span className="text-muted-foreground">Waiting Queue:</span>
            <span className="font-mono font-bold text-foreground">
              {summaryCounts.waitingQueue}
            </span>
          </div>
          <div className="flex items-center gap-1.5 rounded-md border border-border/70 bg-card px-2.5 py-1.5">
            <Building2 className="size-3.5 text-primary" aria-hidden="true" />
            <span className="text-muted-foreground">Active Gates:</span>
            <span className="font-mono font-bold text-foreground">
              {gateMetrics.length > 0 ? gateMetrics.length : 4}
            </span>
          </div>
        </div>
      </div>

      {/* Unified Vehicle Tracking Rows */}
      <div className="divide-y divide-border/60">
        {rowsToDisplay.length > 0 ? (
          rowsToDisplay.map((row) => {
            const formattedTime = new Intl.DateTimeFormat("en-IN", {
              month: "short",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              hour12: false,
            }).format(new Date(row.lastTimestamp));

            return (
              <article
                key={row.key}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-ops-panel/60 sm:grid-cols-[minmax(160px,1.2fr)_minmax(115px,0.8fr)_minmax(125px,0.9fr)_auto] sm:px-5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectVehicle(row.plateNumber, "overview")}
                      className="font-mono text-xs font-bold tabular-nums text-primary hover:underline"
                      title={`Inspect full vehicle profile for ${row.plateNumber}`}
                    >
                      {row.plateNumber}
                    </button>
                    <Badge
                      variant={
                        row.status === "BLOCKED" || row.status === "OVERSTAYED"
                          ? "destructive"
                          : row.status === "INSIDE"
                            ? "default"
                            : "secondary"
                      }
                      className="h-4 px-1.5 font-mono text-[9px]"
                    >
                      {row.status}
                    </Badge>
                    {row.isRegistered ? (
                      <span className="hidden items-center gap-0.5 rounded-sm bg-primary/10 px-1.5 py-0.5 text-[8px] uppercase text-primary md:inline-flex">
                        <CheckCircle2 className="size-2.5" aria-hidden="true" />
                        Known
                      </span>
                    ) : (
                      <span className="hidden rounded-sm bg-ops-warning/10 px-1.5 py-0.5 text-[8px] uppercase text-ops-warning md:inline">
                        Review
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                    {row.vehicleColor} {VEHICLE_TYPE_LABELS[row.vehicleType]}
                    {row.driverName ? ` · ${row.driverName}` : ""} · {row.gateName}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-muted-foreground sm:hidden">
                    {formattedTime} · Dwell: {row.dwellLabel}
                  </p>
                </div>

                <div className="hidden sm:block">
                  <p className="truncate text-[10px] text-foreground">{row.cameraLocation}</p>
                  {onSelectGateCamera ? (
                    <button
                      type="button"
                      onClick={() => onSelectGateCamera(row.cameraId)}
                      className="mt-1 font-mono text-[9px] text-cyan-700 hover:underline dark:text-cyan-400"
                      title={`Open gate detail for ${row.cameraId}`}
                    >
                      {row.cameraId} · {row.gateName}
                    </button>
                  ) : (
                    <p className="mt-1 font-mono text-[9px] text-muted-foreground">
                      {row.cameraId} · {row.gateName}
                    </p>
                  )}
                </div>

                <div className="hidden sm:block">
                  <p className="font-mono text-[10px] tabular-nums text-foreground">
                    {formattedTime}
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1 text-[9px] text-muted-foreground">
                    <Clock className="size-2.5" aria-hidden="true" />
                    Dwell: {row.dwellLabel} · {row.verificationLabel}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 gap-1 px-2 font-mono text-[10px]"
                    onClick={() => onSelectVehicle(row.plateNumber, "videos")}
                    title={`View linked videos for ${row.plateNumber}`}
                  >
                    <FileVideo2 className="size-3 text-primary" aria-hidden="true" />
                    <span>Videos ({row.videoCount})</span>
                  </Button>
                  {row.linkedDetection && onSelectDetection && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      title="Inspect OCR detection snapshot"
                      aria-label={`Inspect OCR snapshot for ${row.plateNumber}`}
                      onClick={() => onSelectDetection(row.linkedDetection!)}
                    >
                      <ScanLine className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </article>
            );
          })
        ) : (
          <p className="px-5 py-8 text-center text-xs text-muted-foreground">
            No vehicle detection events match that search or filter.
          </p>
        )}
      </div>
    </section>
  );
}
