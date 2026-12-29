import { AlertTriangle, BellRing, Clock, HardHat, UserCheck, UserRound } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/anpr/auth-context";
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { openOverstayAlerts, useSiteSafety } from "@/lib/anpr/site-safety-context";
import { rulesOf } from "@/lib/anpr/site-rules";
import { useSiteScope } from "@/lib/anpr/use-site-scope";
import {
  messageLinks,
  whereInside,
  type DueAlert,
  type EscalationAnswer,
} from "@/lib/anpr/visit-extra";
import { durationText } from "@/lib/anpr/visit-tracking";
import { stayEnds, type VisitorRecord } from "@/lib/anpr/visitor-engine";

import { BarList, ChartPanel, ColumnChart, countNames } from "./ops-charts";
import {
  opsPanel,
  opsSelect,
  opsTableBox,
  opsTableHead,
  opsTime,
  PageHeader,
  StatRow,
} from "./ops-ui";
import { VisitDetailsDialog } from "./visit-details-dialog";

const HOUR = 3_600_000;
const NO_PLACE = "Not recorded in an area";

/** Who is inside, where, until when, and who must be told when someone stays too long. */
export function OccupancyTab() {
  const { visitors: all } = useSiteOps();
  const { events, answers } = useSiteSafety();
  const { facilities, isHere, siteName, siteOf, now } = useSiteScope();
  const [department, setDepartment] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const inside = all.filter((v) => isHere(v) && v.status === "inside");
  const where = whereInside(inside, events);
  const left = (v: VisitorRecord) => stayEnds(v) - now;
  const alerts = openOverstayAlerts(inside, facilities, answers, now);
  // Only sites that ask for it have it. It is a count for safety, never a reason to stop someone.
  const asksGender =
    facilities.some((f) => rulesOf(f).form.gender) || inside.some((v) => Boolean(v.extra?.gender));
  const gender = (g: string) => inside.filter((v) => v.extra?.gender === g).length;
  const limits = facilities.map((f) => rulesOf(f).maxInside);
  const limit =
    limits.length > 0 && limits.every((n) => n !== null)
      ? limits.reduce<number>((sum, n) => sum + n!, 0)
      : null;
  const departments = [
    ...new Set(inside.flatMap((v) => (v.extra?.department ? [v.extra.department] : []))),
  ].sort();
  const rows = inside
    .filter((v) => !department || v.extra?.department === department)
    .sort((a, b) => stayEnds(a) - stayEnds(b));
  const placeOf = (v: VisitorRecord) => where.get(v.id)?.zoneName ?? NO_PLACE;
  const stayTable = (list: VisitorRecord[]) =>
    tableOf(list, [
      ["Name", (v) => v.name],
      ["Company", (v) => v.company],
      ["Meeting", (v) => v.host],
      ["Site", (v) => siteName(v.facilityId)],
      ["Area", placeOf],
      ["Checked in", (v) => detailTime(v.checkInAt)],
      ["Stay ends", (v) => detailTime(new Date(stayEnds(v)).toISOString())],
      ["Vehicle", (v) => v.vehicleNumber],
    ]);
  const over = inside.map((v) => -left(v) / HOUR).filter((hours) => hours > 0);
  const between = (from: number, to: number) => over.filter((h) => h > from && h <= to).length;
  const answered = answers
    .filter((a) => isHere(a) && (a.acknowledgedAt || a.closedAt))
    .sort((a, b) =>
      (b.closedAt ?? b.acknowledgedAt!).localeCompare(a.closedAt ?? a.acknowledgedAt!),
    )
    .slice(0, 20);

  return (
    <div className="space-y-5" aria-label="Safety and Overstay">
      <PageHeader
        title="Safety & Overstay"
        description="Who is inside now, where, and until when."
      />
      <StatRow
        label="People inside"
        stats={[
          {
            label: "Inside",
            details: () => stayTable(inside),
            value: inside.length,
            note: limit === null ? "now" : `of ${limit} allowed`,
            icon: UserCheck,
            tone: "navy",
          },
          {
            label: "Contractors",
            details: () => stayTable(inside.filter((v) => v.extra?.category === "contractor")),
            value: inside.filter((v) => v.extra?.category === "contractor").length,
            icon: HardHat,
            tone: "info",
          },
          ...(asksGender
            ? [
                {
                  label: "Female",
                  details: () => stayTable(inside.filter((v) => v.extra?.gender === "Female")),
                  value: gender("Female"),
                  note: "where the site asks",
                  icon: UserRound,
                  tone: "info" as const,
                },
                {
                  label: "Male",
                  details: () => stayTable(inside.filter((v) => v.extra?.gender === "Male")),
                  value: gender("Male"),
                  note: "where the site asks",
                  icon: UserRound,
                  tone: "navy" as const,
                },
              ]
            : []),
          {
            label: "Leaving soon",
            details: () => stayTable(inside.filter((v) => left(v) >= 0 && left(v) <= HOUR)),
            value: inside.filter((v) => left(v) >= 0 && left(v) <= HOUR).length,
            note: "within 1 hour",
            icon: Clock,
            tone: "warning",
          },
          {
            label: "Overstaying",
            details: () => stayTable(inside.filter((v) => left(v) < 0)),
            value: inside.filter((v) => left(v) < 0).length,
            note: "past their time",
            alert: inside.some((v) => left(v) < 0),
            icon: AlertTriangle,
            tone: inside.some((v) => left(v) < 0) ? "critical" : "success",
          },
          {
            label: "Alerts",
            details: () =>
              stayTable(inside.filter((v) => alerts.some((a) => a.visitor.id === v.id))),
            value: alerts.length,
            note: "nobody answered yet",
            alert: alerts.length > 0,
            icon: BellRing,
            tone: alerts.length > 0 ? "critical" : "success",
          },
        ]}
      />

      <section aria-label="Overstay alerts" className={opsPanel}>
        <h2 className="text-base font-semibold">Alerts to answer</h2>
        <p className="text-sm text-muted-foreground">
          The buttons open your own WhatsApp, SMS or email with the message written. You press send.
        </p>
        {alerts.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing to answer.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {alerts.map((alert) => (
              <AlertRow
                key={alert.id}
                alert={alert}
                site={siteName(alert.visitor.facilityId)}
                hosts={rulesOf(siteOf(alert.visitor.facilityId)).hosts}
                now={now}
              />
            ))}
          </ul>
        )}
        {answered.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="min-h-8 cursor-pointer font-medium">Answered alerts</summary>
            <ul className="mt-1 space-y-1">
              {answered.map((a) => (
                <li key={a.id}>
                  {a.visitorName}, {a.who}: {answerText(a)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <ChartPanel title="How long over time" note="People still inside past their time">
          <ColumnChart
            labelTitle="Over time"
            data={[
              { label: "Up to 1h", people: between(0, 1) },
              { label: "1 to 4h", people: between(1, 4) },
              { label: "4 to 12h", people: between(4, 12) },
              { label: "Over 12h", people: between(12, Infinity) },
            ]}
            series={[{ key: "people", name: "People" }]}
          />
        </ChartPanel>
        <ChartPanel title="By area" note="Where people were last recorded">
          <BarList items={countNames(inside.map(placeOf))} empty="Nobody is inside." />
        </ChartPanel>
        <ChartPanel title="By department" note="Who they are visiting">
          <BarList
            items={countNames(inside.map((v) => v.extra?.department || "Not given"))}
            empty="Nobody is inside."
          />
        </ChartPanel>
      </div>

      <section aria-label="People inside" className={opsPanel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold">People inside</h2>
          <select
            aria-label="Department"
            className={`${opsSelect} max-w-56`}
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </div>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nobody is inside.</p>
        ) : (
          <div className={opsTableBox} role="region" aria-label="People inside" tabIndex={0}>
            <table className="w-full text-left text-sm">
              <thead className={opsTableHead}>
                <tr>
                  {[
                    "Name",
                    "Site",
                    "Now in",
                    "May enter",
                    "Checked in",
                    "Leaves by",
                    "Time left",
                  ].map((h) => (
                    <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((v) => (
                  <tr key={v.id} className="hover:bg-muted/40">
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        className="text-left font-medium text-primary hover:underline"
                        onClick={() => setOpenId(v.id)}
                      >
                        {v.name}
                      </button>
                      <span className="block text-xs text-muted-foreground">
                        {[
                          v.extra?.category === "contractor" ? "Contractor" : "Visitor",
                          v.extra?.gender,
                          `meeting ${v.host}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </td>
                    <td className="px-3 py-2">{siteName(v.facilityId)}</td>
                    <td className="px-3 py-2">{placeOf(v)}</td>
                    <td className="px-3 py-2">
                      {v.extra?.zones?.map((z) => z.name).join(", ") || "Open areas"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{opsTime(v.checkInAt!)}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {opsTime(new Date(stayEnds(v)).toISOString())}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-2 ${left(v) < 0 ? "font-medium text-orange-700 dark:text-orange-300" : ""}`}
                    >
                      {left(v) < 0 ? `${durationText(-left(v))} over` : durationText(left(v))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <VisitDetailsDialog visitorId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

const answerText = (a: EscalationAnswer) =>
  a.closedAt
    ? `closed by ${a.closedBy}, ${opsTime(a.closedAt)}${a.note ? `. ${a.note}` : ""}`
    : `seen by ${a.acknowledgedBy}, ${opsTime(a.acknowledgedAt!)}`;

function AlertRow({
  alert,
  site,
  hosts,
  now,
}: {
  alert: DueAlert;
  site: string;
  hosts: Array<{ name: string; phone: string }>;
  now: number;
}) {
  const { answerAlert } = useSiteSafety();
  const { currentUser } = useAuth();
  const [isClosing, setIsClosing] = useState(false);
  const me = currentUser?.fullName ?? "Staff";
  const { visitor: v, step, answer } = alert;
  const over = now - stayEnds(v);
  const until = opsTime(new Date(stayEnds(v)).toISOString());
  const text =
    over > 0
      ? `${v.name} is still inside ${site}. The visit was approved until ${until}. Please help them check out at the gate.`
      : `The visit of ${v.name} at ${site} ends at ${until}. Please check out at the gate in time.`;
  const host = hosts.find((h) => h.name.toLowerCase() === v.host.toLowerCase());
  // The first step goes to the visitor and the person they meet, the others to a named contact.
  const people =
    step.when === "before"
      ? [
          { label: v.name, phone: v.phone, email: "" },
          ...(host?.phone ? [{ label: host.name, phone: host.phone, email: "" }] : []),
        ]
      : [{ label: step.name || step.who, phone: step.phone, email: step.email }];
  const links = people.flatMap((p) =>
    Object.entries(messageLinks(p, text, `Visitor at ${site}`)).flatMap(([channel, href]) =>
      href ? [{ channel: channel as "WhatsApp" | "SMS" | "Email", href, to: p.label }] : [],
    ),
  );
  const stamp = () => new Date().toISOString();

  return (
    <li className="space-y-2 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            {v.name}
            {v.demo && <span className="ml-2 text-xs font-normal text-muted-foreground">Demo</span>}
            <span className="font-normal">
              {over > 0
                ? `, ${durationText(over)} over time`
                : `, leaves in ${durationText(-over)}`}
            </span>
          </p>
          <p className="text-muted-foreground">
            Tell: {step.who}
            {step.name && ` (${step.name})`} · {site} · since {opsTime(alert.dueAt)}
          </p>
          {answer && answer.sent.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Opened:{" "}
              {answer.sent.map((s) => `${s.channel} to ${s.to}, ${opsTime(s.at)}`).join("; ")}
            </p>
          )}
          {links.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No phone or email for this step. Add it under Site Rules.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {links.map(({ channel, href, to }) => (
            <Button key={channel + to} asChild size="sm" variant="outline">
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                aria-label={`${channel} to ${to}`}
                onClick={() =>
                  answerAlert(
                    alert,
                    { sent: [{ channel, to, by: me, at: stamp() }] },
                    `${channel} opened for ${to}`,
                  )
                }
              >
                {channel}
                {people.length > 1 && `: ${to}`}
              </a>
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            onClick={() =>
              answerAlert(alert, { acknowledgedBy: me, acknowledgedAt: stamp() }, "seen")
            }
          >
            I am on it
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setIsClosing(!isClosing)}>
            Close
          </Button>
        </div>
      </div>
      {isClosing && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const note = String(new FormData(event.currentTarget).get("note")).trim();
            answerAlert(alert, { closedBy: me, closedAt: stamp(), note }, `closed: ${note}`);
          }}
        >
          <Input
            name="note"
            aria-label="What was done"
            placeholder="What was done"
            required
            maxLength={200}
          />
          <Button type="submit">Save</Button>
        </form>
      )}
    </li>
  );
}
