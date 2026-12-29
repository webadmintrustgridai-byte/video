import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Eye,
  FileVideo2,
  History,
  Plus,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import {
  INCIDENT_CLASSIFICATION,
  type EnterpriseIncidentRecord,
  type IncidentClassificationGroup,
  type IncidentSeverity,
  type IncidentStatus,
} from "@/lib/anpr/soc-engine";
import { incidentTable } from "@/lib/anpr/detail-table";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";

import { BarList, ChartPanel, ColumnChart, countNames, ShareBar } from "./ops-charts";
import { PageHeader, StatRow, type StatTone } from "./ops-ui";

const SEVERITY_BADGE: Record<IncidentSeverity, string> = {
  Critical: "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300",
  High: "border-orange-500/40 bg-orange-500/12 text-orange-700 dark:text-orange-300",
  Medium: "border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  Low: "border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300",
};

const STATUS_BADGE: Record<IncidentStatus, string> = {
  Open: "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  "In Progress": "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  Resolved: "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
};

const SEVERITIES: Array<[IncidentSeverity, StatTone]> = [
  ["Critical", "critical"],
  ["High", "warning"],
  ["Medium", "info"],
  ["Low", "default"],
];

export function SocIncidentsTab({
  incidents,
  onAssignIncident,
  onEscalateIncident,
  onResolveIncident,
  onCreateCustomIncident,
  onSelectVehicle,
  onSelectGateCamera,
  onOpenTimelineForVehicle,
}: {
  incidents: EnterpriseIncidentRecord[];
  onAssignIncident: (id: string, assignee: string) => void;
  onEscalateIncident: (id: string) => void;
  onResolveIncident: (id: string, notes: string) => void;
  onCreateCustomIncident: (input: {
    classification: IncidentClassificationGroup;
    category: string;
    severity: IncidentSeverity;
    vehicleNumber: string;
    cameraId: string;
    description: string;
  }) => void;
  onSelectVehicle: (plateNumber: string, tab?: "overview" | "videos") => void;
  onSelectGateCamera: (cameraId: string) => void;
  onOpenTimelineForVehicle: (plateNumber: string) => void;
}) {
  const { currentUser } = useAuth();
  const { cameras } = useCameraPlatform();
  const { getMediaForVehicle, getMediaForGate } = useVideoEvidence();

  const [severityFilter, setSeverityFilter] = useState<IncidentSeverity | "All">("All");
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | "All">("All");
  const [classificationFilter, setClassificationFilter] = useState<
    IncidentClassificationGroup | "All"
  >("All");
  const [inspectIncident, setInspectIncident] = useState<EnterpriseIncidentRecord | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // Custom Incident Form
  const [newClass, setNewClass] = useState<IncidentClassificationGroup>("Custom Incidents");
  const [newCategory, setNewCategory] = useState<string>("User Defined");
  const [newSeverity, setNewSeverity] = useState<IncidentSeverity>("High");
  const [newPlate, setNewPlate] = useState("");
  const [newCameraId, setNewCameraId] = useState(cameras[0]?.cameraId ?? "CAM-01");
  const [newDesc, setNewDesc] = useState("");

  const stats = useMemo(() => {
    const open = incidents.filter((i) => i.status === "Open").length;
    const critical = incidents.filter(
      (i) => i.severity === "Critical" && i.status !== "Resolved",
    ).length;
    const inProgress = incidents.filter((i) => i.status === "In Progress").length;
    const resolved = incidents.filter((i) => i.status === "Resolved").length;
    return { open, critical, inProgress, resolved };
  }, [incidents]);

  const unresolved = incidents.filter((i) => i.status !== "Resolved");
  /** The last seven days on which something was raised. */
  const days = useMemo(() => {
    const byDay = new Map<string, { label: string; open: number; resolved: number }>();
    for (const i of [...incidents].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
      const label = new Date(i.timestamp).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
      });
      const row = byDay.get(label) ?? { label, open: 0, resolved: 0 };
      if (i.status === "Resolved") row.resolved += 1;
      else row.open += 1;
      byDay.set(label, row);
    }
    return [...byDay.values()].slice(-7);
  }, [incidents]);
  const show = (severity: IncidentSeverity | "All", status: IncidentStatus | "All") => {
    setSeverityFilter(severity);
    setStatusFilter(status);
  };

  const filtered = useMemo(() => {
    return incidents.filter((inc) => {
      if (severityFilter !== "All" && inc.severity !== severityFilter) return false;
      if (statusFilter !== "All" && inc.status !== statusFilter) return false;
      if (classificationFilter !== "All" && inc.classification !== classificationFilter)
        return false;
      return true;
    });
  }, [incidents, severityFilter, statusFilter, classificationFilter]);

  const handleOpenVideos = (inc: EnterpriseIncidentRecord) => {
    if (
      inc.vehicleNumber &&
      inc.vehicleNumber !== "SITE-WIDE" &&
      inc.vehicleNumber !== "BARRIER-CTRL"
    ) {
      onSelectVehicle(inc.vehicleNumber, "videos");
      return;
    }
    onSelectGateCamera(inc.cameraId);
  };

  return (
    <div className="space-y-5" aria-label="Incident Management Tab">
      <PageHeader
        title="Incidents"
        description="Assign, escalate or close each one, and open its video and timeline."
        action={
          <Button type="button" size="sm" onClick={() => setIsCreateOpen(true)}>
            <Plus className="size-4" aria-hidden="true" />
            New Incident
          </Button>
        }
      />
      <StatRow
        label="Incident figures"
        stats={[
          {
            label: "Open",
            details: () => incidentTable(incidents.filter((i) => i.status === "Open")),
            value: stats.open,
            note: "nobody is on it yet",
            icon: AlertTriangle,
            tone: "warning",
            onClick: () => show("All", "Open"),
          },
          {
            label: "Critical",
            details: () => incidentTable(unresolved.filter((i) => i.severity === "Critical")),
            value: stats.critical,
            note: "not resolved",
            icon: ShieldAlert,
            tone: "success",
            alert: stats.critical > 0,
            onClick: () => show("Critical", "All"),
          },
          {
            label: "In progress",
            details: () => incidentTable(incidents.filter((i) => i.status === "In Progress")),
            value: stats.inProgress,
            icon: Clock,
            tone: "info",
            onClick: () => show("All", "In Progress"),
          },
          {
            label: "Resolved",
            details: () => incidentTable(incidents.filter((i) => i.status === "Resolved")),
            value: stats.resolved,
            icon: CheckCircle2,
            tone: "success",
            onClick: () => show("All", "Resolved"),
          },
        ]}
      />
      {incidents.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-3">
          <ChartPanel title="How serious" note="Not resolved yet">
            <ShareBar
              empty="Nothing is open."
              parts={SEVERITIES.map(([label, tone]) => ({
                label,
                tone,
                count: unresolved.filter((i) => i.severity === label).length,
              }))}
            />
          </ChartPanel>
          <ChartPanel title="Open and resolved" note="By the day they were raised">
            <ColumnChart
              stacked
              labelTitle="Day"
              data={days}
              series={[
                { key: "open", name: "Not resolved" },
                { key: "resolved", name: "Resolved" },
              ]}
            />
          </ChartPanel>
          <ChartPanel title="By kind" note="Not resolved yet">
            <BarList
              empty="Nothing is open."
              items={countNames(unresolved.map((i) => i.category)).slice(0, 6)}
            />
          </ChartPanel>
        </div>
      )}

      {/* Filters & Classification Header */}
      <section className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center gap-4">
          {/* Severity Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(["All", "Critical", "High", "Medium", "Low"] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                aria-pressed={severityFilter === sev}
                onClick={() => setSeverityFilter(sev)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  severityFilter === sev
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border/80 bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {sev}
              </button>
            ))}
          </div>

          {/* Status Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(["All", "Open", "In Progress", "Resolved"] as const).map((st) => (
              <button
                key={st}
                type="button"
                aria-pressed={statusFilter === st}
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  statusFilter === st
                    ? "border-foreground bg-foreground text-background"
                    : "border-border/80 bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {st === "All" ? "All Statuses" : st}
              </button>
            ))}
          </div>

          {/* Classification Group */}
          <select
            aria-label="Filter by incident classification"
            value={classificationFilter}
            onChange={(e) =>
              setClassificationFilter(e.target.value as IncidentClassificationGroup | "All")
            }
            className="ml-auto h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
          >
            <option value="All">All Classifications</option>
            {(Object.keys(INCIDENT_CLASSIFICATION) as IncidentClassificationGroup[]).map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Incident Cards Grid */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {filtered.length > 0 ? (
          filtered.map((inc) => (
            <article
              key={inc.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-border/80 bg-card p-4 shadow-2xs transition-all hover:border-primary/40"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-muted-foreground">
                      {inc.id}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {inc.category}
                    </Badge>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${SEVERITY_BADGE[inc.severity]}`}
                    >
                      {inc.severity}
                    </span>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${STATUS_BADGE[inc.status]}`}
                  >
                    {inc.status}
                  </span>
                </div>

                <div>
                  <h2 className="text-sm font-semibold text-foreground">{inc.title}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{inc.description}</p>
                </div>

                <dl className="grid grid-cols-2 gap-2 rounded-lg border border-border/60 bg-ops-panel/60 p-2.5 text-[11px] sm:grid-cols-3">
                  <div>
                    <dt className="text-[10px] text-muted-foreground">Vehicle</dt>
                    <dd>
                      {inc.vehicleNumber &&
                      inc.vehicleNumber !== "SITE-WIDE" &&
                      inc.vehicleNumber !== "BARRIER-CTRL" ? (
                        <button
                          type="button"
                          onClick={() => onSelectVehicle(inc.vehicleNumber, "overview")}
                          className="font-mono font-bold text-primary hover:underline"
                        >
                          {inc.vehicleNumber}
                        </button>
                      ) : (
                        <span className="font-mono text-muted-foreground">{inc.vehicleNumber}</span>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-muted-foreground">Gate / Camera</dt>
                    <dd className="truncate font-medium text-foreground">
                      {inc.gateName} · {inc.cameraId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-muted-foreground">Date &amp; Time</dt>
                    <dd className="font-mono text-[10px] text-foreground">
                      {new Date(inc.timestamp).toLocaleString("en-IN", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </dd>
                  </div>
                  <div className="col-span-2 sm:col-span-3 flex items-center justify-between border-t border-border/50 pt-1.5">
                    <span className="text-[10px] text-muted-foreground">
                      Assigned: <strong className="text-foreground">{inc.assignedUser}</strong>
                    </span>
                    <span className="text-[10px] text-muted-foreground">{inc.classification}</span>
                  </div>
                </dl>
              </div>

              {/* 1-Click Actions */}
              <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2.5 text-[11px]"
                  onClick={() => setInspectIncident(inc)}
                >
                  <Eye className="size-3" aria-hidden="true" />
                  View
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2.5 text-[11px]"
                  onClick={() => setAssigningId(inc.id)}
                >
                  <UserPlus className="size-3" aria-hidden="true" />
                  Assign
                </Button>
                {inc.status !== "Resolved" && inc.severity !== "Critical" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 border-rose-500/40 px-2.5 text-[11px] text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                    onClick={() => onEscalateIncident(inc.id)}
                  >
                    <ArrowUpRight className="size-3" aria-hidden="true" />
                    Escalate
                  </Button>
                )}
                {inc.status !== "Resolved" && (
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 gap-1 px-2.5 text-[11px]"
                    onClick={() => onResolveIncident(inc.id, "Cleared by SOC Duty Officer")}
                  >
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                    Resolve
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ml-auto h-7 gap-1 px-2 text-[11px] text-primary"
                  onClick={() => handleOpenVideos(inc)}
                >
                  <FileVideo2 className="size-3" aria-hidden="true" />
                  Open Videos
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-[11px]"
                  onClick={() => onOpenTimelineForVehicle(inc.vehicleNumber)}
                >
                  <History className="size-3" aria-hidden="true" />
                  Open Timeline
                </Button>
              </div>
            </article>
          ))
        ) : (
          <div className="col-span-full rounded-xl border border-border/80 bg-card py-14 text-center text-xs text-muted-foreground">
            No incidents match the selected filters.
          </div>
        )}
      </section>

      {/* Slide-Over Incident Inspector */}
      <Sheet open={Boolean(inspectIncident)} onOpenChange={(o) => !o && setInspectIncident(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          {inspectIncident && (
            <>
              <SheetHeader className="border-b border-border/70 pb-4">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">
                    {inspectIncident.id}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${SEVERITY_BADGE[inspectIncident.severity]}`}
                  >
                    {inspectIncident.severity}
                  </span>
                </div>
                <SheetTitle>{inspectIncident.title}</SheetTitle>
                <SheetDescription>
                  {inspectIncident.classification} · {inspectIncident.category}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-4 space-y-4 text-xs">
                <p className="rounded-lg border border-border/70 bg-ops-panel/60 p-3 text-foreground">
                  {inspectIncident.description}
                </p>
                <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-card p-3">
                  <div>
                    <dt className="text-[10px] text-muted-foreground">Vehicle</dt>
                    <dd className="font-mono font-bold text-primary">
                      {inspectIncident.vehicleNumber}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-muted-foreground">Gate / Zone</dt>
                    <dd className="font-medium">
                      {inspectIncident.gateName} ({inspectIncident.zone})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-muted-foreground">Assigned To</dt>
                    <dd className="font-medium">{inspectIncident.assignedUser}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-muted-foreground">Status</dt>
                    <dd className="font-semibold">{inspectIncident.status}</dd>
                  </div>
                </dl>
                <div>
                  <h3 className="mb-2 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                    Linked Video &amp; Snapshot Evidence
                  </h3>
                  <div className="space-y-2">
                    {[
                      ...getMediaForVehicle(inspectIncident.vehicleNumber),
                      ...getMediaForGate(inspectIncident.cameraId),
                    ]
                      .slice(0, 4)
                      .map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between rounded-lg border border-border/70 p-2.5"
                        >
                          <div>
                            <p className="font-semibold text-foreground">{m.title}</p>
                            <p className="font-mono text-[10px] text-muted-foreground">
                              {m.mediaType} · {m.dateStr} {m.timeStr}
                            </p>
                          </div>
                          <Badge variant="outline" className="text-[10px]">
                            {m.incidentCategory}
                          </Badge>
                        </div>
                      ))}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => {
                      const target = inspectIncident;
                      setInspectIncident(null);
                      setAssigningId(target.id);
                    }}
                  >
                    Assign
                  </Button>
                  {inspectIncident.status !== "Resolved" &&
                    inspectIncident.severity !== "Critical" && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs text-rose-700 dark:text-rose-300"
                        onClick={() => {
                          onEscalateIncident(inspectIncident.id);
                          setInspectIncident(null);
                        }}
                      >
                        Escalate
                      </Button>
                    )}
                  {inspectIncident.status !== "Resolved" && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => {
                        onResolveIncident(inspectIncident.id, "Resolved via SOC Inspector");
                        setInspectIncident(null);
                      }}
                    >
                      Resolve Incident
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="ml-auto h-7 text-xs text-primary"
                    onClick={() => {
                      const target = inspectIncident;
                      setInspectIncident(null);
                      handleOpenVideos(target);
                    }}
                  >
                    Open Videos
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Assign Incident Modal */}
      <Dialog open={Boolean(assigningId)} onOpenChange={(o) => !o && setAssigningId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Assign Incident</DialogTitle>
            <DialogDescription className="text-xs">
              Assign incident {assigningId} to the current operator.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-border/70 bg-ops-panel/60 px-3 py-2">
            <p className="text-xs font-semibold text-foreground">
              {currentUser?.fullName ?? "Chief Commander Davis"}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Current operator</p>
          </div>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                if (assigningId) {
                  onAssignIncident(assigningId, currentUser?.fullName ?? "Chief Commander Davis");
                }
                setAssigningId(null);
              }}
            >
              Confirm Assignment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Custom / Manual Incident Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Log New Incident</DialogTitle>
            <DialogDescription className="text-xs">
              Create a classified Security, Operational, Compliance, Vehicle, or Custom incident.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px]">Classification</Label>
                <select
                  value={newClass}
                  onChange={(e) => {
                    const cls = e.target.value as IncidentClassificationGroup;
                    setNewClass(cls);
                    setNewCategory(INCIDENT_CLASSIFICATION[cls][0]);
                  }}
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                >
                  {(Object.keys(INCIDENT_CLASSIFICATION) as IncidentClassificationGroup[]).map(
                    (cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ),
                  )}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Category</Label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                >
                  {INCIDENT_CLASSIFICATION[newClass].map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px]">Severity</Label>
                <select
                  value={newSeverity}
                  onChange={(e) => setNewSeverity(e.target.value as IncidentSeverity)}
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                >
                  {(["Critical", "High", "Medium", "Low"] as const).map((sev) => (
                    <option key={sev} value={sev}>
                      {sev}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Gate / Camera</Label>
                <select
                  value={newCameraId}
                  onChange={(e) => setNewCameraId(e.target.value)}
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                >
                  {cameras.map((c) => (
                    <option key={c.cameraId} value={c.cameraId}>
                      {c.cameraId} · {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Vehicle Plate (optional)</Label>
              <Input
                value={newPlate}
                onChange={(e) => setNewPlate(e.target.value)}
                placeholder="e.g. KA 03 MN 9091"
                className="h-8 text-xs font-mono uppercase"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Incident Summary</Label>
              <Input
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Describe event or observation..."
                className="h-8 text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onCreateCustomIncident({
                  classification: newClass,
                  category: newCategory,
                  severity: newSeverity,
                  vehicleNumber: newPlate.trim().toUpperCase() || "SITE-WIDE",
                  cameraId: newCameraId,
                  description: newDesc.trim() || `${newCategory} logged by SOC operator.`,
                });
                setNewPlate("");
                setNewDesc("");
                setIsCreateOpen(false);
              }}
            >
              Create Incident
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
