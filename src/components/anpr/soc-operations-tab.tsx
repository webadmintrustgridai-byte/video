import { waitText } from "@/lib/anpr/command-center-engine";
import {
  AlertTriangle,
  Camera,
  Car,
  ChevronRight,
  ClipboardCopy,
  Clock,
  DoorClosed,
  DoorOpen,
  FileVideo2,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Upload,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { VEHICLE_TYPE_LABELS } from "@/lib/anpr/anpr-types";
import type {
  CommandCenterKpiCard,
  CommandCenterGateMetric,
  CommandCenterRightPanelData,
} from "@/lib/anpr/analytics-types";
import {
  OPERATIONS_QUICK_FILTERS,
  filterSocVehicleRows,
  type EnterpriseIncidentRecord,
  type OperationsQuickFilter,
  type SocVehicleRow,
} from "@/lib/anpr/soc-engine";
import type { InsideOutsideFilterMode } from "@/lib/anpr/video-evidence-types";
import type { DetailTable } from "@/lib/anpr/detail-table";
import { CommandCenterKpiGrid } from "./command-center-kpis";
import { QuickActionCommandStrip } from "./vehicle-tracking-board";

const STATUS_BADGE: Record<SocVehicleRow["status"], string> = {
  Inside: "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  Outside: "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
  Waiting: "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  Overstayed: "border-orange-500/35 bg-orange-500/12 text-orange-700 dark:text-orange-300",
  Blocked: "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300",
};

const QUICK_ACTION_FILTER: Record<InsideOutsideFilterMode, OperationsQuickFilter> = {
  ALL: "ALL",
  INSIDE: "INSIDE",
  OUTSIDE: "OUTSIDE",
  OVERSTAYED: "OVERSTAYED",
  BLOCKED: "BLOCKED",
  COMMERCIAL: "COMMERCIAL",
  HEAVY: "HEAVY",
  PASSENGER: "PASSENGER",
  TWO_WHEELER: "TWO_WHEELER",
};

const QUICK_FILTER_ACTION: Partial<Record<OperationsQuickFilter, InsideOutsideFilterMode>> = {
  ALL: "ALL",
  INSIDE: "INSIDE",
  OUTSIDE: "OUTSIDE",
  OVERSTAYED: "OVERSTAYED",
  BLOCKED: "BLOCKED",
  PASSENGER: "PASSENGER",
  COMMERCIAL: "COMMERCIAL",
  HEAVY: "HEAVY",
  TWO_WHEELER: "TWO_WHEELER",
};

export function SocOperationsTab({
  clock,
  dutyName = "On duty",
  dutyRole = "Security Operator",
  kpis,
  kpiTable,
  vehicleRows,
  gateMetrics,
  rightPanelData,
  incidents,
  onlineCameras,
  totalCameras,
  searchTerm,
  onSelectVehicle,
  onSelectGate,
  onOpenCameraWall,
  onOpenIncidentsTab,
  onOpenBarrierSheet,
  onOpenReports,
  onOpenHeatMaps,
  onOpenMobileCapture,
  onAddCamera,
  canAddCamera = true,
  onAnalyzeVideo,
  onCheckHealth,
  onSelectKpi,
}: {
  clock: string;
  dutyName?: string;
  dutyRole?: string;
  kpis: CommandCenterKpiCard[];
  /** The records behind one of them. */
  kpiTable: (id: CommandCenterKpiCard["id"]) => DetailTable;
  vehicleRows: SocVehicleRow[];
  gateMetrics: CommandCenterGateMetric[];
  rightPanelData: CommandCenterRightPanelData;
  incidents: EnterpriseIncidentRecord[];
  onlineCameras: number;
  totalCameras: number;
  searchTerm: string;
  onSelectVehicle: (plateNumber: string) => void;
  onSelectGate: (gate: CommandCenterGateMetric) => void;
  onOpenCameraWall: () => void;
  onOpenIncidentsTab: () => void;
  onOpenBarrierSheet: () => void;
  onOpenReports: () => void;
  onOpenHeatMaps: () => void;
  onOpenMobileCapture: () => void;
  onAddCamera: () => void;
  canAddCamera?: boolean | undefined;
  onAnalyzeVideo: () => void;
  onCheckHealth: () => void;
  onSelectKpi: (kpi: CommandCenterKpiCard) => void;
}) {
  const [quickFilter, setQuickFilter] = useState<OperationsQuickFilter>("ALL");
  const [quickActionFilter, setQuickActionFilter] = useState<InsideOutsideFilterMode>("ALL");

  const kpiCounts = useMemo(() => {
    const inside = vehicleRows.filter(
      (r) => r.status === "Inside" || r.status === "Overstayed",
    ).length;
    const outside = vehicleRows.filter((r) => r.status === "Outside").length;
    const waitingFromRows = vehicleRows.filter((r) => r.status === "Waiting").length;
    const queueWaiting = gateMetrics.reduce((acc, g) => acc + g.queueLength, 0);
    const activeGates = gateMetrics.filter((g) => g.status !== "Closed").length;
    const openIncidents = incidents.filter((i) => i.status !== "Resolved").length;
    const criticalAlerts = incidents.filter(
      (i) => i.status !== "Resolved" && i.severity === "Critical",
    ).length;

    return {
      inside,
      outside,
      activeGates,
      totalGates: gateMetrics.length,
      waiting: Math.max(waitingFromRows, queueWaiting),
      openIncidents,
      criticalAlerts,
    };
  }, [vehicleRows, gateMetrics, incidents]);

  const filteredVehicles = useMemo(
    () => filterSocVehicleRows(vehicleRows, quickFilter, searchTerm),
    [vehicleRows, quickFilter, searchTerm],
  );

  const attentionRows = useMemo(() => {
    const rank: Record<SocVehicleRow["status"], number> = {
      Blocked: 0,
      Overstayed: 1,
      Waiting: 2,
      Inside: 3,
      Outside: 4,
    };
    const q = searchTerm.trim().toLowerCase();
    return vehicleRows
      .filter((row) => {
        const needsAction =
          row.status === "Blocked" ||
          row.status === "Overstayed" ||
          row.status === "Waiting" ||
          row.isBlacklisted ||
          row.incidentCount > 0;
        if (!needsAction) return false;
        if (!q) return true;
        return [row.plateNumber, row.gateName, row.location, row.securityStatus]
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => rank[a.status] - rank[b.status] || b.incidentCount - a.incidentCount)
      .slice(0, 4);
  }, [vehicleRows, searchTerm]);

  async function copyShiftBrief() {
    const lines = [
      "ISI shift brief",
      `${dutyName} · ${dutyRole}`,
      `Inside ${kpiCounts.inside} · Outside ${kpiCounts.outside} · Waiting ${kpiCounts.waiting}`,
      `Open incidents ${kpiCounts.openIncidents} (${kpiCounts.criticalAlerts} critical)`,
      `Cameras ${onlineCameras}/${totalCameras} online`,
      ...attentionRows.map(
        (row) => `${row.plateNumber} ${row.status} at ${row.gateName} · ${row.securityStatus}`,
      ),
    ];
    const text = lines.join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Shift brief copied");
    } catch {
      toast.message("Shift brief", { description: text });
    }
  }

  const totalQueueCount = gateMetrics.reduce((acc, g) => acc + g.queueLength, 0);
  const measuredGates = gateMetrics.filter((g) => g.avgWaitSeconds > 0);
  const avgWaitSeconds = measuredGates.length
    ? measuredGates.reduce((sum, g) => sum + g.avgWaitSeconds, 0) / measuredGates.length
    : 0;

  return (
    <div className="space-y-4 sm:space-y-6" aria-label="Operations Monitor Tab">
      <section
        aria-label="Shift command"
        className="ops-glass-card rounded-xl border border-border/80 p-4 shadow-2xs sm:p-5"
      >
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                Operations overview
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                Live CCTV Network
              </span>
              <Badge variant="outline" className="text-[10px]">
                {dutyRole} View
              </Badge>
            </div>
            <p className="mt-1 max-w-3xl text-[11px] text-muted-foreground sm:text-xs">
              Vehicles that need attention, and everything at the gates now.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="hidden items-center gap-1.5 rounded-md border border-border/70 bg-ops-panel/70 px-2.5 py-1 text-[11px] text-muted-foreground md:flex">
              <Clock className="size-3.5 text-primary" aria-hidden="true" />
              <span className="font-mono font-semibold tabular-nums text-foreground">{clock}</span>
              <span>IST</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-[11px]"
              onClick={onCheckHealth}
            >
              <RefreshCw className="size-3.5 text-primary" aria-hidden="true" />
              <span>Check health</span>
            </Button>
            {canAddCamera && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 text-[11px]"
                onClick={onAddCamera}
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Add camera</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-[11px]"
              onClick={onAnalyzeVideo}
            >
              <Upload className="size-3.5" aria-hidden="true" />
              <span>Analyze video</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-[11px]"
              onClick={() => void copyShiftBrief()}
            >
              <ClipboardCopy className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Copy brief</span>
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 text-[11px]"
              onClick={onOpenIncidentsTab}
            >
              Incidents
            </Button>
          </div>
        </div>
        {attentionRows.length > 0 && (
          <div className="mt-4 border-t border-border/60 pt-3">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Needs attention
            </p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {attentionRows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => onSelectVehicle(row.plateNumber)}
                  className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-border/70 bg-ops-panel/60 px-3 py-2 text-left hover:border-primary/45"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-xs font-bold text-foreground">
                      {row.plateNumber}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {row.gateName}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${STATUS_BADGE[row.status]}`}
                  >
                    {row.status}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="space-y-4">
        <div className="min-w-0 space-y-4">
          <section
            aria-label="Quick Action Toggles"
            className="flex items-center gap-2 overflow-x-auto rounded-xl border border-border/80 bg-card p-2 shadow-2xs sm:flex-wrap sm:p-3"
          >
            <span className="shrink-0 px-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Quick Filter
            </span>
            {OPERATIONS_QUICK_FILTERS.map((item) => {
              const active = quickFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setQuickFilter(item.id);
                    setQuickActionFilter(QUICK_FILTER_ACTION[item.id] ?? "ALL");
                  }}
                  className={`shrink-0 rounded-lg border px-3 py-2 text-xs font-medium transition-colors sm:py-1.5 ${
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-xs font-semibold"
                      : "border-border/80 bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </section>

          {/* LEFT: Vehicle Activity List */}
          <section
            aria-label="Vehicle Activity List"
            className="rounded-xl border border-border/80 bg-card p-5 shadow-2xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3.5">
              <div>
                <h2 className="text-base font-semibold text-foreground">Vehicle Activity List</h2>
                <p className="text-xs text-muted-foreground">
                  Showing {filteredVehicles.length} vehicle
                  {filteredVehicles.length === 1 ? "" : "s"} · Choose one to see its details
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[11px]">
                {OPERATIONS_QUICK_FILTERS.find((f) => f.id === quickFilter)?.label ??
                  "All Vehicles"}
              </Badge>
            </div>

            <div className="mt-4 space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
              {filteredVehicles.length > 0 ? (
                filteredVehicles.slice(0, 40).map((row) => (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => onSelectVehicle(row.plateNumber)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-border/70 bg-ops-panel/50 px-4 py-3 text-left transition-all hover:border-primary/45 hover:bg-ops-panel"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card">
                        <Car className="size-4 text-primary" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-foreground">
                            {row.plateNumber}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${STATUS_BADGE[row.status]}`}
                          >
                            {row.status}
                          </span>
                          <Badge variant="secondary" className="text-[10px]">
                            {VEHICLE_TYPE_LABELS[row.vehicleType]}
                          </Badge>
                        </div>
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {row.gateName} · {row.location} · {row.securityStatus}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-4 text-right">
                      {row.videoCount > 0 && (
                        <span className="hidden items-center gap-1 font-mono text-[11px] text-primary sm:inline-flex">
                          <FileVideo2 className="size-3.5" aria-hidden="true" />
                          {row.videoCount}
                        </span>
                      )}
                      <div className="hidden font-mono text-[11px] text-muted-foreground sm:block">
                        <div className="flex items-center justify-end gap-1 text-foreground">
                          <Clock className="size-3" aria-hidden="true" />
                          {row.dwellLabel}
                        </div>
                        <div>
                          {new Date(row.lastTimestamp).toLocaleTimeString("en-IN", {
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false,
                          })}
                        </div>
                      </div>
                      <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                    </div>
                  </button>
                ))
              ) : (
                <div className="py-14 text-center text-xs text-muted-foreground">
                  No vehicles match the selected filter criteria.
                </div>
              )}
            </div>
          </section>
        </div>

        <CommandCenterKpiGrid kpis={kpis} tableOf={kpiTable} onSelectCard={onSelectKpi} />

        <QuickActionCommandStrip
          activeFilter={quickActionFilter}
          insideCount={kpiCounts.inside}
          outsideCount={kpiCounts.outside}
          alertsCount={kpiCounts.openIncidents}
          queueCount={totalQueueCount}
          onFilterVehicles={(mode) => {
            const nextFilter = quickActionFilter === mode ? "ALL" : mode;
            setQuickActionFilter(nextFilter);
            setQuickFilter(QUICK_ACTION_FILTER[nextFilter]);
          }}
          onOpenLiveCameras={onOpenCameraWall}
          onOpenAlerts={onOpenIncidentsTab}
          onOpenGateQueues={onOpenBarrierSheet}
          onOpenReports={onOpenReports}
          onOpenHeatMaps={onOpenHeatMaps}
          onOpenMobileCapture={onOpenMobileCapture}
        />

        <aside
          aria-label="Live Operations Panel"
          className="space-y-5 rounded-xl border border-border/80 bg-card p-5 shadow-2xs"
        >
          <div className="flex items-center justify-between border-b border-border/70 pb-3">
            <div className="flex items-center gap-2">
              <span className="size-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-foreground">
                Live Operations Panel
              </h2>
            </div>
            <span className="font-mono text-[10px] font-semibold text-primary">REAL-TIME</span>
          </div>

          {/* 1. Gate Status */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Gate Status
              </span>
              <button
                type="button"
                onClick={onOpenBarrierSheet}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                Barrier Controls
              </button>
            </div>
            <div className="space-y-2">
              {gateMetrics.map((gate) => (
                <button
                  key={gate.gateId}
                  type="button"
                  onClick={() => onSelectGate(gate)}
                  className="flex w-full items-center justify-between rounded-lg border border-border/70 bg-ops-panel/60 px-3 py-2 text-left transition-colors hover:border-primary/45"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {gate.gateCode} · {gate.name}
                    </p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      Queue {gate.queueLength} · Wait {waitText(gate.avgWaitSeconds)}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={`font-mono text-[10px] ${
                      gate.status === "Open"
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        : gate.status === "Busy"
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                          : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {gate.status}
                  </Badge>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Queue Count & Waiting Time */}
          <div className="grid grid-cols-2 gap-3 border-t border-border/60 pt-4">
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-3">
              <p className="text-[10px] font-medium uppercase text-muted-foreground">Queue Count</p>
              <p className="mt-1 font-mono text-xl font-bold text-amber-700 dark:text-amber-400">
                {totalQueueCount}
              </p>
              <p className="text-[10px] text-muted-foreground">waiting at lanes</p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-3">
              <p className="text-[10px] font-medium uppercase text-muted-foreground">
                Waiting Time
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-foreground">
                {waitText(avgWaitSeconds)}
              </p>
              <p className="text-[10px] text-muted-foreground">arrival to check-in</p>
            </div>
          </div>

          {/* 3. Active Cameras */}
          <div className="flex items-center justify-between rounded-lg border border-border/70 bg-ops-panel/60 p-3">
            <div>
              <p className="text-[10px] font-medium uppercase text-muted-foreground">
                Active Cameras
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-foreground">
                {onlineCameras} / {totalCameras} Online
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-xs"
              onClick={onOpenCameraWall}
            >
              <Camera className="size-3.5 text-primary" aria-hidden="true" />
              Camera Wall
            </Button>
          </div>

          {/* 4. Open Alerts */}
          <div className="flex items-center justify-between rounded-lg border border-border/70 bg-ops-panel/60 p-3">
            <div>
              <p className="text-[10px] font-medium uppercase text-muted-foreground">Open Alerts</p>
              <p className="mt-0.5 font-mono text-base font-bold text-rose-700 dark:text-rose-400">
                {kpiCounts.openIncidents} Open ({kpiCounts.criticalAlerts} Critical)
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={onOpenIncidentsTab}
            >
              Manage
            </Button>
          </div>

          {/* 5. Security Status */}
          <div className="space-y-2 border-t border-border/60 pt-4">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Security Status
            </p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2">
                <p className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-300">
                  {rightPanelData.securityOverview.checksCompleted}
                </p>
                <p className="text-[10px] text-muted-foreground">Cleared</p>
              </div>
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2">
                <p className="font-mono text-base font-bold text-amber-700 dark:text-amber-300">
                  {rightPanelData.securityOverview.checksPending}
                </p>
                <p className="text-[10px] text-muted-foreground">Pending</p>
              </div>
              <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-2">
                <p className="font-mono text-base font-bold text-rose-700 dark:text-rose-300">
                  {rightPanelData.securityOverview.failedVerification}
                </p>
                <p className="text-[10px] text-muted-foreground">Denied</p>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
