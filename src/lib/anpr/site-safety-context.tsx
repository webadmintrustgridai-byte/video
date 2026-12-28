import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";

import { auditService } from "./audit-service";
import type { ImmutableAuditAction } from "./audit-types";
import { useAuth } from "./auth-context";
import { isDemoSite } from "./demo-sites";
import { useFacilities } from "./facility-context";
import { useRegistry } from "./registry-context";
import { useSiteOps } from "./site-ops-context";
import { demoSafety } from "./site-safety-demo";
import {
  allTrips,
  isSafe,
  mealPlanId,
  rollCallPeople,
  tripState,
  type AmbulanceTrip,
  type CheckResult,
  type MealPlan,
  type RollCall,
  type SafetyData,
  type SecurityCheck,
} from "./site-safety";
import { rulesOf } from "./site-rules";
import { BY_ID, useKept } from "./use-shared-list";
import { newUuid } from "./uuid";
import {
  dueAlerts,
  isOpenAlert,
  type AccessEvent,
  type DueAlert,
  type EscalationAnswer,
  type Permit,
} from "./visit-extra";
import type { VisitorRecord } from "./visitor-engine";

type New<T, K extends keyof T = never> = Omit<T, "id" | "demo" | K>;

interface SiteSafetyValue extends SafetyData {
  /** Trips written by staff together with those the cameras saw. */
  trips: AmbulanceTrip[];
  checks: SecurityCheck[];
  addEvent: (event: New<AccessEvent, "at" | "by">) => void;
  addPermit: (permit: New<Permit, "revoked">) => void;
  revokePermit: (permit: Permit, reason: string) => void;
  answerAlert: (alert: DueAlert, change: Partial<EscalationAnswer>, what: string) => void;
  callAmbulance: (
    trip: Pick<AmbulanceTrip, "facilityId" | "kind" | "vehicleNumber" | "provider" | "place">,
    isHere: boolean,
  ) => void;
  /** Each of these returns an error message, or null when saved. */
  moveAmbulance: (trip: AmbulanceTrip, to: "inside" | "left" | "cancelled") => string | null;
  saveMeals: (
    facilityId: string,
    day: string,
    change: Partial<Pick<MealPlan, "employees" | "sentAt" | "sentBy">>,
  ) => void;
  askCheck: (
    check: Pick<
      SecurityCheck,
      "facilityId" | "visitorId" | "visitorName" | "kind" | "reason" | "basis" | "reference"
    >,
  ) => void;
  answerCheck: (check: SecurityCheck, result: CheckResult, note: string) => void;
  startRollCall: (facilityId: string, reason: string, isDrill: boolean) => string | null;
  markSafe: (call: RollCall, personId: string) => void;
  closeRollCall: (call: RollCall, note: string) => string | null;
  /** Writes one line in the Activity Log. */
  log: (action: ImmutableAuditAction, entity: string, id: string, summary: string) => void;
}

const SiteSafetyContext = createContext<SiteSafetyValue | null>(null);

const KEYS = {
  events: "gatewatch_access_events_v1",
  permits: "gatewatch_permits_v1",
  answers: "gatewatch_escalations_v1",
  trips: "gatewatch_ambulances_v1",
  plans: "gatewatch_meal_plans_v1",
  checks: "gatewatch_security_checks_v1",
  rollCalls: "gatewatch_roll_calls_v1",
} as const;

/** Samples stay in this browser and are never sent to the shared database. */
const OPTIONS = { ...BY_ID, onlyHere: (item: { demo?: boolean }) => item.demo === true };
const NONE = () => [];

/** Records about safety and security at the sites. Only the Admin apps have these. */
export function SiteSafetyProvider({ children }: { children: ReactNode }) {
  const { currentUser, hasRole } = useAuth();
  const { visitors, hasDemoData } = useSiteOps();
  const { facilities } = useFacilities();
  const { visits } = useRegistry();
  const [events, setEvents] = useKept<AccessEvent>("access_events", KEYS.events, NONE, OPTIONS);
  const [permits, setPermits] = useKept<Permit>("safety_permits", KEYS.permits, NONE, OPTIONS);
  const [answers, setAnswers] = useKept<EscalationAnswer>(
    "escalations",
    KEYS.answers,
    NONE,
    OPTIONS,
  );
  const [written, setTrips] = useKept<AmbulanceTrip>("ambulance_trips", KEYS.trips, NONE, OPTIONS);
  const [plans, setPlans] = useKept<MealPlan>("meal_plans", KEYS.plans, NONE, OPTIONS);
  const [allChecks, setChecks] = useKept<SecurityCheck>("security_checks", KEYS.checks, NONE, {
    ...OPTIONS,
    // Guards may not read these. The database refuses them too.
    quiet: true,
  });
  const [rollCalls, setRollCalls] = useKept<RollCall>("roll_calls", KEYS.rollCalls, NONE, OPTIONS);
  const isSupervisor = hasRole(["admin", "security_supervisor"]);

  // Samples are made again when the sample visitors are, so their times still match.
  const stamp = hasDemoData ? (visitors.find((v) => v.demo)?.createdAt ?? "") : "";
  useEffect(() => {
    if (hasDemoData && (!stamp || permits.some((p) => p.id.startsWith(`demo-${stamp}`)))) return;
    const demo = demoSafety(
      stamp,
      visitors.filter((v) => v.demo),
    );
    const swap =
      <T extends { demo?: boolean }>(samples: T[]) =>
      (items: T[]) =>
        items.some((i) => i.demo) || samples.length > 0
          ? [...items.filter((i) => !i.demo), ...samples]
          : items;
    setEvents(swap(demo.events));
    setPermits(swap(demo.permits));
    setAnswers(swap<EscalationAnswer>([]));
    setTrips(swap(demo.trips));
    setPlans(swap(demo.plans));
    setChecks(swap<SecurityCheck>([]));
    setRollCalls(swap<RollCall>([]));
    // Only when samples are added, renewed or removed.
  }, [stamp, hasDemoData]);

  const trips = useMemo(() => allTrips(written, visits, facilities), [written, visits, facilities]);

  const me = currentUser?.fullName ?? "Staff";
  const value = useMemo<SiteSafetyValue>(() => {
    const now = () => new Date().toISOString();
    const made = <T extends { facilityId: string }>(item: T) => ({
      ...item,
      id: newUuid(),
      ...(isDemoSite({ id: item.facilityId }) ? { demo: true as const } : {}),
    });
    const put =
      <T extends { id: string }>(item: T) =>
      (items: T[]) => [item, ...items.filter((i) => i.id !== item.id)];
    const log: SiteSafetyValue["log"] = (action, entity, entityId, summary) => {
      void auditService.log({
        userId: currentUser?.id ?? "",
        userName: me,
        userRole: currentUser?.role ?? "security_operator",
        action,
        category: "SECURITY",
        entity,
        entityId,
        summary,
      });
    };

    return {
      visitors,
      events,
      permits,
      answers,
      trips,
      plans,
      rollCalls,
      checks: isSupervisor ? allChecks : [],
      log,
      addEvent: (input) => {
        const event: AccessEvent = made({ ...input, at: now(), by: me });
        setEvents(put(event));
        if (event.kind === "refused") {
          log(
            "AREA_ACCESS",
            "AREA",
            event.zoneId,
            `${event.visitorName} was refused at ${event.zoneName}: ${event.reason}`,
          );
        }
      },
      addPermit: (input) => {
        const permit: Permit = made(input);
        setPermits(put(permit));
        log(
          "PERMIT_CHANGE",
          "PERMIT",
          permit.id,
          `${permit.kind} for ${permit.name}, valid until ${permit.validUntil}`,
        );
      },
      revokePermit: (permit, reason) => {
        setPermits((items) => items.map((p) => (p.id === permit.id ? { ...p, revoked: true } : p)));
        log(
          "PERMIT_CHANGE",
          "PERMIT",
          permit.id,
          `${permit.kind} of ${permit.name} withdrawn: ${reason}`,
        );
      },
      answerAlert: (alert, change, what) => {
        const { visitor, step } = alert;
        setAnswers((items) => {
          const before = items.find((a) => a.id === alert.id);
          const base: EscalationAnswer = before ?? {
            id: alert.id,
            facilityId: visitor.facilityId,
            visitorId: visitor.id,
            visitorName: visitor.name,
            who: step.who,
            dueAt: alert.dueAt,
            sent: [],
            acknowledgedBy: "",
            acknowledgedAt: null,
            closedBy: "",
            closedAt: null,
            note: "",
            ...(visitor.demo ? { demo: true } : {}),
          };
          const sent = [...base.sent, ...(change.sent ?? [])];
          return put<EscalationAnswer>({ ...base, ...change, sent })(items);
        });
        log("ALERT_ACKNOWLEDGE", "VISIT", visitor.id, `${visitor.name}, ${step.who}: ${what}`);
      },
      callAmbulance: (input, isHere) => {
        const trip: AmbulanceTrip = made({
          ...input,
          vehicleNumber: input.vehicleNumber.trim().toUpperCase(),
          calledAt: isHere ? null : now(),
          arrivedAt: isHere ? now() : null,
          leftAt: null,
          cancelledAt: null,
          by: me,
          source: "guard" as const,
        });
        setTrips(put(trip));
        log("EMERGENCY_ESCALATION", "AMBULANCE", trip.id, `${trip.kind} ${tripState(trip)}`);
      },
      moveAmbulance: (trip, to) => {
        const state = tripState(trip);
        const isPossible = to === "left" ? state === "inside" : state === "on the way";
        if (!isPossible) return `This ${trip.kind.toLowerCase()} is already ${state}`;
        const field = { inside: "arrivedAt", left: "leftAt", cancelled: "cancelledAt" } as const;
        // One the cameras saw is written down now, so the change is kept.
        const base: AmbulanceTrip =
          trip.source === "camera" ? { ...made(trip), source: "guard" } : trip;
        setTrips(put<AmbulanceTrip>({ ...base, [field[to]]: now(), by: me }));
        log(
          "EMERGENCY_ESCALATION",
          "AMBULANCE",
          base.id,
          `${trip.kind} ${trip.vehicleNumber || "without number"} ${to}`,
        );
        return null;
      },
      saveMeals: (facilityId, day, change) => {
        const id = mealPlanId(facilityId, day);
        setPlans((items) => {
          const before = items.find((p) => p.id === id);
          return put<MealPlan>({
            id,
            facilityId,
            day,
            employees: {},
            sentAt: null,
            sentBy: "",
            ...before,
            ...change,
            ...(isDemoSite({ id: facilityId }) ? { demo: true } : {}),
          })(items);
        });
      },
      askCheck: (input) => {
        const check: SecurityCheck = made({
          ...input,
          askedBy: me,
          askedAt: now(),
          result: "waiting" as const,
          answeredBy: "",
          answeredAt: null,
          note: "",
        });
        setChecks(put(check));
        log("SECURITY_CHECK", "VISIT", check.visitorId, `${check.kind} asked: ${check.reason}`);
      },
      answerCheck: (check, result, note) => {
        setChecks(
          put<SecurityCheck>({ ...check, result, note, answeredBy: me, answeredAt: now() }),
        );
        log("SECURITY_CHECK", "VISIT", check.visitorId, `${check.kind} answered: ${result}`);
      },
      startRollCall: (facilityId, reason, isDrill) => {
        if (rollCalls.some((r) => r.facilityId === facilityId && !r.closedAt)) {
          return "A roll call is already open at this site";
        }
        if (!reason.trim()) return "Enter what happened";
        const call: RollCall = made({
          facilityId,
          reason: reason.trim(),
          isDrill,
          startedAt: now(),
          startedBy: me,
          people: rollCallPeople(facilityId, visitors, events),
          closedAt: null,
          closedBy: "",
          note: "",
        });
        setRollCalls(put(call));
        log(
          "EMERGENCY_ESCALATION",
          "ROLL_CALL",
          call.id,
          `${isDrill ? "Drill" : "Emergency"} started: ${call.reason}`,
        );
        return null;
      },
      markSafe: (call, personId) =>
        // From the newest list, so two quick taps are both kept.
        setRollCalls((items) =>
          items.map((r) =>
            r.id !== call.id
              ? r
              : {
                  ...r,
                  people: r.people.map((p) =>
                    p.id === personId && !p.safeAt ? { ...p, safeAt: now(), safeBy: me } : p,
                  ),
                },
          ),
        ),
      closeRollCall: (call, note) => {
        const missing = call.people.filter((p) => !isSafe(p, visitors));
        if (missing.length > 0 && !note.trim()) {
          return "Some people are not marked safe. Enter what is known about them";
        }
        setRollCalls((items) =>
          items.map((r) =>
            r.id === call.id ? { ...r, closedAt: now(), closedBy: me, note: note.trim() } : r,
          ),
        );
        log(
          "EMERGENCY_ESCALATION",
          "ROLL_CALL",
          call.id,
          `Closed with ${missing.length} not marked safe. ${note.trim()}`,
        );
        return null;
      },
    };
  }, [
    visitors,
    events,
    permits,
    answers,
    trips,
    plans,
    allChecks,
    rollCalls,
    isSupervisor,
    currentUser,
    me,
    setEvents,
    setPermits,
    setAnswers,
    setTrips,
    setPlans,
    setChecks,
    setRollCalls,
  ]);

  return <SiteSafetyContext.Provider value={value}>{children}</SiteSafetyContext.Provider>;
}

export function useSiteSafety() {
  const context = useContext(SiteSafetyContext);
  if (!context) throw new Error("useSiteSafety must be used within SiteSafetyProvider");
  return context;
}
/** Null in the customer app, which has none of this. */
export const useOptionalSiteSafety = () => useContext(SiteSafetyContext);

/** Overstay alerts nobody has answered yet, newest first. */
export function openOverstayAlerts(
  visitors: VisitorRecord[],
  facilities: Parameters<typeof allTrips>[2],
  answers: EscalationAnswer[],
  now = Date.now(),
): DueAlert[] {
  return visitors
    .flatMap((v) =>
      dueAlerts(v, rulesOf(facilities.find((f) => f.id === v.facilityId)), answers, now),
    )
    .filter(isOpenAlert)
    .sort((a, b) => b.dueAt.localeCompare(a.dueAt));
}
