import { describe, expect, it } from "vitest";
import { buildSocVehicleRows } from "@/lib/anpr/soc-engine";
import { approveVisit, mayApprove, needsApproval } from "@/lib/anpr/visit-extra";

import { waitText } from "@/lib/anpr/command-center-engine";
import type { ManufacturingFacility } from "@/lib/anpr/facility-types";
import {
  appointmentOfVisit,
  computeVisitorQueueMetrics,
} from "@/lib/anpr/visitor-lifecycle-engine";
import {
  calendarDays,
  durationText,
  gateWaits,
  giveParking,
  letVisitorIn,
  moveCalendar,
  overstayMs,
  visitMs,
  visitorCounts,
  visitsByDay,
  visitState,
  waitingMs,
} from "@/lib/anpr/visit-tracking";
import { checkInVisitor, markArrived, type VisitorRecord } from "@/lib/anpr/visitor-engine";

const TZ = "Asia/Kolkata";
const NOW = new Date("2026-12-24T06:30:00Z"); // 12:00 in India
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR).toISOString();

const visit = (over: Partial<VisitorRecord> = {}): VisitorRecord => ({
  id: "v1",
  name: "Test Visitor",
  phone: "9876543210",
  company: "",
  purpose: "Audit",
  host: "Stores",
  vehicleNumber: "",
  facilityId: "a",
  expectedAt: at(0),
  status: "expected",
  checkInAt: null,
  checkOutAt: null,
  deniedReason: "",
  kyc: {
    status: "not_started",
    idType: "",
    idLast4: "",
    consentAt: null,
    reviewedBy: "",
    reviewedAt: null,
    note: "",
  } as unknown as VisitorRecord["kyc"],
  createdAt: at(-1),
  ...over,
});
const inside = (from: number, over: Partial<VisitorRecord> = {}) =>
  visit({ status: "inside", arrivedAt: at(from), checkInAt: at(from), ...over });

describe("times of a visit", () => {
  it("counts waiting from the gate to check-in, then stops", () => {
    expect(waitingMs(visit(), NOW.getTime())).toBeNull();
    const arrived = markArrived(visit(), NOW);
    if (!arrived.ok) throw new Error(arrived.error);
    expect(visitState(arrived.visitor, NOW.getTime())).toBe("waiting");
    expect(markArrived(arrived.visitor, NOW).ok).toBe(false);
    const later = new Date(NOW.getTime() + 25 * 60_000);
    expect(durationText(waitingMs(arrived.visitor, later.getTime()))).toBe("25 min");
    const entered = checkInVisitor(arrived.visitor, [], later);
    if (!entered.ok) throw new Error(entered.error);
    expect(waitingMs(entered.visitor, later.getTime() + 5 * HOUR)).toBe(25 * 60_000);
  });

  it("works out the visit and the time stayed too long", () => {
    const v = inside(-3, { expectedAt: at(-3), leaveAt: at(-1) });
    expect(visitMs(v, NOW.getTime())).toBe(3 * HOUR);
    expect(overstayMs(v, NOW.getTime())).toBe(HOUR);
    expect(visitState(v, NOW.getTime())).toBe("overstaying");
    const left = { ...v, status: "left" as const, checkOutAt: at(-2) };
    expect(visitMs(left, NOW.getTime())).toBe(HOUR);
    expect(overstayMs(left, NOW.getTime())).toBe(0);
  });

  it("writes durations simply", () => {
    expect([null, 0, 125, 120, 27 * 60, 48 * 60].map((m) => durationText(m && m * 60_000))).toEqual(
      ["", "0 min", "2 h 5 min", "2 h", "1 d 3 h", "2 d"],
    );
  });

  it("says when someone did not come", () => {
    expect(visitState(visit({ expectedAt: at(-3), leaveAt: at(-1) }), NOW.getTime())).toBe(
      "missed",
    );
  });
});

describe("parking places", () => {
  const car = (over: Partial<VisitorRecord> = {}) =>
    inside(0, { needsParking: true, vehicleNumber: "TN01AB1234", ...over });

  it("gives the lowest free place at that location, and none when full", () => {
    const parked = [
      car({ id: "x", parkingSlot: 1 }),
      car({ id: "y", parkingSlot: 2, status: "left" }),
      car({ id: "z", parkingSlot: 2, facilityId: "b" }),
    ];
    expect(giveParking(car(), parked, 3).parkingSlot).toBe(2);
    expect(giveParking(car(), parked, 1).parkingSlot).toBeUndefined();
    expect(giveParking(car({ needsParking: false }), parked, 3).parkingSlot).toBeUndefined();
    expect(giveParking(car({ vehicleNumber: "" }), parked, 3).parkingSlot).toBeUndefined();
  });
});

describe("the cards", () => {
  it("counts each visit where it belongs", () => {
    const people = [
      visit({ registeredOnline: true }),
      visit({ expectedAt: at(48) }),
      visit({ arrivedAt: at(-0.5) }),
      visit({ expectedAt: at(-72), leaveAt: at(-70) }),
      inside(-1, { vehicleNumber: "TN01AB1234", parkingSlot: 1 }),
      inside(-20, { expectedAt: at(-20), leaveAt: at(5) }),
      inside(-3, { status: "left", checkOutAt: at(-1) }),
    ];
    expect(visitorCounts(people, TZ, NOW, [{ visitorParking: 5 }, {}])).toMatchObject({
      today: 5,
      preRegistered: 1,
      expected: 1,
      scheduled: 1,
      waiting: 1,
      inside: 2,
      checkedInToday: 2,
      checkedOutToday: 1,
      overnight: 1,
      overstaying: 0,
      withVehicles: 1,
      parked: 1,
      parkingFree: 4,
    });
  });
});

describe("the calendar", () => {
  it("shows whole weeks from Monday", () => {
    expect(calendarDays("day", "2026-12-24")).toEqual(["2026-12-24"]);
    const week = calendarDays("week", "2026-12-24");
    expect([week[0], week.at(-1), week.length]).toEqual(["2026-12-21", "2026-12-27", 7]);
    const month = calendarDays("month", "2026-12-24");
    expect([month[0], month.at(-1), month.length]).toEqual(["2026-11-30", "2027-01-03", 35]);
    // A February that starts on a Monday needs only four weeks.
    expect(calendarDays("month", "2027-02-10")).toHaveLength(28);
  });

  it("moves by day, week and month", () => {
    expect(moveCalendar("day", "2026-12-31", 1)).toBe("2027-01-01");
    expect(moveCalendar("week", "2026-12-24", -1)).toBe("2026-12-17");
    expect(moveCalendar("month", "2027-01-31", 1)).toBe("2027-02-01");
    expect(moveCalendar("month", "2027-01-31", -1)).toBe("2026-12-01");
  });

  it("puts a visit on every day it lasts, by the local date", () => {
    const days = calendarDays("week", "2026-12-24");
    const late = visit({ id: "late", expectedAt: "2026-12-23T19:00:00Z" }); // 00:30 on the 24th
    const long = visit({ id: "long", expectedAt: at(-24), leaveAt: at(24) });
    const refused = visit({ id: "no", status: "denied" });
    const byDay = visitsByDay([late, long, refused], days, TZ);
    const ids = (d: string) => byDay.get(d)!.map((v) => v.id);
    expect(ids("2026-12-23")).toEqual(["long"]);
    expect(ids("2026-12-24")).toEqual(["long", "late"]);
    expect(ids("2026-12-25")).toEqual(["long"]);
    expect(ids("2026-12-26")).toEqual([]);
  });
});

describe("waiting time at the gate", () => {
  const site = {
    id: "a",
    videoSources: [{ cameraId: "cam-1" }],
  } as unknown as ManufacturingFacility;

  it("is measured from arrival to check-in, for the last day only", () => {
    const waits = gateWaits(
      [
        inside(-2, { arrivedAt: at(-2), checkInAt: at(-1.9) }),
        inside(-3, { id: "v2", arrivedAt: at(-3), checkInAt: at(-2.8) }),
        inside(-50, { id: "old", arrivedAt: at(-60), checkInAt: at(-50) }),
        visit({ id: "still-waiting", arrivedAt: at(-1) }),
        inside(-1, { id: "other-site", facilityId: "b", arrivedAt: at(-5), checkInAt: at(-1) }),
      ],
      [site],
      NOW.getTime(),
    );
    expect(waits).toEqual({ "CAM-1": 540 });
  });

  it("is left out when nobody was checked in", () => {
    expect(gateWaits([visit()], [site], NOW.getTime())).toEqual({});
    expect(waitText(0)).toBe("–");
    expect(waitText(540)).toBe("9m");
  });
});

describe("one list of visits", () => {
  const extra = {
    approvals: [
      { step: "host", status: "approved", by: "Asha", at: at(-1), note: "" },
      { step: "security", status: "waiting", by: "", at: null, note: "" },
    ],
  } as unknown as NonNullable<VisitorRecord["extra"]>;

  it("shows a visit from the Visitor app in the approval queue", () => {
    const a = appointmentOfVisit(visit({ extra, registeredOnline: true }), "Chennai Plant");
    expect(a).toMatchObject({ id: "v1", lifecycleStage: "pending_approval", passCode: "Online" });
    expect(a.approvals.map((s) => s.status)).toEqual(["approved", "pending"]);
  });

  it("does not let an unapproved visit in from any page", () => {
    const facilities = [{ id: "a", visitorParking: 2 } as unknown as ManufacturingFacility];
    const rules = { facilities, visitors: [], permits: [], blacklist: [] };
    expect(letVisitorIn(visit({ extra }), rules)).toMatchObject({ ok: false });
    const free = visit({ vehicleNumber: "TN09AB1234", needsParking: true });
    expect(letVisitorIn(free, rules)).toMatchObject({ ok: true, visitor: { parkingSlot: 1 } });
  });

  it("does not count a refused visitor as waiting", () => {
    const refused = visit({ status: "denied", deniedReason: "No ID", arrivedAt: at(-20) });
    const m = computeVisitorQueueMetrics([appointmentOfVisit(refused, "")], { nowMs: +NOW });
    expect([m.waitingAtGateCount, m.avgWaitingMinutes]).toEqual([0, 0]);
  });
});

describe("where a vehicle is", () => {
  it("is inside once its entry is recorded, also when the photo still needs a check", () => {
    const [row] = buildSocVehicleRows({
      detections: [
        { id: "d1", plateNumber: "TN09AB1234", verificationStatus: "review_recommended" },
      ] as never,
      visits: [{ id: "m1", normalizedPlate: "TN09AB1234", status: "ACTIVE" }] as never,
      vehicles: [],
      blacklist: [],
      securityAlerts: [],
      cameras: [],
      evidenceList: [],
    });
    expect(row).toMatchObject({ status: "Inside", securityStatus: "Verification Pending" });
  });
});

describe("one press to approve", () => {
  const extra = {
    approvals: ["host", "security"].map((step) => ({
      step,
      status: "waiting",
      by: "",
      at: null,
      note: "",
    })),
    equipment: [{ id: "e1", kind: "Camera", clearance: "waiting", status: "declared" }],
  } as unknown as NonNullable<VisitorRecord["extra"]>;

  it("answers every step and the equipment for a supervisor", () => {
    const result = approveVisit(visit({ extra }), { name: "Asha", isSupervisor: true });
    if (!result.ok) throw new Error(result.error);
    const after = result.visitor.extra!;
    expect(after.approvals!.map((a) => [a.status, a.by])).toEqual([
      ["approved", "Asha"],
      ["approved", "Asha"],
    ]);
    expect(after.equipment![0]!.clearance).toBe("approved");
    expect(needsApproval(result.visitor)).toBe(false);
  });

  it("lets a guard write down the host's yes only", () => {
    const guard = { name: "Guard", isSupervisor: false };
    const first = approveVisit(visit({ extra }), guard);
    if (!first.ok) throw new Error(first.error);
    expect(first.visitor.extra!.approvals!.map((a) => a.status)).toEqual(["approved", "waiting"]);
    expect(first.visitor.extra!.equipment![0]!.clearance).toBe("waiting");
    expect(mayApprove(first.visitor, false)).toBe(false);
    expect(approveVisit(first.visitor, guard)).toMatchObject({ ok: false });
  });
});
