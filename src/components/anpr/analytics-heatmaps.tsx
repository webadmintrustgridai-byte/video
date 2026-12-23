import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  Car,
  Flame,
  Grid3X3,
  Info,
  MapPin,
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import type { HeatmapAnalytics, HeatmapIntensityLevel } from "@/lib/anpr/analytics-types";

type HeatmapTab = "weekly" | "entry_exit" | "movement" | "vehicle_type";
type EntryExitMode = "entries" | "exits" | "combined";
type VehicleTypeAxis = "time_block" | "day_of_week";

const INTENSITY_STYLES: Record<
  "teal" | "emerald" | "sky" | "amber",
  Record<HeatmapIntensityLevel, string>
> = {
  teal: {
    0: "bg-slate-100 text-slate-400 border-slate-200/80 dark:bg-secondary/45 dark:text-muted-foreground/35 dark:border-border/40",
    1: "bg-teal-100 text-teal-900 border-teal-200 dark:bg-teal-500/20 dark:text-teal-200 dark:border-teal-500/30",
    2: "bg-teal-300 text-teal-950 font-medium border-teal-400/70 dark:bg-teal-500/45 dark:text-teal-100 dark:border-teal-400/45",
    3: "bg-teal-500 text-white font-semibold border-teal-600/80 dark:bg-teal-500/75 dark:text-slate-950 dark:border-teal-300/60",
    4: "bg-teal-700 text-white font-bold border-teal-800 shadow-xs dark:bg-teal-400 dark:text-slate-950 dark:border-teal-200",
  },
  emerald: {
    0: "bg-slate-100 text-slate-400 border-slate-200/80 dark:bg-secondary/45 dark:text-muted-foreground/35 dark:border-border/40",
    1: "bg-emerald-100 text-emerald-900 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-200 dark:border-emerald-500/30",
    2: "bg-emerald-300 text-emerald-950 font-medium border-emerald-400/70 dark:bg-emerald-500/45 dark:text-emerald-100 dark:border-emerald-400/45",
    3: "bg-emerald-500 text-white font-semibold border-emerald-600/80 dark:bg-emerald-500/75 dark:text-slate-950 dark:border-emerald-300/60",
    4: "bg-emerald-700 text-white font-bold border-emerald-800 shadow-xs dark:bg-emerald-400 dark:text-slate-950 dark:border-emerald-200",
  },
  sky: {
    0: "bg-slate-100 text-slate-400 border-slate-200/80 dark:bg-secondary/45 dark:text-muted-foreground/35 dark:border-border/40",
    1: "bg-sky-100 text-sky-900 border-sky-200 dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-500/30",
    2: "bg-sky-300 text-sky-950 font-medium border-sky-400/70 dark:bg-sky-500/45 dark:text-sky-100 dark:border-sky-400/45",
    3: "bg-sky-500 text-white font-semibold border-sky-600/80 dark:bg-sky-500/75 dark:text-slate-950 dark:border-sky-300/60",
    4: "bg-sky-700 text-white font-bold border-sky-800 shadow-xs dark:bg-sky-400 dark:text-slate-950 dark:border-sky-200",
  },
  amber: {
    0: "bg-slate-100 text-slate-400 border-slate-200/80 dark:bg-secondary/45 dark:text-muted-foreground/35 dark:border-border/40",
    1: "bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/30",
    2: "bg-amber-300 text-amber-950 font-medium border-amber-400/70 dark:bg-amber-500/45 dark:text-amber-100 dark:border-amber-400/45",
    3: "bg-amber-500 text-white font-semibold border-amber-600/80 dark:bg-amber-500/75 dark:text-slate-950 dark:border-amber-300/60",
    4: "bg-amber-700 text-white font-bold border-amber-800 shadow-xs dark:bg-amber-400 dark:text-slate-950 dark:border-amber-200",
  },
};

function IntensityLegend({ palette }: { palette: "teal" | "emerald" | "sky" | "amber" }) {
  const styles = INTENSITY_STYLES[palette];
  const tiers: Array<{ level: HeatmapIntensityLevel; label: string }> = [
    { level: 0, label: "None" },
    { level: 1, label: "Low" },
    { level: 2, label: "Moderate" },
    { level: 3, label: "High" },
    { level: 4, label: "Peak" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
      <span className="font-mono uppercase tracking-wider text-[9px]">Intensity:</span>
      {tiers.map((t) => (
        <span key={t.level} className="inline-flex items-center gap-1">
          <span className={`inline-block size-3 rounded-[3px] border ${styles[t.level]}`} />
          <span>{t.label}</span>
        </span>
      ))}
    </div>
  );
}

export function AnalyticsHeatmapsPanel({
  heatmaps,
  timezone,
  onSelectVehicleType,
  onSelectCameraId,
}: {
  heatmaps: HeatmapAnalytics;
  timezone: string;
  onSelectVehicleType?: (type: string) => void;
  onSelectCameraId?: (cameraId: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<HeatmapTab>("weekly");
  const [entryExitMode, setEntryExitMode] = useState<EntryExitMode>("entries");
  const [vehicleTypeAxis, setVehicleTypeAxis] = useState<VehicleTypeAxis>("time_block");
  const [hoveredDetail, setHoveredDetail] = useState<string | null>(null);

  const cellByDayHour = new Map(heatmaps.weeklyHourly.map((c) => [`${c.day}::${c.hour}`, c]));

  return (
    <section
      className="ops-glass-card rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-xs space-y-4"
      aria-label="Interactive Traffic Heatmaps"
    >
      {/* Header & Switcher */}
      <div className="flex flex-col gap-3 border-b border-border/70 pb-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Grid3X3 className="size-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground sm:text-base">
              Advanced Traffic & Movement Heatmaps
            </h2>
            <Badge variant="outline" className="font-mono text-[9px] uppercase">
              Actual Timestamps · {timezone}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Interactive intensity matrices computed strictly from real ANPR detection and gate
            movement records
          </p>
        </div>

        {/* 4 Heatmap Mode Selector Pills */}
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border/80 bg-ops-panel p-1">
          {[
            { id: "weekly" as const, label: "Weekly Hourly", icon: Flame },
            { id: "entry_exit" as const, label: "Entry / Exit", icon: Activity },
            { id: "movement" as const, label: "Camera & Zones", icon: Camera },
            { id: "vehicle_type" as const, label: "Vehicle Types", icon: Car },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setHoveredDetail(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-all ${
                  active
                    ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                }`}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Hover Inspection Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-ops-panel/70 px-3 py-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <Info className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate font-mono text-foreground">
            {hoveredDetail ??
              (heatmaps.peakSlot
                ? `Peak traffic slot: ${heatmaps.peakSlot.day} at ${heatmaps.peakSlot.hourLabel} (${heatmaps.peakSlot.total} movements) — Hover or tap any cell to inspect.`
                : "No traffic events recorded in the selected date and filter range.")}
          </span>
        </div>
        <IntensityLegend
          palette={
            activeTab === "entry_exit"
              ? entryExitMode === "exits"
                ? "sky"
                : entryExitMode === "entries"
                  ? "emerald"
                  : "teal"
              : activeTab === "vehicle_type"
                ? "amber"
                : "teal"
          }
        />
      </div>

      {/* =====================================================================
          A. HOURLY TRAFFIC HEATMAP (Days of Week × 24 Hours)
         ===================================================================== */}
      {activeTab === "weekly" && (
        <div className="space-y-3">
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[680px]">
              {/* Hour Column Headers */}
              <div className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 mb-1">
                <span className="font-mono text-[9px] uppercase text-muted-foreground self-end">
                  Day
                </span>
                {Array.from({ length: 24 }, (_, h) => (
                  <span
                    key={h}
                    className="text-center font-mono text-[9px] text-muted-foreground tabular-nums"
                  >
                    {String(h).padStart(2, "0")}
                  </span>
                ))}
              </div>

              {/* Day Rows */}
              <div className="space-y-1">
                {heatmaps.days.map((day) => (
                  <div
                    key={day}
                    className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 items-center"
                  >
                    <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                      {day}
                    </span>
                    {Array.from({ length: 24 }, (_, hour) => {
                      const cell = cellByDayHour.get(`${day}::${hour}`);
                      const total = cell?.total ?? 0;
                      const level = cell?.level ?? 0;
                      return (
                        <button
                          key={hour}
                          type="button"
                          onMouseEnter={() =>
                            setHoveredDetail(
                              `${day} ${String(hour).padStart(2, "0")}:00–${String((hour + 1) % 24).padStart(2, "0")}:00 · Total: ${total} (${cell?.entries ?? 0} IN, ${cell?.exits ?? 0} OUT)`,
                            )
                          }
                          onFocus={() =>
                            setHoveredDetail(
                              `${day} ${String(hour).padStart(2, "0")}:00–${String((hour + 1) % 24).padStart(2, "0")}:00 · Total: ${total} (${cell?.entries ?? 0} IN, ${cell?.exits ?? 0} OUT)`,
                            )
                          }
                          title={`${day} ${String(hour).padStart(2, "0")}:00 · ${total} vehicles (${cell?.entries ?? 0} in / ${cell?.exits ?? 0} out)`}
                          className={`h-7 rounded-[4px] border text-[10px] font-mono tabular-nums transition-transform hover:scale-105 hover:z-10 focus:outline-none focus:ring-1 focus:ring-primary ${INTENSITY_STYLES.teal[level]}`}
                        >
                          {total > 0 ? total : ""}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          C. ENTRY / EXIT HEATMAP (Peak Entry, Peak Exit & Congestion Periods)
         ===================================================================== */}
      {activeTab === "entry_exit" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 flex-1">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/5 px-3 py-2">
                <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <ArrowDownLeft className="size-3 text-emerald-700 dark:text-emerald-400" />
                  Peak Entry Hour
                </p>
                <p className="mt-0.5 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  {heatmaps.entryExitSummary.peakEntryHour}
                </p>
              </div>
              <div className="rounded-lg border border-sky-200 bg-sky-50/70 dark:border-sky-500/30 dark:bg-sky-500/5 px-3 py-2">
                <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <ArrowUpRight className="size-3 text-sky-700 dark:text-sky-400" />
                  Peak Exit Hour
                </p>
                <p className="mt-0.5 font-mono text-xs font-bold text-sky-700 dark:text-sky-400">
                  {heatmaps.entryExitSummary.peakExitHour}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel px-3 py-2">
                <p className="text-[10px] text-muted-foreground">Busiest Entry Day</p>
                <p className="mt-0.5 font-mono text-xs font-bold text-foreground">
                  {heatmaps.entryExitSummary.peakEntryDay}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel px-3 py-2">
                <p className="text-[10px] text-muted-foreground">Busiest Exit Day</p>
                <p className="mt-0.5 font-mono text-xs font-bold text-foreground">
                  {heatmaps.entryExitSummary.peakExitDay}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 rounded-md border border-border/80 bg-ops-panel p-1 self-start">
              {(["entries", "exits", "combined"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setEntryExitMode(m)}
                  className={`rounded px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                    entryExitMode === m
                      ? m === "entries"
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40"
                        : m === "exits"
                          ? "bg-sky-100 text-sky-800 border border-sky-300 font-semibold dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/40"
                          : "bg-primary text-primary-foreground font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {m === "entries" ? "Ingress (IN)" : m === "exits" ? "Egress (OUT)" : "Combined"}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[680px]">
              <div className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 mb-1">
                <span className="font-mono text-[9px] uppercase text-muted-foreground">Day</span>
                {Array.from({ length: 24 }, (_, h) => (
                  <span key={h} className="text-center font-mono text-[9px] text-muted-foreground">
                    {String(h).padStart(2, "0")}
                  </span>
                ))}
              </div>
              <div className="space-y-1">
                {heatmaps.days.map((day) => (
                  <div
                    key={day}
                    className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 items-center"
                  >
                    <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                      {day}
                    </span>
                    {Array.from({ length: 24 }, (_, hour) => {
                      const cell = cellByDayHour.get(`${day}::${hour}`);
                      const val =
                        entryExitMode === "entries"
                          ? (cell?.entries ?? 0)
                          : entryExitMode === "exits"
                            ? (cell?.exits ?? 0)
                            : (cell?.total ?? 0);
                      const level =
                        entryExitMode === "entries"
                          ? (cell?.entryLevel ?? 0)
                          : entryExitMode === "exits"
                            ? (cell?.exitLevel ?? 0)
                            : (cell?.level ?? 0);
                      const palette =
                        entryExitMode === "entries"
                          ? "emerald"
                          : entryExitMode === "exits"
                            ? "sky"
                            : "teal";
                      return (
                        <button
                          key={hour}
                          type="button"
                          onMouseEnter={() =>
                            setHoveredDetail(
                              `${day} ${String(hour).padStart(2, "0")}:00 · Entries: ${cell?.entries ?? 0} | Exits: ${cell?.exits ?? 0} | Net: ${(cell?.entries ?? 0) - (cell?.exits ?? 0)}`,
                            )
                          }
                          className={`h-7 rounded-[4px] border text-[10px] font-mono tabular-nums transition-transform hover:scale-105 ${INTENSITY_STYLES[palette][level]}`}
                        >
                          {val > 0 ? val : ""}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Congestion Periods Summary */}
          {heatmaps.entryExitSummary.congestionPeriods.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
              <span className="font-mono text-[10px] uppercase text-muted-foreground">
                Top Congestion Windows:
              </span>
              {heatmaps.entryExitSummary.congestionPeriods.map((cp, idx) => (
                <Badge
                  key={`${cp.day}-${cp.hourLabel}-${idx}`}
                  variant="outline"
                  className="font-mono text-[10px] border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-300"
                >
                  {cp.day} {cp.hourLabel} · {cp.total} ({cp.entries} in / {cp.exits} out)
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          B. VEHICLE MOVEMENT HEATMAP (Camera & Zone Time-Slot Concentration)
         ===================================================================== */}
      {activeTab === "movement" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono text-[10px] gap-1">
                <MapPin className="size-3 text-primary" />
                High-Traffic Zone: {heatmaps.cameraMovement.busiestZone}
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px] gap-1">
                <Camera className="size-3 text-sky-700 dark:text-sky-400" />
                Busiest Gate: {heatmaps.cameraMovement.busiestCamera}
              </Badge>
            </div>
            {!heatmaps.cameraMovement.hasGeoCoordinates && (
              <span className="text-[10px] text-muted-foreground font-mono">
                Zone-time concentration matrix (GPS coordinates not configured on camera nodes)
              </span>
            )}
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="min-w-[640px] space-y-1.5">
              {/* Header */}
              <div className="grid grid-cols-[minmax(180px,1.4fr)_repeat(6,minmax(0,1fr))_90px] gap-1.5 text-[10px] font-mono uppercase text-muted-foreground px-1">
                <span>Camera / Zone</span>
                {heatmaps.cameraMovement.slotLabels.map((slot) => (
                  <span key={slot} className="text-center">
                    {slot}h
                  </span>
                ))}
                <span className="text-right">Share / Total</span>
              </div>

              {heatmaps.cameraMovement.rows.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  No cameras available for movement concentration analysis.
                </p>
              ) : (
                heatmaps.cameraMovement.rows.map((row) => (
                  <div
                    key={row.cameraId}
                    className="grid grid-cols-[minmax(180px,1.4fr)_repeat(6,minmax(0,1fr))_90px] gap-1.5 items-center rounded-md border border-border/50 bg-ops-panel/40 p-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectCameraId?.(row.cameraId)}
                      className="min-w-0 text-left hover:text-primary transition-colors"
                      title="Click to filter dashboard by this camera"
                    >
                      <p className="truncate text-xs font-semibold text-foreground">
                        {row.cameraName}
                      </p>
                      <p className="truncate font-mono text-[10px] text-muted-foreground">
                        {row.cameraId} · {row.zone} · {row.direction}
                      </p>
                    </button>

                    {row.slots.map((slot) => (
                      <button
                        key={slot.slotLabel}
                        type="button"
                        onMouseEnter={() =>
                          setHoveredDetail(
                            `${row.cameraName} (${row.zone}) · ${slot.slotLabel}h: ${slot.count} total (${slot.entries} IN, ${slot.exits} OUT)`,
                          )
                        }
                        className={`h-8 rounded border font-mono text-[11px] tabular-nums transition-transform hover:scale-105 ${INTENSITY_STYLES.teal[slot.level]}`}
                      >
                        {slot.count > 0 ? slot.count : "·"}
                      </button>
                    ))}

                    <div className="text-right font-mono">
                      <p className="text-xs font-bold text-foreground">{row.totalTraffic}</p>
                      <p className="text-[10px] text-primary">{row.congestionShare}% share</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          D. VEHICLE TYPE HEATMAP (Vehicle Categories × Time of Day / Day of Week)
         ===================================================================== */}
      {activeTab === "vehicle_type" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Compare all 9 vehicle categories across{" "}
              {vehicleTypeAxis === "time_block" ? "4-hour time blocks" : "days of the week"}. Click
              a category to filter dashboard records.
            </p>
            <div className="flex items-center gap-1 rounded-md border border-border/80 bg-ops-panel p-1">
              <button
                type="button"
                onClick={() => setVehicleTypeAxis("time_block")}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  vehicleTypeAxis === "time_block"
                    ? "bg-amber-100 text-amber-900 border border-amber-300 font-semibold dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                By Time of Day
              </button>
              <button
                type="button"
                onClick={() => setVehicleTypeAxis("day_of_week")}
                className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                  vehicleTypeAxis === "day_of_week"
                    ? "bg-amber-100 text-amber-900 border border-amber-300 font-semibold dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                By Day of Week
              </button>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            {vehicleTypeAxis === "time_block" ? (
              <div className="min-w-[580px] space-y-1.5">
                <div className="grid grid-cols-[140px_repeat(6,minmax(0,1fr))_60px] gap-1.5 font-mono text-[10px] uppercase text-muted-foreground px-1">
                  <span>Vehicle Category</span>
                  {heatmaps.vehicleTypeHeatmap.timeBlockLabels.map((lbl) => (
                    <span key={lbl} className="text-center">
                      {lbl}h
                    </span>
                  ))}
                  <span className="text-right">Total</span>
                </div>
                {heatmaps.vehicleTypeHeatmap.byTimeBlock.map((row) => (
                  <div
                    key={row.type}
                    className="grid grid-cols-[140px_repeat(6,minmax(0,1fr))_60px] gap-1.5 items-center"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectVehicleType?.(row.type)}
                      className="truncate text-left text-xs font-medium text-foreground hover:text-primary transition-colors"
                    >
                      {row.label}
                    </button>
                    {row.blocks.map((blk) => (
                      <button
                        key={blk.blockLabel}
                        type="button"
                        onMouseEnter={() =>
                          setHoveredDetail(
                            `${row.label} during ${blk.blockLabel}h · ${blk.count} vehicles`,
                          )
                        }
                        className={`h-7 rounded border font-mono text-[11px] tabular-nums transition-transform hover:scale-105 ${INTENSITY_STYLES.amber[blk.level]}`}
                      >
                        {blk.count > 0 ? blk.count : "·"}
                      </button>
                    ))}
                    <span className="text-right font-mono text-xs font-bold text-foreground">
                      {row.total}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="min-w-[600px] space-y-1.5">
                <div className="grid grid-cols-[140px_repeat(7,minmax(0,1fr))_60px] gap-1.5 font-mono text-[10px] uppercase text-muted-foreground px-1">
                  <span>Vehicle Category</span>
                  {heatmaps.vehicleTypeHeatmap.dayLabels.map((d) => (
                    <span key={d} className="text-center">
                      {d}
                    </span>
                  ))}
                  <span className="text-right">Total</span>
                </div>
                {heatmaps.vehicleTypeHeatmap.byDayOfWeek.map((row) => (
                  <div
                    key={row.type}
                    className="grid grid-cols-[140px_repeat(7,minmax(0,1fr))_60px] gap-1.5 items-center"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectVehicleType?.(row.type)}
                      className="truncate text-left text-xs font-medium text-foreground hover:text-primary transition-colors"
                    >
                      {row.label}
                    </button>
                    {row.days.map((d) => (
                      <button
                        key={d.day}
                        type="button"
                        onMouseEnter={() =>
                          setHoveredDetail(`${row.label} on ${d.day} · ${d.count} vehicles`)
                        }
                        className={`h-7 rounded border font-mono text-[11px] tabular-nums transition-transform hover:scale-105 ${INTENSITY_STYLES.amber[d.level]}`}
                      >
                        {d.count > 0 ? d.count : "·"}
                      </button>
                    ))}
                    <span className="text-right font-mono text-xs font-bold text-foreground">
                      {row.total}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
