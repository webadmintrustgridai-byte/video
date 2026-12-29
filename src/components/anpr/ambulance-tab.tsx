import { Ambulance, Clock, LogIn, LogOut, Siren } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  EMERGENCY_VEHICLES,
  tripBars,
  tripFigures,
  tripState,
  tripTime,
  turnaround,
  type AmbulanceTrip,
  type EmergencyVehicle,
  type Period,
} from "@/lib/anpr/site-safety";
import { indiaClock } from "@/lib/anpr/site-rules";
import { detailTime, tableOf, tripTable } from "@/lib/anpr/detail-table";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import { useSiteScope } from "@/lib/anpr/use-site-scope";
import { durationText } from "@/lib/anpr/visit-tracking";

import { Field } from "./form-field";
import { ColumnChart } from "./ops-charts";
import { opsPanel, opsSelect, opsTime, PageHeader, StatRow } from "./ops-ui";

const PERIODS: Record<Period, string> = { day: "Daily", week: "Weekly", month: "Monthly" };
const TYPES = ["All", ...EMERGENCY_VEHICLES] as const;

/** Ambulances and fire vehicles: called, arriving, inside and gone. */
export function AmbulanceTab() {
  const { trips: all, moveAmbulance } = useSiteSafety();
  const { isHere, siteName, now } = useSiteScope();
  const [period, setPeriod] = useState<Period>("day");
  const [kind, setKind] = useState<(typeof TYPES)[number]>("All");
  const [isAdding, setIsAdding] = useState(false);
  const trips = all.filter((t) => isHere(t) && (kind === "All" || t.kind === kind));
  const figures = tripFigures(trips, now);
  const isToday = (iso: string | null) =>
    iso !== null && indiaClock(iso).day === indiaClock(now).day;
  const bars = tripBars(trips, period, now);
  const active = trips.filter((t) => ["on the way", "inside"].includes(tripState(t)));
  const past = trips.filter((t) => !active.includes(t)).slice(0, 25);

  const move = (t: AmbulanceTrip, to: "inside" | "left" | "cancelled") => {
    const problem = moveAmbulance(t, to);
    if (problem) toast.error(problem);
    else toast.success("Saved");
  };

  return (
    <div className="space-y-5" aria-label="Ambulances">
      <PageHeader
        title="Ambulances"
        description="Ambulances and fire vehicles at your sites. Open the gate for them first."
        action={
          <Button type="button" className="h-11" onClick={() => setIsAdding(!isAdding)}>
            {isAdding ? "Cancel" : "Ambulance or fire vehicle"}
          </Button>
        }
      />
      {isAdding && <NewTrip onDone={() => setIsAdding(false)} />}

      {active.length > 0 && (
        <section aria-label="Now" className="space-y-3">
          {active.map((t) => {
            const state = tripState(t);
            return (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-orange-600 bg-card p-4"
              >
                <div>
                  <p className="text-base font-semibold">
                    {t.kind} {state}
                    {t.demo && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">Demo</span>
                    )}
                  </p>
                  <p className="text-sm">
                    {[
                      t.vehicleNumber || "Number not known",
                      t.provider,
                      siteName(t.facilityId),
                      t.place && `needed at ${t.place}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {state === "inside"
                      ? `Inside for ${durationText(now - Date.parse(t.arrivedAt!))}`
                      : `Called ${opsTime(t.calledAt!)}. Keep the gate and the road free.`}
                  </p>
                </div>
                <div className="flex gap-2">
                  {state === "on the way" ? (
                    <>
                      <Button type="button" className="h-11" onClick={() => move(t, "inside")}>
                        Arrived
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11"
                        onClick={() => move(t, "cancelled")}
                      >
                        Not needed
                      </Button>
                    </>
                  ) : (
                    <Button type="button" className="h-11" onClick={() => move(t, "left")}>
                      Left
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      <StatRow
        label="Ambulance figures"
        stats={[
          {
            label: "On the way",
            details: () =>
              tripTable(
                trips.filter((t) => tripState(t) === "on the way"),
                siteName,
              ),
            value: figures.onTheWay,
            alert: figures.onTheWay > 0,
            icon: Siren,
          },
          {
            label: "Inside",
            details: () =>
              tripTable(
                trips.filter((t) => tripState(t) === "inside"),
                siteName,
              ),
            value: figures.inside,
            note: "now",
            icon: Ambulance,
            tone: "warning",
          },
          {
            label: "Arrived",
            details: () =>
              tripTable(
                trips.filter((t) => isToday(t.arrivedAt)),
                siteName,
              ),
            value: figures.arrivedToday,
            note: "today",
            icon: LogIn,
            tone: "info",
          },
          {
            label: "Left",
            details: () =>
              tripTable(
                trips.filter((t) => isToday(t.leftAt)),
                siteName,
              ),
            value: figures.leftToday,
            note: "today",
            icon: LogOut,
            tone: "success",
          },
          {
            label: "Time inside",
            details: () =>
              tableOf(
                trips.filter((t) => turnaround(t) !== null),
                [
                  ["Vehicle", (t) => t.kind],
                  ["Number", (t) => t.vehicleNumber],
                  ["Site", (t) => siteName(t.facilityId)],
                  ["Arrived", (t) => detailTime(t.arrivedAt)],
                  ["Left", (t) => detailTime(t.leftAt)],
                  ["Minutes inside", (t) => turnaround(t)],
                ],
              ),
            value: figures.averageMinutes === null ? "–" : `${figures.averageMinutes} min`,
            note: "on average",
            icon: Clock,
          },
        ]}
      />

      <section aria-label="Movement" className={opsPanel}>
        <h2 className="text-base font-semibold">Arrivals and departures</h2>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Period" className="flex gap-1.5">
            {(Object.keys(PERIODS) as Period[]).map((p) => (
              <Button
                key={p}
                type="button"
                size="sm"
                variant={p === period ? "default" : "outline"}
                aria-pressed={p === period}
                onClick={() => setPeriod(p)}
              >
                {PERIODS[p]}
              </Button>
            ))}
          </div>
          <select
            aria-label="Kind of vehicle"
            className={`${opsSelect} max-w-44`}
            value={kind}
            onChange={(e) => setKind(e.target.value as (typeof TYPES)[number])}
          >
            {TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div className="mt-3">
          <ColumnChart
            labelTitle={period === "day" ? "Day" : "From"}
            data={bars.map(({ label, arrivals, departures }) => ({ label, arrivals, departures }))}
            series={[
              { key: "arrivals", name: "Arrived" },
              { key: "departures", name: "Left" },
            ]}
          />
        </div>
      </section>

      <section aria-label="Earlier" className={opsPanel}>
        <h2 className="text-base font-semibold">Earlier</h2>
        {past.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm">
            {past.map((t) => {
              const minutes = turnaround(t);
              return (
                <li key={t.id} className="py-2.5">
                  <p className="font-medium">
                    {t.kind} {t.vehicleNumber}
                  </p>
                  <p className="text-muted-foreground">
                    {[
                      siteName(t.facilityId),
                      t.provider,
                      t.cancelledAt ? "not needed" : tripTime(t) && opsTime(tripTime(t)),
                      minutes !== null && `inside ${durationText(minutes * 60_000)}`,
                      t.source === "camera" ? "seen by camera" : `by ${t.by}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function NewTrip({ onDone }: { onDone: () => void }) {
  const { callAmbulance } = useSiteSafety();
  const { facilities } = useSiteScope();
  const [siteId, setSiteId] = useState(facilities[0]?.id ?? "");
  const areas = facilities.find((f) => f.id === siteId)?.locations ?? [];

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const pressed = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? "").trim();
    callAmbulance(
      {
        facilityId: siteId,
        kind: get("kind") as EmergencyVehicle,
        vehicleNumber: get("number"),
        provider: get("provider"),
        place: get("place"),
      },
      pressed?.value === "here",
    );
    toast.success("Saved");
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className={`${opsPanel} space-y-3`}>
      <p className="text-sm text-muted-foreground">
        This only records it for the gate. To get help, call 112. Do not write anything about the
        patient.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field name="trip-site" label="Site">
          <select
            id="reg-trip-site"
            required
            className={`${opsSelect} h-11`}
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
          >
            {facilities.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
        <Field name="trip-kind" label="Vehicle">
          <select id="reg-trip-kind" name="kind" className={`${opsSelect} h-11`}>
            {EMERGENCY_VEHICLES.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </Field>
        <Field name="trip-number" label="Vehicle number (if known)">
          <Input id="reg-trip-number" name="number" maxLength={16} className="h-11" />
        </Field>
        <Field name="trip-provider" label="Hospital or service">
          <Input id="reg-trip-provider" name="provider" maxLength={80} className="h-11" />
        </Field>
        <Field name="trip-place" label="Where is it needed?">
          <Input
            id="reg-trip-place"
            name="place"
            list="reg-trip-places"
            maxLength={80}
            className="h-11"
          />
        </Field>
        <datalist id="reg-trip-places">
          {areas.map((a) => (
            <option key={a.id} value={a.name} />
          ))}
        </datalist>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" value="called" className="h-11">
          It is on the way
        </Button>
        <Button type="submit" value="here" variant="outline" className="h-11">
          It is at the gate now
        </Button>
      </div>
    </form>
  );
}
