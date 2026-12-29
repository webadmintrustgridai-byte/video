import {
  Activity,
  AlertTriangle,
  Camera,
  Car,
  CheckCircle2,
  LogIn,
  LogOut,
  MapPinned,
  Play,
  Radio,
  ShieldAlert,
  ShieldOff,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useMemo } from "react";

import { Button } from "@/components/ui/button";
import { countOpenByCategory, rankCameraActivity, SEVERITY_RANK } from "@/lib/anpr/activity-engine";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import type { ZoneStatus } from "@/lib/anpr/crowd-engine";
import {
  cameraTable,
  detailTime,
  incidentTable,
  movementTable,
  tableOf,
  visitorTable,
  type DetailTable,
} from "@/lib/anpr/detail-table";
import {
  isBlockedAttemptVisit,
  localDayHour,
  vehicleGroups,
  type HourlyMovement,
  type VehicleCounts,
} from "@/lib/anpr/gate-counts";
import type { LocationSummary } from "@/lib/anpr/location-summary";
import type { SecurityAlert, VehicleMovementRecord } from "@/lib/anpr/registry-types";
import { useSettings } from "@/lib/anpr/settings-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import type { CameraHealthMetrics, CameraRecord } from "@/lib/anpr/types";
import { IndiaMap, type MapSite } from "./india-map";
import { BarList, ChartPanel, ColumnChart, ShareBar } from "./ops-charts";
import { ChartHeading } from "./ops-details";
import { KpiCard, opsPanel, PageHeader, type StatItem } from "./ops-ui";
import { SeverityBadge } from "./severity-badge";

export interface DeviceCount {
  online: number;
  total: number;
}

const time = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

const readTable = (reads: DetectionRecord[]) =>
  tableOf(reads, [
    ["Number plate", (d) => d.plateNumber],
    ["Time", (d) => detailTime(d.detectionTimestamp)],
    ["Camera", (d) => d.cameraName],
    ["Sure %", (d) => Math.round(d.confidence)],
  ]);

export function CommandCenterTab({
  locationName,
  counts,
  devices,
  hourly,
  cameras,
  incidents,
  detections,
  visits = [],
  alerts = [],
  zones = [],
  healthById,
  sensorTable,
  locations,
  people,
  visitorsInside,
  visitorsNote,
  visitorsAlert,
  overstayingCount = 0,
  title = "Command Center",
  mapSites,
  selectedLocationId,
  unassignedCameraCount,
  onWatchCamera,
  onOpenIncidents,
  onOpenSafety,
  onOpenVisitors,
  onAcknowledge,
  onSelectLocation,
  onOpenLocations,
}: {
  locationName: string;
  counts: VehicleCounts;
  devices: DeviceCount;
  hourly: HourlyMovement[];
  cameras: CameraRecord[];
  incidents: EnterpriseIncidentRecord[];
  detections: DetectionRecord[];
  /** What is behind the figures, for the details. */
  visits?: VehicleMovementRecord[];
  alerts?: SecurityAlert[];
  zones?: ZoneStatus[];
  healthById?: Record<string, CameraHealthMetrics>;
  sensorTable?: () => DetailTable;
  /** Empty when a single location is selected, since there is nothing to compare. */
  locations: LocationSummary[];
  /** Null when no zone has a recent count. */
  people: number | null;
  /** Null hides visitors. */
  visitorsInside: number | null;
  visitorsNote?: string | undefined;
  visitorsAlert?: boolean | undefined;
  overstayingCount?: number | undefined;
  title?: string;
  mapSites: MapSite[];
  selectedLocationId: string | null;
  unassignedCameraCount: number;
  onWatchCamera: (camera: CameraRecord) => void;
  onOpenIncidents: () => void;
  onOpenSafety?: (() => void) | undefined;
  onOpenVisitors?: (() => void) | undefined;
  onAcknowledge: (incidentId: string) => void;
  onSelectLocation: (facilityId: string) => void;
  onOpenLocations: () => void;
}) {
  const feeds = useMemo(
    () => rankCameraActivity(cameras, incidents, detections),
    [cameras, incidents, detections],
  );
  const quietCameras = cameras.filter((c) => !feeds.some((f) => f.camera.id === c.id));
  const categories = useMemo(() => countOpenByCategory(incidents), [incidents]);
  const openIncidents = useMemo(
    () =>
      incidents
        .filter((i) => i.status !== "Resolved")
        .sort(
          (a, b) =>
            SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] ||
            Date.parse(b.timestamp) - Date.parse(a.timestamp),
        ),
    [incidents],
  );
  const { visitors } = useSiteOps();
  const timeZone = useSettings().config.timezone || "Asia/Kolkata";
  const visitorHours = useMemo(() => {
    const today = localDayHour(new Date().toISOString(), timeZone).day;
    const hours = Array.from({ length: 24 }, (_, hour) => ({
      label: `${String(hour).padStart(2, "0")}:00`,
      in: 0,
      out: 0,
    }));
    const add = (iso: string | null | undefined, way: "in" | "out") => {
      if (!iso) return;
      const at = localDayHour(iso, timeZone);
      if (at.day === today) hours[at.hour]![way] += 1;
    };
    for (const v of visitors) {
      if (selectedLocationId && v.facilityId !== selectedLocationId) continue;
      add(v.checkInAt, "in");
      add(v.checkOutAt, "out");
    }
    return hours;
  }, [visitors, selectedLocationId, timeZone]);

  const siteOf = (id: string) => mapSites.find((s) => s.facility.id === id)?.facility.name ?? "";
  const vehicles = () => vehicleGroups({ visits, detections, timeZone });
  const today = (iso: string | null) =>
    iso !== null &&
    localDayHour(iso, timeZone).day === localDayHour(new Date().toISOString(), timeZone).day;
  const kpis: StatItem[] = [
    {
      label: "Vehicle movements",
      details: () => {
        const { checkedIn, checkedOut } = vehicles();
        return movementTable([...new Set([...checkedIn, ...checkedOut])]);
      },
      value: String(counts.totalMovements),
      note: "in and out, today",
      icon: Activity as LucideIcon,
      tone: "navy",
    },
    {
      label: "Checked in",
      details: () => movementTable(vehicles().checkedIn),
      value: String(counts.checkIns),
      note: "today",
      icon: LogIn as LucideIcon,
      tone: "info",
    },
    {
      label: "Checked out",
      details: () => movementTable(vehicles().checkedOut),
      value: String(counts.checkOuts),
      note: "today",
      icon: LogOut as LucideIcon,
      tone: "success",
    },
    {
      label: "Inside now",
      details: () => movementTable(vehicles().inside),
      value: String(counts.inside),
      note: "includes earlier days",
      icon: Car as LucideIcon,
      tone: "navy",
    },
    {
      label: "People",
      details: () =>
        tableOf(zones, [
          ["Zone", (z) => z.zone.name],
          ["Site", (z) => siteOf(z.zone.facilityId)],
          ["People", (z) => z.count],
          ["Limit", (z) => z.zone.capacity],
          ["Counted", (z) => detailTime(z.latest?.at)],
        ]),
      value: people === null ? "–" : String(people),
      note: "in counted zones",
      icon: Users as LucideIcon,
      tone: "info",
    },
    ...(visitorsInside === null
      ? []
      : [
          {
            label: "Visitors",
            details: () =>
              visitorTable(
                visitors.filter(
                  (v) =>
                    v.status === "inside" &&
                    (!selectedLocationId || v.facilityId === selectedLocationId),
                ),
                siteOf,
              ),
            value: String(visitorsInside),
            note: visitorsNote || "inside now",
            alert: Boolean(visitorsAlert),
            icon: UserCheck as LucideIcon,
            tone: visitorsAlert ? ("critical" as const) : ("success" as const),
            ...(onOpenVisitors ? { onClick: onOpenVisitors } : {}),
          },
        ]),
    {
      label: "Blocked attempts",
      details: () =>
        tableOf(
          [
            ...alerts
              .filter((a) => a.barrierActionTaken === "HELD_CLOSED" && today(a.detectionTimestamp))
              .map((a) => ({
                plate: a.vehicleNumber,
                at: a.detectionTimestamp,
                gate: a.cameraName,
                why: a.reason,
              })),
            ...visits
              .filter((v) => isBlockedAttemptVisit(v) && today(v.exitTimestamp ?? v.entryTimestamp))
              .map((v) => ({
                plate: v.plateNumber,
                at: v.exitTimestamp ?? v.entryTimestamp,
                gate: v.exitCameraName ?? v.entryCameraName,
                why: v.notes,
              })),
          ],
          [
            ["Number plate", (b) => b.plate],
            ["Time", (b) => detailTime(b.at)],
            ["Gate", (b) => b.gate],
            ["Reason", (b) => b.why],
          ],
        ),
      value: String(counts.blockedAttempts),
      note: "not counted as entries",
      alert: counts.blockedAttempts > 0,
      icon: ShieldOff as LucideIcon,
      tone: counts.blockedAttempts > 0 ? "critical" : "default",
    },
    {
      label: "Rejected reads",
      details: () => readTable(vehicles().rejected),
      value: String(counts.unauthorizedAttempts),
      note: "by an officer, today",
      alert: counts.unauthorizedAttempts > 0,
      icon: ShieldAlert as LucideIcon,
      tone: counts.unauthorizedAttempts > 0 ? "warning" : "default",
    },
    {
      label: "Devices online",
      details: () => {
        const cams = cameraTable(cameras, healthById);
        const others = sensorTable?.();
        return {
          columns: ["Kind", "Device", "Name", "Status", "Last seen"],
          rows: [
            ...cams.rows.map((r) => ["Camera", r[0]!, r[1]!, r[4]!, r[7]!]),
            ...(others?.rows ?? []),
          ],
        };
      },
      value: `${devices.online}/${devices.total}`,
      note: "cameras and sensors",
      alert: devices.online < devices.total,
      icon: Radio as LucideIcon,
      tone: devices.online === devices.total ? "success" : "warning",
    },
    {
      label: "Open alerts",
      details: () => incidentTable(openIncidents),
      value: String(openIncidents.length),
      note: `${openIncidents.filter((i) => i.severity === "Critical").length} critical`,
      alert: openIncidents.length > 0,
      icon: AlertTriangle as LucideIcon,
      tone: openIncidents.length > 0 ? "critical" : "success",
      onClick: onOpenIncidents,
    },
  ];

  return (
    <div className="space-y-4" aria-label="Command Center">
      <PageHeader
        title={title}
        description={locationName}
        action={
          unassignedCameraCount > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={onOpenLocations}>
              <MapPinned className="size-4" aria-hidden="true" />
              {unassignedCameraCount} camera{unassignedCameraCount === 1 ? " has" : "s have"} no
              location
            </Button>
          ) : undefined
        }
      />

      {overstayingCount > 0 && onOpenSafety && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/45 bg-red-500/8 px-4 py-3 text-sm"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-red-500/15 text-red-600 dark:text-red-400">
              <AlertTriangle className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="font-semibold text-red-900 dark:text-red-200">
                Safety &amp; Overstay Alert — {overstayingCount} visitor
                {overstayingCount === 1 ? "" : "s"} past scheduled check-out
              </p>
              <p className="text-xs text-red-800/80 dark:text-red-300/80">
                Approved visit duration exceeded. Review active visitor records and assist gate
                check-out.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            className="h-8 shrink-0"
            onClick={onOpenSafety}
          >
            Review Overstays
          </Button>
        </div>
      )}

      <section
        aria-label="Key figures"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5"
      >
        {kpis.map((kpi) => (
          <KpiCard key={kpi.label} stat={kpi} compact />
        ))}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChartPanel title="Vehicle movements by hour" note="Today">
          <ColumnChart
            labelTitle="Hour"
            data={hourly.map((h) => ({ label: h.hour, in: h.checkIns, out: h.checkOuts }))}
            series={[
              { key: "in", name: "Checked in" },
              { key: "out", name: "Checked out" },
            ]}
          />
        </ChartPanel>
        {visitorsInside === null ? null : (
          <ChartPanel title="Visitor movements by hour" note="Today">
            <ColumnChart
              labelTitle="Hour"
              data={visitorHours}
              series={[
                { key: "in", name: "Checked in" },
                { key: "out", name: "Checked out" },
              ]}
            />
          </ChartPanel>
        )}
        {mapSites.length > 1 && (
          <ChartPanel title="Who is inside" note="Now, by site">
            <ColumnChart
              labelTitle="Site"
              data={mapSites.map((s) => ({
                label: s.facility.name.replace(" (Demo)", ""),
                vehicles: s.vehiclesInside,
                visitors: s.visitorsInside ?? 0,
              }))}
              series={[
                { key: "vehicles", name: "Vehicles" },
                ...(visitorsInside === null ? [] : [{ key: "visitors", name: "Visitors" }]),
              ]}
            />
          </ChartPanel>
        )}
        <section aria-label="Open alerts by type" className={opsPanel}>
          <ChartHeading
            title="Open alerts"
            table={() => incidentTable(openIncidents)}
            className="text-base text-foreground"
          />
          <p className="-mt-3 mb-3 text-xs text-muted-foreground">
            How serious, and what they are about
          </p>
          <ShareBar
            empty="No open alerts."
            parts={(
              [
                ["Critical", "critical"],
                ["High", "warning"],
                ["Medium", "info"],
                ["Low", "default"],
              ] as const
            ).map(([label, tone]) => ({
              label,
              tone,
              count: openIncidents.filter((i) => i.severity === label).length,
            }))}
          />
          {categories.length > 0 && (
            <div className="mt-4">
              <BarList
                items={categories.slice(0, 5).map((c) => ({ name: c.category, count: c.count }))}
              />
            </div>
          )}
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <section aria-label="Feeds needing attention" className={opsPanel}>
          <h2 className="text-base font-semibold">Feeds needing attention</h2>
          {feeds.length > 0 ? (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {feeds.slice(0, 4).map(({ camera, topIncident, openCount, confidence }) => (
                <article
                  key={camera.id}
                  className={`overflow-hidden rounded-md border ${
                    topIncident.severity === "Critical" ? "border-rose-500/70" : "border-border"
                  }`}
                >
                  <div className="relative aspect-video bg-secondary">
                    {camera.previewImage ? (
                      <img
                        src={camera.previewImage}
                        alt={`Reference view of ${camera.name}`}
                        className="size-full object-cover"
                      />
                    ) : (
                      <Camera
                        className="absolute inset-0 m-auto size-8 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    {camera.streamType === "simulated" && (
                      <span className="absolute left-2 top-2 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-medium text-white">
                        Simulated feed
                      </span>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      className="absolute bottom-2 right-2"
                      onClick={() => onWatchCamera(camera)}
                    >
                      <Play className="size-3.5" aria-hidden="true" />
                      Watch<span className="sr-only"> {camera.name}</span>
                    </Button>
                  </div>
                  <div className="space-y-1.5 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold leading-snug">{topIncident.title}</p>
                      <SeverityBadge severity={topIncident.severity} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {camera.name} · {time(topIncident.timestamp)}
                      {confidence !== null && ` · plate read ${Math.round(confidence)}% sure`}
                    </p>
                    {openCount > 1 && (
                      <p className="text-xs text-muted-foreground">
                        {openCount - 1} more open on this camera
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-3 flex items-center gap-2 rounded-md bg-secondary/60 p-4 text-sm text-muted-foreground">
              <CheckCircle2 className="size-4 text-emerald-700 dark:text-emerald-400" />
              {cameras.length > 0
                ? "No camera has an open alert."
                : "No cameras are assigned to this location yet."}
            </p>
          )}
          {quietCameras.length > 0 && feeds.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              No open alerts: {quietCameras.map((c) => c.name).join(", ")}
            </p>
          )}
        </section>

        <section aria-label="Open alerts" className={`${opsPanel} flex flex-col`}>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Open alerts</h2>
            <Button type="button" variant="ghost" size="sm" onClick={onOpenIncidents}>
              View all
            </Button>
          </div>
          <ul className="mt-2 divide-y divide-border">
            {openIncidents.slice(0, 6).map((incident) => (
              <li key={incident.id} className="py-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium leading-snug">{incident.title}</p>
                  <SeverityBadge severity={incident.severity} />
                </div>
                <div className="mt-1 flex min-h-8 items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {incident.cameraName} · {time(incident.timestamp)}
                  </span>
                  {incident.status === "Open" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8"
                      onClick={() => onAcknowledge(incident.id)}
                    >
                      Acknowledge
                    </Button>
                  ) : (
                    <span>{incident.assignedUser}</span>
                  )}
                </div>
              </li>
            ))}
            {openIncidents.length === 0 && (
              <li className="py-6 text-sm text-muted-foreground">Nothing needs a response.</li>
            )}
          </ul>
        </section>
      </div>

      {mapSites.length > 0 && (
        <section aria-label="Sites map" className={opsPanel}>
          <h2 className="mb-3 text-base font-semibold">Sites across India</h2>
          <IndiaMap sites={mapSites} selectedId={selectedLocationId} onSelect={onSelectLocation} />
        </section>
      )}

      {locations.length > 0 && (
        <section aria-label="Location comparison" className={`${opsPanel} overflow-x-auto`}>
          <h2 className="text-base font-semibold">Compare locations</h2>
          <LocationTable locations={locations} onSelect={onSelectLocation} />
        </section>
      )}
    </div>
  );
}

export function LocationTable({
  locations,
  onSelect,
}: {
  locations: LocationSummary[];
  onSelect: (facilityId: string) => void;
}) {
  return (
    <table className="mt-2 w-full min-w-[640px] text-left text-sm tabular-nums">
      <thead>
        <tr className="text-xs text-muted-foreground">
          {[
            "Location",
            "Checked in",
            "Checked out",
            "Inside",
            "Blocked",
            "Open alerts",
            "Cameras online",
          ].map((heading, i) => (
            <th key={heading} className={`py-2 font-medium ${i > 0 ? "text-right" : ""}`}>
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {locations.map((row) => (
          <tr key={row.facility.id} className="border-t border-border">
            <td className="py-1">
              <button
                type="button"
                onClick={() => onSelect(row.facility.id)}
                className="min-h-9 text-left font-medium text-primary hover:underline"
              >
                {row.facility.name}
              </button>
              {row.facility.city && (
                <span className="ml-2 text-xs text-muted-foreground">{row.facility.city}</span>
              )}
            </td>
            <td className="text-right">{row.counts.checkIns}</td>
            <td className="text-right">{row.counts.checkOuts}</td>
            <td className="text-right">{row.counts.inside}</td>
            <td className="text-right">{row.counts.blockedAttempts}</td>
            <td className="text-right">{row.openAlerts}</td>
            <td className="text-right">
              {row.cameras.online}/{row.cameras.total}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
