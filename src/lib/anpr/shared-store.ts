import type { SupabaseClient } from "@supabase/supabase-js";

import type { AppRole, AppUser } from "./auth-types";
import type { CrowdReading, CrowdZone } from "./crowd-engine";
import type { VisitorType } from "./registration";
import type { VisitExtra } from "./visit-extra";
import type { IdType, KycStatus, VisitorRecord, VisitorStatus } from "./visitor-engine";

// Rows and rules are defined in docs/database/shared-access.sql.

export type Row = Record<string, unknown>;
const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const time = (value: unknown) => (value ? new Date(String(value)).toISOString() : null);

export interface DbError {
  code?: string;
  message: string;
}

/** Turns a database refusal into a sentence for the person at the gate. */
export function explainError(error: DbError): string {
  if (error.code === "P0001") return error.message;
  if (error.code === "23505") {
    return error.message.includes("visitors_one_open_visit")
      ? "This mobile number already has an open visit, possibly at another location"
      : "A record with these details already exists";
  }
  if (error.code === "42501") return "You do not have permission to do this";
  if (error.code === "23503") return "This location still has records and cannot be deleted";
  if (["42P01", "PGRST202", "PGRST205"].includes(error.code ?? "")) {
    return "The shared database is not set up yet";
  }
  return "Not saved. Check the connection and try again";
}

/** The API returns at most 1,000 rows a time. */
async function readAll(
  page: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: DbError | null }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(explainError(error));
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}

export const zoneToRow = (z: CrowdZone) => ({
  id: z.id,
  facility_id: z.facilityId,
  name: z.name,
  camera_id: z.cameraId,
  capacity: z.capacity,
});

const rowToZone = (r: Row): CrowdZone => ({
  id: text(r["id"]),
  facilityId: text(r["facility_id"]),
  name: text(r["name"]),
  cameraId: text(r["camera_id"]),
  capacity: Number(r["capacity"]),
});

export const readingToRow = (r: CrowdReading) => ({
  id: r.id,
  zone_id: r.zoneId,
  people: r.count,
  counted_at: r.at,
  source: r.source,
});

const rowToReading = (r: Row): CrowdReading => ({
  id: text(r["id"]),
  zoneId: text(r["zone_id"]),
  count: Number(r["people"]),
  at: time(r["counted_at"]) ?? "",
  source: r["source"] === "model" ? "model" : "manual",
});

// One object, so that an unchanged visit compares as equal.
const NO_EXTRA = {};

export const visitorToRow = (v: VisitorRecord) => ({
  id: v.id,
  facility_id: v.facilityId,
  name: v.name,
  phone: v.phone,
  company: v.company,
  purpose: v.purpose,
  host: v.host,
  vehicle_number: v.vehicleNumber,
  status: v.status,
  expected_at: v.expectedAt,
  check_in_at: v.checkInAt,
  check_out_at: v.checkOutAt,
  denied_reason: v.deniedReason,
  kyc_status: v.kyc.status,
  kyc_id_type: v.kyc.idType,
  kyc_id_last4: v.kyc.idLast4,
  kyc_consent_at: v.kyc.consentAt,
  kyc_reviewed_by: v.kyc.reviewedBy,
  kyc_reviewed_at: v.kyc.reviewedAt,
  kyc_note: v.kyc.note,
  created_at: v.createdAt,
  visitor_type: v.visitorType ?? null,
  arrived_at: v.arrivedAt ?? null,
  leave_at: v.leaveAt ?? null,
  parking: v.needsParking ?? false,
  extra: v.extra ?? NO_EXTRA,
});

export const rowToVisitor = (r: Row): VisitorRecord => ({
  id: text(r["id"]),
  facilityId: text(r["facility_id"]),
  name: text(r["name"]),
  phone: text(r["phone"]),
  company: text(r["company"]),
  purpose: text(r["purpose"]),
  host: text(r["host"]),
  vehicleNumber: text(r["vehicle_number"]),
  status: text(r["status"]) as VisitorStatus,
  expectedAt: time(r["expected_at"]) ?? "",
  checkInAt: time(r["check_in_at"]),
  checkOutAt: time(r["check_out_at"]),
  deniedReason: text(r["denied_reason"]),
  kyc: {
    status: text(r["kyc_status"]) as KycStatus,
    idType: (r["kyc_id_type"] as IdType | null) ?? null,
    idLast4: text(r["kyc_id_last4"]),
    consentAt: time(r["kyc_consent_at"]),
    reviewedBy: (r["kyc_reviewed_by"] as string | null) ?? null,
    reviewedAt: time(r["kyc_reviewed_at"]),
    note: text(r["kyc_note"]),
  },
  createdAt: time(r["created_at"]) ?? "",
  version: Number(r["version"]),
  visitorType: (r["visitor_type"] as VisitorType | null) ?? undefined,
  ...(r["arrived_at"] ? { arrivedAt: time(r["arrived_at"]) } : {}),
  ...(r["parking_slot"] ? { parkingSlot: Number(r["parking_slot"]) } : {}),
  ...(r["leave_at"] ? { leaveAt: time(r["leave_at"]) } : {}),
  ...(r["extra"] && Object.keys(r["extra"]).length > 0 ? { extra: r["extra"] as VisitExtra } : {}),
  ...(r["parking"] === true || r["parking"] === "yes" ? { needsParking: true } : {}),
  ...(r["registration_id"] || text(r["id"]).startsWith("reg-") ? { registeredOnline: true } : {}),
});

const DAY = 24 * 60 * 60_000;

export interface SiteOpsRecords {
  zones: CrowdZone[];
  readings: CrowdReading[];
  visitors: VisitorRecord[];
}

export const mapSiteOps = (zones: Row[], readings: Row[], visitors: Row[]): SiteOpsRecords => ({
  zones: zones.map(rowToZone),
  readings: readings.map(rowToReading),
  visitors: visitors.map(rowToVisitor),
});

export const loadFacilityRows = (client: SupabaseClient): Promise<Row[]> =>
  readAll((a, b) =>
    client.from("manufacturing_facilities").select("*").order("name").order("id").range(a, b),
  );

/** Two weeks of counts and 90 days of visits, plus every visit still open. */
export async function loadSiteOps(
  client: SupabaseClient,
  now = Date.now(),
): Promise<SiteOpsRecords> {
  const countsFrom = new Date(now - 14 * DAY).toISOString();
  const visitsFrom = new Date(now - 90 * DAY).toISOString();
  const [zones, readings, visitors] = await Promise.all([
    readAll((a, b) => client.from("crowd_zones").select("*").order("id").range(a, b)),
    readAll((a, b) =>
      client
        .from("crowd_readings")
        .select("*")
        .gte("counted_at", countsFrom)
        .order("counted_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
    readAll((a, b) =>
      client
        .from("visitors")
        .select("*")
        .or(`created_at.gte.${visitsFrom},status.in.(expected,inside)`)
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
  ]);
  return mapSiteOps(zones, readings, visitors);
}

/** Saves one new record; returns a message when it was refused. */
export async function insertRow(
  client: SupabaseClient,
  table: string,
  row: object,
): Promise<string | null> {
  const { error } = await client.from(table).insert(row);
  return error ? explainError(error) : null;
}

export async function deleteRow(
  client: SupabaseClient,
  table: string,
  id: string,
): Promise<string | null> {
  const { data, error } = await client.from(table).delete().eq("id", id).select("id");
  if (error) return explainError(error);
  return data.length === 0 ? "You do not have permission to do this" : null;
}

export async function updateFacilityRow(
  client: SupabaseClient,
  row: { id: string },
): Promise<string | null> {
  const { data, error } = await client
    .from("manufacturing_facilities")
    .update(row)
    .eq("id", row.id)
    .select("id");
  if (error) return explainError(error);
  // A change the rules forbid is reported as "no rows", not as an error.
  return data.length === 0 ? "You do not have permission to do this" : null;
}

/** Only the columns that changed. */
export function visitorChanges(before: VisitorRecord, after: VisitorRecord): Row {
  const old = visitorToRow(before) as Row;
  return Object.fromEntries(
    Object.entries(visitorToRow(after)).filter(([key, value]) => old[key] !== value),
  );
}

/** Saves a change only if nobody else changed the visitor since it was read. */
export async function updateVisitorRow(
  client: SupabaseClient,
  before: VisitorRecord,
  after: VisitorRecord,
): Promise<{ visitor: VisitorRecord } | { error: string }> {
  const { data, error } = await client
    .from("visitors")
    .update(visitorChanges(before, after))
    .eq("id", before.id)
    .eq("version", before.version ?? 1)
    .select("*")
    .maybeSingle();
  if (error) return { error: explainError(error) };
  if (!data) return { error: "Someone else just changed this visitor. Check it and try again" };
  return { visitor: rowToVisitor(data as Row) };
}

export type StaffRecord = AppUser & { locationIds: string[] };

function rowToUser(r: Row): AppUser {
  return {
    id: text(r["user_id"]),
    email: text(r["email"]),
    fullName: text(r["full_name"]),
    role: text(r["role"]) as AppRole,
    badgeNumber: text(r["badge_number"]),
    department: text(r["department"]),
    isActive: r["is_active"] === true,
    lastLoginAt: time(r["last_login_at"]),
    createdAt: time(r["created_at"]) ?? "",
  };
}

export async function loadProfile(client: SupabaseClient, userId: string): Promise<AppUser | null> {
  const { data, error } = await client
    .from("user_profiles")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(explainError(error));
  return data ? rowToUser(data as Row) : null;
}

export async function loadStaff(client: SupabaseClient): Promise<StaffRecord[]> {
  const [people, places] = await Promise.all([
    readAll((a, b) =>
      client
        .from("user_profiles")
        .select("*")
        .not("user_id", "is", null)
        .order("full_name")
        .order("id")
        .range(a, b),
    ),
    readAll((a, b) =>
      client.from("user_locations").select("*").order("user_id").order("facility_id").range(a, b),
    ),
  ]);
  return people.map((p) => ({
    ...rowToUser(p),
    locationIds: places
      .filter((l) => l["user_id"] === p["user_id"])
      .map((l) => text(l["facility_id"])),
  }));
}

export async function saveStaffAccess(
  client: SupabaseClient,
  userId: string,
  change: { role?: AppRole; isActive?: boolean },
): Promise<string | null> {
  const { data, error } = await client
    .from("user_profiles")
    .update({
      ...(change.role ? { role: change.role } : {}),
      ...(change.isActive === undefined ? {} : { is_active: change.isActive }),
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId)
    .select("user_id");
  if (error) return explainError(error);
  return data.length === 0 ? "You do not have permission to do this" : null;
}

export async function setStaffLocation(
  client: SupabaseClient,
  userId: string,
  facilityId: string,
  allowed: boolean,
): Promise<string | null> {
  const table = client.from("user_locations");
  const { error } = allowed
    ? await table.upsert({ user_id: userId, facility_id: facilityId })
    : await table.delete().eq("user_id", userId).eq("facility_id", facilityId);
  return error ? explainError(error) : null;
}
