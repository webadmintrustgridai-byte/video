import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { WEEKDAYS } from "@/lib/anpr/crowd-engine";
import { localDayHour } from "@/lib/anpr/gate-counts";
import {
  calendarDays,
  moveCalendar,
  STATE_LABEL,
  visitsByDay,
  visitState,
  type CalendarView,
} from "@/lib/anpr/visit-tracking";
import type { VisitorRecord } from "@/lib/anpr/visitor-engine";

const VIEWS: Record<CalendarView, string> = { day: "Day", week: "Week", month: "Month" };
const showDay = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { ...options, timeZone: "UTC" });

/** Planned visits by day, week or month. Pressing a visit opens it in the list. */
export function VisitCalendar({
  visitors,
  timeZone,
  now,
  onOpen,
}: {
  visitors: VisitorRecord[];
  timeZone: string;
  now: number;
  onOpen: (v: VisitorRecord) => void;
}) {
  const today = localDayHour(new Date(now).toISOString(), timeZone).day;
  const [view, setView] = useState<CalendarView>("week");
  const [day, setDay] = useState(today);
  const days = useMemo(() => calendarDays(view, day), [view, day]);
  const byDay = useMemo(() => visitsByDay(visitors, days, timeZone), [visitors, days, timeZone]);
  const title =
    view === "month"
      ? showDay(day, { month: "long", year: "numeric" })
      : view === "day"
        ? showDay(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
        : `${showDay(days[0]!, { day: "numeric", month: "short" })} to ${showDay(days[6]!, { day: "numeric", month: "short", year: "numeric" })}`;

  /** The time on the first day of a visit. On its other days it goes on. */
  const timeOn = (v: VisitorRecord, d: string) =>
    localDayHour(v.expectedAt, timeZone).day === d
      ? new Date(v.expectedAt).toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
          timeZone,
        })
      : "continues";

  const list = (d: string) => {
    const visits = byDay.get(d)!;
    if (visits.length === 0) return <p className="text-sm text-muted-foreground">No visits</p>;
    return (
      <ul className="space-y-1.5">
        {visits.map((v) => (
          <li key={v.id}>
            <button
              type="button"
              onClick={() => onOpen(v)}
              className="min-h-11 w-full rounded-md border border-border bg-background px-2 py-1.5 text-left text-sm hover:border-primary"
            >
              <span className="block text-xs tabular-nums text-muted-foreground">
                {timeOn(v, d)} · {STATE_LABEL[visitState(v, now)]}
              </span>
              <span className="block break-words font-medium">{v.name}</span>
              <span className="block break-words text-xs text-muted-foreground">
                Meeting {v.host}
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <section aria-label="Visit calendar" className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Previous ${view}`}
            onClick={() => setDay(moveCalendar(view, day, -1))}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={`Next ${view}`}
            onClick={() => setDay(moveCalendar(view, day, 1))}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setDay(today)}>
            Today
          </Button>
        </div>
        <h3 className="font-semibold" aria-live="polite">
          {title}
        </h3>
        <div role="group" aria-label="Calendar view" className="flex gap-1">
          {(Object.keys(VIEWS) as CalendarView[]).map((v) => (
            <Button
              key={v}
              type="button"
              size="sm"
              variant={v === view ? "default" : "outline"}
              aria-pressed={v === view}
              onClick={() => setView(v)}
            >
              {VIEWS[v]}
            </Button>
          ))}
        </div>
      </div>

      {view === "day" && list(day)}

      {view === "week" && (
        <div className="grid gap-2 lg:grid-cols-7">
          {days.map((d) => (
            <div
              key={d}
              className={`min-w-0 rounded-lg border p-2 ${d === today ? "border-primary" : "border-border"}`}
            >
              <h4 className="mb-1.5 text-sm font-semibold">
                {showDay(d, { weekday: "short", day: "numeric", month: "short" })}
              </h4>
              {list(d)}
            </div>
          ))}
        </div>
      )}

      {view === "month" && (
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((name) => (
            <p key={name} className="text-center text-xs text-muted-foreground">
              {name.slice(0, 3)}
            </p>
          ))}
          {days.map((d) => {
            const visits = byDay.get(d)!;
            return (
              <button
                key={d}
                type="button"
                aria-label={`${showDay(d, { day: "numeric", month: "long" })}, ${visits.length} ${visits.length === 1 ? "visit" : "visits"}`}
                onClick={() => {
                  setDay(d);
                  setView("day");
                }}
                className={`flex min-h-16 min-w-0 flex-col rounded-md border p-1.5 text-left hover:border-primary md:min-h-24 ${
                  d === today ? "border-primary" : "border-border"
                } ${d.slice(0, 7) === day.slice(0, 7) ? "" : "text-muted-foreground"}`}
              >
                <span className="text-xs tabular-nums">{Number(d.slice(8))}</span>
                {visits.length > 0 && (
                  <>
                    <span className="mt-1 self-start rounded bg-primary/10 px-1.5 text-sm font-semibold md:hidden">
                      {visits.length}
                    </span>
                    {visits.slice(0, 2).map((v) => (
                      <span key={v.id} className="hidden w-full truncate text-xs md:block">
                        {timeOn(v, d)} {v.name}
                      </span>
                    ))}
                    {visits.length > 2 && (
                      <span className="hidden text-xs font-medium md:block">
                        and {visits.length - 2} more
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
