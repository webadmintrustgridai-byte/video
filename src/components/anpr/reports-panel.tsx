import {
  AlertCircle,
  BarChart3,
  Calendar,
  Camera,
  Car,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Flame,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useANPR } from "@/lib/anpr/anpr-context";
import {
  ALL_VEHICLE_TYPES,
  VEHICLE_TYPE_LABELS,
  type VehicleColor,
  type VehicleType,
} from "@/lib/anpr/anpr-types";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import type {
  GeneratedReport,
  InOutFilterStatus,
  ReportFilterCriteria,
  ReportType,
} from "@/lib/anpr/analytics-types";
import {
  downloadCsvFile,
  downloadExcelFile,
  downloadPdfFile,
  exportReportToCsv,
  exportReportToExcel,
  exportReportToPdf,
  generateComprehensiveDailyReport,
  generateComprehensiveWeeklyReport,
  generateReportDataset,
} from "@/lib/anpr/export-service";
import { googleSheetsSync, useSyncState } from "@/lib/anpr/google-sheets-sync-service";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSettings } from "@/lib/anpr/settings-context";

const REPORT_TABS: Array<{ id: ReportType; label: string; icon: typeof FileText }> = [
  { id: "daily_movement", label: "Daily Vehicle", icon: FileText },
  { id: "weekly_vehicle", label: "Weekly Vehicle", icon: Calendar },
  { id: "monthly_vehicle", label: "Monthly Vehicle", icon: BarChart3 },
  { id: "vehicle_type_report", label: "Vehicle Type", icon: Car },
  { id: "entry_exit_summary", label: "Ingress / Egress", icon: FileSpreadsheet },
  { id: "stay_duration_report", label: "Stay Duration", icon: Clock },
  { id: "peak_traffic_report", label: "Peak Traffic", icon: Flame },
  { id: "camera_analytics_report", label: "Camera Analytics", icon: Camera },
  { id: "visitor_vehicles", label: "Visitor Vehicles", icon: FileSpreadsheet },
  { id: "blacklist_incidents", label: "Blacklist Incidents", icon: ShieldAlert },
  { id: "overstay_12h", label: "Overstay (>12h)", icon: Calendar },
  { id: "camera_uptime", label: "Camera Uptime", icon: RefreshCw },
  { id: "registered_vehicles", label: "Registered Vehicles", icon: CheckCircle2 },
  { id: "unregistered_vehicles", label: "Unregistered Entries", icon: Eye },
];

export function ReportsPanel() {
  const { cameras } = useCameraPlatform();
  const { detections } = useANPR();
  const { visits, vehicles, securityAlerts } = useRegistry();
  const { currentUser } = useAuth();
  const { config } = useSettings();

  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);

  const [activeReportType, setActiveReportType] = useState<ReportType>("daily_movement");
  const [startDate, setStartDate] = useState<string>(todayStr);
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [startTime, setStartTime] = useState<string>("00:00");
  const [endTime, setEndTime] = useState<string>("23:59");
  const [selectedCameraId, setSelectedCameraId] = useState<string>("ALL");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedVehicleType, setSelectedVehicleType] = useState<VehicleType | "ALL">("ALL");
  const [selectedInOutStatus, setSelectedInOutStatus] = useState<InOutFilterStatus>("ALL");
  const [selectedColor, setSelectedColor] = useState<VehicleColor | "ALL">("ALL");
  const [plateFilter, setPlateFilter] = useState<string>("");
  const [severityFilter, setSeverityFilter] = useState<string>("ALL");

  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState<boolean>(false);
  const [previewSnapshotUrl, setPreviewSnapshotUrl] = useState<string | null>(null);

  const syncState = useSyncState();
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);

  async function handleSyncWithGoogleSheets() {
    setIsSyncingSheets(true);
    try {
      // 1. Sync comprehensive daily report
      generateComprehensiveDailyReport(startDate, {
        visits,
        detections,
        vehicles,
        alerts: securityAlerts,
        cameras,
      });

      // 2. Sync comprehensive weekly report
      generateComprehensiveWeeklyReport(startDate, {
        visits,
        detections,
        vehicles,
        alerts: securityAlerts,
        cameras,
      });

      // 3. Dispatch queue
      await googleSheetsSync.syncNow();
      toast.success("Google Sheets Synchronization Completed", {
        description:
          "Reports, Ingress/Egress, and Parked database synchronized to ANPR_VEHICLE_MONITORING_DATABASE.",
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : undefined;
      toast.error("Google Sheets Sync Failed", {
        description: message || "Check network connection or Apps Script URL configuration.",
      });
    } finally {
      setIsSyncingSheets(false);
    }
  }

  function handleTriggerComprehensiveDailyReport() {
    setActiveReportType("daily_movement");
    setStartDate(todayStr);
    setEndDate(todayStr);
    generateComprehensiveDailyReport(todayStr, {
      visits,
      detections,
      vehicles,
      alerts: securityAlerts,
      cameras,
    });
    toast.success("Generated Comprehensive Daily Report", {
      description: "Metrics computed and queued for Google Sheets DAILY_REPORT synchronization.",
    });
  }

  function handleTriggerComprehensiveWeeklyReport() {
    setActiveReportType("daily_movement");
    const d = new Date();
    d.setDate(d.getDate() - 6);
    const startWeek = d.toISOString().slice(0, 10);
    setStartDate(startWeek);
    setEndDate(todayStr);
    generateComprehensiveWeeklyReport(startWeek, {
      visits,
      detections,
      vehicles,
      alerts: securityAlerts,
      cameras,
    });
    toast.success("Generated Comprehensive Weekly Report", {
      description:
        "Aggregated 7-day traffic trends and queued for Google Sheets WEEKLY_REPORT synchronization.",
    });
  }

  // Compute active report dataset dynamically from actual records
  const report: GeneratedReport = useMemo(() => {
    const filters: ReportFilterCriteria = {
      reportType: activeReportType,
      startDate,
      endDate,
      startTime,
      endTime,
      cameraId: selectedCameraId === "ALL" ? undefined : selectedCameraId,
      vehicleCategory: selectedCategory === "ALL" ? undefined : selectedCategory,
      vehicleType: selectedVehicleType === "ALL" ? undefined : selectedVehicleType,
      inOutStatus: selectedInOutStatus === "ALL" ? undefined : selectedInOutStatus,
      vehicleColor: selectedColor === "ALL" ? undefined : selectedColor,
      registrationNumber: plateFilter.trim() || undefined,
      incidentSeverity: severityFilter === "ALL" ? undefined : severityFilter,
      timezone: config.timezone,
    };

    return generateReportDataset(
      filters,
      {
        visits,
        detections,
        vehicles,
        alerts: securityAlerts,
        cameras,
      },
      currentUser?.fullName || "Security Operations",
    );
  }, [
    activeReportType,
    startDate,
    endDate,
    startTime,
    endTime,
    selectedCameraId,
    selectedCategory,
    selectedVehicleType,
    selectedInOutStatus,
    selectedColor,
    plateFilter,
    severityFilter,
    config.timezone,
    currentUser?.fullName,
    visits,
    detections,
    vehicles,
    securityAlerts,
    cameras,
  ]);

  // Reset page when report type changes
  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeReportType,
    startDate,
    endDate,
    selectedCameraId,
    selectedCategory,
    selectedVehicleType,
    selectedInOutStatus,
    selectedColor,
    plateFilter,
  ]);

  // Paginated records
  const totalPages = Math.max(1, Math.ceil(report.records.length / pageSize));
  const paginatedRecords = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return report.records.slice(start, start + pageSize);
  }, [report.records, currentPage, pageSize]);

  function handleExportCsv() {
    const csvContent = exportReportToCsv(report);
    const filename = `${report.reportType}_${startDate}_to_${endDate}.csv`;
    downloadCsvFile(filename, csvContent);
    toast.success(`Exported ${report.title} to CSV`, {
      description: `${report.totalRecords} records saved as ${filename}`,
    });
  }

  function handleExportExcel() {
    const xlsxBytes = exportReportToExcel(report);
    const filename = `${report.reportType}_${startDate}_to_${endDate}.xlsx`;
    downloadExcelFile(filename, xlsxBytes);
    toast.success(`Exported ${report.title} to Excel (.xlsx)`, {
      description: `Multi-sheet workbook saved as ${filename}`,
    });
  }

  function handleExportPdf() {
    const pdfBytes = exportReportToPdf(report);
    const filename = `${report.reportType}_${startDate}_to_${endDate}.pdf`;
    downloadPdfFile(filename, pdfBytes);
    toast.success(`Exported ${report.title} to PDF`, {
      description: `Formatted report saved as ${filename}`,
    });
  }

  function handleTriggerPrint() {
    window.print();
  }

  function handleResetFilters() {
    setStartDate(todayStr);
    setEndDate(todayStr);
    setStartTime("00:00");
    setEndTime("23:59");
    setSelectedCameraId("ALL");
    setSelectedCategory("ALL");
    setSelectedVehicleType("ALL");
    setSelectedInOutStatus("ALL");
    setSelectedColor("ALL");
    setPlateFilter("");
    setSeverityFilter("ALL");
    toast.info("Report filters reset to default");
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
              Operational Reports & Audit Logs
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-primary/35 bg-primary/10 px-2 py-1 font-mono text-[9px] font-semibold uppercase text-primary">
              <span className="size-1.5 rounded-full bg-primary" />
              Live Database Sourced
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            Generate, filter, print, and export 14 management & operational reports in PDF, Excel
            (.xlsx), and CSV formats
          </p>
        </div>

        {/* Global Export Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="gap-1.5 text-xs"
          >
            <Download className="size-3.5 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            Export CSV
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            className="gap-1.5 text-xs"
          >
            <FileSpreadsheet
              className="size-3.5 text-emerald-700 dark:text-emerald-400"
              aria-hidden="true"
            />
            Export Excel (.xlsx)
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportPdf}
            className="gap-1.5 text-xs"
          >
            <FileText className="size-3.5 text-rose-700 dark:text-rose-400" aria-hidden="true" />
            Download PDF
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => setIsPrintModalOpen(true)}
            className="gap-1.5 text-xs"
          >
            <Printer className="size-3.5" aria-hidden="true" />
            Print Preview
          </Button>
        </div>
      </div>

      {/* Google Sheets Live Synchronization & Quick Automated Reporting Bar */}
      <div className="flex flex-col gap-3 rounded-lg border border-border/80 bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 font-mono text-xs">
            <span className="font-semibold text-foreground">Google Sheets:</span>
            {syncState.status === "SYNCED" || syncState.status === "SUCCESS" ? (
              <Badge
                variant="outline"
                className="border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-400 gap-1 text-[11px]"
              >
                <Check className="size-3" /> Synced ({syncState.syncedCount} records)
              </Badge>
            ) : syncState.status === "SYNCING" ? (
              <Badge
                variant="outline"
                className="border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-400 gap-1 text-[11px]"
              >
                <RefreshCw className="size-3 animate-spin" /> Syncing...
              </Badge>
            ) : syncState.status === "ERROR" ? (
              <Badge
                variant="outline"
                className="border-red-300 bg-red-50 text-red-700 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-400 gap-1 text-[11px]"
              >
                <AlertCircle className="size-3" /> Error ({syncState.pendingQueueLength} queued)
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-500/40 dark:bg-slate-500/10 dark:text-slate-400 gap-1 text-[11px]"
              >
                <CloudOff className="size-3" /> {syncState.isConfigured ? "Ready" : "Local"} (
                {syncState.pendingQueueLength} pending)
              </Badge>
            )}
          </div>
          {syncState.lastSyncTimestamp && (
            <span className="font-mono text-[10px] text-muted-foreground hidden md:inline">
              Last synced: {new Date(syncState.lastSyncTimestamp).toLocaleTimeString()}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTriggerComprehensiveDailyReport}
            className="h-8 gap-1 text-xs"
            title="Generate Comprehensive Daily Ingress/Egress Report (Module 7)"
          >
            <Calendar className="size-3 text-primary" />
            <span>Daily Report</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTriggerComprehensiveWeeklyReport}
            className="h-8 gap-1 text-xs"
            title="Generate Comprehensive Weekly Traffic Report (Module 8)"
          >
            <FileSpreadsheet className="size-3 text-sky-700 dark:text-sky-400" />
            <span>Weekly Report</span>
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isSyncingSheets}
            onClick={handleSyncWithGoogleSheets}
            className="h-8 gap-1.5 text-xs font-semibold"
          >
            <Cloud className={`size-3.5 text-primary ${isSyncingSheets ? "animate-pulse" : ""}`} />
            <span>{isSyncingSheets ? "Syncing..." : "Sync Sheets Now"}</span>
          </Button>
        </div>
      </div>

      {/* 8 Standard Report Selector Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-lg border border-border/80 bg-card p-1.5">
        {REPORT_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeReportType === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveReportType(tab.id)}
              className={`flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                isActive
                  ? "bg-primary text-primary-foreground shadow"
                  : "text-muted-foreground hover:bg-ops-panel hover:text-foreground"
              }`}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Multi-Parameter Filters Toolbar */}
      <div className="rounded-lg border border-border/80 bg-card p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Filter className="size-3.5 text-primary" aria-hidden="true" />
            <span>Report Parameters & Filters</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetFilters}
            className="h-7 text-[11px] text-muted-foreground hover:text-foreground"
          >
            Reset Filters
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          {/* Start Date */}
          <div className="space-y-1">
            <label
              htmlFor="filter-start-date"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Start Date
            </label>
            <Input
              id="filter-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-8 font-mono text-xs bg-ops-panel"
            />
          </div>

          {/* End Date */}
          <div className="space-y-1">
            <label
              htmlFor="filter-end-date"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              End Date
            </label>
            <Input
              id="filter-end-date"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-8 font-mono text-xs bg-ops-panel"
            />
          </div>

          {/* Start Time */}
          <div className="space-y-1">
            <label
              htmlFor="filter-start-time"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Start Time
            </label>
            <Input
              id="filter-start-time"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="h-8 font-mono text-xs bg-ops-panel"
            />
          </div>

          {/* End Time */}
          <div className="space-y-1">
            <label
              htmlFor="filter-end-time"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              End Time
            </label>
            <Input
              id="filter-end-time"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="h-8 font-mono text-xs bg-ops-panel"
            />
          </div>

          {/* Camera Filter */}
          <div className="space-y-1">
            <label
              htmlFor="filter-camera-select"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Camera / Lane
            </label>
            <select
              id="filter-camera-select"
              aria-label="Filter by Camera Lane"
              value={selectedCameraId}
              onChange={(e) => setSelectedCameraId(e.target.value)}
              className="h-8 w-full rounded-md border border-input bg-ops-panel px-2.5 text-xs text-foreground focus:outline-none"
            >
              <option value="ALL">All Cameras & Lanes</option>
              {cameras.map((c) => (
                <option key={c.id} value={c.cameraId}>
                  {c.name} ({c.cameraId})
                </option>
              ))}
            </select>
          </div>

          {/* Vehicle Category Filter */}
          <div className="space-y-1">
            <label
              htmlFor="filter-category-select"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Vehicle Category
            </label>
            <select
              id="filter-category-select"
              aria-label="Filter by Vehicle Category"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="h-8 w-full rounded-md border border-input bg-ops-panel px-2.5 text-xs text-foreground focus:outline-none"
            >
              <option value="ALL">All Categories</option>
              <option value="Resident">Resident</option>
              <option value="Employee">Employee</option>
              <option value="Visitor">Visitor</option>
              <option value="VIP">VIP</option>
              <option value="Delivery">Delivery</option>
              <option value="Contractor">Contractor</option>
              <option value="Commercial">Commercial</option>
            </select>
          </div>

          {/* Registration Number Search */}
          <div className="space-y-1">
            <label
              htmlFor="filter-plate-input"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Plate Number
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="filter-plate-input"
                placeholder="Search plate…"
                value={plateFilter}
                onChange={(e) => setPlateFilter(e.target.value)}
                className="h-8 pl-7 font-mono text-xs bg-ops-panel uppercase"
              />
            </div>
          </div>

          {/* Vehicle Type Filter */}
          <div className="space-y-1">
            <label
              htmlFor="filter-vtype-select"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Vehicle Type
            </label>
            <select
              id="filter-vtype-select"
              aria-label="Filter by Vehicle Type"
              value={selectedVehicleType}
              onChange={(e) => setSelectedVehicleType(e.target.value as VehicleType | "ALL")}
              className="h-8 w-full rounded-md border border-input bg-ops-panel px-2.5 text-xs text-foreground focus:outline-none"
            >
              <option value="ALL">All Vehicle Types</option>
              {ALL_VEHICLE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {VEHICLE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          {/* IN / OUT Status Filter */}
          <div className="space-y-1">
            <label
              htmlFor="filter-inout-select"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              IN / OUT Status
            </label>
            <select
              id="filter-inout-select"
              aria-label="Filter by IN or OUT Status"
              value={selectedInOutStatus}
              onChange={(e) => setSelectedInOutStatus(e.target.value as InOutFilterStatus)}
              className="h-8 w-full rounded-md border border-input bg-ops-panel px-2.5 text-xs text-foreground focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="IN">IN (Currently Inside)</option>
              <option value="OUT">OUT (Exited)</option>
              <option value="UNMATCHED_EXIT">Unmatched Exits</option>
            </select>
          </div>

          {/* Vehicle Color Filter */}
          <div className="space-y-1">
            <label
              htmlFor="filter-color-select"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Vehicle Color
            </label>
            <select
              id="filter-color-select"
              aria-label="Filter by Vehicle Color"
              value={selectedColor}
              onChange={(e) => setSelectedColor(e.target.value as VehicleColor | "ALL")}
              className="h-8 w-full rounded-md border border-input bg-ops-panel px-2.5 text-xs text-foreground focus:outline-none"
            >
              <option value="ALL">All Colors</option>
              {[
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
              ].map((col) => (
                <option key={col} value={col}>
                  {col}
                </option>
              ))}
            </select>
          </div>

          {/* Incident Severity Filter */}
          <div className="space-y-1">
            <label
              htmlFor="filter-severity-select"
              className="font-mono text-[10px] uppercase text-muted-foreground"
            >
              Incident Severity
            </label>
            <select
              id="filter-severity-select"
              aria-label="Filter by Incident Severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="h-8 w-full rounded-md border border-input bg-ops-panel px-2.5 text-xs text-foreground focus:outline-none"
            >
              <option value="ALL">All Threat Levels</option>
              <option value="Critical">Critical</option>
              <option value="Warning">Warning</option>
              <option value="Informational">Informational</option>
            </select>
          </div>
        </div>
      </div>

      {/* Report Summary Header & Dynamic KPI Cards */}
      <div className="space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between border-b border-border/70 pb-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">{report.title}</h2>
            <p className="text-xs text-muted-foreground">{report.description}</p>
          </div>
          <p className="font-mono text-[10px] text-muted-foreground">
            Generated: {new Date(report.generatedAt).toLocaleString("en-IN")} · Range: {startDate}{" "}
            to {endDate}
          </p>
        </div>

        {/* Dynamic Summary KPI Tiles */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {report.summaryMetrics.map((kpi, idx) => (
            <div key={idx} className="rounded-lg border border-border/80 bg-card p-3.5">
              <p className="text-[10px] font-medium uppercase text-muted-foreground">{kpi.label}</p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
                {kpi.value}
              </p>
              {kpi.detail && (
                <p className="mt-0.5 text-[9px] text-muted-foreground">{kpi.detail}</p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Detailed Paginated Records Container */}
      <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
        {/* Mobile Responsive Cards View */}
        <div className="block sm:hidden divide-y divide-border/60">
          {paginatedRecords.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              No records match the selected filter criteria for this report.
            </div>
          ) : (
            paginatedRecords.map((row, idx) => {
              const itemIndex = (currentPage - 1) * pageSize + idx + 1;
              const plateVal =
                row["plateNumber"] || row["registrationNumber"] || row["vehicleNumber"];

              return (
                <article
                  key={row["id"] ? String(row["id"]) : idx}
                  className="p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-mono">
                      <span className="text-[10px] text-muted-foreground font-semibold">
                        #{itemIndex}
                      </span>
                      {Boolean(plateVal) && (
                        <span className="font-bold text-foreground text-sm">
                          {String(plateVal)}
                        </span>
                      )}
                    </div>
                    {Boolean(row["status"]) && (
                      <Badge variant="outline" className="font-mono text-[9px] uppercase">
                        {String(row["status"])}
                      </Badge>
                    )}
                    {Boolean(row["threatLevel"]) && (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          row["threatLevel"] === "Critical"
                            ? "bg-destructive/20 text-destructive border border-destructive/40"
                            : row["threatLevel"] === "Warning"
                              ? "bg-ops-warning/20 text-ops-warning border border-ops-warning/40"
                              : "bg-primary/20 text-primary border border-primary/40"
                        }`}
                      >
                        {String(row["threatLevel"])}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                    {report.columns
                      .filter(
                        (col) =>
                          col.key !== "plateNumber" &&
                          col.key !== "registrationNumber" &&
                          col.key !== "vehicleNumber" &&
                          col.key !== "status" &&
                          col.key !== "threatLevel",
                      )
                      .slice(0, 4)
                      .map((col) => (
                        <div key={col.key} className="space-y-0.5">
                          <p className="text-[10px] uppercase font-mono text-muted-foreground/80">
                            {col.label}
                          </p>
                          <p className="font-medium text-foreground truncate">
                            {row[col.key] !== null && row[col.key] !== undefined
                              ? String(row[col.key])
                              : "--"}
                          </p>
                        </div>
                      ))}
                  </div>

                  {Boolean(row["snapshotUrl"]) && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setPreviewSnapshotUrl(String(row["snapshotUrl"]))}
                        className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline font-mono"
                      >
                        <Eye className="size-3.5" />
                        <span>View Snapshot Evidence</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        {/* Desktop Data Table */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-secondary/40 font-mono text-[10px] uppercase text-muted-foreground">
                <th className="px-4 py-2.5">#</th>
                {report.columns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-4 py-2.5 ${col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left"}`}
                  >
                    {col.label}
                  </th>
                ))}
                <th className="px-4 py-2.5 text-center">Snapshot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {paginatedRecords.length === 0 ? (
                <tr>
                  <td
                    colSpan={report.columns.length + 2}
                    className="py-12 text-center text-xs text-muted-foreground"
                  >
                    No records match the selected filter criteria for this report.
                  </td>
                </tr>
              ) : (
                paginatedRecords.map((row, idx) => {
                  const itemIndex = (currentPage - 1) * pageSize + idx + 1;
                  return (
                    <tr
                      key={row["id"] ? String(row["id"]) : idx}
                      className="hover:bg-ops-panel/60 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-[10px] text-muted-foreground">
                        {itemIndex}
                      </td>

                      {report.columns.map((col) => {
                        const val = row[col.key];
                        return (
                          <td
                            key={col.key}
                            className={`px-4 py-3 ${col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left"}`}
                          >
                            {col.key === "plateNumber" ||
                            col.key === "registrationNumber" ||
                            col.key === "vehicleNumber" ? (
                              <span className="font-mono font-bold text-foreground">
                                {String(val)}
                              </span>
                            ) : col.key === "threatLevel" ? (
                              <span
                                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                  val === "Critical"
                                    ? "bg-destructive/20 text-destructive border border-destructive/40"
                                    : val === "Warning"
                                      ? "bg-ops-warning/20 text-ops-warning border border-ops-warning/40"
                                      : "bg-primary/20 text-primary border border-primary/40"
                                }`}
                              >
                                {String(val)}
                              </span>
                            ) : col.key === "status" ? (
                              <Badge variant="outline" className="font-mono text-[9px] uppercase">
                                {String(val)}
                              </Badge>
                            ) : col.key === "category" ? (
                              <span className="font-medium text-foreground">{String(val)}</span>
                            ) : (
                              <span className="text-muted-foreground font-mono text-[11px]">
                                {val !== null && val !== undefined ? String(val) : "--"}
                              </span>
                            )}
                          </td>
                        );
                      })}

                      {/* Snapshot Thumbnail Preview */}
                      <td className="px-4 py-3 text-center">
                        {row["snapshotUrl"] ? (
                          <button
                            type="button"
                            onClick={() => setPreviewSnapshotUrl(String(row["snapshotUrl"]))}
                            className="group relative inline-flex size-7 items-center justify-center rounded border border-border/80 bg-secondary/60 hover:border-primary transition-colors"
                            title="View vehicle snapshot"
                          >
                            <img
                              src={String(row["snapshotUrl"])}
                              alt="Snapshot"
                              className="size-full rounded object-cover"
                            />
                            <Eye className="absolute size-3 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                          </button>
                        ) : (
                          <span className="text-muted-foreground/40 font-mono text-[10px]">--</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="flex items-center justify-between border-t border-border/70 px-4 py-3 text-xs text-muted-foreground">
          <p>
            Showing {(currentPage - 1) * pageSize + 1} -{" "}
            {Math.min(currentPage * pageSize, report.records.length)} of {report.records.length}{" "}
            records
          </p>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="h-7 px-2 text-xs"
            >
              <ChevronLeft className="size-3" />
              Prev
            </Button>

            <span className="font-mono text-xs">
              Page {currentPage} of {totalPages}
            </span>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="h-7 px-2 text-xs"
            >
              Next
              <ChevronRight className="size-3" />
            </Button>
          </div>
        </div>
      </div>

      {/* Snapshot Preview Modal */}
      {previewSnapshotUrl && (
        <Dialog open={Boolean(previewSnapshotUrl)} onOpenChange={() => setPreviewSnapshotUrl(null)}>
          <DialogContent className="max-w-md bg-card">
            <DialogHeader>
              <DialogTitle className="text-sm font-semibold">Captured Vehicle Snapshot</DialogTitle>
            </DialogHeader>
            <div className="aspect-video w-full overflow-hidden rounded border border-border/80 bg-black">
              <img
                src={previewSnapshotUrl}
                alt="Captured Snapshot"
                className="size-full object-contain"
              />
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Printable Report Modal & Native Print-to-PDF View */}
      {isPrintModalOpen && (
        <Dialog open={isPrintModalOpen} onOpenChange={setIsPrintModalOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-card p-6">
            <DialogHeader className="border-b border-border/70 pb-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 shrink-0 items-center justify-center rounded-md border border-border/70 bg-white px-2 py-1 shadow-xs">
                    <img
                      src="/trustgrid-logo.png"
                      alt="TRUSTGRID.AI"
                      className="h-8 w-auto object-contain"
                    />
                  </div>
                  <div>
                    <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
                      {report.title}
                    </DialogTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Official Gatewatch ANPR Intelligence Document · Certified Database Export
                    </p>
                  </div>
                </div>
                <Button type="button" onClick={handleTriggerPrint} className="gap-1.5 text-xs">
                  <Printer className="size-4" />
                  Print Now
                </Button>
              </div>
            </DialogHeader>

            {/* Printable Content Body */}
            <div id="printable-report-body" className="space-y-6 pt-4 text-foreground">
              {/* Document Header Metadata */}
              <div className="grid grid-cols-2 gap-4 rounded-md border border-border/80 bg-ops-panel p-4 text-xs">
                <div>
                  <p className="text-muted-foreground font-medium">Platform / Organization:</p>
                  <p className="font-semibold text-foreground">
                    GATEWATCH Vehicle Intelligence · ISI Campus
                  </p>
                  <p className="text-muted-foreground mt-1">Generated By: {report.generatedBy}</p>
                </div>
                <div className="text-right">
                  <p className="text-muted-foreground font-medium">Generation Date & Time:</p>
                  <p className="font-mono text-foreground">
                    {new Date(report.generatedAt).toLocaleString("en-IN")}
                  </p>
                  <p className="text-muted-foreground mt-1">
                    Filter Window: {startDate} to {endDate}
                  </p>
                </div>
              </div>

              {/* KPI Summary Tiles */}
              <div className="grid grid-cols-4 gap-3">
                {report.summaryMetrics.map((kpi, idx) => (
                  <div key={idx} className="rounded border border-border/80 p-3 bg-secondary/30">
                    <p className="text-[10px] uppercase text-muted-foreground font-medium">
                      {kpi.label}
                    </p>
                    <p className="font-mono text-lg font-bold text-foreground mt-1">{kpi.value}</p>
                  </div>
                ))}
              </div>

              {/* Table Records */}
              <div className="border border-border/80 rounded overflow-hidden">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-secondary/60 border-b border-border font-mono text-[10px] uppercase text-muted-foreground">
                      <th className="p-2 text-left">#</th>
                      {report.columns.map((col) => (
                        <th key={col.key} className="p-2 text-left">
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {report.records.slice(0, 50).map((row, idx) => (
                      <tr key={idx} className="text-[11px]">
                        <td className="p-2 font-mono text-muted-foreground">{idx + 1}</td>
                        {report.columns.map((col) => (
                          <td key={col.key} className="p-2 font-mono">
                            {row[col.key] !== null && row[col.key] !== undefined
                              ? String(row[col.key])
                              : "--"}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {report.records.length > 50 && (
                <p className="text-[10px] text-muted-foreground text-center">
                  Showing first 50 of {report.records.length} records in print preview. Complete
                  dataset exported in CSV.
                </p>
              )}

              {/* Document Sign-Off Footer */}
              <div className="border-t border-border/70 pt-6 mt-8 flex justify-between text-xs text-muted-foreground">
                <div>
                  <p className="font-semibold text-foreground">Verified By Shift Supervisor:</p>
                  <div className="w-48 border-b border-muted-foreground/60 mt-8" />
                  <p className="text-[10px] mt-1 font-mono">Signature / Security Stamp</p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-[10px]">Confidential · Internal Security Use Only</p>
                  <p className="font-mono text-[10px] mt-1">
                    Doc ID: REP-{report.reportType.toUpperCase()}-{Date.now().toString().slice(-6)}
                  </p>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
