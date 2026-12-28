import {
  Activity,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bike,
  Bus,
  Car,
  CarFront,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Flame,
  Grid3X3,
  HelpCircle,
  LogOut,
  Minus,
  Moon,
  ParkingCircle,
  PieChart as PieIcon,
  Radio,
  RefreshCw,
  Repeat,
  Search,
  Sun,
  Sunrise,
  Sunset,
  Timer,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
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
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useANPR } from "@/lib/anpr/anpr-context";
import {
  ALL_VEHICLE_TYPES,
  VEHICLE_TYPE_LABELS,
  type VehicleColor,
  type VehicleType,
} from "@/lib/anpr/anpr-types";
import { computeOperationalAnalytics, resolveTimeWindow } from "@/lib/anpr/analytics-engine";
import type {
  AnalyticsGlobalFilters,
  AnalyticsTimeRange,
  InOutFilterStatus,
  OperationalAnalyticsReportData,
  ReportType,
  TimeWindowPreset,
  TimingPeriodStat,
} from "@/lib/anpr/analytics-types";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import {
  downloadCsvFile,
  downloadExcelFile,
  downloadPdfFile,
  exportReportToCsv,
  exportReportToExcel,
  exportReportToPdf,
  generateReportDataset,
} from "@/lib/anpr/export-service";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSettings } from "@/lib/anpr/settings-context";
import { getSupabaseClient } from "@/lib/anpr/supabase-client";
import { AnalyticsHeatmapsPanel } from "./analytics-heatmaps";
import { RealTimeMonitoringSection, VehicleOccupancySection } from "./analytics-live-occupancy";

const CHART_COLORS = {
  primary: "#0d9488", // teal-600 (crisp in light & dark)
  secondary: "#0284c7", // sky-600
  emerald: "#059669", // emerald-600
  warning: "#d97706", // amber-600
  danger: "#dc2626", // red-600
  purple: "#7c3aed", // violet-600
  pink: "#db2777", // pink-600
  indigo: "#4f46e5", // indigo-600
  slate: "#64748b", // slate-500
};

const VEHICLE_TYPE_COLORS: Record<VehicleType, string> = {
  Motorcycle: "#0d9488",
  Car: "#0284c7",
  SUV: "#4f46e5",
  Bus: "#d97706",
  Truck: "#dc2626",
  Van: "#7c3aed",
  "Auto Rickshaw": "#059669",
  Commercial: "#db2777",
  Ambulance: "#84cc16",
  "Fire vehicle": "#b91c1c",
  Other: "#64748b",
};

const RECHARTS_TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--border)",
  color: "var(--popover-foreground)",
  fontSize: 11,
  borderRadius: 10,
  boxShadow: "0 10px 25px -5px rgb(15 23 42 / 0.14)",
};

const VEHICLE_COLORS_LIST: readonly VehicleColor[] = [
  "White",
  "Silver",
  "Black",
  "Grey",
  "Blue",
  "Red",
  "Yellow",
  "Green",
  "Brown",
  "Unknown",
];

function getVehicleTypeIcon(type: VehicleType) {
  switch (type) {
    case "Motorcycle":
      return Bike;
    case "Car":
      return Car;
    case "SUV":
      return CarFront;
    case "Bus":
      return Bus;
    case "Truck":
    case "Commercial":
      return Truck;
    case "Van":
      return Car;
    case "Auto Rickshaw":
      return CarFront;
    case "Other":
    default:
      return HelpCircle;
  }
}

function getShiftIcon(id: TimingPeriodStat["id"]) {
  switch (id) {
    case "morning":
      return Sunrise;
    case "afternoon":
      return Sun;
    case "evening":
      return Sunset;
    case "night":
      return Moon;
  }
}

function SectionHeading({
  icon: Icon,
  title,
  subtitle,
  badge,
  action,
}: {
  icon: typeof Activity;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2.5">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
          <Icon className="size-4" aria-hidden="true" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
              {title}
            </h2>
            {badge}
          </div>
          {subtitle && <p className="text-[11px] text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function AnalyticsDashboardPanel() {
  const { cameras } = useCameraPlatform();
  const { detections, isSupabaseConnected } = useANPR();
  const { visits, vehicles, securityAlerts } = useRegistry();
  const { config } = useSettings();
  const { currentUser } = useAuth();

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  // Global Date & Timing Filters
  const [timeRange, setTimeRange] = useState<AnalyticsTimeRange>("today");
  const [customStart, setCustomStart] = useState<string>(todayIso);
  const [customEnd, setCustomEnd] = useState<string>(todayIso);
  const [timeWindowPreset, setTimeWindowPreset] = useState<TimeWindowPreset>("all_day");
  const [customStartTime, setCustomStartTime] = useState<string>("00:00");
  const [customEndTime, setCustomEndTime] = useState<string>("23:59");

  // Attribute Filters
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState<VehicleType | "ALL">("ALL");
  const [inOutFilter, setInOutFilter] = useState<InOutFilterStatus>("ALL");
  const [cameraFilter, setCameraFilter] = useState<string>("ALL");
  const [colorFilter, setColorFilter] = useState<VehicleColor | "ALL">("ALL");
  const [plateSearch, setPlateSearch] = useState<string>("");

  // Interactive Chart Mode Toggles
  const [comparisonGranularity, setComparisonGranularity] = useState<
    "hourly" | "daily" | "weekly" | "monthly"
  >("hourly");
  const [comparisonChartStyle, setComparisonChartStyle] = useState<"bar" | "line">("bar");

  // Real-time & Export UI State
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(true);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState<boolean>(false);
  const [quickExportReportType, setQuickExportReportType] = useState<ReportType>("daily_movement");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>("--:--:--");
  const [data, setData] = useState<OperationalAnalyticsReportData | null>(null);

  const supabaseClient = getSupabaseClient();

  const activeFilters = useMemo<AnalyticsGlobalFilters>(
    () => ({
      vehicleType: vehicleTypeFilter,
      inOutStatus: inOutFilter,
      cameraId: cameraFilter,
      vehicleColor: colorFilter,
      registrationNumber: plateSearch.trim() || undefined,
      timeWindowPreset,
      startTime: customStartTime,
      endTime: customEndTime,
    }),
    [
      vehicleTypeFilter,
      inOutFilter,
      cameraFilter,
      colorFilter,
      plateSearch,
      timeWindowPreset,
      customStartTime,
      customEndTime,
    ],
  );

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (vehicleTypeFilter !== "ALL") n++;
    if (inOutFilter !== "ALL") n++;
    if (cameraFilter !== "ALL") n++;
    if (colorFilter !== "ALL") n++;
    if (plateSearch.trim().length > 0) n++;
    if (timeWindowPreset !== "all_day") n++;
    return n;
  }, [vehicleTypeFilter, inOutFilter, cameraFilter, colorFilter, plateSearch, timeWindowPreset]);

  const refreshAnalytics = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await computeOperationalAnalytics({
        timeRange,
        customStart,
        customEnd,
        filters: activeFilters,
        timezone: config.timezone || "Asia/Kolkata",
        supabaseClient,
        localVisits: visits,
        localDetections: detections,
        localVehicles: vehicles,
        localAlerts: securityAlerts,
        cameras,
        parkingCapacity: config.parkingCapacity,
        zoneCapacities: config.zoneCapacities,
      });
      setData(res);
      setLastUpdatedAt(
        new Intl.DateTimeFormat("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }).format(new Date()),
      );
    } catch {
      toast.error("Failed to refresh vehicle intelligence analytics");
    } finally {
      setIsLoading(false);
    }
  }, [
    timeRange,
    customStart,
    customEnd,
    activeFilters,
    config.timezone,
    config.parkingCapacity,
    config.zoneCapacities,
    supabaseClient,
    visits,
    detections,
    vehicles,
    securityAlerts,
    cameras,
  ]);

  useEffect(() => {
    void refreshAnalytics();
  }, [refreshAnalytics]);

  useEffect(() => {
    if (!autoRefreshEnabled) return;
    const timer = window.setInterval(() => {
      void refreshAnalytics();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [autoRefreshEnabled, refreshAnalytics]);

  function handleResetFilters() {
    setTimeRange("today");
    setTimeWindowPreset("all_day");
    setCustomStartTime("00:00");
    setCustomEndTime("23:59");
    setVehicleTypeFilter("ALL");
    setInOutFilter("ALL");
    setCameraFilter("ALL");
    setColorFilter("ALL");
    setPlateSearch("");
    toast.info("All date, timing, and attribute filters cleared");
  }

  function handleQuickExport(format: "csv" | "excel" | "pdf") {
    if (!data) return;
    const win = resolveTimeWindow(timeWindowPreset, customStartTime, customEndTime);
    const report = generateReportDataset(
      {
        reportType: quickExportReportType,
        startDate: data.startDate,
        endDate: data.endDate,
        startTime: win.startTime,
        endTime: win.endTime,
        cameraId: cameraFilter === "ALL" ? undefined : cameraFilter,
        vehicleType: vehicleTypeFilter === "ALL" ? undefined : vehicleTypeFilter,
        inOutStatus: inOutFilter === "ALL" ? undefined : inOutFilter,
        vehicleColor: colorFilter === "ALL" ? undefined : colorFilter,
        registrationNumber: plateSearch.trim() || undefined,
        timezone: data.timezone,
      },
      {
        visits,
        detections,
        vehicles,
        alerts: securityAlerts,
        cameras,
      },
      currentUser?.fullName || "Security Operations",
    );

    const baseName = `${report.reportType}_${data.startDate}_to_${data.endDate}`;
    if (format === "csv") {
      downloadCsvFile(`${baseName}.csv`, exportReportToCsv(report));
      toast.success(`Downloaded CSV: ${report.title}`);
    } else if (format === "excel") {
      downloadExcelFile(`${baseName}.xlsx`, exportReportToExcel(report));
      toast.success(`Downloaded Excel (.xlsx): ${report.title}`);
    } else {
      downloadPdfFile(`${baseName}.pdf`, exportReportToPdf(report));
      toast.success(`Downloaded PDF: ${report.title}`);
    }
    setIsExportMenuOpen(false);
  }

  function jumpToSection(id: string) {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  if (!data) {
    return (
      <div className="flex min-h-[420px] items-center justify-center rounded-xl border border-border bg-card p-12 text-center text-xs text-muted-foreground shadow-sm">
        <RefreshCw className="size-5 animate-spin text-primary" />
        <span className="ml-2.5 font-mono">
          Computing real-time vehicle intelligence analytics…
        </span>
      </div>
    );
  }

  const {
    kpis,
    ingressEgress,
    stayDuration,
    timingBreakdown,
    trafficFlow,
    heatmaps,
    repeatVehicles,
    liveMonitoring,
    hourlyTraffic,
    dailyTraffic,
    weeklyTraffic,
    monthlyTraffic,
    peakHours,
    vehicleTypes,
    cameraTraffic,
    parking,
  } = data;

  const nonZeroVehicleTypes = vehicleTypes.filter((vt) => vt.count > 0);
  const doughnutData =
    nonZeroVehicleTypes.length > 0 ? nonZeroVehicleTypes : vehicleTypes.slice(0, 1);

  const comparisonChartData =
    comparisonGranularity === "hourly"
      ? hourlyTraffic.map((d) => ({ label: d.hour, entries: d.entries, exits: d.exits }))
      : comparisonGranularity === "daily"
        ? dailyTraffic.map((d) => ({ label: d.displayDate, entries: d.entries, exits: d.exits }))
        : comparisonGranularity === "weekly"
          ? weeklyTraffic.map((d) => ({ label: d.day, entries: d.entries, exits: d.exits }))
          : monthlyTraffic.map((d) => ({ label: d.month, entries: d.entries, exits: d.exits }));

  return (
    <div className="space-y-6">
      {/* =====================================================================
          TOP SECTION: HEADER, LIVE INDICATOR, QUICK-JUMP NAV & EXPORT REPORT
         ===================================================================== */}
      <div className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                Vehicle Intelligence & Analytics
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-400">
                <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Live Monitoring
              </span>
              <Badge variant="outline" className="font-mono text-[10px]">
                {data.startDate === data.endDate
                  ? data.startDate
                  : `${data.startDate} → ${data.endDate}`}
              </Badge>
              <Badge variant="secondary" className="font-mono text-[10px] gap-1">
                <Clock className="size-3 text-primary" />
                {data.activeTimeWindowLabel} · {data.timezone}
              </Badge>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground sm:text-sm">
              Structured real-time ANPR analytics across all 24h timings, 9 vehicle categories,
              interactive heatmaps, occupancy & reports
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden font-mono text-[11px] text-muted-foreground xl:inline">
              Updated {lastUpdatedAt}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void refreshAnalytics()}
              disabled={isLoading}
              className="h-9 gap-1.5 text-xs"
            >
              <RefreshCw className={`size-3.5 ${isLoading ? "animate-spin" : ""}`} />
              Refresh
            </Button>

            {/* Export Report Dropdown */}
            <div className="relative">
              <Button
                type="button"
                size="sm"
                onClick={() => setIsExportMenuOpen((open) => !open)}
                className="h-9 gap-1.5 text-xs font-semibold shadow-xs"
              >
                <Download className="size-3.5" />
                Export Report
              </Button>

              {isExportMenuOpen && (
                <div className="absolute right-0 top-11 z-30 w-72 rounded-xl border border-border bg-popover p-3.5 shadow-xl space-y-3">
                  <div className="flex items-center justify-between border-b border-border/70 pb-2">
                    <span className="text-xs font-semibold text-foreground">
                      Download Analytics Report
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsExportMenuOpen(false)}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="Close export menu"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="quick-export-type"
                      className="font-mono text-[10px] uppercase text-muted-foreground"
                    >
                      Report Module
                    </label>
                    <select
                      id="quick-export-type"
                      value={quickExportReportType}
                      onChange={(e) => setQuickExportReportType(e.target.value as ReportType)}
                      className="h-8 w-full rounded-md border border-input bg-ops-panel px-2 text-xs text-foreground"
                    >
                      <option value="daily_movement">Daily Vehicle Report</option>
                      <option value="weekly_vehicle">Weekly Vehicle Report</option>
                      <option value="monthly_vehicle">Monthly Vehicle Report</option>
                      <option value="vehicle_type_report">Vehicle Type Report</option>
                      <option value="entry_exit_summary">Ingress / Egress Report</option>
                      <option value="stay_duration_report">Vehicle Stay Duration Report</option>
                      <option value="peak_traffic_report">Peak Traffic Report</option>
                      <option value="camera_analytics_report">Camera-wise Analytics Report</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleQuickExport("pdf")}
                      className="h-8 gap-1 text-[11px]"
                    >
                      <FileText className="size-3 text-rose-700 dark:text-rose-400" />
                      PDF
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleQuickExport("excel")}
                      className="h-8 gap-1 text-[11px]"
                    >
                      <FileSpreadsheet className="size-3 text-emerald-700 dark:text-emerald-400" />
                      Excel
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleQuickExport("csv")}
                      className="h-8 gap-1 text-[11px]"
                    >
                      <Download className="size-3 text-sky-700 dark:text-sky-400" />
                      CSV
                    </Button>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Includes generation timestamp, date & timing window, active filters, and KPIs.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Structured Section Quick-Jump Navigation Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-border/70 pt-3">
          {[
            { id: "sec-kpis", label: "Key Metrics", icon: Activity },
            { id: "sec-timings", label: "All Timings & Shifts", icon: Clock },
            { id: "sec-classes", label: "Vehicle Categories", icon: Car },
            { id: "sec-charts", label: "Visual Charts", icon: BarChart3 },
            { id: "sec-heatmaps", label: "Heatmaps", icon: Grid3X3 },
            { id: "sec-occupancy", label: "Occupancy & Repeat", icon: ParkingCircle },
            { id: "sec-live", label: "Live Monitoring", icon: Radio },
          ].map((nav) => {
            const Icon = nav.icon;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => jumpToSection(nav.id)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-ops-panel px-3 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-accent-foreground"
              >
                <Icon className="size-3 text-primary" aria-hidden="true" />
                <span>{nav.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* =====================================================================
          SECTION 7: STRUCTURED GLOBAL DATE, ALL-TIMINGS & ATTRIBUTE FILTERS
         ===================================================================== */}
      <section
        className="rounded-xl border border-border bg-card p-4 shadow-sm space-y-3.5"
        aria-label="Global Dashboard Filters"
      >
        {/* Tier 1: Date Range Presets */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Date Range:
            </span>
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-ops-panel p-1">
              {(
                [
                  { id: "today", label: "Today" },
                  { id: "yesterday", label: "Yesterday" },
                  { id: "last_7_days", label: "Last 7 Days" },
                  { id: "last_30_days", label: "Last 30 Days" },
                  { id: "this_month", label: "This Month" },
                  { id: "custom", label: "Custom" },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setTimeRange(preset.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    timeRange === preset.id
                      ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-card"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {timeRange === "custom" && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-ops-panel px-2.5 py-1 text-xs">
                <input
                  type="date"
                  aria-label="Custom start date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="bg-transparent font-mono text-[11px] text-foreground focus:outline-none"
                />
                <span className="text-muted-foreground">to</span>
                <input
                  type="date"
                  aria-label="Custom end date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="bg-transparent font-mono text-[11px] text-foreground focus:outline-none"
                />
              </div>
            )}
          </div>

          {activeFilterCount > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResetFilters}
              className="h-7 gap-1 self-start text-[11px] text-amber-700 hover:bg-amber-50 hover:text-amber-800 dark:text-amber-400 dark:hover:bg-amber-500/10"
            >
              <X className="size-3" />
              Clear {activeFilterCount} filter{activeFilterCount === 1 ? "" : "s"}
            </Button>
          )}
        </div>

        {/* Tier 2: All Timings / Shift Window Selector */}
        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Clock className="size-3 text-primary" />
            Timings:
          </span>
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-ops-panel p-1">
            {(
              [
                { id: "all_day", label: "All Timings (24h)" },
                { id: "morning", label: "Morning (06–12)" },
                { id: "afternoon", label: "Afternoon (12–18)" },
                { id: "evening", label: "Evening (18–22)" },
                { id: "night", label: "Night (22–06)" },
                { id: "custom_time", label: "Custom Time" },
              ] as const
            ).map((tw) => (
              <button
                key={tw.id}
                type="button"
                onClick={() => setTimeWindowPreset(tw.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  timeWindowPreset === tw.id
                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-card"
                }`}
              >
                {tw.label}
              </button>
            ))}
          </div>

          {timeWindowPreset === "custom_time" && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-ops-panel px-2.5 py-1 text-xs">
              <input
                type="time"
                aria-label="Start time window"
                value={customStartTime}
                onChange={(e) => setCustomStartTime(e.target.value)}
                className="bg-transparent font-mono text-[11px] text-foreground focus:outline-none"
              />
              <span className="text-muted-foreground">to</span>
              <input
                type="time"
                aria-label="End time window"
                value={customEndTime}
                onChange={(e) => setCustomEndTime(e.target.value)}
                className="bg-transparent font-mono text-[11px] text-foreground focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Tier 3: Vehicle & Camera Attribute Filters */}
        <div className="grid grid-cols-1 gap-2.5 border-t border-border/60 pt-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <label
              htmlFor="dash-filter-type"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Vehicle Type
            </label>
            <select
              id="dash-filter-type"
              value={vehicleTypeFilter}
              onChange={(e) => setVehicleTypeFilter(e.target.value as VehicleType | "ALL")}
              className="h-8 w-full rounded-md border border-input bg-ops-panel px-2.5 text-xs text-foreground"
            >
              <option value="ALL">All Vehicle Types</option>
              {ALL_VEHICLE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {VEHICLE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dash-filter-status"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              IN / OUT Status
            </label>
            <select
              id="dash-filter-status"
              value={inOutFilter}
              onChange={(e) => setInOutFilter(e.target.value as InOutFilterStatus)}
              className="h-8 w-full rounded-md border border-input bg-ops-panel px-2.5 text-xs text-foreground"
            >
              <option value="ALL">All Movement States</option>
              <option value="IN">IN (Currently Inside)</option>
              <option value="OUT">OUT (Exited)</option>
              <option value="UNMATCHED_EXIT">Unmatched Exits Only</option>
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dash-filter-camera"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Camera ID
            </label>
            <select
              id="dash-filter-camera"
              value={cameraFilter}
              onChange={(e) => setCameraFilter(e.target.value)}
              className="h-8 w-full rounded-md border border-input bg-ops-panel px-2.5 text-xs text-foreground"
            >
              <option value="ALL">All Cameras</option>
              {cameras.map((c) => (
                <option key={c.id} value={c.cameraId}>
                  {c.cameraId} · {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dash-filter-color"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Vehicle Color
            </label>
            <select
              id="dash-filter-color"
              value={colorFilter}
              onChange={(e) => setColorFilter(e.target.value as VehicleColor | "ALL")}
              className="h-8 w-full rounded-md border border-input bg-ops-panel px-2.5 text-xs text-foreground"
            >
              <option value="ALL">All Colors</option>
              {VEHICLE_COLORS_LIST.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="dash-filter-plate"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Registration Number
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="dash-filter-plate"
                placeholder="e.g. TN 09 CK…"
                value={plateSearch}
                onChange={(e) => setPlateSearch(e.target.value)}
                className="h-8 pl-8 font-mono text-xs uppercase bg-ops-panel"
              />
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ROW 1: KEY METRICS & ALL 10 OVERALL VEHICLE STATISTICS
         ===================================================================== */}
      <section
        id="sec-kpis"
        className="space-y-3.5 scroll-mt-20"
        aria-label="Overall Vehicle Statistics"
      >
        <SectionHeading
          icon={Activity}
          title="Overall Vehicle Statistics"
          subtitle="Real-time counts calculated from verified ANPR detections and entry/exit visits"
          action={
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              {kpis.unknownPlateDetections > 0 && (
                <Badge
                  variant="outline"
                  className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300 text-[10px]"
                >
                  {kpis.unknownPlateDetections} Unknown Plate
                  {kpis.unknownPlateDetections === 1 ? "" : "s"} Isolated
                </Badge>
              )}
              {kpis.duplicateSuppressedCount > 0 && (
                <Badge variant="outline" className="text-[10px]">
                  {kpis.duplicateSuppressedCount} Duplicates Filtered
                </Badge>
              )}
            </div>
          }
        />

        {/* Primary 6 Key Metrics */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <div className="rounded-xl border border-border bg-card p-4 shadow-sm hover:border-primary/40 transition-all">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-muted-foreground">
                Total Vehicles Detected
              </p>
              <div className="flex size-7 items-center justify-center rounded-md bg-teal-50 text-teal-700 dark:bg-primary/15 dark:text-primary">
                <Activity className="size-3.5" />
              </div>
            </div>
            <p className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-foreground">
              {kpis.totalVehiclesDetected}
            </p>
            <p className="mt-1 text-[10px] text-muted-foreground">Deduplicated events</p>
          </div>

          <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-card p-4 shadow-sm hover:border-emerald-400 transition-all">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-muted-foreground">Total Entered (IN)</p>
              <div className="flex size-7 items-center justify-center rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                <ArrowDownLeft className="size-3.5" />
              </div>
            </div>
            <p className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {kpis.totalEntries}
            </p>
            <p className="mt-1 text-[10px] text-muted-foreground">Matched gate ingress</p>
          </div>

          <div className="rounded-xl border border-sky-200 dark:border-sky-500/30 bg-card p-4 shadow-sm hover:border-sky-400 transition-all">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-muted-foreground">Total Exited (OUT)</p>
              <div className="flex size-7 items-center justify-center rounded-md bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400">
                <ArrowUpRight className="size-3.5" />
              </div>
            </div>
            <p className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
              {kpis.totalExits}
            </p>
            <p className="mt-1 text-[10px] text-muted-foreground">Gate outbound exits</p>
          </div>

          <div className="rounded-xl border border-teal-200 dark:border-primary/35 bg-card p-4 shadow-sm hover:border-primary transition-all">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-muted-foreground">Currently Inside</p>
              <div className="flex size-7 items-center justify-center rounded-md bg-teal-50 text-teal-700 dark:bg-primary/15 dark:text-primary">
                <ParkingCircle className="size-3.5" />
              </div>
            </div>
            <p className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-primary">
              {kpis.currentlyInside}
            </p>
            <p className="mt-1 text-[10px] text-muted-foreground">Active on premises</p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-sm hover:border-primary/40 transition-all">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-muted-foreground">Avg Stay Duration</p>
              <div className="flex size-7 items-center justify-center rounded-md bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                <Timer className="size-3.5" />
              </div>
            </div>
            <p className="mt-2.5 font-mono text-2xl font-bold tabular-nums text-foreground">
              {kpis.averageParkingDurationFormatted}
            </p>
            <p className="mt-1 text-[10px] text-muted-foreground">
              Across {stayDuration.sampleCount} matched stays
            </p>
          </div>

          <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-card p-4 shadow-sm hover:border-amber-400 transition-all">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-muted-foreground">Peak Traffic Hour</p>
              <div className="flex size-7 items-center justify-center rounded-md bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                <Flame className="size-3.5" />
              </div>
            </div>
            <p className="mt-2.5 font-mono text-lg font-bold tabular-nums text-amber-700 dark:text-amber-300 truncate">
              {kpis.peakTrafficHour}
            </p>
            <p className="mt-1 text-[10px] text-muted-foreground">
              {kpis.peakTrafficVolume > 0
                ? `${kpis.peakTrafficVolume} total movements`
                : "No peak yet"}
            </p>
          </div>
        </div>

        {/* Secondary 4 Overall Statistics */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 shadow-xs">
            <div>
              <p className="text-[11px] text-muted-foreground">Vehicles Outside</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-foreground">
                {kpis.vehiclesOutside}
              </p>
              <p className="text-[10px] text-muted-foreground">Exited / off-site known plates</p>
            </div>
            <div className="flex size-9 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
              <LogOut className="size-4" />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 shadow-xs">
            <div>
              <p className="text-[11px] text-muted-foreground">Unique Vehicles Detected</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-foreground">
                {kpis.uniqueVehiclesDetected}
              </p>
              <p className="text-[10px] text-muted-foreground">Distinct valid registrations</p>
            </div>
            <div className="flex size-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-400">
              <Users className="size-4" />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 shadow-xs">
            <div>
              <p className="text-[11px] text-muted-foreground">Repeat Vehicle Visits</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-purple-700 dark:text-purple-400">
                {kpis.repeatVehicleVisits}
              </p>
              <p className="text-[10px] text-muted-foreground">Returning plate entries</p>
            </div>
            <div className="flex size-9 items-center justify-center rounded-lg bg-purple-50 text-purple-700 dark:bg-purple-500/15 dark:text-purple-400">
              <Repeat className="size-4" />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3 shadow-xs">
            <div>
              <p className="text-[11px] text-muted-foreground">Vehicles Currently Parked</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400">
                {kpis.currentlyParked}
              </p>
              <p className="text-[10px] text-muted-foreground">
                {parking.overstay4hCount > 0
                  ? `${parking.overstay4hCount} overstay (>4h)`
                  : "Live parked count"}
              </p>
            </div>
            <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
              <Car className="size-4" />
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ALL TIMINGS & SHIFT BREAKDOWN (MORNING / AFTERNOON / EVENING / NIGHT)
         ===================================================================== */}
      <section
        id="sec-timings"
        className="space-y-3.5 scroll-mt-20"
        aria-label="All Timings and Shift Breakdown"
      >
        <SectionHeading
          icon={Clock}
          title="All Timings & Shift Breakdown (24 Hours)"
          subtitle="Click any shift window to filter the dashboard to those timings"
          badge={
            <Badge variant="outline" className="font-mono text-[10px]">
              {data.activeTimeWindowLabel}
            </Badge>
          }
          action={
            timeWindowPreset !== "all_day" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTimeWindowPreset("all_day")}
                className="h-7 text-[11px]"
              >
                Show All 24h Timings
              </Button>
            ) : null
          }
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {timingBreakdown.map((shift) => {
            const ShiftIcon = getShiftIcon(shift.id);
            const isActive = timeWindowPreset === shift.id;
            return (
              <button
                key={shift.id}
                type="button"
                onClick={() =>
                  setTimeWindowPreset((prev) => (prev === shift.id ? "all_day" : shift.id))
                }
                className={`rounded-xl border p-4 text-left transition-all shadow-sm hover:-translate-y-0.5 ${
                  isActive
                    ? "border-primary bg-accent/60 ring-1 ring-primary/30"
                    : "border-border bg-card hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex size-8 items-center justify-center rounded-lg bg-ops-panel border border-border text-primary">
                      <ShiftIcon className="size-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-foreground">{shift.label}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {shift.timeRangeLabel}
                      </p>
                    </div>
                  </div>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {shift.percentage}%
                  </Badge>
                </div>

                <div className="mt-3 flex items-baseline justify-between">
                  <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
                    {shift.total}
                    <span className="ml-1 text-[10px] font-normal text-muted-foreground">mov</span>
                  </p>
                  <div className="font-mono text-[11px] flex items-center gap-2">
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {shift.entries} IN
                    </span>
                    <span className="text-muted-foreground">/</span>
                    <span className="text-sky-700 dark:text-sky-400 font-semibold">
                      {shift.exits} OUT
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{ width: `${shift.percentage}%` }}
                  />
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2 font-mono text-[10px] text-muted-foreground">
                  <span>
                    Peak: <strong className="text-foreground">{shift.peakHour}</strong>
                  </span>
                  <span>
                    Avg Stay:{" "}
                    <strong className="text-foreground">{shift.averageStayFormatted}</strong>
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Ingress / Egress Side-by-Side Analytics Cards */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* IN VEHICLES Card */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-card p-4 sm:p-5 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                  <ArrowDownLeft className="size-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">IN VEHICLES (Ingress)</h3>
                  <p className="text-[11px] text-muted-foreground">
                    Inbound entry telemetry & first-time vs repeat entries
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                  ingressEgress.inVehicles.trend === "up"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30"
                    : ingressEgress.inVehicles.trend === "down"
                      ? "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30"
                      : "bg-secondary text-muted-foreground"
                }`}
              >
                {ingressEgress.inVehicles.trend === "up" ? (
                  <TrendingUp className="size-3" />
                ) : ingressEgress.inVehicles.trend === "down" ? (
                  <TrendingDown className="size-3" />
                ) : (
                  <Minus className="size-3" />
                )}
                {ingressEgress.inVehicles.trendPercent ?? 0}% vs prev
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border/70 bg-ops-panel p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Entered Today</p>
                <p className="mt-1 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400">
                  {ingressEgress.inVehicles.enteredToday}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Currently Inside</p>
                <p className="mt-1 font-mono text-xl font-bold text-foreground">
                  {ingressEgress.inVehicles.currentlyInside}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel p-3">
                <p className="text-[10px] uppercase text-muted-foreground">First-Time Entries</p>
                <p className="mt-1 font-mono text-xl font-bold text-sky-700 dark:text-sky-400">
                  {ingressEgress.inVehicles.firstTimeEntries}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Repeat Entries</p>
                <p className="mt-1 font-mono text-xl font-bold text-purple-700 dark:text-purple-400">
                  {ingressEgress.inVehicles.repeatEntries}
                </p>
              </div>
            </div>
            <p className="font-mono text-[10px] text-muted-foreground">
              Window Total: {ingressEgress.inVehicles.totalEntered} entries · Peak Entry:{" "}
              <strong className="text-foreground">{heatmaps.entryExitSummary.peakEntryHour}</strong>{" "}
              · Prev Period: {ingressEgress.inVehicles.previousEntered}
            </p>
          </div>

          {/* OUT VEHICLES Card */}
          <div className="rounded-xl border border-sky-200 dark:border-sky-500/30 bg-card p-4 sm:p-5 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-9 items-center justify-center rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400">
                  <ArrowUpRight className="size-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">OUT VEHICLES (Egress)</h3>
                  <p className="text-[11px] text-muted-foreground">
                    Outbound exit completion, dwell time & unmatched exit tracking
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold ${
                  ingressEgress.outVehicles.trend === "up"
                    ? "bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-500/15 dark:text-sky-400 dark:border-sky-500/30"
                    : ingressEgress.outVehicles.trend === "down"
                      ? "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30"
                      : "bg-secondary text-muted-foreground"
                }`}
              >
                {ingressEgress.outVehicles.trend === "up" ? (
                  <TrendingUp className="size-3" />
                ) : ingressEgress.outVehicles.trend === "down" ? (
                  <TrendingDown className="size-3" />
                ) : (
                  <Minus className="size-3" />
                )}
                {ingressEgress.outVehicles.trendPercent ?? 0}% vs prev
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border/70 bg-ops-panel p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Exited Today</p>
                <p className="mt-1 font-mono text-xl font-bold text-sky-700 dark:text-sky-400">
                  {ingressEgress.outVehicles.exitedToday}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Matched Exits</p>
                <p className="mt-1 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400">
                  {ingressEgress.outVehicles.matchedExits}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Avg Time Inside</p>
                <p className="mt-1 font-mono text-xl font-bold text-foreground">
                  {ingressEgress.outVehicles.averageStayFormatted}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel p-3">
                <p className="text-[10px] uppercase text-muted-foreground">Unmatched Exits</p>
                <p
                  className={`mt-1 font-mono text-xl font-bold ${
                    ingressEgress.outVehicles.unmatchedExits > 0
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-muted-foreground"
                  }`}
                >
                  {ingressEgress.outVehicles.unmatchedExits}
                </p>
              </div>
            </div>
            <p className="font-mono text-[10px] text-muted-foreground">
              Window Total: {ingressEgress.outVehicles.totalExited} exits · Peak Exit:{" "}
              <strong className="text-foreground">{heatmaps.entryExitSummary.peakExitHour}</strong>{" "}
              · Prev Period: {ingressEgress.outVehicles.previousExited}
            </p>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ROW 2: VEHICLE CLASSIFICATION STATISTICS (ALL 9 CATEGORIES)
         ===================================================================== */}
      <section
        id="sec-classes"
        className="space-y-3.5 scroll-mt-20"
        aria-label="Vehicle Classification Statistics"
      >
        <SectionHeading
          icon={Car}
          title="Vehicle Classification Statistics"
          subtitle="All 9 vehicle categories with traffic share and period comparison — click any card to filter"
          action={
            vehicleTypeFilter !== "ALL" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setVehicleTypeFilter("ALL")}
                className="h-7 text-[11px]"
              >
                Showing {VEHICLE_TYPE_LABELS[vehicleTypeFilter]} · Show All
              </Button>
            ) : null
          }
        />

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9">
          {vehicleTypes.map((vt) => {
            const Icon = getVehicleTypeIcon(vt.type);
            const isSelected = vehicleTypeFilter === vt.type;
            const accent = VEHICLE_TYPE_COLORS[vt.type];
            return (
              <button
                key={vt.type}
                type="button"
                onClick={() => setVehicleTypeFilter((prev) => (prev === vt.type ? "ALL" : vt.type))}
                className={`group rounded-xl border p-3.5 text-left transition-all shadow-sm hover:-translate-y-0.5 ${
                  isSelected
                    ? "border-primary bg-accent/60 ring-1 ring-primary/40"
                    : "border-border bg-card hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div
                    className="flex size-8 items-center justify-center rounded-lg"
                    style={{ backgroundColor: `${accent}18`, color: accent }}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                  </div>
                  <span className="font-mono text-[10px] font-semibold text-muted-foreground">
                    {vt.percentage}%
                  </span>
                </div>

                <p className="mt-2.5 truncate text-xs font-semibold text-foreground">{vt.label}</p>
                <p className="mt-0.5 font-mono text-xl font-bold tabular-nums text-foreground">
                  {vt.count}
                </p>

                <div className="mt-1.5 flex items-center gap-1 font-mono text-[10px]">
                  {vt.trend === "up" ? (
                    <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                      <ArrowUpRight className="size-3" />+{vt.deltaPercent ?? 0}%
                    </span>
                  ) : vt.trend === "down" ? (
                    <span className="inline-flex items-center gap-0.5 text-rose-700 dark:text-rose-400 font-semibold">
                      <ArrowDownRight className="size-3" />
                      {vt.deltaPercent ?? 0}%
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 text-muted-foreground">
                      <Minus className="size-3" />
                      0%
                    </span>
                  )}
                  <span className="text-[9px] text-muted-foreground truncate">vs prev</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          ROW 3: ADVANCED VISUAL ANALYTICS (CHARTS A–F)
         ===================================================================== */}
      <section
        id="sec-charts"
        className="space-y-4 scroll-mt-20"
        aria-label="Visual Traffic Analytics"
      >
        <SectionHeading
          icon={BarChart3}
          title="Interactive Traffic & Stay Analytics"
          subtitle="Click vehicle slices or switch time granularities to inspect patterns across all 24 hours"
        />

        {/* Charts Row 3A: Vehicle Type Doughnut + Full 24h Hourly Traffic */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* A. Vehicle Type Distribution Doughnut */}
          <div className="lg:col-span-4 rounded-xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
              <div>
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <PieIcon className="size-4 text-primary" />
                  Vehicle Type Distribution
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Click any slice to filter dashboard records
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                {vehicleTypes.reduce((a, b) => a + b.count, 0)} total
              </Badge>
            </div>

            <div className="relative h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={doughnutData}
                    dataKey="count"
                    nameKey="label"
                    innerRadius={56}
                    outerRadius={84}
                    paddingAngle={3}
                    onClick={(entry) => {
                      const clickedType = entry?.type as VehicleType | undefined;
                      if (clickedType) {
                        setVehicleTypeFilter((prev) =>
                          prev === clickedType ? "ALL" : clickedType,
                        );
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {doughnutData.map((entry) => (
                      <Cell
                        key={entry.type}
                        fill={VEHICLE_TYPE_COLORS[entry.type]}
                        stroke={
                          vehicleTypeFilter === entry.type ? "var(--foreground)" : "var(--card)"
                        }
                        strokeWidth={vehicleTypeFilter === entry.type ? 2.5 : 1.5}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(
                      value: unknown,
                      _name: unknown,
                      props: { payload?: { label?: string; percentage?: number } },
                    ) => [
                      `${String(value)} (${props?.payload?.percentage ?? 0}%)`,
                      props?.payload?.label ?? "",
                    ]}
                    contentStyle={RECHARTS_TOOLTIP_STYLE}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-2xl font-bold text-foreground">
                  {vehicleTypes.reduce((a, b) => a + b.count, 0)}
                </span>
                <span className="text-[10px] uppercase text-muted-foreground">Vehicles</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {nonZeroVehicleTypes.map((vt) => (
                <button
                  key={vt.type}
                  type="button"
                  onClick={() =>
                    setVehicleTypeFilter((prev) => (prev === vt.type ? "ALL" : vt.type))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-mono transition-colors ${
                    vehicleTypeFilter === vt.type
                      ? "border-primary bg-accent text-accent-foreground font-semibold"
                      : "border-border bg-ops-panel text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: VEHICLE_TYPE_COLORS[vt.type] }}
                  />
                  {vt.label}: {vt.percentage}%
                </button>
              ))}
            </div>
          </div>

          {/* B. Hourly Traffic Analytics (All 24 Hours) */}
          <div className="lg:col-span-8 rounded-xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-col gap-2 border-b border-border/70 pb-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <BarChart3 className="size-4 text-primary" />
                  24-Hour Traffic Timings (00:00 – 23:00)
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Full-day entry & exit counts in {data.timezone} with peak traffic slots
                  highlighted
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {peakHours
                  .filter((p) => p.totalVolume > 0)
                  .slice(0, 2)
                  .map((pk, idx) => (
                    <Badge
                      key={idx}
                      variant="outline"
                      className="font-mono text-[10px] border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-300"
                    >
                      Peak: {pk.hour} ({pk.totalVolume})
                    </Badge>
                  ))}
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={hourlyTraffic}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.75} />
                  <XAxis
                    dataKey="hour"
                    stroke="var(--muted-foreground)"
                    fontSize={10}
                    tickLine={false}
                    interval={1}
                  />
                  <YAxis
                    stroke="var(--muted-foreground)"
                    fontSize={10}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip contentStyle={RECHARTS_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="entries"
                    name="Entries (IN)"
                    fill={CHART_COLORS.emerald}
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="exits"
                    name="Exits (OUT)"
                    fill={CHART_COLORS.secondary}
                    radius={[3, 3, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Charts Row 3B: C. Ingress vs Egress Comparison + D. Daily Traffic Trends */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* C. Ingress vs Egress Comparison */}
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-col gap-2 border-b border-border/70 pb-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Ingress vs Egress Comparison
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Compare inbound and outbound volume by hour, day, week, or month
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center rounded-md border border-border bg-ops-panel p-0.5 text-[10px]">
                  {(["hourly", "daily", "weekly", "monthly"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setComparisonGranularity(g)}
                      className={`rounded px-2 py-1 capitalize transition-colors ${
                        comparisonGranularity === g
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
                <div className="flex items-center rounded-md border border-border bg-ops-panel p-0.5 text-[10px]">
                  {(["bar", "line"] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setComparisonChartStyle(s)}
                      className={`rounded px-2 py-1 uppercase transition-colors ${
                        comparisonChartStyle === s
                          ? "bg-card text-foreground font-semibold shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {comparisonChartStyle === "bar" ? (
                  <BarChart
                    data={comparisonChartData}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.75} />
                    <XAxis
                      dataKey="label"
                      stroke="var(--muted-foreground)"
                      fontSize={10}
                      tickLine={false}
                    />
                    <YAxis
                      stroke="var(--muted-foreground)"
                      fontSize={10}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip contentStyle={RECHARTS_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="entries"
                      name="Ingress (IN)"
                      fill={CHART_COLORS.primary}
                      radius={[3, 3, 0, 0]}
                    />
                    <Bar
                      dataKey="exits"
                      name="Egress (OUT)"
                      fill={CHART_COLORS.secondary}
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                ) : (
                  <LineChart
                    data={comparisonChartData}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.75} />
                    <XAxis
                      dataKey="label"
                      stroke="var(--muted-foreground)"
                      fontSize={10}
                      tickLine={false}
                    />
                    <YAxis
                      stroke="var(--muted-foreground)"
                      fontSize={10}
                      tickLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip contentStyle={RECHARTS_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line
                      type="monotone"
                      dataKey="entries"
                      name="Ingress (IN)"
                      stroke={CHART_COLORS.primary}
                      strokeWidth={2.2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="exits"
                      name="Egress (OUT)"
                      stroke={CHART_COLORS.secondary}
                      strokeWidth={2.2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                )}
              </ResponsiveContainer>
            </div>
          </div>

          {/* D. Daily Traffic Trends (Current vs Previous Period) */}
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Daily Traffic Trends (Period Comparison)
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Total detected volume, entries, exits & previous period baseline
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                {dailyTraffic.length} day{dailyTraffic.length === 1 ? "" : "s"}
              </Badge>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={dailyTraffic}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.75} />
                  <XAxis
                    dataKey="displayDate"
                    stroke="var(--muted-foreground)"
                    fontSize={10}
                    tickLine={false}
                  />
                  <YAxis
                    stroke="var(--muted-foreground)"
                    fontSize={10}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip contentStyle={RECHARTS_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line
                    type="monotone"
                    dataKey="total"
                    name="Current Total"
                    stroke={CHART_COLORS.primary}
                    strokeWidth={2.4}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="entries"
                    name="Entries"
                    stroke={CHART_COLORS.emerald}
                    strokeWidth={1.8}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="exits"
                    name="Exits"
                    stroke={CHART_COLORS.secondary}
                    strokeWidth={1.8}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="previousTotal"
                    name="Previous Period"
                    stroke={CHART_COLORS.slate}
                    strokeWidth={1.8}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Charts Row 3C: E. Vehicle Stay Duration Analytics + F. Traffic Flow Analytics */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* E. Stay Duration Analytics */}
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3.5">
            <div className="flex flex-col gap-2 border-b border-border/70 pb-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <Clock className="size-4 text-amber-700 dark:text-amber-400" />
                  Vehicle Stay Duration Analytics
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Parking duration distribution across matched entry-to-exit records
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[10px]">
                {stayDuration.sampleCount} matched visits
              </Badge>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-lg border border-border/70 bg-ops-panel p-2.5">
                <p className="text-[10px] uppercase text-muted-foreground">Minimum Stay</p>
                <p className="mt-0.5 font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                  {stayDuration.minFormatted}
                </p>
              </div>
              <div className="rounded-lg border border-primary/35 bg-accent/60 p-2.5">
                <p className="text-[10px] uppercase text-muted-foreground">Average Stay</p>
                <p className="mt-0.5 font-mono text-base font-bold text-primary">
                  {stayDuration.averageFormatted}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel p-2.5">
                <p className="text-[10px] uppercase text-muted-foreground">Maximum Stay</p>
                <p className="mt-0.5 font-mono text-base font-bold text-amber-700 dark:text-amber-400">
                  {stayDuration.maxFormatted}
                </p>
              </div>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stayDuration.buckets}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.75} />
                  <XAxis
                    dataKey="label"
                    stroke="var(--muted-foreground)"
                    fontSize={10}
                    tickLine={false}
                  />
                  <YAxis
                    stroke="var(--muted-foreground)"
                    fontSize={10}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    formatter={(
                      val: unknown,
                      _name: unknown,
                      props: { payload?: { percentage?: number } },
                    ) => [`${String(val)} vehicles (${props?.payload?.percentage ?? 0}%)`, "Count"]}
                    contentStyle={RECHARTS_TOOLTIP_STYLE}
                  />
                  <Bar
                    dataKey="count"
                    name="Vehicles"
                    fill={CHART_COLORS.warning}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* F. Traffic Flow Analytics */}
          <div className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3.5">
            <div className="flex flex-col gap-2 border-b border-border/70 pb-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <Activity className="size-4 text-sky-700 dark:text-sky-400" />
                  Traffic Flow & Imbalance Analytics
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Incoming vs outgoing throughput and net flow imbalance across 24 hours
                </p>
              </div>
              <Badge
                variant="outline"
                className={`font-mono text-[10px] ${
                  trafficFlow.imbalance > 0
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-400"
                    : trafficFlow.imbalance < 0
                      ? "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-400"
                      : "border-border text-muted-foreground"
                }`}
              >
                {trafficFlow.imbalanceLabel} (
                {trafficFlow.imbalance >= 0 ? `+${trafficFlow.imbalance}` : trafficFlow.imbalance})
              </Badge>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-lg border border-border/70 bg-ops-panel p-2.5">
                <p className="text-[10px] uppercase text-muted-foreground">Incoming Flow</p>
                <p className="mt-0.5 font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                  {trafficFlow.totalIncoming}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel p-2.5">
                <p className="text-[10px] uppercase text-muted-foreground">Outgoing Flow</p>
                <p className="mt-0.5 font-mono text-base font-bold text-sky-700 dark:text-sky-400">
                  {trafficFlow.totalOutgoing}
                </p>
              </div>
              <div className="rounded-lg border border-border/70 bg-ops-panel p-2.5">
                <p className="text-[10px] uppercase text-muted-foreground">Current Occupancy</p>
                <p className="mt-0.5 font-mono text-base font-bold text-primary">
                  {trafficFlow.currentOccupancy}
                </p>
              </div>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={trafficFlow.hourlyFlow}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="inflowGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.emerald} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={CHART_COLORS.emerald} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="outflowGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.secondary} stopOpacity={0.28} />
                      <stop offset="95%" stopColor={CHART_COLORS.secondary} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.75} />
                  <XAxis
                    dataKey="hour"
                    stroke="var(--muted-foreground)"
                    fontSize={9}
                    tickLine={false}
                    interval={2}
                  />
                  <YAxis
                    stroke="var(--muted-foreground)"
                    fontSize={10}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip contentStyle={RECHARTS_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area
                    type="monotone"
                    dataKey="incoming"
                    name="Incoming"
                    stroke={CHART_COLORS.emerald}
                    fill="url(#inflowGrad)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="outgoing"
                    name="Outgoing"
                    stroke={CHART_COLORS.secondary}
                    fill="url(#outflowGrad)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          ROW 4: ADVANCED INTERACTIVE HEATMAP ANALYTICS
         ===================================================================== */}
      <div id="sec-heatmaps" className="scroll-mt-20">
        <AnalyticsHeatmapsPanel
          heatmaps={heatmaps}
          timezone={data.timezone}
          onSelectVehicleType={(type) =>
            setVehicleTypeFilter((prev) => (prev === type ? "ALL" : (type as VehicleType)))
          }
          onSelectCameraId={(camId) => setCameraFilter((prev) => (prev === camId ? "ALL" : camId))}
        />
      </div>

      {/* =====================================================================
          ROW 5: VEHICLE OCCUPANCY & REPEAT VEHICLE INTELLIGENCE
         ===================================================================== */}
      <div id="sec-occupancy" className="scroll-mt-20 space-y-4">
        <VehicleOccupancySection parking={parking} repeatVehicles={repeatVehicles} />

        {/* Camera-Wise Breakdown Table */}
        <section className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Camera-Wise Traffic Throughput & Peak Timings
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Actual inbound, outbound, and peak traffic hour per CCTV camera node — click a row
                to filter
              </p>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              {cameraTraffic.length} Cameras
            </Badge>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border/70 bg-secondary/60 font-mono text-[10px] uppercase text-muted-foreground">
                  <th className="p-2.5">Camera ID</th>
                  <th className="p-2.5">Camera Name</th>
                  <th className="p-2.5">Zone & Location</th>
                  <th className="p-2.5 text-center">Peak Hour</th>
                  <th className="p-2.5 text-right">Inbound</th>
                  <th className="p-2.5 text-right">Outbound</th>
                  <th className="p-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {cameraTraffic.map((cam) => (
                  <tr
                    key={cam.cameraId}
                    onClick={() =>
                      setCameraFilter((prev) => (prev === cam.cameraId ? "ALL" : cam.cameraId))
                    }
                    className={`cursor-pointer transition-colors hover:bg-ops-panel font-mono ${
                      cameraFilter === cam.cameraId ? "bg-accent/50" : ""
                    }`}
                  >
                    <td className="p-2.5 font-bold text-primary">{cam.cameraId}</td>
                    <td className="p-2.5 font-sans font-medium text-foreground">
                      {cam.cameraName}
                    </td>
                    <td className="p-2.5 font-sans text-muted-foreground">
                      {cam.zone} · {cam.location}
                    </td>
                    <td className="p-2.5 text-center font-semibold text-amber-700 dark:text-amber-300">
                      {cam.peakHour}
                    </td>
                    <td className="p-2.5 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                      {cam.entries}
                    </td>
                    <td className="p-2.5 text-right font-semibold text-sky-700 dark:text-sky-400">
                      {cam.exits}
                    </td>
                    <td className="p-2.5 text-right font-bold text-foreground">
                      {cam.totalTraffic}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* =====================================================================
          ROW 6: REAL-TIME MONITORING DASHBOARD
         ===================================================================== */}
      <div id="sec-live" className="scroll-mt-20">
        <RealTimeMonitoringSection
          liveMonitoring={liveMonitoring}
          timezone={data.timezone}
          isRealtimeConnected={isSupabaseConnected}
          autoRefreshEnabled={autoRefreshEnabled}
          onToggleAutoRefresh={() => setAutoRefreshEnabled((prev) => !prev)}
          lastUpdatedAt={lastUpdatedAt}
        />
      </div>
    </div>
  );
}
