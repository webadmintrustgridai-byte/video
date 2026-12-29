import {
  Activity,
  AlertTriangle,
  CalendarDays,
  Car,
  Clock,
  DoorOpen,
  Film,
  Hourglass,
  LogIn,
  LogOut,
  Timer,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Badge } from "@/components/ui/badge";
import { formatDurationHoursMins } from "@/lib/anpr/analytics-engine";
import type { HeatmapIntensityLevel } from "@/lib/anpr/analytics-types";
import type { CommandCenterData, OperationalAnalyticsReportData } from "@/lib/anpr/analytics-types";
import { movementTable, tableFromData, tableOf } from "@/lib/anpr/detail-table";
import { computeTieredOperationalAnalytics } from "@/lib/anpr/enterprise-reports-engine";
import type { VehicleMovementRecord } from "@/lib/anpr/registry-types";
import type {
  IncidentHeatmapMatrixRow,
  SocIncidentAnalytics,
  SocVideoAnalytics,
} from "@/lib/anpr/soc-engine";
import { computeTurnaround } from "@/lib/anpr/turnaround";
import type { CameraHealthMetrics, CameraRecord } from "@/lib/anpr/types";

import { ChartHeading } from "./ops-details";
import { StatRow } from "./ops-ui";
import { TurnaroundPanel } from "./turnaround-panel";

export type SocAnalyticsSubTab =
  "traffic" | "turnaround" | "vehicles" | "incidents" | "video" | "gates";

const SUB_TABS: Array<{ id: SocAnalyticsSubTab; label: string; icon: typeof Activity }> = [
  { id: "traffic", label: "Traffic Analytics", icon: Activity },
  { id: "turnaround", label: "Turnaround (TAT)", icon: Timer },
  { id: "vehicles", label: "Vehicle Analytics", icon: Car },
  { id: "incidents", label: "Incident Analytics", icon: AlertTriangle },
  { id: "video", label: "Video Analytics", icon: Film },
  { id: "gates", label: "Gate Analytics", icon: DoorOpen },
];

const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--border)",
  borderRadius: "0.625rem",
  color: "var(--popover-foreground)",
  fontSize: "11px",
};

const HEAT_CELL_CLASSES: Record<HeatmapIntensityLevel, string> = {
  0: "bg-slate-100 text-slate-400 border-slate-200/80 dark:bg-secondary/40 dark:text-muted-foreground/40 dark:border-border/40",
  1: "bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-500/30",
  2: "bg-orange-200 text-orange-950 border-orange-300 dark:bg-orange-500/40 dark:text-orange-100 dark:border-orange-500/40",
  3: "bg-rose-400 text-white font-semibold border-rose-500/80 dark:bg-rose-500/75 dark:text-slate-950 dark:border-rose-300/60",
  4: "bg-rose-600 text-white font-bold border-rose-700 dark:bg-rose-400 dark:text-slate-950 dark:border-rose-200",
};

const matrixTable = (columns: string[], rows: IncidentHeatmapMatrixRow[]) => ({
  columns: ["", ...columns, "Total"],
  rows: rows.map((r) => [r.rowLabel, ...r.counts, r.total]),
});

export function SocAnalyticsTab({
  analytics,
  commandData,
  incidentAnalytics,
  videoAnalytics,
  initialSubTab = "traffic",
  visits,
  cameras,
  healthById,
  timeZone = "Asia/Kolkata",
}: {
  analytics: OperationalAnalyticsReportData;
  commandData: CommandCenterData;
  incidentAnalytics: SocIncidentAnalytics;
  videoAnalytics: SocVideoAnalytics;
  initialSubTab?: SocAnalyticsSubTab | undefined;
  visits?: VehicleMovementRecord[] | undefined;
  cameras?: CameraRecord[] | undefined;
  healthById?: Record<string, CameraHealthMetrics> | undefined;
  timeZone?: string | undefined;
}) {
  const [subTab, setSubTab] = useState<SocAnalyticsSubTab>(initialSubTab);

  const tiered = useMemo(() => {
    if (!visits || !cameras) return null;
    return computeTieredOperationalAnalytics({
      visits,
      cameras,
      healthById: healthById ?? {},
      mismatchAlerts: [],
      timeZone,
    });
  }, [visits, cameras, healthById, timeZone]);

  // The real time from entry to exit, for the gate where the vehicle came in.
  const gateRows = useMemo(
    () =>
      commandData.gatePerformance.gates.map((gate) => {
        const own = (visits ?? []).filter((v) => v.entryCameraId === gate.cameraId);
        const { finished, average } = computeTurnaround(own, timeZone);
        return { ...gate, turnaround: finished.length ? average : null };
      }),
    [commandData, visits, timeZone],
  );
  const gateTable = () =>
    tableOf(gateRows, [
      ["Gate", (g) => g.name],
      ["Zone", (g) => g.zone],
      ["In", (g) => g.inCount],
      ["Out", (g) => g.outCount],
      ["Waiting now", (g) => g.queueLength],
      ["Average TAT, minutes", (g) => g.turnaround],
    ]);

  const dayHourMap = new Map(
    incidentAnalytics.heatmapDaysHours.map((c) => [`${c.day}::${c.hour}`, c]),
  );

  return (
    <div className="space-y-5" aria-label="Analytics Insights Tab">
      {/* Sub-Navigation Bar (5 Clean Analytics Sub-Tabs — Strictly Data Insights Only) */}
      <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-card p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Analytics
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">Choose what to look at.</p>
        </div>

        <nav
          role="tablist"
          aria-label="Analytics Sub Tabs"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-border/80 bg-ops-panel p-1"
        >
          {SUB_TABS.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                }`}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* 1. TRAFFIC ANALYTICS */}
      {subTab === "traffic" && (
        <section className="space-y-5" aria-label="Traffic Analytics Sub Tab">
          {tiered && (
            <div className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="default" className="text-[10px]">
                    Measured ({tiered.measuredBaselineDays}d baseline)
                  </Badge>
                  <Badge
                    variant={tiered.forecastAvailable ? "outline" : "secondary"}
                    className="text-[10px]"
                  >
                    {tiered.forecastAvailable
                      ? "Forecast / Estimate Unlocked"
                      : "Forecast Locked (<14d history)"}
                  </Badge>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  Camera failure: {tiered.cameraFailureRatePercent}%
                  {tiered.recommendedPeakStaffing !== null
                    ? ` · Est. peak staffing: ${tiered.recommendedPeakStaffing} officers`
                    : ""}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{tiered.forecastReadinessNote}</p>
            </div>
          )}
          <StatRow
            label="Traffic figures"
            stats={[
              {
                label: "Busiest hour",
                details: () => tableFromData(analytics.hourlyTraffic),
                value: commandData.trafficAnalytics.peakHourSummary.hour,
                note: `${commandData.trafficAnalytics.peakHourSummary.volume} vehicles, ${commandData.trafficAnalytics.peakHourSummary.sharePercent}% of all`,
                icon: Clock,
                tone: "navy",
              },
              {
                label: "Usual stay",
                details: () => tableFromData(analytics.stayDuration.buckets),
                value: analytics.stayDuration.averageFormatted,
                note: `${analytics.stayDuration.minFormatted} to ${analytics.stayDuration.maxFormatted}`,
                icon: Hourglass,
                tone: "info",
              },
              {
                label: "Busiest day",
                details: () => tableFromData(analytics.dailyTraffic),
                value: commandData.trafficAnalytics.peakDaySummary.day,
                note: `${commandData.trafficAnalytics.peakDaySummary.volume} in and out`,
                icon: CalendarDays,
                tone: "navy",
              },
              {
                label: "In",
                details: () =>
                  visits
                    ? movementTable(visits.filter((v) => !v.missingEntry))
                    : tableFromData(analytics.dailyTraffic),
                value: analytics.kpis.totalEntries,
                icon: LogIn,
                tone: "info",
              },
              {
                label: "Out",
                details: () =>
                  visits
                    ? movementTable(visits.filter((v) => v.exitTimestamp))
                    : tableFromData(analytics.dailyTraffic),
                value: analytics.kpis.totalExits,
                icon: LogOut,
                tone: "success",
              },
            ]}
          />

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <ChartHeading
                title="Entries and exits by hour"
                table={() => tableFromData(analytics.hourlyTraffic)}
              />
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={analytics.hourlyTraffic}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                    <XAxis
                      dataKey="hour"
                      tick={{ fontSize: 10 }}
                      stroke="var(--muted-foreground)"
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10 }}
                      stroke="var(--muted-foreground)"
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Line
                      type="monotone"
                      dataKey="entries"
                      name="Hourly Entry"
                      stroke="var(--series-in)"
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="exits"
                      name="Hourly Exit"
                      stroke="var(--series-out)"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </article>

            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <ChartHeading
                title="Daily traffic"
                table={() => tableFromData(analytics.dailyTraffic)}
              />
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.dailyTraffic}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                    <XAxis
                      dataKey="displayDate"
                      tick={{ fontSize: 10 }}
                      stroke="var(--muted-foreground)"
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10 }}
                      stroke="var(--muted-foreground)"
                    />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Area
                      type="monotone"
                      dataKey="total"
                      name="Daily Volume"
                      stroke="var(--series-in)"
                      fill="var(--series-in)"
                      fillOpacity={0.2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </article>
          </div>

          <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
            <ChartHeading
              title="How long vehicles stay"
              table={() => tableFromData(analytics.stayDuration.buckets)}
            />
            <div className="h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.stayDuration.buckets}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10 }}
                    stroke="var(--muted-foreground)"
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar
                    dataKey="count"
                    name="Vehicles"
                    fill="var(--series-in)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>
        </section>
      )}

      {subTab === "turnaround" && (
        <TurnaroundPanel
          visits={visits ?? []}
          timeZone={timeZone}
          heatClasses={HEAT_CELL_CLASSES}
        />
      )}

      {/* 2. VEHICLE ANALYTICS */}
      {subTab === "vehicles" &&
        (() => {
          const groups = commandData.vehicleCategoryGroups;
          const comparisonData = [
            {
              label: "Passenger",
              volume: groups.passenger.count,
              metricLabel: `${groups.passenger.sharePercent}% share`,
            },
            {
              label: "Commercial",
              volume: groups.commercial.entries + groups.commercial.exits,
              metricLabel: `${groups.commercial.entries} in / ${groups.commercial.exits} out`,
            },
            {
              label: "Heavy",
              volume: groups.heavy.throughput,
              metricLabel: `${groups.heavy.avgTurnaroundFormatted} turnaround`,
            },
            {
              label: "Two Wheeler",
              volume: groups.twoWheelers.count,
              metricLabel: `Peak ${groups.twoWheelers.peakHour}`,
            },
          ];

          return (
            <section className="space-y-5" aria-label="Vehicle Analytics Sub Tab">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      Passenger Analytics
                    </span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {groups.passenger.sharePercent}%
                    </Badge>
                  </div>
                  <p className="font-mono text-2xl font-bold text-primary">
                    {groups.passenger.count}
                  </p>
                  <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
                    <span>{groups.passenger.subtitle}</span>
                    <span>{groups.passenger.avgStayFormatted} avg stay</span>
                  </div>
                </article>

                <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      Commercial Analytics
                    </span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {groups.commercial.avgProcessingSeconds}s proc
                    </Badge>
                  </div>
                  <p className="font-mono text-2xl font-bold text-primary">
                    {groups.commercial.entries + groups.commercial.exits}
                  </p>
                  <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
                    <span>{groups.commercial.entries} entries</span>
                    <span>{groups.commercial.exits} exits</span>
                  </div>
                </article>

                <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      Heavy Vehicle Analytics
                    </span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      {groups.heavy.avgTurnaroundFormatted}
                    </Badge>
                  </div>
                  <p className="font-mono text-2xl font-bold text-primary">
                    {groups.heavy.throughput}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {groups.heavy.subtitle}
                  </p>
                </article>

                <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">
                      Two Wheeler Analytics
                    </span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      Peak {groups.twoWheelers.peakHour}
                    </Badge>
                  </div>
                  <p className="font-mono text-2xl font-bold text-primary">
                    {groups.twoWheelers.count}
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {groups.twoWheelers.subtitle}
                  </p>
                </article>
              </div>

              <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
                <ChartHeading
                  title="Vehicles by kind"
                  table={() => tableFromData(comparisonData)}
                />
                <div className="h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={comparisonData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11 }}
                        stroke="var(--muted-foreground)"
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 10 }}
                        stroke="var(--muted-foreground)"
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar
                        dataKey="volume"
                        name="Traffic Volume"
                        fill="var(--series-in)"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </article>
            </section>
          );
        })()}

      {/* 3. INCIDENT ANALYTICS + 4 INCIDENT HEATMAPS */}
      {subTab === "incidents" && (
        <section className="space-y-6" aria-label="Incident Analytics Sub Tab">
          {/* Resolution Performance Strip */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <p className="text-xs text-muted-foreground">Total Logged Incidents</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-foreground">
                {incidentAnalytics.total}
              </p>
            </article>
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <p className="text-xs text-muted-foreground">Resolution Rate</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {incidentAnalytics.resolutionRatePercent}%
              </p>
            </article>
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <p className="text-xs text-muted-foreground">Mean Time to Resolve</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-foreground">
                {incidentAnalytics.avgResolutionMinutes}m
              </p>
            </article>
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <p className="text-xs text-muted-foreground">Unresolved Backlog</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-rose-700 dark:text-rose-400">
                {incidentAnalytics.openCount + incidentAnalytics.inProgressCount}
              </p>
            </article>
          </div>

          {/* Incidents by Type, Severity, Gate & Location */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <ChartHeading
                title="Incidents by type"
                table={() => tableFromData(incidentAnalytics.byType)}
              />
              <div className="h-60 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={incidentAnalytics.byType.slice(0, 8)} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar
                      dataKey="count"
                      name="Incidents"
                      fill="var(--series-in)"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>

            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <ChartHeading
                title="Incidents by severity"
                table={() => tableFromData(incidentAnalytics.bySeverity)}
              />
              <div className="h-60 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={incidentAnalytics.bySeverity}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                    <XAxis dataKey="severity" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="count" name="Incidents" radius={[4, 4, 0, 0]}>
                      {incidentAnalytics.bySeverity.map((s) => (
                        <Cell key={s.severity} fill={s.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>

            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <ChartHeading
                title="Incidents by gate"
                table={() => tableFromData(incidentAnalytics.byGate)}
              />
              <div className="h-60 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={incidentAnalytics.byGate.slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                    <XAxis dataKey="gate" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar
                      dataKey="count"
                      name="Total Incidents"
                      fill="var(--ops-warning)"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="critical"
                      name="Critical"
                      fill="var(--ops-critical)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>

            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <ChartHeading
                title="Incidents by location"
                table={() => tableFromData(incidentAnalytics.byLocation)}
              />
              <div className="h-60 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={incidentAnalytics.byLocation.slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                    <XAxis dataKey="location" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar
                      dataKey="count"
                      name="Incidents"
                      fill="var(--series-in)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>
          </div>

          {/* 4 REQUIRED INCIDENT HEATMAPS */}
          <div className="space-y-5" aria-label="Incident Heatmaps">
            {/* HEATMAP 1: Days vs Hours (Mon..Sun x 00..23) */}
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <ChartHeading
                title="Incidents by day and hour"
                table={() => ({
                  columns: ["Hour", ...incidentAnalytics.days],
                  rows: Array.from({ length: 24 }, (_, hour) => [
                    `${String(hour).padStart(2, "0")}:00`,
                    ...incidentAnalytics.days.map(
                      (day) => dayHourMap.get(`${day}::${hour}`)?.count ?? 0,
                    ),
                  ]),
                })}
              />
              <div className="overflow-x-auto">
                <div className="min-w-[480px]">
                  <div className="mb-1 grid grid-cols-[54px_repeat(7,minmax(0,1fr))] gap-1 text-center font-mono text-[10px] font-semibold text-muted-foreground">
                    <span className="text-left">Hour</span>
                    {incidentAnalytics.days.map((d) => (
                      <span key={d}>{d}</span>
                    ))}
                  </div>
                  <div className="space-y-1">
                    {Array.from({ length: 24 }, (_, hour) => (
                      <div
                        key={hour}
                        className="grid grid-cols-[54px_repeat(7,minmax(0,1fr))] gap-1 items-center"
                      >
                        <span className="font-mono text-[10px] text-muted-foreground">
                          {String(hour).padStart(2, "0")}:00
                        </span>
                        {incidentAnalytics.days.map((day) => {
                          const cell = dayHourMap.get(`${day}::${hour}`);
                          const count = cell?.count ?? 0;
                          const level = cell?.level ?? 0;
                          return (
                            <div
                              key={`${day}-${hour}`}
                              title={`${day} ${String(hour).padStart(2, "0")}:00 — ${count} incidents`}
                              className={`flex h-5 items-center justify-center rounded border font-mono text-[10px] ${HEAT_CELL_CLASSES[level]}`}
                            >
                              {count > 0 ? count : ""}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </article>

            {/* HEATMAPS 2, 3, 4 */}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
              {/* HEATMAP 2: Gate vs Incident Count */}
              <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
                <ChartHeading
                  title="Incidents by gate and kind"
                  table={() =>
                    matrixTable(
                      incidentAnalytics.heatmapGateColumns,
                      incidentAnalytics.heatmapGateVsIncident,
                    )
                  }
                  className="text-xs uppercase tracking-wider text-foreground"
                />
                <div className="overflow-x-auto">
                  <div className="min-w-[360px] space-y-1.5 text-[10px]">
                    <div className="grid grid-cols-[120px_repeat(5,minmax(0,1fr))] gap-1 font-mono text-muted-foreground">
                      <span>Gate</span>
                      {incidentAnalytics.heatmapGateColumns.map((col) => (
                        <span key={col} className="truncate text-center">
                          {col.slice(0, 4)}
                        </span>
                      ))}
                    </div>
                    {incidentAnalytics.heatmapGateVsIncident.map((row) => (
                      <div
                        key={row.rowLabel}
                        className="grid grid-cols-[120px_repeat(5,minmax(0,1fr))] gap-1 items-center"
                      >
                        <span className="truncate font-medium text-foreground">{row.rowLabel}</span>
                        {row.counts.map((c, idx) => (
                          <div
                            key={idx}
                            className={`flex h-6 items-center justify-center rounded border font-mono ${HEAT_CELL_CLASSES[row.levels[idx] ?? 0]}`}
                          >
                            {c}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </article>

              {/* HEATMAP 3: Zone vs Incident Count */}
              <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
                <ChartHeading
                  title="Incidents by zone and kind"
                  table={() =>
                    matrixTable(
                      incidentAnalytics.heatmapZoneColumns,
                      incidentAnalytics.heatmapZoneVsIncident,
                    )
                  }
                  className="text-xs uppercase tracking-wider text-foreground"
                />
                <div className="overflow-x-auto">
                  <div className="min-w-[360px] space-y-1.5 text-[10px]">
                    <div className="grid grid-cols-[120px_repeat(5,minmax(0,1fr))] gap-1 font-mono text-muted-foreground">
                      <span>Zone</span>
                      {incidentAnalytics.heatmapZoneColumns.map((col) => (
                        <span key={col} className="truncate text-center">
                          {col.slice(0, 4)}
                        </span>
                      ))}
                    </div>
                    {incidentAnalytics.heatmapZoneVsIncident.map((row) => (
                      <div
                        key={row.rowLabel}
                        className="grid grid-cols-[120px_repeat(5,minmax(0,1fr))] gap-1 items-center"
                      >
                        <span className="truncate font-medium text-foreground">{row.rowLabel}</span>
                        {row.counts.map((c, idx) => (
                          <div
                            key={idx}
                            className={`flex h-6 items-center justify-center rounded border font-mono ${HEAT_CELL_CLASSES[row.levels[idx] ?? 0]}`}
                          >
                            {c}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </article>

              {/* HEATMAP 4: Incident Severity Heatmap */}
              <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
                <ChartHeading
                  title="Incidents by severity and kind"
                  table={() =>
                    matrixTable(
                      incidentAnalytics.heatmapSeverityColumns,
                      incidentAnalytics.heatmapSeverityMatrix,
                    )
                  }
                  className="text-xs uppercase tracking-wider text-foreground"
                />
                <div className="overflow-x-auto">
                  <div className="min-w-[340px] space-y-1.5 text-[10px]">
                    <div className="grid grid-cols-[120px_repeat(4,minmax(0,1fr))] gap-1 font-mono text-muted-foreground">
                      <span>Gate</span>
                      {incidentAnalytics.heatmapSeverityColumns.map((col) => (
                        <span key={col} className="truncate text-center">
                          {col}
                        </span>
                      ))}
                    </div>
                    {incidentAnalytics.heatmapSeverityMatrix.map((row) => (
                      <div
                        key={row.rowLabel}
                        className="grid grid-cols-[120px_repeat(4,minmax(0,1fr))] gap-1 items-center"
                      >
                        <span className="truncate font-medium text-foreground">{row.rowLabel}</span>
                        {row.counts.map((c, idx) => (
                          <div
                            key={idx}
                            className={`flex h-6 items-center justify-center rounded border font-mono ${HEAT_CELL_CLASSES[row.levels[idx] ?? 0]}`}
                          >
                            {c}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>
      )}

      {/* 4. VIDEO ANALYTICS */}
      {subTab === "video" && (
        <section className="space-y-5" aria-label="Video Analytics Sub Tab">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <p className="text-xs text-muted-foreground">Videos Captured</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-foreground">
                {videoAnalytics.totalVideos}
              </p>
            </article>
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <p className="text-xs text-muted-foreground">Images &amp; Frames</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-foreground">
                {videoAnalytics.totalImages}
              </p>
            </article>
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <p className="text-xs text-muted-foreground">Camera Utilization</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-primary">
                {videoAnalytics.avgUtilizationPercent}%
              </p>
            </article>
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <p className="text-xs text-muted-foreground">Synced Evidence</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                {videoAnalytics.syncedCount}
              </p>
            </article>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <ChartHeading
                title="Videos by camera"
                table={() => tableFromData(videoAnalytics.byCamera)}
              />
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={videoAnalytics.byCamera}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                    <XAxis dataKey="camera" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar
                      dataKey="videos"
                      name="Videos"
                      fill="var(--series-in)"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="images"
                      name="Images"
                      fill="var(--series-out)"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </article>

            <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
              <ChartHeading
                title="Videos by incident and vehicle"
                table={() => tableFromData(videoAnalytics.byVehicle)}
              />
              <div className="space-y-3 text-xs">
                <div>
                  <p className="mb-1.5 font-mono text-[10px] uppercase text-muted-foreground">
                    By Incident Category
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {videoAnalytics.byIncident.map((item) => (
                      <Badge
                        key={item.category}
                        variant="outline"
                        className="font-mono text-[11px]"
                      >
                        {item.category}: {item.count}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="border-t border-border/60 pt-3">
                  <p className="mb-1.5 font-mono text-[10px] uppercase text-muted-foreground">
                    Top Videos By Vehicle
                  </p>
                  <div className="space-y-1.5">
                    {videoAnalytics.byVehicle.slice(0, 5).map((v) => (
                      <div
                        key={v.vehicle}
                        className="flex items-center justify-between rounded-md border border-border/60 bg-ops-panel/50 px-3 py-1.5 font-mono text-[11px]"
                      >
                        <span className="font-semibold text-foreground">{v.vehicle}</span>
                        <span className="text-muted-foreground">
                          {v.videos} videos · {v.images} images
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </article>
          </div>
        </section>
      )}

      {/* 5. GATE ANALYTICS */}
      {subTab === "gates" && (
        <section className="space-y-5" aria-label="Gate Analytics Sub Tab">
          <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
            <ChartHeading title="Entries and exits by gate" table={gateTable} />
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={gateRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="gateCode" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar
                    dataKey="inCount"
                    name="Entries"
                    fill="var(--series-in)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="outCount"
                    name="Exits"
                    fill="var(--series-out)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>

          <article className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs overflow-x-auto">
            <ChartHeading title="Gate performance" table={gateTable} />
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border/70 font-mono text-[10px] uppercase text-muted-foreground">
                  <th className="py-2 pr-3">Gate</th>
                  <th className="px-2 py-2">Zone</th>
                  <th className="px-2 py-2">In / Out</th>
                  <th className="px-2 py-2">Queue</th>
                  <th className="px-2 py-2">Average TAT</th>
                  <th className="px-2 py-2">Utilization</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {gateRows.map((g) => (
                  <tr key={g.gateId}>
                    <td className="py-2 pr-3 font-mono font-bold text-primary">
                      {g.gateCode} · {g.name}
                    </td>
                    <td className="px-2 py-2 text-muted-foreground">{g.zone}</td>
                    <td className="px-2 py-2 font-mono">
                      {g.inCount} / {g.outCount}
                    </td>
                    <td className="px-2 py-2 font-mono">{g.queueLength}</td>
                    <td className="px-2 py-2 font-mono">
                      {g.turnaround === null ? "–" : formatDurationHoursMins(g.turnaround)}
                    </td>
                    <td className="px-2 py-2 font-mono">{g.utilizationPercent}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>
        </section>
      )}
    </div>
  );
}
