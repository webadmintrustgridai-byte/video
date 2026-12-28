import { z } from "zod";

import { ALL_VEHICLE_TYPES, type VehicleType } from "./anpr-types";
import type { VehicleCategory, VehicleRecord, VehicleStatus } from "./registry-types";
import type { Row } from "./shared-store";
import { VISIT_TYPES, type FormRules, type VisitType } from "./site-rules";
import type { VisitExtra } from "./visit-extra";

// The rules here are for quick messages. `apps-script/Code.gs` checks every one of them again.

export type PersonType = "visitor" | "contractor" | "employee";
export const PERSON_LABEL: Record<PersonType, string> = {
  visitor: "Visitor",
  contractor: "Contractor",
  employee: "Employee",
};

export const VISITOR_TYPES = [
  "Guest",
  "Vendor",
  "Delivery",
  "Interview candidate",
  "VIP",
  "Government official",
  "Service engineer",
] as const;
/** Older visits keep the names of the shorter list. */
export type VisitorType = (typeof VISITOR_TYPES)[number] | VisitType;
export const ALL_VISITOR_TYPES = [...VISITOR_TYPES, ...VISIT_TYPES] as const;
/** Employees are managed elsewhere. Those who registered before are still known at the gate. */
export const FORM_TYPES = ["visitor", "contractor"] as const;

export const ID_TYPES = [
  "Aadhaar",
  "Driving licence",
  "Passport",
  "Voter ID",
  "PAN card",
  "Company ID",
] as const;
export type IdType = (typeof ID_TYPES)[number];

/** How long a visit may be, and how far ahead it can be booked. */
export const MAX_STAY_DAYS = 30;
export const BOOK_AHEAD_DAYS = 90;

/** `registered` is a visitor nobody had to approve; the visit itself is in the visitor list. */
export type RegistrationStatus = "registered" | "waiting" | "approved" | "refused";

export interface RegistrationDetails {
  name: string;
  company: string;
  department: string;
  employee_number: string;
  host: string;
  purpose: string;
  vehicle_number: string;
  vehicle_type: string;
  licence_last4: string;
  licence_valid_until: string;
  visit_at: string;
  work_from: string;
  work_until: string;
  /** From here on only for visitors. */
  visitor_type: string;
  email: string;
  /** When they expect to leave. */
  leave_at: string;
  /** "yes" when they need a parking place. */
  parking: string;
  /** The document they will show at the gate. Never its number. */
  id_type: string;
  /** Equipment, meals, emergency contact and the other details in `visit-extra.ts`. */
  extra?: VisitExtra;
}

export interface Registration extends RegistrationDetails {
  id: string;
  facility_id: string;
  person_type: PersonType;
  status: RegistrationStatus;
  pass_number: string;
  phone: string;
  /** New details waiting for approval. The ones above stay valid until then. */
  pending: RegistrationDetails | null;
  review_note: string;
  reviewed_by: string;
  created_at: string;
  version: number;
  demo?: boolean;
}

/** What the person who registered gets back. */
export interface OwnRegistration extends RegistrationDetails {
  person_type: PersonType;
  phone: string;
  pass_number: string;
  status: string;
  change_waiting: boolean;
  note: string;
  site: string;
  /** Live check-in/out and tracked area when checked in at the gate. */
  check_in_at?: string | undefined;
  check_out_at?: string | undefined;
  parking_slot?: string | undefined;
  current_area?: string | undefined;
  /** What this site's form asks. Missing when the site has no rules of its own. */
  form?: FormRules | undefined;
  photo?: string | undefined;
}

const PLATE = /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$/;
export const plateKey = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const passKey = (text: string) => plateKey(text).replace(/^GW/, "");
/** Today in India, as 2026-12-31. */
export const today = (now = Date.now()) =>
  new Date(now + 5.5 * 3_600_000).toISOString().slice(0, 10);

const needed = (message: string) => z.string().trim().min(2, message).max(80);
const optional = z.string().trim().max(80).default("");
const plate = z
  .string()
  .transform(plateKey)
  .pipe(z.string().regex(PLATE, "Check the vehicle number, for example TN 01 AB 1234"));
const date = (message: string) => z.string().regex(/^\d{4}-\d{2}-\d{2}$/, message);
const phone = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, "").replace(/^\+?91(?=\d{10}$)/, ""))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number"));
const vehicleType = z.enum(ALL_VEHICLE_TYPES as [VehicleType, ...VehicleType[]], {
  message: "Choose the vehicle type",
});
const maybePlate = z.union([z.literal(""), plate], {
  message: "Check the vehicle number, for example TN 01 AB 1234",
});
const vehicleAndLicence = {
  vehicle_number: plate,
  vehicle_type: vehicleType,
  licence_last4: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{4}$/, "Enter only the last 4 characters of the driving licence"),
  licence_valid_until: date("Enter the date your driving licence is valid until").refine(
    (d) => d >= today(),
    "This driving licence has expired",
  ),
};

const visit = {
  name: needed("Enter your name"),
  phone,
  company: needed("Enter your company, or Self"),
  host: needed("Enter who you are meeting"),
  purpose: needed("Enter the purpose"),
  visit_at: z.string().min(1, "Choose the visit date and time"),
  leave_at: z.string().min(1, "Choose when you will leave"),
  email: z
    .union([z.literal(""), z.string().trim().email().max(120)], {
      message: "Check the email address",
    })
    .default(""),
  parking: z.enum(["yes", ""]).default(""),
  id_type: z.enum(ID_TYPES, { message: "Choose the ID you will bring" }),
  visitor_type: z.enum(ALL_VISITOR_TYPES, { message: "Choose the type of visit" }),
};
type Times = Record<"visit_at" | "leave_at", string>;
const leavesLater = (d: Times) => Date.parse(d.leave_at) > Date.parse(d.visit_at);
const LEAVES_LATER = "The check-out time must be after the check-in time";
const isShortStay = (d: Times) =>
  Date.parse(d.leave_at) - Date.parse(d.visit_at) <= MAX_STAY_DAYS * 86_400_000;
const SHORT_STAY = `A visit can be ${MAX_STAY_DAYS} days at most`;
const work = {
  ...visit,
  work_from: date("Enter when the work starts"),
  work_until: date("Enter when the work ends"),
};
type Work = Record<"work_from" | "work_until", string>;
const workDates = (d: Work) => d.work_until >= d.work_from && d.work_until >= today();

const schemas = {
  visitor: z
    .object({ ...visit, vehicle_number: maybePlate, vehicle_type: optional })
    .refine(leavesLater, LEAVES_LATER)
    .refine(isShortStay, SHORT_STAY),
  contractor: z
    .object({ ...work, ...vehicleAndLicence })
    .refine(leavesLater, LEAVES_LATER)
    .refine(isShortStay, SHORT_STAY)
    .refine(workDates, "Check the work dates")
    .refine(
      (d) => d.licence_valid_until >= d.work_from,
      "This driving licence expires before the work starts",
    ),
  /** Without a vehicle there is no driving licence to check. */
  contractorOnFoot: z
    .object({ ...work, vehicle_number: z.literal("") })
    .refine(leavesLater, LEAVES_LATER)
    .refine(isShortStay, SHORT_STAY)
    .refine(workDates, "Check the work dates"),
  employee: z.object({
    name: needed("Enter your name"),
    phone,
    department: needed("Enter your department"),
    employee_number: optional,
    ...vehicleAndLicence,
  }),
};

/** `2026-12-31T10:00` in the person's own time, for a date and time box. */
export function localTime(iso: string): string {
  if (!iso) return "";
  const at = new Date(iso);
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export const STAYS = {
  "1": "1 hour",
  "2": "2 hours",
  "4": "4 hours",
  "8": "8 hours",
  "24": "24 hours",
  overnight: "Overnight, until 9 am the next day",
  custom: "Several days, or another time",
} as const;
export type Stay = keyof typeof STAYS;

/** Check-in and expected check-out. An empty text means that part is not chosen yet. */
export function visitTimes(
  chosen: { now: boolean; day: string; time: string; stay: Stay; leave: string },
  now = Date.now(),
): { visit_at: string; leave_at: string } {
  const iso = (at: Date) => (Number.isNaN(at.getTime()) ? "" : at.toISOString());
  const start = chosen.now ? new Date(now) : new Date(`${chosen.day}T${chosen.time}`);
  let leave = new Date(start.getTime() + Number(chosen.stay) * 3_600_000);
  if (chosen.stay === "custom") leave = new Date(chosen.leave);
  if (chosen.stay === "overnight") {
    leave = new Date(start);
    leave.setDate(leave.getDate() + 1);
    leave.setHours(9, 0, 0, 0);
  }
  return { visit_at: iso(start), leave_at: iso(leave) };
}

export type CheckedPerson =
  { ok: true; person: Record<string, string> } | { ok: false; error: string };

export function checkPerson(type: PersonType, input: Record<string, string>): CheckedPerson {
  const onFoot = type === "contractor" && !input["vehicle_number"]?.trim();
  const result = schemas[onFoot ? "contractorOnFoot" : type].safeParse(input);
  return result.success
    ? { ok: true, person: result.data }
    : { ok: false, error: result.error.issues[0]?.message ?? "Check the details" };
}

/** Why an approved person may not come in now, or null. The script decides in the end. */
export function gateProblem(r: Registration, day = today()): string | null {
  if (r.status !== "approved") return "Not approved yet";
  if (r.work_from && r.work_from > day) return "The work has not started yet";
  if (r.work_until && r.work_until < day) return "The work period has ended";
  if (r.licence_valid_until && r.licence_valid_until < day)
    return "The driving licence has expired";
  return null;
}

/** Why a pass cannot be used now, or null. It stops by itself after check-out or its last day. */
export function passProblem(own: OwnRegistration, now = Date.now()): string | null {
  if (own.status === "waiting") return "The QR code appears here once you are approved.";
  if (!["expected", "approved", "inside"].includes(own.status)) return "This pass is not valid.";
  if (own.person_type === "visitor") {
    return own.leave_at && Date.parse(own.leave_at) < now
      ? "This pass has expired. Please go to the gate if you are still inside."
      : null;
  }
  return own.work_until && own.work_until < today(now) ? "This pass has expired." : null;
}

/** Matches a vehicle number or a pass number, also while it is still being typed. */
export function matchesGateSearch(r: Registration, typed: string): boolean {
  const key = plateKey(typed);
  if (key.length < 3) return false;
  return (
    plateKey(r.vehicle_number).includes(key) ||
    (passKey(typed).length >= 3 && passKey(r.pass_number).startsWith(passKey(typed)))
  );
}

const DETAILS = [
  "name",
  "company",
  "department",
  "employee_number",
  "host",
  "purpose",
  "vehicle_number",
  "vehicle_type",
  "licence_last4",
  "licence_valid_until",
  "visit_at",
  "work_from",
  "work_until",
  "visitor_type",
  "email",
  "leave_at",
  "parking",
  "id_type",
] as const satisfies readonly (keyof RegistrationDetails)[];

const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const rowToDetails = (r: Row) =>
  ({
    ...Object.fromEntries(DETAILS.map((key) => [key, text(r[key])])),
    ...(r["extra"] ? { extra: r["extra"] as VisitExtra } : {}),
  }) as unknown as RegistrationDetails;

export const rowToRegistration = (r: Row): Registration => ({
  ...rowToDetails(r),
  id: text(r["id"]),
  facility_id: text(r["facility_id"]),
  person_type: text(r["person_type"]) as PersonType,
  status: text(r["status"]) as RegistrationStatus,
  pass_number: text(r["pass_number"]),
  phone: text(r["phone"]),
  pending: r["pending"] ? rowToDetails(r["pending"] as Row) : null,
  review_note: text(r["review_note"]),
  reviewed_by: text(r["reviewed_by"]),
  created_at: text(r["created_at"]),
  version: Number(r["version"]),
});

export const rowToOwn = (r: Row): OwnRegistration => ({
  ...rowToDetails(r),
  person_type: text(r["person_type"]) as PersonType,
  phone: text(r["phone"]),
  pass_number: text(r["pass_number"]),
  status: text(r["status"]),
  change_waiting: r["change_waiting"] === true,
  note: text(r["note"]),
  site: text(r["site"]),
  ...(r["check_in_at"] ? { check_in_at: text(r["check_in_at"]) } : {}),
  ...(r["check_out_at"] ? { check_out_at: text(r["check_out_at"]) } : {}),
  ...(r["parking_slot"] ? { parking_slot: text(r["parking_slot"]) } : {}),
  ...(r["current_area"] ? { current_area: text(r["current_area"]) } : {}),
  ...(r["form"] ? { form: r["form"] as FormRules } : {}),
  ...(r["photo"] ? { photo: text(r["photo"]) } : {}),
});

const STATUSES: VehicleStatus[] = ["Active", "Suspended", "Expired", "Revoked", "Blacklisted"];

/** A row of the VEHICLES tab. */
export function rowToVehicle(r: Row): VehicleRecord {
  const status = text(r["status"]).toLowerCase();
  return {
    id: text(r["id"]),
    registrationNumber: text(r["number"]),
    normalizedPlate: plateKey(text(r["number"])),
    ownerName: text(r["owner"]),
    contactNumber: text(r["phone"]),
    departmentOrFlat: text(r["department"]),
    vehicleType: (text(r["type"]) || "Other") as VehicleRecord["vehicleType"],
    vehicleColor: (text(r["color"]) || "Unknown") as VehicleRecord["vehicleColor"],
    vehicleCategory: (text(r["category"]) || "Visitor") as VehicleCategory,
    registrationDate: text(r["registered_on"]),
    // Older rows say Authorized
    status: STATUSES.find((s) => s.toLowerCase() === status) ?? "Active",
    notes: "",
    createdAt: text(r["created_at"]),
    updatedAt: text(r["updated_at"]),
    shared: true,
  };
}

// The link carries the sheet address after the #, which browsers never send to the website. For
// Supabase it says only "db", because the address is part of the visitor apps.
export const SUPABASE_LINK = "db";

/** The link a company shares, or null when the sheet address is not a usable one. */
const isLocal = () => /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);

/** Visitors have their own web and mobile apps, apart from the admin ones. */
export function visitorAppUrl(view: "web" | "mobile"): string {
  if (isLocal()) return `${window.location.origin}/register`;
  return view === "web"
    ? "https://gatewatch-visitor.vercel.app/"
    : "https://gatewatch-visitor-mobile.vercel.app/";
}

/** The ID in the address of a Google Sheets script, or null when it is something else. */
export const sheetId = (sheetUrl: string): string | null =>
  /\/s\/([\w-]{20,})\/exec/.exec(sheetUrl)?.[1] ?? null;

export function registrationLink(app: string, address: string, code: string): string | null {
  const id = address === SUPABASE_LINK ? address : sheetId(address);
  const local = /^http:\/\/(localhost|127\.0\.0\.1):\d+\/exec$/.test(address) ? address : null;
  const sheet = id ?? (local && encodeURIComponent(local));
  return sheet ? `${app}#${sheet}.${code}` : null;
}

/** Only Google, so a changed link cannot send someone's details to another website. */
function sheetAddress(sheet: string): string | null {
  if (sheet === SUPABASE_LINK) return sheet;
  if (/^[\w-]{20,}$/.test(sheet)) return `https://script.google.com/macros/s/${sheet}/exec`;
  if (!/^http%3A%2F%2F[\w.%-]+$/.test(sheet)) return null;
  const local = decodeURIComponent(sheet);
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+\/exec$/.test(local) ? local : null;
}

export function readRegistrationLink(hash: string): { sheetUrl: string; code: string } | null {
  const [, sheet, code] = /^#?(.+)\.([A-Z0-9-]{8,40})$/.exec(hash) ?? [];
  const sheetUrl = sheet && sheetAddress(sheet);
  return sheetUrl && code ? { sheetUrl, code } : null;
}
