import { Button } from "@/components/ui/button";
import type { VisitorRecord } from "@/lib/anpr/visitor-engine";
import { stayEnds } from "@/lib/anpr/visitor-engine";
import {
  durationText,
  overstayMs,
  parkingText,
  STATE_LABEL,
  visitMs,
  visitState,
  waitingMs,
} from "@/lib/anpr/visit-tracking";

import { opsTime } from "./ops-ui";

const COLUMNS = [
  "Visitor",
  "Pass",
  "Gender",
  "Department",
  "Location",
  "Area",
  "Meeting",
  "Vehicle",
  "Contact",
  "Planned arrival",
  "Planned departure",
  "Checked in",
  "Checked out",
  "Waiting",
  "Visit",
  "Overstay",
  "Parking",
  "Status",
  "Actions",
];

const STATUS_PILL: Record<string, { badge: string; dot: string }> = {
  inside: {
    badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  overstaying: {
    badge: "border-red-500/40 bg-red-500/12 text-red-700 dark:text-red-300",
    dot: "bg-red-600",
  },
  expected: {
    badge: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    dot: "bg-blue-500",
  },
  waiting: {
    badge: "border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  left: {
    badge: "border-border bg-muted/70 text-muted-foreground",
    dot: "bg-slate-400",
  },
  missed: {
    badge: "border-border bg-muted/70 text-muted-foreground",
    dot: "bg-slate-400",
  },
  denied: {
    badge: "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    dot: "bg-rose-600",
  },
};

const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0]![0] ?? ""}${parts[1]!.slice(0, 2)}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
};

/** Enterprise live visitor tracking table with status badges, duration, area, department, and quick actions. */
export function VisitorTable({
  rows,
  now,
  siteName,
  areaOf,
  passOf,
  contactOf,
  onOpenDetails,
  mayApprove,
  onApprove,
  onDeny,
  onCheckIn,
  onCheckOut,
}: {
  rows: VisitorRecord[];
  now: number;
  siteName: (v: VisitorRecord) => string;
  areaOf?: (v: VisitorRecord) => string;
  passOf: (v: VisitorRecord) => string;
  contactOf: (v: VisitorRecord) => string;
  onOpenDetails?: (v: VisitorRecord) => void;
  /** Whether this person may answer for this visit. */
  mayApprove?: (v: VisitorRecord) => boolean;
  onApprove?: (v: VisitorRecord) => void;
  onDeny?: (v: VisitorRecord) => void;
  onCheckIn?: (v: VisitorRecord) => void;
  onCheckOut?: (v: VisitorRecord) => void;
}) {
  return (
    <div
      className="mt-3 overflow-x-auto rounded-lg border border-border/80"
      role="region"
      aria-label="Visitor table"
      tabIndex={0}
    >
      <table className="w-full text-left text-xs sm:text-sm">
        <thead className="bg-ops-panel/90">
          <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted-foreground">
            {COLUMNS.map((name) => (
              <th key={name} scope="col" className="whitespace-nowrap px-3 py-2.5 font-semibold">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border bg-card">
          {rows.map((v) => {
            const state = visitState(v, now);
            const leave = v.checkInAt ? stayEnds(v) : v.leaveAt && Date.parse(v.leaveAt);
            const pill = STATUS_PILL[state] ?? STATUS_PILL["left"]!;
            const over = overstayMs(v, now);
            const dash = <span className="text-muted-foreground">—</span>;
            return (
              <tr
                key={v.id}
                className={`transition-colors hover:bg-muted/40 ${
                  state === "overstaying" ? "bg-red-500/[0.03]" : ""
                }`}
              >
                <td className="whitespace-nowrap px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        state === "overstaying"
                          ? "bg-red-500/15 text-red-700 dark:text-red-300"
                          : "bg-primary/10 text-primary"
                      }`}
                      aria-hidden="true"
                    >
                      {initialsOf(v.name)}
                    </span>
                    <div className="min-w-0">
                      {onOpenDetails ? (
                        <button
                          type="button"
                          onClick={() => onOpenDetails(v)}
                          className="font-semibold text-foreground hover:text-primary hover:underline"
                        >
                          {v.name}
                          {v.demo ? " (Demo)" : ""}
                        </button>
                      ) : (
                        <span className="font-semibold text-foreground">
                          {v.name}
                          {v.demo ? " (Demo)" : ""}
                        </span>
                      )}
                      {v.company && (
                        <span className="block max-w-36 truncate text-[11px] text-muted-foreground">
                          {v.company}
                        </span>
                      )}
                    </div>
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums">
                  {passOf(v) || dash}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5">{v.extra?.gender || dash}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{v.extra?.department || dash}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{siteName(v) || dash}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{areaOf?.(v) || dash}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{v.host || dash}</td>
                <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs">
                  {v.vehicleNumber || dash}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-xs text-muted-foreground">
                  {contactOf(v) || dash}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                  {opsTime(v.expectedAt)}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                  {leave ? opsTime(new Date(leave).toISOString()) : dash}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                  {v.checkInAt ? opsTime(v.checkInAt) : dash}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                  {v.checkOutAt ? opsTime(v.checkOutAt) : dash}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                  {durationText(waitingMs(v, now)) || dash}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 font-medium tabular-nums">
                  {durationText(visitMs(v, now)) || dash}
                </td>
                <td
                  className={`whitespace-nowrap px-3 py-2.5 tabular-nums ${
                    over ? "font-semibold text-red-600 dark:text-red-400" : ""
                  }`}
                >
                  {durationText(over || null) || dash}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5">{parkingText(v) || dash}</td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${pill.badge}`}
                  >
                    <span className={`size-1.5 rounded-full ${pill.dot}`} aria-hidden="true" />
                    {STATE_LABEL[state]}
                  </span>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    {mayApprove?.(v) && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 px-2 text-xs"
                          onClick={() => onApprove?.(v)}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => onDeny?.(v)}
                        >
                          Deny
                        </Button>
                      </>
                    )}
                    {v.status === "expected" && !mayApprove?.(v) && onCheckIn && (
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => onCheckIn(v)}
                      >
                        Check in
                      </Button>
                    )}
                    {v.status === "inside" && onCheckOut && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs"
                        onClick={() => onCheckOut(v)}
                      >
                        Check out
                      </Button>
                    )}
                    {onOpenDetails && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => onOpenDetails(v)}
                      >
                        360°
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
