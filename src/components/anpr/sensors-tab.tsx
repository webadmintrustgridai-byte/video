import { KeyRound, Plus, RadioTower, Trash2, TriangleAlert, Wifi, WifiOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, YAxis } from "recharts";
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
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useSensors } from "@/lib/anpr/sensor-context";
import {
  formatSensorValue,
  latestReading,
  sensorConnectivity,
  type SensorConnectivity,
} from "@/lib/anpr/sensor-engine";
import {
  SENSOR_TYPES,
  type SensorLevel,
  type SensorReading,
  type SensorRecord,
  type SensorType,
} from "@/lib/anpr/sensor-types";
import { getEnvSupabaseConfig, getSupabaseClient } from "@/lib/anpr/supabase-client";

import { EmptyState, PageHeader, StatRow } from "./ops-ui";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground";

const CONNECTIVITY: Record<SensorConnectivity, { label: string; dot: string }> = {
  online: { label: "Online", dot: "bg-emerald-500" },
  offline: { label: "Offline", dot: "bg-rose-500" },
  never_reported: { label: "No device data yet", dot: "bg-muted-foreground" },
  disabled: { label: "Disabled", dot: "bg-muted-foreground" },
};

const LEVEL_TEXT: Record<SensorLevel, string> = {
  normal: "text-foreground",
  warning: "text-orange-700 dark:text-orange-300",
  critical: "text-rose-700 dark:text-rose-300",
};

export function SensorsTab() {
  const { sensors, readings, removeSensor, submitReading } = useSensors();
  const { selectedFacility, facilities } = useFacilities();
  const { cameras } = useCameraPlatform();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("cameras:manage");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [keyFor, setKeyFor] = useState<SensorRecord | null>(null);
  const visible = selectedFacility
    ? sensors.filter((s) => s.facilityId === selectedFacility.id)
    : sensors;
  const countState = (state: SensorConnectivity) =>
    visible.filter((s) => sensorConnectivity(s, readings) === state).length;
  const overLimit = visible.filter(
    (s) => (latestReading(readings, s.id)?.level ?? "normal") !== "normal",
  ).length;

  const sensorTable = (list: SensorRecord[]) =>
    tableOf(list, [
      ["Sensor", (s) => s.name],
      ["Device", (s) => s.deviceId],
      ["Kind", (s) => s.type.replace(/_/g, " ")],
      ["Site", (s) => facilities.find((f) => f.id === s.facilityId)?.name],
      ["Connection", (s) => CONNECTIVITY[sensorConnectivity(s, readings)].label],
      ["Last reading", (s) => latestReading(readings, s.id)?.value],
      ["Level", (s) => latestReading(readings, s.id)?.level],
      ["Time", (s) => detailTime(latestReading(readings, s.id)?.recordedAt)],
    ]);

  return (
    <div className="space-y-5" aria-label="IoT and Sensors">
      <PageHeader
        title="IoT & Sensors"
        description="A threshold breach raises an incident and highlights the linked camera."
        action={
          canManage && (
            <Button type="button" onClick={() => setIsAddOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              Register sensor
            </Button>
          )
        }
      />

      {!getSupabaseClient() && (
        <p className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          No IoT gateway is connected. You can register sensors and check alerts with test readings;
          live data starts once Supabase and a gateway are configured.
        </p>
      )}

      {visible.length > 0 && (
        <StatRow
          label="Sensor figures"
          stats={[
            {
              label: "Sensors",
              details: () => sensorTable(visible),
              value: visible.length,
              icon: RadioTower,
              tone: "navy",
            },
            {
              label: "Online",
              details: () =>
                sensorTable(visible.filter((s) => sensorConnectivity(s, readings) === "online")),
              value: countState("online"),
              icon: Wifi,
              tone: "success",
            },
            {
              label: "Offline",
              details: () =>
                sensorTable(visible.filter((s) => sensorConnectivity(s, readings) === "offline")),
              value: countState("offline"),
              icon: WifiOff,
              alert: countState("offline") > 0,
            },
            {
              label: "Over a limit",
              details: () =>
                sensorTable(
                  visible.filter(
                    (s) => (latestReading(readings, s.id)?.level ?? "normal") !== "normal",
                  ),
                ),
              value: overLimit,
              note: "last reading",
              icon: TriangleAlert,
              alert: overLimit > 0,
            },
          ]}
        />
      )}
      {visible.length === 0 ? (
        <EmptyState
          icon={RadioTower}
          title="No sensors registered"
          description="Register a device ID and link it to a nearby camera."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {visible.map((sensor) => (
            <SensorCard
              key={sensor.id}
              sensor={sensor}
              readings={readings.filter((r) => r.sensorId === sensor.id)}
              cameraName={cameras.find((c) => c.cameraId === sensor.cameraId)?.name ?? null}
              facilityName={facilities.find((f) => f.id === sensor.facilityId)?.name ?? null}
              canManage={canManage}
              onConnect={getSupabaseClient() ? () => setKeyFor(sensor) : undefined}
              onRemove={() => {
                if (window.confirm(`Remove ${sensor.name} and its reading history?`)) {
                  removeSensor(sensor.id);
                }
              }}
              onTest={(value) => {
                const error = submitReading({ deviceId: sensor.deviceId, value }, "manual_test");
                if (error) toast.error(error);
              }}
            />
          ))}
        </div>
      )}

      <AddSensorDialog open={isAddOpen} onOpenChange={setIsAddOpen} />
      {keyFor && <SensorKeyDialog sensor={keyFor} onClose={() => setKeyFor(null)} />}
    </div>
  );
}

function SensorCard({
  sensor,
  readings,
  cameraName,
  facilityName,
  canManage,
  onConnect,
  onRemove,
  onTest,
}: {
  sensor: SensorRecord;
  readings: SensorReading[];
  cameraName: string | null;
  facilityName: string | null;
  canManage: boolean;
  onConnect?: (() => void) | undefined;
  onRemove: () => void;
  onTest: (value: number) => void;
}) {
  const def = SENSOR_TYPES[sensor.type];
  const last = latestReading(readings, sensor.id);
  const connectivity = CONNECTIVITY[sensorConnectivity(sensor, readings)];
  const history = [...readings].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)).slice(-40);
  const threshold = sensor.criticalAt ?? sensor.warnAt;

  return (
    <article className="flex flex-col rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold">{sensor.name}</h2>
          <p className="truncate text-xs text-muted-foreground">
            {def.label} · {sensor.deviceId}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className={`size-2 rounded-full ${connectivity.dot}`} aria-hidden="true" />
          {connectivity.label}
        </span>
      </div>

      <p
        className={`mt-3 text-2xl font-semibold tabular-nums ${LEVEL_TEXT[last?.level ?? "normal"]}`}
      >
        {last ? formatSensorValue(sensor, last.value) : "No reading"}
      </p>
      <p className="text-xs text-muted-foreground">
        {last
          ? `${last.source === "manual_test" ? "Test reading" : "Device reading"}, ${new Date(last.recordedAt).toLocaleString("en-IN", { hour12: false })}`
          : def.binary
            ? "Alerts when triggered"
            : `Warns at ${sensor.warnAt ?? "–"}, critical at ${sensor.criticalAt ?? "–"} ${def.unit}`}
        {last?.battery != null && ` · battery ${last.battery}%`}
      </p>

      {!def.binary && history.length > 1 && (
        <div className="mt-3 h-20" role="img" aria-label={`Recent readings for ${sensor.name}`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={history}>
              <YAxis hide domain={["auto", (max: number) => Math.max(max, threshold ?? max)]} />
              {threshold !== null && (
                <ReferenceLine y={threshold} stroke="var(--destructive)" strokeDasharray="4 3" />
              )}
              <Tooltip
                labelFormatter={() => ""}
                formatter={(value) => [`${value} ${def.unit}`, def.label]}
                contentStyle={{
                  background: "var(--popover)",
                  border: "1px solid var(--border)",
                  color: "var(--popover-foreground)",
                  fontSize: 12,
                }}
                itemStyle={{ color: "var(--popover-foreground)" }}
              />
              <Line
                dataKey="value"
                stroke="var(--series-in)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        {facilityName ?? "No location"} · {cameraName ? `camera ${cameraName}` : "no linked camera"}
      </p>

      {canManage && (
        <div className="mt-auto flex flex-wrap items-end gap-2 pt-3">
          {def.binary ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => onTest(1)}>
                Test trigger
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => onTest(0)}>
                Test clear
              </Button>
            </>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const raw = new FormData(event.currentTarget).get("value");
                if (raw !== null && raw !== "") onTest(Number(raw));
              }}
            >
              <Input
                name="value"
                type="number"
                step="any"
                required
                aria-label={`Test value for ${sensor.name}`}
                placeholder={def.unit}
                className="h-8 w-24"
              />
              <Button type="submit" variant="outline" size="sm">
                Send test
              </Button>
            </form>
          )}
          {onConnect && (
            <Button type="button" variant="outline" size="sm" onClick={onConnect}>
              <KeyRound className="size-4" aria-hidden="true" />
              Connect
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ml-auto size-8"
            aria-label={`Remove ${sensor.name}`}
            onClick={onRemove}
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
        </div>
      )}
    </article>
  );
}

/** What the technician enters in the sensor or its gateway. The key is shown one time only. */
export function SensorKeyDialog({
  sensor,
  onClose,
}: {
  sensor: SensorRecord;
  onClose: () => void;
}) {
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { url, anonKey } = getEnvSupabaseConfig();
  const details = [
    `POST ${url.replace(/\/+$/, "")}/rest/v1/rpc/send_sensor_reading`,
    "Content-Type: application/json",
    `apikey: ${anonKey}`,
    "",
    JSON.stringify({ device: sensor.deviceId, device_key: key, value: 25 }),
  ].join("\n");

  async function makeKey() {
    setBusy(true);
    setError("");
    const answer = await getSupabaseClient()?.rpc("make_sensor_key", { code: sensor.deviceId });
    setBusy(false);
    if (typeof answer?.data === "string") setKey(answer.data);
    else if (answer?.error?.code === "PGRST202") {
      setError("The database needs an update first. Run docs/database/update-now.sql in Supabase.");
    } else setError(answer?.error?.message ?? "The database did not answer. Try again.");
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Connect {sensor.name}</DialogTitle>
          <DialogDescription>
            {key
              ? "Enter this in the sensor or its gateway. The key is shown only now, so copy it first."
              : "Make a key for this sensor. If it already has a key, the old one stops working."}
          </DialogDescription>
        </DialogHeader>
        {key && (
          <pre className="max-h-64 overflow-auto rounded-md border border-border bg-muted p-3 text-xs break-all whitespace-pre-wrap">
            {details}
          </pre>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {key ? (
          <Button
            type="button"
            onClick={() =>
              void navigator.clipboard.writeText(details).then(
                () => toast.success("Copied"),
                () => toast.error("Could not copy. Select the text and copy it."),
              )
            }
          >
            Copy
          </Button>
        ) : (
          <Button type="button" disabled={busy} onClick={() => void makeKey()}>
            {busy ? "Please wait" : "Make a key"}
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddSensorDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { addSensor } = useSensors();
  const { facilities, selectedFacility } = useFacilities();
  const { cameras } = useCameraPlatform();
  const [type, setType] = useState<SensorType>("temperature");
  const [error, setError] = useState<string | null>(null);
  const def = SENSOR_TYPES[type];

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const limit = (name: string, fallback: number | null) =>
      def.binary ? fallback : text(name) === "" ? null : Number(text(name));
    const warnAt = limit("warnAt", def.warnAt);
    const criticalAt = limit("criticalAt", def.criticalAt);
    if (warnAt === null && criticalAt === null) {
      setError("Set at least one threshold");
      return;
    }
    if (warnAt !== null && criticalAt !== null && warnAt >= criticalAt) {
      setError("The warning threshold must be below the critical threshold");
      return;
    }
    const problem = addSensor({
      deviceId: text("deviceId"),
      name: text("name"),
      type,
      facilityId: text("facilityId"),
      cameraId: text("cameraId"),
      warnAt,
      criticalAt,
      enabled: true,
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
          <DialogTitle>Register sensor</DialogTitle>
          <DialogDescription>
            The device ID must match what the gateway sends. Default thresholds are only a starting
            point.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="sensor-type">Type</Label>
            <select
              id="sensor-type"
              className={selectClass}
              value={type}
              onChange={(e) => setType(e.target.value as SensorType)}
            >
              {Object.entries(SENSOR_TYPES).map(([key, value]) => (
                <option key={key} value={key}>
                  {value.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="sensor-name">Name</Label>
              <Input id="sensor-name" name="name" required placeholder="Server room" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sensor-device">Device ID</Label>
              <Input id="sensor-device" name="deviceId" required placeholder="TEMP-01" />
            </div>
          </div>
          {!def.binary && (
            <div className="grid grid-cols-2 gap-3" key={type}>
              <div className="space-y-1">
                <Label htmlFor="sensor-warn">Warn at ({def.unit})</Label>
                <Input
                  id="sensor-warn"
                  name="warnAt"
                  type="number"
                  step="any"
                  defaultValue={def.warnAt ?? ""}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sensor-critical">Critical at ({def.unit})</Label>
                <Input
                  id="sensor-critical"
                  name="criticalAt"
                  type="number"
                  step="any"
                  defaultValue={def.criticalAt ?? ""}
                />
              </div>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="sensor-facility">Location</Label>
            <select
              id="sensor-facility"
              name="facilityId"
              className={selectClass}
              defaultValue={selectedFacility?.id ?? ""}
            >
              <option value="">Not assigned</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sensor-camera">Nearby camera</Label>
            <select id="sensor-camera" name="cameraId" className={selectClass}>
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
            Register sensor
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
