import { Car, Clock, Hourglass, Timer } from "lucide-react";
import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatDurationHoursMins } from "@/lib/anpr/analytics-engine";
import type { HeatmapIntensityLevel } from "@/lib/anpr/analytics-types";
import { movementTable, tableOf } from "@/lib/anpr/detail-table";
import type { VehicleMovementRecord } from "@/lib/anpr/registry-types";
import { computeTurnaround, TURNAROUND_DAYS, type TurnaroundGroup } from "@/lib/anpr/turnaround";

import { ChartHeading } from "./ops-details";
import { EmptyState, StatRow } from "./ops-ui";

const card = "min-w-0 rounded-xl border border-border/80 bg-card p-4 shadow-2xs";
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const hourText = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
const tooltip = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--border)",
  borderRadius: "0.625rem",
  color: "var(--popover-foreground)",
  fontSize: "11px",
};
const minutesText = (value: unknown) => [formatDurationHoursMins(Number(value)), "Turnaround"];

const groupTable = (heading: string, groups: TurnaroundGroup[]) =>
  tableOf(groups, [
    [heading, (g) => g.name],
    ["Average minutes", (g) => g.minutes],
    ["Vehicles", (g) => g.vehicles],
  ]);

/** Turnaround time (TAT): how long vehicles take from the entry to the exit. */
export function TurnaroundPanel({
  visits,
  timeZone,
  heatClasses,
}: {
  visits: readonly VehicleMovementRecord[];
  timeZone: string;
  heatClasses: Record<HeatmapIntensityLevel, string>;
}) {
  const data = useMemo(() => computeTurnaround(visits, timeZone), [visits, timeZone]);
  const { finished } = data;

  if (finished.length === 0) {
    return (
      <EmptyState
        icon={Timer}
        title="No finished visits yet"
        description="The turnaround time shows here after a vehicle has come in and gone out."
      />
    );
  }

  const table = () => movementTable(finished);
  return (
    <section className="space-y-5" aria-label="Turnaround time">
      <p className="text-sm text-muted-foreground">
        Turnaround time (TAT) is the time from entry to exit. Vehicles still inside are not counted.
      </p>
      <StatRow
        label="Turnaround figures"
        stats={[
          {
            label: "Average TAT",
            details: table,
            value: formatDurationHoursMins(data.average),
            icon: Timer,
            tone: "navy",
          },
          {
            label: "Middle TAT",
            details: table,
            value: formatDurationHoursMins(data.middle),
            note: "half were faster",
            icon: Clock,
            tone: "info",
          },
          {
            label: "Longest TAT",
            details: table,
            value: formatDurationHoursMins(data.longest),
            note: `shortest ${formatDurationHoursMins(data.shortest)}`,
            icon: Hourglass,
            tone: "navy",
          },
          {
            label: "Finished visits",
            details: table,
            value: finished.length,
            icon: Car,
            tone: "success",
          },
        ]}
      />

      <article className={card}>
        <ChartHeading
          title="Average TAT by day, in minutes"
          table={() => groupTable("Day", data.byDate)}
        />
        <div className="h-64 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.byDate}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="var(--muted-foreground)" />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 10 }}
                stroke="var(--muted-foreground)"
              />
              <Tooltip contentStyle={tooltip} formatter={minutesText} />
              <Line dataKey="minutes" stroke="var(--series-in)" strokeWidth={2} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </article>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {(
          [
            ["Average TAT by gate, in minutes", "Gate", data.byGate],
            ["Average TAT by vehicle, in minutes", "Vehicle", data.byKind],
          ] as const
        ).map(([title, heading, groups]) => (
          <article key={title} className={card}>
            <ChartHeading title={title} table={() => groupTable(heading, groups)} />
            <div className="w-full min-w-0" style={{ height: Math.max(160, groups.length * 44) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={groups} layout="vertical" margin={{ right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fontSize: 10 }}
                    stroke="var(--muted-foreground)"
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    tick={{ fontSize: 11 }}
                    stroke="var(--muted-foreground)"
                  />
                  <Tooltip contentStyle={tooltip} formatter={minutesText} />
                  <Bar
                    dataKey="minutes"
                    fill="var(--series-in)"
                    radius={[0, 4, 4, 0]}
                    barSize={18}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>
        ))}
      </div>

      <article className={card}>
        <ChartHeading
          title="TAT heatmap: day and hour of entry"
          table={() => ({
            columns: ["Hour", ...TURNAROUND_DAYS],
            rows: HOURS.map((hour) => [
              hourText(hour),
              ...TURNAROUND_DAYS.map((day) => data.heat.get(`${day}::${hour}`)?.minutes ?? ""),
            ]),
          })}
        />
        <p className="mb-3 text-xs text-muted-foreground">
          Average minutes. A darker box means a longer time. An empty box means no finished visit.
        </p>
        <div className="space-y-1">
          <div className="grid grid-cols-[42px_repeat(7,minmax(0,1fr))] gap-1 text-center text-[11px] font-semibold text-muted-foreground">
            <span className="text-left">Hour</span>
            {TURNAROUND_DAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          {HOURS.map((hour) => (
            <div
              key={hour}
              className="grid grid-cols-[42px_repeat(7,minmax(0,1fr))] items-center gap-1"
            >
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {hourText(hour)}
              </span>
              {TURNAROUND_DAYS.map((day) => {
                const cell = data.heat.get(`${day}::${hour}`);
                return (
                  <div
                    key={day}
                    title={
                      cell
                        ? `${day} ${hourText(hour)}: ${formatDurationHoursMins(cell.minutes)}, ${cell.vehicles} vehicle${cell.vehicles === 1 ? "" : "s"}`
                        : `${day} ${hourText(hour)}: no finished visit`
                    }
                    className={`flex h-6 items-center justify-center rounded border text-[11px] tabular-nums ${heatClasses[cell?.level ?? 0]}`}
                  >
                    {cell?.minutes}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </article>
    </section>
  );
}
