import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BOOK_AHEAD_DAYS, localTime, STAYS, visitTimes, type Stay } from "@/lib/anpr/registration";

import { opsSelect } from "./ops-ui";

const DAY = 86_400_000;
const showDay = (at: Date) =>
  at.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });

/** When a visitor comes and leaves: now, or a day on the calendar. The form reads its fields. */
export function VisitTime({ from, until }: { from: string; until: string }) {
  const [opened] = useState(() => Date.now());
  // The next full hour, so that a booking for today is not already late.
  const [start] = useState(() => {
    if (from) return localTime(from);
    const next = new Date(opened + 3_600_000);
    next.setMinutes(0, 0, 0);
    return localTime(next.toISOString());
  });
  const [isNow, setIsNow] = useState(false);
  const [day, setDay] = useState(start.slice(0, 10));
  const [time, setTime] = useState(start.slice(11));
  const [stay, setStay] = useState<Stay>(until ? "custom" : "2");
  const [leave, setLeave] = useState(localTime(until));
  const chosen = new Date(`${day}T00:00`);
  const { leave_at: leaveAt } = visitTimes({ now: isNow, day, time, stay, leave });

  return (
    <fieldset className="space-y-3 rounded-lg border border-border p-3 sm:col-span-2">
      <legend className="px-1 text-sm font-medium">When are you coming?</legend>
      <div className="grid grid-cols-2 gap-2">
        {[true, false].map((now) => (
          <Button
            key={String(now)}
            type="button"
            variant={now === isNow ? "default" : "outline"}
            aria-pressed={now === isNow}
            className="h-11 px-2"
            onClick={() => setIsNow(now)}
          >
            {now ? "I am coming now" : "Choose a day"}
          </Button>
        ))}
      </div>
      <input type="hidden" name="when" value={isNow ? "now" : "later"} />
      <input type="hidden" name="day" value={day} />
      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        {!isNow && (
          <Calendar
            mode="single"
            required
            selected={chosen}
            defaultMonth={chosen}
            startMonth={new Date(opened)}
            endMonth={new Date(opened + BOOK_AHEAD_DAYS * DAY)}
            disabled={{
              before: new Date(opened),
              after: new Date(opened + (BOOK_AHEAD_DAYS - 1) * DAY),
            }}
            onSelect={(next) => setDay(localTime(next.toISOString()).slice(0, 10))}
            className="mx-auto rounded-md border border-border [--cell-size:2.5rem]"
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
                <Input
                  id="reg-time"
                  name="time"
                  type="time"
                  required
                  className="h-11"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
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
            </p>
          )}
        </div>
      </div>
    </fieldset>
  );
}
