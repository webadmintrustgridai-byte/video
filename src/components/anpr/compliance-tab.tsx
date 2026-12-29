import { BadgeCheck, CalendarClock, ShieldAlert } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { permitTable, tableOf } from "@/lib/anpr/detail-table";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import { indiaClock, rulesOf, type SiteRules } from "@/lib/anpr/site-rules";
import { useSiteScope } from "@/lib/anpr/use-site-scope";
import { complianceProblems, isValidPermit } from "@/lib/anpr/visit-extra";
import { addDays } from "@/lib/anpr/visit-tracking";

import { BarList, ChartPanel, countNames } from "./ops-charts";
import { opsPanel, PageHeader, StatRow } from "./ops-ui";
import { VisitDetailsDialog } from "./visit-details-dialog";

function ruleLines({ compliance: c, form, approvals }: SiteRules): string[] {
  return [
    form.safetyText ? "Everyone agrees to the safety rules" : "",
    approvals.length > 0 ? "Visits need approval" : "",
    c.minAge !== null ? `Minimum age ${c.minAge}` : "",
    c.needsInstitution ? "Students and apprentices name their school or training body" : "",
    c.contractorPermits.length > 0 ? `Contractors need: ${c.contractorPermits.join(", ")}` : "",
    c.contractorHours
      ? `Contractors work ${c.contractorHours.from} to ${c.contractorHours.to}`
      : "",
    c.ppe.length > 0 ? `To wear: ${c.ppe.join(", ")}` : "",
  ].filter(Boolean);
}

/** What is not in order with the people inside, and which rules each site has confirmed. */
export function ComplianceTab({ onOpenRules }: { onOpenRules?: (() => void) | undefined }) {
  const { visitors } = useSiteOps();
  const { permits } = useSiteSafety();
  const { facilities, isHere, siteName, now } = useSiteScope();
  const [openId, setOpenId] = useState<string | null>(null);
  const { day } = indiaClock(now);
  const inside = visitors.filter((v) => isHere(v) && v.status === "inside");
  const problems = complianceProblems(inside, facilities, permits, now);
  const mine = permits.filter(isHere);
  const endsSoon = mine.filter((p) => isValidPermit(p, day) && p.validUntil <= addDays(day, 7));
  const confirmed = facilities.filter((f) => rulesOf(f).compliance.confirmedBy);

  return (
    <div className="space-y-5" aria-label="Compliance">
      <PageHeader title="Compliance" description="Safety rules, and who does not meet them now." />
      <StatRow
        label="Compliance figures"
        stats={[
          {
            label: "Problems",
            details: () =>
              tableOf(problems, [
                ["Name", (p) => p.visitor.name],
                ["Problem", (p) => p.what],
                ["Site", (p) => siteName(p.visitor.facilityId)],
                ["Company", (p) => p.visitor.company],
                ["Meeting", (p) => p.visitor.host],
              ]),
            value: problems.length,
            note: "people inside now",
            alert: problems.length > 0,
            icon: ShieldAlert,
            tone: "success",
          },
          {
            label: "Permits ending",
            details: () => permitTable(endsSoon, siteName),
            value: endsSoon.length,
            note: "within 7 days",
            icon: CalendarClock,
            tone: "warning",
          },
          {
            label: "Sites confirmed",
            details: () =>
              tableOf(facilities, [
                ["Site", (f) => f.name],
                ["City", (f) => f.city],
                ["Rules confirmed", (f) => (confirmed.includes(f) ? "Yes" : "No")],
              ]),
            value: `${confirmed.length} of ${facilities.length}`,
            note: "rules are in force",
            icon: BadgeCheck,
            tone: "navy",
          },
        ]}
      />
      {problems.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2">
          <ChartPanel title="Problems by kind">
            <BarList items={countNames(problems.map((p) => p.what)).slice(0, 8)} />
          </ChartPanel>
          <ChartPanel title="Problems by site">
            <BarList items={countNames(problems.map((p) => siteName(p.visitor.facilityId)))} />
          </ChartPanel>
        </div>
      )}
      <section aria-label="Problems" className={opsPanel}>
        <h2 className="text-base font-semibold">Problems now</h2>
        <p className="text-sm text-muted-foreground">
          These are also in Incidents, where you can assign and close them.
        </p>
        {problems.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Everything is in order.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm">
            {problems.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="font-medium">{p.what}</p>
                  <p className="text-muted-foreground">
                    {p.visitor.name}, {siteName(p.visitor.facilityId)}
                    {p.visitor.demo && " · Demo"}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setOpenId(p.visitor.id)}
                >
                  Open visit
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Rules of each site" className={opsPanel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Rules of each site</h2>
          {onOpenRules && (
            <Button type="button" size="sm" variant="outline" onClick={onOpenRules}>
              Change rules
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Age, permit and working-hour rules start only after someone at the company confirms they
          are right by the law of that state. Nobody is stopped because of gender.
        </p>
        <ul className="mt-2 divide-y divide-border text-sm">
          {facilities.map((f) => {
            const rules = rulesOf(f);
            const lines = ruleLines(rules);
            const { confirmedBy, confirmedOn } = rules.compliance;
            return (
              <li key={f.id} className="py-2.5">
                <p className="font-medium">{f.name}</p>
                <p className="text-muted-foreground">
                  {lines.length > 0 ? lines.join(" · ") : "No rules yet"}
                </p>
                <p className={confirmedBy ? "" : "text-orange-700 dark:text-orange-300"}>
                  {confirmedBy
                    ? `Confirmed by ${confirmedBy} on ${confirmedOn}`
                    : "Not confirmed, so legal rules are not enforced"}
                </p>
              </li>
            );
          })}
        </ul>
      </section>
      <VisitDetailsDialog visitorId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
