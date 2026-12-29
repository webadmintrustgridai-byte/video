import { beforeEach, describe, expect, it } from "vitest";

import type { ManufacturingFacility } from "@/lib/anpr/facility-types";
import { toCsv } from "@/lib/anpr/simple-csv";
import {
  canteenTotals,
  ownRecords,
  siteSummary,
  tripBars,
  tripFigures,
  type AmbulanceTrip,
} from "@/lib/anpr/site-safety";
import {
  fillRules,
  hoursProblem,
  NEW_SITE_RULES,
  NO_RULES,
  rulesOf,
  type SiteRules,
} from "@/lib/anpr/site-rules";
import {
  complianceProblems,
  dueAlerts,
  gateBlocks,
  isOpenAlert,
  mealText,
  messageLinks,
  whereInside,
  zoneProblem,
  type EscalationAnswer,
  type Permit,
} from "@/lib/anpr/visit-extra";
import type { VisitorRecord } from "@/lib/anpr/visitor-engine";

import { sheetServer } from "./sheet-server";

const at = (time: string, day = "2026-12-28") => new Date(`${day}T${time}:00+05:30`).toISOString();
const clock = (time: string, day?: string) => Date.parse(at(time, day));
const visit = (more: Partial<VisitorRecord> = {}): VisitorRecord => ({
  id: "v1",
  facilityId: "site-a",
  name: "Asha Sample",
  phone: "9876543210",
  company: "Sample Works",
  purpose: "Meeting",
  host: "Ravi",
  vehicleNumber: "",
  status: "inside",
  expectedAt: at("10:00"),
  checkInAt: at("10:00"),
  checkOutAt: null,
  leaveAt: at("12:00"),
  deniedReason: "",
  kyc: {
    status: "not_started",
    idType: null,
    idLast4: "",
    consentAt: null,
    reviewedBy: null,
    reviewedAt: null,
    note: "",
  },
  createdAt: at("09:00"),
  ...more,
});
const site = (rules: Partial<SiteRules>) =>
  ({
    id: "site-a",
    name: "Plant A",
    locations: [],
    rules: { ...NO_RULES, ...rules },
  }) as unknown as ManufacturingFacility;
const permit = (more: Partial<Permit> = {}): Permit => ({
  id: "p1",
  facilityId: "site-a",
  phone: "9876543210",
  name: "Asha Sample",
  kind: "Work permit",
  number: "",
  issuedBy: "Meena",
  validFrom: "2026-12-28",
  validUntil: "2026-12-28",
  ...more,
});
const law = { ...NO_RULES.compliance, minAge: 18, contractorPermits: ["Work permit" as const] };

describe("overstay", () => {
  const who = (time: string, answers: EscalationAnswer[] = [], day?: string) =>
    dueAlerts(visit(), NO_RULES, answers, clock(time, day))
      .filter(isOpenAlert)
      .map((a) => a.step.who);

  it("tells one more person at each step", () => {
    expect(who("11:44")).toEqual([]);
    expect(who("11:45")).toEqual(["Visitor and person to meet"]);
    expect(who("12:00")).toContain("Security officer");
    expect(who("12:29")).not.toContain("Department manager");
    expect(who("12:30")).toContain("Department manager");
    expect(who("13:00")).toContain("Security head");
    expect(who("14:00")).toContain("Senior management");
    expect(who("17:59")).not.toContain("Plant head and safety team");
    expect(who("18:00")).toContain("Plant head and safety team");
  });

  it.each(["acknowledgedAt", "closedAt"] as const)(
    "does not go to senior management once someone answered (%s)",
    (key) => {
      const answer: EscalationAnswer = {
        id: "v1:over",
        facilityId: "site-a",
        visitorId: "v1",
        visitorName: "Asha Sample",
        who: "Security officer",
        dueAt: at("12:00"),
        sent: [],
        acknowledgedBy: "",
        acknowledgedAt: null,
        closedBy: "",
        closedAt: null,
        note: "",
        [key]: at("12:10"),
      };
      expect(who("14:30", [answer])).not.toContain("Senior management");
      expect(who("14:30", [answer])).not.toContain("Security officer");
    },
  );

  it("stops when the person leaves", () => {
    const left = visit({ status: "left", checkOutAt: at("12:10") });
    const alerts = dueAlerts(left, NO_RULES, [], clock("20:00"));
    expect(alerts.map((a) => a.step.id)).toEqual(["before", "over"]);
    expect(alerts.some(isOpenAlert)).toBe(false);
  });

  it("writes the message, and offers no link without a contact", () => {
    const links = messageLinks({ phone: "98765 43210", email: "" }, "Please leave & sign out");
    expect(links.WhatsApp).toBe(
      "https://wa.me/919876543210?text=Please%20leave%20%26%20sign%20out",
    );
    expect(links.Email).toBeNull();
    expect(messageLinks({ phone: "", email: "" }, "x").SMS).toBeNull();
  });
});

describe("the gate", () => {
  const blocks = (v: VisitorRecord, rules: Partial<SiteRules>, permits: Permit[] = []) =>
    gateBlocks(v, { facility: site(rules), insideCount: 2, permits }, clock("11:00"));
  const expected = (extra: VisitorRecord["extra"]) =>
    visit({ status: "expected", checkInAt: null, extra: extra! });

  it("asks nothing new of a site without rules", () => {
    expect(rulesOf({ rules: {} as never }).approvals).toEqual([]);
    expect(blocks(expected({}), {})).toEqual([]);
  });

  it("enforces legal rules only after they are confirmed", () => {
    const v = expected({ category: "contractor", bornOn: "2015-01-01" });
    expect(blocks(v, { compliance: law })).toEqual([]);
    const confirmed = { compliance: { ...law, confirmedBy: "Meena" } };
    expect(blocks(v, confirmed)).toEqual([
      "Younger than this site's minimum age of 18",
      "No valid work permit",
    ]);
    const adult = expected({ category: "contractor", bornOn: "2008-12-28" });
    expect(blocks(adult, confirmed, [permit()])).toEqual([]);
    expect(blocks(adult, confirmed, [permit({ revoked: true })])).toHaveLength(1);
    expect(blocks(adult, confirmed, [permit({ validUntil: "2026-12-27" })])).toHaveLength(1);
  });

  it("never looks at gender", () => {
    const rules = { ...NEW_SITE_RULES, compliance: { ...law, confirmedBy: "Meena" } };
    const results = (["Female", "Male", "Other", "Prefer not to say"] as const).map((gender) =>
      blocks(expected({ category: "contractor", bornOn: "1990-01-01", gender }), rules, [permit()]),
    );
    for (const result of results) expect(result).toEqual(results[0]);
  });

  it("stops at the limit of the site", () => {
    expect(blocks(expected({}), { maxInside: 2 })).toEqual(["The site is full: 2 of 2 inside"]);
    expect(blocks(expected({}), { maxInside: 3 })).toEqual([]);
  });

  it("keeps to visiting hours, except in an emergency", () => {
    const { hours } = NEW_SITE_RULES;
    expect(hoursProblem(at("08:59"), hours)).toMatch(/09:00 to 18:00/);
    expect(hoursProblem(at("09:00"), hours)).toBeNull();
    expect(hoursProblem(at("10:00", "2026-12-27"), hours)).toMatch(/Mon, Tue/); // A Sunday
    expect(hoursProblem(at("03:00"), hours, "Emergency Visit")).toBeNull();
  });
});

describe("areas", () => {
  const zone = (access: object, status = "ACTIVE") =>
    ({ id: "z1", name: "Chemical Storage", status, access }) as never;
  const closed = { open: false, permits: ["Hazardous-area permit"], limit: 1 };
  const mine = visit({ extra: { zones: [{ id: "z1", name: "Chemical Storage" }] } });
  const now = clock("11:00");

  it("needs the area on the pass, the permit and room", () => {
    const p = [permit({ kind: "Hazardous-area permit" })];
    expect(zoneProblem(visit(), zone(closed), p, 0, now)).toMatch(/not on this pass/);
    expect(zoneProblem(mine, zone(closed), [], 0, now)).toMatch(/No valid hazardous-area permit/);
    expect(zoneProblem(mine, zone(closed), p, 1, now)).toMatch(/is full/);
    expect(zoneProblem(mine, zone(closed), p, 0, now)).toBeNull();
    expect(zoneProblem(mine, zone(closed, "INACTIVE"), p, 0, now)).toMatch(/is closed/);
    expect(zoneProblem(mine, zone(closed), p, 0, clock("12:01"))).toMatch(/time is over/);
  });

  it("knows where someone is now", () => {
    const event = (kind: "in" | "out" | "refused", time: string, zoneName: string) => ({
      id: time,
      facilityId: "site-a",
      visitorId: "v1",
      visitorName: "Asha Sample",
      zoneId: zoneName,
      zoneName,
      kind,
      at: at(time),
      by: "",
      reason: "",
    });
    const events = [event("in", "10:10", "Stores"), event("refused", "10:20", "Data Center")];
    expect(whereInside([visit()], events).get("v1")?.zoneName).toBe("Stores");
    expect(whereInside([visit()], [...events, event("out", "10:30", "Stores")]).size).toBe(0);
    // An entry from an earlier visit does not count.
    expect(whereInside([visit({ checkInAt: at("10:15") })], events).size).toBe(0);
  });
});

it("counts ambulances by day, week and month in India", () => {
  const trip = (arrived: string, left: string | null, id: string): AmbulanceTrip => ({
    id,
    facilityId: "site-a",
    kind: "Ambulance",
    vehicleNumber: "",
    provider: "",
    place: "",
    calledAt: null,
    arrivedAt: arrived,
    leftAt: left,
    cancelledAt: null,
    by: "",
    source: "guard",
  });
  // 28 December is a Monday. 00:10 in India is still the day before in UTC.
  const trips = [
    trip(at("00:10"), at("00:40"), "a"),
    trip(at("23:50", "2026-12-27"), at("00:05"), "b"),
    trip(at("09:00", "2026-11-30"), null, "c"),
  ];
  const now = clock("12:00");
  const last = (period: "day" | "week" | "month") => tripBars(trips, period, now).at(-1);
  expect(last("day")).toMatchObject({ from: "2026-12-28", arrivals: 1, departures: 2 });
  expect(last("week")).toMatchObject({ from: "2026-12-28", arrivals: 1 });
  expect(last("month")).toMatchObject({ from: "2026-12-01", arrivals: 2, departures: 2 });
  expect(tripBars(trips, "month", now).map((b) => b.arrivals)).toEqual([0, 0, 0, 0, 1, 2]);
  expect(tripFigures(trips, now)).toMatchObject({ inside: 1, arrivedToday: 1, averageMinutes: 23 });
});

it("adds up meals only for visits that may come", () => {
  const eats = (id: string, more: Partial<VisitorRecord>) =>
    visit({
      id,
      phone: id,
      extra: { meals: { lunch: 2 }, ...more.extra },
      ...(more.status ? { status: more.status } : {}),
    });
  const waiting = [
    { step: "host" as const, status: "waiting" as const, by: "", at: null, note: "" },
  ];
  const people = [
    eats("1", {}),
    eats("2", { extra: { category: "contractor" } }),
    eats("3", { status: "expected", extra: { approvals: waiting } }),
    eats("4", { status: "denied" }),
  ];
  const plan = { id: "x", facilityId: "site-a", day: "2026-12-28", employees: { lunch: 10 } };
  const totals = canteenTotals(people, [{ ...plan, sentAt: null, sentBy: "" }], "2026-12-28");
  expect(totals.rows.find((r) => r.meal === "lunch")).toMatchObject({
    employees: 10,
    visitors: 2,
    contractors: 2,
    total: 14,
  });
  expect(canteenTotals(people, [], "2026-12-29").total).toBe(0);
});

it("counts tea and snacks apart from meals, and offers them unless a site says no", () => {
  const guest = visit({ extra: { meals: { lunch: 1, refreshments: 2 }, mealAt: "13:00" } });
  expect(canteenTotals([guest], [], "2026-12-28")).toMatchObject({ total: 1, tea: 2 });
  expect(mealText(guest.extra!)).toBe("Lunch: 1 at 13:00, Tea and snacks: 2");
  expect(mealText({ meals: { refreshments: 1 } })).toBe("Tea and snacks: 1");
  expect(mealText({})).toBe("");
  // Rules saved before the question existed.
  const { tea: _tea, meals: _meals, ...older } = NO_RULES.form;
  expect(fillRules({ form: older as typeof NO_RULES.form }).form).toMatchObject({
    tea: true,
    meals: true,
  });
});

it("lists problems with the rules, and sums a site up", () => {
  const facility = site({ form: { ...NO_RULES.form, safetyText: "Be safe" } });
  const v = visit({ extra: { category: "visitor" } });
  expect(complianceProblems([v], [facility], [], clock("11:00")).map((p) => p.what)).toEqual([
    "No safety declaration",
  ]);
  const data = {
    visitors: [v],
    events: [],
    permits: [],
    answers: [],
    trips: [],
    plans: [],
    rollCalls: [],
  };
  expect(siteSummary(facility, data, clock("12:00"))).toMatchObject({
    inside: 1,
    problems: 1,
    alerts: 2,
    emergency: false,
  });
});

it("shows only facts from our own records", () => {
  const before = visit({ id: "v0", status: "denied", checkInAt: null, deniedReason: "No ID" });
  expect(ownRecords(visit(), [before, visit()], [])).toEqual({
    visits: 0,
    facts: ["Denied entry on 2026-12-28: No ID"],
  });
});

it("never lets typed text run as a formula in a spreadsheet", () => {
  expect(toCsv([["=SUM(A1)", 'He said "hi"', -3]])).toBe(`'=SUM(A1),"He said ""hi""",-3`);
});

// --- The same rules in the Google Sheets script -------------------------------------------------

type Row = Record<string, unknown>;
type Answer = { ok: boolean; error?: string; data?: Row };

describe("site rules in Google Sheets", () => {
  let server: ReturnType<typeof sheetServer>;
  let admin: string;
  let guard: string;
  let link: string;
  const post = (action: string, body: Row = {}) =>
    JSON.parse(
      (server.sandbox["doPost"] as (e: unknown) => string)({
        postData: { contents: JSON.stringify({ action, ...body }) },
      }),
    ) as Answer;
  const rules = {
    ...NEW_SITE_RULES,
    hours: null,
    maxInside: 1,
    hosts: [{ name: "Ravi", department: "Stores", phone: "9800000000" }],
    form: { ...NEW_SITE_RULES.form, emergencyContact: true, listed: true },
  };
  const soon = () => new Date(Date.now() + 60_000).toISOString();
  const person = (more: Row = {}, extra: Row = {}) => ({
    name: "Asha Sample",
    phone: "9876543210",
    company: "Sample Works",
    email: "asha@test.in",
    host: "Ravi",
    purpose: "Meeting",
    visitor_type: "Business Meeting",
    visit_at: soon(),
    leave_at: new Date(Date.now() + 7_200_000).toISOString(),
    extra: {
      emergencyName: "Meena",
      emergencyPhone: "+91 98765 00002",
      gender: "Female",
      safety: true,
      equipment: [
        { kind: "Laptop", quantity: 1 },
        { kind: "Camera", quantity: 1 },
      ],
      ...extra,
    },
    ...more,
  });
  const register = (p: Row, type = "visitor", place = "site-a") =>
    post("register", { link, type, consent: true, site: place, person: p });
  const rows = () =>
    post("listRecords", { session: admin, tables: ["visitors"] }).data!["visitors"] as Row[];
  const change = (session: string, changes: Row) => {
    const { id, version } = rows()[0]!;
    return post("updateRecord", { session, table: "visitors", id, version, changes });
  };
  const extraNow = () => rows()[0]!["extra"] as NonNullable<VisitorRecord["extra"]>;
  const approve = (session: string, step: string, status = "approved") =>
    change(session, {
      extra: {
        ...extraNow(),
        approvals: extraNow().approvals!.map((a) =>
          a.step === step ? { ...a, status, by: "Someone else" } : a,
        ),
      },
    });

  beforeEach(() => {
    server = sheetServer();
    (server.sandbox["createAdminCode"] as () => void)();
    const code = /code: (\S+)/.exec(server.logs.at(-1) ?? "")![1];
    const signIn = { email: "poojasri@trustgrid.ai", code, password: "admin test phrase" };
    admin = String(post("signIn", signIn).data?.["session"]);
    const base = { company_name: "Sample Group", status: "ACTIVE" };
    const added = post("addRecords", {
      session: admin,
      table: "manufacturing_facilities",
      rows: [
        { id: "site-a", facility_id: "A", name: "Plant A", ...base, rules },
        { id: "site-b", facility_id: "B", name: "Plant B", ...base, rules },
        { id: "site-c", facility_id: "C", name: "Plant C", ...base },
      ],
    });
    expect(added.error).toBeUndefined();
    const staff = { email: "guard@test.in", full_name: "Test Guard", location_ids: ["site-a"] };
    const guardCode = post("addStaff", { session: admin, staff }).data?.["code"];
    const answer = post("signIn", {
      email: staff.email,
      code: guardCode,
      password: "guard phrase 1",
    });
    guard = String(answer.data?.["session"]);
    link = String(
      post("setRegistrationLink", { session: admin, facility_id: "site-a", on: true }).data![
        "site-a"
      ],
    );
  });

  it("gives the form its rules, without staff phone numbers", () => {
    const { data } = post("registrationSite", { link });
    expect(data).toMatchObject({ site: "Plant A", form: { needsApproval: true } });
    expect((data!["sites"] as Row[]).map((s) => s["site"])).toEqual(["Plant B"]);
    expect(JSON.stringify(data)).not.toContain("9800000000");
    expect(register(person(), "visitor", "site-c").error).toBe("This site cannot be chosen");
    expect(register(person(), "visitor", "site-b").data).toMatchObject({ site: "Plant B" });
  });

  it.each([
    [{ company: "" }, {}, "Enter your company"],
    [{ email: "" }, {}, "Enter your email address"],
    [{}, { safety: false }, "Agree to the safety rules first"],
    [{}, { emergencyPhone: "12" }, "Enter a 10-digit emergency number"],
    [{}, { equipment: [{ kind: "Drone", quantity: 1 }] }, "Choose the kind of equipment"],
    [{}, { meals: { lunch: 21 } }, "Ask for 20 meals at most"],
  ])("refuses %o %o", (more, extra, message) => {
    expect(register(person(more, extra)).error).toBe(message);
  });

  it("follows a visit from approval to check-out", () => {
    const own = register(person()).data!;
    expect(own).toMatchObject({ status: "waiting" });
    // This site does not ask for gender, so it is not kept.
    expect(extraNow().gender).toBeUndefined();
    expect(extraNow().emergencyPhone).toBe("9876500002");
    expect(change(guard, { status: "inside" }).error).toMatch(/waiting for approval/);
    expect(approve(guard, "security").error).toBe("Only a supervisor can approve this");
    expect(approve(guard, "host").ok).toBe(true);
    expect(extraNow().approvals![0]).toMatchObject({ status: "approved", by: "Test Guard" });
    expect(approve(admin, "security").ok).toBe(true);
    expect(change(guard, { status: "inside" }).error).toBe("Equipment is waiting for approval");

    const items = (index: number, patch: object) => ({
      extra: {
        ...extraNow(),
        equipment: extraNow().equipment!.map((e, i) => (i === index ? { ...e, ...patch } : e)),
      },
    });
    expect(change(guard, items(1, { clearance: "approved" })).error).toMatch(/Only a supervisor/);
    expect(change(guard, { extra: { ...extraNow(), equipment: [] } }).error).toMatch(/taken off/);
    expect(change(guard, { extra: { ...extraNow(), zones: [{ id: "z", name: "Z" }] } }).error).toBe(
      "Only a supervisor can change the areas on a pass",
    );
    expect(change(admin, items(1, { clearance: "refused" })).ok).toBe(true);
    expect(change(guard, { status: "inside" }).ok).toBe(true);
    expect(extraNow().equipment).toMatchObject([{ status: "inside" }, { status: "declared" }]);
    const mine = { pass: own["pass_number"], phone: "9876543210" };
    expect(post("myRegistration", mine).data).toMatchObject({ status: "inside" });
    expect(change(guard, { status: "left", ...items(0, { status: "returned" }) }).ok).toBe(true);
    expect(extraNow().equipment![0]!.outAt).toBeTruthy();
  });

  it("asks for approval again after a change", () => {
    const own = register(person({}, { equipment: [] })).data!;
    approve(admin, "host");
    approve(admin, "security");
    const mine = { pass: own["pass_number"], phone: "9876543210" };
    expect(post("myRegistration", mine).data).toMatchObject({ status: "expected" });
    const changed = post("changeMyRegistration", { ...mine, person: person({ purpose: "Audit" }) });
    expect(changed.data).toMatchObject({ status: "waiting", purpose: "Audit" });
  });

  it("lets an approved contractor in without a vehicle, until the site is full", () => {
    const today = new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);
    const work = (phone: string) =>
      person({ phone, visitor_type: "Contractor Visit", work_from: today, work_until: today });
    const list = () =>
      post("listRegistrations", { session: admin }).data!["registrations"] as Row[];
    const act = (action: string, session: string, phone: string, more: Row) => {
      const { id, version } = list().find((r) => r["phone"] === phone)!;
      return post(action, { session, id, version, ...more });
    };
    for (const phone of ["9876500011", "9876500012"]) {
      expect(register(work(phone), "contractor").data).toMatchObject({ status: "waiting" });
      const zones = [{ id: "z", name: "Stores" }];
      expect(act("reviewRegistration", admin, phone, { approve: true, zones }).ok).toBe(true);
    }
    const enter = (phone: string) =>
      act("gateRegistration", guard, phone, { enter: true, licence_seen: true });
    expect(enter("9876500011").ok).toBe(true);
    expect(rows()[0]).toMatchObject({ status: "inside", kyc_status: "not_started" });
    expect(extraNow().zones).toHaveLength(1);
    expect(extraNow().equipment!.every((e) => e.status === "inside")).toBe(true);
    expect(enter("9876500012").error).toBe("This site is full");
  });
});
