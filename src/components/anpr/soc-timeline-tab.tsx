import { History, LogIn, LogOut, Search, TriangleAlert, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  TIMELINE_EVENT_TYPES,
  type TimelineEventType,
  type UnifiedTimelineEvent,
} from "@/lib/anpr/soc-engine";

import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import { PageHeader, StatRow } from "./ops-ui";

const SEVERITY_PILL: Record<UnifiedTimelineEvent["severity"], string> = {
  Critical: "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300",
  High: "border-orange-500/40 bg-orange-500/12 text-orange-700 dark:text-orange-300",
  Medium: "border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  Low: "border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300",
  Info: "border-border/80 bg-ops-panel text-muted-foreground",
};

const eventTable = (events: UnifiedTimelineEvent[]) =>
  tableOf(events, [
    ["Time", (e) => detailTime(e.timestamp)],
    ["Event", (e) => e.eventType],
    ["Vehicle", (e) => e.vehicleNumber],
    ["Gate", (e) => e.gateName],
    ["What happened", (e) => e.title],
    ["Severity", (e) => e.severity],
    ["By", (e) => e.actor],
  ]);

export function SocTimelineTab({
  events,
  initialVehicleFilter = "",
  onSelectVehicle,
  onSelectGateCamera,
}: {
  events: UnifiedTimelineEvent[];
  initialVehicleFilter?: string | undefined;
  onSelectVehicle: (plateNumber: string) => void;
  onSelectGateCamera: (cameraId: string) => void;
}) {
  const [vehicleFilter, setVehicleFilter] = useState(initialVehicleFilter);
  const [gateFilter, setGateFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState<string>("ALL");
  const [eventTypeFilter, setEventTypeFilter] = useState<TimelineEventType | "ALL">("ALL");

  useEffect(() => {
    setVehicleFilter(initialVehicleFilter);
  }, [initialVehicleFilter]);

  const gateOptions = useMemo(
    () => Array.from(new Set(events.map((e) => e.gateName).filter(Boolean))).sort(),
    [events],
  );

  const filtered = useMemo(() => {
    const vQuery = vehicleFilter.trim().toLowerCase();
    return events.filter((ev) => {
      if (vQuery && !ev.vehicleNumber.toLowerCase().includes(vQuery)) return false;
      if (gateFilter !== "ALL" && ev.gateName !== gateFilter) return false;
      if (dateFilter && !ev.timestamp.startsWith(dateFilter)) return false;
      if (severityFilter !== "ALL" && ev.severity !== severityFilter) return false;
      if (eventTypeFilter !== "ALL" && ev.eventType !== eventTypeFilter) return false;
      return true;
    });
  }, [events, vehicleFilter, gateFilter, dateFilter, severityFilter, eventTypeFilter]);
  const kind = (type: TimelineEventType) => filtered.filter((e) => e.eventType === type).length;

  return (
    <div className="space-y-5" aria-label="Chronological Timeline Tab">
      <PageHeader
        title="Event Timeline"
        description="Entries, exits, checks, videos and incidents in the order they happened."
      />
      <StatRow
        label="Timeline figures"
        stats={[
          {
            label: "Events",
            details: () => eventTable(filtered),
            value: filtered.length,
            note: `of ${events.length}`,
            icon: History,
            tone: "navy",
          },
          {
            label: "Entries",
            details: () => eventTable(filtered.filter((e) => e.eventType === "Vehicle Entry")),
            value: kind("Vehicle Entry"),
            icon: LogIn,
            tone: "info",
          },
          {
            label: "Exits",
            details: () => eventTable(filtered.filter((e) => e.eventType === "Vehicle Exit")),
            value: kind("Vehicle Exit"),
            icon: LogOut,
            tone: "success",
          },
          {
            label: "Incidents",
            details: () => eventTable(filtered.filter((e) => e.eventType === "Incident Creation")),
            value: kind("Incident Creation"),
            note: "raised",
            icon: TriangleAlert,
            tone: "warning",
          },
        ]}
      />
      <section className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
        {/* 5 Filter Controls: Vehicle, Gate, Date, Severity, Incident/Event Type */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Filter timeline by vehicle"
              value={vehicleFilter}
              onChange={(e) => setVehicleFilter(e.target.value)}
              placeholder="Filter vehicle plate..."
              className="h-8 pl-8 text-xs font-mono uppercase"
            />
          </div>

          <select
            aria-label="Filter timeline by gate"
            value={gateFilter}
            onChange={(e) => setGateFilter(e.target.value)}
            className="h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
          >
            <option value="ALL">All Gates</option>
            {gateOptions.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <Input
            type="date"
            aria-label="Filter timeline by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="h-8 text-xs"
          />

          <select
            aria-label="Filter timeline by severity"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
          >
            <option value="ALL">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
            <option value="Info">Info</option>
          </select>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Filter timeline by incident type"
              value={eventTypeFilter}
              onChange={(e) => setEventTypeFilter(e.target.value as TimelineEventType | "ALL")}
              className="h-8 flex-1 rounded-md border border-border bg-background px-2.5 text-xs text-foreground"
            >
              <option value="ALL">All Incident &amp; Event Types</option>
              {TIMELINE_EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            {(vehicleFilter ||
              gateFilter !== "ALL" ||
              dateFilter ||
              severityFilter !== "ALL" ||
              eventTypeFilter !== "ALL") && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                aria-label="Reset timeline filters"
                onClick={() => {
                  setVehicleFilter("");
                  setGateFilter("ALL");
                  setDateFilter("");
                  setSeverityFilter("ALL");
                  setEventTypeFilter("ALL");
                }}
              >
                <X className="size-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Audit Log Stream */}
      <section className="rounded-xl border border-border/80 bg-card shadow-2xs overflow-hidden">
        <div className="divide-y divide-border/50 max-h-[680px] overflow-y-auto">
          {filtered.length > 0 ? (
            filtered.slice(0, 120).map((ev) => (
              <article
                key={ev.id}
                className="flex flex-col gap-2 px-5 py-3.5 text-xs transition-colors hover:bg-muted/35 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="font-mono text-[10px] font-semibold">
                      {ev.eventType}
                    </Badge>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase ${SEVERITY_PILL[ev.severity]}`}
                    >
                      {ev.severity}
                    </span>
                    {ev.vehicleNumber &&
                    ev.vehicleNumber !== "SYSTEM" &&
                    ev.vehicleNumber !== "SITE-WIDE" &&
                    ev.vehicleNumber !== "UNSPECIFIED" &&
                    ev.vehicleNumber !== "BARRIER-CTRL" ? (
                      <button
                        type="button"
                        onClick={() => onSelectVehicle(ev.vehicleNumber)}
                        className="font-mono text-xs font-bold text-primary hover:underline"
                      >
                        {ev.vehicleNumber}
                      </button>
                    ) : null}
                    <span className="font-semibold text-foreground">{ev.title}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {ev.details} ·{" "}
                    <button
                      type="button"
                      onClick={() => onSelectGateCamera(ev.cameraId)}
                      className="font-mono text-[10px] text-primary hover:underline"
                    >
                      {ev.gateName}
                    </button>{" "}
                    · Actor: {ev.actor}
                  </p>
                </div>

                <div className="shrink-0 font-mono text-[11px] text-muted-foreground sm:text-right">
                  {new Date(ev.timestamp).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "medium",
                  })}
                </div>
              </article>
            ))
          ) : (
            <div className="py-14 text-center text-xs text-muted-foreground">
              No chronological events match the selected filters.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
