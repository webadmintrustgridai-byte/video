import { FileCheck, LayoutGrid, QrCode, ShieldX, UserCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/anpr/auth-context";
import { areaEventTable, permitTable, tableOf } from "@/lib/anpr/detail-table";
import { passKey } from "@/lib/anpr/registration";
import { useRegistrations } from "@/lib/anpr/registrations-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import { indiaClock, PERMIT_KINDS, zoneAccess, type PermitKind } from "@/lib/anpr/site-rules";
import { useSiteScope } from "@/lib/anpr/use-site-scope";
import { isValidPermit, whereInside, zoneProblem, type Permit } from "@/lib/anpr/visit-extra";
import { addDays } from "@/lib/anpr/visit-tracking";

import { BadgeScanner } from "./badge-scanner";
import { Field } from "./form-field";
import { BarList, ChartPanel, countNames } from "./ops-charts";
import { opsPanel, opsSelect, opsTime, PageHeader, StatRow } from "./ops-ui";
import { ReasonDialog } from "./reason-dialog";

const KIND_LABEL = { in: "went in", out: "came out", refused: "was refused" } as const;

/** Entry and exit at each area, and the permits people need for them. */
export function AreasTab() {
  const { visitors } = useSiteOps();
  const { registrations } = useRegistrations();
  const { events, permits, addEvent } = useSiteSafety();
  const { facilities, isHere, siteName, now } = useSiteScope();
  const [areaId, setAreaId] = useState("");
  const [personId, setPersonId] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const areas = facilities.flatMap((f) => f.locations.map((zone) => ({ zone, facility: f })));
  const area = areas.find((a) => a.zone.id === areaId);
  const inside = visitors.filter((v) => isHere(v) && v.status === "inside");
  const here = area ? inside.filter((v) => v.facilityId === area.facility.id) : inside;
  const where = whereInside(inside, events);
  const inArea = (id: string) => [...where.values()].filter((e) => e.zoneId === id).length;
  const recent = events
    .filter(isHere)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 30);
  const { day } = indiaClock(now);
  const refusedToday = events.filter(
    (e) => isHere(e) && e.kind === "refused" && indiaClock(e.at).day === day,
  ).length;

  function record(kind: "in" | "out", id = personId) {
    const v = here.find((x) => x.id === id);
    if (!area) return void toast.error("Choose the area first");
    if (!v) return void toast.error("Choose who it is");
    const { zone, facility } = area;
    const base = {
      facilityId: facility.id,
      visitorId: v.id,
      visitorName: v.name,
      zoneId: zone.id,
      zoneName: zone.name,
    };
    const problem = kind === "in" ? zoneProblem(v, zone, permits, inArea(zone.id)) : null;
    if (problem) {
      addEvent({ ...base, kind: "refused", reason: problem });
      setRefusal(`Do not let ${v.name} in. ${problem}.`);
      return;
    }
    setRefusal(null);
    addEvent({ ...base, kind, reason: "" });
    toast.success(`${v.name} ${KIND_LABEL[kind]}: ${zone.name}`);
    setPersonId("");
  }

  function handleScan(code: string) {
    setIsScanning(false);
    // A badge holds the visit; a pass holds the pass number, which finds the person by phone.
    const pass = registrations.find((r) => passKey(r.pass_number) === passKey(code));
    const v = here.find((x) => x.id === code || x.id === pass?.id || x.phone === pass?.phone);
    if (!v) return void toast.error("This pass does not belong to anyone inside this site");
    setPersonId(v.id);
  }

  return (
    <div className="space-y-5" aria-label="Areas and Permits">
      <PageHeader title="Areas & Permits" description="Who may enter which area, and who did." />
      <StatRow
        label="Area figures"
        stats={[
          {
            label: "Areas",
            details: () =>
              tableOf(areas, [
                ["Area", ({ zone }) => zone.name],
                ["Site", ({ facility }) => facility.name],
              ]),
            value: areas.length,
            icon: LayoutGrid,
            tone: "navy",
          },
          {
            label: "In an area",
            details: () => areaEventTable([...where.values()], siteName),
            value: where.size,
            note: "now",
            icon: UserCheck,
            tone: "info",
          },
          {
            label: "Refused",
            details: () =>
              areaEventTable(
                events.filter(
                  (e) => isHere(e) && e.kind === "refused" && indiaClock(e.at).day === day,
                ),
                siteName,
              ),
            value: refusedToday,
            note: "today",
            alert: refusedToday > 0,
            icon: ShieldX,
          },
          {
            label: "Valid permits",
            details: () =>
              permitTable(
                permits.filter((p) => isHere(p) && isValidPermit(p, day)),
                siteName,
              ),
            value: permits.filter((p) => isHere(p) && isValidPermit(p, day)).length,
            icon: FileCheck,
            tone: "success",
          },
        ]}
      />

      {areas.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2">
          <ChartPanel title="People in each area" note="Against the limit, where one is set">
            <BarList
              empty="Nobody is recorded in an area."
              items={areas
                .map(({ zone, facility }) => ({
                  name: facilities.length > 1 ? `${zone.name}, ${facility.name}` : zone.name,
                  count: inArea(zone.id),
                  limit: zoneAccess(zone).limit,
                }))
                .filter((a) => a.count > 0)}
            />
          </ChartPanel>
          <ChartPanel title="Entries and refusals" note="All recorded, by area">
            <BarList
              empty="Nothing recorded yet."
              items={countNames(
                events
                  .filter((e) => isHere(e) && e.kind !== "out")
                  .map((e) => (e.kind === "refused" ? `${e.zoneName}, refused` : e.zoneName)),
              )
                .slice(0, 8)
                .map((a) => ({
                  ...a,
                  tone: a.name.endsWith(", refused") ? ("critical" as const) : ("info" as const),
                }))}
            />
          </ChartPanel>
        </div>
      )}

      <section aria-label="Record entry or exit" className={`${opsPanel} space-y-3`}>
        <h2 className="text-base font-semibold">At the door of an area</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <Field name="area" label="Area">
            <select
              id="reg-area"
              className={`${opsSelect} h-11`}
              value={areaId}
              onChange={(e) => {
                setAreaId(e.target.value);
                setPersonId("");
                setRefusal(null);
              }}
            >
              <option value="">Choose</option>
              {areas.map(({ zone, facility }) => (
                <option key={zone.id} value={zone.id}>
                  {facilities.length > 1 ? `${facility.name}: ${zone.name}` : zone.name}
                </option>
              ))}
            </select>
          </Field>
          <Field name="person" label="Person">
            <div className="flex gap-2">
              <select
                id="reg-person"
                className={`${opsSelect} h-11`}
                value={personId}
                onChange={(e) => {
                  setPersonId(e.target.value);
                  setRefusal(null);
                }}
              >
                <option value="">Choose</option>
                {here.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                    {v.company && `, ${v.company}`}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => setIsScanning(true)}
              >
                <QrCode className="size-4" aria-hidden="true" />
                Scan
              </Button>
            </div>
          </Field>
        </div>
        {refusal && (
          <p role="alert" className="rounded-md border border-destructive p-3 text-sm font-medium">
            {refusal}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="button" className="h-11 flex-1 md:flex-none" onClick={() => record("in")}>
            Going in
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 flex-1 md:flex-none"
            onClick={() => record("out")}
          >
            Coming out
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          No door reader (RFID or access control) is connected yet, so entries are recorded here.
        </p>
      </section>

      <section aria-label="Areas" className={opsPanel}>
        <h2 className="text-base font-semibold">Areas</h2>
        {areas.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No areas yet. Add them under Site Rules.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm">
            {areas.map(({ zone, facility }) => {
              const { open, permits: needed, limit } = zoneAccess(zone);
              const count = inArea(zone.id);
              return (
                <li key={zone.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <div>
                    <p className="font-medium">{zone.name}</p>
                    <p className="text-muted-foreground">
                      {[
                        facilities.length > 1 && facility.name,
                        zone.status !== "ACTIVE" && "Closed",
                        open ? "Open to all visitors" : "Must be on the pass",
                        needed.length > 0 && `Needs ${needed.join(", ")}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <p
                    className={
                      limit !== null && count >= limit
                        ? "font-medium text-orange-700 dark:text-orange-300"
                        : ""
                    }
                  >
                    {count} inside{limit !== null && `, ${limit} at most`}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Permits />

      <section aria-label="Latest entries" className={opsPanel}>
        <h2 className="text-base font-semibold">Latest entries</h2>
        {recent.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing recorded yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm">
            {recent.map((e) => (
              <li key={e.id} className="py-2">
                <span
                  className={
                    e.kind === "refused" ? "font-medium text-orange-700 dark:text-orange-300" : ""
                  }
                >
                  {e.visitorName} {KIND_LABEL[e.kind]}: {e.zoneName}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {[e.reason, opsTime(e.at), siteName(e.facilityId), `by ${e.by}`]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {isScanning && <BadgeScanner onClose={() => setIsScanning(false)} onFound={handleScan} />}
    </div>
  );
}

function Permits() {
  const { visitors } = useSiteOps();
  const { registrations } = useRegistrations();
  const { permits, addPermit, revokePermit } = useSiteSafety();
  const { facilities, isHere, siteName, now } = useSiteScope();
  const isSupervisor = useAuth().hasRole(["admin", "security_supervisor"]);
  const [isAdding, setIsAdding] = useState(false);
  const [ending, setEnding] = useState<Permit | null>(null);
  const { day } = indiaClock(now);
  const rows = permits.filter(isHere).sort((a, b) => a.validUntil.localeCompare(b.validUntil));
  // People who can get a permit: still to come or inside, and contractors who registered.
  const people = [
    ...new Map(
      [
        ...visitors
          .filter((v) => isHere(v) && (v.status === "expected" || v.status === "inside"))
          .map((v) => ({ name: v.name, phone: v.phone, facilityId: v.facilityId })),
        ...registrations
          .filter((r) => r.person_type === "contractor" && r.status !== "refused")
          .map((r) => ({ name: r.name, phone: r.phone, facilityId: r.facility_id }))
          .filter(isHere),
      ].map((p) => [`${p.facilityId}|${p.phone}`, p]),
    ).entries(),
  ];

  function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? "").trim();
    const person = people.find(([id]) => id === get("holder"))?.[1];
    if (!person) return;
    if (get("until") < get("from"))
      return void toast.error("The end date is before the start date");
    addPermit({
      ...person,
      kind: get("kind") as PermitKind,
      number: get("number"),
      issuedBy: get("issuedBy"),
      validFrom: get("from"),
      validUntil: get("until"),
    });
    toast.success("Permit saved");
    setIsAdding(false);
  }

  return (
    <section aria-label="Permits" className={opsPanel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Permits</h2>
        {isSupervisor && (
          <Button type="button" size="sm" variant="outline" onClick={() => setIsAdding(!isAdding)}>
            {isAdding ? "Cancel" : "Add permit"}
          </Button>
        )}
      </div>
      {isAdding && (
        <form onSubmit={handleAdd} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field name="holder" label="Person">
            <select id="reg-holder" name="holder" required className={opsSelect}>
              <option value="">Choose</option>
              {people.map(([id, p]) => (
                <option key={id} value={id}>
                  {p.name}
                  {facilities.length > 1 && `, ${siteName(p.facilityId)}`}
                </option>
              ))}
            </select>
          </Field>
          <Field name="kind" label="Kind of permit">
            <select id="reg-kind" name="kind" required className={opsSelect}>
              <option value="">Choose</option>
              {PERMIT_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </Field>
          <Field name="number" label="Permit number">
            <Input id="reg-number" name="number" maxLength={60} />
          </Field>
          <Field name="issuedBy" label="Given by">
            <Input id="reg-issuedBy" name="issuedBy" required maxLength={80} />
          </Field>
          <Field name="from" label="Valid from">
            <Input id="reg-from" name="from" type="date" required defaultValue={day} />
          </Field>
          <Field name="until" label="Valid until">
            <Input
              id="reg-until"
              name="until"
              type="date"
              required
              min={day}
              defaultValue={addDays(day, 1)}
            />
          </Field>
          <Button type="submit" className="sm:col-span-2 lg:col-span-3">
            Save permit
          </Button>
        </form>
      )}
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No permits yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border text-sm">
          {rows.map((p) => {
            const isValid = isValidPermit(p, day);
            return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-medium">
                    {p.name}: {p.kind}
                    {p.demo && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">Demo</span>
                    )}
                  </p>
                  <p
                    className={
                      isValid ? "text-muted-foreground" : "text-orange-700 dark:text-orange-300"
                    }
                  >
                    {[
                      p.revoked
                        ? "Withdrawn"
                        : p.validUntil < day
                          ? `Ended ${p.validUntil}`
                          : p.validFrom > day
                            ? `Starts ${p.validFrom}`
                            : `Valid until ${p.validUntil}`,
                      p.number && `No. ${p.number}`,
                      `given by ${p.issuedBy}`,
                      siteName(p.facilityId),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {isValid && isSupervisor && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEnding(p)}>
                    Withdraw
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ReasonDialog
        title="Withdraw permit"
        name={ending ? `${ending.name}: ${ending.kind}` : undefined}
        onClose={() => setEnding(null)}
        onSubmit={async (reason) => {
          revokePermit(ending!, reason);
          return true;
        }}
      />
    </section>
  );
}
