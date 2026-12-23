import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  Check,
  Clock,
  Eye,
  ParkingCircle,
  Radio,
  Repeat,
  Settings2,
  Sliders,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { VEHICLE_TYPE_LABELS } from "@/lib/anpr/anpr-types";
import type {
  LiveMonitoringSummary,
  LiveMonitoringVehicleItem,
  ParkingAnalyticsSummary,
  RepeatVehicleAnalytics,
} from "@/lib/anpr/analytics-types";
import { useAuth } from "@/lib/anpr/auth-context";
import { useSettings } from "@/lib/anpr/settings-context";

function formatLocalTimestamp(iso: string | null, timezone: string): string {
  if (!iso) return "--";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: timezone === "UTC" ? undefined : timezone,
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString("en-IN");
  }
}

function StatusPill({ status }: { status: LiveMonitoringVehicleItem["status"] }) {
  if (status === "IN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-400">
        <span className="size-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
        IN
      </span>
    );
  }
  if (status === "OUT") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-400">
        OUT
      </span>
    );
  }
  if (status === "UNMATCHED_EXIT") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
        UNMATCHED OUT
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
      DETECTED
    </span>
  );
}

export function VehicleOccupancySection({
  parking,
  repeatVehicles,
}: {
  parking: ParkingAnalyticsSummary;
  repeatVehicles: RepeatVehicleAnalytics;
}) {
  const { config, updateConfig } = useSettings();
  const { currentUser, hasPermission } = useAuth();
  const canConfigure = hasPermission("settings:manage");

  const [isEditingCapacity, setIsEditingCapacity] = useState(false);
  const [capacityDraft, setCapacityDraft] = useState<string>(
    config.parkingCapacity !== null && config.parkingCapacity !== undefined
      ? String(config.parkingCapacity)
      : "",
  );

  async function handleSaveCapacity() {
    const trimmed = capacityDraft.trim();
    if (trimmed === "") {
      await updateConfig(
        { parkingCapacity: null },
        {
          userId: currentUser?.id || "usr-admin-01",
          userName: currentUser?.fullName || "Admin",
          userRole: currentUser?.role || "admin",
        },
      );
      setIsEditingCapacity(false);
      toast.success("Parking capacity cleared (set to unconfigured)");
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100000) {
      toast.error("Please enter a valid positive capacity (1 – 100,000)");
      return;
    }

    await updateConfig(
      { parkingCapacity: Math.round(parsed) },
      {
        userId: currentUser?.id || "usr-admin-01",
        userName: currentUser?.fullName || "Admin",
        userRole: currentUser?.role || "admin",
      },
    );
    setIsEditingCapacity(false);
    toast.success(`Total monitoring/parking capacity updated to ${Math.round(parsed)} bays`);
  }

  const occupancyTone = !parking.isCapacityConfigured
    ? "bg-primary"
    : parking.occupancyPercentage >= 90
      ? "bg-destructive"
      : parking.occupancyPercentage >= 70
        ? "bg-amber-500"
        : "bg-emerald-500";

  return (
    <section
      className="grid gap-4 xl:grid-cols-12"
      aria-label="Vehicle Occupancy and Repeat Intelligence"
    >
      {/* Vehicle Occupancy Dashboard (8 cols) */}
      <div className="xl:col-span-8 rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col gap-2 border-b border-border/70 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <ParkingCircle className="size-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-foreground sm:text-base">
                Vehicle Occupancy Dashboard
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Real-time site occupancy, vehicle-type distribution inside, and configurable capacity
              limits
            </p>
          </div>

          {canConfigure && (
            <div className="flex items-center gap-2">
              {!isEditingCapacity ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setCapacityDraft(
                      parking.configuredCapacity !== null ? String(parking.configuredCapacity) : "",
                    );
                    setIsEditingCapacity(true);
                  }}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Settings2 className="size-3.5 text-primary" />
                  {parking.isCapacityConfigured ? "Edit Capacity" : "Configure Capacity"}
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <Input
                    type="number"
                    min={1}
                    max={100000}
                    placeholder="e.g. 150"
                    aria-label="Total parking capacity"
                    value={capacityDraft}
                    onChange={(e) => setCapacityDraft(e.target.value)}
                    className="h-8 w-28 font-mono text-xs bg-ops-panel"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveCapacity}
                    className="h-8 px-2.5 text-xs"
                  >
                    <Check className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsEditingCapacity(false)}
                    className="h-8 px-2 text-xs"
                  >
                    <X className="size-3.5" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top Occupancy KPI Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-3">
            <p className="text-[10px] uppercase font-medium text-muted-foreground">
              Currently Inside
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {parking.currentOccupancy}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">Active vehicles on site</p>
          </div>

          <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-3">
            <p className="text-[10px] uppercase font-medium text-muted-foreground">
              Total Capacity
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
              {parking.isCapacityConfigured ? parking.configuredCapacity : "Not Set"}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {parking.isCapacityConfigured ? "Admin configured bays" : "Admin can configure above"}
            </p>
          </div>

          <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-3">
            <p className="text-[10px] uppercase font-medium text-muted-foreground">
              Available Capacity
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
              {parking.availableCapacity !== null ? parking.availableCapacity : "--"}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {parking.isCapacityConfigured ? "Open spaces remaining" : "Requires capacity config"}
            </p>
          </div>

          <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-3">
            <p className="text-[10px] uppercase font-medium text-muted-foreground">
              Avg Occupancy Duration
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-foreground">
              {parking.averageLiveOccupancyFormatted}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              Overstays: {parking.overstay4hCount} (&gt;4h) · {parking.overstay12hCount} (&gt;12h)
            </p>
          </div>
        </div>

        {/* Visual Occupancy Progress Indicator */}
        <div className="rounded-lg border border-border/70 bg-ops-panel/50 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground">Occupancy Utilization</span>
            {parking.isCapacityConfigured ? (
              <span className="font-mono font-bold text-primary">
                {parking.occupancyPercentage}% ({parking.currentOccupancy} /{" "}
                {parking.configuredCapacity})
              </span>
            ) : (
              <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1">
                <Sliders className="size-3" />
                Capacity not configured — showing live inside count ({parking.currentOccupancy})
              </span>
            )}
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className={`h-full rounded-full transition-all duration-500 ${occupancyTone}`}
              style={{
                width: `${parking.isCapacityConfigured ? parking.occupancyPercentage : parking.currentOccupancy > 0 ? 100 : 0}%`,
                opacity: parking.isCapacityConfigured ? 1 : 0.35,
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
            <span>
              {parking.isCapacityConfigured
                ? parking.occupancyPercentage >= 90
                  ? "Critical congestion — site near capacity"
                  : parking.occupancyPercentage >= 70
                    ? "High occupancy — monitor entry lanes"
                    : "Normal operating headroom"
                : "Set parking/monitoring capacity to enable percentage and available-slot tracking"}
            </span>
            <span className="font-mono">
              Completed Avg Dwell: {parking.averageDwellTimeFormatted} · Max:{" "}
              {parking.maximumDwellTimeFormatted}
            </span>
          </div>
        </div>

        {/* Vehicle Type Occupancy + Zone Occupancy + Trend Curve */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-foreground">
              Currently Inside by Vehicle Type
            </h3>
            {parking.vehicleTypeOccupancy.length === 0 ? (
              <p className="rounded-md border border-border/60 bg-ops-panel/40 p-3 text-xs text-muted-foreground">
                No vehicles currently inside matching active filters.
              </p>
            ) : (
              <div className="space-y-2">
                {parking.vehicleTypeOccupancy.map((item) => (
                  <div key={item.type} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-foreground">{item.label}</span>
                      <span className="font-mono text-muted-foreground">
                        <strong className="text-foreground">{item.count}</strong> ({item.percentage}
                        %)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${item.percentage}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Zone Occupancy */}
            {parking.locationWiseOccupancy.length > 0 && (
              <div className="pt-2 border-t border-border/60 space-y-1.5">
                <h4 className="text-[11px] font-semibold text-muted-foreground uppercase font-mono">
                  Zone Distribution
                </h4>
                <div className="grid grid-cols-2 gap-1.5">
                  {parking.locationWiseOccupancy.map((z) => (
                    <div
                      key={z.zone}
                      className="flex items-center justify-between rounded border border-border/60 bg-ops-panel/40 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="truncate text-muted-foreground">{z.zone}</span>
                      <span className="font-mono font-semibold text-foreground shrink-0 ml-2">
                        {z.capacity !== null ? `${z.occupied}/${z.capacity}` : `${z.occupied} in`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-foreground">Hourly Occupancy Curve</h3>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={parking.dailyParkingTrend}
                  margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="occupancyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.7} />
                  <XAxis
                    dataKey="hour"
                    stroke="var(--muted-foreground)"
                    fontSize={9}
                    tickLine={false}
                    interval={3}
                  />
                  <YAxis
                    stroke="var(--muted-foreground)"
                    fontSize={9}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--popover)",
                      borderColor: "var(--border)",
                      color: "var(--popover-foreground)",
                      fontSize: 11,
                      borderRadius: 8,
                      boxShadow: "0 8px 24px -6px rgb(15 23 42 / 0.14)",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="occupancy"
                    name="Net Vehicles Inside"
                    stroke="#0284c7"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#occupancyGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Repeat Vehicle Intelligence (4 cols) */}
      <div className="xl:col-span-4 rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs flex flex-col justify-between space-y-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-border/70 pb-3">
            <div className="flex items-center gap-2">
              <Repeat className="size-4 text-purple-600 dark:text-purple-400" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-foreground">Repeat Vehicle Analytics</h2>
                <p className="text-[11px] text-muted-foreground">
                  Returning plate frequency & dwell
                </p>
              </div>
            </div>
            <Badge
              variant="outline"
              className="font-mono text-[10px] text-purple-700 border-purple-300 bg-purple-50 dark:text-purple-300 dark:border-purple-500/35 dark:bg-purple-500/10"
            >
              {repeatVehicles.repeatRatePercentage}% repeat rate
            </Badge>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-border/60 bg-ops-panel/60 p-2.5">
              <p className="font-mono text-lg font-bold text-foreground">
                {repeatVehicles.uniqueKnownVehicles}
              </p>
              <p className="text-[10px] text-muted-foreground">Unique Known</p>
            </div>
            <div className="rounded-lg border border-border/60 bg-ops-panel/60 p-2.5">
              <p className="font-mono text-lg font-bold text-purple-700 dark:text-purple-400">
                {repeatVehicles.repeatVehiclesCount}
              </p>
              <p className="text-[10px] text-muted-foreground">Repeat Plates</p>
            </div>
            <div className="rounded-lg border border-border/60 bg-ops-panel/60 p-2.5">
              <p className="font-mono text-lg font-bold text-primary">
                {repeatVehicles.repeatVisitEvents}
              </p>
              <p className="text-[10px] text-muted-foreground">Repeat Entries</p>
            </div>
          </div>

          <div className="space-y-2">
            <p className="font-mono text-[10px] uppercase text-muted-foreground">
              Most Frequent Visitors / Fleet
            </p>
            {repeatVehicles.topRepeatVehicles.length === 0 ? (
              <div className="rounded-lg border border-border/60 bg-ops-panel/40 p-4 text-center text-xs text-muted-foreground">
                No repeat vehicle visits recorded yet for the active filter criteria.
              </div>
            ) : (
              <div className="space-y-1.5">
                {repeatVehicles.topRepeatVehicles.map((rv) => (
                  <div
                    key={rv.plateNumber}
                    className="flex items-center justify-between rounded-lg border border-border/60 bg-ops-panel/50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-foreground truncate">
                        {rv.plateNumber}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {VEHICLE_TYPE_LABELS[rv.vehicleType]} · {rv.vehicleCategory}
                      </p>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      <span className="font-mono font-bold text-purple-700 dark:text-purple-400">
                        {rv.visitCount}× visits
                      </span>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        Avg {rv.averageStayFormatted}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <p className="border-t border-border/60 pt-2.5 text-[10px] text-muted-foreground">
          Unknown/unreadable plates are isolated and never grouped as repeat visits.
        </p>
      </div>
    </section>
  );
}

export function RealTimeMonitoringSection({
  liveMonitoring,
  timezone,
  isRealtimeConnected,
  autoRefreshEnabled,
  onToggleAutoRefresh,
  lastUpdatedAt,
}: {
  liveMonitoring: LiveMonitoringSummary;
  timezone: string;
  isRealtimeConnected: boolean;
  autoRefreshEnabled: boolean;
  onToggleAutoRefresh: () => void;
  lastUpdatedAt: string;
}) {
  const [previewItem, setPreviewItem] = useState<LiveMonitoringVehicleItem | null>(null);

  return (
    <section
      className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-5"
      aria-label="Real-Time Monitoring Dashboard"
    >
      {/* Header & Live Counters */}
      <div className="flex flex-col gap-3 border-b border-border/70 pb-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Radio className="size-4 text-emerald-700 dark:text-emerald-400 animate-pulse" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground sm:text-base">
              Real-Time Monitoring Dashboard
            </h2>
            <Badge
              variant="outline"
              className={`font-mono text-[10px] ${
                isRealtimeConnected
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-primary/40 bg-primary/10 text-primary"
              }`}
            >
              {isRealtimeConnected ? "Supabase Realtime Live" : "Live Local Stream"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Latest vehicle entries, exits, snapshots, confidence scores, and live occupancy counters
            · Updated <span className="font-mono">{lastUpdatedAt}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-ops-panel px-3 py-1.5">
            <Activity className="size-3.5 text-primary" />
            <span className="text-[11px] text-muted-foreground">Live Detected:</span>
            <span className="font-mono text-sm font-bold text-foreground">
              {liveMonitoring.liveDetectedCount}
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 px-3 py-1.5">
            <ParkingCircle className="size-3.5 text-emerald-700 dark:text-emerald-400" />
            <span className="text-[11px] text-emerald-800 dark:text-emerald-200/80">
              Currently Inside:
            </span>
            <span className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400">
              {liveMonitoring.currentlyInsideCount}
            </span>
          </div>
          <Button
            type="button"
            variant={autoRefreshEnabled ? "secondary" : "outline"}
            size="sm"
            onClick={onToggleAutoRefresh}
            className="h-8 gap-1.5 text-xs"
          >
            <span
              className={`size-2 rounded-full ${
                autoRefreshEnabled ? "bg-emerald-400 animate-pulse" : "bg-muted-foreground"
              }`}
            />
            {autoRefreshEnabled ? "Auto-Refresh ON" : "Auto-Refresh PAUSED"}
          </Button>
        </div>
      </div>

      {/* Latest Entries & Latest Exits Feeds Side by Side */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Latest Entry Feed */}
        <div className="rounded-lg border border-border/70 bg-ops-panel/50 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between border-b border-border/60 pb-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <ArrowDownLeft className="size-3.5" />
              Latest Vehicle Entries
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">
              {liveMonitoring.latestEntries.length} recent
            </span>
          </div>
          {liveMonitoring.latestEntries.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No vehicle entries in the selected filter range.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {liveMonitoring.latestEntries.map((item) => (
                <div
                  key={`in-${item.id}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-card/80 px-3 py-2 text-xs hover:border-emerald-500/40 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.snapshotUrl ? (
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="size-9 shrink-0 overflow-hidden rounded border border-border/70 bg-black"
                        title="View snapshot"
                      >
                        <img
                          src={item.snapshotUrl}
                          alt={item.plateNumber}
                          className="size-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="flex size-9 shrink-0 items-center justify-center rounded border border-border/70 bg-secondary text-muted-foreground">
                        <Camera className="size-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-mono font-bold truncate ${
                            item.isUnknownPlate ? "text-amber-700 dark:text-amber-400" : "text-foreground"
                          }`}
                        >
                          {item.plateNumber}
                        </span>
                        <StatusPill status={item.status} />
                      </div>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {item.vehicleColor} {VEHICLE_TYPE_LABELS[item.vehicleType]} ·{" "}
                        {item.cameraId} ({item.cameraName})
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono">
                    <p className="text-[10px] text-foreground">
                      {formatLocalTimestamp(item.entryTimestamp, timezone)}
                    </p>
                    {item.confidence !== null && (
                      <p className="text-[9px] text-emerald-700 dark:text-emerald-400">{item.confidence}% OCR</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Latest Exit Feed */}
        <div className="rounded-lg border border-border/70 bg-ops-panel/50 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between border-b border-border/60 pb-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400">
              <ArrowUpRight className="size-3.5" />
              Latest Vehicle Exits
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">
              {liveMonitoring.latestExits.length} recent
            </span>
          </div>
          {liveMonitoring.latestExits.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No vehicle exits recorded in the selected filter range.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {liveMonitoring.latestExits.map((item) => (
                <div
                  key={`out-${item.id}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-card/80 px-3 py-2 text-xs hover:border-sky-500/40 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.snapshotUrl ? (
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="size-9 shrink-0 overflow-hidden rounded border border-border/70 bg-black"
                        title="View snapshot"
                      >
                        <img
                          src={item.snapshotUrl}
                          alt={item.plateNumber}
                          className="size-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="flex size-9 shrink-0 items-center justify-center rounded border border-border/70 bg-secondary text-muted-foreground">
                        <Camera className="size-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-mono font-bold truncate ${
                            item.isUnknownPlate ? "text-amber-700 dark:text-amber-400" : "text-foreground"
                          }`}
                        >
                          {item.plateNumber}
                        </span>
                        <StatusPill status={item.status} />
                      </div>
                      <p className="truncate text-[10px] text-muted-foreground">
                        {item.vehicleColor} {VEHICLE_TYPE_LABELS[item.vehicleType]} ·{" "}
                        {item.cameraId} · Stay: {item.durationFormatted || "--"}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono">
                    <p className="text-[10px] text-foreground">
                      {formatLocalTimestamp(item.exitTimestamp, timezone)}
                    </p>
                    {item.status === "UNMATCHED_EXIT" && (
                      <p className="text-[9px] text-amber-700 dark:text-amber-300 flex items-center justify-end gap-0.5">
                        <AlertTriangle className="size-2.5" /> No entry
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Detection Activity Table (Desktop) & Card List (Mobile) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
            <Clock className="size-3.5 text-primary" />
            Recent Detection & Gate Activity Log
          </h3>
          <span className="font-mono text-[10px] text-muted-foreground">
            Showing {liveMonitoring.recentActivity.length} latest records
          </span>
        </div>

        {/* Mobile Cards */}
        <div className="block md:hidden space-y-2">
          {liveMonitoring.recentActivity.length === 0 ? (
            <p className="rounded-lg border border-border/60 bg-ops-panel/40 py-8 text-center text-xs text-muted-foreground">
              No recent vehicle detections match active filters.
            </p>
          ) : (
            liveMonitoring.recentActivity.slice(0, 10).map((item) => (
              <article
                key={`mob-${item.id}`}
                className="rounded-lg border border-border/70 bg-ops-panel/40 p-3 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {item.snapshotUrl && (
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="size-8 shrink-0 overflow-hidden rounded border border-border/70"
                      >
                        <img
                          src={item.snapshotUrl}
                          alt={item.plateNumber}
                          className="size-full object-cover"
                        />
                      </button>
                    )}
                    <span className="font-mono font-bold text-foreground truncate">
                      {item.plateNumber}
                    </span>
                  </div>
                  <StatusPill status={item.status} />
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] text-muted-foreground">
                  <span>
                    Type:{" "}
                    <strong className="text-foreground">
                      {VEHICLE_TYPE_LABELS[item.vehicleType]}
                    </strong>
                  </span>
                  <span>
                    Color: <strong className="text-foreground">{item.vehicleColor}</strong>
                  </span>
                  <span>
                    Camera: <strong className="font-mono text-foreground">{item.cameraId}</strong>
                  </span>
                  <span>
                    OCR:{" "}
                    <strong className="font-mono text-primary">
                      {item.confidence !== null ? `${item.confidence}%` : "--"}
                    </strong>
                  </span>
                  <span className="col-span-2 font-mono text-[10px]">
                    IN: {formatLocalTimestamp(item.entryTimestamp, timezone)} · OUT:{" "}
                    {formatLocalTimestamp(item.exitTimestamp, timezone)}
                  </span>
                </div>
              </article>
            ))
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto rounded-lg border border-border/70">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-secondary/50 font-mono text-[10px] uppercase text-muted-foreground">
                <th className="px-3 py-2.5">Snapshot</th>
                <th className="px-3 py-2.5">Registration No.</th>
                <th className="px-3 py-2.5">Type & Color</th>
                <th className="px-3 py-2.5">Camera ID</th>
                <th className="px-3 py-2.5">Entry Time</th>
                <th className="px-3 py-2.5">Exit Time</th>
                <th className="px-3 py-2.5">Stay / Elapsed</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">Confidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {liveMonitoring.recentActivity.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-xs text-muted-foreground">
                    No recent vehicle records match active filters.
                  </td>
                </tr>
              ) : (
                liveMonitoring.recentActivity.map((item) => (
                  <tr key={item.id} className="hover:bg-ops-panel/60 transition-colors">
                    <td className="px-3 py-2">
                      {item.snapshotUrl ? (
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          className="group relative inline-flex size-8 items-center justify-center overflow-hidden rounded border border-border/70 bg-black"
                          title="Inspect snapshot"
                        >
                          <img
                            src={item.snapshotUrl}
                            alt={item.plateNumber}
                            className="size-full object-cover"
                          />
                          <Eye className="absolute size-3.5 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                        </button>
                      ) : (
                        <span className="font-mono text-[10px] text-muted-foreground">--</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`font-mono font-bold ${
                          item.isUnknownPlate
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-foreground"
                        }`}
                      >
                        {item.plateNumber}
                      </span>
                      <p className="text-[10px] text-muted-foreground">{item.vehicleCategory}</p>
                    </td>
                    <td className="px-3 py-2">
                      <p className="font-medium text-foreground">
                        {VEHICLE_TYPE_LABELS[item.vehicleType]}
                      </p>
                      <p className="text-[10px] text-muted-foreground">{item.vehicleColor}</p>
                    </td>
                    <td className="px-3 py-2 font-mono">
                      <span className="font-semibold text-primary">{item.cameraId}</span>
                      <p className="font-sans text-[10px] text-muted-foreground truncate max-w-[140px]">
                        {item.cameraName}
                      </p>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-foreground whitespace-nowrap">
                      {formatLocalTimestamp(item.entryTimestamp, timezone)}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                      {item.exitTimestamp
                        ? formatLocalTimestamp(item.exitTimestamp, timezone)
                        : item.status === "IN"
                          ? "Still Inside"
                          : "--"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                      {item.durationFormatted ? (
                        <span className="font-semibold text-foreground">
                          {item.durationFormatted}
                        </span>
                      ) : item.elapsedFormatted ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {item.elapsedFormatted} live
                        </span>
                      ) : (
                        <span className="text-muted-foreground">--</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <StatusPill status={item.status} />
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">
                      {item.confidence !== null ? (
                        <span
                          className={
                            item.confidence >= 90
                              ? "text-emerald-700 dark:text-emerald-400"
                              : item.confidence >= 75
                                ? "text-amber-700 dark:text-amber-300"
                                : "text-destructive"
                          }
                        >
                          {item.confidence}%
                        </span>
                      ) : (
                        <span className="text-muted-foreground">--</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Snapshot Lightbox */}
      {previewItem && (
        <Dialog open={Boolean(previewItem)} onOpenChange={() => setPreviewItem(null)}>
          <DialogContent className="max-w-lg bg-card">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 font-mono text-sm">
                <span>{previewItem.plateNumber}</span>
                <StatusPill status={previewItem.status} />
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div className="aspect-video w-full overflow-hidden rounded-md border border-border bg-black">
                <img
                  src={previewItem.snapshotUrl}
                  alt={previewItem.plateNumber}
                  className="size-full object-contain"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-md border border-border/70 bg-ops-panel p-3 text-xs">
                <div>
                  <span className="text-muted-foreground">Vehicle:</span>{" "}
                  <strong className="text-foreground">
                    {previewItem.vehicleColor} {VEHICLE_TYPE_LABELS[previewItem.vehicleType]}
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Camera:</span>{" "}
                  <strong className="font-mono text-primary">{previewItem.cameraId}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground">Entry:</span>{" "}
                  <span className="font-mono">
                    {formatLocalTimestamp(previewItem.entryTimestamp, timezone)}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Exit:</span>{" "}
                  <span className="font-mono">
                    {formatLocalTimestamp(previewItem.exitTimestamp, timezone)}
                  </span>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
