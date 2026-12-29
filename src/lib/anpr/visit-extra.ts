import type { FacilityLocation, ManufacturingFacility } from "./facility-types";
import {
  APPROVAL_LABEL,
  indiaClock,
  indiaTime,
  rulesOf,
  zoneAccess,
  type ApprovalStep,
  type EquipmentKind,
  type EscalationStep,
  type Gender,
  type PermitKind,
  type SiteRules,
} from "./site-rules";
import type { EnterpriseIncidentRecord } from "./soc-engine";
import { stayEnds, type VisitorRecord, type VisitorResult } from "./visitor-engine";

// Everything about a visit beyond who, when and whom. The database checks the same rules again.

export const MEALS = ["breakfast", "lunch", "dinner", "refreshments"] as const;
export type Meal = (typeof MEALS)[number];
export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  refreshments: "Tea and snacks",
};
export type MealCounts = Partial<Record<Meal, number>>;
/** Meals someone asks for. Tea and snacks are ready for everyone, so they are counted apart. */
export const MAIN_MEALS = ["breakfast", "lunch", "dinner"] as const satisfies readonly Meal[];
export const MEAL_TIME = { breakfast: "08:30", lunch: "13:00", dinner: "20:00" } as const;

export interface VisitApproval {
  step: ApprovalStep;
  status: "waiting" | "approved" | "refused";
  by: string;
  at: string | null;
  note: string;
}

export interface EquipmentItem {
  id: string;
  kind: EquipmentKind;
  /** Make and model, or what it is. */
  detail: string;
  serial: string;
  /** A small picture, for example of a laptop. */
  photo?: string;
  quantity: number;
  reason: string;
  /** Found at the gate, not declared before. */
  undeclared?: boolean;
  clearance: "not_needed" | "waiting" | "approved" | "refused";
  status: "declared" | "inside" | "returned" | "missing";
  inAt: string | null;
  outAt: string | null;
}

export interface VisitExtra {
  category?: "visitor" | "contractor";
  department?: string;
  gender?: Gender;
  /** 1990-12-31. Asked only where the site needs an age check. */
  bornOn?: string;
  emergencyName?: string;
  emergencyPhone?: string;
  /** School, college or training body. */
  institution?: string;
  meals?: MealCounts;
  /** 13:00 */
  mealAt?: string;
  equipment?: EquipmentItem[];
  safetyAgreedAt?: string;
  hasPhoto?: boolean;
  approvals?: VisitApproval[];
  /** Areas on the pass, besides the open ones. */
  zones?: Array<{ id: string; name: string }>;
  /** The guard who saw the safety equipment worn. */
  ppeSeenBy?: string;
}

export interface Permit {
  id: string;
  facilityId: string;
  /** The person, by mobile number. */
  phone: string;
  name: string;
  kind: PermitKind;
  number: string;
  issuedBy: string;
  validFrom: string;
  validUntil: string;
  revoked?: boolean;
  demo?: boolean;
}

export const isValidPermit = (p: Permit, day: string) =>
  !p.revoked && p.validFrom <= day && p.validUntil >= day;

export const hasPermit = (
  permits: Permit[],
  phone: string,
  facilityId: string,
  kind: PermitKind,
  now = Date.now(),
) =>
  permits.some(
    (p) =>
      p.phone === phone &&
      p.facilityId === facilityId &&
      p.kind === kind &&
      isValidPermit(p, indiaClock(now).day),
  );

// --- Approval --------------------------------------------------------------------------------

export type ApprovalState = "not_needed" | "waiting" | "approved" | "refused";

export function approvalState(extra: VisitExtra | undefined): ApprovalState {
  const steps = extra?.approvals ?? [];
  if (steps.length === 0) return "not_needed";
  if (steps.some((s) => s.status === "refused")) return "refused";
  return steps.every((s) => s.status === "approved") ? "approved" : "waiting";
}

export const newApprovals = (rules: SiteRules): VisitApproval[] =>
  rules.approvals.map((step) => ({ step, status: "waiting", by: "", at: null, note: "" }));

/** Records one answer. A guard may write down the host's answer; the rest needs a supervisor. */
export function decideVisit(
  v: VisitorRecord,
  step: ApprovalStep,
  approve: boolean,
  who: { name: string; isSupervisor: boolean },
  more: { note?: string; zones?: VisitExtra["zones"] } = {},
  now = new Date(),
): VisitorResult {
  const steps = v.extra?.approvals ?? [];
  const current = steps.find((s) => s.step === step);
  if (v.status !== "expected" || current?.status !== "waiting") {
    return { ok: false, error: "There is nothing to approve" };
  }
  if (step !== "host" && !who.isSupervisor) {
    return { ok: false, error: `Only a supervisor can answer for ${APPROVAL_LABEL[step]}` };
  }
  const note = more.note?.trim() ?? "";
  if (!approve && !note) return { ok: false, error: "Enter a reason" };
  const answer: VisitApproval = {
    step,
    status: approve ? "approved" : "refused",
    by: who.name,
    at: now.toISOString(),
    note,
  };
  return {
    ok: true,
    visitor: {
      ...v,
      extra: {
        ...v.extra,
        approvals: steps.map((s) => (s.step === step ? answer : s)),
        ...(more.zones ? { zones: more.zones } : {}),
      },
    },
  };
}

/** Something on this visit still waits for a yes or a no. */
export const needsApproval = (v: VisitorRecord): boolean =>
  v.status === "expected" &&
  (approvalState(v.extra) === "waiting" ||
    Boolean(v.extra?.equipment?.some((e) => e.clearance === "waiting")));

/** A guard may write down the host's yes. Everything else needs a supervisor. */
export const mayApprove = (v: VisitorRecord, isSupervisor: boolean): boolean =>
  needsApproval(v) &&
  (isSupervisor ||
    Boolean(v.extra?.approvals?.some((s) => s.step === "host" && s.status === "waiting")));

/** One yes for the whole visit: every open step this person may answer, and the equipment. */
export function approveVisit(
  v: VisitorRecord,
  who: { name: string; isSupervisor: boolean },
  now = new Date(),
): VisitorResult {
  if (!needsApproval(v)) return { ok: false, error: "There is nothing to approve" };
  if (!mayApprove(v, who.isSupervisor)) {
    return { ok: false, error: "Only a supervisor can approve this visit" };
  }
  let visitor = v;
  for (const { step, status } of v.extra?.approvals ?? []) {
    if (status !== "waiting" || (step !== "host" && !who.isSupervisor)) continue;
    const result = decideVisit(visitor, step, true, who, {}, now);
    if (!result.ok) return result;
    visitor = result.visitor;
  }
  const { equipment } = visitor.extra ?? {};
  if (who.isSupervisor && equipment) {
    visitor = {
      ...visitor,
      extra: {
        ...visitor.extra,
        equipment: equipment.map((e) =>
          e.clearance === "waiting" ? { ...e, clearance: "approved" } : e,
        ),
      },
    };
  }
  return { ok: true, visitor };
}

// --- The gate --------------------------------------------------------------------------------

export function ageOn(bornOn: string, day: string): number {
  const years = Number(day.slice(0, 4)) - Number(bornOn.slice(0, 4));
  return day.slice(5) < bornOn.slice(5) ? years - 1 : years;
}

export interface GateContext {
  facility: ManufacturingFacility | null | undefined;
  /** Visitors and contractors now inside this site. */
  insideCount: number;
  permits: Permit[];
}

/** Everything that stops this person at the gate now, in plain words. */
export function gateBlocks(v: VisitorRecord, site: GateContext, now = Date.now()): string[] {
  const rules = rulesOf(site.facility);
  const { compliance } = rules;
  const extra = v.extra ?? {};
  const { day, time } = indiaClock(now);
  const found: string[] = [];
  const state = approvalState(extra);
  if (state === "waiting") {
    const open = extra.approvals!.filter((s) => s.status === "waiting");
    found.push(`Waiting for approval: ${open.map((s) => APPROVAL_LABEL[s.step]).join(", ")}`);
  }
  if (state === "refused") found.push("The visit was not approved");
  if (v.leaveAt && now > Date.parse(v.leaveAt)) found.push("The pass has expired");
  if (rules.maxInside !== null && site.insideCount >= rules.maxInside) {
    found.push(`The site is full: ${site.insideCount} of ${rules.maxInside} inside`);
  }
  if (extra.equipment?.some((e) => e.clearance === "waiting")) {
    found.push("Equipment is waiting for approval");
  }
  if (compliance.confirmedBy) {
    if (
      compliance.minAge !== null &&
      extra.bornOn &&
      ageOn(extra.bornOn, day) < compliance.minAge
    ) {
      found.push(`Younger than this site's minimum age of ${compliance.minAge}`);
    }
    if (extra.category === "contractor") {
      for (const kind of compliance.contractorPermits) {
        if (!hasPermit(site.permits, v.phone, v.facilityId, kind, now)) {
          found.push(`No valid ${kind.toLowerCase()}`);
        }
      }
      const hours = compliance.contractorHours;
      if (hours && (time < hours.from || time >= hours.to)) {
        found.push(`Contractors may work from ${hours.from} to ${hours.to}`);
      }
    }
  }
  return found;
}

/** Marks what was carried in as inside, together with check-in. */
export function equipmentIn(v: VisitorRecord, at = new Date().toISOString()): VisitorRecord {
  if (!v.extra?.equipment?.length) return v;
  const equipment = v.extra.equipment.map((e): EquipmentItem =>
    e.status === "declared" && e.clearance !== "refused" ? { ...e, status: "inside", inAt: at } : e,
  );
  return { ...v, extra: { ...v.extra, equipment } };
}

/** At check-out: what the guard saw of each item. */
export function equipmentOut(
  v: VisitorRecord,
  answers: Record<string, "returned" | "missing">,
  at = new Date().toISOString(),
): VisitorRecord {
  if (!v.extra?.equipment?.length) return v;
  const equipment = v.extra.equipment.map((e): EquipmentItem => {
    const answer = answers[e.id];
    return e.status === "inside" && answer
      ? { ...e, status: answer, outAt: answer === "returned" ? at : null }
      : e;
  });
  return { ...v, extra: { ...v.extra, equipment } };
}

export const equipmentInside = (v: VisitorRecord) =>
  (v.extra?.equipment ?? []).filter((e) => e.status === "inside");

export function changeEquipment(
  v: VisitorRecord,
  id: string,
  change: Partial<EquipmentItem>,
): VisitorResult {
  const items = v.extra?.equipment ?? [];
  if (!items.some((e) => e.id === id)) return { ok: false, error: "This item no longer exists" };
  return {
    ok: true,
    visitor: {
      ...v,
      extra: {
        ...v.extra,
        equipment: items.map((e) => (e.id === id ? { ...e, ...change } : e)),
      },
    },
  };
}

// --- Areas ------------------------------------------------------------------------------------

export interface AccessEvent {
  id: string;
  facilityId: string;
  visitorId: string;
  visitorName: string;
  zoneId: string;
  zoneName: string;
  kind: "in" | "out" | "refused";
  at: string;
  by: string;
  reason: string;
  demo?: boolean;
}

/** The area each person was last seen entering, until they leave it or the site. */
export function whereInside(
  visitors: VisitorRecord[],
  events: AccessEvent[],
): Map<string, AccessEvent> {
  const inside = new Map(visitors.filter((v) => v.status === "inside").map((v) => [v.id, v]));
  const last = new Map<string, AccessEvent>();
  for (const e of events) {
    const v = inside.get(e.visitorId);
    if (!v || e.kind === "refused" || e.at < v.checkInAt!) continue;
    const before = last.get(e.visitorId);
    if (!before || e.at > before.at) last.set(e.visitorId, e);
  }
  for (const [id, e] of last) if (e.kind === "out") last.delete(id);
  return last;
}

/** Why this person may not enter the area, or null. */
export function zoneProblem(
  v: VisitorRecord,
  zone: FacilityLocation,
  permits: Permit[],
  peopleInZone: number,
  now = Date.now(),
): string | null {
  if (v.status !== "inside") return "Not checked in at the gate";
  if (now > stayEnds(v)) return "The approved time is over";
  if (zone.status !== "ACTIVE") return `${zone.name} is closed`;
  const access = zoneAccess(zone);
  if (!access.open && !v.extra?.zones?.some((z) => z.id === zone.id)) {
    return `${zone.name} is not on this pass`;
  }
  const missing = access.permits.filter(
    (kind) => !hasPermit(permits, v.phone, v.facilityId, kind, now),
  );
  if (missing.length > 0) return `No valid ${missing.join(" or ").toLowerCase()}`;
  if (access.limit !== null && peopleInZone >= access.limit) {
    return `${zone.name} is full: ${access.limit} people at most`;
  }
  return null;
}

// --- Overstay and who must be told ------------------------------------------------------------

/** What someone did about one alert. The alert itself is worked out from the visit and the rules. */
export interface EscalationAnswer {
  id: string;
  facilityId: string;
  visitorId: string;
  visitorName: string;
  who: string;
  dueAt: string;
  sent: Array<{ channel: "WhatsApp" | "SMS" | "Email"; to: string; by: string; at: string }>;
  acknowledgedBy: string;
  acknowledgedAt: string | null;
  closedBy: string;
  closedAt: string | null;
  note: string;
  demo?: boolean;
}

export interface DueAlert {
  id: string;
  visitor: VisitorRecord;
  step: EscalationStep;
  dueAt: string;
  answer: EscalationAnswer | null;
}

const MINUTE = 60_000;

/** The alerts of one visit up to now, or up to when the person left. */
export function dueAlerts(
  v: VisitorRecord,
  rules: SiteRules,
  answers: EscalationAnswer[],
  now = Date.now(),
): DueAlert[] {
  if (!v.checkInAt || (v.status !== "inside" && v.status !== "left")) return [];
  const until = v.checkOutAt ? Date.parse(v.checkOutAt) : now;
  const end = stayEnds(v);
  const mine = new Map(answers.filter((a) => a.visitorId === v.id).map((a) => [a.id, a]));
  const firstAnswer = Math.min(
    ...[...mine.values()].flatMap((a) => {
      const at = a.acknowledgedAt ?? a.closedAt;
      return at ? [Date.parse(at)] : [];
    }),
  );
  return rules.escalation
    .flatMap((step): DueAlert[] => {
      let due = end + step.minutes * MINUTE;
      if (step.when === "before") due = end - step.minutes * MINUTE;
      if (step.when === "clock") {
        // The first time this clock time comes round once they should have left.
        due = indiaTime(indiaClock(end).day, step.at || "18:00");
        while (due < end) due += 24 * 60 * MINUTE;
      }
      if (until < due) return [];
      if (step.when === "unanswered" && firstAnswer <= due) return [];
      const id = `${v.id}:${step.id}`;
      const answer = mine.get(id) ?? null;
      return [{ id, visitor: v, step, dueAt: new Date(due).toISOString(), answer }];
    })
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

export const isOpenAlert = (a: DueAlert) =>
  a.visitor.status === "inside" && !a.answer?.acknowledgedAt && !a.answer?.closedAt;

/** Links that open the person's own WhatsApp, SMS or email with the message written. */
export function messageLinks(to: { phone: string; email: string }, text: string, subject = "") {
  const digits = to.phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91");
  const body = encodeURIComponent(text);
  return {
    WhatsApp: digits.length >= 11 ? `https://wa.me/${digits}?text=${body}` : null,
    SMS: digits.length >= 11 ? `sms:+${digits}?body=${body}` : null,
    Email: to.email
      ? `mailto:${encodeURIComponent(to.email)}?subject=${encodeURIComponent(subject)}&body=${body}`
      : null,
  } as const;
}

// --- Problems with the rules ------------------------------------------------------------------

export interface ComplianceProblem {
  id: string;
  visitor: VisitorRecord;
  what: string;
}

/** What is wrong now with the people inside. A person decides what to do about it. */
export function complianceProblems(
  visitors: VisitorRecord[],
  facilities: ManufacturingFacility[],
  permits: Permit[],
  now = Date.now(),
): ComplianceProblem[] {
  return visitors
    .filter((v) => v.status === "inside")
    .flatMap((v) => {
      const facility = facilities.find((f) => f.id === v.facilityId);
      const rules = rulesOf(facility);
      const extra = v.extra ?? {};
      const found: string[] = [];
      if (rules.form.safetyText && extra.category && !extra.safetyAgreedAt) {
        found.push("No safety declaration");
      }
      if (rules.compliance.confirmedBy) {
        if (rules.compliance.ppe.length > 0 && !extra.ppeSeenBy) {
          found.push(`Safety equipment not checked: ${rules.compliance.ppe.join(", ")}`);
        }
        if (rules.compliance.minAge !== null && rules.form.birthDate && !extra.bornOn) {
          found.push("No date of birth for the age check");
        }
        const blocks = gateBlocks(
          { ...v, leaveAt: null },
          { facility, insideCount: 0, permits },
          now,
        );
        found.push(...blocks.filter((b) => !b.startsWith("The site is full")));
      }
      return [...new Set(found)].map((what) => ({ id: `${v.id}:${what}`, visitor: v, what }));
    });
}

/** The same problems as incidents, so they can be assigned and closed like any other. */
export const complianceIncidents = (
  problems: ComplianceProblem[],
  facilities: ManufacturingFacility[],
): EnterpriseIncidentRecord[] =>
  problems.map(({ id, visitor: v, what }) => {
    const site = facilities.find((f) => f.id === v.facilityId)?.name ?? "Unassigned location";
    return {
      id: `VIS-RULE-${id}`,
      facilityId: v.facilityId,
      classification: "Compliance Incidents",
      category: "Site rules",
      severity: "Medium",
      vehicleNumber: v.vehicleNumber || "SITE-WIDE",
      gateId: "",
      gateName: "Reception",
      cameraId: "",
      cameraName: "Reception",
      location: site,
      zone: "Reception",
      timestamp: v.checkInAt!,
      assignedUser: "Unassigned",
      status: "Open",
      title: `${v.demo ? "[DEMO] " : ""}${what}: ${v.name}`,
      description: `${v.name} is inside ${site}. ${what}.`,
      sourceKind: "custom",
    };
  });

// --- Meals ------------------------------------------------------------------------------------

/** "Lunch: 2 at 13:00, Tea and snacks: 1". Empty when nothing was asked for. */
export function mealText(extra: Pick<VisitExtra, "meals" | "mealAt">) {
  const count = (meal: Meal) => extra.meals?.[meal] ?? 0;
  const main = MAIN_MEALS.filter(count)
    .map((m) => `${MEAL_LABEL[m]}: ${count(m)}`)
    .join(", ");
  return [
    main && extra.mealAt ? `${main} at ${extra.mealAt}` : main,
    count("refreshments") ? `${MEAL_LABEL.refreshments}: ${count("refreshments")}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/** Meals of approved visits on one day, for visitors and contractors apart. */
export function mealsOn(visitors: VisitorRecord[], day: string) {
  const total = (): Record<Meal, number> => ({
    breakfast: 0,
    lunch: 0,
    dinner: 0,
    refreshments: 0,
  });
  const sums = { visitor: total(), contractor: total() };
  const people: VisitorRecord[] = [];
  for (const v of visitors) {
    const meals = v.extra?.meals;
    if (!meals || v.status === "denied") continue;
    if (["waiting", "refused"].includes(approvalState(v.extra))) continue;
    if (indiaClock(v.checkInAt ?? v.expectedAt).day !== day) continue;
    const sum = sums[v.extra?.category ?? "visitor"];
    for (const meal of MEALS) sum[meal] += meals[meal] ?? 0;
    if (MEALS.some((m) => meals[m])) people.push(v);
  }
  return { ...sums, people };
}
