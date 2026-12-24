import type { ReactNode } from "react";

export const opsPanel = "rounded-lg border border-border bg-card p-4";
export const opsSelect =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground";

export const opsTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  );
}

export function StatRow({
  label,
  stats,
}: {
  label: string;
  stats: Array<{ label: string; value: string | number; note?: string; alert?: boolean }>;
}) {
  // Many figures are drawn smaller on a phone, so the list below stays close.
  const isMany = stats.length > 8;
  return (
    <section
      aria-label={label}
      className={`grid ${isMany ? "grid-cols-3" : "grid-cols-2"} gap-px overflow-hidden rounded-lg border border-border bg-card md:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]`}
    >
      {stats.map((s) => (
        <div
          key={s.label}
          className={`shadow-[0_0_0_1px_var(--border)] md:p-4 ${isMany ? "p-2.5" : "p-4"}`}
        >
          <p className="text-xs font-medium text-muted-foreground">{s.label}</p>
          <p
            className={`mt-1 font-semibold tabular-nums md:text-3xl ${isMany ? "text-xl" : "text-3xl"} ${
              s.alert ? "text-orange-700 dark:text-orange-300" : ""
            }`}
          >
            {s.value}
          </p>
          {s.note && <p className="mt-0.5 text-xs text-muted-foreground">{s.note}</p>}
        </div>
      ))}
    </section>
  );
}
