import { Clock, Gauge, Plus, Trash2, TriangleAlert, Users } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import {
  peopleOnSite,
  WEEKDAYS,
  weekHourMatrix,
  zoneHourMatrix,
  zoneStatuses,
  type CrowdLevel,
  type ZoneStatus,
} from "@/lib/anpr/crowd-engine";
import { detailTime, tableFromData, tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useSettings } from "@/lib/anpr/settings-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { HeatmapGrid } from "./heatmap-grid";
import { ChartHeading } from "./ops-details";
import { opsPanel, opsSelect, opsTime, PageHeader, StatRow } from "./ops-ui";

const LEVEL: Record<CrowdLevel, { label: string; bar: string }> = {
  normal: { label: "Normal", bar: "bg-emerald-500" },
  busy: { label: "Nearly full", bar: "bg-orange-500" },
  over: { label: "Over capacity", bar: "bg-rose-500" },
};
const SOURCE = { demo: "demo", manual: "counted by staff", model: "camera count" } as const;

export function CrowdTab() {
  const { zones: allZones, readings: allReadings, addCount, removeZone } = useSiteOps();
  const { facilities, selectedFacility } = useFacilities();
  const { config } = useSettings();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("cameras:manage");
  const canCount = hasPermission("detections:verify");
  const timeZone = config.timezone || "Asia/Kolkata";
  const [isAddOpen, setIsAddOpen] = useState(false);

  const zones = useMemo(
    () =>
      selectedFacility ? allZones.filter((z) => z.facilityId === selectedFacility.id) : allZones,
    [allZones, selectedFacility],
  );
  const readings = useMemo(() => {
    const ids = new Set(zones.map((z) => z.id));
    return allReadings.filter((r) => ids.has(r.zoneId));
  }, [allReadings, zones]);
  const statuses = useMemo(() => zoneStatuses(zones, readings), [zones, readings]);
  const matrix = useMemo(
    () => zoneHourMatrix(zones, readings, timeZone),
    [zones, readings, timeZone],
  );
  const week = useMemo(() => weekHourMatrix(readings, timeZone), [readings, timeZone]);
  // Across all sites, one row per site stays readable; a chosen site shows its zones.
  const heatRows = selectedFacility
    ? matrix.map((row) => ({ name: row.zone.name, values: row.hours, max: row.zone.capacity }))
    : facilities.flatMap((site) => {
        const own = matrix.filter((row) => row.zone.facilityId === site.id);
        if (own.length === 0) return [];
        return [
          {
            name: site.name,
            max: own.reduce((sum, row) => sum + row.zone.capacity, 0),
            values: Array.from({ length: 24 }, (_, hour) => {
              const counted = own.flatMap((row) => row.hours[hour] ?? []);
              return counted.length ? counted.reduce((a, b) => a + b, 0) : null;
            }),
          },
        ];
      });
  const siteName = (id: string) => facilities.find((f) => f.id === id)?.name ?? "No location";
  const zoneName = (z: { name: string; facilityId: string }) =>
    selectedFacility ? z.name : `${z.name}, ${siteName(z.facilityId)}`;

  const hourly = Array.from({ length: 24 }, (_, hour) => {
    const counted = matrix.flatMap((row) => (row.hours[hour] === null ? [] : [row.hours[hour]!]));
    return {
      hour: `${String(hour).padStart(2, "0")}:00`,
      people: counted.length ? counted.reduce((a, b) => a + b, 0) : null,
    };
  });
  const peak = hourly.reduce((a, b) => ((b.people ?? 0) > (a.people ?? 0) ? b : a));
  const known = statuses.filter((s) => s.count !== null);
  const capacity = known.reduce((sum, s) => sum + s.zone.capacity, 0);
  const people = peopleOnSite(statuses);
  const zoneTable = (list: typeof statuses) =>
    tableOf(list, [
      ["Zone", (s) => s.zone.name],
      ["Site", (s) => siteName(s.zone.facilityId)],
      ["People", (s) => s.count ?? "No recent count"],
      ["Limit", (s) => s.zone.capacity],
      ["Level", (s) => s.level],
      ["Counted", (s) => detailTime(s.latest?.at)],
    ]);

  // The full list is long with many sites; the zones that need action come first.
  const ordered = [...statuses].sort(
    (a, b) => (b.count ?? -1) / b.zone.capacity - (a.count ?? -1) / a.zone.capacity,
  );

  return (
    <div className="space-y-5" aria-label="Crowd Analytics">
      <PageHeader
        title="Crowd Analytics"
        description="People in each zone against its limit. Going over raises an alert."
        action={
          canManage && (
            <Button
              type="button"
              disabled={facilities.length === 0}
              onClick={() => setIsAddOpen(true)}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add zone
            </Button>
          )
        }
      />
      {zones.length === 0 ? (
        <section className={`${opsPanel} py-12 text-center`}>
          <Users className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold">No crowd zones yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            {facilities.length === 0
              ? "Add a location first, then the areas you want to count."
              : "Add an area with its people limit, then enter counts. Automatic counting needs a camera AI service, which is not connected."}
          </p>
        </section>
      ) : (
        <>
          <StatRow
            label="Crowd figures"
            stats={[
              {
                label: "People now",
                details: () => zoneTable(statuses),
                value: known.length ? people : "–",
                note: "in counted zones",
                icon: Users,
                tone: "navy",
              },
              {
                label: "Space used",
                details: () => zoneTable(known),
                value: capacity ? `${Math.round((people / capacity) * 100)}%` : "–",
                note: `limit ${capacity || "–"}`,
                icon: Gauge,
                tone: "info",
              },
              {
                label: "Busiest hour today",
                details: () =>
                  tableOf(hourly, [
                    ["Hour", (h) => h.hour],
                    ["People", (h) => h.people ?? "No count"],
                  ]),
                value: peak.people === null ? "–" : peak.hour,
                note: peak.people === null ? "no counts today" : `${peak.people} people`,
                icon: Clock,
              },
              {
                label: "Zones over limit",
                details: () => zoneTable(statuses.filter((s) => s.level === "over")),
                value: statuses.filter((s) => s.level === "over").length,
                note: `of ${zones.length}`,
                icon: TriangleAlert,
                tone: "success",
                alert: statuses.some((s) => s.level === "over"),
              },
            ]}
          />

          <section aria-label="Zones" className={opsPanel}>
            <h2 className="text-base font-semibold">Zones now</h2>
            {canCount && !selectedFacility && (
              <p className="text-sm text-muted-foreground">
                Choose a location at the top to enter counts.
              </p>
            )}
            <ul className="mt-3 grid gap-x-6 md:grid-cols-2 xl:grid-cols-3">
              {ordered.map((status) => (
                <ZoneRow
                  key={status.zone.id}
                  status={status}
                  name={zoneName(status.zone)}
                  canCount={canCount && selectedFacility !== null}
                  canManage={canManage}
                  onCount={async (count) => {
                    const error = await addCount(status.zone.id, count);
                    if (error) toast.error(error);
                  }}
                  onRemove={async () => {
                    if (window.confirm(`Remove ${status.zone.name} and its counts?`)) {
                      const error = await removeZone(status.zone.id);
                      if (error) toast.error(error);
                    }
                  }}
                />
              ))}
            </ul>
          </section>

          <section aria-label="People by hour" className={opsPanel}>
            <ChartHeading
              title="People by hour, today"
              className="text-base"
              table={() =>
                tableFromData(hourly.map((h) => ({ hour: h.hour, people: h.people ?? "No count" })))
              }
            />
            <div className="mt-3 h-56" role="img" aria-label="Line chart of people by hour today">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={hourly} margin={{ left: -16, right: 12, top: 6 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis
                    dataKey="hour"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={20}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--popover)",
                      border: "1px solid var(--border)",
                      borderRadius: 6,
                      color: "var(--popover-foreground)",
                      fontSize: 12,
                    }}
                    itemStyle={{ color: "var(--popover-foreground)" }}
                  />
                  <Line
                    dataKey="people"
                    name="People"
                    stroke="var(--series-in)"
                    strokeWidth={2}
                    dot={{ r: 2.5, fill: "var(--series-in)" }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section aria-label="Zone heatmap" className={opsPanel}>
            <h2 className="text-base font-semibold">
              {selectedFacility ? "Zone" : "Site"} heatmap, today
            </h2>
            <p className="mb-3 text-sm text-muted-foreground">
              Highest count each hour. Full colour means the people limit is reached.
            </p>
            <HeatmapGrid
              label={`Highest count by ${selectedFacility ? "zone" : "site"} and hour today`}
              unit="people"
              rows={heatRows}
            />
          </section>

          <section aria-label="Weekly heatmap" className={opsPanel}>
            <h2 className="text-base font-semibold">Usual week</h2>
            <p className="mb-3 text-sm text-muted-foreground">Average people, by day and hour.</p>
            <HeatmapGrid
              label="Average people by weekday and hour"
              unit="people"
              rows={WEEKDAYS.map((name, i) => ({ name, values: week[i]! }))}
            />
          </section>
        </>
      )}

      <AddZoneDialog open={isAddOpen} onOpenChange={setIsAddOpen} />
    </div>
  );
}

function ZoneRow({
  status: { zone, latest, count, level },
  name,
  canCount,
  canManage,
  onCount,
  onRemove,
}: {
  status: ZoneStatus;
  name: string;
  canCount: boolean;
  canManage: boolean;
  onCount: (count: number) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const style = LEVEL[level];
  return (
    <li className="border-t border-border py-3">
      <div className="flex items-start justify-between gap-2 text-sm">
        <span className="min-w-0 truncate font-medium" title={name}>
          {name}
        </span>
        <span className="shrink-0 tabular-nums">
          <span className="font-semibold">{count ?? "–"}</span>
          <span className="text-muted-foreground"> / {zone.capacity}</span>
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-sm bg-secondary">
        <div
          className={`h-full ${style.bar}`}
          style={{ width: `${Math.min(100, ((count ?? 0) / zone.capacity) * 100)}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {count === null ? "No recent count" : style.label}
        {latest && ` · ${SOURCE[latest.source]}, ${opsTime(latest.at)}`}
      </p>
      {canCount && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const raw = String(new FormData(event.currentTarget).get("count") ?? "");
            if (raw !== "") void onCount(Number(raw));
            event.currentTarget.reset();
          }}
        >
          <Input
            name="count"
            type="number"
            min={0}
            step={1}
            required
            aria-label={`People counted in ${name}`}
            placeholder="Count"
            className="h-8 w-20"
          />
          <Button type="submit" variant="outline" size="sm">
            Save count
          </Button>
          {canManage && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ml-auto size-8"
              aria-label={`Remove ${name}`}
              onClick={() => void onRemove()}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          )}
        </form>
      )}
    </li>
  );
}

function AddZoneDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { addZone } = useSiteOps();
  const { facilities, selectedFacility } = useFacilities();
  const { cameras } = useCameraPlatform();
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const problem = await addZone({
      name: text("name"),
      facilityId: text("facilityId"),
      cameraId: text("cameraId"),
      capacity: Number(text("capacity")),
    });
    setError(problem);
    if (!problem) onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add zone</DialogTitle>
          <DialogDescription>
            An area with a limit on how many people may be there.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="zone-name">Zone name</Label>
            <Input id="zone-name" name="name" required placeholder="Canteen" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="zone-capacity">People limit</Label>
            <Input id="zone-capacity" name="capacity" type="number" min={1} step={1} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="zone-site">Location</Label>
            <select
              id="zone-site"
              name="facilityId"
              required
              className={opsSelect}
              defaultValue={selectedFacility?.id ?? facilities[0]?.id ?? ""}
            >
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="zone-camera">Camera watching it</Label>
            <select id="zone-camera" name="cameraId" className={opsSelect}>
              <option value="">None</option>
              {cameras.map((c) => (
                <option key={c.id} value={c.cameraId}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full">
            Add zone
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
