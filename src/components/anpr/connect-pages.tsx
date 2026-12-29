import {
  CheckCircle2,
  Database,
  ExternalLink,
  Mail,
  MessageCircle,
  PlugZap,
  RefreshCw,
  Ticket,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  askConnect,
  useConnectStatus,
  useSentAlerts,
  type SentAlert,
} from "@/lib/anpr/connect-client";
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import { whatsappLink, whatsappNumber } from "@/lib/anpr/site-gates";
import { getSupabaseClient } from "@/lib/anpr/supabase-client";
import { isShared } from "@/lib/anpr/use-shared-list";

import { opsPanel, opsTableBox, opsTableHead, PageHeader, StatRow } from "./ops-ui";

const pill = (isOn: boolean) =>
  `inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
    isOn
      ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
      : "bg-muted text-muted-foreground"
  }`;

function Connection({
  title,
  icon: Icon,
  isOn,
  state,
  children,
}: {
  title: string;
  icon: LucideIcon;
  isOn: boolean;
  state: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={`${opsPanel} flex flex-col gap-3`}>
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <h2 className="min-w-0 flex-1 text-base font-semibold">{title}</h2>
        <span className={pill(isOn)}>{state}</span>
      </div>
      {children}
    </section>
  );
}

const SETTINGS = {
  jira: [
    ["JIRA_URL", "Your Jira address, https://yourcompany.atlassian.net"],
    ["JIRA_EMAIL", "The email of the Jira user"],
    ["JIRA_API_TOKEN", "The API token of that user"],
    ["JIRA_PROJECT_KEY", "The project for alerts, for example SEC"],
  ],
  email: [
    ["SMTP_HOST", "The mail server, for example smtp.gmail.com"],
    ["SMTP_USER", "The email address that sends"],
    ["SMTP_PASSWORD", "Its app password"],
  ],
} as const;

function Keys({ what }: { what: keyof typeof SETTINGS }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-medium text-primary">How to connect it</summary>
      <p className="mt-2 text-muted-foreground">
        On Vercel, open the project gatewatch-integration, then Settings, Environment Variables. Add
        these, then publish the app again. They stay on the server and are never shown here.
      </p>
      <dl className="mt-2 space-y-1.5">
        {SETTINGS[what].map(([name, text]) => (
          <div key={name}>
            <dt className="break-all font-mono text-xs font-semibold">{name}</dt>
            <dd className="text-muted-foreground">{text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** Where alerts go: a Jira ticket, an email, and the WhatsApp number people can reach. */
export function Messages({ onSites, onTeam }: { onSites: () => void; onTeam: () => void }) {
  const { status, problem } = useConnectStatus();
  const { sent } = useSentAlerts();
  const { facilities } = useFacilities();
  const [busy, setBusy] = useState("");
  const list = [...sent].sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  const failed = list.filter((s) => s.state === "failed");
  const numbers = facilities.flatMap((f) => {
    const number = whatsappNumber(f.rules?.helpWhatsapp ?? "");
    return number ? [{ site: f.name, number }] : [];
  });

  const run = async (name: string, action: () => Promise<{ ok: boolean; text: string }>) => {
    setBusy(name);
    try {
      const { ok, text } = await action();
      (ok ? toast.success : toast.error)(text);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Not possible just now");
    }
    setBusy("");
  };
  const test = (what: "jira" | "email") =>
    run(what, () => askConnect<{ ok: boolean; text: string }>({ action: "test", what }));
  const again = (alert: SentAlert) =>
    run(alert.id, async () => {
      const result = await askConnect<{ alert?: SentAlert }>({
        action: "alert",
        alert,
        again: true,
      });
      const ok = result.alert?.state === "sent";
      return { ok, text: ok ? "Sent" : result.alert?.problem || "Another screen is sending it" };
    });
  const testButton = (what: "jira" | "email") => (
    <Button
      type="button"
      className="mt-auto h-10 self-start"
      disabled={busy !== "" || !status?.[what]}
      onClick={() => void test(what)}
    >
      <PlugZap className="size-4" aria-hidden="true" />
      {busy === what ? "Testing…" : `Test ${what === "jira" ? "Jira" : "email"}`}
    </Button>
  );
  const table = (items: SentAlert[]) =>
    tableOf(items, [
      ["Alert", (s) => s.title],
      ["Place", (s) => s.place],
      ["Time", (s) => detailTime(s.at)],
      ["Jira ticket", (s) => s.ticket],
      ["Emailed to", (s) => s.mailedTo],
      ["Problem", (s) => s.problem],
    ]);

  return (
    <>
      <PageHeader
        title="Jira, email & WhatsApp"
        description="A major alert becomes one Jira ticket and one email to the security team."
      />
      <StatRow
        label="Alerts sent on"
        stats={[
          {
            label: "Jira tickets",
            value: list.filter((s) => s.ticket).length,
            icon: Ticket,
            tone: "navy",
            details: () => table(list.filter((s) => s.ticket)),
          },
          {
            label: "Alerts emailed",
            value: list.filter((s) => s.mailedTo > 0).length,
            icon: Mail,
            details: () => table(list.filter((s) => s.mailedTo > 0)),
          },
          {
            label: "Not sent",
            value: failed.length,
            icon: PlugZap,
            alert: failed.length > 0,
            details: () => table(failed),
          },
        ]}
      />
      {problem && (
        <p role="status" className={`${opsPanel} text-sm`}>
          Jira and email cannot be checked here: {problem}.
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-3">
        <Connection
          title="Jira"
          icon={Ticket}
          isOn={Boolean(status?.jira)}
          state={status?.jira ? "Settings filled in" : "Not connected"}
        >
          <p className="text-sm text-muted-foreground">
            Tickets are made for: a watchlist vehicle, a visitor who stays too long, a High or
            Critical incident, and a camera that stops.
          </p>
          {status?.jira && (
            <p className="break-all text-sm">
              Project <strong>{status.jira.project}</strong> at {status.jira.url}
            </p>
          )}
          <Keys what="jira" />
          {testButton("jira")}
        </Connection>
        <Connection
          title="Email"
          icon={Mail}
          isOn={Boolean(status?.email)}
          state={status?.email ? "Settings filled in" : "Not connected"}
        >
          <p className="text-sm text-muted-foreground">
            The same alerts go to everyone in the security team.{" "}
            <button type="button" className="font-medium text-primary underline" onClick={onTeam}>
              Open the security team
            </button>
          </p>
          {status?.email && <p className="break-all text-sm">Sent from {status.email.from}</p>}
          <Keys what="email" />
          {testButton("email")}
        </Connection>
        <Connection
          title="WhatsApp"
          icon={MessageCircle}
          isOn={numbers.length > 0}
          state={numbers.length > 0 ? `${numbers.length} added` : "No number yet"}
        >
          <p className="text-sm text-muted-foreground">
            Visitors get a button on their pass. They can call security live or send a video of what
            is happening. It arrives on the phone with this number.
          </p>
          <ul className="space-y-2 text-sm">
            {numbers.map((n) => (
              <li key={n.site} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-words">
                  <strong>{n.site}</strong> +{n.number}
                </span>
                <a
                  href={whatsappLink(n.number, "Test from the setup")}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary underline"
                >
                  Test
                  <span className="sr-only"> the number of {n.site}</span>
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            className="mt-auto h-10 self-start"
            onClick={onSites}
          >
            Write the number at each location
          </Button>
        </Connection>
      </div>
      <section aria-label="Alerts sent" className={opsPanel}>
        <h2 className="text-base font-semibold">Alerts sent</h2>
        {list.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No alert has been sent yet.</p>
        ) : (
          <div className={opsTableBox}>
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className={opsTableHead}>
                <tr>
                  {["Alert", "Time", "Jira ticket", "Email", ""].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2.5 font-medium">
                      {h || <span className="sr-only">Send again</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {list.slice(0, 200).map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2.5">
                      <span className="block font-medium">{s.title}</span>
                      <span className="text-xs text-muted-foreground">{s.place}</span>
                      {s.problem && (
                        <span className="block text-xs text-red-700 dark:text-red-300">
                          {s.problem}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">{detailTime(s.at)}</td>
                    <td className="px-3 py-2.5">
                      {s.ticket ? (
                        <a
                          href={s.ticketUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-primary underline"
                        >
                          {s.ticket}
                        </a>
                      ) : (
                        "None"
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {s.mailedTo > 0 ? `${s.mailedTo} people` : "None"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {s.state === "failed" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy !== ""}
                          onClick={() => void again(s)}
                        >
                          Send again
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

/** What the database keeps, and in which table. `kind` is a kind of record in app_records. */
const KEPT: Array<{ name: string; table: string; kind?: string }> = [
  { name: "Company locations", table: "company_locations" },
  { name: "Gates", table: "company_gates" },
  { name: "IP cameras", table: "ip_cameras" },
  { name: "Employees", table: "app_records", kind: "employees" },
  { name: "Vehicles", table: "app_records", kind: "vehicles" },
  { name: "Whose vehicle it is", table: "app_records", kind: "vehicle_associations" },
  { name: "Visitors", table: "visitors" },
  { name: "Registrations", table: "registrations" },
  { name: "Alerts", table: "app_records", kind: "alerts" },
  { name: "Incidents", table: "app_records", kind: "incident_cases" },
  { name: "Staff logins", table: "user_profiles" },
];
type Count = number | "missing" | "error";

/** Whether the shared database answers, and how many records each list holds. */
export function DatabaseStatus() {
  const [counts, setCounts] = useState<Record<string, Count> | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const shared = isShared();

  const check = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !shared) return;
    setIsChecking(true);
    const found = await Promise.all(
      KEPT.map(async ({ name, table, kind }): Promise<[string, Count]> => {
        const all = client.from(table).select("*", { count: "exact", head: true });
        const { count, error, status } = await (kind ? all.eq("collection", kind) : all);
        return [name, error ? (status === 404 ? "missing" : "error") : (count ?? 0)];
      }),
    );
    setCounts(Object.fromEntries(found));
    setIsChecking(false);
  }, [shared]);
  useEffect(() => void check(), [check]);

  const values = Object.values(counts ?? {});
  const answers = values.some((v) => typeof v === "number");
  const isMissing = values.includes("missing");
  return (
    <section aria-label="Shared database" className={`${opsPanel} space-y-3`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Database className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">This system&apos;s own database</h2>
          <p className="text-sm text-muted-foreground">
            Supabase. Every app uses the same records.
          </p>
        </div>
        <span className={pill(answers)}>
          {!shared
            ? "Not connected: records stay in this browser"
            : !counts
              ? "Checking…"
              : answers
                ? "Connected"
                : "Not answering"}
        </span>
        {shared && (
          <Button
            type="button"
            variant="outline"
            className="h-10"
            disabled={isChecking}
            onClick={() => void check()}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Check again
          </Button>
        )}
      </div>
      {isMissing && (
        <p
          role="status"
          className="rounded-lg bg-amber-500/15 px-3 py-2 text-sm text-amber-900 dark:text-amber-200"
        >
          Some tables are not made yet. Run docs/database/update-now.sql once in the Supabase SQL
          Editor. Everything else keeps working until then.
        </p>
      )}
      {counts && (
        <div className={opsTableBox}>
          <table className="w-full text-left text-sm">
            <thead className={opsTableHead}>
              <tr>
                {["What", "Table", "Records"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2.5 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {KEPT.map(({ name, table, kind }) => {
                const count = counts[name];
                return (
                  <tr key={name}>
                    <td className="px-3 py-2 font-medium">{name}</td>
                    <td className="break-all px-3 py-2 font-mono text-xs text-muted-foreground">
                      {kind ? `${table} / ${kind}` : table}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {typeof count === "number" ? (
                        <span className="inline-flex items-center gap-1.5">
                          <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
                          {count}
                        </span>
                      ) : count === "missing" ? (
                        "Not made yet"
                      ) : (
                        "Not allowed or no answer"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
