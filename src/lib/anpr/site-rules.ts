import type { FacilityLocation, ManufacturingFacility } from "./facility-types";
import type { Position, PublicPlace, SiteGate } from "./site-gates";

// What each site decides for itself. Saved with the site, so every site can differ.
// docs/database/shared-access.sql and apps-script/Code.gs read the same names.

export const VISIT_TYPES = [
  "Business Meeting",
  "Personal Visit",
  "Industrial Visit",
  "Vendor / Supplier Visit",
  "Contractor Visit",
  "Maintenance and Service",
  "Audit and Inspection",
  "Government Official Visit",
  "Student / Institutional Visit",
  "Apprentice / Training Visit",
  "Interview",
  "Material Delivery",
  "Emergency Visit",
  "Other",
] as const;
export type VisitType = (typeof VISIT_TYPES)[number];
/** These come from a school, college or training body. */
export const INSTITUTION_VISITS: readonly string[] = [
  "Student / Institutional Visit",
  "Apprentice / Training Visit",
];
/** Never held back by visiting hours. */
export const EMERGENCY_VISIT = "Emergency Visit";

export const GENDERS = ["Female", "Male", "Other", "Prefer not to say"] as const;
export type Gender = (typeof GENDERS)[number];

export const EQUIPMENT_KINDS = [
  "Laptop",
  "Mobile phone",
  "Camera",
  "USB / storage device",
  "Testing equipment",
  "Maintenance tools",
  "Industrial equipment",
  "Other materials",
] as const;
export type EquipmentKind = (typeof EQUIPMENT_KINDS)[number];

export const PERMIT_KINDS = [
  "Safety induction",
  "Work permit",
  "Hazardous-area permit",
  "Special safety permit",
  "Security clearance",
  "Equipment clearance",
  "Contractor licence",
  "Apprentice letter",
] as const;
export type PermitKind = (typeof PERMIT_KINDS)[number];

export type ApprovalStep = "host" | "department" | "security";
export const APPROVAL_LABEL: Record<ApprovalStep, string> = {
  host: "Person to meet",
  department: "Department",
  security: "Security",
};

/** Who may enter an area. */
export interface ZoneAccess {
  /** Anyone with an approved visit may enter. Otherwise the area must be on their pass. */
  open: boolean;
  /** The person needs each of these, still valid. */
  permits: PermitKind[];
  /** Most people allowed in at once. */
  limit: number | null;
}

/** The usual kinds of area, to start from. */
export const ZONE_PRESETS: Record<string, ZoneAccess> = {
  Administration: { open: true, permits: [], limit: null },
  "Meeting Rooms": { open: true, permits: [], limit: null },
  "Production Area": { open: false, permits: ["Safety induction"], limit: null },
  Warehouse: { open: false, permits: [], limit: null },
  "Dump Yard": { open: false, permits: ["Special safety permit"], limit: null },
  "Chemical Storage": { open: false, permits: ["Hazardous-area permit"], limit: null },
  "Defence Manufacturing": { open: false, permits: ["Security clearance"], limit: null },
  "Data Center": { open: false, permits: [], limit: null },
  "Healthcare Area": { open: false, permits: [], limit: null },
  "Research Laboratory": {
    open: false,
    permits: ["Safety induction", "Equipment clearance"],
    limit: null,
  },
};
const CLOSED_ZONE: ZoneAccess = { open: false, permits: [], limit: null };
export const zoneAccess = (zone: FacilityLocation): ZoneAccess => zone.access ?? CLOSED_ZONE;

export interface EscalationStep {
  id: string;
  /** For example Security head. */
  who: string;
  /**
   * before: minutes before the visit should end. over: minutes after it should have ended.
   * clock: a time of day, for someone who should already have left.
   * unanswered: minutes after the end, when nobody has answered an earlier alert.
   */
  when: "before" | "over" | "clock" | "unanswered";
  minutes: number;
  /** Only for `clock`, for example 18:00. */
  at: string;
  name: string;
  phone: string;
  email: string;
}

export interface SiteHost {
  name: string;
  department: string;
  phone: string;
}

export interface SiteRules {
  form: {
    email: boolean;
    photo: boolean;
    emergencyContact: boolean;
    gender: boolean;
    birthDate: boolean;
    /** Tea and snacks are ready for every visitor, who may say no. */
    tea: boolean;
    /** Visitors may ask for breakfast, lunch or dinner. */
    meals: boolean;
    /** Shown to the visitor, who must agree to it. Empty: nothing to agree to. */
    safetyText: string;
    /** Other sites' forms may offer this site. */
    listed: boolean;
    /** Where to go and which gate to use. Made from the setup by `withPublicPlace`. */
    place?: PublicPlace;
  };
  gates?: SiteGate[];
  /** The corners of the site, in order. */
  perimeter?: Position[];
  /** Visitors may write to or call this number on WhatsApp. */
  helpWhatsapp?: string;
  /** Null: visitors may come at any time. */
  hours: { from: string; to: string; days: number[]; slotMinutes: number } | null;
  departments: string[];
  hosts: SiteHost[];
  approvals: ApprovalStep[];
  /** Most visitors and contractors inside at once. */
  maxInside: number | null;
  equipmentApproval: EquipmentKind[];
  compliance: {
    /** Nothing here is enforced until someone confirms it is right for this site's state. */
    confirmedBy: string;
    confirmedOn: string;
    minAge: number | null;
    needsInstitution: boolean;
    contractorPermits: PermitKind[];
    contractorHours: { from: string; to: string } | null;
    ppe: string[];
  };
  escalation: EscalationStep[];
  canteen: { name: string; phone: string; email: string };
  assembly: { point: string; name: string; phone: string };
}

const step = (
  id: string,
  who: string,
  when: EscalationStep["when"],
  minutes: number,
  at = "",
): EscalationStep => ({ id, who, when, minutes, at, name: "", phone: "", email: "" });

export const USUAL_ESCALATION: EscalationStep[] = [
  step("before", "Visitor and person to meet", "before", 15),
  step("over", "Security officer", "over", 0),
  step("over-30", "Department manager", "over", 30),
  step("over-60", "Security head", "over", 60),
  step("closed", "Plant head and safety team", "clock", 0, "18:00"),
  step("unanswered", "Senior management", "unanswered", 120),
];

/** How a site without rules works: the same as before rules existed. */
export const NO_RULES: SiteRules = {
  form: {
    email: true,
    photo: false,
    emergencyContact: false,
    gender: false,
    birthDate: false,
    tea: true,
    meals: true,
    safetyText: "",
    listed: false,
  },
  hours: null,
  departments: [],
  hosts: [],
  approvals: [],
  maxInside: null,
  equipmentApproval: [],
  compliance: {
    confirmedBy: "",
    confirmedOn: "",
    minAge: null,
    needsInstitution: false,
    contractorPermits: [],
    contractorHours: null,
    ppe: [],
  },
  escalation: USUAL_ESCALATION,
  canteen: { name: "", phone: "", email: "" },
  assembly: { point: "", name: "", phone: "" },
};

/** What a new site starts with. An admin changes it under Site Rules. */
export const NEW_SITE_RULES: SiteRules = {
  ...NO_RULES,
  form: {
    ...NO_RULES.form,
    safetyText:
      "I will follow the site's safety rules, stay with my host, and go only to the areas on my pass.",
    listed: true,
  },
  hours: { from: "09:00", to: "18:00", days: [1, 2, 3, 4, 5, 6], slotMinutes: 30 },
  departments: ["Administration", "Human Resources", "Production", "Maintenance", "Stores"],
  approvals: ["host", "security"],
  equipmentApproval: ["Camera", "USB / storage device"],
};

/** A site's rules, with the parts an older record does not have yet. */
export function rulesOf(facility: Pick<ManufacturingFacility, "rules"> | null | undefined) {
  return fillRules(facility?.rules);
}

export function fillRules(saved: Partial<SiteRules> | null | undefined): SiteRules {
  if (!saved || Object.keys(saved).length === 0) return NO_RULES;
  return {
    ...NO_RULES,
    ...saved,
    form: { ...NO_RULES.form, ...saved.form },
    compliance: { ...NO_RULES.compliance, ...saved.compliance },
    canteen: { ...NO_RULES.canteen, ...saved.canteen },
    assembly: { ...NO_RULES.assembly, ...saved.assembly },
  };
}

const MINUTE = 60_000;
const INDIA = 330 * MINUTE;
/** Day, time and weekday (1 is Monday) in India. */
export function indiaClock(iso: string | number) {
  const at = new Date(new Date(iso).getTime() + INDIA);
  return {
    day: at.toISOString().slice(0, 10),
    time: at.toISOString().slice(11, 16),
    weekday: at.getUTCDay() || 7,
  };
}
export const indiaTime = (day: string, time: string) => Date.parse(`${day}T${time}:00+05:30`);

/** 09:00, 09:30 and so on until closing. */
export function timeSlots(hours: SiteRules["hours"]): string[] {
  if (!hours) return [];
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const slots: string[] = [];
  const every = Math.max(5, hours.slotMinutes);
  for (let m = minutes(hours.from); m < minutes(hours.to); m += every) {
    slots.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  }
  return slots;
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const dayNames = (days: number[]) =>
  days.length === 7 ? "every day" : days.map((d) => DAY_NAMES[d - 1]).join(", ");

/** Why a visit cannot be booked for this time, or null. */
export function hoursProblem(visitAt: string, hours: SiteRules["hours"], type = ""): string | null {
  if (!hours || type === EMERGENCY_VISIT) return null;
  const { time, weekday } = indiaClock(visitAt);
  return hours.days.includes(weekday) && time >= hours.from && time < hours.to
    ? null
    : `Visits are possible from ${hours.from} to ${hours.to}, ${dayNames(hours.days)}`;
}

/** The part of the rules the public form needs. Phone numbers of staff are left out. */
export type FormRules = Pick<SiteRules, "form" | "hours" | "departments"> & {
  hosts: Array<Pick<SiteHost, "name" | "department">>;
  needsApproval: boolean;
  needsInstitution: boolean;
};
export function formRules(rules: SiteRules): FormRules {
  return {
    form: rules.form,
    hours: rules.hours,
    departments: rules.departments,
    hosts: rules.hosts.map(({ name, department }) => ({ name, department })),
    needsApproval: rules.approvals.length > 0,
    needsInstitution: rules.compliance.needsInstitution,
  };
}
