import { AlertCircle, RefreshCw, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import type { DetailTable } from "@/lib/anpr/detail-table";

import { DetailsDialog } from "./ops-details";

export const opsPanel =
  "rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-[0_1px_3px_rgba(23,32,51,0.06),0_1px_2px_rgba(23,32,51,0.04)]";
export const opsSelect =
  "h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/20";

export const opsTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

export type StatTone = "default" | "navy" | "info" | "success" | "warning" | "critical";

const TONE_ICON_STYLES: Record<StatTone, string> = {
  default: "bg-muted text-muted-foreground",
  navy: "bg-primary/10 text-primary dark:bg-primary/20",
  info: "bg-blue-500/12 text-blue-700 dark:text-blue-300",
  success: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  warning: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  critical: "bg-red-500/12 text-red-700 dark:text-red-300",
};

const TONE_VALUE_STYLES: Record<StatTone, string> = {
  default: "text-foreground",
  navy: "text-primary",
  info: "text-blue-700 dark:text-blue-300",
  success: "text-emerald-700 dark:text-emerald-300",
  warning: "text-amber-700 dark:text-amber-300",
  critical: "text-red-600 dark:text-red-400",
};

const TONE_BORDER_STYLES: Record<StatTone, string> = {
  default: "border-border/80",
  navy: "border-border/80 hover:border-primary/40",
  info: "border-border/80 hover:border-blue-500/40",
  success: "border-emerald-500/25 hover:border-emerald-500/45",
  warning: "border-amber-500/35 hover:border-amber-500/60",
  critical: "border-red-500/45 bg-red-500/[0.03] dark:bg-red-500/[0.06]",
};

/** Fills for bars and small squares. The label beside them says what they mean. */
export const TONE_BAR: Record<StatTone, string> = {
  default: "bg-slate-400 dark:bg-slate-500",
  navy: "bg-primary",
  info: "bg-[var(--series-in)]",
  success: "bg-[var(--ops-positive)]",
  warning: "bg-[var(--ops-warning)]",
  critical: "bg-[var(--ops-critical)]",
};

/** Around a long table: it scrolls inside its card and the headings stay in view. */
export const opsTableBox = "mt-3 max-h-[32rem] overflow-auto rounded-lg border border-border/80";
export const opsTableHead =
  "sticky top-0 z-10 bg-ops-panel text-xs text-muted-foreground shadow-[0_1px_0_var(--border)]";

export interface StatItem {
  label: string;
  value: string | number;
  note?: string;
  alert?: boolean;
  tone?: StatTone;
  icon?: LucideIcon;
  /** Goes to the page or the list behind the figure. */
  onClick?: () => void;
  /** The records behind the figure. Without it the figure itself is shown. */
  details?: () => DetailTable;
}

export function PageHeader({
  title,
  description,
  action,
  badge,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">{title}</h1>
          {badge}
        </div>
        <p data-page-help className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
          {description}
        </p>
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

/** One figure. Pressing it opens the records behind it, which can be downloaded. */
export function KpiCard({ stat, compact = false }: { stat: StatItem; compact?: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const tone: StatTone = stat.alert ? "critical" : (stat.tone ?? "default");
  const Icon = stat.icon;
  const content = (
    <div
      className={`ops-kpi-card relative flex h-full flex-col justify-between rounded-xl border bg-card shadow-[0_1px_2px_rgba(23,32,51,0.04)] ${
        TONE_BORDER_STYLES[tone]
      } ${compact ? "p-3" : "p-3.5 sm:p-4"}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium leading-tight text-muted-foreground">{stat.label}</p>
          <p
            className={`mt-1 font-bold tabular-nums leading-none ${
              compact ? "text-xl sm:text-2xl" : "text-2xl sm:text-[1.75rem]"
            } ${TONE_VALUE_STYLES[tone]}`}
          >
            {stat.value}
          </p>
        </div>
        {Icon && (
          <span
            className={`flex shrink-0 ${compact ? "size-7" : "size-8"} items-center justify-center rounded-lg ${TONE_ICON_STYLES[tone]}`}
            aria-hidden="true"
          >
            <Icon className="size-4" />
          </span>
        )}
      </div>
      {stat.note && (
        <p
          className={`mt-1.5 text-[11px] leading-tight ${
            stat.alert ? "font-medium text-red-600 dark:text-red-400" : "text-muted-foreground"
          }`}
        >
          {stat.note}
        </p>
      )}
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="group block h-full w-full rounded-xl text-left transition-transform hover:-translate-y-0.5 motion-reduce:transform-none focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {content}
      </button>
      {isOpen && (
        <DetailsDialog
          title={stat.label}
          value={stat.value}
          note={stat.note}
          table={
            stat.details?.() ?? {
              columns: ["Figure", "Value", "Note"],
              rows: [[stat.label, stat.value, stat.note ?? ""]],
            }
          }
          onClose={() => setIsOpen(false)}
          onOpenPage={stat.onClick}
        />
      )}
    </>
  );
}

/** Switches between the parts of one page. */
export function SubTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: ReadonlyArray<readonly [T, string]>;
  value: T;
  onChange: (tab: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex flex-wrap gap-1 rounded-xl border border-border/80 bg-card p-1 shadow-xs"
    >
      {tabs.map(([id, text]) => (
        <Button
          key={id}
          type="button"
          size="sm"
          className="h-8 rounded-lg px-3 text-xs font-medium"
          variant={id === value ? "default" : "ghost"}
          aria-pressed={id === value}
          onClick={() => onChange(id)}
        >
          {text}
        </Button>
      ))}
    </div>
  );
}

export function StatRow({ label, stats }: { label: string; stats: StatItem[] }) {
  const isMany = stats.length > 8;
  return (
    <section
      aria-label={label}
      className={`grid gap-2.5 sm:gap-3 ${
        isMany
          ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
          : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]"
      }`}
    >
      {stats.map((s) => (
        <KpiCard key={s.label} stat={s} compact={isMany} />
      ))}
    </section>
  );
}

/** Loading skeleton for card grids and tables while remote data hydrates. */
export function SectionSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading records" className={`${opsPanel} space-y-3`}>
      <div className="h-4 w-40 animate-pulse rounded bg-muted" />
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-10 w-full animate-pulse rounded-lg bg-muted/70" />
        ))}
      </div>
    </div>
  );
}

/** Clean reusable empty state with icon, message, and optional action. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-ops-panel/60 px-4 py-10 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-semibold text-foreground">{title}</p>
      {description && <p className="mt-1 max-w-md text-xs text-muted-foreground">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Clean inline error state with retry action. */
export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-900 dark:text-red-200"
    >
      <div className="flex items-center gap-2.5">
        <AlertCircle
          className="size-4 shrink-0 text-red-600 dark:text-red-400"
          aria-hidden="true"
        />
        <span>{message}</span>
      </div>
      {onRetry && (
        <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5" onClick={onRetry}>
          <RefreshCw className="size-3.5" aria-hidden="true" />
          Retry
        </Button>
      )}
    </div>
  );
}
