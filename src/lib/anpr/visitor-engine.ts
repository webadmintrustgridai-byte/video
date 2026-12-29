import { z } from "zod";

import { normalizePlateKey } from "./analytics-engine";
import { WEEKDAYS, weekdayIndex } from "./crowd-engine";
import type { ManufacturingFacility } from "./facility-types";
import { localDayHour } from "./gate-counts";
import { ALL_VISITOR_TYPES, ID_TYPES, type IdType, type VisitorType } from "./registration";
import type { BlacklistRecord } from "./registry-types";
import type { EnterpriseIncidentRecord } from "./soc-engine";
import type { EquipmentItem, VisitExtra } from "./visit-extra";

export type VisitorStatus = "expected" | "inside" | "left" | "denied";

/**
 * `id_seen` means an officer looked at the document. Only a licensed provider can make someone
 * `verified`, and none is connected, so the app has no action that sets it.
 */
export type KycStatus = "not_started" | "pending" | "id_seen" | "verified" | "rejected";

export const KYC_LABEL: Record<KycStatus, string> = {
  not_started: "Not started",
  pending: "Pending verification",
  id_seen: "ID seen by officer",
  verified: "Verified by provider",
  rejected: "Rejected",
};

export { ID_TYPES, type IdType };

export interface KycRecord {
  status: KycStatus;
  idType: IdType | null;
  /** Never store the full number. */
  idLast4: string;
  consentAt: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  note: string;
}

export interface VisitorRecord {
  id: string;
  name: string;
  phone: string;
  company: string;
  purpose: string;
  host: string;
  vehicleNumber: string;
  facilityId: string;
  status: VisitorStatus;
  expectedAt: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  deniedReason: string;
  kyc: KycRecord;
  demo?: boolean;
  createdAt: string;
  /** Set by the shared database, to notice when two people edit at once. */
  version?: number;
  visitorType?: VisitorType | undefined;
  /** When they plan to leave, if they said so. */
  leaveAt?: string | null | undefined;
  needsParking?: boolean | undefined;
  /** The place they were given at check-in. It is free again once they leave. */
  parkingSlot?: number;
  /** When they reached the gate. Until check-in they are waiting. */
  arrivedAt?: string | null;
  /** Approvals, equipment, meals and the other details in `visit-extra.ts`. */
  extra?: VisitExtra;
  /** Made from a registration, not typed in by staff. */
  registeredOnline?: boolean;
}

export const EMPTY_KYC: KycRecord = {
  status: "not_started",
  idType: null,
  idLast4: "",
  consentAt: null,
  reviewedBy: null,
  reviewedAt: null,
  note: "",
};

export const VISITOR_OVERSTAY_MS = 8 * 60 * 60_000;

export const visitorInputSchema = z.object({
  name: z.string().trim().min(2, "Enter the visitor's name").max(80),
  phone: z
    .string()
    .transform((v) => v.replace(/[\s-]/g, "").replace(/^\+?91(?=\d{10}$)/, ""))
    .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number")),
  company: z.string().trim().max(80),
  purpose: z.string().trim().min(2, "Enter the purpose of the visit").max(120),
  host: z.string().trim().min(2, "Enter who they are meeting").max(80),
  vehicleNumber: z
    .string()
    .trim()
    .max(16)
    .transform((v) => v.toUpperCase()),
  facilityId: z.string().min(1, "Choose a location"),
  expectedAt: z.string().datetime(),
  visitorType: z
    .enum(ALL_VISITOR_TYPES, { message: "Choose the type of visitor" })
    .default("Guest"),
  leaveAt: z.string().datetime().optional(),
  needsParking: z.boolean().optional(),
});
export type VisitorInput = z.input<typeof visitorInputSchema>;

export type VisitorResult = { ok: true; visitor: VisitorRecord } | { ok: false; error: string };

const isOpen = (v: VisitorRecord) => v.status === "expected" || v.status === "inside";

export function registerVisitor(
  input: VisitorInput,
  existing: VisitorRecord[],
  id: string,
  now = new Date(),
  extra?: VisitExtra,
): VisitorResult {
  const parsed = visitorInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the details" };
  }
  const duplicate = existing.find((v) => isOpen(v) && v.phone === parsed.data.phone);
  if (duplicate) {
    return {
      ok: false,
      error: `This mobile number already has an open visit (${duplicate.name}, ${duplicate.status})`,
    };
  }
  return {
    ok: true,
    visitor: {
      ...parsed.data,
      id,
      status: "expected",
      checkInAt: null,
      checkOutAt: null,
      deniedReason: "",
      kyc: EMPTY_KYC,
      createdAt: now.toISOString(),
      ...(extra ? { extra } : {}),
    },
  };
}

export function checkInVisitor(
  visitor: VisitorRecord,
  blacklist: BlacklistRecord[],
  now = new Date(),
): VisitorResult {
  if (visitor.status !== "expected") {
    return { ok: false, error: `${visitor.name} cannot check in: already ${visitor.status}` };
  }
  if (visitor.kyc.status === "rejected") {
    return {
      ok: false,
      error: `${visitor.name}'s ID was rejected. Deny entry or restart the check.`,
    };
  }
  const plate = normalizePlateKey(visitor.vehicleNumber);
  const listed =
    plate &&
    blacklist.find(
      (b) =>
        b.status === "ACTIVE" && normalizePlateKey(b.normalizedPlate || b.vehicleNumber) === plate,
    );
  if (listed) {
    return { ok: false, error: `Vehicle ${visitor.vehicleNumber} is on the watchlist` };
  }
  const at = now.toISOString();
  return {
    ok: true,
    visitor: { ...visitor, status: "inside", arrivedAt: visitor.arrivedAt ?? at, checkInAt: at },
  };
}

/** The visitor is at the gate. From now until check-in counts as waiting. */
export function markArrived(visitor: VisitorRecord, now = new Date()): VisitorResult {
  if (visitor.status !== "expected" || visitor.arrivedAt) {
    return { ok: false, error: `${visitor.name} already arrived` };
  }
  return { ok: true, visitor: { ...visitor, arrivedAt: now.toISOString() } };
}

export function checkOutVisitor(visitor: VisitorRecord, now = new Date()): VisitorResult {
  if (visitor.status !== "inside") {
    return { ok: false, error: `${visitor.name} is not inside` };
  }
  return { ok: true, visitor: { ...visitor, status: "left", checkOutAt: now.toISOString() } };
}

export function denyVisitor(visitor: VisitorRecord, reason: string): VisitorResult {
  if (visitor.status !== "expected") {
    return { ok: false, error: "Only an expected visitor can be denied" };
  }
  if (!reason.trim()) return { ok: false, error: "Enter a reason" };
  return { ok: true, visitor: { ...visitor, status: "denied", deniedReason: reason.trim() } };
}

export function startKyc(
  visitor: VisitorRecord,
  input: { idType: IdType; idLast4: string; consent: boolean },
  now = new Date(),
): VisitorResult {
  if (!input.consent) return { ok: false, error: "Record the visitor's consent first" };
  if (!/^[A-Z0-9]{4}$/i.test(input.idLast4)) {
    return { ok: false, error: "Enter only the last 4 characters of the ID" };
  }
  return {
    ok: true,
    visitor: {
      ...visitor,
      kyc: {
        ...EMPTY_KYC,
        status: "pending",
        idType: input.idType,
        idLast4: input.idLast4.toUpperCase(),
        consentAt: now.toISOString(),
      },
    },
  };
}

export function reviewKyc(
  visitor: VisitorRecord,
  decision: "id_seen" | "rejected",
  officer: string,
  note: string,
  now = new Date(),
): VisitorResult {
  if (visitor.kyc.status !== "pending" && visitor.kyc.status !== "id_seen") {
    return { ok: false, error: "Enter the ID details first" };
  }
  if (decision === "rejected" && !note.trim()) return { ok: false, error: "Enter a reason" };
  return {
    ok: true,
    visitor: {
      ...visitor,
      kyc: {
        ...visitor.kyc,
        status: decision,
        reviewedBy: officer,
        reviewedAt: now.toISOString(),
        note: note.trim(),
      },
    },
  };
}

/** When they should have left. Someone who came late keeps the length of visit they asked for. */
export function stayEnds(v: VisitorRecord): number {
  const from = Date.parse(v.checkInAt!);
  if (!v.leaveAt) return from + VISITOR_OVERSTAY_MS;
  const leave = Date.parse(v.leaveAt);
  return Math.max(leave, from + leave - Date.parse(v.expectedAt));
}

export const isOverstaying = (v: VisitorRecord, now = Date.now()) =>
  v.status === "inside" && now > stayEnds(v);

/** Check-ins by weekday and hour. */
export function visitorWeekMatrix(visitors: VisitorRecord[], timeZone: string): number[][] {
  const rows = WEEKDAYS.map(() => Array<number>(24).fill(0));
  for (const v of visitors) {
    if (!v.checkInAt) continue;
    const { day, hour } = localDayHour(v.checkInAt, timeZone);
    rows[weekdayIndex(day)]![hour]! += 1;
  }
  return rows;
}

export function visitorIncidents(
  visitors: VisitorRecord[],
  facilities: ManufacturingFacility[],
  now = Date.now(),
): EnterpriseIncidentRecord[] {
  return visitors.flatMap((v) => {
    if (v.status !== "inside") return [];
    const base = {
      facilityId: v.facilityId,
      vehicleNumber: v.vehicleNumber || "SITE-WIDE",
      gateId: "",
      gateName: "Reception",
      cameraId: "",
      cameraName: "Reception",
      location: facilities.find((f) => f.id === v.facilityId)?.name ?? "Unassigned location",
      zone: "Reception",
      assignedUser: "Unassigned",
      status: "Open" as const,
      sourceKind: "custom" as const,
    };
    const demo = v.demo ? "[DEMO] " : "";
    const found: EnterpriseIncidentRecord[] = [];
    if (isOverstaying(v, now)) {
      found.push({
        ...base,
        id: `VIS-STAY-${v.id}`,
        classification: "Security Incidents",
        category: "Visitor overstay",
        severity: "High",
        timestamp: new Date(stayEnds(v)).toISOString(),
        title: `${demo}Visitor overstay: ${v.name}`,
        description: v.leaveAt
          ? `Still inside after their check-out time, meeting ${v.host}.`
          : `Inside for more than ${VISITOR_OVERSTAY_MS / 3_600_000} hours, meeting ${v.host}.`,
      });
    }
    if (v.kyc.status === "not_started" || v.kyc.status === "rejected") {
      found.push({
        ...base,
        id: `VIS-ID-${v.id}`,
        classification: "Compliance Incidents",
        category: "Missing Documents",
        severity: v.kyc.status === "rejected" ? "High" : "Medium",
        timestamp: v.checkInAt!,
        title: `${demo}Inside without an ID check: ${v.name}`,
        description: `KYC is "${KYC_LABEL[v.kyc.status]}". Host: ${v.host}.`,
      });
    }
    return found;
  });
}

export function demoVisitors(facilityIds: string[], now = new Date()): VisitorRecord[] {
  const people = [
    ["Sample Visitor A", "Sample Logistics", "Delivery", "Stores", "TN 58 AB 1234"],
    ["Sample Visitor B", "Sample Audit", "Audit", "Finance", ""],
    ["Sample Visitor C", "Sample Tools", "Machine service", "Maintenance", "TN 59 CD 5678"],
    ["Sample Visitor D", "", "Interview", "HR", ""],
    ["Sample Visitor E", "Sample Foods", "Canteen supply", "Admin", "TN 60 EF 9012"],
  ] as const;
  const hour = 3_600_000;
  const at = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const kyc = (status: KycStatus, when: string): KycRecord =>
    status === "not_started"
      ? EMPTY_KYC
      : {
          ...EMPTY_KYC,
          status,
          idType: "Driving licence",
          idLast4: "0000",
          consentAt: when,
          reviewedBy: status === "pending" ? null : "Demo officer",
          reviewedAt: status === "pending" ? null : when,
          note: status === "rejected" ? "Name did not match" : "",
        };
  return facilityIds.flatMap((facilityId, f) => {
    const make = (
      n: number,
      status: VisitorStatus,
      kycStatus: KycStatus,
      inAgo: number | null,
      outAgo: number | null,
    ): VisitorRecord => {
      const [name, company, purpose, host, vehicleNumber] = people[n % people.length]!;
      const when = at(inAgo ?? -hour);
      return {
        id: `demo-visitor-${facilityId}-${n}`,
        name,
        phone: `90000${String(f * 100 + n).padStart(5, "0")}`,
        company,
        purpose,
        host,
        vehicleNumber,
        facilityId,
        status,
        expectedAt: when,
        checkInAt: inAgo === null ? null : when,
        checkOutAt: outAgo === null ? null : at(outAgo),
        deniedReason: status === "denied" ? "ID rejected" : "",
        kyc: kyc(kycStatus, inAgo === null ? at(hour / 3) : when),
        demo: true,
        createdAt: when,
      };
    };
    const later = (ms: number) => at(-ms);
    const item = (
      n: number,
      kind: EquipmentItem["kind"],
      detail: string,
      when: string | null,
    ): EquipmentItem => ({
      id: `demo-item-${facilityId}-${n}`,
      kind,
      detail,
      serial: `SAMPLE-${n}`,
      quantity: 1,
      reason: "For the visit",
      clearance: when ? "not_needed" : "waiting",
      status: when ? "inside" : "declared",
      inAt: when,
      outAt: null,
    });
    const area = (n: number, name: string) => ({ id: `${facilityId}-area-${n}`, name });
    const current = [
      {
        ...make(0, "inside", "id_seen", 1.5 * hour, null),
        arrivedAt: at(1.6 * hour),
        leaveAt: later(2.5 * hour),
        needsParking: true,
        parkingSlot: 1,
        extra: {
          category: "visitor" as const,
          department: "Stores",
          gender: "Male" as const,
          safetyAgreedAt: at(1.6 * hour),
          meals: { lunch: 1, refreshments: 1 },
          mealAt: "13:00",
          zones: [area(3, "Warehouse")],
          equipment: [item(1, "Laptop", "Sample laptop", at(1.5 * hour))],
          ppeSeenBy: "Demo officer",
        },
      },
      {
        ...make(1, "inside", f === 0 ? "not_started" : "pending", 0.7 * hour, null),
        extra: {
          category: "visitor" as const,
          department: "Finance",
          gender: "Female" as const,
          safetyAgreedAt: at(0.8 * hour),
          meals: { lunch: 1, refreshments: 2 },
          mealAt: "13:00",
        },
      },
      {
        ...make(2, f === 0 ? "inside" : "left", "id_seen", 9 * hour, f === 0 ? null : 5 * hour),
        extra: {
          category: "contractor" as const,
          department: "Maintenance",
          gender: "Female" as const,
          safetyAgreedAt: at(9.1 * hour),
          meals: { lunch: 1, refreshments: 1 },
          zones: [area(2, "Production Area")],
          equipment: [
            {
              ...item(2, "Maintenance tools", "Sample tool box", at(9 * hour)),
              ...(f === 0 ? {} : { status: "returned" as const, outAt: at(5 * hour) }),
            },
          ],
        },
      },
      { ...make(3, "expected", "pending", null, null), arrivedAt: at(0.2 * hour) },
      make(4, "denied", "rejected", null, null),
    ];
    // Hours from now until they come, and how long they stay.
    const booked = [
      [20, 3],
      [30, 14],
      [50, 72],
      [120, 2],
    ].map(([start, stay], i): VisitorRecord => ({
      ...make(40 + i, "expected", "not_started", null, null),
      name: `Sample Visitor ${"FGHJ"[i]}`,
      expectedAt: later(start! * hour),
      leaveAt: later((start! + stay!) * hour),
      needsParking: i < 2,
      // One visit that still needs answers.
      ...(i === 0
        ? {
            extra: {
              category: "visitor",
              department: "Human Resources",
              safetyAgreedAt: at(hour),
              equipment: [item(3, "Camera", "Sample camera", null)],
              approvals: (["host", "security"] as const).map((step) => ({
                step,
                status: "waiting",
                by: "",
                at: null,
                note: "",
              })),
            },
          }
        : {}),
    }));
    const history = Array.from({ length: 24 }, (_, i) => {
      const start = (Math.floor(i / 4) + 1) * 24 * hour + ((i * 7 + f * 3) % 9) * hour;
      return make(5 + i, "left", "id_seen", start, start - (1 + (i % 3)) * hour);
    });
    return [...current, ...booked, ...history];
  });
}
