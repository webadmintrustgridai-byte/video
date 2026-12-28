import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import jsQR from "jsqr";
import qrcode from "qrcode-generator";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlatformProviders } from "@/components/anpr/platform-providers";
import { RegistrationsTab } from "@/components/anpr/registrations-tab";
import { VisitorsTab } from "@/components/anpr/visitors-tab";
import { APPS_SCRIPT_STORAGE_KEY } from "@/lib/anpr/apps-script-client";
import { isBadgeCode } from "@/lib/anpr/badge";
import { saveSheetSession, type StaffRow } from "@/lib/anpr/sheet-session";

import { sheetServer } from "./sheet-server";

type Row = Record<string, unknown>;
const URL_ = "http://localhost:54398/exec";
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
const person = (more: Row = {}) => ({
  name: "Asha Sample",
  phone: "9876543210",
  host: "Ravi Sample",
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
const checkIn = () => {
  const v = visits()[0]!;
  return post("updateRecord", {
    session: admin,
    table: "visitors",
    id: v["id"],
    version: v["version"],
    changes: { status: "inside" },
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

describe("a visitor needs no approval", () => {
  it("is expected straight away and can check in", () => {
    expect(register().data).toMatchObject({ status: "expected", visitor_type: "Vendor" });
    expect(only()).toMatchObject({ status: "registered" });
    expect(checkIn().ok).toBe(true);
  });

  it("stays expected after a change, and has nothing to approve", () => {
    const pass = register().data!["pass_number"];
    const change = { pass, phone: "9876543210", person: person({ purpose: "Audit" }) };
    expect(post("changeMyRegistration", change).data).toMatchObject({ status: "expected" });
    const { id, version } = only();
    const review = post("reviewRegistration", { session: admin, id, version, approve: true });
    expect(review.error).toBe("There is nothing to approve");
  });

  it("frees a visit that was waiting for its host in an older sheet", async () => {
    const pass = register().data!["pass_number"];
    const put = (tab: string, column: string, value: string) => {
      const { rows } = server.tabs.get(tab)!;
      rows[1]![rows[0]!.indexOf(column)] = value;
    };
    put("VISITORS", "host_approval", "waiting");
    put("REGISTRATIONS", "status", "waiting");
    put("REGISTRATIONS", "host_code_hash", "old");
    expect(post("myRegistration", { pass, phone: "9876543210" }).data).toMatchObject({
      status: "expected",
    });
    expect(JSON.stringify(only())).not.toContain("host_code_hash");
    render(<RegistrationsTab />, { wrapper: PlatformProviders });
    await screen.findByRole("button", { name: "Waiting (0)" });
    expect(screen.queryByText("Hosts")).toBeNull();
    expect(checkIn().ok).toBe(true);
  });

  it("does not have the old host requests any more", () => {
    for (const action of ["hostVisit", "hostDecision", "listHosts", "addHost"]) {
      expect(post(action, { session: admin, code: "a".repeat(40) }).ok).toBe(false);
    }
  });

  it("keeps the check-out time and parking for the gate, and checks them", () => {
    const leave = (days: number) => new Date(Date.now() + days * DAY).toISOString();
    const more = {
      email: "asha@test.in",
      id_type: "Passport",
      vehicle_number: "TN01AB1234",
      parking: "yes",
    };
    expect(register({ ...more, leave_at: leave(0.5) }).error).toMatch(/after the check-in/);
    expect(register({ ...more, leave_at: leave(32) }).error).toMatch(/30 days at most/);
    expect(register({ ...more, email: "asha" }).error).toBe("Check the email address");
    expect(register({ ...more, id_type: "Library card" }).error).toMatch(/ID you will bring/);
    const until = leave(3);
    expect(register({ ...more, leave_at: until }).data).toMatchObject({ ...more, leave_at: until });
    expect(visits()).toMatchObject([{ leave_at: until, parking: "yes" }]);
  });

  it("gives no parking without a vehicle, and still takes the older form", () => {
    expect(register({ parking: "yes" }).data).toMatchObject({ parking: null, leave_at: null });
    expect(checkIn().ok).toBe(true);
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
  expect(server.tabs.get("VISITORS")!.rows[0]!.slice(-7)).toEqual([
    "visitor_type",
    "host_approval",
    "leave_at",
    "parking",
    "arrived_at",
    "parking_slot",
    "extra",
  ]);
  expect(checkIn().ok).toBe(true);
});

it("shows the badge of a visitor who registered", async () => {
  register();
  render(<VisitorsTab searchTerm={String(visits()[0]!["id"])} onOpenKyc={() => {}} />, {
    wrapper: PlatformProviders,
  });
  await screen.findByText("Asha Sample");
  fireEvent.click(screen.getByRole("button", { name: "Badge for Asha Sample" }));
  expect(await screen.findByRole("dialog", { name: "Visitor badge" })).toBeVisible();
});

describe("badges", () => {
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

  it("accepts only our own codes", () => {
    expect(isBadgeCode("GW-7EKE-NVW9")).toBe(true);
    expect(isBadgeCode(`reg-${crypto.randomUUID()}`)).toBe(true);
    expect(isBadgeCode("https://evil.test")).toBe(false);
  });
});
