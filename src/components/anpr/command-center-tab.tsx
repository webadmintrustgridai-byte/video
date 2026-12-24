import { Camera, CheckCircle2, MapPinned, Play } from "lucide-react";
import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "@/components/ui/button";
import { countOpenByCategory, rankCameraActivity, SEVERITY_RANK } from "@/lib/anpr/activity-engine";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import type { HourlyMovement, VehicleCounts } from "@/lib/anpr/gate-counts";
import type { LocationSummary } from "@/lib/anpr/location-summary";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import type { CameraRecord } from "@/lib/anpr/types";
import { DemoDataBar } from "./demo-data-bar";
import { IndiaMap, type MapSite } from "./india-map";
import { SeverityBadge } from "./severity-badge";

export interface DeviceCount {
  online: number;
  total: number;
}

const panel = "rounded-lg border border-border bg-card";
const time = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

export function CommandCenterTab({
  locationName,
  counts,
  devices,
  hourly,
  cameras,
  incidents,
  detections,
  locations,
  people,
  visitorsInside,
  title = "Command Center",
  mapSites,
  selectedLocationId,
  unassignedCameraCount,
  onWatchCamera,
  onOpenIncidents,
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
  /** Empty when a single location is selected, since there is nothing to compare. */
  locations: LocationSummary[];
  /** Null when no zone has a recent count. */
  people: number | null;
  /** Null hides visitors. */
  visitorsInside: number | null;
  title?: string;
  mapSites: MapSite[];
  selectedLocationId: string | null;
  unassignedCameraCount: number;
  onWatchCamera: (camera: CameraRecord) => void;
  onOpenIncidents: () => void;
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
  const hasMovements = hourly.some((h) => h.checkIns + h.checkOuts > 0);
  const maxCategory = Math.max(1, ...categories.map((c) => c.count));

  const kpis: Array<{ label: string; value: string; note: string; alert?: boolean }> = [
    { label: "Vehicle movements", value: String(counts.totalMovements), note: "in and out, today" },
    { label: "Checked in", value: String(counts.checkIns), note: "today" },
    { label: "Checked out", value: String(counts.checkOuts), note: "today" },
    { label: "Inside now", value: String(counts.inside), note: "includes earlier days" },
    { label: "People", value: people === null ? "–" : String(people), note: "in counted zones" },
    ...(visitorsInside === null
      ? []
      : [{ label: "Visitors", value: String(visitorsInside), note: "inside now" }]),
    {
      label: "Blocked attempts",
      value: String(counts.blockedAttempts),
      note: "not counted as entries",
      alert: counts.blockedAttempts > 0,
    },
    {
      label: "Rejected reads",
      value: String(counts.unauthorizedAttempts),
      note: "by an officer, today",
      alert: counts.unauthorizedAttempts > 0,
    },
    {
      label: "Devices online",
      value: `${devices.online}/${devices.total}`,
      note: "cameras and sensors",
      alert: devices.online < devices.total,
    },
    {
      label: "Open alerts",
      value: String(openIncidents.length),
      note: `${openIncidents.filter((i) => i.severity === "Critical").length} critical`,
      alert: openIncidents.length > 0,
    },
  ];

  return (
    <div className="space-y-5" aria-label="Command Center">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{locationName}</p>
        </div>
        {unassignedCameraCount > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={onOpenLocations}>
            <MapPinned className="size-4" aria-hidden="true" />
            {unassignedCameraCount} camera{unassignedCameraCount === 1 ? " has" : "s have"} no
            location
          </Button>
        )}
      </div>

      <DemoDataBar onlyWhenOn />

      <section
        aria-label="Key figures"
        className={`${panel} grid grid-cols-2 gap-px overflow-hidden bg-border sm:grid-cols-5`}
      >
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">{kpi.label}</p>
            <p
              className={`mt-1 text-3xl font-semibold tabular-nums ${
                kpi.alert ? "text-orange-700 dark:text-orange-300" : "text-foreground"
              }`}
            >
              {kpi.value}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">{kpi.note}</p>
          </div>
        ))}
      </section>

      {mapSites.length > 0 && (
        <section aria-label="Sites map" className={`${panel} p-4`}>
          <h2 className="mb-3 text-base font-semibold">Sites across India</h2>
          <IndiaMap sites={mapSites} selectedId={selectedLocationId} onSelect={onSelectLocation} />
        </section>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <section aria-label="Feeds needing attention" className={`${panel} p-4`}>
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

        <section aria-label="Open alerts" className={`${panel} flex flex-col p-4`}>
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

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <section aria-label="Vehicle movements by hour" className={`${panel} p-4`}>
          <h2 className="text-base font-semibold">Vehicle movements by hour, today</h2>
          {hasMovements ? (
            <>
              <div className="mt-3 h-64" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourly} barGap={2} margin={{ left: -20, right: 8 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis
                      dataKey="hour"
                      tickLine={false}
                      axisLine={false}
                      minTickGap={16}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                      contentStyle={{
                        background: "var(--popover)",
                        border: "1px solid var(--border)",
                        borderRadius: 6,
                        color: "var(--popover-foreground)",
                        fontSize: 12,
                      }}
                      itemStyle={{ color: "var(--popover-foreground)" }}
                    />
                    <Legend
                      verticalAlign="top"
                      align="right"
                      iconType="square"
                      iconSize={10}
                      formatter={(label: string) => (
                        <span className="text-xs text-foreground">{label}</span>
                      )}
                    />
                    <Bar
                      dataKey="checkIns"
                      name="Checked in"
                      fill="var(--series-in)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={20}
                    />
                    <Bar
                      dataKey="checkOuts"
                      name="Checked out"
                      fill="var(--series-out)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={20}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <details className="mt-2 text-xs text-muted-foreground">
                <summary className="cursor-pointer">Show as table</summary>
                <table className="mt-2 w-full max-w-sm text-left tabular-nums">
                  <thead>
                    <tr>
                      <th className="py-1 font-medium">Hour</th>
                      <th className="font-medium">Checked in</th>
                      <th className="font-medium">Checked out</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hourly
                      .filter((h) => h.checkIns + h.checkOuts > 0)
                      .map((h) => (
                        <tr key={h.hour} className="border-t border-border">
                          <td className="py-1">{h.hour}</td>
                          <td>{h.checkIns}</td>
                          <td>{h.checkOuts}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </details>
            </>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              No vehicles have entered or left today.
            </p>
          )}
        </section>

        <section aria-label="Open alerts by type" className={`${panel} p-4`}>
          <h2 className="text-base font-semibold">Open alerts by type</h2>
          <ul className="mt-3 space-y-3">
            {categories.slice(0, 7).map((c) => (
              <li key={c.category} title={`${c.category}: ${c.count}`}>
                <div className="flex justify-between text-sm">
                  <span>{c.category}</span>
                  <span className="font-semibold tabular-nums">{c.count}</span>
                </div>
                <div className="mt-1 h-2 rounded-r bg-secondary">
                  <div
                    className="h-full rounded-r bg-[var(--series-in)]"
                    style={{ width: `${(c.count / maxCategory) * 100}%` }}
                  />
                </div>
              </li>
            ))}
            {categories.length === 0 && (
              <li className="text-sm text-muted-foreground">No open alerts.</li>
            )}
          </ul>
        </section>
      </div>

      {locations.length > 0 && (
        <section aria-label="Location comparison" className={`${panel} overflow-x-auto p-4`}>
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
