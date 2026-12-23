import { z } from "zod";

import type { ManufacturingFacility } from "./facility-types";
import {
  SENSOR_TYPES,
  type ReadingSource,
  type SensorEvent,
  type SensorLevel,
  type SensorReading,
  type SensorRecord,
} from "./sensor-types";
import type { EnterpriseIncidentRecord } from "./soc-engine";
import type { CameraRecord } from "./types";

export const SENSOR_OFFLINE_AFTER_MS = 5 * 60_000;
export const MAX_READINGS_PER_SENSOR = 200;

/** Wire format an IoT gateway sends, whether it arrived over MQTT or HTTP. */
export const sensorPayloadSchema = z.object({
  deviceId: z.string().trim().min(1),
  value: z.union([z.number().finite(), z.boolean().transform((v) => (v ? 1 : 0))]),
  recordedAt: z.string().datetime({ offset: true }).optional(),
  battery: z.number().min(0).max(100).nullish(),
});

const LEVEL_RANK: Record<SensorLevel, number> = { normal: 0, warning: 1, critical: 2 };

export function evaluateLevel(
  sensor: Pick<SensorRecord, "warnAt" | "criticalAt">,
  value: number,
): SensorLevel {
  if (sensor.criticalAt !== null && value >= sensor.criticalAt) return "critical";
  if (sensor.warnAt !== null && value >= sensor.warnAt) return "warning";
  return "normal";
}

export function latestReading(readings: SensorReading[], sensorId: string): SensorReading | null {
  let latest: SensorReading | null = null;
  for (const r of readings) {
    if (r.sensorId === sensorId && (!latest || r.recordedAt > latest.recordedAt)) latest = r;
  }
  return latest;
}

export type SensorConnectivity = "online" | "offline" | "never_reported" | "disabled";

/** Test readings never make a sensor look connected; only gateway data counts as a heartbeat. */
export function sensorConnectivity(
  sensor: SensorRecord,
  readings: SensorReading[],
  now = Date.now(),
): SensorConnectivity {
  if (!sensor.enabled) return "disabled";
  const last = latestReading(
    readings.filter((r) => r.source === "gateway"),
    sensor.id,
  );
  if (!last) return "never_reported";
  return now - Date.parse(last.recordedAt) <= SENSOR_OFFLINE_AFTER_MS ? "online" : "offline";
}

export type IngestResult =
  { ok: false; error: string } | { ok: true; reading: SensorReading; event: SensorEvent | null };

/**
 * Validates one payload and decides whether it raises an event. An event fires only when the
 * level rises, so a sensor that stays above its threshold does not raise an alert per reading.
 */
export function ingestReading(
  payload: unknown,
  sensors: SensorRecord[],
  readings: SensorReading[],
  source: ReadingSource,
  now: Date = new Date(),
): IngestResult {
  const parsed = sensorPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid sensor payload" };
  }
  const { deviceId, value, battery } = parsed.data;
  const sensor = sensors.find((s) => s.deviceId.toLowerCase() === deviceId.toLowerCase());
  if (!sensor) return { ok: false, error: `Device ${deviceId} is not registered` };
  if (!sensor.enabled) return { ok: false, error: `Device ${deviceId} is disabled` };

  const recordedAt = new Date(parsed.data.recordedAt ?? now).toISOString();
  const previous = latestReading(readings, sensor.id);
  const level = evaluateLevel(sensor, value);
  const id = `RD-${sensor.id}-${recordedAt}`;
  if (readings.some((r) => r.id === id)) return { ok: false, error: "Duplicate reading ignored" };

  const reading: SensorReading = {
    id,
    sensorId: sensor.id,
    value,
    level,
    recordedAt,
    source,
    battery: battery ?? null,
  };
  // A late reading is kept as history but must not raise an alert about the past.
  const isLate = previous !== null && recordedAt < previous.recordedAt;
  const rose = LEVEL_RANK[level] > LEVEL_RANK[previous?.level ?? "normal"];
  return {
    ok: true,
    reading,
    event:
      level !== "normal" && rose && !isLate
        ? {
            id: `IOT-${sensor.id}-${Date.parse(recordedAt)}`,
            sensorId: sensor.id,
            level,
            value,
            at: recordedAt,
            source,
          }
        : null,
  };
}

export function appendReading(readings: SensorReading[], next: SensorReading): SensorReading[] {
  const own = [next, ...readings.filter((r) => r.sensorId === next.sensorId)]
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .slice(0, MAX_READINGS_PER_SENSOR);
  return [...own, ...readings.filter((r) => r.sensorId !== next.sensorId)];
}

export function formatSensorValue(sensor: SensorRecord, value: number): string {
  const def = SENSOR_TYPES[sensor.type];
  return def.binary ? (value >= 1 ? "Triggered" : "Clear") : `${value} ${def.unit}`;
}

/** Turns sensor events into incidents so they use the existing assign and resolve workflow. */
export function sensorEventsToIncidents(
  events: SensorEvent[],
  sensors: SensorRecord[],
  cameras: CameraRecord[],
  facilities: ManufacturingFacility[],
): EnterpriseIncidentRecord[] {
  return events.flatMap((event) => {
    const sensor = sensors.find((s) => s.id === event.sensorId);
    if (!sensor) return [];
    const def = SENSOR_TYPES[sensor.type];
    const camera = cameras.find((c) => c.cameraId === sensor.cameraId);
    const facility = facilities.find((f) => f.id === sensor.facilityId);
    const test = event.source === "manual_test" ? "[TEST] " : "";
    return [
      {
        id: event.id,
        facilityId: sensor.facilityId,
        classification: "Safety & IoT Incidents" as const,
        category: def.alert,
        severity: event.level === "critical" ? ("Critical" as const) : ("High" as const),
        vehicleNumber: "SITE-WIDE",
        gateId: sensor.cameraId,
        gateName: sensor.name,
        cameraId: sensor.cameraId,
        cameraName: camera?.name ?? "No linked camera",
        location: facility?.name ?? "Unassigned location",
        zone: camera?.zone ?? sensor.name,
        timestamp: event.at,
        assignedUser: "Unassigned",
        status: "Open" as const,
        title: `${test}${def.alert}: ${sensor.name}`,
        description: `${sensor.deviceId} reported ${formatSensorValue(sensor, event.value)}.${
          event.source === "manual_test" ? " Entered by an operator as a test." : ""
        }`,
        sourceKind: "custom" as const,
      },
    ];
  });
}
