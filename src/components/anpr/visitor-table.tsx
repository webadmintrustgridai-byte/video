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
  "Pass",
  "Name",
  "Contact",
  "Location",
  "Meeting",
  "Vehicle",
  "Planned arrival",
  "Planned departure",
  "Checked in",
  "Checked out",
  "Waiting",
  "Visit",
  "Overstay",
  "Parking",
  "Status",
];

/** Every detail of each visit side by side. The times are worked out up to `now`. */
export function VisitorTable({
  rows,
  now,
  siteName,
  passOf,
  contactOf,
}: {
  rows: VisitorRecord[];
  now: number;
  siteName: (v: VisitorRecord) => string;
  passOf: (v: VisitorRecord) => string;
  contactOf: (v: VisitorRecord) => string;
}) {
  return (
    <div className="mt-3 overflow-x-auto" role="region" aria-label="Visitor table" tabIndex={0}>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            {COLUMNS.map((name) => (
              <th key={name} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((v) => {
            const state = visitState(v, now);
            const leave = v.checkInAt ? stayEnds(v) : v.leaveAt && Date.parse(v.leaveAt);
            const cells = [
              passOf(v),
              v.name + (v.demo ? " (Demo)" : ""),
              contactOf(v),
              siteName(v),
              v.host,
              v.vehicleNumber,
              opsTime(v.expectedAt),
              leave ? opsTime(new Date(leave).toISOString()) : "",
              v.checkInAt ? opsTime(v.checkInAt) : "",
              v.checkOutAt ? opsTime(v.checkOutAt) : "",
              durationText(waitingMs(v, now)),
              durationText(visitMs(v, now)),
              durationText(overstayMs(v, now) || null),
              parkingText(v),
              STATE_LABEL[state],
            ];
            const isProblem = state === "overstaying" || state === "denied";
            return (
              <tr key={v.id}>
                {cells.map((cell, i) => (
                  <td
                    key={COLUMNS[i]}
                    className={`whitespace-nowrap px-3 py-2.5 tabular-nums ${
                      COLUMNS[i] === "Name" || COLUMNS[i] === "Status" ? "font-medium" : ""
                    } ${
                      isProblem && COLUMNS[i] === "Status"
                        ? "text-orange-700 dark:text-orange-300"
                        : ""
                    }`}
                  >
                    {cell || <span className="text-muted-foreground">-</span>}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
