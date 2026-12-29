import { createServer, type AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleConnect } from "@/lib/connect-server";
import { isMailAddress, sendMail } from "@/lib/smtp";

const ALERT = {
  id: "ALERT-1",
  kind: "watchlist",
  title: "Watchlist vehicle TN 01",
  text: "Stolen",
  place: "Main gate",
  facilityId: "",
  at: new Date().toISOString(),
};
/** A small copy of the database and of Jira. */
function world(role: string | null = "security_operator") {
  const saved = new Map<string, { data: Record<string, unknown>; version: number }>();
  const tickets: Array<Record<string, unknown>> = [];
  let jiraStatus = 201;
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (url.includes("jira.test")) {
      if (jiraStatus >= 400) return Response.json({}, { status: jiraStatus });
      if (url.includes("/project/")) {
        return Response.json({ name: "Security", issueTypes: [{ name: "Task" }, { name: "Bug" }] });
      }
      tickets.push(body);
      return Response.json({ key: `SEC-${tickets.length}` });
    }
    if (url.endsWith("/auth/v1/user")) return Response.json({ email: "guard@example.com" });
    if (url.endsWith("get_current_user_role")) return Response.json(role);
    if (url.includes("save_app_record")) {
      const id = String(body["record_id"]);
      const old = saved.get(id);
      if (old && old.version !== body["expected"]) {
        return Response.json(
          { message: "Someone else just changed this. Check it and try again" },
          { status: 400 },
        );
      }
      saved.set(id, {
        data: body["record"] as Record<string, unknown>,
        version: (old?.version ?? 0) + 1,
      });
      return Response.json(saved.get(id)!.version);
    }
    const row = saved.get(decodeURIComponent(/id=eq\.([^&]*)/.exec(url)?.[1] ?? ""));
    return Response.json(row ? [row] : []);
  });
  vi.stubGlobal("fetch", fetch);
  return { saved, tickets, setJira: (status: number) => (jiraStatus = status) };
}
const ask = (body: object, headers: Record<string, string> = { authorization: "Bearer t" }) =>
  handleConnect(
    new Request("http://localhost/api/connect", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://db.test");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "public");
  vi.stubEnv("JIRA_URL", "https://jira.test/");
  vi.stubEnv("JIRA_EMAIL", "bot@example.com");
  vi.stubEnv("JIRA_API_TOKEN", "secret-token");
  vi.stubEnv("JIRA_PROJECT_KEY", "SEC");
  for (const name of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"]) vi.stubEnv(name, "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("The server part of Jira and email", () => {
  it("answers nobody who is not signed-in staff", async () => {
    world("client");
    expect((await ask({ action: "status" })).status).toBe(401);
    world(null);
    expect((await ask({ action: "status" })).status).toBe(401);
    world();
    expect((await ask({ action: "status" }, {})).status).toBe(401);
  });

  it("never gives a key away", async () => {
    world();
    const text = await (await ask({ action: "status" })).text();
    expect(JSON.parse(text)).toEqual({
      jira: { project: "SEC", url: "https://jira.test" },
      email: null,
    });
    expect(text).not.toContain("secret-token");
  });

  it("makes one ticket, also when several screens send the alert at once", async () => {
    const { tickets, saved } = world();
    await Promise.all([1, 2, 3].map(() => ask({ action: "alert", alert: ALERT })));
    await ask({ action: "alert", alert: ALERT, again: true });
    expect(tickets).toHaveLength(1);
    expect(saved.get("ALERT-1")!.data).toMatchObject({ state: "sent", ticket: "SEC-1" });
  });

  it("sends nothing about sample records", async () => {
    const { tickets, saved } = world();
    const site = "de30da7a-0001-4000-8000-000000000001";
    await ask({ action: "alert", alert: { ...ALERT, id: "OVERSTAY-1", facilityId: site } });
    await ask({ action: "alert", alert: { ...ALERT, id: "DEMO-ALERT-1", facilityId: "" } });
    await ask({ action: "alert", alert: { ...ALERT, id: "OVERSTAY-de30da7a-1", facilityId: "" } });
    expect(tickets).toHaveLength(0);
    expect(saved.size).toBe(0);
  });

  it("writes down why it failed, and can be sent again", async () => {
    const { tickets, saved, setJira } = world();
    setJira(401);
    await ask({ action: "alert", alert: ALERT });
    expect(saved.get("ALERT-1")!.data).toMatchObject({
      state: "failed",
      problem: "Jira did not accept the email and API token",
    });
    setJira(201);
    await ask({ action: "alert", alert: ALERT, again: true });
    expect(tickets).toHaveLength(1);
    expect(saved.get("ALERT-1")!.data).toMatchObject({ state: "sent", problem: "" });
  });

  it("lets only an administrator test, and refuses a half alert", async () => {
    world();
    expect((await ask({ action: "test", what: "jira" })).status).toBe(403);
    expect((await ask({ action: "alert", alert: { id: "x" } })).status).toBe(400);
    world("admin");
    expect(await (await ask({ action: "test", what: "jira" })).json()).toEqual({
      ok: true,
      text: "Jira answers. Project: Security",
    });
  });
});

describe("Filling in Jira", () => {
  it("accepts any link of the Jira site", async () => {
    for (const link of [
      "jira.test",
      "https://jira.test/jira/software/projects/SEC/boards/1",
      " https://jira.test/ ",
    ]) {
      vi.stubEnv("JIRA_URL", link);
      world();
      expect(await (await ask({ action: "status" })).json()).toMatchObject({
        jira: { url: "https://jira.test" },
      });
    }
    vi.stubEnv("JIRA_URL", "my jira");
    expect(await (await ask({ action: "status" })).json()).toMatchObject({ jira: null });
  });

  it("says which types the project has when the chosen one is missing", async () => {
    vi.stubEnv("JIRA_ISSUE_TYPE", "Incident");
    world("admin");
    expect(await (await ask({ action: "test", what: "jira" })).json()).toEqual({
      ok: false,
      text: "This project has no type Incident. Set JIRA_ISSUE_TYPE to: Task, Bug",
    });
  });
});

describe("Email", () => {
  it("accepts only plain addresses", () => {
    expect(isMailAddress("a@b.com")).toBe(true);
    expect(isMailAddress("a@b.com>\r\nRCPT TO:<c@d.com")).toBe(false);
  });

  it("never sends the password over a connection that is not encrypted", async () => {
    const heard: string[] = [];
    const server = createServer((socket) => {
      socket.write("220 hello\r\n");
      socket.on("data", (part) => {
        heard.push(part.toString());
        socket.write(
          part.toString().startsWith("EHLO") ? "250-test\r\n250 ok\r\n" : "502 not here\r\n",
        );
      });
      socket.on("error", () => {});
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    await expect(
      sendMail({ host: "127.0.0.1", port, user: "me", password: "hidden" }, null),
    ).rejects.toThrow("The mail server answered 502");
    server.close();
    expect(heard.join("")).toBe("EHLO gatewatch\r\nSTARTTLS\r\n");
  });
});
