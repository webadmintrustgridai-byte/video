import { beforeEach, describe, expect, it } from "vitest";

import { visitTimes } from "@/lib/anpr/registration";
import { isOverstaying, type VisitorRecord } from "@/lib/anpr/visitor-engine";

import { sheetServer } from "./sheet-server";

type Row = Record<string, unknown>;
type Answer = { ok: boolean; error?: string; data?: Row };
const DAY = 86_400_000;
const day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

let server: ReturnType<typeof sheetServer>;
let admin: string;
let link: string;
const post = (action: string, body: Row = {}) =>
  JSON.parse(
    (server.sandbox["doPost"] as (e: unknown) => string)({
      postData: { contents: JSON.stringify({ action, ...body }) },
    }),
  ) as Answer;
const codeFromLog = () => /code: (\S+)/.exec(server.logs.at(-1) ?? "")![1]!;

function addStaff(role: string, locations: string[]) {
  const email = `${role}-${locations.join("")}@test.in`;
  const added = post("addStaff", {
    session: admin,
    staff: { email, full_name: `Test ${role}`, role, location_ids: locations },
  });
  const signedIn = post("signIn", {
    email,
    code: added.data?.["code"],
    password: "test phrase 12",
  });
  return String(signedIn.data?.["session"]);
}

const visitor = (more: Row = {}) => ({
  link,
  type: "visitor",
  consent: true,
  person: {
    name: "Asha Sample",
    phone: "9876543210",
    host: "Ravi",
    purpose: "Meeting",
    vehicle_number: "tn 01 ab 1234",
    visit_at: new Date(Date.now() + DAY).toISOString(),
    ...more,
  },
});
const contractor = (more: Row = {}) => ({
  link,
  type: "contractor",
  consent: true,
  person: {
    name: "Karthik Sample",
    phone: "9876500001",
    company: "Sample Works",
    host: "Ravi",
    purpose: "Repairs",
    vehicle_number: "TN02CD5678",
    vehicle_type: "Truck",
    licence_last4: "43z1",
    licence_valid_until: day(400),
    work_from: day(-1),
    work_until: day(30),
    ...more,
  },
});
const listed = (session = admin) =>
  post("listRegistrations", { session }).data as { registrations: Row[]; vehicles: Row[] };
const only = () => listed().registrations[0]!;
const review = (more: Row = {}) =>
  post("reviewRegistration", {
    session: admin,
    id: only()["id"],
    version: only()["version"],
    approve: true,
    ...more,
  });
const gate = (session: string, more: Row = {}) =>
  post("gateRegistration", {
    session,
    id: only()["id"],
    version: only()["version"],
    enter: true,
    licence_seen: true,
    ...more,
  });
const visits = () =>
  (post("listRecords", { session: admin, tables: ["visitors"] }).data?.["visitors"] ?? []) as Row[];

beforeEach(() => {
  server = sheetServer();
  (server.sandbox["createAdminCode"] as () => void)();
  const email = "poojasri@trustgrid.ai";
  const signedIn = post("signIn", { email, code: codeFromLog(), password: "admin test phrase" });
  admin = String(signedIn.data?.["session"]);
  post("addRecords", {
    session: admin,
    table: "manufacturing_facilities",
    rows: [
      { id: "site-a", facility_id: "A", name: "Plant A" },
      { id: "site-b", facility_id: "B", name: "Plant B" },
    ],
  });
  link = String(
    post("setRegistrationLink", { session: admin, facility_id: "site-a", on: true }).data?.[
      "site-a"
    ],
  );
});

describe("registering before arrival", () => {
  it("puts a visitor on the expected list with a pass number", () => {
    // A site without rules says so, and the form asks only the usual questions.
    expect(post("registrationSite", { link }).data).toEqual({
      site: "Plant A",
      id: "site-a",
      organization: "",
      form: null,
      sites: [],
    });
    const answer = post("register", visitor());
    expect(answer.data).toMatchObject({ status: "expected", site: "Plant A" });
    expect(answer.data?.["pass_number"]).toMatch(/^GW-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
    expect(visits()).toMatchObject([
      { name: "Asha Sample", vehicle_number: "TN01AB1234", status: "expected" },
    ]);
    expect(post("register", visitor()).error).toMatch(/already has an open visit/);
  });

  it("lets a contractor in only after approval, and with the licence seen", () => {
    const guard = addStaff("security_operator", ["site-a"]);
    const supervisor = addStaff("security_supervisor", ["site-a"]);
    expect(post("register", contractor()).data).toMatchObject({ status: "waiting" });
    expect(only()["licence_last4"]).toBe("43Z1");
    expect(gate(guard).error).toBe("This vehicle is not approved yet");
    expect(review({ session: guard }).error).toBe("Your role does not allow this");
    expect(review({ session: supervisor }).ok).toBe(true);
    expect(listed(guard).vehicles).toMatchObject([
      { number: "TN02CD5678", owner: "Karthik Sample", category: "Contractor", status: "Active" },
    ]);
    expect(gate(guard, { licence_seen: false }).error).toBe(
      "Check the driving licence or ID first",
    );
    expect(gate(guard).ok).toBe(true);
    expect(visits()).toMatchObject([
      { status: "inside", kyc_status: "id_seen", kyc_reviewed_by: "Test security_operator" },
    ]);
    expect(gate(guard).error).toMatch(/already has an open visit/);
  });

  it("keeps the old vehicle until a change is approved", () => {
    const pass = String(post("register", contractor()).data?.["pass_number"]);
    review();
    const person = contractor({ vehicle_number: "TN 03 EF 9999" }).person;
    const changed = post("changeMyRegistration", { pass, phone: "9876500001", person });
    expect(changed.data).toMatchObject({ status: "approved", change_waiting: true });
    expect(listed().vehicles).toMatchObject([{ number: "TN02CD5678" }]);
    expect(review({ approve: false }).error).toBe("Enter a reason");
    review();
    expect(listed().vehicles).toMatchObject([{ number: "TN03EF9999", owner: "Karthik Sample" }]);
    expect(only()).toMatchObject({ vehicle_number: "TN03EF9999", pending: null });
  });

  it("lets a visitor change a visit until it starts", () => {
    const pass = String(post("register", visitor()).data?.["pass_number"]);
    const { person } = visitor({ vehicle_number: "", host: "Meena" });
    const mine = { pass: pass.toLowerCase(), phone: "9876543210" };
    expect(post("changeMyRegistration", { ...mine, person }).ok).toBe(true);
    expect(visits()).toMatchObject([{ host: "Meena", vehicle_number: null, version: 2 }]);
    const v = visits()[0]!;
    const start = { table: "visitors", id: v["id"], version: 2, changes: { status: "inside" } };
    expect(post("updateRecord", { session: admin, ...start }).ok).toBe(true);
    expect(post("changeMyRegistration", { ...mine, person }).error).toMatch(/no longer be changed/);
    expect(post("myRegistration", mine).data).toMatchObject({ status: "inside" });
  });

  it.each([
    [{ licence_valid_until: day(-2) }, /has expired/],
    [{ licence_last4: "TN0120200001234" }, /only the last 4/],
    [{ vehicle_number: "HELLO" }, /Check the vehicle number/],
    [{ work_until: day(-5) }, /Check the work dates/],
    [{ work_from: day(20), licence_valid_until: day(10) }, /before the work starts/],
    [{ company: "" }, /Enter your company/],
    [{ phone: "12345" }, /10-digit/],
  ])("refuses %o", (more, message) => {
    expect(post("register", contractor(more)).error).toMatch(message);
    expect(listed().registrations).toHaveLength(0);
  });

  it("needs agreement and a working link", () => {
    expect(post("register", { ...visitor(), consent: false }).error).toMatch(/agree/);
    expect(post("register", { ...visitor(), link: "" }).error).toMatch(/no longer works/);
    const old = link;
    post("setRegistrationLink", { session: admin, facility_id: "site-a", on: true });
    expect(post("registrationSite", { link: old }).error).toMatch(/no longer works/);
  });
});

describe("waiting and parking", () => {
  const change = (row: Row, changes: Row) =>
    post("updateRecord", {
      session: admin,
      table: "visitors",
      id: row["id"],
      version: row["version"],
      changes,
    });
  const visitOf = (phone: string) => visits().find((v) => v["phone"] === phone)!;
  const places = (visitor_parking: unknown) =>
    post("updateRecord", {
      session: admin,
      table: "manufacturing_facilities",
      id: "site-a",
      changes: { visitor_parking },
    });
  const comeByCar = (phone: string) =>
    expect(post("register", visitor({ phone, parking: "yes" })).ok).toBe(true);

  it("keeps the first arrival time, set by the script", () => {
    const answer = post("register", visitor());
    change(visitOf("9876543210"), { arrived_at: "2020-01-01T00:00:00.000Z" });
    const first = String(visitOf("9876543210")["arrived_at"]);
    expect(Date.now() - Date.parse(first)).toBeLessThan(60_000);
    change(visitOf("9876543210"), { arrived_at: null });
    expect(visitOf("9876543210")["arrived_at"]).toBe(first);
    // The visitor correcting the form while waiting does not lose the place in the queue.
    const own = { phone: "9876543210", pass: answer.data?.["pass_number"] };
    const { person } = visitor({ purpose: "Repairs" });
    expect(post("changeMyRegistration", { ...own, person }).ok).toBe(true);
    expect(visitOf("9876543210")).toMatchObject({ arrived_at: first, purpose: "Repairs" });
  });

  it("gives each car the lowest free place and frees it when they leave", () => {
    expect(places(2).ok).toBe(true);
    const phones = ["9876500011", "9876500012", "9876500013"];
    phones.forEach(comeByCar);
    const enter = (phone: string) =>
      change(visitOf(phone), { status: "inside", parking_slot: 9 }).data?.["parking_slot"];
    expect(phones.map(enter)).toEqual([1, 2, null]);
    change(visitOf(phones[0]!), { status: "left" });
    comeByCar("9876500014");
    expect(enter("9876500014")).toBe(1);
  });

  it("refuses a wrong number of places", () => {
    for (const wrong of [-1, 1.5, 501, "many"]) expect(places(wrong).error).toMatch(/0 to 500/);
  });
});

describe("keeping it safe", () => {
  it("shows nothing about others and limits guesses", () => {
    post("register", contractor());
    for (const action of ["listRegistrations", "registrationLinks", "reviewRegistration"]) {
      expect(post(action).error).toBe("Sign in again");
    }
    const guess = { phone: "9876500001", pass: "GW-2222-2222" };
    for (let i = 0; i < 5; i++) expect(post("myRegistration", guess).error).toMatch(/is wrong/);
    const right = { phone: "9876500001", pass: only()["pass_number"] };
    expect(post("myRegistration", right).error).toMatch(/Too many wrong tries/);
  });

  it("limits how many people can register in an hour", () => {
    server.cache.set(`reg-all-${Math.floor(Date.now() / 3_600_000)}`, "200");
    expect(post("register", visitor()).error).toMatch(/Too many registrations/);
  });

  it("is closed while staff sign-in is off", () => {
    server.props.delete("SIGN_IN");
    expect(post("register", visitor()).error).toBe("Registration is not open yet");
    const key = { apiKey: server.props.get("API_KEY") };
    expect(post("listRegistrations", key).error).toBe("Sign-in is not switched on");
  });

  it("stops a watchlist vehicle without telling the person", () => {
    const blacklist = { id: "BL-1", vehicleNumber: "TN02CD5678", status: "ACTIVE" };
    expect(post("register", contractor()).ok).toBe(true);
    // The stand-in sheet accepts new rows here, as the real one does.
    expect(post("syncBlacklist", { session: admin, blacklist }).ok).toBe(true);
    expect(review().error).toBe("This vehicle is on the watchlist");
  });

  it("keeps staff to their own locations", () => {
    post("register", contractor());
    const other = addStaff("security_supervisor", ["site-b"]);
    expect(listed(other).registrations).toHaveLength(0);
    expect(review({ session: other }).error).toBe("This location is not assigned to you");
    const guard = addStaff("security_operator", ["site-a"]);
    post("setRegistrationLink", { session: admin, facility_id: "site-b", on: true });
    // A guard shows the QR code of the own location, but cannot make a new link.
    expect(post("registrationLinks", { session: guard }).data).toEqual({ "site-a": link });
    const change2 = { session: guard, facility_id: "site-a", on: true };
    expect(post("setRegistrationLink", change2).error).toMatch(/role does not allow/);
    const change = { table: "registrations", id: only()["id"], changes: { status: "approved" } };
    expect(post("updateRecord", { session: admin, ...change }).error).toMatch(/with the form/);
  });

  it("deletes only old registrations, with their visit and vehicle", () => {
    post("register", contractor());
    review();
    post("register", visitor());
    const byStaff = { id: "staff-1", facility_id: "site-a", name: "By Staff", phone: "9876500009" };
    const old = { status: "left", kyc_status: "not_started", expected_at: "2020-01-01T00:00:00Z" };
    post("addRecords", { session: admin, table: "visitors", rows: [{ ...byStaff, ...old }] });
    const age = (tab: string) => {
      for (const row of server.tabs.get(tab)!.rows.slice(1)) {
        row.forEach((cell, i) => {
          if (/^20\d\d-\d\d-\d\d/.test(cell)) row[i] = cell.replace(/^\d{4}/, "2020");
        });
      }
    };
    age("REGISTRATIONS");
    age("VISITORS");
    server.props.delete("REG_CLEANED");
    expect(listed()).toEqual({ registrations: [], vehicles: [] });
    expect(visits().map((v) => v["id"])).toEqual(["staff-1"]);
  });
});

describe("the time of a visit", () => {
  const now = Date.parse("2026-12-24T10:00:00Z");
  const later = { now: false, day: "2026-12-30", time: "22:00", leave: "" };
  const hours = (t: { visit_at: string; leave_at: string }) =>
    (Date.parse(t.leave_at) - Date.parse(t.visit_at)) / 3_600_000;

  it("works out the check-out time", () => {
    expect(visitTimes({ ...later, now: true, stay: "2" }, now)).toEqual({
      visit_at: "2026-12-24T10:00:00.000Z",
      leave_at: "2026-12-24T12:00:00.000Z",
    });
    expect(hours(visitTimes({ ...later, stay: "24" }))).toBe(24);
    expect(hours(visitTimes({ ...later, stay: "overnight" }))).toBe(11);
    expect(hours(visitTimes({ ...later, stay: "custom", leave: "2027-01-02T22:00" }))).toBe(72);
  });

  it("leaves out what was not chosen", () => {
    expect(visitTimes({ ...later, day: "", stay: "2" })).toEqual({ visit_at: "", leave_at: "" });
    expect(visitTimes({ ...later, stay: "custom" }).leave_at).toBe("");
  });

  it("knows who stayed too long", () => {
    const visit = {
      status: "inside",
      expectedAt: "2026-12-24T04:00:00Z",
      checkInAt: "2026-12-24T04:00:00Z",
      leaveAt: "2026-12-24T06:00:00Z",
    } as VisitorRecord;
    expect(isOverstaying(visit, now)).toBe(true);
    // Came late, but stays only as long as planned.
    expect(isOverstaying({ ...visit, checkInAt: "2026-12-24T09:00:00Z" }, now)).toBe(false);
    expect(isOverstaying({ ...visit, leaveAt: "2026-12-26T04:00:00Z" }, now)).toBe(false);
    expect(isOverstaying({ ...visit, leaveAt: null }, now)).toBe(false);
  });
});
