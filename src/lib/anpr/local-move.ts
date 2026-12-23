import type { CrowdReading, CrowdZone } from "./crowd-engine";
import { isDemoSite } from "./demo-sites";
import { facilityToRow, LOCAL_FACILITIES_KEY } from "./facility-context";
import type { ManufacturingFacility } from "./facility-types";
import type { RecordsDb, RecordTable } from "./records-db";
import { readingToRow, visitorToRow, zoneToRow } from "./shared-store";
import { SITE_OPS_KEYS } from "./site-ops-context";
import type { VisitorRecord } from "./visitor-engine";

/** Records typed into this browser before the shared database was connected. */
export interface LocalRecords {
  facilities: ManufacturingFacility[];
  zones: CrowdZone[];
  readings: CrowdReading[];
  visitors: VisitorRecord[];
}

function read<T>(key: string): T[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

/** Demo records are left out, so they can never be uploaded. */
export function readLocalRecords(): LocalRecords {
  const zones = read<CrowdZone>(SITE_OPS_KEYS.zones).filter(
    (z) => !z.demo && !isDemoSite({ id: z.facilityId }),
  );
  const zoneIds = new Set(zones.map((z) => z.id));
  return {
    facilities: read<ManufacturingFacility>(LOCAL_FACILITIES_KEY).filter((f) => !isDemoSite(f)),
    zones,
    readings: read<CrowdReading>(SITE_OPS_KEYS.readings).filter(
      (r) => r.source !== "demo" && zoneIds.has(r.zoneId),
    ),
    visitors: read<VisitorRecord>(SITE_OPS_KEYS.visitors).filter(
      (v) => !v.demo && !isDemoSite({ id: v.facilityId }),
    ),
  };
}

export const countLocalRecords = (r: LocalRecords) =>
  r.facilities.length + r.zones.length + r.readings.length + r.visitors.length;

function writeLocalRecords(records: LocalRecords) {
  const save = (key: string, items: unknown[]) =>
    items.length
      ? window.localStorage.setItem(key, JSON.stringify(items))
      : window.localStorage.removeItem(key);
  save(LOCAL_FACILITIES_KEY, records.facilities);
  save(SITE_OPS_KEYS.zones, records.zones);
  save(SITE_OPS_KEYS.readings, records.readings);
  save(SITE_OPS_KEYS.visitors, records.visitors);
}

export function deleteLocalRecords() {
  writeLocalRecords({ facilities: [], zones: [], readings: [], visitors: [] });
}

/**
 * Copies this browser's records to the shared database. Only what the database accepted is
 * removed from the browser, so a failed or repeated run loses nothing and adds nothing twice.
 */
export async function moveLocalRecords(
  db: RecordsDb,
): Promise<{ moved: number; left: number; problems: string[] }> {
  const local = readLocalRecords();
  const problems = new Set<string>();
  const add = async (table: RecordTable, rows: object[]) => {
    const problem = await db.addMissing(table, rows);
    if (problem) problems.add(problem);
    return !problem;
  };

  // A location already in the database under the same ID or name is reused, not copied.
  let existingSites: Array<Record<string, unknown>>;
  try {
    existingSites = await db.loadFacilities();
  } catch (error) {
    const problem = error instanceof Error ? error.message : "Locations could not be read";
    return { moved: 0, left: countLocalRecords(local), problems: [problem] };
  }
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const siteIds = new Map<string, string>();
  for (const f of local.facilities) {
    const existing = existingSites.find(
      (row) =>
        row["id"] === f.id ||
        same(String(row["facility_id"]), f.facilityId) ||
        same(String(row["name"]), f.name),
    );
    if (existing) siteIds.set(f.id, String(existing["id"]));
    else if (await add("manufacturing_facilities", [facilityToRow(f)])) siteIds.set(f.id, f.id);
  }
  // A site moved in an earlier, interrupted run keeps its own ID.
  const siteFor = (id: string) => siteIds.get(id) ?? id;

  const zones = new Set<string>();
  for (const z of local.zones) {
    if (await add("crowd_zones", [zoneToRow({ ...z, facilityId: siteFor(z.facilityId) })])) {
      zones.add(z.id);
    }
  }

  const readings = new Set<string>();
  const ready = local.readings.filter((r) => zones.has(r.zoneId));
  for (let i = 0; i < ready.length; i += 500) {
    const batch = ready.slice(i, i + 500);
    if (await add("crowd_readings", batch.map(readingToRow))) {
      for (const r of batch) readings.add(r.id);
    }
  }

  const visitors = new Set<string>();
  for (const v of local.visitors) {
    if (await add("visitors", [visitorToRow({ ...v, facilityId: siteFor(v.facilityId) })])) {
      visitors.add(v.id);
    }
  }

  const readingsLeft = local.readings.filter((r) => !readings.has(r.id));
  const zonesNeeded = new Set(readingsLeft.map((r) => r.zoneId));
  const zonesLeft = local.zones.filter((z) => !zones.has(z.id) || zonesNeeded.has(z.id));
  const visitorsLeft = local.visitors.filter((v) => !visitors.has(v.id));
  // Keep a site while anything that points at it is still here.
  const sitesNeeded = new Set([...zonesLeft, ...visitorsLeft].map((item) => item.facilityId));
  const left: LocalRecords = {
    facilities: local.facilities.filter((f) => !siteIds.has(f.id) || sitesNeeded.has(f.id)),
    zones: zonesLeft,
    readings: readingsLeft,
    visitors: visitorsLeft,
  };
  writeLocalRecords(left);
  const remaining = countLocalRecords(left);
  return { moved: countLocalRecords(local) - remaining, left: remaining, problems: [...problems] };
}
