import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import jsQR from "jsqr";
import qrcode from "qrcode-generator";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlatformProviders } from "@/components/anpr/platform-providers";
import { RegistrationsTab } from "@/components/anpr/registrations-tab";
import { VisitorApp } from "@/components/anpr/visitor-app";
import { VisitorsTab } from "@/components/anpr/visitors-tab";
import { APPS_SCRIPT_STORAGE_KEY } from "@/lib/anpr/apps-script-client";
import { isBadgeCode } from "@/lib/anpr/badge";
import { readHostLink } from "@/lib/anpr/registration";
import { saveSheetSession, type StaffRow } from "@/lib/anpr/sheet-session";

import { sheetServer } from "./sheet-server";

type Row = Record<string, unknown>;
const URL_ = "http://localhost:54398/exec";
const SHEET = "test-deployment-id-1234567890";
const DAY = 86_400_000;
let server: ReturnType<typeof sheetServer>;
let admin: string;
let link: string;
const post = (action: string, body: Row = {}) =>
  JSON.parse(
    (server.sandbox["doPost"] as (e: unknown) => string)({
      postData: { contents: JSON.stringify({ action, ...body }) },
    }),
  ) as { ok: boolean; data?: Row; error?: string };
const addHost = (more: Row = {}, session = admin) =>
  post("addHost", {
    session,
    sheet: SHEET,
    host: { facility_id: "site-a", name: "Ravi Sample", email: "ravi@test.in", ...more },
  });
const person = (more: Row = {}) => ({
  name: "Asha Sample",
  phone: "9876543210",
  host: "ravi sample",
  purpose: "Meeting",
  visitor_type: "Vendor",
  visit_at: new Date(Date.now() + DAY).toISOString(),
  ...more,
});
const register = (more: Row = {}) =>
  post("register", { link, type: "visitor", consent: true, person: person(more) });
const visits = () =>
  post("listRecords", { session: admin, tables: ["visitors"] }).data!["visitors"] as Row[];
const only = () =>
  (post("listRegistrations", { session: admin }).data!["registrations"] as Row[])[0]!;
const codeFromMail = () => /\.([a-f0-9]{40})\n/.exec(server.mails.at(-1)!.body)![1]!;
const checkIn = () => {
  const v = visits()[0]!;
  return post("updateRecord", {
    session: admin,
    table: "visitors",
    id: v["id"],
    version: v["version"],
    changes: { status: "inside", host_approval: "approved" },
  });
};

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "";
  window.scrollTo = vi.fn();
  server = sheetServer();
  vi.stubGlobal("fetch", server.fetchFn);
  localStorage.setItem(APPS_SCRIPT_STORAGE_KEY, JSON.stringify({ webAppUrl: URL_, apiKey: "" }));
  (server.sandbox["createAdminCode"] as () => void)();
  const code = /code: (\S+)/.exec(server.logs.at(-1) ?? "")![1];
  const email = "poojasri@trustgrid.ai";
  const answer = post("signIn", { email, code, password: "admin test phrase" }).data!;
  admin = String(answer["session"]);
  saveSheetSession({
    url: URL_,
    session: admin,
    until: Date.now() + 3_600_000,
    staff: answer["staff"] as StaffRow,
  });
  post("addRecords", {
    session: admin,
    table: "manufacturing_facilities",
    rows: [{ id: "site-a", facility_id: "A", name: "Plant A" }],
  });
  const links = post("setRegistrationLink", { session: admin, facility_id: "site-a", on: true });
  link = String(links.data!["site-a"]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = "";
});

describe("asking the host", () => {
  it("lets a visitor in only after the host approves from the email", () => {
    expect(addHost().ok).toBe(true);
    expect(register().data).toMatchObject({ status: "host_waiting", visitor_type: "Vendor" });
    expect(server.mails).toMatchObject([{ to: "ravi@test.in" }]);
    expect(server.mails[0]!.body).toContain(`https://gatewatch-visitor.vercel.app/#host:${SHEET}.`);
    // A browser cannot mark a visit as approved by itself.
    expect(checkIn().error).toMatch(/has not approved/);

    const code = codeFromMail();
    const seen = post("hostVisit", { code }).data!;
    expect(seen).toMatchObject({ name: "Asha Sample", status: "waiting", site: "Plant A" });
    expect(JSON.stringify(seen)).not.toMatch(/9876543210|GW-/);
    expect(JSON.stringify(only())).not.toContain("host_code_hash");
    const approved = post("hostDecision", { code, approve: true });
    expect(approved.data).toMatchObject({ status: "approved" });
    expect(JSON.stringify(approved)).not.toMatch(/9876543210|GW-/);
    expect(post("hostDecision", { code, approve: false, note: "No" }).error).toMatch(/already/);
    expect(checkIn().ok).toBe(true);
  });

  it("closes a rejected visit and tells the visitor why", () => {
    addHost();
    const pass = register().data!["pass_number"];
    const code = codeFromMail();
    expect(post("hostDecision", { code, approve: false }).error).toBe("Enter a reason");
    post("hostDecision", { code, approve: false, note: "Not this week" });
    expect(visits()).toMatchObject([{ status: "denied", host_approval: "refused" }]);
    const mine = post("myRegistration", { pass, phone: "9876543210" });
    expect(mine.data).toMatchObject({ status: "denied", note: "Not this week" });
    expect(register().ok).toBe(true);
  });

  it("asks again after a change, and the old email stops working", () => {
    addHost();
    const pass = register().data!["pass_number"];
    const old = codeFromMail();
    post("hostDecision", { code: old, approve: true });
    const change = { pass, phone: "9876543210", person: person({ purpose: "Audit" }) };
    expect(post("changeMyRegistration", change).data).toMatchObject({ status: "host_waiting" });
    expect(checkIn().error).toMatch(/has not approved/);
    expect(post("hostVisit", { code: old }).error).toMatch(/no longer works/);
    expect(server.mails).toHaveLength(2);
  });

  it("lets a supervisor answer when the name is not known, without telling the visitor", () => {
    addHost();
    const known = register().data!;
    const unknown = register({ phone: "9876543211", host: "Nobody Here" }).data!;
    expect(unknown["status"]).toBe(known["status"]);
    expect(server.mails).toHaveLength(1);
    expect(only()).toMatchObject({ host_emailed: "no", status: "waiting" });
    const { id, version } = only();
    expect(post("reviewRegistration", { session: admin, id, version, approve: true }).ok).toBe(
      true,
    );
    expect(visits()[0]).toMatchObject({ host_approval: "approved" });
  });

  it("does not ask at a location without hosts", () => {
    expect(register().data).toMatchObject({ status: "expected" });
    expect(server.mails).toHaveLength(0);
    expect(checkIn().ok).toBe(true);
  });

  it("keeps the registration when the email cannot be sent, and limits emails", () => {
    addHost();
    const mail = server.sandbox["MailApp"] as { sendEmail: () => void };
    const works = mail.sendEmail;
    mail.sendEmail = () => {
      throw new Error("Service invoked too many times");
    };
    expect(register().data).toMatchObject({ status: "host_waiting" });
    expect(only()["host_emailed"]).toBe("no");
    mail.sendEmail = works;
    for (let i = 0; i < 25; i++) register({ phone: `98765000${10 + i}` });
    expect(server.mails.length).toBeLessThan(20);
  });

  it("puts no links typed by a visitor into the email", () => {
    addHost();
    register({ name: "Asha http://evil.test", purpose: "See evil.test/login\nnow" });
    expect(server.mails[0]!.body.match(/http/g)).toHaveLength(2);
    expect(server.mails[0]!.body).not.toMatch(/evil\.test|:\/\/evil/);
  });

  it("lets only an admin change the hosts", () => {
    const staff = { email: "s@test.in", full_name: "Test S", role: "security_supervisor" };
    const added = post("addStaff", {
      session: admin,
      staff: { ...staff, location_ids: ["site-a"] },
    });
    const signIn = { email: staff.email, code: added.data!["code"], password: "test phrase 12" };
    const supervisor = String(post("signIn", signIn).data!["session"]);
    expect(addHost({}, supervisor).error).toMatch(/role does not allow/);
    expect(post("listHosts").error).toBe("Sign in again");
    expect(addHost({ email: "not an email" }).error).toBe("Check the email address");
    addHost();
    expect(addHost({ email: "other@test.in" }).error).toMatch(/already on the list/);
    expect(post("listHosts", { session: supervisor }).data).toHaveLength(1);
    expect(
      post("deleteRecord", { session: admin, table: "manufacturing_facilities", id: "site-a" }).ok,
    ).toBe(false);
  });

  it("refuses an unknown visitor type", () => {
    expect(register({ visitor_type: "Boss" }).error).toBe("Choose the type of visitor");
    expect(register({ visitor_type: "" }).data).toMatchObject({ visitor_type: "Guest" });
  });
});

it("adds the new columns to a sheet that already has records", () => {
  register();
  for (const tab of ["VISITORS", "REGISTRATIONS"]) {
    const { rows } = server.tabs.get(tab)!;
    const old = rows[0]!.indexOf("visitor_type");
    rows.forEach((row) => row.splice(old));
  }
  expect(visits()).toMatchObject([{ name: "Asha Sample", visitor_type: null }]);
  expect(server.tabs.get("VISITORS")!.rows[0]!.slice(-2)).toEqual([
    "visitor_type",
    "host_approval",
  ]);
  expect(checkIn().ok).toBe(true);
});

it("goes from the hosts list to the email page to the gate", async () => {
  render(<RegistrationsTab />, { wrapper: PlatformProviders });
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  await screen.findByLabelText("Host name");
  type("Host name", "Ravi Sample");
  type("Host email", "ravi@test.in");
  fireEvent.click(screen.getByRole("button", { name: "Add host" }));
  await screen.findByText("Ravi Sample");
  cleanup();

  server.props.set("SHEET_LINK", SHEET); // The test address has no Google ID
  register();
  render(<RegistrationsTab />, { wrapper: PlatformProviders });
  await screen.findByText(/host emailed, no answer yet/);
  cleanup();

  window.location.hash = `#host:${encodeURIComponent(URL_)}.${codeFromMail()}`;
  render(<VisitorApp />);
  await screen.findByRole("heading", { name: "Asha Sample" });
  fireEvent.click(screen.getByRole("button", { name: "Approve" }));
  await screen.findByText(/You approved this visit/);
  cleanup();

  window.location.hash = "";
  render(<VisitorsTab searchTerm={String(visits()[0]!["id"])} onOpenKyc={() => {}} />, {
    wrapper: PlatformProviders,
  });
  await screen.findByText("Asha Sample");
  fireEvent.click(screen.getByRole("button", { name: "Badge for Asha Sample" }));
  expect(await screen.findByRole("dialog", { name: "Visitor badge" })).toBeVisible();
});

describe("badges and links", () => {
  it("makes a QR code a camera can read", () => {
    const text = "GW-7EKE-NVW9";
    const code = qrcode(0, "M");
    code.addData(text);
    code.make();
    const size = (code.getModuleCount() + 8) * 4;
    const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const [row, col] = [Math.floor(y / 4) - 4, Math.floor(x / 4) - 4];
        const inside = Math.min(row, col) >= 0 && Math.max(row, col) < code.getModuleCount();
        if (inside && code.isDark(row, col))
          pixels.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
      }
    }
    expect(jsQR(pixels, size, size)?.data).toBe(text);
  });

  it("accepts only our own codes and only Google addresses", () => {
    expect(isBadgeCode("GW-7EKE-NVW9")).toBe(true);
    expect(isBadgeCode(`reg-${crypto.randomUUID()}`)).toBe(true);
    expect(isBadgeCode("https://evil.test")).toBe(false);
    const code = "a".repeat(40);
    expect(readHostLink(`#host:${SHEET}.${code}`)?.sheetUrl).toContain("script.google.com");
    expect(
      readHostLink(`#host:${encodeURIComponent("https://evil.test/exec")}.${code}`),
    ).toBeNull();
  });
});
