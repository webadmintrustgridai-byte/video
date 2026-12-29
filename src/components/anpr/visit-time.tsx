import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BOOK_AHEAD_DAYS, localTime, STAYS, visitTimes, type Stay } from "@/lib/anpr/registration";
import { dayNames, timeSlots, type SiteRules } from "@/lib/anpr/site-rules";
import { durationText } from "@/lib/anpr/visit-tracking";

import { opsSelect } from "./ops-ui";

const DAY = 86_400_000;
const showDay = (at: Date) =>
  at.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

type Hours = SiteRules["hours"];
/** The times still free on one day. Null when the site has no fixed hours. */
function slotsOn(day: string, hours: Hours, now: number): string[] | null {
  if (!hours) return null;
  if (!hours.days.includes(new Date(`${day}T00:00`).getDay() || 7)) return [];
  return timeSlots(hours).filter((time) => new Date(`${day}T${time}`).getTime() > now);
}
/** The first day from `start` on which the site still takes visitors. */
function firstOpenDay(start: string, hours: Hours, now: number): string {
  for (let i = 0; i < BOOK_AHEAD_DAYS; i++) {
    const at = new Date(`${start.slice(0, 10)}T12:00`);
    at.setDate(at.getDate() + i);
    const day = localTime(at.toISOString()).slice(0, 10);
    if (slotsOn(day, hours, now)?.length !== 0) return day;
  }
  return start.slice(0, 10);
}

/** When a visitor comes and leaves: now, or a day on the calendar. The form reads its fields. */
export function VisitTime({
  from,
  until,
  hours = null,
}: {
  from: string;
  until: string;
  /** Only these days and times can be chosen. */
  hours?: Hours;
}) {
  const [opened] = useState(() => Date.now());
  // The next full hour, so that a booking for today is not already late.
  const [start] = useState(() => {
    if (from) return localTime(from);
    const next = new Date(opened + 3_600_000);
    next.setMinutes(0, 0, 0);
    return localTime(next.toISOString());
  });
  const [isNow, setIsNow] = useState(false);
  const [days] = useState(() =>
    [0, 1].map((n) => {
      const at = new Date(opened);
      at.setDate(at.getDate() + n);
      return localTime(at.toISOString()).slice(0, 10);
    }),
  );
  const [day, setDay] = useState(() =>
    from ? start.slice(0, 10) : firstOpenDay(start, hours, opened),
  );
  const [showsCalendar, setShowsCalendar] = useState(() => !days.includes(day));
  const [typedTime, setTime] = useState(start.slice(11));
  const [stay, setStay] = useState<Stay>(until ? "custom" : "2");
  const [leave, setLeave] = useState(localTime(until));
  const slots = slotsOn(day, hours, opened);
  const time = !slots || slots.includes(typedTime) ? typedTime : (slots[0] ?? "");
  const chosen = new Date(`${day}T00:00`);
  const { visit_at: visitAt, leave_at: leaveAt } = visitTimes({
    now: isNow,
    day,
    time,
    stay,
    leave,
  });
  const pick = (label: string, date: string) => ({
    label,
    isOn: !isNow && !showsCalendar && day === date,
    isClosed: slotsOn(date, hours, opened)?.length === 0,
    choose: () => {
      setIsNow(false);
      setShowsCalendar(false);
      setDay(date);
    },
  });
  const choices = [
    { label: "I am coming now", isOn: isNow, isClosed: false, choose: () => setIsNow(true) },
    pick("Today", days[0]!),
    pick("Tomorrow", days[1]!),
    {
      label: "Another day",
      isOn: !isNow && showsCalendar,
      isClosed: false,
      choose: () => {
        setIsNow(false);
        setShowsCalendar(true);
      },
    },
  ];
  const length = visitAt && leaveAt ? Date.parse(leaveAt) - Date.parse(visitAt) : 0;

  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border-border sm:col-span-2 sm:border sm:p-3">
      <legend className="text-sm font-medium sm:px-1">When are you coming?</legend>
      {hours && (
        <p className="text-sm text-muted-foreground">
          Visits are possible from {hours.from} to {hours.to}, {dayNames(hours.days)}.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {choices.map(({ label, isOn, isClosed, choose }) => (
          <Button
            key={label}
            type="button"
            variant={isOn ? "default" : "outline"}
            aria-pressed={isOn}
            disabled={isClosed}
            className="h-11 px-2"
            onClick={choose}
          >
            {label}
          </Button>
        ))}
      </div>
      <input type="hidden" name="when" value={isNow ? "now" : "later"} />
      <input type="hidden" name="day" value={day} />
      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        {!isNow && showsCalendar && (
          <Calendar
            mode="single"
            required
            selected={chosen}
            defaultMonth={chosen}
            startMonth={new Date(opened)}
            endMonth={new Date(opened + BOOK_AHEAD_DAYS * DAY)}
            disabled={[
              {
                before: new Date(opened),
                after: new Date(opened + (BOOK_AHEAD_DAYS - 1) * DAY),
              },
              (at: Date) => hours !== null && !hours.days.includes(at.getDay() || 7),
            ]}
            onSelect={(next) => setDay(localTime(next.toISOString()).slice(0, 10))}
            className="mx-auto rounded-md border border-border [--cell-size:min(2.5rem,calc((100vw-6.25rem)/7))]"
          />
        )}
        <div className="space-y-4">
          {!isNow && (
            <>
              <p className="font-medium" aria-live="polite">
                {showDay(chosen)}
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="reg-time">Check-in time</Label>
                {slots ? (
                  <select
                    id="reg-time"
                    name="time"
                    required
                    className={`${opsSelect} h-11`}
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  >
                    {slots.length === 0 && <option value="">No time left on this day</option>}
                    {slots.map((slot) => (
                      <option key={slot}>{slot}</option>
                    ))}
                  </select>
                ) : (
                  <Input
                    id="reg-time"
                    name="time"
                    type="time"
                    required
                    className="h-11"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  />
                )}
              </div>
            </>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="reg-stay">How long will you stay?</Label>
            <select
              id="reg-stay"
              name="stay"
              value={stay}
              onChange={(e) => setStay(e.target.value as Stay)}
              className={`${opsSelect} h-11`}
            >
              {Object.entries(STAYS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {stay === "custom" && (
            <div className="space-y-1.5">
              <Label htmlFor="reg-leave">Check-out date and time</Label>
              <Input
                id="reg-leave"
                name="leave"
                type="datetime-local"
                required
                className="h-11"
                value={leave}
                onChange={(e) => setLeave(e.target.value)}
              />
            </div>
          )}
          {leaveAt && (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              Check-out by{" "}
              {new Date(leaveAt).toLocaleString("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
              {length > 0 && ` (${durationText(length)})`}
            </p>
          )}
        </div>
      </div>
    </fieldset>
  );
}
