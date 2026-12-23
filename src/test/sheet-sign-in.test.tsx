import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountGate } from "@/components/anpr/account-gate";
import { OfflineBar } from "@/components/anpr/pwa-bar";
import { SheetStaffPanel } from "@/components/anpr/sheet-staff-panel";
import { APPS_SCRIPT_STORAGE_KEY } from "@/lib/anpr/apps-script-client";
import { AuthProvider, useAuth } from "@/lib/anpr/auth-context";
import { FacilityProvider } from "@/lib/anpr/facility-context";
import { GoogleSheetsSyncService } from "@/lib/anpr/google-sheets-sync-service";
import { saveSheetSession, type StaffRow } from "@/lib/anpr/sheet-session";

import { KEY, sheetServer } from "./sheet-server";

type Answer = { ok: boolean; error?: string; data?: Record<string, unknown> };
const ADMIN = "poojasri@trustgrid.ai";
const URL_ = "https://sheet.test/exec";
const PASSWORDS = { admin: "admin test phrase", guard: "guard test phrase" };

let server: ReturnType<typeof sheetServer>;
const post = (action: string, body: Record<string, unknown> = {}) =>
  JSON.parse(
    (server.sandbox["doPost"] as (e: unknown) => string)({
      postData: { contents: JSON.stringify({ action, ...body }) },
    }),
  ) as Answer;
const codeFromLog = () => /code: (\S+)/.exec(server.logs.at(-1) ?? "")![1]!;
const signIn = (body: Record<string, unknown>) => post("signIn", body);
const token = (a: Answer) => String(a.data?.["session"]);

function switchOn() {
  (server.sandbox["createAdminCode"] as () => void)();
  return token(signIn({ email: ADMIN, code: codeFromLog(), password: PASSWORDS.admin }));
}

/** Adds someone as the admin and signs them in with their code. */
function addPerson(admin: string, staff: Record<string, unknown>) {
  const added = post("addStaff", { session: admin, staff: { full_name: "Test Guard", ...staff } });
  const code = String(added.data?.["code"]);
  const session = token(signIn({ email: staff["email"], code, password: PASSWORDS.guard }));
  return { id: (added.data?.["staff"] as StaffRow).id, code, session };
}

const visitor = (id: string, facility: string, phone = "9876543210") => ({
  id,
  facility_id: facility,
  name: "Test Visitor",
  phone,
  status: "expected",
  kyc_status: "not_started",
});

beforeEach(() => {
  server = sheetServer();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("sign-in in the Apps Script", () => {
  it("changes nothing until it is switched on, and nobody can add themselves first", () => {
    expect(post("signInStatus").data).toEqual({ on: false });
    expect(post("listCameras", { apiKey: KEY }).ok).toBe(true);
    for (const action of ["listStaff", "addStaff", "signIn", "askForAccess", "newStaffCode"]) {
      const body = { apiKey: KEY, staff: { email: "x@test.in", full_name: "Xx", role: "admin" } };
      expect(post(action, body).error, action).toBe("Sign-in is not switched on");
    }
  });

  it("makes the first admin from a one-time code and keeps no password in the sheet", () => {
    const admin = switchOn();
    expect(post("mySession", { session: admin }).data?.["staff"]).toMatchObject({
      email: ADMIN,
      role: "admin",
    });
    const saved =
      JSON.stringify(server.tabs.get("STAFF")!.rows) + JSON.stringify([...server.props]);
    expect(saved).not.toContain(PASSWORDS.admin);
    expect(saved).not.toContain(admin);
    expect(signIn({ email: ADMIN, password: PASSWORDS.admin }).ok).toBe(true);
    // The code worked once
    expect(signIn({ email: ADMIN, code: codeFromLog(), password: "another phrase" }).ok).toBe(
      false,
    );
  });

  it("refuses every request without a session, even with the old shared key", () => {
    switchOn();
    for (const action of ["listRecords", "listCameras", "syncDetection", "addStaff", "health"]) {
      expect(post(action, { apiKey: KEY }).error, action).toBe("Sign in again");
    }
    const get = server.sandbox["doGet"] as (e: unknown) => string;
    expect(get({ parameter: { action: "listCameras", apiKey: KEY } })).toContain("Sign in again");
  });

  it("locks an account after five wrong passwords", () => {
    switchOn();
    for (let i = 0; i < 5; i++) signIn({ email: ADMIN, password: "wrong" });
    expect(signIn({ email: ADMIN, password: PASSWORDS.admin }).error).toMatch(/Too many wrong/);
    expect(signIn({ email: "nobody@test.in", password: "wrong" }).error).toBe(
      "The email or password is wrong",
    );
  });

  it("lets each role do only its own work", () => {
    const admin = switchOn();
    const guard = addPerson(admin, { email: "guard@test.in" }).session;
    const lead = addPerson(admin, { email: "lead@test.in", role: "security_supervisor" }).session;
    const tries: [string, Record<string, unknown>, boolean, boolean][] = [
      ["syncDetection", { detection: { id: "D1" } }, true, true],
      ["acknowledgeAlert", { id: "A1" }, true, true],
      ["syncSecurityAlert", { securityAlert: { id: "S1", status: "RESOLVED" } }, false, true],
      ["syncBlacklist", { blacklist: { id: "B1", vehicleNumber: "TN01A1" } }, false, true],
      ["syncVehicleMaster", { vehicle: { registrationNumber: "TN01A2" } }, false, true],
      ["syncBarrierGate", { gate: { gateId: "G1" } }, false, true],
      ["createCamera", { data: { id: "c1", cameraId: "C1", name: "Cam" } }, false, false],
      ["listStaff", {}, false, false],
      ["addStaff", { staff: { email: "z@test.in", full_name: "Zed" } }, false, false],
      ["addRecords", { table: "manufacturing_facilities", rows: [] }, false, false],
      ["deleteRecord", { table: "visitors", id: "V1" }, false, false],
      ["somethingNew", {}, false, false],
    ];
    for (const [action, body, guardMay, leadMay] of tries) {
      const refused = (session: string) =>
        post(action, { ...body, session }).error === "Your role does not allow this";
      expect(refused(guard), `operator ${action}`).toBe(!guardMay);
      expect(refused(lead), `supervisor ${action}`).toBe(!leadMay);
      expect(refused(admin), `admin ${action}`).toBe(false);
    }
  });

  it("shows and saves only the locations a person was given", () => {
    const admin = switchOn();
    const add = (table: string, rows: object[], session = admin) =>
      post("addRecords", { table, rows, session });
    add("manufacturing_facilities", [
      { id: "s1", facility_id: "A", name: "Site A" },
      { id: "s2", facility_id: "B", name: "Site B" },
    ]);
    add("crowd_zones", [
      { id: "z1", facility_id: "s1", name: "Hall", capacity: 10 },
      { id: "z2", facility_id: "s2", name: "Hall", capacity: 10 },
    ]);
    add("visitors", [visitor("v2", "s2", "9876543211")]);
    const guard = addPerson(admin, { email: "guard@test.in", location_ids: ["s1"] }).session;

    expect(add("visitors", [visitor("v1", "s1")], guard).ok).toBe(true);
    expect(add("visitors", [visitor("v3", "s2", "9876543212")], guard).error).toMatch(
      /not assigned/,
    );
    const move = { table: "visitors", id: "v1", version: 1, changes: { facility_id: "s2" } };
    expect(post("updateRecord", { ...move, session: guard }).error).toMatch(/not assigned/);
    const count = { id: "r1", zone_id: "z2", people: 3, source: "manual" };
    expect(add("crowd_readings", [count], guard).error).toMatch(/not assigned/);

    const tables = ["manufacturing_facilities", "crowd_zones", "visitors"];
    const seen = post("listRecords", { tables, session: guard }).data as Record<
      string,
      { id: string }[]
    >;
    expect(tables.map((t) => seen[t]!.map((r) => r.id))).toEqual([["s1"], ["z1"], ["v1"]]);
  });

  it("ends access at once when someone is switched off or gets a new code", () => {
    const admin = switchOn();
    const guard = addPerson(admin, { email: "guard@test.in" });
    post("newStaffCode", { session: admin, id: guard.id });
    expect(post("listCameras", { session: guard.session }).error).toBe("Sign in again");
    expect(signIn({ email: "guard@test.in", password: PASSWORDS.guard }).ok).toBe(false);

    const other = addPerson(admin, { email: "other@test.in" });
    post("updateStaff", { session: admin, id: other.id, changes: { status: "off" } });
    expect(post("listCameras", { session: other.session }).error).toBe("Sign in again");
    const me = (post("mySession", { session: admin }).data?.["staff"] as StaffRow).id;
    expect(post("updateStaff", { session: admin, id: me, changes: { status: "off" } }).ok).toBe(
      false,
    );
  });

  it("gives someone who asks for access nothing until the admin approves", () => {
    const admin = switchOn();
    post("askForAccess", { email: "new@test.in", full_name: "New Person", role: "admin" });
    const list = post("listStaff", { session: admin }).data as unknown as StaffRow[];
    const person = list.find((p) => p.email === "new@test.in")!;
    expect(person).toMatchObject({ status: "waiting", role: "security_operator" });
    expect(JSON.stringify(list)).not.toMatch(/hash|salt/);
    const { data } = post("updateStaff", {
      session: admin,
      id: person.id,
      changes: { status: "active" },
    });
    const code = data?.["code"];
    expect(signIn({ email: "new@test.in", code, password: PASSWORDS.guard }).ok).toBe(true);
  });

  it("writes the signed-in person's name in the activity log", () => {
    const admin = switchOn();
    const guard = addPerson(admin, { email: "guard@test.in" }).session;
    post("syncSecurityAudit", {
      session: guard,
      audit: { id: "L1", operatorName: "Someone Else" },
    });
    const row = server.tabs.get("SECURITY_AND_ALERTS")!.rows.at(-1)!;
    expect(row).toContain("Test Guard");
    expect(row).not.toContain("Someone Else");
  });
});

function Inside() {
  const { currentUser, activeRole, logout } = useAuth();
  return (
    <>
      <p>{`Inside as ${currentUser?.email} ${activeRole}`}</p>
      <button onClick={() => void logout()}>Leave</button>
      <OfflineBar />
      <SheetStaffPanel />
    </>
  );
}

const open = () =>
  render(
    <AuthProvider>
      <AccountGate>
        <FacilityProvider>
          <Inside />
        </FacilityProvider>
      </AccountGate>
    </AuthProvider>,
  );
const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("removes only empty old tabs", () => {
  for (const name of ["BLACKLIST", "DAILY_REPORT", "DB_1_Candidates", "My notes"]) {
    server.book.insertSheet(name);
  }
  server.tabs.get("BLACKLIST")!.appendRow(["Plate"]);
  for (const row of [["Day"], ["Monday"]]) server.tabs.get("DAILY_REPORT")!.appendRow(row);
  (server.sandbox["removeUnusedTabs"] as () => void)();
  const names = [...server.tabs.keys()];
  expect(names).not.toContain("BLACKLIST");
  expect(names).not.toContain("Sheet1");
  expect(names).toEqual(expect.arrayContaining(["DAILY_REPORT", "DB_1_Candidates", "My notes"]));
  expect(names).toEqual(expect.arrayContaining(["VEHICLES", "VISITORS", "STAFF"]));
  expect(server.logs.at(-1)).toContain("DAILY_REPORT (1 rows)");
  expect(server.logs.at(-1)).toMatch(/not touched: DB_1_Candidates, My notes$/);
});

describe("sign-in on screen", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", server.fetchFn);
    localStorage.setItem(APPS_SCRIPT_STORAGE_KEY, JSON.stringify({ webAppUrl: URL_, apiKey: "" }));
  });

  it("stays open while the sheet has sign-in switched off", async () => {
    open();
    expect(await screen.findByText(/^Inside as .* admin$/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
    expect(screen.getByText("Staff sign-in is off")).toBeInTheDocument();
  });

  it("takes the admin from code to adding a guard, then out again", async () => {
    (server.sandbox["createAdminCode"] as () => void)();
    open();
    expect(screen.getByText(/^Inside as .* admin$/)).toBeVisible(); // no sign-in screen first
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }));
    fireEvent.click(screen.getByRole("button", { name: "I have a code" }));
    type("Email", ADMIN);
    type("One-time code", codeFromLog());
    type(/New password/, PASSWORDS.admin);
    type("Repeat password", PASSWORDS.admin);
    fireEvent.click(screen.getByRole("button", { name: "Save password and sign in" }));
    await screen.findByText(`Inside as ${ADMIN} admin`);

    type("Name", "Gate Guard");
    type("Email", "guard@test.in");
    fireEvent.click(screen.getByRole("button", { name: "Add person" }));
    await screen.findByText("One-time code for Gate Guard");
    await screen.findByText(/has not signed in with the code yet/);
    expect(server.urls.every((u) => u === URL_)).toBe(true); // no session in an address

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    await screen.findByText(/Records stay on this device/);
    expect(screen.queryByText("Gate Guard")).toBeNull();
  });

  it("opens without the sheet's records, and the script still refuses them", async () => {
    switchOn();
    open();
    await screen.findByText(/Records stay on this device/);
    expect(post("listRecords", { tables: ["visitors"] }).error).toBe("Sign in again");
    expect(post("listStaff").error).toBe("Sign in again");
  });

  it("drops only what a role may not send, so the rest still gets saved", async () => {
    const admin = switchOn();
    const guard = addPerson(admin, { email: "guard@test.in" });
    const staff = post("mySession", { session: guard.session }).data?.["staff"] as StaffRow;
    saveSheetSession({ url: URL_, session: guard.session, until: Date.now() + 60_000, staff });
    const sync = new GoogleSheetsSyncService();
    sync.enqueue("syncBlacklist", { id: "B1", vehicleNumber: "TN01A1" });
    sync.enqueue("syncDetection", { id: "D1", plateNumber: "TN01A1" });
    await waitFor(() => expect(sync.getPendingQueue()).toHaveLength(0));
    expect(server.tabs.get("VEHICLE_MOVEMENTS")!.rows.at(-1)![0]).toBe("D1");
    expect(server.tabs.has("VEHICLES")).toBe(false);
  });
});
