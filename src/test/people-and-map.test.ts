import { describe, expect, it } from "vitest";

import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import {
  crowdIncidents,
  crowdLevel,
  demoCrowd,
  peopleOnSite,
  weekHourMatrix,
  zoneHourMatrix,
  zoneStatuses,
  type CrowdReading,
  type CrowdZone,
} from "@/lib/anpr/crowd-engine";
import { isDemoSite, withDemoSites } from "@/lib/anpr/demo-sites";
import { cityCoordinates, facilityPosition, projectIndia, stateAt } from "@/lib/anpr/india-geo";
import { facilityForCamera } from "@/lib/anpr/location-scope";
import type { BlacklistRecord } from "@/lib/anpr/registry-types";
import { tailgatingIncidents } from "@/lib/anpr/tailgating-engine";
import type { CameraRecord } from "@/lib/anpr/types";
import {
  checkInVisitor,
  checkOutVisitor,
  demoVisitors,
  denyVisitor,
  registerVisitor,
  reviewKyc,
  startKyc,
  visitorIncidents,
  type VisitorRecord,
  type VisitorResult,
} from "@/lib/anpr/visitor-engine";
import { visitorCounts } from "@/lib/anpr/visit-tracking";

const NOW = new Date("2026-12-23T08:30:00.000Z"); // 14:00 in India
const TZ = "Asia/Kolkata";
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

const zone: CrowdZone = {
  id: "z1",
  facilityId: "f1",
  name: "Canteen",
  cameraId: "",
  capacity: 100,
};
const reading = (count: number, minutesAgo: number, zoneId = "z1"): CrowdReading => ({
  id: `${zoneId}-${minutesAgo}`,
  zoneId,
  count,
  at: ago(minutesAgo),
  source: "manual",
});

function ok(result: VisitorResult): VisitorRecord {
  if (!result.ok) throw new Error(result.error);
  return result.visitor;
}
const input = {
  name: "Test Person",
  phone: "+91 98765-43210",
  company: "",
  purpose: "Audit",
  host: "Stores",
  vehicleNumber: "tn 58 ab 1234",
  facilityId: "f1",
  expectedAt: NOW.toISOString(),
};
const visitor = () => ok(registerVisitor(input, [], "v1", NOW));

describe("India map", () => {
  it.each([
    ["Madurai", "Tamil Nadu"],
    ["Bengaluru", "Karnataka"],
    ["Delhi", "Delhi"],
    ["Srinagar", "Jammu & Kashmir"],
    ["Guwahati", "Assam"],
    ["Kolkata", "West Bengal"],
    ["Ahmedabad", "Gujarat"],
  ])("places %s inside %s", (city, state) => {
    const [lat, lng] = cityCoordinates(city)!;
    const { x, y } = projectIndia(lat, lng);
    expect(stateAt(x, y)).toBe(state);
  });

  it("knows older city names and does not guess unknown ones", () => {
    expect(cityCoordinates(" bangalore ")).toEqual(cityCoordinates("Bengaluru"));
    expect(cityCoordinates("Atlantis")).toBeNull();
  });

  it("prefers exact coordinates and marks a city position as approximate", () => {
    const [demo] = withDemoSites([], []);
    expect(facilityPosition(demo!)?.approximate).toBe(false);
    expect(facilityPosition({ ...demo!, latitude: null, longitude: null })?.approximate).toBe(true);
    expect(facilityPosition({ ...demo!, latitude: null, longitude: null, city: "" })).toBeNull();
  });
});

describe("Demo sites", () => {
  it("does not take cameras from a real site and is fully removable", () => {
    const cameras = ["CAM-01", "CAM-02"].map((cameraId) => ({
      id: cameraId,
      cameraId,
      name: cameraId,
    })) as CameraRecord[];
    const [base] = withDemoSites([], []);
    const real = {
      ...base!,
      id: "real",
      videoSources: withDemoSites([], [cameras[0]!])[0]!.videoSources,
    };
    const next = withDemoSites([real], cameras);
    expect(facilityForCamera(next, "CAM-01")?.id).toBe("real");
    expect(isDemoSite(facilityForCamera(next, "CAM-02")!)).toBe(true);
    expect(next.filter((f) => !isDemoSite(f))).toEqual([real]);
    expect(withDemoSites(next, cameras)).toHaveLength(next.length);
  });
});

describe("Crowd", () => {
  it("treats the limit itself as allowed", () => {
    expect([79, 80, 100, 101].map((n) => crowdLevel(n, 100))).toEqual([
      "normal",
      "busy",
      "busy",
      "over",
    ]);
  });

  it("does not present an old count as the current one", () => {
    const [status] = zoneStatuses([zone], [reading(150, 121)], NOW.getTime());
    expect(status!.count).toBeNull();
    expect(status!.level).toBe("normal");
    expect(crowdIncidents([zone], [reading(150, 121)], [], NOW.getTime())).toEqual([]);
  });

  it("adds the latest count of each zone", () => {
    const zones = [zone, { ...zone, id: "z2" }];
    const readings = [reading(10, 30), reading(25, 5), reading(7, 10, "z2")];
    expect(peopleOnSite(zoneStatuses(zones, readings, NOW.getTime()))).toBe(32);
  });

  it("keeps one alert while a zone stays over its limit", () => {
    const first = crowdIncidents([zone], [reading(50, 40), reading(105, 30)], [], NOW.getTime());
    const later = crowdIncidents(
      [zone],
      [reading(50, 40), reading(105, 30), reading(130, 5)],
      [],
      NOW.getTime(),
    );
    expect(first).toHaveLength(1);
    expect(later[0]!.id).toBe(first[0]!.id);
    expect(first[0]!.severity).toBe("High");
    expect(later[0]!.severity).toBe("Critical");
  });

  it("leaves hours without a count empty", () => {
    const [row] = zoneHourMatrix([zone], [reading(20, 10), reading(35, 20)], TZ, NOW);
    expect(row!.hours[13]).toBe(35);
    expect(row!.hours[14]).toBeNull();
  });

  it("does not add people because a zone was counted twice in an hour", () => {
    const week = weekHourMatrix([reading(20, 10), reading(40, 20), reading(5, 15, "z2")], TZ);
    expect(week[2]![13]).toBe(35); // Wednesday: average of 20 and 40, plus 5
  });

  it("labels demo alerts", () => {
    const demo = demoCrowd(["f1"], NOW);
    expect(demo.readings.every((r) => r.source === "demo")).toBe(true);
    const incidents = crowdIncidents(demo.zones, demo.readings, [], NOW.getTime());
    expect(incidents.length).toBeGreaterThan(0);
    expect(incidents.every((i) => i.title.startsWith("[DEMO]"))).toBe(true);
  });
});

describe("Visitors", () => {
  it("cleans the phone number and blocks a second open visit", () => {
    const first = visitor();
    expect(first.phone).toBe("9876543210");
    expect(registerVisitor({ ...input, phone: "9876543210" }, [first], "v2", NOW).ok).toBe(false);
    const left = ok(checkOutVisitor(ok(checkInVisitor(first, [], NOW)), NOW));
    expect(registerVisitor(input, [left], "v2", NOW).ok).toBe(true);
  });

  it("only moves forward through a visit", () => {
    const inside = ok(checkInVisitor(visitor(), [], NOW));
    expect(checkInVisitor(inside, [], NOW).ok).toBe(false);
    expect(checkOutVisitor(visitor(), NOW).ok).toBe(false);
    expect(denyVisitor(inside, "late").ok).toBe(false);
    expect(denyVisitor(visitor(), " ").ok).toBe(false);
  });

  it("stops a watchlisted vehicle at check-in", () => {
    const listed = {
      vehicleNumber: "TN58AB1234",
      normalizedPlate: "TN58AB1234",
      status: "ACTIVE",
    } as BlacklistRecord;
    expect(checkInVisitor(visitor(), [listed], NOW).ok).toBe(false);
    expect(checkInVisitor(visitor(), [{ ...listed, status: "RESOLVED" }], NOW).ok).toBe(true);
  });

  it("counts people from earlier days as inside, but not as today's check-ins", () => {
    const inside = ok(checkInVisitor(visitor(), [], new Date(ago(30 * 60))));
    const counts = visitorCounts([inside], TZ, NOW);
    expect(counts).toMatchObject({ inside: 1, checkedInToday: 0, overstaying: 1 });
    expect(visitorIncidents([inside], [], NOW.getTime()).map((i) => i.category)).toEqual([
      "Visitor overstay",
      "Missing Documents",
    ]);
  });

  it("gives demo visitors unique ids and phone numbers", () => {
    const people = demoVisitors(["a", "b", "c"], NOW);
    expect(new Set(people.map((v) => v.id)).size).toBe(people.length);
    expect(new Set(people.map((v) => v.phone)).size).toBe(people.length);
    expect(people.every((v) => v.demo)).toBe(true);
  });
});

describe("KYC", () => {
  const details = { idType: "Aadhaar" as const, idLast4: "1234", consent: true };

  it("needs consent and refuses a full ID number", () => {
    expect(startKyc(visitor(), { ...details, consent: false }, NOW).ok).toBe(false);
    expect(startKyc(visitor(), { ...details, idLast4: "123412341234" }, NOW).ok).toBe(false);
  });

  it("records an ID as seen, never as verified", () => {
    expect(reviewKyc(visitor(), "id_seen", "Officer", "", NOW).ok).toBe(false);
    const pending = ok(startKyc(visitor(), details, NOW));
    expect(pending.kyc.status).toBe("pending");
    expect(ok(reviewKyc(pending, "id_seen", "Officer", "", NOW)).kyc.status).toBe("id_seen");
    expect(demoVisitors(["a"], NOW).some((v) => v.kyc.status === "verified")).toBe(false);
  });

  it("keeps a rejected visitor out until checked again", () => {
    const pending = ok(startKyc(visitor(), details, NOW));
    expect(reviewKyc(pending, "rejected", "Officer", "", NOW).ok).toBe(false);
    const rejected = ok(reviewKyc(pending, "rejected", "Officer", "Name differs", NOW));
    expect(checkInVisitor(rejected, [], NOW).ok).toBe(false);
    expect(checkInVisitor(ok(startKyc(rejected, details, NOW)), [], NOW).ok).toBe(true);
  });
});

describe("Tailgating", () => {
  const read = (plateNumber: string, second: number, extra: Partial<DetectionRecord> = {}) =>
    ({
      id: `${plateNumber}-${second}`,
      plateNumber,
      cameraId: "CAM-01",
      cameraName: "Main gate",
      cameraLocation: "Gate",
      zone: "Entry",
      detectionTimestamp: new Date(NOW.getTime() + second * 1000).toISOString(),
      isDuplicateSuppressed: false,
      ...extra,
    }) as DetectionRecord;

  it("flags a second vehicle seconds behind the first", () => {
    const found = tailgatingIncidents([read("KA01MN9999", 4), read("TN58AB1234", 0)]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ category: "Tailgating", vehicleNumber: "KA01MN9999" });
    expect(found[0]!.title).toContain("Possible");
  });

  it.each([
    ["the gap is long enough", [read("TN58AB1234", 0), read("KA01MN9999", 7)]],
    ["it is the same plate misread", [read("TN58AB1234", 0), read("TN58A81234", 2)]],
    ["a character was missed", [read("TN58AB1234", 0), read("TN58AB123", 2)]],
    ["the cameras differ", [read("TN58AB1234", 0), read("KA01MN9999", 2, { cameraId: "CAM-02" })]],
    [
      "the read was a suppressed duplicate",
      [read("TN58AB1234", 0), read("KA01MN9999", 2, { isDuplicateSuppressed: true })],
    ],
  ])("stays quiet when %s", (_, detections) => {
    expect(tailgatingIncidents(detections)).toEqual([]);
  });
});
