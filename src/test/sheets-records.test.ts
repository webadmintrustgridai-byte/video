import { beforeEach, describe, expect, it } from "vitest";

import { facilityToRow } from "@/lib/anpr/facility-context";
import { sheetRecords, type RecordsDb } from "@/lib/anpr/records-db";
import { readingToRow, visitorToRow, zoneToRow } from "@/lib/anpr/shared-store";
import {
  checkInVisitor,
  checkOutVisitor,
  registerVisitor,
  reviewKyc,
  startKyc,
  type VisitorRecord,
} from "@/lib/anpr/visitor-engine";
import type { ManufacturingFacility } from "@/lib/anpr/facility-types";

import { KEY, sheetServer } from "./sheet-server";

const site = (over: Partial<ManufacturingFacility> = {}): ManufacturingFacility => ({
  id: "site-1",
  facilityId: "MDU",
  name: "Madurai",
  companyName: "Test Co",
  category: "Manufacturing Facility",
  description: "",
  status: "ACTIVE",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  country: "India",
  state: "Tamil Nadu",
  city: "Madurai",
  address: "",
  latitude: 9.92,
  longitude: 78.12,
  locationType: "Both",
  locations: [],
  videoSources: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...over,
});

function visitor(id: string, phone = "9876543210", over: Partial<VisitorRecord> = {}) {
  const result = registerVisitor(
    {
      name: "Test Visitor",
      phone,
      company: "",
      purpose: "Audit",
      host: "Stores",
      vehicleNumber: "",
      facilityId: "site-1",
      expectedAt: new Date().toISOString(),
    },
    [],
    id,
  );
  if (!result.ok) throw new Error(result.error);
  return { ...result.visitor, version: 1, ...over };
}

function done<T extends { ok: boolean }>(result: T) {
  if (!result.ok) throw new Error("the app rule refused this");
  return (result as unknown as { visitor: VisitorRecord }).visitor;
}

let server: ReturnType<typeof sheetServer>;
let db: RecordsDb;
beforeEach(() => {
  server = sheetServer();
  db = sheetRecords({ webAppUrl: "https://example.test/exec", apiKey: KEY }, server.fetchFn);
});

describe("Google Sheets as the database", () => {
  it("saves and reads back every kind of record", async () => {
    expect(await db.insert("manufacturing_facilities", facilityToRow(site()))).toBeNull();
    const zone = { id: "z1", facilityId: "site-1", name: "Canteen", cameraId: "", capacity: 5 };
    expect(await db.insert("crowd_zones", zoneToRow(zone))).toBeNull();
    const reading = {
      id: "r1",
      zoneId: "z1",
      count: 0,
      at: new Date().toISOString(),
      source: "manual" as const,
    };
    expect(await db.insert("crowd_readings", readingToRow(reading))).toBeNull();
    const person = visitor("v1", "9876543210", { name: "=Formula Name" });
    expect(await db.insert("visitors", visitorToRow(person))).toBeNull();

    const [row] = await db.loadFacilities();
    expect(row).toMatchObject({ name: "Madurai", latitude: 9.92, video_sources: [] });
    expect(await db.loadSiteOps()).toEqual({
      zones: [zone],
      readings: [reading],
      visitors: [person],
    });
    // Nothing private may end up in a web address.
    expect(new Set(server.urls)).toEqual(new Set(["https://example.test/exec"]));
  });

  it("follows one visitor from the ID check to leaving, and keeps leading zeros", async () => {
    let person: VisitorRecord = visitor("v1");
    await db.insert("visitors", visitorToRow(person));
    const change = async (next: VisitorRecord) => {
      const result = await db.updateVisitor(person, next);
      if ("error" in result) throw new Error(result.error);
      person = result.visitor;
    };
    await change(done(startKyc(person, { idType: "Aadhaar", idLast4: "0042", consent: true })));
    await change(done(reviewKyc(person, "id_seen", "Officer", "")));
    await change(done(checkInVisitor(person, [])));
    await change(done(checkOutVisitor(person)));
    expect(person).toMatchObject({
      status: "left",
      version: 5,
      kyc: { idLast4: "0042", reviewedBy: "Officer" },
    });
    expect((await db.loadSiteOps()).visitors).toEqual([person]);
  });

  it("refuses what the rules forbid", async () => {
    const person = visitor("v1");
    await db.insert("visitors", visitorToRow(person));
    expect(await db.insert("visitors", visitorToRow(visitor("v2")))).toMatch(/open visit/);
    const verified = { ...person, kyc: { ...person.kyc, status: "verified" as const } };
    expect(await db.updateVisitor(person, verified)).toMatchObject({ error: /./ });
    expect(await db.updateVisitor(person, { ...person, status: "left" })).toMatchObject({
      error: "A visit cannot go from expected to left",
    });
    expect(
      await db.updateVisitor({ ...person, version: 9 }, { ...person, status: "inside" }),
    ).toMatchObject({ error: expect.stringMatching(/Someone else/) });

    await db.insert("manufacturing_facilities", facilityToRow(site()));
    expect(
      await db.insert("manufacturing_facilities", facilityToRow(site({ id: "site-2" }))),
    ).toMatch(/already exists/);
    expect(await db.remove("manufacturing_facilities", "site-1")).toMatch(/still has records/);
  });

  it("keeps a watchlisted vehicle out", async () => {
    await db.insert(
      "visitors",
      visitorToRow(visitor("v1", "9876543210", { vehicleNumber: "TN 1" })),
    );
    server.sandbox["readBlacklistRows_"] = () => [{ Normalized_Plate: "TN1", Status: "ACTIVE" }];
    const [person] = (await db.loadSiteOps()).visitors;
    expect(await db.updateVisitor(person!, done(checkInVisitor(person!, [])))).toEqual({
      error: "This vehicle is on the watchlist",
    });
  });

  it("adds a repeated record only once", async () => {
    const row = visitorToRow(visitor("v1"));
    expect(await db.addMissing("visitors", [row, row])).toBeNull();
    expect(await db.addMissing("visitors", [row])).toBeNull();
    expect((await db.loadSiteOps()).visitors).toHaveLength(1);
  });

  it("needs a key, and says so plainly", async () => {
    const wrong = sheetRecords(
      { webAppUrl: "https://example.test/exec", apiKey: "wrong" },
      server.fetchFn,
    );
    await expect(wrong.loadSiteOps()).rejects.toThrow("The Google Sheets key is wrong");
    server.props.delete("API_KEY");
    await expect(db.loadSiteOps()).rejects.toThrow(/set API_KEY/);
    const offline = sheetRecords({ webAppUrl: "https://example.test/exec", apiKey: KEY }, (() =>
      Promise.reject(new Error("Failed to fetch"))) as unknown as typeof fetch);
    expect(await offline.insert("visitors", {})).toMatch(/did not answer/);
  });

  it("never deletes a tab", () => {
    server.book.insertSheet("Salary 2026");
    server.book.insertSheet("VEHICLE_TAGS");
    (server.sandbox["initializeDatabase"] as () => unknown)();
    expect(server.tabs.has("Salary 2026")).toBe(true);
    expect(server.tabs.has("VEHICLE_TAGS")).toBe(true);
    expect(server.tabs.has("VISITORS")).toBe(true);
  });
});
