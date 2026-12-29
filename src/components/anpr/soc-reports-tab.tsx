import { waitText } from "@/lib/anpr/command-center-engine";
import {
  Activity,
  AlertTriangle,
  Car,
  CheckCircle2,
  Clock,
  Cloud,
  Coins,
  DoorOpen,
  Download,
  FileSpreadsheet,
  FileText,
  FileVideo2,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useANPR } from "@/lib/anpr/anpr-context";
import type {
  CommandCenterGateMetric,
  GeneratedReport,
  ReportType,
} from "@/lib/anpr/analytics-types";
import { useAuth } from "@/lib/anpr/auth-context";
import { auditService } from "@/lib/anpr/audit-service";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import {
  ENTERPRISE_REPORT_CATALOG,
  generateEnterpriseReport,
  type EnterpriseReportId,
} from "@/lib/anpr/enterprise-reports-engine";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useMasterData } from "@/lib/anpr/master-data-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useSettings } from "@/lib/anpr/settings-context";
import {
  downloadCsvFile,
  downloadExcelFile,
  downloadPdfFile,
  exportReportToCsv,
  exportReportToExcel,
  exportReportToPdf,
  generateComprehensiveDailyReport,
  generateReportDataset,
} from "@/lib/anpr/export-service";
import { localDayHour } from "@/lib/anpr/gate-counts";
import { googleSheetsSync, useSyncState } from "@/lib/anpr/google-sheets-sync-service";
import { scopePlatformData, type CameraScope } from "@/lib/anpr/location-scope";
import { useRegistry } from "@/lib/anpr/registry-context";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";

import { BarList, ChartPanel, ColumnChart, countNames } from "./ops-charts";
import { opsTableHead, PageHeader, StatRow } from "./ops-ui";

type SocReportKey =
  | "daily_ops"
  | "vehicle_report"
  | "gate_report"
  | "incident_report"
  | "security_report"
  | "video_report";

const SOC_REPORTS: Array<{
  id: SocReportKey;
  label: string;
  description: string;
  mappedReportType: ReportType;
  icon: typeof FileText;
}> = [
  {
    id: "daily_ops",
    label: "Daily Operations Report",
    description: "Complete daily gate ingress, egress, dwell durations & volume summary.",
    mappedReportType: "daily_movement",
    icon: FileText,
  },
  {
    id: "vehicle_report",
    label: "Vehicle Report",
    description: "Vehicle breakdown by type and category with stay analytics.",
    mappedReportType: "vehicle_type_report",
    icon: Car,
  },
  {
    id: "gate_report",
    label: "Gate Report",
    description: "Lane-by-lane gate utilization, camera uptime, and waiting SLA performance.",
    mappedReportType: "camera_analytics_report",
    icon: DoorOpen,
  },
  {
    id: "incident_report",
    label: "Incident Report",
    description: "All logged Security, Operational, Compliance & Vehicle incidents.",
    mappedReportType: "blacklist_incidents",
    icon: AlertTriangle,
  },
  {
    id: "security_report",
    label: "Security Report",
    description: "Blacklist hits, verification status, overstays & security compliance checks.",
    mappedReportType: "blacklist_incidents",
    icon: ShieldCheck,
  },
  {
    id: "video_report",
    label: "Video Report",
    description: "Mobile Capture PWA videos, photos, GPS coordinates & Drive backups.",
    mappedReportType: "camera_analytics_report",
    icon: FileVideo2,
  },
];

const FIGURE_ICONS = [Activity, CheckCircle2, Clock, Coins];

export function SocReportsTab({
  incidents,
  gateMetrics = [],
  cameraScope = null,
  locationName,
}: {
  incidents: EnterpriseIncidentRecord[];
  gateMetrics?: CommandCenterGateMetric[] | undefined;
  cameraScope?: CameraScope;
  locationName?: string | undefined;
}) {
  const platform = useCameraPlatform();
  const anpr = useANPR();
  const registry = useRegistry();
  const evidence = useVideoEvidence();
  const { vehicles, blacklist } = registry;
  const { cameras, detections, visits, securityAlerts, evidenceList } = useMemo(
    () =>
      scopePlatformData(
        {
          cameras: platform.cameras,
          cameraAlerts: [],
          detections: anpr.detections,
          visits: registry.visits,
          securityAlerts: registry.securityAlerts,
          barrierGates: [],
          auditLogs: [],
          evidenceList: evidence.evidenceList,
        },
        cameraScope,
      ),
    [
      platform.cameras,
      anpr.detections,
      registry.visits,
      registry.securityAlerts,
      evidence.evidenceList,
      cameraScope,
    ],
  );
  const { currentUser } = useAuth();
  const { facilities, selectedFacility } = useFacilities();
  const { companies, vehicleMetaByPlate } = useMasterData();
  const { visitors } = useSiteOps();
  const { config } = useSettings();
  const syncState = useSyncState();

  const timeZone = config.timezone || "Asia/Kolkata";
  const today = useMemo(() => localDayHour(new Date().toISOString(), timeZone).day, [timeZone]);
  const [selectedKey, setSelectedKey] = useState<SocReportKey>("daily_ops");
  const [selectedEnterpriseId, setSelectedEnterpriseId] =
    useState<EnterpriseReportId>("vehicle_ingress_egress");
  const [enterpriseCategory, setEnterpriseCategory] = useState<string>("ALL");
  const [plateFilter, setPlateFilter] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

  const inSelectedDateRange = (iso: string | undefined | null) => {
    if (!iso) return false;
    const d = iso.slice(0, 10);
    return d >= startDate && d <= endDate;
  };

  const selectedConfig = SOC_REPORTS.find((r) => r.id === selectedKey) ?? SOC_REPORTS[0]!;

  const baseReport: GeneratedReport = useMemo(() => {
    const base = generateReportDataset(
      {
        reportType: selectedConfig.mappedReportType,
        startDate,
        endDate,
        startTime: "00:00",
        endTime: "23:59",
      },
      { visits, detections, vehicles, alerts: securityAlerts, cameras },
      currentUser?.fullName ?? "Security Operations",
    );

    if (selectedKey === "gate_report") {
      return {
        ...base,
        title: "Gate Operations & SLA Report",
        description: "Lane-by-lane gate utilization, queue count, wait time & SLA performance",
        columns: [
          { key: "gateCode", label: "Gate" },
          { key: "name", label: "Location Name" },
          { key: "zone", label: "Zone" },
          { key: "status", label: "Status" },
          { key: "inCount", label: "Entries", align: "right" },
          { key: "outCount", label: "Exits", align: "right" },
          { key: "queueLength", label: "Queue", align: "right" },
          { key: "avgWaitSeconds", label: "Average wait", align: "right" },
        ],
        records: gateMetrics.map((g) => ({
          gateCode: g.gateCode,
          name: g.name,
          zone: g.zone,
          status: g.status,
          inCount: g.inCount,
          outCount: g.outCount,
          queueLength: g.queueLength,
          avgWaitSeconds: waitText(g.avgWaitSeconds),
        })),
        summaryMetrics: [
          { label: "Total Gates", value: gateMetrics.length, detail: "Monitored lanes" },
          {
            label: "Active Queues",
            value: gateMetrics.reduce((acc, g) => acc + g.queueLength, 0),
            detail: "Waiting vehicles",
          },
          {
            label: "Numbers confirmed",
            value:
              gateMetrics.length > 0
                ? `${Math.round(gateMetrics.reduce((a, g) => a + g.slaAchievementPercent, 0) / gateMetrics.length)}%`
                : "–",
            detail: "Of all readings",
          },
        ],
        totalRecords: gateMetrics.length,
      };
    }

    if (selectedKey === "incident_report") {
      const rangedIncidents = incidents.filter((i) => inSelectedDateRange(i.timestamp));
      return {
        ...base,
        title: "Incident Report",
        description: "Consolidated Security, Operational, Compliance, Vehicle & Custom Incidents",
        columns: [
          { key: "id", label: "Incident ID" },
          { key: "classification", label: "Classification" },
          { key: "category", label: "Category" },
          { key: "severity", label: "Severity" },
          { key: "vehicleNumber", label: "Vehicle" },
          { key: "gateName", label: "Gate" },
          { key: "status", label: "Status" },
          { key: "assignedUser", label: "Assigned User" },
        ],
        records: rangedIncidents.map((i) => ({
          id: i.id,
          classification: i.classification,
          category: i.category,
          severity: i.severity,
          vehicleNumber: i.vehicleNumber,
          gateName: i.gateName,
          status: i.status,
          assignedUser: i.assignedUser,
        })),
        summaryMetrics: [
          { label: "Total Incidents", value: rangedIncidents.length, detail: "Selected range" },
          {
            label: "Open",
            value: rangedIncidents.filter((i) => i.status === "Open").length,
            detail: "Awaiting action",
          },
          {
            label: "Resolved",
            value: rangedIncidents.filter((i) => i.status === "Resolved").length,
            detail: "Completed",
          },
        ],
        totalRecords: rangedIncidents.length,
      };
    }

    if (selectedKey === "security_report") {
      const rangedAlerts = securityAlerts.filter((a) => inSelectedDateRange(a.detectionTimestamp));
      const secRows = [
        ...blacklist.map((b) => ({
          recordId: b.id,
          type: "Blacklist Watch",
          plate: b.vehicleNumber,
          severity: b.threatLevel,
          detail: b.reason,
          status: b.status,
          timestamp: b.addedDate,
        })),
        ...rangedAlerts.map((a) => ({
          recordId: a.id,
          type: "Security Alert",
          plate: a.vehicleNumber,
          severity: a.threatLevel,
          detail: a.reason,
          status: a.status,
          timestamp: a.detectionTimestamp.slice(0, 19).replace("T", " "),
        })),
      ];
      return {
        ...base,
        title: "Security & Blacklist Audit Report",
        description: "Active blacklist entries, security alerts & perimeter verification events",
        columns: [
          { key: "recordId", label: "Record ID" },
          { key: "type", label: "Check Type" },
          { key: "plate", label: "Vehicle" },
          { key: "severity", label: "Threat Level" },
          { key: "detail", label: "Summary" },
          { key: "status", label: "Status" },
          { key: "timestamp", label: "Timestamp" },
        ],
        records: secRows,
        summaryMetrics: [
          {
            label: "Active Blacklist",
            value: blacklist.filter((b) => b.status === "ACTIVE").length,
          },
          { label: "Security Alerts", value: rangedAlerts.length },
          {
            label: "Unacknowledged",
            value: rangedAlerts.filter((a) => a.status === "UNACKNOWLEDGED").length,
          },
        ],
        totalRecords: secRows.length,
      };
    }

    if (selectedKey === "video_report") {
      const rangedEvidence = evidenceList.filter((e) => inSelectedDateRange(e.capturedAt));
      return {
        ...base,
        title: "Video Evidence Report",
        description: "Field PWA & CCTV video clips linked to vehicles, gates, GPS & incidents",
        columns: [
          { key: "id", label: "Evidence ID" },
          { key: "mediaType", label: "Type" },
          { key: "incidentCategory", label: "Category" },
          { key: "vehicleNumber", label: "Vehicle" },
          { key: "gateName", label: "Gate" },
          { key: "operatorName", label: "Operator" },
          { key: "capturedAt", label: "Captured At" },
          { key: "syncStatus", label: "Sync" },
        ],
        records: rangedEvidence.map((e) => ({
          id: e.id,
          mediaType: e.mediaType,
          incidentCategory: e.incidentCategory,
          vehicleNumber: e.vehicleNumber,
          gateName: e.gateName,
          operatorName: e.operatorName,
          capturedAt: e.capturedAt.slice(0, 19).replace("T", " "),
          syncStatus: e.syncStatus,
        })),
        summaryMetrics: [
          { label: "Total Media", value: rangedEvidence.length, detail: "Videos & snapshots" },
          {
            label: "Videos",
            value: rangedEvidence.filter((e) => e.mediaType !== "image").length,
            detail: "Playable clips",
          },
          {
            label: "Synced",
            value: rangedEvidence.filter((e) => e.syncStatus === "SYNCED").length,
            detail: "Backed up",
          },
        ],
        totalRecords: rangedEvidence.length,
      };
    }

    return {
      ...base,
      title: selectedConfig.label,
      description: selectedConfig.description,
    };
  }, [
    selectedKey,
    selectedConfig,
    startDate,
    endDate,
    visits,
    detections,
    vehicles,
    blacklist,
    securityAlerts,
    cameras,
    gateMetrics,
    currentUser,
    incidents,
    evidenceList,
  ]);
  // Exports leave the app, so the file itself has to say which site it covers.
  const generatedReport: GeneratedReport = locationName
    ? { ...baseReport, title: `${baseReport.title} (${locationName})` }
    : baseReport;

  const enterpriseReport = useMemo(
    () =>
      generateEnterpriseReport({
        reportId: selectedEnterpriseId,
        startDate,
        endDate,
        timeZone: config.timezone || "Asia/Kolkata",
        role: currentUser?.role ?? "security_operator",
        ...(plateFilter.trim() ? { plateFilter: plateFilter.trim() } : {}),
        visits,
        vehicles,
        visitors,
        cameras,
        healthById: platform.healthById,
        facilities,
        securityAlerts,
        incidents,
        companies,
        vehicleMetaByPlate,
      }),
    [
      selectedEnterpriseId,
      startDate,
      endDate,
      config.timezone,
      currentUser?.role,
      plateFilter,
      visits,
      vehicles,
      visitors,
      cameras,
      platform.healthById,
      facilities,
      securityAlerts,
      incidents,
      companies,
      vehicleMetaByPlate,
    ],
  );

  const enterpriseAsGeneratedReport: GeneratedReport = useMemo(() => {
    const columns = enterpriseReport.headers.map((label, idx) => ({
      key: `c${idx}`,
      label,
    }));
    const records = enterpriseReport.rows.map((row) => {
      const rec: Record<string, string | number> = {};
      row.forEach((cell, idx) => {
        rec[`c${idx}`] = cell;
      });
      return rec;
    });
    const summaryMetrics = Object.entries(enterpriseReport.summary).map(([label, value]) => ({
      label,
      value,
    }));
    return {
      id: `ENT-${enterpriseReport.id}-${startDate}`,
      title: locationName ? `${enterpriseReport.title} (${locationName})` : enterpriseReport.title,
      description: `Timezone: ${enterpriseReport.timeZone} · PII Masking: ${enterpriseReport.piiMasked ? "Active" : "Authorized Full"}`,
      reportType: "daily_movement",
      generatedAt: enterpriseReport.generatedAt,
      generatedBy: currentUser?.fullName ?? "Security Operations",
      filters: {
        reportType: "daily_movement",
        startDate,
        endDate,
        startTime: "00:00",
        endTime: "23:59",
      },
      columns,
      records,
      summaryMetrics,
      totalRecords: records.length,
    };
  }, [enterpriseReport, locationName, startDate, endDate, currentUser?.fullName]);

  const logExportAudit = (
    reportTitle: string,
    format: "CSV" | "XLSX" | "PDF",
    rowsCount: number,
  ) => {
    void auditService.log({
      userId: currentUser?.id ?? "system",
      userName: currentUser?.fullName ?? "Security Operator",
      userRole: currentUser?.role ?? "security_operator",
      action: "REPORT_EXPORT",
      category: "SECURITY",
      entity: "REPORT",
      entityId: reportTitle,
      summary: `Exported ${reportTitle} (${format}, ${rowsCount} rows, ${startDate}..${endDate})`,
    });
  };

  const moves = visits.flatMap((v) => [
    ...(v.missingEntry
      ? []
      : [{ way: "in" as const, ...localDayHour(v.entryTimestamp, timeZone) }]),
    ...(v.exitTimestamp
      ? [{ way: "out" as const, ...localDayHour(v.exitTimestamp, timeZone) }]
      : []),
  ]);
  const chosen = moves.filter((m) => m.day >= startDate && m.day <= endDate);
  const inOut = (label: string, rows: typeof moves) => ({
    label,
    in: rows.filter((m) => m.way === "in").length,
    out: rows.filter((m) => m.way === "out").length,
  });
  const byHour = Array.from({ length: 24 }, (_, hour) =>
    inOut(
      `${String(hour).padStart(2, "0")}:00`,
      chosen.filter((m) => m.hour === hour),
    ),
  );
  const byDay = [...new Set(chosen.map((m) => m.day))]
    .sort()
    .slice(-31)
    .map((day) =>
      inOut(
        day,
        chosen.filter((m) => m.day === day),
      ),
    );

  const slug = selectedConfig.label.toLowerCase().replace(/\s+/g, "-");
  const entSlug = enterpriseReport.id.replace(/_/g, "-");
  const visibleCatalog = ENTERPRISE_REPORT_CATALOG.filter(
    (c) => enterpriseCategory === "ALL" || c.category === enterpriseCategory,
  );

  return (
    <div className="space-y-5" aria-label="Reports and Exports Tab">
      <PageHeader
        title="Reports"
        description="Choose a report and its dates, look at it here, then save it."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={async () => {
              if (!googleSheetsSync.isConfigured()) {
                toast.warning("Google Sheets Apps Script URL is not configured yet.");
                return;
              }
              const daily = generateComprehensiveDailyReport(startDate, {
                visits,
                detections,
                vehicles,
                alerts: securityAlerts,
                cameras,
              });
              googleSheetsSync.syncDailyReport({
                reportDate: daily.reportDate,
                totalEntries: daily.totalEntries,
                totalExits: daily.totalExits,
                currentlyParked: daily.currentlyParked,
                registeredVehicles: daily.registeredVehicles,
                visitorVehicles: daily.visitorVehicles,
                unregisteredVehicles: daily.unregisteredVehicles,
                blacklistedDetections: daily.blacklistedDetections,
                averageStayDuration: daily.averageStayDuration,
                maximumStayDuration: daily.maximumStayDuration,
                minimumStayDuration: daily.minimumStayDuration,
              });
              await googleSheetsSync.syncNow();
              const latestState = googleSheetsSync.getState();
              if (latestState.status === "ERROR") {
                toast.error(latestState.lastErrorMessage || "Google Sheets sync failed.");
              } else {
                toast.success("Synced Daily Report to Google Sheets.");
              }
            }}
          >
            <Cloud className="size-3.5 text-primary" aria-hidden="true" />
            Sync Sheets ({syncState.syncedCount})
          </Button>
        }
      />
      <section
        aria-label="Choose a report"
        className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs"
      >
        {/* 6 Clean Report Selector Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SOC_REPORTS.map((rep) => {
            const Icon = rep.icon;
            const active = selectedKey === rep.id;
            return (
              <button
                key={rep.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedKey(rep.id)}
                className={`rounded-xl border p-3.5 text-left transition-all ${
                  active
                    ? "border-primary bg-primary/8 ring-1 ring-primary/40 shadow-xs"
                    : "border-border/80 bg-background hover:border-primary/40"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon className="size-4 text-primary" aria-hidden="true" />
                  <span className="text-xs font-bold text-foreground">{rep.label}</span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">{rep.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Date Filters & Export Toolbar + Live Preview */}
      <section className="rounded-xl border border-border/80 bg-card p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              aria-label="Report start date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-8 w-36 text-xs"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <Input
              type="date"
              aria-label="Report end date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-8 w-36 text-xs"
            />
            <Badge variant="outline" className="font-mono text-[10px]">
              {generatedReport.records.length} Rows
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                downloadPdfFile(`${slug}-${startDate}.pdf`, exportReportToPdf(generatedReport));
                logExportAudit(generatedReport.title, "PDF", generatedReport.records.length);
                toast.success("Downloaded PDF report");
              }}
            >
              <Download className="size-3.5" aria-hidden="true" />
              Export PDF
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                downloadExcelFile(
                  `${slug}-${startDate}.xlsx`,
                  exportReportToExcel(generatedReport),
                );
                logExportAudit(generatedReport.title, "XLSX", generatedReport.records.length);
                toast.success("Downloaded Excel report");
              }}
            >
              <FileSpreadsheet
                className="size-3.5 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              Export Excel
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                downloadCsvFile(`${slug}-${startDate}.csv`, exportReportToCsv(generatedReport));
                logExportAudit(generatedReport.title, "CSV", generatedReport.records.length);
                toast.success("Downloaded CSV report");
              }}
            >
              <FileText className="size-3.5" aria-hidden="true" />
              Export CSV
            </Button>
          </div>
        </div>

        {/* Summary Strip */}
        <StatRow
          label="Report figures"
          stats={generatedReport.summaryMetrics.slice(0, 4).map((m, i) => ({
            label: m.label,
            value: m.value,
            icon: FIGURE_ICONS[i]!,
            details: () => ({
              columns: generatedReport.columns.map((c) => c.label),
              rows: generatedReport.records.map((r) =>
                generatedReport.columns.map((c) => String(r[c.key] ?? "")),
              ),
            }),
            tone: "navy",
          }))}
        />

        <div className="grid gap-5 lg:grid-cols-2">
          <ChartPanel title="In and out by hour" note="Vehicles, on the dates chosen">
            <ColumnChart
              labelTitle="Hour"
              data={byHour}
              series={[
                { key: "in", name: "In" },
                { key: "out", name: "Out" },
              ]}
            />
          </ChartPanel>
          <ChartPanel title="In and out by day" note="Vehicles, up to the last 31 days chosen">
            <ColumnChart
              labelTitle="Day"
              data={byDay}
              series={[
                { key: "in", name: "In" },
                { key: "out", name: "Out" },
              ]}
            />
          </ChartPanel>
          <ChartPanel title="Visitors by site" note="Checked in on the dates chosen">
            <BarList
              empty="No visitor checked in."
              items={countNames(
                visitors
                  .filter(
                    (v) =>
                      inSelectedDateRange(v.checkInAt) &&
                      (!selectedFacility || v.facilityId === selectedFacility.id),
                  )
                  .map((v) => facilities.find((f) => f.id === v.facilityId)?.name ?? "No location"),
              )}
            />
          </ChartPanel>
          <ChartPanel title="Incidents by kind" note="Raised on the dates chosen">
            <BarList
              empty="No incidents."
              items={countNames(
                incidents.filter((i) => inSelectedDateRange(i.timestamp)).map((i) => i.category),
              ).slice(0, 6)}
            />
          </ChartPanel>
        </div>

        {/* Data Preview Table */}
        <div className="max-h-[32rem] overflow-auto rounded-lg border border-border/70">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead className={opsTableHead}>
              <tr>
                {generatedReport.columns.slice(0, 8).map((col) => (
                  <th key={col.key} className="px-3 py-2.5">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {generatedReport.records.length > 0 ? (
                generatedReport.records.slice(0, 25).map((r, idx) => (
                  <tr key={idx} className="hover:bg-muted/30">
                    {generatedReport.columns.slice(0, 8).map((col) => (
                      <td key={col.key} className="px-3 py-2 font-mono text-[11px] text-foreground">
                        {String(r[col.key] ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={Math.max(1, generatedReport.columns.slice(0, 8).length)}
                    className="py-10 text-center text-xs text-muted-foreground"
                  >
                    No records match the selected date window.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 18 Enterprise Intelligence Reports (Section 31) */}
      <section
        aria-label="Enterprise Intelligence Reports Suite"
        className="rounded-xl border border-border/80 bg-card p-5 shadow-2xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-foreground">18 more reports</h2>
            <p className="text-xs text-muted-foreground">
              Timezone-accurate ({enterpriseReport.timeZone}) · Audited exports ·{" "}
              {enterpriseReport.piiMasked ? "PII masked for role" : "Full authorized access"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {["ALL", "Vehicles", "Visitors", "Security & Ops", "Infrastructure"].map((cat) => (
              <Button
                key={cat}
                type="button"
                size="sm"
                variant={enterpriseCategory === cat ? "default" : "outline"}
                className="h-7 px-2.5 text-[11px]"
                onClick={() => setEnterpriseCategory(cat)}
              >
                {cat}
              </Button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {visibleCatalog.map((item) => {
            const active = selectedEnterpriseId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedEnterpriseId(item.id)}
                className={`rounded-lg border p-2.5 text-left transition-colors ${
                  active
                    ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                    : "border-border/70 bg-background hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">{item.title}</span>
                  <Badge variant="secondary" className="text-[9px]">
                    {item.category}
                  </Badge>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">{item.description}</p>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={plateFilter}
              onChange={(e) => setPlateFilter(e.target.value)}
              placeholder="Optional vehicle plate filter..."
              className="h-8 w-52 font-mono text-xs"
            />
            <Badge variant="outline" className="font-mono text-[10px]">
              {enterpriseReport.rows.length} Rows
            </Badge>
            {enterpriseReport.piiMasked && (
              <Badge variant="secondary" className="text-[10px]">
                PII Masked
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                downloadPdfFile(
                  `${entSlug}-${startDate}.pdf`,
                  exportReportToPdf(enterpriseAsGeneratedReport),
                );
                logExportAudit(enterpriseReport.title, "PDF", enterpriseReport.rows.length);
                toast.success(`Exported ${enterpriseReport.title} (PDF)`);
              }}
            >
              <Download className="size-3.5" aria-hidden="true" />
              Download Enterprise PDF
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                downloadExcelFile(
                  `${entSlug}-${startDate}.xlsx`,
                  exportReportToExcel(enterpriseAsGeneratedReport),
                );
                logExportAudit(enterpriseReport.title, "XLSX", enterpriseReport.rows.length);
                toast.success(`Exported ${enterpriseReport.title} (Excel)`);
              }}
            >
              <FileSpreadsheet
                className="size-3.5 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
              Download Enterprise Excel
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => {
                downloadCsvFile(
                  `${entSlug}-${startDate}.csv`,
                  exportReportToCsv(enterpriseAsGeneratedReport),
                );
                logExportAudit(enterpriseReport.title, "CSV", enterpriseReport.rows.length);
                toast.success(`Exported ${enterpriseReport.title} (CSV)`);
              }}
            >
              <FileText className="size-3.5" aria-hidden="true" />
              Download Enterprise CSV
            </Button>
          </div>
        </div>

        <StatRow
          label="Figures of this report"
          stats={Object.entries(enterpriseReport.summary).map(([label, value]) => ({
            label,
            value,
            details: () => ({
              columns: enterpriseAsGeneratedReport.columns.map((c) => c.label),
              rows: enterpriseAsGeneratedReport.records.map((r) =>
                enterpriseAsGeneratedReport.columns.map((c) => String(r[c.key] ?? "")),
              ),
            }),
          }))}
        />

        <div className="overflow-x-auto rounded-lg border border-border/70">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead className={opsTableHead}>
              <tr>
                {enterpriseReport.headers.map((h) => (
                  <th key={h} className="px-3 py-2">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {enterpriseReport.rows.length > 0 ? (
                enterpriseReport.rows.slice(0, 25).map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-muted/30">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 font-mono text-[11px] text-foreground">
                        {String(cell ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={Math.max(1, enterpriseReport.headers.length)}
                    className="py-8 text-center text-xs text-muted-foreground"
                  >
                    No records found in {startDate} – {endDate} for {enterpriseReport.title}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
