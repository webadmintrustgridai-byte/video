import { motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookmarkCheck,
  BookmarkPlus,
  Car,
  Clock3,
  FileSpreadsheet,
  FileText,
  Gauge,
  LayoutDashboard,
  Moon,
  PieChart as PieIcon,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Legend,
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
  normalizeVehicleType,
  VEHICLE_TYPE_LABELS,
  type DetectionRecord,
  type VehicleType,
} from "@/lib/anpr/anpr-types";
import {
  computeOperationalAnalytics,
  computeOperationalAnalyticsSync,
} from "@/lib/anpr/analytics-engine";
import { computeCommandCenterData } from "@/lib/anpr/command-center-engine";
import type {
  AnalyticsGlobalFilters,
  AnalyticsTimeRange,
  CommandCenterTabId,
  OperationalAnalyticsReportData,
  ReportType,
  TimeWindowPreset,
} from "@/lib/anpr/analytics-types";
import { useAuth } from "@/lib/anpr/auth-context";
import { ROLE_DEFINITIONS } from "@/lib/anpr/auth-types";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import {
  downloadExcelFile,
  downloadPdfFile,
  exportReportToExcel,
  exportReportToPdf,
  generateReportDataset,
} from "@/lib/anpr/export-service";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSettings } from "@/lib/anpr/settings-context";
import { getSupabaseClient } from "@/lib/anpr/supabase-client";
import type { CameraRecord } from "@/lib/anpr/types";
import { CameraStatusBadge } from "./camera-status-badge";
import { CommandCenterKpiGrid } from "./command-center-kpis";
import { CommandCenterRightPanel } from "./command-center-right-panel";
import {
  ANPRIntelligenceTab,
  GatePerformanceTab,
  OperationalInsightsTab,
  SecurityComplianceTab,
  TrafficAnalyticsTab,
  VehicleCategoriesTab,
} from "./command-center-tabs";
import {
  InteractiveGateMap,
  OccupancyRadialGauge,
  OperationalScorecardsStrip,
  QueueMonitoringWidget,
} from "./command-center-visualizations";
import { MultiCameraWall } from "./multi-camera-wall";

const SAVED_VIEWS_KEY = "gatewatch_saved_command_views_v1";

interface SavedCommandView {
  id: string;
  name: string;
  tab: CommandCenterTabId;
  timeRange: AnalyticsTimeRange;
  timeWindowPreset: TimeWindowPreset;
  selectedCameraId: string;
  selectedVehicleType: VehicleType | "ALL";
}

const COMMAND_TABS: Array<{
  id: CommandCenterTabId;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "Overview", shortLabel: "Overview", icon: LayoutDashboard },
  { id: "traffic", label: "Traffic Analytics", shortLabel: "Traffic", icon: Activity },
  { id: "categories", label: "Vehicle Categories", shortLabel: "Categories", icon: Car },
  { id: "gates", label: "Gate Performance", shortLabel: "Gates", icon: Gauge },
  { id: "security", label: "Security & Compliance", shortLabel: "Security", icon: ShieldCheck },
  { id: "intelligence", label: "ANPR Intelligence", shortLabel: "ANPR Intel", icon: BarChart3 },
  { id: "insights", label: "Operational Insights", shortLabel: "Insights", icon: Sparkles },
];

const VEHICLE_DONUT_COLORS: Record<VehicleType, string> = {
  Motorcycle: "#06b6d4",
  Car: "#3b82f6",
  SUV: "#8b5cf6",
  Bus: "#f59e0b",
  Truck: "#ef4444",
  Van: "#a855f7",
  "Auto Rickshaw": "#10b981",
  Commercial: "#ec4899",
  Other: "#64748b",
};

const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--border)",
  borderRadius: "0.625rem",
  color: "var(--popover-foreground)",
  fontSize: "11px",
};

export function CommandCenterWorkspace({
  initialTab = "overview",
  clock,
  searchTerm,
  onSearchTermChange,
  isLightMode,
  onToggleTheme,
  onNavigateSection,
  onOpenVideoDialog,
  onAddCamera,
  onInspectCamera,
  onSelectDetection,
  onRunHealthSweep,
}: {
  initialTab?: CommandCenterTabId | undefined;
  clock: string;
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  isLightMode: boolean;
  onToggleTheme: () => void;
  onNavigateSection: (section: string) => void;
  onOpenVideoDialog: () => void;
  onAddCamera: () => void;
  onInspectCamera: (cam: CameraRecord) => void;
  onSelectDetection: (detection: DetectionRecord) => void;
  onRunHealthSweep: () => void;
}) {
  const { cameras, healthById, alerts: cameraAlerts } = useCameraPlatform();
  const { detections, failureLogs, supabaseConfig, isSupabaseConnected } = useANPR();
  const { visits, vehicles, blacklist, securityAlerts, barrierGates, auditLogs } = useRegistry();
  const { config, updateConfig } = useSettings();
  const { currentUser, activeRole, hasPermission } = useAuth();

  const [activeTab, setActiveTab] = useState<CommandCenterTabId>(initialTab);
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Global Command Center Filter State
  const [timeRange, setTimeRange] = useState<AnalyticsTimeRange>("today");
  const [customStart, setCustomStart] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [customEnd, setCustomEnd] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [timeWindowPreset, setTimeWindowPreset] = useState<TimeWindowPreset>("all_day");
  const [customStartTime, setCustomStartTime] = useState<string>("00:00");
  const [customEndTime, setCustomEndTime] = useState<string>("23:59");
  const [selectedCameraId, setSelectedCameraId] = useState<string>("ALL");
  const [selectedVehicleType, setSelectedVehicleType] = useState<VehicleType | "ALL">("ALL");

  // Real-time refresh state
  const [isAutoRefresh, setIsAutoRefresh] = useState(true);
  const [refreshTick, setRefreshTick] = useState(0);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>(() => new Date().toISOString());

  // Save Dashboard View Presets
  const [savedViews, setSavedViews] = useState<SavedCommandView[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(SAVED_VIEWS_KEY);
      return raw ? (JSON.parse(raw) as SavedCommandView[]) : [];
    } catch {
      return [];
    }
  });
  const [isSaveViewOpen, setIsSaveViewOpen] = useState(false);
  const [newViewName, setNewViewName] = useState("");

  useEffect(() => {
    if (!isAutoRefresh) return;
    const timer = window.setInterval(() => {
      setRefreshTick((t) => t + 1);
      setLastRefreshedAt(new Date().toISOString());
    }, 15000);
    return () => window.clearInterval(timer);
  }, [isAutoRefresh]);

  const appliedFilters = useMemo<AnalyticsGlobalFilters>(
    () => ({
      cameraId: selectedCameraId,
      vehicleType: selectedVehicleType,
      timeWindowPreset,
      startTime: timeWindowPreset === "custom_time" ? customStartTime : undefined,
      endTime: timeWindowPreset === "custom_time" ? customEndTime : undefined,
      registrationNumber: searchTerm.trim() || undefined,
    }),
    [
      selectedCameraId,
      selectedVehicleType,
      timeWindowPreset,
      customStartTime,
      customEndTime,
      searchTerm,
    ],
  );

  const supabaseClient = useMemo(
    () => (isSupabaseConnected ? getSupabaseClient(supabaseConfig) : null),
    [isSupabaseConnected, supabaseConfig],
  );

  const localAnalyticsSync = useMemo(
    () =>
      computeOperationalAnalyticsSync({
        timeRange,
        customStart,
        customEnd,
        filters: appliedFilters,
        timezone: config.timezone || "Asia/Kolkata",
        localVisits: visits,
        localDetections: detections,
        localVehicles: vehicles,
        localAlerts: securityAlerts,
        cameras,
        parkingCapacity: config.parkingCapacity,
        zoneCapacities: config.zoneCapacities,
      }),
    [
      timeRange,
      customStart,
      customEnd,
      appliedFilters,
      config.timezone,
      config.parkingCapacity,
      config.zoneCapacities,
      visits,
      detections,
      vehicles,
      securityAlerts,
      cameras,
    ],
  );

  const [remoteAnalytics, setRemoteAnalytics] = useState<OperationalAnalyticsReportData | null>(
    null,
  );

  const runCompute = useCallback(async () => {
    if (!supabaseClient) {
      setRemoteAnalytics(null);
      return;
    }
    const result = await computeOperationalAnalytics({
      timeRange,
      customStart,
      customEnd,
      filters: appliedFilters,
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
    setRemoteAnalytics(result);
  }, [
    timeRange,
    customStart,
    customEnd,
    appliedFilters,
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
    if (!supabaseClient) return;
    void runCompute();
  }, [supabaseClient, runCompute, refreshTick]);

  const analytics = supabaseClient && remoteAnalytics ? remoteAnalytics : localAnalyticsSync;

  const commandData = useMemo(() => {
    if (!analytics) return null;
    return computeCommandCenterData({
      analytics,
      timeRange,
      customStart,
      customEnd,
      filters: appliedFilters,
      timezone: config.timezone || "Asia/Kolkata",
      cameras,
      healthById,
      cameraAlerts,
      detections,
      visits,
      vehicles,
      blacklist,
      securityAlerts,
      barrierGates,
      auditLogs,
      failureLogs,
    });
  }, [
    analytics,
    timeRange,
    customStart,
    customEnd,
    appliedFilters,
    config.timezone,
    cameras,
    healthById,
    cameraAlerts,
    detections,
    visits,
    vehicles,
    blacklist,
    securityAlerts,
    barrierGates,
    auditLogs,
    failureLogs,
  ]);

  const registeredPlatesSet = useMemo(() => {
    const set = new Set<string>();
    vehicles
      .filter((v) => v.status === "Active")
      .forEach((v) =>
        set.add((v.normalizedPlate || v.registrationNumber).replace(/\s+/g, "").toUpperCase()),
      );
    return set;
  }, [vehicles]);

  const visibleDetections = useMemo(() => {
    const nonDuplicate = detections.filter((d) => !d.isDuplicateSuppressed);
    const filtered = nonDuplicate.filter((d) => {
      if (selectedCameraId !== "ALL" && d.cameraId !== selectedCameraId) return false;
      if (
        selectedVehicleType !== "ALL" &&
        normalizeVehicleType(d.vehicleType) !== selectedVehicleType
      ) {
        return false;
      }
      return true;
    });
    const query = searchTerm.trim().toLowerCase();
    const list = !query
      ? filtered
      : filtered.filter((detection) =>
          [
            detection.plateNumber,
            detection.vehicleType,
            VEHICLE_TYPE_LABELS[normalizeVehicleType(detection.vehicleType)],
            detection.cameraName,
            detection.cameraLocation,
            detection.zone,
            detection.vehicleColor,
          ]
            .join(" ")
            .toLowerCase()
            .includes(query),
        );
    return list.slice(0, 8);
  }, [detections, selectedCameraId, selectedVehicleType, searchTerm]);

  const handleSaveCapacity = async (nextCap: number | null) => {
    await updateConfig(
      { parkingCapacity: nextCap },
      {
        userId: currentUser?.id ?? "usr-admin-01",
        userName: currentUser?.fullName ?? "System Admin",
        userRole: activeRole,
      },
    );
    toast.success(
      nextCap ? `Configured campus capacity to ${nextCap} bays` : "Cleared fixed bay capacity",
    );
  };

  const handleExportCommandReport = (format: "pdf" | "xlsx") => {
    if (!analytics) return;
    const reportType: ReportType =
      activeTab === "gates"
        ? "camera_analytics_report"
        : activeTab === "categories"
          ? "vehicle_type_report"
          : activeTab === "security"
            ? "blacklist_incidents"
            : "daily_movement";

    const report = generateReportDataset(
      {
        reportType,
        startDate: analytics.startDate,
        endDate: analytics.endDate,
        cameraId: selectedCameraId,
        vehicleType: selectedVehicleType,
        registrationNumber: searchTerm.trim() || undefined,
        timezone: analytics.timezone,
      },
      {
        visits,
        detections,
        vehicles,
        alerts: securityAlerts,
        cameras,
      },
      currentUser?.fullName ?? "Operations Command Center",
    );

    if (format === "pdf") {
      downloadPdfFile(
        `command_center_${activeTab}_${analytics.endDate}.pdf`,
        exportReportToPdf(report),
      );
      toast.success("Exported Command Center PDF Report");
    } else {
      downloadExcelFile(
        `command_center_${activeTab}_${analytics.endDate}.xlsx`,
        exportReportToExcel(report),
      );
      toast.success("Exported Command Center Excel Workbook");
    }
  };

  const handleSaveView = () => {
    const trimmed = newViewName.trim();
    if (!trimmed) return;
    const nextView: SavedCommandView = {
      id: `VIEW-${Date.now()}`,
      name: trimmed,
      tab: activeTab,
      timeRange,
      timeWindowPreset,
      selectedCameraId,
      selectedVehicleType,
    };
    const next = [nextView, ...savedViews].slice(0, 8);
    setSavedViews(next);
    try {
      window.localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(next));
    } catch {
      /* Ignore quota limits */
    }
    setNewViewName("");
    setIsSaveViewOpen(false);
    toast.success(`Saved dashboard view "${trimmed}"`);
  };

  const handleApplyView = (view: SavedCommandView) => {
    setActiveTab(view.tab);
    setTimeRange(view.timeRange);
    setTimeWindowPreset(view.timeWindowPreset);
    setSelectedCameraId(view.selectedCameraId);
    setSelectedVehicleType(view.selectedVehicleType);
    toast.info(`Loaded view "${view.name}"`);
  };

  const handleDeleteView = (id: string) => {
    const next = savedViews.filter((v) => v.id !== id);
    setSavedViews(next);
    try {
      window.localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(next));
    } catch {
      /* Ignore quota limits */
    }
  };

  const canConfigureCapacity = hasPermission("settings:manage") || activeRole === "admin";
  const roleMeta = ROLE_DEFINITIONS[activeRole];

  return (
    <div className="ops-command-surface space-y-4">
      {/* Top Executive Command Center Header */}
      <section className="ops-glass-card rounded-xl border border-border/80 px-4 py-3.5 sm:px-5">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                Operations overview
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase text-emerald-500">
                <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live CCTV Network
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold ${roleMeta.badgeColor}`}
              >
                {roleMeta.title} View
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground sm:text-xs">
              Enterprise Gate Command Center · ANPR telemetry, perimeter compliance &amp; real-time
              lane intelligence
            </p>
          </div>

          {/* Control Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="hidden items-center gap-1.5 rounded-md border border-border/70 bg-ops-panel/70 px-2.5 py-1 text-[11px] text-muted-foreground md:flex">
              <Clock3 className="size-3.5 text-primary" aria-hidden="true" />
              <span className="font-mono font-semibold tabular-nums text-foreground">
                {clock || "--:--:--"}
              </span>
              <span>IST</span>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-[11px]"
              onClick={() => {
                setRefreshTick((t) => t + 1);
                setLastRefreshedAt(new Date().toISOString());
                onRunHealthSweep();
              }}
              title="Trigger real-time telemetry refresh and camera health sweep"
            >
              <RefreshCw
                className={`size-3.5 text-primary ${isAutoRefresh ? "animate-spin" : ""}`}
                style={isAutoRefresh ? { animationDuration: "6s" } : undefined}
              />
              <span className="hidden sm:inline">Check health</span>
              <span className="sm:hidden">Sync</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-[11px]"
              onClick={() => setIsAutoRefresh((v) => !v)}
              title="Toggle 15s automatic command center refresh"
            >
              <Radio
                className={`size-3.5 ${isAutoRefresh ? "text-emerald-400" : "text-muted-foreground"}`}
              />
              <span className="hidden md:inline">{isAutoRefresh ? "Auto 15s" : "Paused"}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-[11px]"
              onClick={() => setIsSaveViewOpen((v) => !v)}
            >
              <BookmarkPlus className="size-3.5 text-primary" />
              <span className="hidden sm:inline">Save View</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-[11px]"
              onClick={() => handleExportCommandReport("xlsx")}
            >
              <FileSpreadsheet className="size-3.5 text-emerald-400" />
              <span>Excel</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 text-[11px]"
              onClick={() => handleExportCommandReport("pdf")}
            >
              <FileText className="size-3.5 text-cyan-400" />
              <span>PDF</span>
            </Button>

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

            <Button
              type="button"
              size="sm"
              className="h-8 gap-1 text-[11px]"
              onClick={onOpenVideoDialog}
            >
              <Upload className="size-3.5" aria-hidden="true" />
              <span>Analyze video</span>
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onToggleTheme}
              title={isLightMode ? "Switch to Dark Command Theme" : "Switch to Light Theme"}
            >
              {isLightMode ? (
                <Moon className="size-3.5 text-indigo-500" />
              ) : (
                <Sun className="size-3.5 text-amber-400" />
              )}
            </Button>
          </div>
        </div>

        {/* Save View Popover Strip */}
        {isSaveViewOpen && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-ops-panel/80 p-2.5">
            <Input
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              placeholder="Preset view name (e.g. Morning Freight Audit)"
              className="h-8 max-w-xs text-xs"
            />
            <Button type="button" size="sm" className="h-8 text-xs" onClick={handleSaveView}>
              Save Current View
            </Button>
          </div>
        )}

        {/* Quick Access Saved View Pills */}
        {savedViews.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[9px] uppercase text-muted-foreground">
              Saved Views:
            </span>
            {savedViews.map((sv) => (
              <div
                key={sv.id}
                className="flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[10px]"
              >
                <button
                  type="button"
                  onClick={() => handleApplyView(sv)}
                  className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary"
                >
                  <BookmarkCheck className="size-3 text-cyan-400" />
                  {sv.name}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteView(sv.id)}
                  aria-label={`Delete saved view ${sv.name}`}
                  className="text-muted-foreground hover:text-rose-400"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Global Filters Strip: Smart Search, Date Range, All Timings, Gate & Vehicle Filter */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
          {/* Date Presets */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border/70 bg-ops-panel/70 p-0.5">
            {(
              [
                { id: "today", label: "Today" },
                { id: "yesterday", label: "Yesterday" },
                { id: "last_7_days", label: "7D" },
                { id: "last_30_days", label: "30D" },
                { id: "this_month", label: "Month" },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTimeRange(opt.id)}
                className={`rounded-md px-2 py-1 font-mono text-[10px] font-medium transition-colors ${
                  timeRange === opt.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {timeRange === "custom" && (
            <div className="flex items-center gap-1.5">
              <Input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-7 w-32 text-[11px]"
                aria-label="Command custom start date"
              />
              <Input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-7 w-32 text-[11px]"
                aria-label="Command custom end date"
              />
            </div>
          )}

          {/* All Timings / Shift Window Presets */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border/70 bg-ops-panel/70 p-0.5">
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
                className={`rounded-md px-2 py-1 text-[10px] font-medium transition-colors ${
                  timeWindowPreset === tw.id
                    ? "bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/40"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tw.label}
              </button>
            ))}
          </div>

          {timeWindowPreset === "custom_time" && (
            <div className="flex items-center gap-1">
              <Input
                type="time"
                value={customStartTime}
                onChange={(e) => setCustomStartTime(e.target.value)}
                className="h-7 w-24 text-[11px]"
                aria-label="Custom window start time"
              />
              <Input
                type="time"
                value={customEndTime}
                onChange={(e) => setCustomEndTime(e.target.value)}
                className="h-7 w-24 text-[11px]"
                aria-label="Custom window end time"
              />
            </div>
          )}

          {/* Gate Filter */}
          <select
            aria-label="Filter by gate or camera"
            value={selectedCameraId}
            onChange={(e) => setSelectedCameraId(e.target.value)}
            className="h-7 rounded-md border border-border/70 bg-ops-panel/80 px-2 text-[11px] text-foreground"
          >
            <option value="ALL">All Gates / Lanes</option>
            {cameras.map((cam, idx) => (
              <option key={cam.cameraId} value={cam.cameraId}>
                Gate {["A", "B", "C", "D", "E", "F"][idx] ?? idx + 1} · {cam.name}
              </option>
            ))}
          </select>

          {/* Vehicle Type Filter */}
          <select
            aria-label="Filter by vehicle category"
            value={selectedVehicleType}
            onChange={(e) => setSelectedVehicleType(e.target.value as VehicleType | "ALL")}
            className="h-7 rounded-md border border-border/70 bg-ops-panel/80 px-2 text-[11px] text-foreground"
          >
            <option value="ALL">All Vehicle Types</option>
            {ALL_VEHICLE_TYPES.map((vt) => (
              <option key={vt} value={vt}>
                {VEHICLE_TYPE_LABELS[vt]}
              </option>
            ))}
          </select>

          <span className="ml-auto font-mono text-[9px] text-muted-foreground">
            Refreshed {new Date(lastRefreshedAt).toLocaleTimeString("en-IN", { hour12: false })}
          </span>
        </div>
      </section>

      {/* Main Split: 75% Command Analytics Area + 25% Sticky Right Live Operations Panel */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(290px,1fr)] items-start">
        {/* 75% Main Analytics Command Area */}
        <div className="min-w-0 space-y-4">
          {/* Top 4 x 2 Grid (8 KPI Cards) */}
          {commandData && (
            <CommandCenterKpiGrid
              kpis={commandData.kpis}
              onSelectCard={(kpi) => {
                if (kpi.id === "rejected_denied" || kpi.id === "security_compliance") {
                  setActiveTab("security");
                } else if (kpi.id === "avg_waiting_time") {
                  setActiveTab("gates");
                } else if (kpi.id === "avg_stay_duration") {
                  setActiveTab("traffic");
                } else {
                  setActiveTab("overview");
                }
              }}
            />
          )}

          {/* 7 Enterprise Command Center Tabs */}
          <nav
            aria-label="Command Center Tabs"
            className="ops-glass-card flex items-center gap-1 overflow-x-auto rounded-xl border border-border/80 p-1.5"
          >
            {COMMAND_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                    isActive
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  }`}
                >
                  <Icon className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Animated Tab Views */}
          {commandData && (
            <>
              {activeTab === "overview" && (
                <motion.div
                  key="tab-overview"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-4"
                >
                  {/* Scorecards Strip */}
                  <OperationalScorecardsStrip
                    scorecards={commandData.operationalInsights.scorecards}
                  />

                  {/* Overview Row 1: Vehicle Distribution Donut + Occupancy Gauge */}
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <article className="ops-glass-card rounded-xl border border-border/80 p-4">
                      <div className="mb-3 flex items-center justify-between border-b border-border/60 pb-2.5">
                        <div className="flex items-center gap-2">
                          <PieIcon className="size-4 text-primary" />
                          <div>
                            <h2 className="text-xs font-semibold text-foreground">
                              Vehicle Distribution Donut
                            </h2>
                            <p className="text-[10px] text-muted-foreground">
                              Real classification share · click any segment to filter
                            </p>
                          </div>
                        </div>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {analytics.kpis.totalVehiclesDetected} Total
                        </Badge>
                      </div>
                      <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-2">
                        <div className="h-52 w-full min-w-0">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={analytics.vehicleTypes.filter((v) => v.count > 0)}
                                dataKey="count"
                                nameKey="label"
                                innerRadius={44}
                                outerRadius={76}
                                paddingAngle={2}
                                onClick={(entry: { type?: VehicleType }) => {
                                  if (entry.type) {
                                    setSelectedVehicleType((prev) =>
                                      prev === entry.type ? "ALL" : (entry.type ?? "ALL"),
                                    );
                                  }
                                }}
                              >
                                {analytics.vehicleTypes
                                  .filter((v) => v.count > 0)
                                  .map((entry) => (
                                    <Cell
                                      key={entry.type}
                                      fill={VEHICLE_DONUT_COLORS[entry.type]}
                                    />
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
                                setSelectedVehicleType((prev) =>
                                  prev === vt.type ? "ALL" : vt.type,
                                )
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
                                  style={{ backgroundColor: VEHICLE_DONUT_COLORS[vt.type] }}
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

                    <OccupancyRadialGauge
                      parking={analytics.parking}
                      canConfigureCapacity={canConfigureCapacity}
                      onSaveCapacity={handleSaveCapacity}
                    />
                  </div>

                  {/* Overview Row 2: Vehicle Movement Trend (24h + Shifts) + Queue & Top Busy Gates */}
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <article className="ops-glass-card rounded-xl border border-border/80 p-4">
                      <div className="mb-3 flex items-center justify-between border-b border-border/60 pb-2.5">
                        <div>
                          <h2 className="text-xs font-semibold text-foreground">
                            Vehicle Movement Trend (All 24h Timings)
                          </h2>
                          <p className="text-[10px] text-muted-foreground">
                            Entry vs Exit flow across full 24h day + shift breakdowns
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-primary">
                          <ArrowUpRight className="size-3.5" />
                          Peak {analytics.kpis.peakTrafficHour}
                        </span>
                      </div>
                      <div className="h-52 w-full min-w-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={analytics.hourlyTraffic}>
                            <CartesianGrid
                              strokeDasharray="3 3"
                              stroke="var(--border)"
                              opacity={0.45}
                            />
                            <XAxis
                              dataKey="hour"
                              tick={{ fontSize: 9 }}
                              stroke="var(--muted-foreground)"
                            />
                            <YAxis
                              allowDecimals={false}
                              tick={{ fontSize: 9 }}
                              stroke="var(--muted-foreground)"
                            />
                            <Tooltip contentStyle={TOOLTIP_STYLE} />
                            <Legend wrapperStyle={{ fontSize: "10px" }} />
                            <Area
                              type="monotone"
                              dataKey="entries"
                              name="Entries"
                              stroke="#06b6d4"
                              fill="#06b6d4"
                              fillOpacity={0.22}
                            />
                            <Area
                              type="monotone"
                              dataKey="exits"
                              name="Exits"
                              stroke="#10b981"
                              fill="#10b981"
                              fillOpacity={0.2}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                        {analytics.timingBreakdown.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setTimeWindowPreset(st.id)}
                            className={`rounded-md border px-2 py-1.5 text-center transition-colors ${
                              timeWindowPreset === st.id
                                ? "border-primary bg-primary/15"
                                : "border-border/70 bg-ops-panel/70 hover:border-primary/40"
                            }`}
                          >
                            <p className="text-[9px] font-medium text-muted-foreground">
                              {st.label}
                            </p>
                            <p className="font-mono text-[8px] text-muted-foreground/80">
                              {st.startTime}–{st.endTime}
                            </p>
                            <p className="mt-0.5 font-mono text-xs font-bold text-foreground">
                              {st.total}
                            </p>
                          </button>
                        ))}
                      </div>
                    </article>

                    <div className="space-y-4">
                      <QueueMonitoringWidget gates={commandData.gatePerformance.gates} />

                      {/* Top Busy Gates */}
                      <article className="ops-glass-card rounded-xl border border-border/80 p-4">
                        <div className="mb-2.5 flex items-center justify-between">
                          <h3 className="text-xs font-semibold text-foreground">Top Busy Gates</h3>
                          <button
                            type="button"
                            onClick={() => setActiveTab("gates")}
                            className="text-[10px] font-medium text-primary hover:underline"
                          >
                            Gate Analytics →
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {commandData.operationalInsights.topCongestedGates
                            .slice(0, 4)
                            .map((g) => (
                              <button
                                key={g.cameraId}
                                type="button"
                                onClick={() =>
                                  setSelectedCameraId((prev) =>
                                    prev === g.cameraId ? "ALL" : g.cameraId,
                                  )
                                }
                                className="rounded-lg border border-border/70 bg-ops-panel/60 p-2.5 text-left transition-colors hover:border-primary/40"
                              >
                                <div className="flex items-center justify-between font-mono text-[10px]">
                                  <span className="font-bold text-foreground">{g.gateCode}</span>
                                  <span className="text-amber-400">{g.congestionScore} idx</span>
                                </div>
                                <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                                  {g.name}
                                </p>
                                <p className="mt-1 font-mono text-[10px] text-cyan-400">
                                  {g.totalCount} mov · {g.avgWaitSeconds}s wait
                                </p>
                              </button>
                            ))}
                        </div>
                      </article>
                    </div>
                  </div>

                  {/* Interactive Perimeter Gate Map */}
                  <InteractiveGateMap
                    nodes={commandData.gateMapNodes}
                    selectedCameraId={selectedCameraId}
                    onSelectGateCamera={setSelectedCameraId}
                  />

                  {/* Live Multi-Camera Wall */}
                  <MultiCameraWall
                    clock={clock}
                    compactHeader
                    onAddCamera={onAddCamera}
                    onInspectCamera={onInspectCamera}
                  />

                  {/* Live Vehicle Tracker / Recent Vehicle Events + Camera Health Strip */}
                  <section className="ops-glass-card rounded-xl border border-border/80">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3.5 sm:px-5">
                      <div>
                        <h2 className="text-sm font-semibold text-foreground">
                          Recent vehicle events
                        </h2>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          Live Vehicle Tracker &amp; ANPR feed · click any plate to inspect OCR
                          &amp; snapshot
                        </p>
                      </div>
                      <div className="flex items-center gap-2 md:hidden">
                        <Search className="size-3.5 text-muted-foreground" aria-hidden="true" />
                        <Input
                          id="mobile-event-search"
                          autoComplete="off"
                          value={searchTerm}
                          onChange={(event) => onSearchTermChange(event.target.value)}
                          placeholder="Search"
                          aria-label="Search demo vehicle events mobile"
                          className="h-8 w-32 border-border/70 bg-ops-panel text-xs"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onNavigateSection("live-detections")}
                        className="hidden text-xs text-muted-foreground hover:text-primary sm:inline-flex"
                      >
                        View all
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    </div>
                    <div className="divide-y divide-border/60">
                      {visibleDetections.length > 0 ? (
                        visibleDetections.map((detection) => {
                          const isKnown = registeredPlatesSet.has(
                            detection.plateNumber.replace(/\s+/g, "").toUpperCase(),
                          );
                          const formattedTime = new Intl.DateTimeFormat("en-IN", {
                            month: "short",
                            day: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                            hour12: false,
                          }).format(new Date(detection.detectionTimestamp));
                          return (
                            <article
                              key={detection.id}
                              onClick={() => onSelectDetection(detection)}
                              className="grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 transition-colors hover:bg-ops-panel/60 sm:grid-cols-[minmax(140px,1.2fr)_minmax(95px,0.7fr)_minmax(130px,1fr)_auto] sm:px-5"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                                    {detection.plateNumber}
                                  </span>
                                  {isKnown ? (
                                    <span className="hidden rounded-sm bg-primary/10 px-1.5 py-0.5 text-[8px] uppercase text-primary md:inline">
                                      Known
                                    </span>
                                  ) : (
                                    <span className="hidden rounded-sm bg-ops-warning/10 px-1.5 py-0.5 text-[8px] uppercase text-ops-warning md:inline">
                                      Review
                                    </span>
                                  )}
                                </div>
                                <p className="mt-1 truncate text-[10px] text-muted-foreground">
                                  {detection.vehicleColor}{" "}
                                  {VEHICLE_TYPE_LABELS[normalizeVehicleType(detection.vehicleType)]}{" "}
                                  · {detection.cameraName}
                                </p>
                              </div>
                              <div className="hidden sm:block">
                                <p className="truncate text-[10px] text-foreground">
                                  {detection.cameraLocation}
                                </p>
                                <p className="mt-1 font-mono text-[9px] text-muted-foreground">
                                  {detection.cameraId} · {detection.zone}
                                </p>
                              </div>
                              <div className="hidden sm:block">
                                <p className="font-mono text-[10px] tabular-nums text-foreground">
                                  {formattedTime}
                                </p>
                                <p className="mt-1 text-[9px] text-muted-foreground">
                                  {detection.verificationStatus.replace(/_/g, " ")}
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="font-mono text-xs tabular-nums text-foreground">
                                  {detection.confidence}%
                                </p>
                                <p className="mt-1 text-[9px] text-muted-foreground">OCR conf</p>
                              </div>
                            </article>
                          );
                        })
                      ) : (
                        <p className="px-5 py-8 text-center text-xs text-muted-foreground">
                          No vehicle detection events match that search.
                        </p>
                      )}
                    </div>
                  </section>

                  {/* Dynamic Live Camera Health Summary Strip */}
                  <section
                    className="ops-glass-card rounded-xl border border-border/80"
                    aria-label="Camera health summary"
                  >
                    <div className="flex items-center justify-between border-b border-border/70 px-4 py-3 sm:px-5">
                      <div className="flex items-center gap-2">
                        <Gauge className="size-4 text-primary" aria-hidden="true" />
                        <h2 className="text-xs font-semibold text-foreground">
                          Live Camera Health
                        </h2>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-[11px] text-primary"
                        onClick={() => onNavigateSection("camera-health")}
                      >
                        Full diagnostics
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                    <div className="grid divide-y divide-border/60 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
                      {cameras.slice(0, 8).map((camera) => {
                        const h = healthById[camera.id];
                        const status = h?.status ?? camera.status;
                        return (
                          <button
                            key={camera.id}
                            type="button"
                            onClick={() => onInspectCamera(camera)}
                            className="flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ops-panel/60 sm:border-r sm:border-border/60 sm:px-5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-[11px] font-medium text-foreground">
                                {camera.name}
                              </p>
                              <p className="mt-1 font-mono text-[9px] tabular-nums text-muted-foreground">
                                {camera.cameraId} · {h?.currentFps ?? 0}fps · {h?.latencyMs ?? 0}ms
                                · {h?.uptimePercent ?? 0}%
                              </p>
                            </div>
                            <CameraStatusBadge status={status} enabled={camera.enabled} compact />
                          </button>
                        );
                      })}
                    </div>
                  </section>
                </motion.div>
              )}

              {activeTab === "traffic" && (
                <TrafficAnalyticsTab
                  key="tab-traffic"
                  analytics={analytics}
                  commandData={commandData}
                  onSelectVehicleType={setSelectedVehicleType}
                  onSelectCameraId={setSelectedCameraId}
                />
              )}

              {activeTab === "categories" && (
                <VehicleCategoriesTab
                  key="tab-categories"
                  analytics={analytics}
                  commandData={commandData}
                  selectedVehicleType={selectedVehicleType}
                  onSelectVehicleType={setSelectedVehicleType}
                />
              )}

              {activeTab === "gates" && (
                <GatePerformanceTab
                  key="tab-gates"
                  commandData={commandData}
                  selectedCameraId={selectedCameraId}
                  onSelectCameraId={setSelectedCameraId}
                />
              )}

              {activeTab === "security" && (
                <SecurityComplianceTab key="tab-security" commandData={commandData} />
              )}

              {activeTab === "intelligence" && (
                <ANPRIntelligenceTab
                  key="tab-intelligence"
                  analytics={analytics}
                  commandData={commandData}
                />
              )}

              {activeTab === "insights" && (
                <OperationalInsightsTab key="tab-insights" commandData={commandData} />
              )}
            </>
          )}
        </div>

        {/* 25% Dedicated Sticky Right Operations Panel */}
        {commandData && (
          <CommandCenterRightPanel
            data={commandData.rightPanel}
            onSelectGate={(gate) => {
              setSelectedCameraId((prev) => (prev === gate.cameraId ? "ALL" : gate.cameraId));
              setActiveTab("gates");
            }}
            onOpenSecurityTab={() => setActiveTab("security")}
            onOpenBarrierControls={() => onNavigateSection("barrier-gates")}
            onOpenCameraHealth={() => onNavigateSection("camera-health")}
          />
        )}
      </div>
    </div>
  );
}
