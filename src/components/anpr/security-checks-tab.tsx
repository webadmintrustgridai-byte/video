import { Clock, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/anpr/auth-context";
import { checkTable } from "@/lib/anpr/detail-table";
import { plateKey } from "@/lib/anpr/registration";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import {
  CHECK_KINDS,
  CHECK_RESULT,
  ownRecords,
  type CheckKind,
  type CheckResult,
  type SecurityCheck,
} from "@/lib/anpr/site-safety";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import { useSiteScope } from "@/lib/anpr/use-site-scope";

import { Field } from "./form-field";
import { opsPanel, opsSelect, opsTime, PageHeader, StatRow } from "./ops-ui";

const BASIS = ["The person agreed in writing", "The law requires it for this site"] as const;

/** Checks supervisors ask an authority for, by hand. Nothing here decides about a person. */
export function SecurityChecksTab() {
  const isSupervisor = useAuth().hasRole(["admin", "security_supervisor"]);
  return (
    <div className="space-y-5" aria-label="Security Checks">
      <PageHeader
        title="Security Checks"
        description="Checks you asked an authority for, and what they answered."
      />
      {isSupervisor ? (
        <Checks />
      ) : (
        <p role="note" className={opsPanel}>
          Only supervisors can see these.
        </p>
      )}
    </div>
  );
}

function Checks() {
  const { visitors: all } = useSiteOps();
  const { blacklist } = useRegistry();
  const { checks, askCheck } = useSiteSafety();
  const { isHere, siteName } = useSiteScope();
  const [visitorId, setVisitorId] = useState("");
  const people = all.filter((v) => isHere(v) && (v.status === "expected" || v.status === "inside"));
  const person = people.find((v) => v.id === visitorId);
  const watchlist = blacklist
    .filter((b) => b.status === "ACTIVE")
    .map((b) => plateKey(b.normalizedPlate || b.vehicleNumber));
  const own = person && ownRecords(person, all, watchlist);
  const rows = checks.filter(isHere).sort((a, b) => b.askedAt.localeCompare(a.askedAt));
  const count = (result: CheckResult) => rows.filter((c) => c.result === result).length;

  function handleAsk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!person) return;
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? "").trim();
    askCheck({
      facilityId: person.facilityId,
      visitorId: person.id,
      visitorName: person.name,
      kind: get("kind") as CheckKind,
      reason: get("reason"),
      basis: get("basis"),
      reference: get("reference"),
    });
    toast.success("Check written down");
    setVisitorId("");
  }

  return (
    <>
      <div
        role="note"
        className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
      >
        <p className="font-medium">No government or police database is connected.</p>
        <p>
          Ask through your approved channel and write the answer here. A photo is never compared
          with any record, and a photo or an unconfirmed match proves nothing about a person. Every
          step is kept in the Activity Log.
        </p>
      </div>
      <StatRow
        label="Check figures"
        stats={[
          {
            label: "Waiting",
            details: () =>
              checkTable(
                rows.filter((c) => c.result === "waiting"),
                siteName,
              ),
            value: count("waiting"),
            note: "for an answer",
            icon: Clock,
            tone: "warning",
          },
          {
            label: "Need a decision",
            details: () =>
              checkTable(
                rows.filter((c) => c.result === "concern"),
                siteName,
              ),
            value: count("concern"),
            alert: count("concern") > 0,
            icon: ShieldAlert,
          },
          {
            label: "Nothing found",
            details: () =>
              checkTable(
                rows.filter((c) => c.result === "clear"),
                siteName,
              ),
            value: count("clear"),
            icon: ShieldCheck,
            tone: "success",
          },
        ]}
      />
      <section aria-label="New check" className={`${opsPanel} space-y-3`}>
        <h2 className="text-base font-semibold">New check</h2>
        <form onSubmit={handleAsk} className="grid gap-3 sm:grid-cols-2">
          <Field name="check-person" label="Person">
            <select
              id="reg-check-person"
              required
              className={`${opsSelect} h-11`}
              value={visitorId}
              onChange={(e) => setVisitorId(e.target.value)}
            >
              <option value="">Choose</option>
              {people.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}, {siteName(v.facilityId)}
                </option>
              ))}
            </select>
          </Field>
          <Field name="check-kind" label="What to check">
            <select id="reg-check-kind" name="kind" required className={`${opsSelect} h-11`}>
              <option value="">Choose</option>
              {CHECK_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </Field>
          <Field name="check-basis" label="Why it is allowed">
            <select id="reg-check-basis" name="basis" required className={`${opsSelect} h-11`}>
              <option value="">Choose</option>
              {BASIS.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </Field>
          <Field name="check-reason" label="Reason">
            <Input id="reg-check-reason" name="reason" required maxLength={200} className="h-11" />
          </Field>
          <Field name="check-reference" label="Request number of the authority (optional)">
            <Input id="reg-check-reference" name="reference" maxLength={80} className="h-11" />
          </Field>
          {own && (
            <div className="text-sm sm:col-span-2">
              <p className="font-medium">What our own records say</p>
              <ul className="list-disc pl-5">
                <li>
                  {own.visits === 0 ? "No earlier visit" : `${own.visits} earlier visits`} with this
                  mobile number
                </li>
                {own.facts.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </div>
          )}
          <Button type="submit" className="h-11 sm:col-span-2">
            Write down the request
          </Button>
        </form>
      </section>
      <section aria-label="Checks" className={opsPanel}>
        <h2 className="text-base font-semibold">Checks</h2>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No checks yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {rows.map((c) => (
              <CheckRow key={c.id} c={c} site={siteName(c.facilityId)} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function CheckRow({ c, site }: { c: SecurityCheck; site: string }) {
  const { answerCheck } = useSiteSafety();
  const isOpen = c.result === "waiting" || c.result === "concern";
  return (
    <li className="space-y-2 py-3 text-sm">
      <p className="font-medium">
        {c.visitorName}: {c.kind}
      </p>
      <p className="text-muted-foreground">
        {[
          site,
          c.reason,
          c.basis,
          c.reference && `No. ${c.reference}`,
          `asked by ${c.askedBy}, ${opsTime(c.askedAt)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <p>
        {CHECK_RESULT[c.result]}
        {c.answeredAt && `, ${c.answeredBy}, ${opsTime(c.answeredAt)}`}
        {c.note && `. ${c.note}`}
      </p>
      {isOpen && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            answerCheck(
              c,
              String(form.get("result")) as CheckResult,
              String(form.get("note")).trim(),
            );
            event.currentTarget.reset();
          }}
        >
          <select
            name="result"
            aria-label="Answer"
            required
            className={`${opsSelect} max-w-52`}
            defaultValue=""
          >
            <option value="">Answer</option>
            {(["clear", "concern", "no_answer"] as const).map((r) => (
              <option key={r} value={r}>
                {CHECK_RESULT[r]}
              </option>
            ))}
          </select>
          <Input
            name="note"
            aria-label="What the authority said"
            placeholder="What the authority said"
            required
            maxLength={300}
            className="min-w-48 flex-1"
          />
          <Button type="submit">Save</Button>
        </form>
      )}
    </li>
  );
}
