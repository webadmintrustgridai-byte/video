import { motion } from "framer-motion";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Clock,
  LogIn,
  LogOut,
  Minus,
  ParkingCircle,
  ShieldAlert,
  ShieldCheck,
  Timer,
} from "lucide-react";

import type { CommandCenterKpiCard, CommandCenterKpiStatus } from "@/lib/anpr/analytics-types";

const STATUS_STYLE_MAP: Record<
  CommandCenterKpiStatus,
  {
    dot: string;
    badge: string;
    stroke: string;
    fillStart: string;
    iconBox: string;
  }
> = {
  positive: {
    dot: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]",
    badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    stroke: "#10b981",
    fillStart: "rgba(16, 185, 129, 0.28)",
    iconBox: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  nominal: {
    dot: "bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.65)]",
    badge: "border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
    stroke: "#06b6d4",
    fillStart: "rgba(6, 182, 212, 0.25)",
    iconBox: "border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
  },
  warning: {
    dot: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.7)]",
    badge: "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
    stroke: "#f59e0b",
    fillStart: "rgba(245, 158, 11, 0.28)",
    iconBox: "border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-400",
  },
  critical: {
    dot: "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.75)]",
    badge: "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300",
    stroke: "#f43f5e",
    fillStart: "rgba(244, 63, 94, 0.28)",
    iconBox: "border-rose-500/35 bg-rose-500/12 text-rose-600 dark:text-rose-400",
  },
};

const KPI_ICON_MAP: Record<CommandCenterKpiCard["id"], typeof Activity> = {
  total_vehicles_today: Activity,
  gate_entries: LogIn,
  gate_exits: LogOut,
  current_onsite: ParkingCircle,
  avg_waiting_time: Timer,
  avg_stay_duration: Clock,
  rejected_denied: ShieldAlert,
  security_compliance: ShieldCheck,
};

function MiniSparkline({
  points,
  stroke,
  fillStart,
  gradientId,
}: {
  points: Array<{ label: string; value: number }>;
  stroke: string;
  fillStart: string;
  gradientId: string;
}) {
  const safePoints =
    points.length >= 2
      ? points
      : [points[0] ?? { label: "0", value: 0 }, { label: "1", value: points[0]?.value ?? 0 }];
  const values = safePoints.map((p) => p.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(1, maxVal - minVal);
  const width = 96;
  const height = 28;
  const padY = 3;

  const coords = safePoints.map((pt, idx) => {
    const x = (idx / Math.max(1, safePoints.length - 1)) * width;
    const normalized = (pt.value - minVal) / span;
    const y = height - padY - normalized * (height - padY * 2);
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  });

  const linePath = coords.map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x},${c.y}`).join(" ");
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-7 w-24 shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={fillStart} />
          <stop offset="100%" stopColor="rgba(0,0,0,0)" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth={1.75} strokeLinecap="round" />
    </svg>
  );
}

export function CommandCenterKpiGrid({
  kpis,
  onSelectCard,
}: {
  kpis: CommandCenterKpiCard[];
  onSelectCard?: ((kpi: CommandCenterKpiCard) => void) | undefined;
}) {
  return (
    <section aria-label="Operations Command Center KPIs">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi, idx) => {
          const style = STATUS_STYLE_MAP[kpi.status];
          const Icon = KPI_ICON_MAP[kpi.id];
          const TrendIcon =
            kpi.trendDirection === "up"
              ? ArrowUpRight
              : kpi.trendDirection === "down"
                ? ArrowDownRight
                : Minus;

          return (
            <motion.button
              key={kpi.id}
              type="button"
              onClick={() => onSelectCard?.(kpi)}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: idx * 0.03 }}
              className="ops-glass-card group relative flex flex-col justify-between rounded-xl border border-border/80 px-4 py-3.5 text-left transition-all hover:border-primary/50"
            >
              {/* Top Row: Title + Status Pill */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-md border ${style.iconBox}`}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                  </span>
                  <span className="truncate text-[11px] font-medium text-muted-foreground">
                    {kpi.label}
                  </span>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-wider ${style.badge}`}
                >
                  <span className={`size-1.5 rounded-full ${style.dot}`} />
                  {kpi.statusLabel}
                </span>
              </div>

              {/* Middle Row: Large Metric + Trend Badge + Sparkline */}
              <div className="mt-3 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-2xl font-bold tracking-tight tabular-nums text-foreground sm:text-[26px]">
                    {kpi.value}
                  </p>
                  <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                    <span
                      className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-mono font-semibold ${
                        kpi.trendDirection === "up"
                          ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                          : kpi.trendDirection === "down"
                            ? "bg-cyan-500/12 text-cyan-600 dark:text-cyan-400"
                            : "bg-secondary text-muted-foreground"
                      }`}
                    >
                      <TrendIcon className="size-3" aria-hidden="true" />
                      {kpi.trendPercent > 0 ? `+${kpi.trendPercent}%` : `${kpi.trendPercent}%`}
                    </span>
                    <span className="truncate text-muted-foreground">{kpi.vsYesterdayText}</span>
                  </div>
                </div>

                <MiniSparkline
                  points={kpi.sparkline}
                  stroke={style.stroke}
                  fillStart={style.fillStart}
                  gradientId={`kpi-spark-${kpi.id}`}
                />
              </div>

              {/* Bottom Strip: Micro Detail */}
              <div className="mt-2.5 flex items-center justify-between border-t border-border/50 pt-2 text-[10px] text-muted-foreground">
                <span className="truncate font-mono">{kpi.detail}</span>
                <ArrowRight
                  className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 text-primary"
                  aria-hidden="true"
                />
              </div>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}
