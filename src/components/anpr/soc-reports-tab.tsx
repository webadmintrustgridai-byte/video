import {
  AlertTriangle,
  Car,
  Cloud,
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
import { useCameraPlatform } from "@/lib/anpr/camera-context";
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
import { googleSheetsSync, useSyncState } from "@/lib/anpr/google-sheets-sync-service";
import { scopePlatformData, type CameraScope } from "@/lib/anpr/location-scope";
import { useRegistry } from "@/lib/anpr/registry-context";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";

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
  const syncState = useSyncState();

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [selectedKey, setSelectedKey] = useState<SocReportKey>("daily_ops");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);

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
          { key: "avgWaitSeconds", label: "Avg Wait (s)", align: "right" },
        ],
        records: gateMetrics.map((g) => ({
          gateCode: g.gateCode,
          name: g.name,
          zone: g.zone,
          status: g.status,
          inCount: g.inCount,
          outCount: g.outCount,
          queueLength: g.queueLength,
          avgWaitSeconds: `${g.avgWaitSeconds}s`,
        })),
        summaryMetrics: [
          { label: "Total Gates", value: gateMetrics.length, detail: "Monitored lanes" },
          {
            label: "Active Queues",
            value: gateMetrics.reduce((acc, g) => acc + g.queueLength, 0),
            detail: "Waiting vehicles",
          },
          {
            label: "Avg SLA%",
            value:
              gateMetrics.length > 0
                ? `${Math.round(gateMetrics.reduce((a, g) => a + g.slaAchievementPercent, 0) / gateMetrics.length)}%`
                : "100%",
            detail: "Target < 60s",
          },
        ],
        totalRecords: gateMetrics.length,
      };
    }

    if (selectedKey === "incident_report") {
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
        records: incidents.map((i) => ({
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
          { label: "Total Incidents", value: incidents.length, detail: "Across all gates" },
          {
            label: "Open",
            value: incidents.filter((i) => i.status === "Open").length,
            detail: "Awaiting action",
          },
          {
            label: "Resolved",
            value: incidents.filter((i) => i.status === "Resolved").length,
            detail: "Completed",
          },
        ],
        totalRecords: incidents.length,
      };
    }

    if (selectedKey === "security_report") {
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
        ...securityAlerts.map((a) => ({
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
          { label: "Security Alerts", value: securityAlerts.length },
          {
            label: "Unacknowledged",
            value: securityAlerts.filter((a) => a.status === "UNACKNOWLEDGED").length,
          },
        ],
        totalRecords: secRows.length,
      };
    }

    if (selectedKey === "video_report") {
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
        records: evidenceList.map((e) => ({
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
          { label: "Total Media", value: evidenceList.length, detail: "Videos & snapshots" },
          {
            label: "Videos",
            value: evidenceList.filter((e) => e.mediaType !== "image").length,
            detail: "Playable clips",
          },
          {
            label: "Synced",
            value: evidenceList.filter((e) => e.syncStatus === "SYNCED").length,
            detail: "Backed up",
          },
        ],
        totalRecords: evidenceList.length,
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

  const slug = selectedConfig.label.toLowerCase().replace(/\s+/g, "-");

  return (
    <div className="space-y-5" aria-label="Reports and Exports Tab">
      <section className="rounded-xl border border-border/80 bg-card p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-foreground">
              Enterprise Operational &amp; Audit Reports
            </h1>
            <p className="text-xs text-muted-foreground">
              Ready-to-use management exports in PDF, Excel (.xlsx), and CSV formats
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={async () => {
              generateComprehensiveDailyReport(startDate, {
                visits,
                detections,
                vehicles,
                alerts: securityAlerts,
                cameras,
              });
              await googleSheetsSync.syncNow();
              toast.success("Synced Daily Report to Apps Script storage");
            }}
          >
            <Cloud className="size-3.5 text-primary" aria-hidden="true" />
            Sync Sheets ({syncState.syncedCount})
          </Button>
        </div>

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
                toast.success("Downloaded CSV report");
              }}
            >
              <FileText className="size-3.5" aria-hidden="true" />
              Export CSV
            </Button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {generatedReport.summaryMetrics.slice(0, 4).map((m) => (
            <div key={m.label} className="rounded-lg border border-border/70 bg-ops-panel/60 p-3">
              <p className="text-[10px] uppercase text-muted-foreground">{m.label}</p>
              <p className="mt-1 font-mono text-lg font-bold text-foreground">{m.value}</p>
            </div>
          ))}
        </div>

        {/* Data Preview Table */}
        <div className="overflow-x-auto rounded-lg border border-border/70">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-ops-panel/70 font-mono text-[10px] uppercase text-muted-foreground">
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
    </div>
  );
}
