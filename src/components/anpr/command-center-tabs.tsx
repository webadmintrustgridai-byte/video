import { waitText } from "@/lib/anpr/command-center-engine";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Award,
  Bike,
  Brain,
  Bus,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  Gauge,
  Lightbulb,
  Repeat,
  Route,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Truck,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Badge } from "@/components/ui/badge";
import type { VehicleType } from "@/lib/anpr/anpr-types";
import type { CommandCenterData, OperationalAnalyticsReportData } from "@/lib/anpr/analytics-types";
import { AnalyticsHeatmapsPanel } from "./analytics-heatmaps";
import {
  CalendarActivityHeatmap,
  InteractiveGateMap,
  OperationalScorecardsStrip,
  QueueMonitoringWidget,
  RealTimeActivityFeedWidget,
  SankeyFlowDiagram,
} from "./command-center-visualizations";

const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--border)",
  borderRadius: "0.625rem",
  color: "var(--popover-foreground)",
  fontSize: "11px",
};

const VEHICLE_TYPE_PALETTE: Record<VehicleType, string> = {
  Motorcycle: "#06b6d4",
  Car: "#3b82f6",
  SUV: "#8b5cf6",
  Bus: "#f59e0b",
  Truck: "#ef4444",
  Van: "#a855f7",
  "Auto Rickshaw": "#10b981",
  Commercial: "#ec4899",
  Ambulance: "#84cc16",
  "Fire vehicle": "#b91c1c",
  Other: "#64748b",
};

function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "--:--";
  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

// ============================================================================
// TAB 2: TRAFFIC ANALYTICS
// ============================================================================
export function TrafficAnalyticsTab({
  analytics,
  commandData,
  onSelectVehicleType,
  onSelectCameraId,
}: {
  analytics: OperationalAnalyticsReportData;
  commandData: CommandCenterData;
  onSelectVehicleType: (type: VehicleType | "ALL") => void;
  onSelectCameraId: (cameraId: string) => void;
}) {
  const { trafficAnalytics } = commandData;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-4"
    >
      {/* Peak Hour + Peak Day + Stay Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted-foreground">
              Peak Hour Detection
            </span>
            <Flame className="size-4 text-amber-700 dark:text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-foreground">
            {trafficAnalytics.peakHourSummary.hour}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            {trafficAnalytics.peakHourSummary.volume} vehicles (
            {trafficAnalytics.peakHourSummary.sharePercent}% of daily volume)
          </p>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted-foreground">
              Peak Day Detection
            </span>
            <TrendingUp className="size-4 text-cyan-700 dark:text-cyan-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-foreground">
            {trafficAnalytics.peakDaySummary.day}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            {trafficAnalytics.peakDaySummary.volume} detections (
            {trafficAnalytics.peakDaySummary.sharePercent}% of week)
          </p>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted-foreground">
              Avg Dwell &amp; Turnaround
            </span>
            <Clock className="size-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-foreground">
            {analytics.stayDuration.averageFormatted}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            Min {analytics.stayDuration.minFormatted} · Max {analytics.stayDuration.maxFormatted}
          </p>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-muted-foreground">
              Net Flow Imbalance
            </span>
            <Gauge className="size-4 text-primary" />
          </div>
          <p className="mt-2 font-mono text-xl font-bold text-foreground">
            {analytics.trafficFlow.imbalance >= 0
              ? `+${analytics.trafficFlow.imbalance}`
              : analytics.trafficFlow.imbalance}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            {analytics.trafficFlow.imbalanceLabel} ({analytics.trafficFlow.totalIncoming} IN /{" "}
            {analytics.trafficFlow.totalOutgoing} OUT)
          </p>
        </article>
      </div>

      {/* Hourly Entry vs Exit Dual Line Chart & 24h Traffic Forecast */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-foreground">
                Hourly Traffic Analysis (Entry vs Exit Frequency)
              </h3>
              <p className="text-[10px] text-muted-foreground">
                Dual-line ingress and egress frequency across 24 hours
              </p>
            </div>
            <Badge variant="outline" className="font-mono text-[9px]">
              24H DUAL LINE
            </Badge>
          </div>
          <div className="h-60 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics.hourlyTraffic}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                <XAxis dataKey="hour" tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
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
                  name="Entry Frequency"
                  stroke="#06b6d4"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="exits"
                  name="Exit Frequency"
                  stroke="#10b981"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-foreground">
                Traffic Forecast &amp; 24-Hour Movement Trend
              </h3>
              <p className="text-[10px] text-muted-foreground">
                Actual volume vs smoothed predictive lane load
              </p>
            </div>
            <Badge variant="outline" className="font-mono text-[9px]">
              PREDICTIVE VOLUME
            </Badge>
          </div>
          <div className="h-60 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trafficAnalytics.forecastSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                <XAxis dataKey="hour" tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10 }}
                  stroke="var(--muted-foreground)"
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar
                  dataKey="actualVolume"
                  name="Actual 24h Volume"
                  fill="#3b82f6"
                  radius={[3, 3, 0, 0]}
                />
                <Line
                  type="monotone"
                  dataKey="predictedVolume"
                  name="Forecast Volume"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>

      {/* Turnaround / Wait Delay Trend & Monthly / Dwell Time Analysis */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-foreground">
                Vehicle Turnaround Time Trend &amp; Wait Delay
              </h3>
              <p className="text-[10px] text-muted-foreground">
                Hourly gate clearance delay (seconds) across active barrier lanes
              </p>
            </div>
          </div>
          <div className="h-56 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trafficAnalytics.forecastSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                <XAxis dataKey="hour" tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10 }}
                  stroke="var(--muted-foreground)"
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Area
                  type="monotone"
                  dataKey="avgWaitSeconds"
                  name="Avg Turnaround Wait (s)"
                  stroke="#8b5cf6"
                  fill="#8b5cf6"
                  fillOpacity={0.22}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-foreground">
                Average Dwell Time Distribution &amp; Monthly Volume
              </h3>
              <p className="text-[10px] text-muted-foreground">
                Stay duration brackets across completed visits
              </p>
            </div>
          </div>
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
                <Bar dataKey="count" name="Vehicles" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>

      {/* Monthly Trend Analysis */}
      <article className="ops-glass-card rounded-xl border border-border/80 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold text-foreground">Monthly Trend Analysis</h3>
            <p className="text-[10px] text-muted-foreground">
              Year-to-date entries vs exits by month
            </p>
          </div>
        </div>
        <div className="h-52 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={analytics.monthlyTraffic}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 10 }}
                stroke="var(--muted-foreground)"
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Bar dataKey="entries" name="Entries" fill="#06b6d4" radius={[3, 3, 0, 0]} />
              <Bar dataKey="exits" name="Exits" fill="#10b981" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </article>

      {/* Daily, Weekly & Calendar Activity Heatmaps */}
      <div id="traffic-heatmaps-section" className="space-y-4 scroll-mt-24">
        <AnalyticsHeatmapsPanel
          heatmaps={analytics.heatmaps}
          timezone={analytics.timezone}
          onSelectVehicleType={(type) => onSelectVehicleType(type as VehicleType)}
          onSelectCameraId={onSelectCameraId}
        />

        <CalendarActivityHeatmap cells={trafficAnalytics.calendarHeatmap} />
      </div>
    </motion.div>
  );
}

// ============================================================================
// TAB 3: VEHICLE CATEGORIES
// ============================================================================
export function VehicleCategoriesTab({
  analytics,
  commandData,
  selectedVehicleType,
  onSelectVehicleType,
}: {
  analytics: OperationalAnalyticsReportData;
  commandData: CommandCenterData;
  selectedVehicleType: VehicleType | "ALL";
  onSelectVehicleType: (type: VehicleType | "ALL") => void;
}) {
  const { passenger, commercial, heavy, twoWheelers } = commandData.vehicleCategoryGroups;
  const { byTimeBlock, timeBlockLabels } = analytics.heatmaps.vehicleTypeHeatmap;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-4"
    >
      {/* 4 Dedicated Vehicle Group Sections */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* PASSENGER VEHICLES */}
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg border border-blue-500/35 bg-blue-500/12 text-blue-400">
                <Car className="size-4" />
              </span>
              <div>
                <h3 className="font-mono text-xs font-bold uppercase text-foreground">
                  {passenger.title}
                </h3>
                <p className="text-[10px] text-muted-foreground">{passenger.subtitle}</p>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              {passenger.sharePercent}% Share
            </Badge>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Count</p>
              <p className="font-mono text-lg font-bold text-foreground">{passenger.count}</p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Stay Duration</p>
              <p className="font-mono text-sm font-bold text-foreground">
                {passenger.avgStayFormatted}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Volume Share</p>
              <p className="font-mono text-lg font-bold text-blue-400">{passenger.sharePercent}%</p>
            </div>
          </div>
          <div className="mt-3 h-36 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={passenger.trend}>
                <XAxis dataKey="label" tick={{ fontSize: 9 }} stroke="var(--muted-foreground)" />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 9 }}
                  stroke="var(--muted-foreground)"
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Area
                  type="monotone"
                  dataKey="value"
                  name="Volume Trend"
                  stroke="#3b82f6"
                  fill="#3b82f6"
                  fillOpacity={0.22}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* COMMERCIAL VEHICLES */}
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg border border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400">
                <Truck className="size-4" />
              </span>
              <div>
                <h3 className="font-mono text-xs font-bold uppercase text-foreground">
                  {commercial.title}
                </h3>
                <p className="text-[10px] text-muted-foreground">{commercial.subtitle}</p>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              {commercial.avgProcessingSeconds}s Process
            </Badge>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Entries</p>
              <p className="font-mono text-lg font-bold text-foreground">{commercial.entries}</p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Exits</p>
              <p className="font-mono text-lg font-bold text-foreground">{commercial.exits}</p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Avg Process</p>
              <p className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400">
                {commercial.avgProcessingSeconds}s
              </p>
            </div>
          </div>
          <div className="mt-3 h-36 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={commercial.trend}>
                <XAxis dataKey="label" tick={{ fontSize: 9 }} stroke="var(--muted-foreground)" />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 9 }}
                  stroke="var(--muted-foreground)"
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="entries" name="Entries" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="exits" name="Exits" fill="#06b6d4" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* HEAVY VEHICLES */}
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg border border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-400">
                <Bus className="size-4" />
              </span>
              <div>
                <h3 className="font-mono text-xs font-bold uppercase text-foreground">
                  {heavy.title}
                </h3>
                <p className="text-[10px] text-muted-foreground">{heavy.subtitle}</p>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              Turnaround {heavy.avgTurnaroundFormatted}
            </Badge>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Heavy Throughput</p>
              <p className="font-mono text-lg font-bold text-foreground">{heavy.throughput}</p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Turnaround Time</p>
              <p className="font-mono text-lg font-bold text-amber-700 dark:text-amber-400">
                {heavy.avgTurnaroundFormatted}
              </p>
            </div>
          </div>
          <div className="mt-3 h-36 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={heavy.trend}>
                <XAxis dataKey="label" tick={{ fontSize: 9 }} stroke="var(--muted-foreground)" />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 9 }}
                  stroke="var(--muted-foreground)"
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="throughput" name="Throughput" fill="#f59e0b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* TWO WHEELERS */}
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="flex items-start justify-between gap-2 border-b border-border/60 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg border border-cyan-500/35 bg-cyan-500/12 text-cyan-700 dark:text-cyan-400">
                <Bike className="size-4" />
              </span>
              <div>
                <h3 className="font-mono text-xs font-bold uppercase text-foreground">
                  {twoWheelers.title}
                </h3>
                <p className="text-[10px] text-muted-foreground">{twoWheelers.subtitle}</p>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              Peak {twoWheelers.peakHour}
            </Badge>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Two Wheeler Count</p>
              <p className="font-mono text-lg font-bold text-foreground">{twoWheelers.count}</p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
              <p className="text-[9px] uppercase text-muted-foreground">Peak Usage Hour</p>
              <p className="font-mono text-lg font-bold text-cyan-700 dark:text-cyan-400">
                {twoWheelers.peakHour}
              </p>
            </div>
          </div>
          <div className="mt-3 h-36 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={twoWheelers.usagePattern}>
                <XAxis dataKey="hour" tick={{ fontSize: 9 }} stroke="var(--muted-foreground)" />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 9 }}
                  stroke="var(--muted-foreground)"
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="count"
                  name="Daily Usage Pattern"
                  fill="#06b6d4"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>

      {/* Category Comparison & Category Share % + Traffic Heatmap */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <h3 className="text-xs font-semibold text-foreground">
            Vehicle Category Comparison (Current vs Previous Period)
          </h3>
          <p className="text-[10px] text-muted-foreground mb-3">
            Click any bar or chip to apply global Vehicle Type filter
          </p>
          <div className="h-60 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.vehicleTypes}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                <XAxis dataKey="label" tick={{ fontSize: 9 }} stroke="var(--muted-foreground)" />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10 }}
                  stroke="var(--muted-foreground)"
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar dataKey="count" name="Current Period" fill="#06b6d4" radius={[3, 3, 0, 0]} />
                <Bar
                  dataKey="previousCount"
                  name="Previous Period"
                  fill="#64748b"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <h3 className="text-xs font-semibold text-foreground">Vehicle Category Share %</h3>
          <p className="text-[10px] text-muted-foreground mb-3">
            Proportional distribution across all 9 classification tiers
          </p>
          <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-2">
            <div className="h-52 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.vehicleTypes.filter((v) => v.count > 0)}
                    dataKey="count"
                    nameKey="label"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={2}
                    onClick={(entry: { type?: VehicleType }) => {
                      if (entry.type) {
                        onSelectVehicleType(
                          selectedVehicleType === entry.type ? "ALL" : entry.type,
                        );
                      }
                    }}
                  >
                    {analytics.vehicleTypes
                      .filter((v) => v.count > 0)
                      .map((entry) => (
                        <Cell key={entry.type} fill={VEHICLE_TYPE_PALETTE[entry.type]} />
                      ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1.5">
              {analytics.vehicleTypes.map((vt) => (
                <button
                  key={vt.type}
                  type="button"
                  onClick={() =>
                    onSelectVehicleType(selectedVehicleType === vt.type ? "ALL" : vt.type)
                  }
                  className={`flex w-full items-center justify-between rounded border px-2 py-1 text-[10px] transition-colors ${
                    selectedVehicleType === vt.type
                      ? "border-primary bg-primary/15 text-foreground"
                      : "border-border/60 bg-ops-panel/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: VEHICLE_TYPE_PALETTE[vt.type] }}
                    />
                    {vt.label}
                  </span>
                  <span className="font-mono font-semibold text-foreground">
                    {vt.count} ({vt.percentage}%)
                  </span>
                </button>
              ))}
            </div>
          </div>
        </article>
      </div>

      {/* Vehicle Category Traffic Heatmap Matrix */}
      <article className="ops-glass-card rounded-xl border border-border/80 p-4">
        <h3 className="text-xs font-semibold text-foreground">
          Vehicle Category Traffic Heatmap (Category × Time Window)
        </h3>
        <p className="mt-0.5 text-[10px] text-muted-foreground">
          Traffic concentration intensity across 4-hour operational blocks
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[540px] border-collapse text-left text-[11px]">
            <thead>
              <tr className="border-b border-border/70 font-mono text-[10px] text-muted-foreground">
                <th className="py-2 pr-3">Category</th>
                {timeBlockLabels.map((lbl) => (
                  <th key={lbl} className="px-2 py-2 text-center">
                    {lbl}h
                  </th>
                ))}
                <th className="pl-2 py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {byTimeBlock.map((row) => (
                <tr key={row.type}>
                  <td className="py-2 pr-3 font-medium text-foreground">{row.label}</td>
                  {row.blocks.map((b) => {
                    const cls =
                      b.level >= 4
                        ? "bg-amber-500/80 text-slate-950 font-bold"
                        : b.level === 3
                          ? "bg-emerald-500/65 text-white font-semibold"
                          : b.level === 2
                            ? "bg-cyan-500/45 text-foreground"
                            : b.level === 1
                              ? "bg-cyan-500/20 text-foreground"
                              : "bg-secondary/40 text-muted-foreground/50";
                    return (
                      <td key={b.blockLabel} className="px-1 py-1 text-center">
                        <span
                          className={`inline-block w-full rounded py-1 font-mono text-[10px] ${cls}`}
                        >
                          {b.count}
                        </span>
                      </td>
                    );
                  })}
                  <td className="pl-2 py-2 text-right font-mono font-bold text-foreground">
                    {row.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </motion.div>
  );
}

// ============================================================================
// TAB 4: GATE PERFORMANCE
// ============================================================================
export function GatePerformanceTab({
  commandData,
  selectedCameraId,
  onSelectCameraId,
  onOpenGateDetail,
}: {
  commandData: CommandCenterData;
  selectedCameraId: string;
  onSelectCameraId: (cameraId: string) => void;
  onOpenGateDetail?:
    ((gate: CommandCenterData["gatePerformance"]["gates"][number]) => void) | undefined;
}) {
  const { gates, slaTargetSeconds, overallSlaPercent, waitingTrend } = commandData.gatePerformance;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-4"
    >
      {/* SLA Performance Hero Strip */}
      <article className="ops-glass-card rounded-xl border border-border/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400">
              <Award className="size-5" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Gate SLA Performance (Target Processing &lt; {slaTargetSeconds} sec)
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Automated barrier verification &amp; optical lane clearance achievement across
                active gates
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {overallSlaPercent}%
            </p>
            <p className="font-mono text-[10px] uppercase text-muted-foreground">
              Overall SLA Achievement
            </p>
          </div>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className={`h-full rounded-full transition-all ${
              overallSlaPercent >= 90
                ? "bg-emerald-400"
                : overallSlaPercent >= 75
                  ? "bg-amber-400"
                  : "bg-rose-500"
            }`}
            style={{ width: `${overallSlaPercent}%` }}
          />
        </div>
      </article>

      {/* Gate Comparison Table */}
      <article className="ops-glass-card rounded-xl border border-border/80 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-semibold text-foreground">Gate Comparison Table</h3>
            <p className="text-[10px] text-muted-foreground">
              Lane-by-lane throughput, queue delay, processing speed &amp; operational SLA
            </p>
          </div>
          <Badge variant="outline" className="font-mono text-[9px]">
            {gates.length} CONFIGURED GATES
          </Badge>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 font-mono text-[10px] uppercase text-muted-foreground">
                <th className="py-2 pr-3">Gate</th>
                <th className="px-2 py-2 text-right">In Count</th>
                <th className="px-2 py-2 text-right">Out Count</th>
                <th className="px-2 py-2 text-right">Avg Wait</th>
                <th className="px-2 py-2 text-right">Avg Process Time</th>
                <th className="px-2 py-2 text-center">Peak Hour</th>
                <th className="px-2 py-2 text-right">Util %</th>
                <th className="px-2 py-2 text-right">Congestion</th>
                <th className="pl-2 py-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {gates.map((gate) => {
                const statusBadge =
                  gate.status === "Open"
                    ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                    : gate.status === "Busy"
                      ? "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-400"
                      : gate.status === "Maintenance"
                        ? "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-400"
                        : "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-400";
                return (
                  <tr
                    key={gate.cameraId}
                    onClick={() => {
                      onSelectCameraId(selectedCameraId === gate.cameraId ? "ALL" : gate.cameraId);
                      onOpenGateDetail?.(gate);
                    }}
                    className="cursor-pointer transition-colors hover:bg-ops-panel/60"
                  >
                    <td className="py-2.5 pr-3">
                      <p className="font-mono font-bold text-foreground">
                        {gate.gateCode} · {gate.name}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {gate.cameraId} · {gate.zone}
                      </p>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold text-cyan-700 dark:text-cyan-400">
                      {gate.inCount}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                      {gate.outCount}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-foreground">
                      {waitText(gate.avgWaitSeconds)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-foreground">
                      {gate.avgProcessSeconds}s
                    </td>
                    <td className="px-2 py-2.5 text-center font-mono text-muted-foreground">
                      {gate.peakHour}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-foreground">
                      {gate.utilizationPercent}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-amber-700 dark:text-amber-400">
                      {gate.congestionScore}/100
                    </td>
                    <td className="pl-2 py-2.5 text-right">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold ${statusBadge}`}
                      >
                        {gate.status}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </article>

      {/* Waiting Time & Queue Length Trend + Gate Throughput & Utilization Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <h3 className="text-xs font-semibold text-foreground">
            Waiting Time Trend &amp; Queue Length Trend
          </h3>
          <p className="mb-3 text-[10px] text-muted-foreground">
            Gate delay (sec) vs simultaneous queued vehicle volume
          </p>
          <div className="h-56 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={waitingTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                <XAxis dataKey="hour" tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10 }}
                  stroke="var(--muted-foreground)"
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Line
                  type="monotone"
                  dataKey="avgWaitSec"
                  name="Avg Wait (sec)"
                  stroke="#f59e0b"
                  strokeWidth={2}
                />
                <Bar
                  dataKey="queueLength"
                  name="Queue Depth"
                  fill="#06b6d4"
                  radius={[3, 3, 0, 0]}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <h3 className="text-xs font-semibold text-foreground">
            Gate Throughput, Utilization % &amp; Congestion Score
          </h3>
          <p className="mb-3 text-[10px] text-muted-foreground">
            Comparing IN/OUT volume and congestion index per gate
          </p>
          <div className="h-56 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={gates}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                <XAxis
                  dataKey="gateCode"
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
                <Bar dataKey="inCount" name="IN Count" fill="#06b6d4" radius={[3, 3, 0, 0]} />
                <Bar dataKey="outCount" name="OUT Count" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar
                  dataKey="congestionScore"
                  name="Congestion"
                  fill="#f43f5e"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>

      {/* Queue Widget + Interactive Gate Map */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <QueueMonitoringWidget gates={gates} />
        <InteractiveGateMap
          nodes={commandData.gateMapNodes}
          selectedCameraId={selectedCameraId}
          onSelectGateCamera={onSelectCameraId}
        />
      </div>
    </motion.div>
  );
}

// ============================================================================
// TAB 5: SECURITY & COMPLIANCE
// ============================================================================
export function SecurityComplianceTab({ commandData }: { commandData: CommandCenterData }) {
  const sc = commandData.securityCompliance;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-4"
    >
      {/* Top Compliance Scorecard Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <p className="text-[10px] uppercase text-muted-foreground">Compliance Scorecard</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {sc.complianceScore}%
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Weighted security audit</p>
        </article>
        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <p className="text-[10px] uppercase text-muted-foreground">Permit Verification</p>
          <p className="mt-1 font-mono text-2xl font-bold text-cyan-700 dark:text-cyan-400">
            {sc.permitVerificationRate}%
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Active registry credentials</p>
        </article>
        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <p className="text-[10px] uppercase text-muted-foreground">License Validation</p>
          <p className="mt-1 font-mono text-2xl font-bold text-blue-400">
            {sc.licenseValidationRate}%
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Indian HSRP/BH format</p>
        </article>
        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <p className="text-[10px] uppercase text-muted-foreground">Insurance &amp; Docs</p>
          <p className="mt-1 font-mono text-2xl font-bold text-foreground">
            {sc.insuranceValidationRate}%
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Non-expired compliance</p>
        </article>
        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <p className="text-[10px] uppercase text-muted-foreground">ANPR Accuracy</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {sc.anprRecognitionAccuracy}%
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Optical OCR mean confidence</p>
        </article>
      </div>

      {/* Security Checks + Blacklist & Unauthorized Summary */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <article className="ops-glass-card rounded-xl border border-border/80 p-4 space-y-3">
          <div className="flex items-center gap-2 border-b border-border/60 pb-2">
            <ShieldCheck className="size-4 text-primary" />
            <h3 className="text-xs font-semibold text-foreground">Security Checks Breakdown</h3>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5">
              <p className="font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {sc.checksCompleted}
              </p>
              <p className="text-[10px] text-muted-foreground">Completed</p>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5">
              <p className="font-mono text-xl font-bold text-amber-700 dark:text-amber-400">
                {sc.checksPending}
              </p>
              <p className="text-[10px] text-muted-foreground">Pending</p>
            </div>
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5">
              <p className="font-mono text-xl font-bold text-rose-700 dark:text-rose-400">
                {sc.checksFailed}
              </p>
              <p className="text-[10px] text-muted-foreground">Failed</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2.5">
              <p className="text-[10px] text-muted-foreground">Blacklist Matches</p>
              <p className="font-mono text-lg font-bold text-rose-700 dark:text-rose-400">
                {sc.blacklistMatches}
              </p>
            </div>
            <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2.5">
              <p className="text-[10px] text-muted-foreground">Unauthorized Attempts</p>
              <p className="font-mono text-lg font-bold text-amber-700 dark:text-amber-400">
                {sc.unauthorizedAttempts}
              </p>
            </div>
          </div>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-foreground">
                OCR Failure Trend &amp; ANPR Recognition Accuracy by Shift
              </h3>
              <p className="text-[10px] text-muted-foreground">
                Mean OCR confidence (%) vs low-confidence / failed verification events
              </p>
            </div>
          </div>
          <div className="h-52 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={sc.ocrAccuracyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                <XAxis dataKey="slot" tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
                <YAxis tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar
                  dataKey="failures"
                  name="OCR / Review Flags"
                  fill="#f43f5e"
                  radius={[3, 3, 0, 0]}
                />
                <Line
                  type="monotone"
                  dataKey="accuracy"
                  name="Recognition Accuracy %"
                  stroke="#10b981"
                  strokeWidth={2}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </article>
      </div>

      {/* Security Incident Timeline */}
      <article className="ops-glass-card rounded-xl border border-border/80 p-4">
        <div className="mb-3 flex items-center justify-between border-b border-border/60 pb-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 text-rose-700 dark:text-rose-400" />
            <h3 className="text-xs font-semibold text-foreground">Security Incident Timeline</h3>
          </div>
          <Badge variant="outline" className="font-mono text-[10px]">
            {sc.incidentTimeline.length} Events
          </Badge>
        </div>
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {sc.incidentTimeline.length > 0 ? (
            sc.incidentTimeline.map((evt) => (
              <div
                key={evt.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-ops-panel/60 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`size-2 shrink-0 rounded-full ${
                      evt.severity === "critical"
                        ? "bg-rose-500"
                        : evt.severity === "warning"
                          ? "bg-amber-400"
                          : "bg-cyan-400"
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold uppercase text-primary">
                        {evt.category}
                      </span>
                      <span className="font-mono font-semibold text-foreground">
                        {evt.plateNumber}
                      </span>
                      <span className="text-[10px] text-muted-foreground">· {evt.location}</span>
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">{evt.title}</p>
                  </div>
                </div>
                <div className="text-right font-mono text-[10px]">
                  <span className="rounded border border-border px-1.5 py-0.5 text-foreground">
                    {evt.status}
                  </span>
                  <p className="mt-1 text-muted-foreground">{formatClockTime(evt.timestamp)}</p>
                </div>
              </div>
            ))
          ) : (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-4" />
              <span>Zero compliance violations or blacklist security events logged.</span>
            </div>
          )}
        </div>
      </article>
    </motion.div>
  );
}

// ============================================================================
// TAB 6: ANPR INTELLIGENCE
// ============================================================================
export function ANPRIntelligenceTab({
  analytics,
  commandData,
}: {
  analytics: OperationalAnalyticsReportData;
  commandData: CommandCenterData;
}) {
  const intel = commandData.anprIntelligence;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-4"
    >
      {/* Entry-Exit Correlation KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <p className="text-[10px] uppercase text-muted-foreground">Matched Entry-Exit Rate</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400">
            {intel.entryExitCorrelation.matchedRatePercent}%
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            {intel.entryExitCorrelation.matchedPairs} matched trips
          </p>
        </article>
        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <p className="text-[10px] uppercase text-muted-foreground">Same-Gate Return Route</p>
          <p className="mt-1 font-mono text-2xl font-bold text-cyan-700 dark:text-cyan-400">
            {intel.entryExitCorrelation.sameGateReturnPercent}%
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            {intel.entryExitCorrelation.crossGateTransferPercent}% cross-gate exits
          </p>
        </article>
        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <p className="text-[10px] uppercase text-muted-foreground">Repeat Visitor Rate</p>
          <p className="mt-1 font-mono text-2xl font-bold text-foreground">
            {analytics.repeatVehicles.repeatRatePercentage}%
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            {analytics.repeatVehicles.repeatVehiclesCount} returning plates
          </p>
        </article>
        <article className="ops-glass-card rounded-xl border border-border/80 p-3.5">
          <p className="text-[10px] uppercase text-muted-foreground">Suspicious Patterns</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-700 dark:text-amber-400">
            {intel.suspiciousPatterns.length}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Tailgating / Unmatched / BOLO</p>
        </article>
      </div>

      {/* Sankey Flow Diagram */}
      <SankeyFlowDiagram flow={intel.sankeyFlow} />

      {/* Camera Performance & Returning Vehicles */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="mb-2.5 flex items-center gap-2">
            <Camera className="size-4 text-primary" />
            <h3 className="text-xs font-semibold text-foreground">
              Camera Performance &amp; Plate Recognition Dashboard
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] border-collapse text-left text-[11px]">
              <thead>
                <tr className="border-b border-border/70 font-mono text-[9px] uppercase text-muted-foreground">
                  <th className="py-1.5 pr-2">Camera</th>
                  <th className="px-1.5 py-1.5 text-right">Reads</th>
                  <th className="px-1.5 py-1.5 text-right">OCR Conf</th>
                  <th className="px-1.5 py-1.5 text-right">Verified %</th>
                  <th className="pl-1.5 py-1.5 text-right">FPS / Ping</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {intel.cameraPerformance.map((cp) => (
                  <tr key={cp.cameraId}>
                    <td className="py-2 pr-2">
                      <span className="font-mono font-bold text-foreground">{cp.cameraId}</span>{" "}
                      <span className="text-muted-foreground">· {cp.name}</span>
                    </td>
                    <td className="px-1.5 py-2 text-right font-mono font-semibold text-foreground">
                      {cp.totalReads}
                    </td>
                    <td className="px-1.5 py-2 text-right font-mono text-cyan-700 dark:text-cyan-400">
                      {cp.avgConfidence}%
                    </td>
                    <td className="px-1.5 py-2 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {cp.verifiedRate}%
                    </td>
                    <td className="pl-1.5 py-2 text-right font-mono text-muted-foreground">
                      {cp.fps}fps · {cp.latencyMs}ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="mb-2.5 flex items-center gap-2">
            <Repeat className="size-4 text-primary" />
            <h3 className="text-xs font-semibold text-foreground">
              Frequently Visiting &amp; Top Returning Vehicles
            </h3>
          </div>
          {intel.frequentlyVisiting.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-border/70 font-mono text-[9px] uppercase text-muted-foreground">
                    <th className="py-1.5 pr-2">Plate</th>
                    <th className="px-1.5 py-1.5">Category</th>
                    <th className="px-1.5 py-1.5">Primary Gate</th>
                    <th className="pl-1.5 py-1.5 text-right">Visits / Stay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {intel.frequentlyVisiting.slice(0, 6).map((rv) => (
                    <tr key={rv.plateNumber}>
                      <td className="py-2 pr-2 font-mono font-bold text-foreground">
                        {rv.plateNumber}
                      </td>
                      <td className="px-1.5 py-2 text-muted-foreground">
                        {rv.vehicleType} · {rv.category}
                      </td>
                      <td className="px-1.5 py-2 text-muted-foreground">{rv.primaryGate}</td>
                      <td className="pl-1.5 py-2 text-right font-mono text-cyan-700 dark:text-cyan-400">
                        {rv.visitCount}× · {rv.avgStayFormatted}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="py-6 text-center text-xs text-muted-foreground">
              No returning vehicles matched multiple visits within the active date window.
            </p>
          )}
        </article>
      </div>

      {/* Vehicle Journey Analysis + Suspicious Pattern Detection */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="mb-2.5 flex items-center gap-2">
            <Route className="size-4 text-primary" />
            <h3 className="text-xs font-semibold text-foreground">
              Vehicle Journey &amp; Route Intelligence
            </h3>
          </div>
          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {intel.vehicleJourneys.slice(0, 8).map((j) => (
              <div
                key={j.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-ops-panel/60 px-3 py-2 text-[11px]"
              >
                <div>
                  <span className="font-mono font-bold text-foreground">{j.plateNumber}</span>
                  <span className="ml-2 text-[10px] text-muted-foreground">
                    {j.entryGate} → {j.internalZone} → {j.exitGate}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-cyan-700 dark:text-cyan-400">
                  {j.status} · {j.stayFormatted}
                </span>
              </div>
            ))}
          </div>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <div className="mb-2.5 flex items-center gap-2">
            <Eye className="size-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-xs font-semibold text-foreground">
              Vehicle Pattern &amp; Suspicious Activity Detection
            </h3>
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {intel.suspiciousPatterns.length > 0 ? (
              intel.suspiciousPatterns.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">
                      {p.patternType}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {p.cameraId} · {formatClockTime(p.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1 text-foreground">{p.description}</p>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No rapid tailgating, unmatched exit, or blacklist patterns detected.
              </p>
            )}
          </div>
        </article>
      </div>
    </motion.div>
  );
}

// ============================================================================
// TAB 7: OPERATIONAL INSIGHTS
// ============================================================================
export function OperationalInsightsTab({ commandData }: { commandData: CommandCenterData }) {
  const ins = commandData.operationalInsights;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="space-y-4"
    >
      {/* Operational Scorecards */}
      <OperationalScorecardsStrip scorecards={ins.scorecards} />

      {/* AI Insights Section */}
      <article className="ops-glass-card rounded-xl border border-border/80 p-4">
        <div className="mb-3 flex items-center justify-between border-b border-border/60 pb-2">
          <div className="flex items-center gap-2">
            <Brain className="size-4 text-cyan-700 dark:text-cyan-400" />
            <div>
              <h3 className="text-xs font-semibold text-foreground">
                AI Operational Intelligence Insights
              </h3>
              <p className="text-[10px] text-muted-foreground">
                Automated synthesis derived strictly from live gate queues, stay durations &amp;
                throughput
              </p>
            </div>
          </div>
          <Badge
            variant="outline"
            className="font-mono text-[9px] text-cyan-700 dark:text-cyan-400 border-cyan-500/40"
          >
            REAL TELEMETRY
          </Badge>
        </div>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {ins.aiInsights.map((ai) => {
            const toneStyle =
              ai.tone === "critical"
                ? "border-rose-500/35 bg-rose-500/10"
                : ai.tone === "warning"
                  ? "border-amber-500/35 bg-amber-500/10"
                  : ai.tone === "positive"
                    ? "border-emerald-500/35 bg-emerald-500/10"
                    : "border-cyan-500/35 bg-cyan-500/10";
            return (
              <div key={ai.id} className={`rounded-lg border p-3 ${toneStyle}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9px] font-bold uppercase text-foreground">
                    {ai.category}
                  </span>
                  <span className="rounded bg-background/50 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-foreground">
                    {ai.metricBadge}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-medium text-foreground">{ai.headline}</p>
              </div>
            );
          })}
        </div>
      </article>

      {/* Top Congested Gates Ranking & Longest Waiting Vehicles */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <h3 className="text-xs font-semibold text-foreground">
            Gate Utilization Ranking &amp; Congestion Index
          </h3>
          <p className="mb-3 text-[10px] text-muted-foreground">
            Gates ranked by composite congestion score &amp; utilization %
          </p>
          <div className="space-y-2.5">
            {ins.topCongestedGates.map((g, i) => (
              <div
                key={g.cameraId}
                className="rounded-lg border border-border/70 bg-ops-panel/60 px-3 py-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-foreground">
                    #{i + 1} {g.gateCode} · {g.name}
                  </span>
                  <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
                    Score {g.congestionScore} · Util {g.utilizationPercent}%
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-amber-400"
                    style={{ width: `${Math.max(5, g.congestionScore)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="ops-glass-card rounded-xl border border-border/80 p-4">
          <h3 className="text-xs font-semibold text-foreground">
            Longest Waiting &amp; Active Stay Vehicles
          </h3>
          <p className="mb-3 text-[10px] text-muted-foreground">
            Vehicles ranked by cumulative on-site / barrier stay duration
          </p>
          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {ins.longestWaitingVehicles.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between rounded-lg border border-border/70 bg-ops-panel/60 px-3 py-2 text-[11px]"
              >
                <div>
                  <span className="font-mono font-bold text-foreground">{v.plateNumber}</span>
                  <span className="ml-2 text-muted-foreground">
                    {v.vehicleType} · {v.gate}
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono">
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    {v.waitOrStayFormatted}
                  </span>
                  <span className="rounded border border-border px-1.5 py-0.5 text-[9px] text-muted-foreground">
                    {v.isInside ? "INSIDE" : "EXITED"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </article>
      </div>

      {/* Bottleneck Detection + Recommendations + Live Activity Feed */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article className="ops-glass-card rounded-xl border border-border/80 p-4 space-y-3">
          <div className="flex items-center gap-2 border-b border-border/60 pb-2">
            <Lightbulb className="size-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-xs font-semibold text-foreground">
              Bottleneck Detection &amp; Operational Recommendations
            </h3>
          </div>
          {ins.bottlenecks.map((b) => (
            <div
              key={b.gateCode}
              className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px]"
            >
              <div className="flex items-center justify-between font-mono font-bold text-amber-700 dark:text-amber-400">
                <span className="inline-flex items-center gap-1">
                  <AlertTriangle className="size-3.5" />
                  {b.gateCode} ({b.gateName})
                </span>
                <span>{waitText(b.avgWaitSeconds)} wait</span>
              </div>
              <p className="mt-1 text-foreground">{b.issue}</p>
            </div>
          ))}
          <div className="space-y-2 pt-1">
            {ins.recommendations.map((rec) => (
              <div
                key={rec.id}
                className="rounded-lg border border-border/70 bg-ops-panel/60 p-2.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{rec.title}</span>
                  <Badge variant="outline" className="font-mono text-[9px]">
                    {rec.priority} Priority
                  </Badge>
                </div>
                <p className="mt-1 text-muted-foreground">{rec.action}</p>
                <p className="mt-1 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                  Impact: {rec.impact}
                </p>
              </div>
            ))}
          </div>
        </article>

        <RealTimeActivityFeedWidget
          alerts={commandData.rightPanel.recentAlerts}
          cameraCountOnline={commandData.rightPanel.systemHealth.anprCamerasOnline}
          cameraCountTotal={commandData.rightPanel.systemHealth.anprCamerasTotal}
        />
      </div>
    </motion.div>
  );
}
