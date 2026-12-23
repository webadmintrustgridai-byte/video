import { localDayHour } from "./gate-counts";
import type { ManufacturingFacility } from "./facility-types";
import type { EnterpriseIncidentRecord } from "./soc-engine";

/** `model` is reserved for a vision service; nothing in the app produces it yet. */
export type CrowdSource = "demo" | "manual" | "model";
export type CrowdLevel = "normal" | "busy" | "over";

export interface CrowdZone {
  id: string;
  facilityId: string;
  name: string;
  cameraId: string;
  /** Most people allowed at once. */
  capacity: number;
  demo?: boolean;
}

export interface CrowdReading {
  id: string;
  zoneId: string;
  count: number;
  at: string;
  source: CrowdSource;
}

export const BUSY_RATIO = 0.8;
/** After this a count says nothing about who is there now. */
export const CROWD_STALE_MS = 2 * 60 * 60_000;

export function crowdLevel(count: number, capacity: number): CrowdLevel {
  if (count > capacity) return "over";
  return count >= capacity * BUSY_RATIO ? "busy" : "normal";
}

export interface ZoneStatus {
  zone: CrowdZone;
  latest: CrowdReading | null;
  /** Null when there is no recent count: unknown is not the same as empty. */
  count: number | null;
  level: CrowdLevel;
}

export function zoneStatuses(
  zones: CrowdZone[],
  readings: CrowdReading[],
  now = Date.now(),
): ZoneStatus[] {
  const latest = new Map<string, CrowdReading>();
  for (const r of readings) {
    const known = latest.get(r.zoneId);
    if (!known || r.at > known.at) latest.set(r.zoneId, r);
  }
  return zones.map((zone) => {
    const last = latest.get(zone.id) ?? null;
    const count = last && now - Date.parse(last.at) <= CROWD_STALE_MS ? last.count : null;
    return { zone, latest: last, count, level: crowdLevel(count ?? 0, zone.capacity) };
  });
}

export const peopleOnSite = (statuses: ZoneStatus[]) =>
  statuses.reduce((sum, s) => sum + (s.count ?? 0), 0);

const mean = (values: number[]) =>
  values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;

/** Busiest count in each hour of today, one row per zone. Null means nothing was counted. */
export function zoneHourMatrix(
  zones: CrowdZone[],
  readings: CrowdReading[],
  timeZone: string,
  now = new Date(),
): Array<{ zone: CrowdZone; hours: Array<number | null> }> {
  const today = localDayHour(now.toISOString(), timeZone).day;
  const rows = new Map(zones.map((z) => [z.id, Array<number | null>(24).fill(null)]));
  for (const r of readings) {
    const row = rows.get(r.zoneId);
    if (!row) continue;
    const { day, hour } = localDayHour(r.at, timeZone);
    if (day === today) row[hour] = Math.max(row[hour] ?? 0, r.count);
  }
  return zones.map((zone) => ({ zone, hours: rows.get(zone.id)! }));
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function weekdayIndex(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** Average people across all zones for each weekday and hour. */
export function weekHourMatrix(
  readings: CrowdReading[],
  timeZone: string,
): Array<Array<number | null>> {
  // Average each zone within the hour first, then add zones, so frequent counting adds no people.
  const slots = new Map<string, Map<string, number[]>>();
  for (const r of readings) {
    const { day, hour } = localDayHour(r.at, timeZone);
    const zones = slots.get(`${day}|${hour}`) ?? new Map<string, number[]>();
    zones.set(r.zoneId, [...(zones.get(r.zoneId) ?? []), r.count]);
    slots.set(`${day}|${hour}`, zones);
  }
  const totals = WEEKDAYS.map(() => Array.from({ length: 24 }, () => [] as number[]));
  for (const [key, zones] of slots) {
    const [day, hour] = key.split("|") as [string, string];
    const people = [...zones.values()].reduce((sum, counts) => sum + (mean(counts) ?? 0), 0);
    totals[weekdayIndex(day)]![Number(hour)]!.push(people);
  }
  return totals.map((row) =>
    row.map((values) => {
      const value = mean(values);
      return value === null ? null : Math.round(value);
    }),
  );
}

export function crowdIncidents(
  zones: CrowdZone[],
  readings: CrowdReading[],
  facilities: ManufacturingFacility[],
  now = Date.now(),
): EnterpriseIncidentRecord[] {
  return zoneStatuses(zones, readings, now).flatMap(({ zone, latest, count, level }) => {
    if (level !== "over" || !latest || count === null) return [];
    // Name the alert after the count that started the overcrowding, so later counts update it.
    const own = readings
      .filter((r) => r.zoneId === zone.id)
      .sort((a, b) => b.at.localeCompare(a.at));
    const ended = own.findIndex((r) => r.count <= zone.capacity);
    const started = own[(ended === -1 ? own.length : ended) - 1] ?? latest;
    const demo = latest.source === "demo" ? "[DEMO] " : "";
    return [
      {
        id: `CROWD-${zone.id}-${Date.parse(started.at)}`,
        facilityId: zone.facilityId,
        classification: "Safety & IoT Incidents" as const,
        category: "Crowd over capacity",
        severity: count >= zone.capacity * 1.2 ? ("Critical" as const) : ("High" as const),
        vehicleNumber: "SITE-WIDE",
        gateId: zone.cameraId,
        gateName: zone.name,
        cameraId: zone.cameraId,
        cameraName: zone.name,
        location: facilities.find((f) => f.id === zone.facilityId)?.name ?? "Unassigned location",
        zone: zone.name,
        timestamp: started.at,
        assignedUser: "Unassigned",
        status: "Open" as const,
        title: `${demo}Crowd over capacity: ${zone.name}`,
        description: `${count} people counted; the limit is ${zone.capacity}.`,
        sourceKind: "custom" as const,
      },
    ];
  });
}

/** Repeatable sample counts: the same week always looks the same. */
export function demoCrowd(
  facilityIds: string[],
  now = new Date(),
): { zones: CrowdZone[]; readings: CrowdReading[] } {
  const templates = [
    { name: "Main entrance", capacity: 60, cameraId: "CAM-01", scale: 0.75 },
    { name: "Canteen", capacity: 120, cameraId: "", scale: 0.85 },
    { name: "Loading bay", capacity: 40, cameraId: "CAM-04", scale: 0.6 },
  ];
  const shape = [
    0.05, 0.05, 0.05, 0.05, 0.08, 0.15, 0.3, 0.55, 0.85, 0.8, 0.7, 0.75, 1, 1.05, 0.8, 0.7, 0.75,
    0.9, 0.7, 0.45, 0.3, 0.2, 0.12, 0.08,
  ];
  const noise = (seed: number) => {
    const x = Math.sin(seed * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };
  const zones = facilityIds.flatMap((facilityId, f) =>
    templates.map((t, i) => ({
      id: `demo-zone-${facilityId}-${i}`,
      facilityId,
      name: t.name,
      // The sample cameras exist once, so only one site can claim each.
      cameraId: f === 0 ? t.cameraId : "",
      capacity: t.capacity,
      demo: true,
    })),
  );
  const readings: CrowdReading[] = [];
  zones.forEach((zone, z) => {
    const t = templates[z % templates.length]!;
    const site = 0.65 + noise(z - (z % 3) + 1) * 0.5;
    for (let h = 7 * 24; h >= 0; h -= 1) {
      const at = new Date(now.getTime() - h * 60 * 60_000);
      // Sample sites are in India, so the daily pattern follows Indian time.
      const local = localDayHour(at.toISOString(), "Asia/Kolkata");
      const weekend = weekdayIndex(local.day) === 6 ? 0.35 : 1;
      const wobble = 0.85 + noise(z * 97 + local.hour * 13 + weekdayIndex(local.day)) * 0.3;
      let count = Math.round(
        zone.capacity * t.scale * shape[local.hour]! * site * weekend * wobble,
      );
      // One zone is always over its limit now, so the alert can be seen at any time of day.
      if (h === 0 && z === 1) count = Math.round(zone.capacity * 1.1);
      readings.push({
        id: `demo-${zone.id}-${at.getTime()}`,
        zoneId: zone.id,
        count,
        at: at.toISOString(),
        source: "demo",
      });
    }
  });
  return { zones, readings };
}
