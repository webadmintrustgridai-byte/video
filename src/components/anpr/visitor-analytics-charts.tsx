import {
  BarChart3,
  Building2,
  ChevronDown,
  ChevronUp,
  Clock,
  ParkingSquare,
  PieChart as PieChartIcon,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "@/components/ui/button";
import { tableFromData, type DetailTable } from "@/lib/anpr/detail-table";
import type { ManufacturingFacility } from "@/lib/anpr/facility-types";
import { localDayHour } from "@/lib/anpr/gate-counts";
import { rulesOf } from "@/lib/anpr/site-rules";
import { visitMs } from "@/lib/anpr/visit-tracking";
import { isOverstaying, type VisitorRecord } from "@/lib/anpr/visitor-engine";

import { useChartDetails } from "./ops-details";
import { opsPanel } from "./ops-ui";

const PURPOSE_COLORS = [
  "var(--series-in)",
  "var(--series-out)",
  "var(--series-3)",
  "var(--series-4)",
  "var(--muted-foreground)",
];
const GENDER_COLORS: Record<string, string> = {
  Female: "var(--series-in)",
  Male: "var(--series-out)",
  Other: "var(--series-3)",
  "Prefer not to say": "var(--muted-foreground)",
};

const TOOLTIP_STYLE = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  color: "var(--popover-foreground)",
  fontSize: 12,
  boxShadow: "0 8px 24px -8px rgba(23,32,51,0.2)",
};

const HOUR_LABEL = (h: number) => {
  if (h === 0) return "12 AM";
  if (h < 12) return `${h} AM`;
  if (h === 12) return "12 PM";
  return `${h - 12} PM`;
};

function ChartCard({
  title,
  table,
  subtitle,
  icon: Icon,
  children,
}: {
  title: string;
  table: () => DetailTable;
  subtitle?: string;
  icon?: typeof BarChart3;
  children: React.ReactNode;
}) {
  const { button, body } = useChartDetails(title, subtitle, table);
  return (
    <article className="flex flex-col rounded-xl border border-border/80 bg-card p-4 shadow-[0_1px_2px_rgba(23,32,51,0.04)]">
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-foreground">{title}</h3>
          {subtitle && <p className="text-[11px] text-muted-foreground">{subtitle}</p>}
        </div>
        {button}
        {Icon && (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/8 text-primary">
            <Icon className="size-3.5" aria-hidden="true" />
          </span>
        )}
      </div>
      {body(children, "flex-1")}
    </article>
  );
}

function NoChartData({ label = "No matching records yet." }: { label?: string }) {
  return (
    <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-border/80 bg-ops-panel/50 px-3 text-center text-xs text-muted-foreground">
      {label}
    </div>
  );
}

type ChartFilter = "all" | "movement" | "occupancy";

/**
 * 8 real-data analytical visualizations driven exclusively by live visitor and facility records.
 */
export function VisitorAnalyticsCharts({
  visitors,
  facilities,
  timeZone,
  now,
}: {
  visitors: VisitorRecord[];
  facilities: ManufacturingFacility[];
  timeZone: string;
  now: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const [tab, setTab] = useState<ChartFilter>("all");

  const asksGender = useMemo(
    () =>
      facilities.some((f) => rulesOf(f).form.gender) ||
      visitors.some((v) => Boolean(v.extra?.gender)),
    [facilities, visitors],
  );

  // 1. Hourly visitor movement (check-in vs check-out across real records)
  const hourlyMovement = useMemo(() => {
    const buckets = new Map<
      number,
      { hour: number; label: string; checkIn: number; checkOut: number }
    >();
    for (let h = 6; h <= 21; h++) {
      buckets.set(h, { hour: h, label: HOUR_LABEL(h), checkIn: 0, checkOut: 0 });
    }
    for (const v of visitors) {
      if (v.checkInAt) {
        const { hour } = localDayHour(v.checkInAt, timeZone);
        const b = buckets.get(hour) ?? { hour, label: HOUR_LABEL(hour), checkIn: 0, checkOut: 0 };
        b.checkIn += 1;
        buckets.set(hour, b);
      }
      if (v.checkOutAt) {
        const { hour } = localDayHour(v.checkOutAt, timeZone);
        const b = buckets.get(hour) ?? { hour, label: HOUR_LABEL(hour), checkIn: 0, checkOut: 0 };
        b.checkOut += 1;
        buckets.set(hour, b);
      }
    }
    return [...buckets.values()].sort((a, b) => a.hour - b.hour);
  }, [visitors, timeZone]);

  // 2. Male & Female occupancy (inside now + total, only when authorized)
  const genderData = useMemo(() => {
    if (!asksGender) return [];
    const map = new Map<string, { name: string; inside: number; total: number }>();
    for (const v of visitors) {
      const g = v.extra?.gender;
      if (!g) continue;
      const cur = map.get(g) ?? { name: g, inside: 0, total: 0 };
      cur.total += 1;
      if (v.status === "inside") cur.inside += 1;
      map.set(g, cur);
    }
    return [...map.values()].sort((a, b) => b.inside - a.inside || b.total - a.total);
  }, [asksGender, visitors]);

  // 3. Department-wise occupancy
  const departmentData = useMemo(() => {
    const map = new Map<string, { name: string; inside: number; total: number }>();
    for (const v of visitors) {
      const dept = v.extra?.department?.trim() || "General";
      const cur = map.get(dept) ?? { name: dept, inside: 0, total: 0 };
      cur.total += 1;
      if (v.status === "inside") cur.inside += 1;
      map.set(dept, cur);
    }
    return [...map.values()].sort((a, b) => b.inside - a.inside || b.total - a.total).slice(0, 7);
  }, [visitors]);

  // 4. Site-wise visitor distribution
  const siteData = useMemo(() => {
    return facilities
      .map((f) => {
        const here = visitors.filter((v) => v.facilityId === f.id);
        const shortName =
          f.name
            .replace(/^(ISI|TRUSTGRID(\.AI)?)\s+/i, "")
            .replace(/\s+(Plant|Tech Campus|Logistics Hub)$/i, "")
            .trim() || f.name;
        return {
          name: shortName,
          fullName: f.name,
          inside: here.filter((v) => v.status === "inside").length,
          expected: here.filter((v) => v.status === "expected").length,
          left: here.filter((v) => v.status === "left").length,
          total: here.length,
        };
      })
      .filter((s) => s.total > 0 || facilities.length <= 5);
  }, [facilities, visitors]);

  // 5. Visit purpose / type distribution
  const purposeData = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of visitors) {
      const label =
        v.visitorType || (v.extra?.category === "contractor" ? "Contractor Visit" : "Visitor");
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const sorted = [...counts.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
    // Four kinds have a colour of their own; the rest are added together.
    const rest = sorted.slice(4).reduce((sum, p) => sum + p.value, 0);
    return rest > 0 ? [...sorted.slice(0, 4), { name: "All others", value: rest }] : sorted;
  }, [visitors]);

  // 6. Visitor duration analytics
  const durationData = useMemo(() => {
    const buckets = [
      { label: "0–1h", count: 0 },
      { label: "1–2h", count: 0 },
      { label: "2–4h", count: 0 },
      { label: "4–8h", count: 0 },
      { label: "8h+", count: 0 },
    ];
    for (const v of visitors) {
      const ms = visitMs(v, now);
      if (ms === null) continue;
      const hours = ms / 3_600_000;
      if (hours < 1) buckets[0]!.count += 1;
      else if (hours < 2) buckets[1]!.count += 1;
      else if (hours < 4) buckets[2]!.count += 1;
      else if (hours < 8) buckets[3]!.count += 1;
      else buckets[4]!.count += 1;
    }
    return buckets;
  }, [visitors, now]);

  // 7. Parking utilization by site
  const parkingData = useMemo(() => {
    return facilities
      .filter((f) => (f.visitorParking ?? 0) > 0)
      .map((f) => {
        const capacity = f.visitorParking ?? 0;
        const occupied = visitors.filter(
          (v) => v.facilityId === f.id && v.status === "inside" && Boolean(v.parkingSlot),
        ).length;
        const available = Math.max(0, capacity - occupied);
        const pct = capacity > 0 ? Math.round((occupied / capacity) * 100) : 0;
        const shortName =
          f.name
            .replace(/^(ISI|TRUSTGRID(\.AI)?)\s+/i, "")
            .replace(/\s+(Plant|Tech Campus|Logistics Hub)$/i, "")
            .trim() || f.name;
        return { name: shortName, fullName: f.name, occupied, available, capacity, pct };
      });
  }, [facilities, visitors]);

  // 8. Check-in vs Check-out summary
  const checkInOutData = useMemo(() => {
    const checkedIn = visitors.filter((v) => Boolean(v.checkInAt)).length;
    const stillInside = visitors.filter((v) => v.status === "inside").length;
    const checkedOut = visitors.filter((v) => v.status === "left").length;
    const overstay = visitors.filter((v) => isOverstaying(v, now)).length;
    const expected = visitors.filter((v) => v.status === "expected").length;
    return [
      { name: "Checked In", value: checkedIn, fill: "var(--series-in)" },
      { name: "Inside Now", value: stillInside, fill: "var(--series-in)" },
      { name: "Checked Out", value: checkedOut, fill: "var(--series-in)" },
      { name: "Expected", value: expected, fill: "var(--series-in)" },
      { name: "Overstay", value: overstay, fill: "var(--ops-critical)" },
    ];
  }, [visitors, now]);

  const hasHourly = hourlyMovement.some((h) => h.checkIn + h.checkOut > 0);
  const hasDuration = durationData.some((d) => d.count > 0);
  const showMovement = tab === "all" || tab === "movement";
  const showOccupancy = tab === "all" || tab === "occupancy";

  return (
    <section aria-label="Visitor analytics" className={`${opsPanel} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="size-4 text-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-foreground sm:text-base">
            Visitor Intelligence Analytics
          </h2>
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
            Live DB
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {expanded && (
            <div
              role="group"
              aria-label="Analytics view"
              className="inline-flex rounded-lg border border-border bg-ops-panel p-0.5 text-xs"
            >
              {(
                [
                  ["all", "All charts"],
                  ["movement", "Movement & Duration"],
                  ["occupancy", "Occupancy & Sites"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={tab === id}
                  onClick={() => setTab(id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    tab === id
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 gap-1 text-xs"
            onClick={() => setExpanded((e) => !e)}
          >
            {expanded ? (
              <>
                <ChevronUp className="size-3.5" aria-hidden="true" />
                Collapse
              </>
            ) : (
              <>
                <ChevronDown className="size-3.5" aria-hidden="true" />
                Show charts
              </>
            )}
          </Button>
        </div>
      </div>

      {expanded && (
        <div className="grid gap-4 md:grid-cols-2">
          {showMovement && (
            <>
              {/* 1. Hourly Visitor Movement */}
              <ChartCard
                title="Hourly Visitor Movement"
                table={() =>
                  tableFromData(
                    hourlyMovement.map(({ label, checkIn, checkOut }) => ({
                      label,
                      checkIn,
                      checkOut,
                    })),
                    { label: "Hour", checkIn: "Checked in", checkOut: "Checked out" },
                  )
                }
                subtitle="Check-ins vs check-outs by hour"
                icon={BarChart3}
              >
                {hasHourly ? (
                  <div className="h-48 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={hourlyMovement} margin={{ left: -24, right: 8, top: 4 }}>
                        <CartesianGrid
                          vertical={false}
                          stroke="var(--border)"
                          strokeDasharray="3 3"
                        />
                        <XAxis
                          dataKey="label"
                          tickLine={false}
                          axisLine={false}
                          minTickGap={18}
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                        <Bar
                          dataKey="checkIn"
                          name="Check-in"
                          fill="var(--series-in)"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="checkOut"
                          name="Check-out"
                          fill="var(--series-out)"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <NoChartData label="No check-in or check-out timestamps recorded in this filter." />
                )}
              </ChartCard>

              {/* 2. Check-in vs Check-out Overview */}
              <ChartCard
                title="Check-in vs Check-out"
                table={() => tableFromData(checkInOutData)}
                subtitle="Gate movement & active stay status"
                icon={BarChart3}
              >
                {visitors.length > 0 ? (
                  <div className="h-48 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={checkInOutData} margin={{ left: -24, right: 8, top: 4 }}>
                        <CartesianGrid
                          vertical={false}
                          stroke="var(--border)"
                          strokeDasharray="3 3"
                        />
                        <XAxis
                          dataKey="name"
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Bar dataKey="value" name="Visitors" radius={[5, 5, 0, 0]}>
                          {checkInOutData.map((entry) => (
                            <Cell key={entry.name} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <NoChartData />
                )}
              </ChartCard>

              {/* 3. Visit Purpose Distribution */}
              <ChartCard
                title="Visit Purpose Distribution"
                table={() =>
                  tableFromData(purposeData, { name: "Kind of visit", value: "Visitors" })
                }
                subtitle="Breakdown by registered visit type"
                icon={PieChartIcon}
              >
                {purposeData.length > 0 ? (
                  <div className="grid h-48 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
                    <div className="h-full w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={purposeData}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={38}
                            outerRadius={66}
                            paddingAngle={2}
                          >
                            {purposeData.map((entry, idx) => (
                              <Cell
                                key={entry.name}
                                fill={PURPOSE_COLORS[idx % PURPOSE_COLORS.length]}
                              />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={TOOLTIP_STYLE} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-1 text-xs">
                      {purposeData.map((entry, idx) => (
                        <li key={entry.name} className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span
                              className="size-2.5 shrink-0 rounded-full"
                              style={{
                                backgroundColor: PURPOSE_COLORS[idx % PURPOSE_COLORS.length],
                              }}
                              aria-hidden="true"
                            />
                            <span className="truncate text-foreground">{entry.name}</span>
                          </span>
                          <span className="font-semibold tabular-nums text-muted-foreground">
                            {entry.value}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <NoChartData />
                )}
              </ChartCard>

              {/* 4. Visitor Duration Analytics */}
              <ChartCard
                title="Visitor Duration Analytics"
                table={() =>
                  tableFromData(durationData, { label: "Time inside", count: "Visitors" })
                }
                subtitle="Dwell time distribution of checked-in visits"
                icon={Clock}
              >
                {hasDuration ? (
                  <div className="h-48 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={durationData} margin={{ left: -24, right: 8, top: 4 }}>
                        <CartesianGrid
                          vertical={false}
                          stroke="var(--border)"
                          strokeDasharray="3 3"
                        />
                        <XAxis
                          dataKey="label"
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Bar
                          dataKey="count"
                          name="Visits"
                          fill="var(--series-in)"
                          radius={[5, 5, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <NoChartData label="No completed or active check-in durations yet." />
                )}
              </ChartCard>
            </>
          )}

          {showOccupancy && (
            <>
              {/* 5. Department-wise Occupancy */}
              <ChartCard
                title="Department-wise Occupancy"
                table={() => tableFromData(departmentData, { name: "Department" })}
                subtitle="Active inside vs total visitors by host department"
                icon={Building2}
              >
                {departmentData.length > 0 ? (
                  <div className="h-48 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={departmentData}
                        layout="vertical"
                        margin={{ left: 6, right: 14, top: 4 }}
                      >
                        <CartesianGrid
                          horizontal={false}
                          stroke="var(--border)"
                          strokeDasharray="3 3"
                        />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={96}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: "var(--foreground)", fontSize: 11 }}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                        <Bar
                          dataKey="inside"
                          name="Inside now"
                          fill="var(--series-in)"
                          radius={[0, 4, 4, 0]}
                        />
                        <Bar
                          dataKey="total"
                          name="Total"
                          fill="var(--series-out)"
                          radius={[0, 4, 4, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <NoChartData />
                )}
              </ChartCard>

              {/* 6. Site-wise Visitor Distribution */}
              <ChartCard
                title="Site-wise Visitor Distribution"
                table={() => tableFromData(siteData)}
                subtitle="Live inside, expected, and checked-out counts per site"
                icon={Building2}
              >
                {siteData.length > 0 ? (
                  <div className="h-48 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={siteData} margin={{ left: -24, right: 8, top: 4 }}>
                        <CartesianGrid
                          vertical={false}
                          stroke="var(--border)"
                          strokeDasharray="3 3"
                        />
                        <XAxis
                          dataKey="name"
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                        />
                        <Tooltip contentStyle={TOOLTIP_STYLE} />
                        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                        <Bar
                          dataKey="inside"
                          name="Inside"
                          fill="var(--series-in)"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="expected"
                          name="Expected"
                          fill="var(--series-3)"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar
                          dataKey="left"
                          name="Checked out"
                          fill="var(--series-out)"
                          radius={[4, 4, 0, 0]}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <NoChartData />
                )}
              </ChartCard>

              {/* 7. Male & Female Occupancy (Where Authorized) */}
              {asksGender && (
                <ChartCard
                  title="Male & Female Occupancy"
                  table={() => tableFromData(genderData)}
                  subtitle="Authorized site safety count (inside vs total)"
                  icon={Users}
                >
                  {genderData.length > 0 ? (
                    <div className="grid h-48 grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-3">
                      <div className="h-full w-full min-w-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={genderData}
                              dataKey="inside"
                              nameKey="name"
                              innerRadius={36}
                              outerRadius={62}
                              paddingAngle={3}
                            >
                              {genderData.map((entry) => (
                                <Cell
                                  key={entry.name}
                                  fill={GENDER_COLORS[entry.name] ?? "var(--muted-foreground)"}
                                />
                              ))}
                            </Pie>
                            <Tooltip contentStyle={TOOLTIP_STYLE} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="space-y-2.5 text-xs">
                        {genderData.map((g) => {
                          const totalInside = genderData.reduce((s, x) => s + x.inside, 0);
                          const pct =
                            totalInside > 0 ? Math.round((g.inside / totalInside) * 100) : 0;
                          return (
                            <div key={g.name} className="space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="flex items-center gap-1.5 font-medium text-foreground">
                                  <span
                                    className="size-2.5 rounded-full"
                                    style={{
                                      backgroundColor:
                                        GENDER_COLORS[g.name] ?? "var(--muted-foreground)",
                                    }}
                                    aria-hidden="true"
                                  />
                                  {g.name}
                                </span>
                                <span className="tabular-nums text-muted-foreground">
                                  <strong className="text-foreground">{g.inside}</strong> inside ·{" "}
                                  {g.total} total ({pct}%)
                                </span>
                              </div>
                              <div className="h-2 overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full transition-all"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor:
                                      GENDER_COLORS[g.name] ?? "var(--muted-foreground)",
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <NoChartData label="No gender occupancy records in this filter." />
                  )}
                </ChartCard>
              )}

              {/* 8. Parking Utilization by Site */}
              <ChartCard
                title="Parking Utilization"
                table={() => tableFromData(parkingData, { pct: "Used %" })}
                subtitle="Allocated visitor slots vs capacity per site"
                icon={ParkingSquare}
              >
                {parkingData.length > 0 ? (
                  <div className="flex h-48 flex-col justify-center space-y-3">
                    {parkingData.map((p) => (
                      <div key={p.fullName} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-foreground">{p.name}</span>
                          <span className="shrink-0 tabular-nums text-muted-foreground">
                            <strong className="text-foreground">
                              {p.occupied} / {p.capacity}
                            </strong>{" "}
                            ({p.pct}% · {p.available} free)
                          </span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full rounded-full transition-all ${
                              p.pct >= 85
                                ? "bg-red-600"
                                : p.pct >= 60
                                  ? "bg-amber-500"
                                  : "bg-primary"
                            }`}
                            style={{
                              width: `${Math.min(100, Math.max(p.occupied > 0 ? 4 : 0, p.pct))}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <NoChartData label="Configure visitor parking places under Locations to track utilization." />
                )}
              </ChartCard>
            </>
          )}
        </div>
      )}
    </section>
  );
}
