import {
  computeHeatmapLevel,
  getDatePartsInTimezone,
  getVisitMatchedDurationMinutes,
} from "./analytics-engine";
import type { HeatmapIntensityLevel } from "./analytics-types";
import type { VehicleMovementRecord } from "./registry-types";

export const TURNAROUND_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export interface TurnaroundGroup {
  name: string;
  minutes: number;
  vehicles: number;
}

export interface TurnaroundCell {
  minutes: number;
  vehicles: number;
  level: HeatmapIntensityLevel;
}

export interface Turnaround {
  finished: VehicleMovementRecord[];
  average: number;
  /** Half of the vehicles were faster. One very long stay does not move it. */
  middle: number;
  shortest: number;
  longest: number;
  byDate: TurnaroundGroup[];
  byGate: TurnaroundGroup[];
  byKind: TurnaroundGroup[];
  /** Key: `Mon::9`, the day and hour of the entry. */
  heat: Map<string, TurnaroundCell>;
}

const averageOf = (values: number[]) =>
  values.length ? Math.round(values.reduce((sum, n) => sum + n, 0) / values.length) : 0;

/**
 * Turnaround time: from the entry to the exit of one vehicle. Only visits with both times count, so
 * a vehicle that is still inside, or was never seen coming in, does not change the figures.
 */
export function computeTurnaround(
  visits: readonly VehicleMovementRecord[],
  timeZone: string,
): Turnaround {
  const done = visits.flatMap((visit) => {
    const minutes = visit.exitTimestamp ? getVisitMatchedDurationMinutes(visit) : null;
    return minutes === null
      ? []
      : [{ visit, minutes, at: getDatePartsInTimezone(visit.entryTimestamp, timeZone) }];
  });
  const group = (nameOf: (item: (typeof done)[number]) => string): TurnaroundGroup[] => {
    const groups = new Map<string, number[]>();
    for (const item of done) {
      const name = nameOf(item);
      groups.set(name, [...(groups.get(name) ?? []), item.minutes]);
    }
    return [...groups].map(([name, all]) => ({
      name,
      minutes: averageOf(all),
      vehicles: all.length,
    }));
  };
  const slowestFirst = (a: TurnaroundGroup, b: TurnaroundGroup) => b.minutes - a.minutes;

  const sorted = done.map((d) => d.minutes).sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  const cells = group((d) => `${d.at.dayName}::${d.at.hour}`);
  const most = Math.max(0, ...cells.map((c) => c.minutes));

  return {
    finished: done.map((d) => d.visit),
    average: averageOf(sorted),
    middle:
      sorted.length % 2
        ? sorted[half]!
        : averageOf(sorted.length ? [sorted[half - 1]!, sorted[half]!] : []),
    shortest: sorted[0] ?? 0,
    longest: sorted.at(-1) ?? 0,
    byDate: group((d) => d.at.dateStr).sort((a, b) => a.name.localeCompare(b.name)),
    byGate: group((d) => d.visit.entryCameraName || "Not known").sort(slowestFirst),
    byKind: group((d) => d.visit.vehicleType).sort(slowestFirst),
    heat: new Map(
      cells.map(({ name, minutes, vehicles }) => [
        name,
        { minutes, vehicles, level: computeHeatmapLevel(minutes, most) },
      ]),
    ),
  };
}
