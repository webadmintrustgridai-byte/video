import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccountGate } from "@/components/anpr/account-gate";
import { AuthProvider, useAuth } from "@/lib/anpr/auth-context";
import { FacilityProvider, useFacilities } from "@/lib/anpr/facility-context";
import { moveLocalRecords, readLocalRecords } from "@/lib/anpr/local-move";
import { supabaseRecords } from "@/lib/anpr/records-db";
import { explainError } from "@/lib/anpr/shared-store";
import { SiteOpsProvider, useSiteOps } from "@/lib/anpr/site-ops-context";
import { checkInVisitor } from "@/lib/anpr/visitor-engine";

type Row = Record<string, unknown>;
type Failure = { code?: string; message: string };

/** Only the parts of the Supabase client that the app calls. The rules themselves live in SQL. */
class FakeDb {
  tables: Record<string, Row[]> = {};
  fail: Record<string, Failure | undefined> = {};
  writes: Array<{ table: string; kind: string; rows: Row[] }> = [];
  private listener: (event: string, session: unknown) => void = () => {};
  session: { user: { id: string } } | null = null;

  auth = {
    onAuthStateChange: (listener: (event: string, session: unknown) => void) => {
      this.listener = listener;
      queueMicrotask(() => listener("INITIAL_SESSION", this.session));
      return { data: { subscription: { unsubscribe: () => {} } } };
    },
    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      const person = this.tables["user_profiles"]?.find((p) => p["email"] === email);
      if (!person || password !== "correct horse") {
        return { error: { message: "Invalid login credentials" } };
      }
      this.session = { user: { id: String(person["user_id"]) } };
      this.listener("SIGNED_IN", this.session);
      return { error: null };
    },
    signOut: async () => {
      this.session = null;
      this.listener("SIGNED_OUT", null);
      return { error: null };
    },
  };
  channel = () => {
    const channel = { on: () => channel, subscribe: () => channel };
    return channel;
  };
  removeChannel = async () => "ok";

  from(table: string) {
    const all = (this.tables[table] ??= []);
    const filters: Array<(row: Row) => boolean> = [];
    let kind = "read";
    let payload: Row[] = [];
    let single = false;
    let window: [number, number] = [0, 999];
    const run = () => {
      const failure = this.fail[`${kind} ${table}`] ?? this.fail[table];
      if (failure) return { data: null, error: failure };
      const match = () => all.filter((row) => filters.every((f) => f(row)));
      let out: Row[] = [];
      if (kind === "read") out = match().slice(window[0], window[1] + 1);
      if (kind === "insert" || kind === "upsert") {
        const fresh = payload.filter((p) => !all.some((row) => row["id"] === p["id"]));
        all.push(...fresh.map((row) => ({ version: 1, ...row })));
        out = fresh;
      }
      if (kind === "update") {
        out = match();
        for (const row of out) {
          Object.assign(row, payload[0], { version: Number(row["version"]) + 1 });
        }
      }
      if (kind === "delete") {
        out = match();
        this.tables[table] = all.filter((row) => !out.includes(row));
      }
      if (kind !== "read") this.writes.push({ table, kind, rows: payload });
      return { data: single ? (out[0] ?? null) : out, error: null };
    };
    const query = {
      select: () => query,
      order: () => query,
      gte: () => query,
      or: () => query,
      range: (a: number, b: number) => ((window = [a, b]), query),
      eq: (key: string, value: unknown) => (filters.push((r) => r[key] === value), query),
      maybeSingle: () => ((single = true), query),
      insert: (r: Row | Row[]) => ((kind = "insert"), (payload = [r].flat()), query),
      upsert: (r: Row | Row[]) => ((kind = "upsert"), (payload = [r].flat()), query),
      update: (r: Row) => ((kind = "update"), (payload = [r]), query),
      delete: () => ((kind = "delete"), query),
      then: (done: (result: unknown) => unknown, failed?: (e: unknown) => unknown) =>
        Promise.resolve().then(run).then(done, failed),
    };
    return query;
  }
}

let db: FakeDb;
vi.mock("@/lib/anpr/supabase-client", async (original) => ({
  ...(await original<object>()),
  getSupabaseClient: () => db,
}));
const records = () => supabaseRecords(db as unknown as SupabaseClient);

const SITE = "11111111-1111-4111-8111-111111111111";
const staff = (over: Row = {}): Row => ({
  user_id: "u1",
  email: "officer@example.test",
  full_name: "Officer One",
  role: "security_operator",
  is_active: true,
  ...over,
});
const visitorInput = {
  name: "Test Visitor",
  phone: "9876543210",
  company: "",
  purpose: "Audit",
  host: "Stores",
  vehicleNumber: "",
  facilityId: SITE,
  expectedAt: new Date().toISOString(),
};

beforeEach(() => {
  window.localStorage.clear();
  db = new FakeDb();
  db.tables = {
    user_profiles: [staff()],
    manufacturing_facilities: [{ id: SITE, facility_id: "MDU", name: "Madurai" }],
  };
});
afterEach(cleanup);

let ops: ReturnType<typeof useSiteOps>;
let sites: ReturnType<typeof useFacilities>;
let auth: ReturnType<typeof useAuth>;
function Probe() {
  ops = useSiteOps();
  sites = useFacilities();
  auth = useAuth();
  return <p>Inside the app</p>;
}
const app = () =>
  render(
    <AuthProvider>
      <AccountGate>
        <FacilityProvider>
          <SiteOpsProvider>
            <Probe />
          </SiteOpsProvider>
        </FacilityProvider>
      </AccountGate>
    </AuthProvider>,
  );
async function signedInApp() {
  db.session = { user: { id: "u1" } };
  app();
  await screen.findByText("Inside the app");
  await waitFor(() => expect(sites.facilities).toHaveLength(1));
}
const stored = () => JSON.stringify({ ...window.localStorage });

describe("sign-in", () => {
  it("shows nothing until a correct password is given, and never stores it", async () => {
    app();
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "officer@example.test" },
    });
    const password = screen.getByLabelText("Password");
    fireEvent.change(password, { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Invalid login credentials");
    expect(screen.queryByText("Inside the app")).toBeNull();

    fireEvent.change(password, { target: { value: "correct horse" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByText("Inside the app");
    expect(auth.activeRole).toBe("security_operator");
    expect(auth.hasPermission("cameras:manage")).toBe(false);
    expect(stored()).not.toContain("correct horse");

    await act(() => auth.logout());
    await screen.findByText("Sign in to TRUSTGRID.AI");
  });

  it.each([
    ["switched off", [staff({ is_active: false })]],
    ["without a profile", []],
  ])("keeps out an account %s", async (_name, profiles) => {
    db.tables["user_profiles"] = profiles;
    db.session = { user: { id: "u1" } };
    app();
    await screen.findByText("Access is not switched on");
    expect(screen.queryByText("Inside the app")).toBeNull();
  });

  it("does not let anyone in when access cannot be checked", async () => {
    db.fail["user_profiles"] = { message: "offline" };
    db.session = { user: { id: "u1" } };
    app();
    await screen.findByText("Cannot reach the shared database");
    db.fail = {};
    fireEvent.click(screen.getByRole("button", { name: "Try now" }));
    await screen.findByText("Inside the app");
  });
});

describe("shared records", () => {
  it("saves visitors and their check-in to the database, not to this browser", async () => {
    await signedInApp();
    expect(await act(() => ops.addVisitor(visitorInput))).toBeNull();
    const id = ops.visitors[0]!.id;
    expect(await act(() => ops.changeVisitor(id, (v) => checkInVisitor(v, [])))).toBeNull();
    expect(db.tables["visitors"]![0]).toMatchObject({ phone: "9876543210", status: "inside" });
    expect(ops.visitors[0]).toMatchObject({ status: "inside", version: 2 });
    expect(stored()).not.toContain("9876543210");
    expect(stored()).not.toContain("Madurai");
  });

  it("does not show a record that was not saved", async () => {
    await signedInApp();
    db.fail["insert visitors"] = { code: "42501", message: "row-level security" };
    expect(await act(() => ops.addVisitor(visitorInput))).toBe(
      "You do not have permission to do this",
    );
    expect(ops.visitors).toHaveLength(0);
  });

  it("refuses a change when someone else changed the visitor first", async () => {
    await signedInApp();
    await act(() => ops.addVisitor(visitorInput));
    db.tables["visitors"]![0]!["version"] = 5;
    const problem = await act(() =>
      ops.changeVisitor(ops.visitors[0]!.id, (v) => checkInVisitor(v, [])),
    );
    expect(problem).toMatch(/Someone else just changed/);
    expect(db.tables["visitors"]![0]!["status"]).toBe("expected");
  });

  it("keeps demo records out of the database", async () => {
    await signedInApp();
    let ids: string[] = [];
    act(() => {
      ids = sites.addDemoSites();
    });
    act(() => ops.loadDemoData(ids));
    const zone = ops.zones.find((z) => z.demo)!;
    expect(await act(() => ops.addCount(zone.id, 4))).toBeNull();
    await act(() => ops.addVisitor({ ...visitorInput, facilityId: ids[0]! }));
    await act(() => ops.changeVisitor(ops.visitors[0]!.id, (v) => checkInVisitor(v, [])));
    expect(db.writes).toEqual([]);
    // A refresh from the database keeps the demo on screen, still labelled.
    await act(() => ops.reload());
    expect(ops.hasDemoData).toBe(true);
    act(() => ops.clearDemoData());
    expect(ops.visitors).toHaveLength(0);
    expect(ops.readings).toHaveLength(0);
  });

  it("says when records could not be read, and keeps what was on screen", async () => {
    await signedInApp();
    await act(() => ops.addVisitor(visitorInput));
    db.fail["visitors"] = { message: "offline" };
    await act(() => ops.reload());
    expect(ops.loadError).toBeTruthy();
    expect(ops.visitors).toHaveLength(1);
  });

  it("explains refusals in plain words", () => {
    expect(explainError({ code: "23505", message: 'violates "visitors_one_open_visit"' })).toMatch(
      /already has an open visit/,
    );
    expect(explainError({ code: "P0001", message: "This vehicle is on the watchlist" })).toBe(
      "This vehicle is on the watchlist",
    );
    expect(explainError({ message: "secret table detail" })).not.toContain("secret");
  });
});

describe("moving records from this browser", () => {
  const visitor = (id: string, over: Row = {}) => ({
    ...visitorInput,
    id,
    status: "left",
    checkInAt: null,
    checkOutAt: null,
    deniedReason: "",
    kyc: { status: "not_started", idType: null, idLast4: "", consentAt: null, note: "" },
    createdAt: new Date().toISOString(),
    ...over,
  });
  const put = (key: string, value: unknown) =>
    window.localStorage.setItem(key, JSON.stringify(value));

  beforeEach(() => {
    put("gatewatch_manufacturing_facilities_v1", [
      { id: "old-site", facilityId: "mdu", name: "Madurai plant" },
      { id: "demo-site-1", facilityId: "DEMO", name: "Demo" },
    ]);
    put("gatewatch_crowd_zones_v1", [
      { id: "z1", facilityId: "old-site", name: "Canteen", cameraId: "", capacity: 5 },
      { id: "z2", facilityId: "demo-site-1", name: "Demo zone", capacity: 5, demo: true },
    ]);
    put("gatewatch_crowd_readings_v1", [
      { id: "r1", zoneId: "z1", count: 2, at: new Date().toISOString(), source: "manual" },
      { id: "r2", zoneId: "z2", count: 2, at: new Date().toISOString(), source: "manual" },
    ]);
    put("gatewatch_visitors_v1", [
      visitor("v1", { facilityId: "old-site" }),
      visitor("v2", { facilityId: "demo-site-1", demo: true }),
    ]);
  });

  it("reuses a location that is already there, skips demo data and clears the browser", async () => {
    const result = await moveLocalRecords(records());
    expect(result).toEqual({ moved: 4, left: 0, problems: [] });
    expect(db.tables["manufacturing_facilities"]).toHaveLength(1);
    expect(db.tables["crowd_zones"]).toMatchObject([{ id: "z1", facility_id: SITE }]);
    expect(db.tables["crowd_readings"]).toHaveLength(1);
    expect(db.tables["visitors"]).toMatchObject([{ id: "v1", facility_id: SITE }]);
    expect(window.localStorage.getItem("gatewatch_visitors_v1")).toBeNull();
  });

  it("keeps what was refused, and finishes on the next try without copies", async () => {
    db.fail["upsert visitors"] = { message: "offline" };
    const first = await moveLocalRecords(records());
    expect(first.left).toBe(2);
    expect(first.problems).toHaveLength(1);
    expect(readLocalRecords()).toMatchObject({
      facilities: [{ id: "old-site" }],
      zones: [],
      visitors: [{ id: "v1" }],
    });
    db.fail = {};
    expect((await moveLocalRecords(records())).left).toBe(0);
    expect(db.tables["visitors"]).toMatchObject([{ id: "v1", facility_id: SITE }]);
    expect(db.tables["crowd_zones"]).toHaveLength(1);
  });
});
