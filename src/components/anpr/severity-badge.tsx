import { AlertOctagon, AlertTriangle, Info } from "lucide-react";

import type { IncidentSeverity } from "@/lib/anpr/soc-engine";

const STYLES: Record<IncidentSeverity, { className: string; icon: typeof Info }> = {
  Critical: {
    className: "border-rose-500/50 bg-rose-500/15 text-rose-700 dark:text-rose-300",
    icon: AlertOctagon,
  },
  High: {
    className: "border-orange-500/50 bg-orange-500/15 text-orange-700 dark:text-orange-300",
    icon: AlertTriangle,
  },
  Medium: {
    className: "border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300",
    icon: AlertTriangle,
  },
  Low: { className: "border-border bg-secondary text-muted-foreground", icon: Info },
};

export function SeverityBadge({ severity }: { severity: IncidentSeverity }) {
  const { className, icon: Icon } = STYLES[severity];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${className}`}
    >
      <Icon className="size-3" aria-hidden="true" />
      {severity}
    </span>
  );
}
