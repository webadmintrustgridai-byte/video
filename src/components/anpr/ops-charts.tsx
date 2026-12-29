import type { ReactNode } from "react";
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

import { useChartDetails, useChartTable } from "./ops-details";
import { opsPanel, TONE_BAR, type StatTone } from "./ops-ui";

/** Chart colours in their fixed order. The values are in styles.css, for light and dark. */
export const SERIES = [
  "var(--series-in)",
  "var(--series-out)",
  "var(--series-3)",
  "var(--series-4)",
] as const;

const tick = { fill: "var(--muted-foreground)", fontSize: 12 };

/** A titled card for one chart. Pressing the chart shows the numbers behind it. */
export function ChartPanel({
  title,
  note,
  action,
  children,
}: {
  title: string;
  note?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { button, body } = useChartDetails(title, note);
  return (
    <section aria-label={title} className={`${opsPanel} flex min-w-0 flex-col`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {button}
        </div>
      </div>
      {body(children, "mt-3 flex-1")}
    </section>
  );
}

export function NoData({ children = "Nothing to show yet." }: { children?: ReactNode }) {
  return (
    <p className="flex min-h-24 items-center justify-center rounded-lg border border-dashed border-border px-3 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

export interface ChartSeries {
  key: string;
  name: string;
}

/** Upright bars for up to four series, with the same numbers as a table below. */
export function ColumnChart({
  data,
  series,
  labelTitle,
  stacked = false,
}: {
  data: Array<{ label: string } & Record<string, string | number>>;
  series: ChartSeries[];
  /** What each label is, such as "Hour". Heads the first column of the table. */
  labelTitle: string;
  stacked?: boolean;
}) {
  const value = (row: Record<string, string | number>, key: string) => Number(row[key] ?? 0);
  useChartTable(() => ({
    columns: [labelTitle, ...series.map((s) => s.name)],
    rows: data.map((row) => [row.label, ...series.map((s) => value(row, s.key))]),
  }));
  if (!data.some((row) => series.some((s) => value(row, s.key) > 0))) return <NoData />;
  return (
    <>
      <div className="h-56" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={data} barGap={2} margin={{ left: -20, right: 8, top: 4 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={12} tick={tick} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={tick} />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.5 }}
              contentStyle={{
                background: "var(--popover)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                color: "var(--popover-foreground)",
                fontSize: 12,
              }}
              itemStyle={{ color: "var(--popover-foreground)" }}
            />
            {series.length > 1 && (
              <Legend
                verticalAlign="top"
                align="right"
                iconType="square"
                iconSize={10}
                formatter={(label: string) => (
                  <span className="text-xs text-foreground">{label}</span>
                )}
              />
            )}
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.name}
                fill={SERIES[i]!}
                maxBarSize={24}
                isAnimationActive={false}
                {...(stacked
                  ? { stackId: "all", stroke: "var(--card)", strokeWidth: 2 }
                  : { radius: [4, 4, 0, 0] as [number, number, number, number] })}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs text-muted-foreground">
        <summary className="min-h-6 cursor-pointer">Show as a table</summary>
        <table className="mt-1 w-full max-w-md text-left tabular-nums">
          <thead>
            <tr>
              {[labelTitle, ...series.map((s) => s.name)].map((h) => (
                <th key={h} scope="col" className="py-1 pr-3 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.label} className="border-t border-border">
                <td className="py-1 pr-3">{row.label}</td>
                {series.map((s) => (
                  <td key={s.key} className="pr-3">
                    {value(row, s.key)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

export interface BarItem {
  name: string;
  count: number;
  /** With a limit the bar shows how full it is; without one it is compared with the longest. */
  limit?: number | null;
  tone?: StatTone;
}

/** Names with their number and a bar. Every value is written out, so it needs no legend. */
export function BarList({ items, empty }: { items: BarItem[]; empty?: string }) {
  useChartTable(() => {
    const hasLimit = items.some((i) => i.limit);
    return {
      columns: ["Name", "Number", ...(hasLimit ? ["Limit"] : [])],
      rows: items.map((i) => [i.name, i.count, ...(hasLimit ? [i.limit ?? ""] : [])]),
    };
  });
  if (items.length === 0) return <NoData>{empty}</NoData>;
  const most = Math.max(1, ...items.map((i) => i.count));
  return (
    <ul className="space-y-2.5 text-sm">
      {items.map(({ name, count, limit, tone = "info" }) => (
        <li key={name}>
          <div className="flex justify-between gap-3">
            <span className="min-w-0 truncate">{name}</span>
            <span className="shrink-0 font-semibold tabular-nums">
              {count}
              {limit ? (
                <span className="font-normal text-muted-foreground"> of {limit}</span>
              ) : null}
            </span>
          </div>
          <div className="mt-1 h-2 rounded bg-muted" aria-hidden="true">
            <div
              className={`h-2 rounded ${TONE_BAR[limit && count >= limit ? "critical" : tone]}`}
              style={{ width: `${Math.min(100, (count / (limit || most)) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Parts of a whole as one bar, with each part named and counted below it. */
export function ShareBar({
  parts,
  empty,
}: {
  parts: Array<{ label: string; count: number; tone: StatTone }>;
  empty?: string;
}) {
  useChartTable(() => ({
    columns: ["Name", "Number"],
    rows: parts.map((p) => [p.label, p.count]),
  }));
  const shown = parts.filter((p) => p.count > 0);
  if (shown.length === 0) return <NoData>{empty}</NoData>;
  return (
    <>
      <div className="flex h-4 gap-0.5" aria-hidden="true">
        {shown.map((p) => (
          <div
            key={p.label}
            title={`${p.label}: ${p.count}`}
            className={`rounded-sm ${TONE_BAR[p.tone]}`}
            style={{ flexGrow: p.count }}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {shown.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className={`size-2.5 rounded-sm ${TONE_BAR[p.tone]}`} aria-hidden="true" />
            {p.label}: <span className="font-semibold tabular-nums">{p.count}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** How often each name comes, most first. */
export const countNames = (names: string[]): BarItem[] => {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
};
