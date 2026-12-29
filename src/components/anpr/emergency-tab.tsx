import { MapPin, Phone, Siren, Timer, UserCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { rollCallTable, tableOf, visitorTable } from "@/lib/anpr/detail-table";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { isSafe, type RollCall } from "@/lib/anpr/site-safety";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import { rulesOf } from "@/lib/anpr/site-rules";
import { useSiteScope } from "@/lib/anpr/use-site-scope";

import { Field } from "./form-field";
import { BarList, ChartPanel } from "./ops-charts";
import { opsPanel, opsSelect, opsTime, PageHeader, StatRow } from "./ops-ui";

/** Counting everyone at the assembly point during a fire, a leak or a drill. */
export function EmergencyTab() {
  const { visitors } = useSiteOps();
  const { rollCalls, startRollCall } = useSiteSafety();
  const { facilities, isHere, siteName } = useSiteScope();
  const calls = rollCalls.filter(isHere).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const open = calls.filter((c) => !c.closedAt);
  const closed = calls.filter((c) => c.closedAt).slice(0, 20);
  const insideAt = (id: string) =>
    visitors.filter((v) => v.facilityId === id && v.status === "inside").length;

  function handleStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const problem = startRollCall(
      String(form.get("site")),
      String(form.get("reason")),
      form.get("drill") === "on",
    );
    if (problem) toast.error(problem);
    else event.currentTarget.reset();
  }

  return (
    <div className="space-y-5" aria-label="Emergency">
      <PageHeader
        title="Emergency"
        description="Count every visitor and contractor at the assembly point."
      />
      {open.map((call) => (
        <OpenCall key={call.id} call={call} site={siteName(call.facilityId)} />
      ))}
      <StatRow
        label="Emergency figures"
        stats={[
          {
            label: "Open roll calls",
            details: () => rollCallTable(open, siteName),
            value: open.length,
            icon: Siren,
            tone: "success",
            alert: open.length > 0,
          },
          {
            label: "People to count",
            details: () =>
              visitorTable(
                visitors.filter((v) => isHere(v) && v.status === "inside"),
                siteName,
              ),
            value: facilities.reduce((n, f) => n + insideAt(f.id), 0),
            note: "visitors and contractors inside",
            icon: UserCheck,
            tone: "navy",
          },
          {
            label: "Assembly points",
            details: () =>
              tableOf(facilities, [
                ["Site", (f) => f.name],
                ["Assembly point", (f) => rulesOf(f).assembly.point || "Not set"],
              ]),
            value: `${facilities.filter((f) => rulesOf(f).assembly.point).length} of ${facilities.length}`,
            note: "sites that set one",
            icon: MapPin,
            tone: "info",
          },
          {
            label: "Drills",
            details: () =>
              rollCallTable(
                calls.filter((c) => c.isDrill && c.closedAt),
                siteName,
              ),
            value: calls.filter((c) => c.isDrill && c.closedAt).length,
            note: "finished",
            icon: Timer,
          },
        ]}
      />
      <ChartPanel title="Who is inside now" note="Visitors and contractors, by site">
        <BarList items={facilities.map((f) => ({ name: f.name, count: insideAt(f.id) }))} />
      </ChartPanel>
      <section aria-label="Start a roll call" className={`${opsPanel} space-y-3`}>
        <h2 className="text-base font-semibold">Start a roll call</h2>
        <p className="text-sm text-muted-foreground">
          Call 112 first. This does not call anyone. Employees are not on this list.
        </p>
        <form onSubmit={handleStart} className="grid gap-3 sm:grid-cols-2">
          <Field name="call-site" label="Site">
            <select id="reg-call-site" name="site" required className={`${opsSelect} h-11`}>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({insideAt(f.id)} inside)
                </option>
              ))}
            </select>
          </Field>
          <Field name="call-reason" label="What happened?">
            <Input id="reg-call-reason" name="reason" required maxLength={120} className="h-11" />
          </Field>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" name="drill" className="size-5 accent-primary" />
            This is only a drill
          </label>
          <Button type="submit" variant="destructive" className="h-11">
            Start roll call
          </Button>
        </form>
      </section>
      <section aria-label="Assembly points" className={opsPanel}>
        <h2 className="text-base font-semibold">Assembly points</h2>
        <ul className="mt-2 divide-y divide-border text-sm">
          {facilities.map((f) => {
            const { point, name, phone } = rulesOf(f).assembly;
            return (
              <li key={f.id} className="py-2">
                <span className="font-medium">{f.name}</span>:{" "}
                {[point || "not set yet", name, phone].filter(Boolean).join(", ")}
              </li>
            );
          })}
        </ul>
      </section>
      {closed.length > 0 && (
        <section aria-label="Earlier roll calls" className={opsPanel}>
          <h2 className="text-base font-semibold">Earlier</h2>
          <ul className="mt-2 divide-y divide-border text-sm">
            {closed.map((c) => (
              <li key={c.id} className="py-2">
                <p className="font-medium">
                  {c.isDrill && "Drill: "}
                  {c.reason}
                </p>
                <p className="text-muted-foreground">
                  {siteName(c.facilityId)} · {opsTime(c.startedAt)} to {opsTime(c.closedAt!)} ·{" "}
                  {c.people.filter((p) => isSafe(p, visitors)).length} of {c.people.length} safe
                  {c.note && ` · ${c.note}`}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function OpenCall({ call, site }: { call: RollCall; site: string }) {
  const { visitors } = useSiteOps();
  const { markSafe, closeRollCall } = useSiteSafety();
  const [note, setNote] = useState("");
  const rows = call.people
    .map((p) => ({ ...p, safe: isSafe(p, visitors) }))
    .sort((a, b) => Number(a.safe) - Number(b.safe) || a.name.localeCompare(b.name));
  const missing = rows.filter((p) => !p.safe).length;
  return (
    <section
      aria-label={`Roll call at ${site}`}
      className="space-y-3 rounded-lg border-2 border-destructive bg-card p-4"
    >
      <div>
        <h2 className="text-lg font-semibold">
          {call.isDrill ? "Drill" : "Emergency"} at {site}
        </h2>
        <p className="text-sm">
          {call.reason}. Started {opsTime(call.startedAt)} by {call.startedBy}.
        </p>
        <p role="status" className="mt-1 text-2xl font-semibold">
          {missing === 0 ? "Everyone is safe" : `${missing} of ${rows.length} not found yet`}
        </p>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">{p.name}</p>
              <p className="text-muted-foreground">
                {p.lastSeen ? `Last seen: ${p.lastSeen}` : "No area recorded"}, meeting {p.host}
              </p>
            </div>
            {p.safe ? (
              <p className="font-medium text-[var(--ops-positive)]">
                {p.safeAt ? `Safe, ${p.safeBy}` : "Checked out"}
              </p>
            ) : (
              <div className="flex shrink-0 gap-2">
                <Button asChild variant="outline" size="icon" className="size-11">
                  <a href={`tel:+91${p.phone}`} aria-label={`Call ${p.name}`}>
                    <Phone className="size-4" aria-hidden="true" />
                  </a>
                </Button>
                <Button type="button" className="h-11" onClick={() => markSafe(call, p.id)}>
                  Safe
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const problem = closeRollCall(call, note);
          if (problem) toast.error(problem);
        }}
      >
        <Input
          aria-label="Note"
          placeholder={missing > 0 ? "What is known about the others" : "Note (optional)"}
          maxLength={300}
          className="h-11 min-w-48 flex-1"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button type="submit" variant="outline" className="h-11">
          End roll call
        </Button>
      </form>
    </section>
  );
}
