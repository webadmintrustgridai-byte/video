import { isSampleRecord } from "./anpr/sample-records";
import { isMailAddress, sendMail, type Mail, type MailServer } from "./smtp";

/**
 * The server part of Jira and email. Their keys are private settings of the host and never reach
 * a browser. Only signed-in staff can use it, and it reads and saves with that person's own rights.
 */
const ALLOWED_FROM = [
  "https://gatewatch-integration.vercel.app",
  "https://video-chi-ten.vercel.app",
  "https://gatewatch-mobile.vercel.app",
];
const setting = (name: string) => (process.env[name] ?? "").trim();
const STAFF = ["admin", "security_supervisor", "security_operator"];
/** After this, a send that never finished may be tried again. */
const STUCK_MS = 2 * 60_000;

export interface AlertToSend {
  id: string;
  kind: string;
  title: string;
  text: string;
  place: string;
  facilityId: string;
  at: string;
}
export interface SentAlert extends AlertToSend {
  state: "sending" | "sent" | "failed";
  sentAt: string;
  sentBy: string;
  /** For example SEC-12. */
  ticket: string;
  ticketUrl: string;
  mailedTo: number;
  problem: string;
}

function jira() {
  // Any link of the Jira site will do. Only the site itself is used.
  const link = setting("JIRA_URL");
  const site = /^(?:https:\/\/)?([a-z0-9.-]+)(?:\/|$)/i.exec(link)?.[1] ?? "";
  const url = site.includes(".") ? `https://${site}` : "";
  const [email, token, project] = ["JIRA_EMAIL", "JIRA_API_TOKEN", "JIRA_PROJECT_KEY"].map(setting);
  if (!url || !email || !token || !project) return null;
  const headers = {
    authorization: `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`,
    accept: "application/json",
    "content-type": "application/json",
  };
  return { url, project, headers, issueType: setting("JIRA_ISSUE_TYPE") || "Task" };
}
function mailServer(): (MailServer & { from: string }) | null {
  const [host, user, password] = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"].map(setting);
  if (!host || !user || !password) return null;
  const from = setting("SMTP_FROM") || user;
  return { host, user, password, from, port: Number(setting("SMTP_PORT") || 465) };
}

const JIRA_SAYS: Record<number, string> = {
  401: "Jira did not accept the email and API token",
  403: "This Jira user may not do this",
  404: "Jira does not know this project key",
};
async function askJira(path: string, body?: unknown): Promise<Record<string, unknown>> {
  const to = jira()!;
  const answer = await fetch(`${to.url}/rest/api/3/${path}`, {
    method: body ? "POST" : "GET",
    headers: to.headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    throw new Error("Jira does not answer. Check the site address");
  });
  if (!answer.ok) {
    const said = (await answer.json().catch(() => null)) as {
      errors?: Record<string, string>;
    } | null;
    const why = Object.values(said?.errors ?? {})
      .join(". ")
      .slice(0, 200);
    throw new Error(
      JIRA_SAYS[answer.status] ?? `Jira answered ${answer.status}${why ? `: ${why}` : ""}`,
    );
  }
  return (await answer.json()) as Record<string, unknown>;
}

const alertLines = (a: AlertToSend) => [
  a.text,
  `Place: ${a.place || "Not known"}`,
  `Time: ${new Date(a.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}`,
  "Open the Command Center to see it and answer it.",
];

async function makeTicket(alert: AlertToSend) {
  const to = jira()!;
  const made = await askJira("issue", {
    fields: {
      project: { key: to.project },
      issuetype: { name: to.issueType },
      summary: [alert.title, alert.place].filter(Boolean).join(" - ").slice(0, 240),
      labels: ["gatewatch", alert.kind.replace(/[^a-z0-9-]/gi, "-")],
      description: {
        type: "doc",
        version: 1,
        content: alertLines(alert)
          .filter(Boolean)
          .map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
      },
    },
  });
  const key = String(made["key"] ?? "");
  return { ticket: key, ticketUrl: `${to.url}/browse/${key}` };
}

/** Talks to the database as the person who asked, so its rules decide what is allowed. */
function database(token: string) {
  const url = process.env["VITE_SUPABASE_URL"] ?? "";
  const key = process.env["VITE_SUPABASE_ANON_KEY"] ?? "";
  const ask = async (path: string, body?: unknown) => {
    const answer = await fetch(`${url}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        apikey: key,
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10_000),
    });
    const data: unknown = await answer.json().catch(() => null);
    if (!answer.ok) {
      throw new Error(String((data as Record<string, unknown> | null)?.["message"] ?? "refused"));
    }
    return data;
  };
  return {
    isReady: Boolean(url && key),
    user: async () => (await ask("/auth/v1/user")) as { email?: string },
    role: async () => (await ask("/rest/v1/rpc/get_current_user_role", {})) as string | null,
    saved: async (id: string) =>
      (
        (await ask(
          `/rest/v1/app_records?collection=eq.sent_alerts&id=eq.${encodeURIComponent(id)}&select=data,version`,
        )) as Array<{ data: SentAlert; version: number }>
      )[0],
    save: async (record: SentAlert, expected: number | null) =>
      (await ask("/rest/v1/rpc/save_app_record", {
        kind: "sent_alerts",
        record_id: record.id,
        record,
        expected,
      })) as number,
    contacts: async () => {
      const rows = (await ask(
        "/rest/v1/app_records?collection=eq.organizations&select=data&order=created_at.asc",
      )) as Array<{ data: { securityContacts?: Array<{ email?: string; facilityId?: string }> } }>;
      return rows.flatMap((r) => {
        const [main, ...team] = r.data.securityContacts ?? [];
        return team.length > 0 ? team : main ? [main] : [];
      });
    },
  };
}
type Database = ReturnType<typeof database>;

function readAlert(input: unknown): AlertToSend | null {
  const from = (input ?? {}) as Record<string, unknown>;
  const text = (name: string, most: number) =>
    typeof from[name] === "string" ? from[name].replace(/\s+/g, " ").trim().slice(0, most) : "";
  const alert: AlertToSend = {
    id: text("id", 121),
    kind: text("kind", 40),
    title: text("title", 200),
    text: text("text", 1000),
    place: text("place", 120),
    facilityId: text("facilityId", 60),
    at: text("at", 40),
  };
  const isGood = alert.id && alert.id.length <= 120 && alert.title && Date.parse(alert.at) > 0;
  return isGood ? alert : null;
}

async function sendAlert(alert: AlertToSend, db: Database, by: string, again: boolean) {
  // Samples never leave this system, also when an older open page asks for it.
  if (isSampleRecord(alert.id, alert.facilityId)) return { already: true };
  const before = await db.saved(alert.id);
  const isStuck =
    before?.data.state === "sending" && Date.now() - Date.parse(before.data.sentAt) > STUCK_MS;
  if (before && !(isStuck || (again && before.data.state === "failed"))) {
    return { already: true, alert: before.data };
  }
  let record: SentAlert = {
    ...alert,
    ticket: before?.data.ticket ?? "",
    ticketUrl: before?.data.ticketUrl ?? "",
    mailedTo: before?.data.mailedTo ?? 0,
    state: "sending",
    sentAt: new Date().toISOString(),
    sentBy: by,
    problem: "",
  };
  // Written down first. When two screens send the same alert at once, only one of them gets here.
  let version: number;
  try {
    version = await db.save(record, before?.version ?? null);
  } catch (error) {
    if (/just changed this/.test(String(error))) return { already: true };
    throw error;
  }

  const problems: string[] = [];
  const attempt = async (run: () => Promise<Partial<SentAlert>>) => {
    try {
      record = { ...record, ...(await run()) };
    } catch (error) {
      problems.push(error instanceof Error ? error.message : "Not sent");
    }
  };
  if (jira() && !record.ticket) await attempt(() => makeTicket(alert));
  const mail = mailServer();
  if (mail && record.mailedTo === 0) {
    await attempt(async () => {
      const people = (await db.contacts()).filter(
        (c) => !c.facilityId || !alert.facilityId || c.facilityId === alert.facilityId,
      );
      const to = [...new Set(people.map((c) => c.email ?? ""))].filter(isMailAddress).slice(0, 20);
      if (to.length === 0) throw new Error("Nobody in the security team has an email address");
      const letter: Mail = {
        from: mail.from,
        to,
        subject: alert.title,
        text: [alert.title, "", ...alertLines(alert), record.ticketUrl].filter(Boolean).join("\n"),
      };
      await sendMail(mail, letter);
      return { mailedTo: to.length };
    });
  }
  record = {
    ...record,
    state: problems.length > 0 ? "failed" : "sent",
    problem: problems.join(". "),
  };
  await db.save(record, version);
  return { already: false, alert: record };
}

export async function handleConnect(request: Request): Promise<Response> {
  const origin = request.headers.get("origin") ?? "";
  const headers: Record<string, string> = { "cache-control": "no-store", vary: "origin" };
  if (ALLOWED_FROM.includes(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "authorization, content-type";
  }
  const answer = (status: number, body: object) => Response.json(body, { status, headers });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return answer(405, { error: "Not possible" });

  const token = /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  const db = database(token);
  if (!db.isReady) return answer(503, { error: "The database is not connected" });
  let role: string | null = null;
  let by = "";
  try {
    if (token) [by, role] = [(await db.user()).email ?? "", await db.role()];
  } catch {
    // Not a valid sign-in.
  }
  if (!role || !STAFF.includes(role)) return answer(401, { error: "Sign in first" });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    if (body?.["action"] === "status") {
      return answer(200, {
        jira: jira() ? { project: jira()!.project, url: jira()!.url } : null,
        email: mailServer() ? { from: mailServer()!.from } : null,
      });
    }
    if (body?.["action"] === "test") {
      if (role !== "admin") return answer(403, { error: "Only an administrator can test this" });
      if (body["what"] === "jira") {
        if (!jira()) return answer(200, { ok: false, text: "The Jira settings are not filled in" });
        const project = await askJira(`project/${encodeURIComponent(jira()!.project)}`);
        const types = ((project["issueTypes"] ?? []) as Array<{ name: string; subtask?: boolean }>)
          .filter((t) => !t.subtask)
          .map((t) => t.name);
        const { issueType } = jira()!;
        if (types.length > 0 && !types.includes(issueType)) {
          const text = `This project has no type ${issueType}. Set JIRA_ISSUE_TYPE to: ${types.join(", ")}`;
          return answer(200, { ok: false, text });
        }
        return answer(200, { ok: true, text: `Jira answers. Project: ${String(project["name"])}` });
      }
      const mail = mailServer();
      if (!mail) return answer(200, { ok: false, text: "The email settings are not filled in" });
      await sendMail(mail, null);
      return answer(200, { ok: true, text: "The mail server accepts the sign-in" });
    }
    if (body?.["action"] === "alert") {
      const alert = readAlert(body["alert"]);
      if (!alert) return answer(400, { error: "This alert is not complete" });
      if (!jira() && !mailServer()) return answer(409, { error: "Nothing is connected yet" });
      return answer(200, await sendAlert(alert, db, by, body["again"] === true));
    }
    return answer(400, { error: "Unknown request" });
  } catch (error) {
    const text = error instanceof Error ? error.message : "Not possible just now";
    if (body?.["action"] === "test") return answer(200, { ok: false, text });
    return answer(502, {
      error: /Unknown kind of record/.test(text)
        ? "The database needs docs/database/update-now.sql first"
        : text,
    });
  }
}
