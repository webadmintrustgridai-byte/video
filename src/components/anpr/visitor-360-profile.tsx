// ============================================================================
// Enterprise Security Intelligence Platform — Phase 4
// Visitor 360° Intelligence Profile, Multi-Tier Approvals, Walk-In/Group/
// Multi-Day Appointments, Queue Analytics & Decoupled Visitor Parking UI
// (Sections 6, 7, 8, 9, 10, 11)
// ============================================================================

import {
  AlertTriangle,
  CalendarClock,
  Car,
  CheckCircle2,
  ParkingSquare,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/anpr/auth-context";
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import { compactPlateKey } from "@/lib/anpr/master-data-engine";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useOptionalSiteSafety } from "@/lib/anpr/site-safety-context";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import type { VisitorType } from "@/lib/anpr/registration";
import { rulesOf, type ApprovalStep } from "@/lib/anpr/site-rules";
import {
  approveVisit,
  decideVisit,
  equipmentInside,
  mayApprove,
  whereInside,
} from "@/lib/anpr/visit-extra";
import { durationText, letVisitorIn } from "@/lib/anpr/visit-tracking";
import { checkOutVisitor, denyVisitor, isOverstaying, stayEnds } from "@/lib/anpr/visitor-engine";
import {
  allocateDecoupledParkingSlot,
  appointmentOfVisit,
  buildApprovalWorkflow,
  computeVisitor360Profile,
  computeVisitorQueueMetrics,
  decideApprovalStep,
  evaluateVisitorGateCheckIn,
  handleDecoupledCheckoutOrVehicleExit,
  type ApprovalStageType,
  type ParkingSessionRecord,
  type ParkingSlotRecord,
  type VisitCategoryType,
  type VisitorAppointmentRecord,
} from "@/lib/anpr/visitor-lifecycle-engine";
import { BY_ID, isShared, useKept } from "@/lib/anpr/use-shared-list";
import { opsPanel, opsSelect, PageHeader, StatRow } from "./ops-ui";

const APPT_STORAGE_KEY = "gatewatch_ent_visitor_appointments_v1";
const PARKING_SLOTS_KEY = "gatewatch_ent_parking_slots_v1";
const PARKING_SESSIONS_KEY = "gatewatch_ent_parking_sessions_v1";

const VISIT_TYPE: Partial<Record<VisitCategoryType, VisitorType>> = {
  vip: "VIP",
  contractor: "Contractor Visit",
  vendor: "Vendor",
  delivery: "Delivery",
  interview: "Interview candidate",
};

type SubView = "profile360" | "approvals" | "parking" | "create";

function defaultSlots(locationId: string): ParkingSlotRecord[] {
  return [
    ...Array.from({ length: 8 }, (_, i) => ({
      id: `SLOT-${locationId}-V${i + 1}`,
      locationId,
      zoneName: "Visitor Bay A",
      slotCode: `V-0${i + 1}`,
      slotType: "visitor" as const,
      status: "available" as const,
      reservedFor: null,
    })),
    {
      id: `SLOT-${locationId}-VIP1`,
      locationId,
      zoneName: "Executive Reserved",
      slotCode: "VIP-01",
      slotType: "vip" as const,
      status: "reserved" as const,
      reservedFor: "VIP Guest Bay",
    },
    {
      id: `SLOT-${locationId}-VIP2`,
      locationId,
      zoneName: "Executive Reserved",
      slotCode: "VIP-02",
      slotType: "reserved" as const,
      status: "available" as const,
      reservedFor: null,
    },
  ];
}

export function Visitor360AndLifecyclePanel({
  incidents = [],
  onSelectVehicle,
}: {
  incidents?: EnterpriseIncidentRecord[] | undefined;
  onSelectVehicle?: ((plate: string) => void) | undefined;
}) {
  const { currentUser, hasPermission, hasRole } = useAuth();
  const { facilities, selectedFacility } = useFacilities();
  const { visitors, addVisitor, changeVisitor } = useSiteOps();
  const safety = useOptionalSiteSafety();
  const { activeVisits, blacklist } = useRegistry();
  const canSeeRawContact = hasPermission("registry:manage");
  const activeLocationId = selectedFacility?.id ?? facilities[0]?.id ?? "default-site";
  const activeLocationName = selectedFacility?.name ?? facilities[0]?.name ?? "Primary Campus";

  const [subView, setSubView] = useState<SubView>("profile360");
  const [kept, setAppointments] = useKept<VisitorAppointmentRecord>(
    "appointments",
    APPT_STORAGE_KEY,
    () => [],
    BY_ID,
  );
  const [parkingSlots, setParkingSlots, slotsLoaded] = useKept<ParkingSlotRecord>(
    "parking_slots",
    PARKING_SLOTS_KEY,
    () => defaultSlots(activeLocationId),
    BY_ID,
  );
  const [keptSessions, setParkingSessions] = useKept<ParkingSessionRecord>(
    "parking_sessions",
    PARKING_SESSIONS_KEY,
    () => [],
    BY_ID,
  );
  // A location that has no places in the shared database yet gets the standard set.
  useEffect(() => {
    if (!isShared() || !slotsLoaded || !facilities.some((f) => f.id === activeLocationId)) return;
    setParkingSlots((prev) =>
      prev.some((s) => s.locationId === activeLocationId)
        ? prev
        : [...prev, ...defaultSlots(activeLocationId)],
    );
  }, [slotsLoaded, facilities, activeLocationId, setParkingSlots]);

  const facilityMap = useMemo(() => new Map(facilities.map((f) => [f.id, f.name])), [facilities]);

  // With the shared database there is one list of visits: the one the Visitor app and the gate use.
  const visitById = useMemo(
    () => new Map(isShared() ? visitors.map((v) => [v.id, v]) : []),
    [visitors],
  );
  const appointments = useMemo(
    () => [
      ...[...visitById.values()]
        .map((v) => appointmentOfVisit(v, facilityMap.get(v.facilityId) ?? ""))
        .sort((a, b) => b.expectedArrival.localeCompare(a.expectedArrival)),
      ...kept.filter((a) => !visitById.has(a.id)),
    ],
    [visitById, kept, facilityMap],
  );
  /** Finished visits stay in the profile. The queue shows what is open, and today. */
  const queue = useMemo(() => {
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    return appointments.filter((a) => {
      const v = visitById.get(a.id);
      return !v || v.status === "expected" || v.status === "inside" || a.updatedAt > dayAgo;
    });
  }, [appointments, visitById]);

  // Ensure active location has parking slots
  const locSlots = useMemo(() => {
    const matching = parkingSlots.filter((s) => s.locationId === activeLocationId);
    if (matching.length === 0) return parkingSlots;
    const places = facilities.find((f) => f.id === activeLocationId)?.visitorParking ?? 0;
    if (visitById.size === 0 || places === 0) return matching;
    // The places the gate gives at check-in, from the visitors who are inside now.
    const taken = new Set(
      visitors
        .filter((v) => v.facilityId === activeLocationId && v.status === "inside")
        .map((v) => v.parkingSlot),
    );
    return [
      ...Array.from({ length: places }, (_, i): ParkingSlotRecord => ({
        id: `PLACE-${activeLocationId}-${i + 1}`,
        locationId: activeLocationId,
        zoneName: "Visitor Bay A",
        slotCode: `V-${String(i + 1).padStart(2, "0")}`,
        slotType: "visitor",
        status: taken.has(i + 1) ? "occupied" : "available",
        reservedFor: null,
      })),
      ...matching.filter((s) => s.slotType !== "visitor"),
    ];
  }, [parkingSlots, activeLocationId, facilities, visitors, visitById]);
  const parkingSessions = useMemo(() => {
    const fromVisits = [...visitById.values()]
      .filter((v) => v.parkingSlot && v.checkInAt)
      .map((v): ParkingSessionRecord => ({
        id: `PARK-${v.id}`,
        locationId: v.facilityId,
        slotId: `PLACE-${v.facilityId}-${v.parkingSlot}`,
        slotCode: `V-${String(v.parkingSlot).padStart(2, "0")}`,
        normalizedPlate: compactPlateKey(v.vehicleNumber),
        visitorId: v.id,
        visitorName: v.name,
        allocatedAt: v.checkInAt!,
        occupiedAt: v.checkInAt!,
        releasedAt: v.checkOutAt,
        releaseReason: v.checkOutAt ? "visitor_checkout_confirmed" : null,
        isUnauthorized: false,
      }))
      .sort((a, b) => b.occupiedAt.localeCompare(a.occupiedAt));
    return [...fromVisits, ...keptSessions.filter((s) => !visitById.has(s.visitorId ?? ""))];
  }, [visitById, keptSessions]);

  const knownVisitorNames = useMemo(() => {
    const names = new Set<string>();
    for (const a of appointments) names.add(a.visitorName);
    for (const v of visitors) names.add(v.name);
    return [...names].sort();
  }, [appointments, visitors]);

  const [selectedVisitorQuery, setSelectedVisitorQuery] = useState<string>(
    () => knownVisitorNames[0] ?? "",
  );
  const [searchInput, setSearchInput] = useState<string>("");

  // Create appointment form state (walk-in / scheduled / multi-day / group / recurring)
  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formOrg, setFormOrg] = useState("");
  const [formHost, setFormHost] = useState("");
  const [formDept, setFormDept] = useState("Operations");
  const [formPurpose, setFormPurpose] = useState("");
  const [formType, setFormType] = useState<VisitCategoryType>("scheduled");
  const [formVehicle, setFormVehicle] = useState("");
  const [formParking, setFormParking] = useState(false);
  const [formDurationHours, setFormDurationHours] = useState(4);
  const [formStages, setFormStages] = useState<ApprovalStageType[]>(["host", "security"]);
  const [formConsent, setFormConsent] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const queueMetrics = useMemo(() => computeVisitorQueueMetrics(appointments), [appointments]);

  const effectiveQuery = selectedVisitorQuery || knownVisitorNames[0] || "";
  const profile360 = useMemo(() => {
    if (!effectiveQuery) return null;
    return computeVisitor360Profile({
      visitorPhoneOrName: effectiveQuery,
      legacyVisitors: visitors,
      appointments,
      facilityNamesById: facilityMap,
      incidents,
    });
  }, [effectiveQuery, visitors, appointments, facilityMap, incidents]);

  function toggleApprovalStage(stage: ApprovalStageType) {
    setFormStages((prev) =>
      prev.includes(stage) ? prev.filter((s) => s !== stage) : [...prev, stage],
    );
  }

  const saved = async (saving: Promise<string | null>, done: string) => {
    const error = await saving;
    if (error) toast.error(error);
    else toast.success(done);
    return !error;
  };

  function clearForm() {
    setFormName("");
    setFormPhone("");
    setFormEmail("");
    setFormPurpose("");
    setFormVehicle("");
    setFormConsent(false);
    setSubView("approvals");
  }

  async function createVisit(now: Date, leave: Date) {
    // What the site always asks for, and what was ticked here.
    const site = facilities.find((f) => f.id === activeLocationId);
    const steps = (["host", "department", "security"] as const).filter(
      (step) => formStages.includes(step) || rulesOf(site).approvals.includes(step),
    );
    const name = formName.trim();
    const ok = await saved(
      addVisitor(
        {
          name,
          phone: formPhone,
          company: formOrg.trim() || "Guest",
          purpose: formPurpose,
          host: formHost,
          vehicleNumber: compactPlateKey(formVehicle),
          facilityId: activeLocationId,
          expectedAt: now.toISOString(),
          visitorType: VISIT_TYPE[formType] ?? "Guest",
          leaveAt: leave.toISOString(),
          needsParking: formParking && Boolean(formVehicle.trim()),
        },
        {
          category: formType === "contractor" ? "contractor" : "visitor",
          department: formDept.trim(),
          safetyAgreedAt: now.toISOString(),
          approvals: steps.map((step) => ({ step, status: "waiting", by: "", at: null, note: "" })),
        },
      ),
      `${name} added`,
    );
    if (!ok) return;
    setSelectedVisitorQuery(name);
    clearForm();
  }

  function handleCreateAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (!formConsent) {
      toast.error("Visitor consent and privacy acknowledgement is mandatory.");
      return;
    }
    if (formName.trim().length < 2 || formPhone.trim().length < 8 || !formHost.trim()) {
      toast.error("Full name, valid contact number, and host employee are required.");
      return;
    }
    const now = new Date();
    const dep = new Date(now.getTime() + Math.max(1, formDurationHours) * 3600 * 1000);
    if (isShared()) {
      void createVisit(now, dep);
      return;
    }
    const id = `VAPT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const passCode = `GW-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const approvals = buildApprovalWorkflow({
      appointmentId: id,
      hostName: formHost.trim(),
      requiredStages: formStages.length > 0 ? formStages : ["host"],
      channels: ["in_app", "email"],
      nowIso: now.toISOString(),
    });

    const record: VisitorAppointmentRecord = {
      id,
      visitorId: `VIS-${formPhone.replace(/\D/g, "")}`,
      visitorName: formName.trim(),
      phone: formPhone.trim(),
      email: formEmail.trim(),
      organization: formOrg.trim() || "Guest",
      purpose: formPurpose.trim() || "Official Visit",
      hostEmployee: formHost.trim(),
      visitingDepartment: formDept.trim() || "Operations",
      locationId: activeLocationId,
      locationName: activeLocationName,
      appointmentType: formType,
      groupId: formType === "group" ? `GRP-${Date.now().toString(36)}` : null,
      recurrenceRule: formType === "recurring" ? "WEEKLY" : null,
      expectedArrival: now.toISOString(),
      expectedDeparture: dep.toISOString(),
      vehicleNumber: formVehicle.trim().toUpperCase(),
      parkingRequired: formParking && Boolean(formVehicle.trim()),
      idProofType: "Driving licence",
      idVerificationStatus: "pending",
      emergencyContact: "",
      consentAcknowledged: true,
      consentAt: now.toISOString(),
      passCode,
      passExpiresAt: dep.toISOString(),
      passRevokedAt: null,
      passRevocationReason: null,
      lifecycleStage: approvals.length > 0 ? "pending_approval" : "approved",
      approvals,
      arrivedAt: formType === "walk_in" ? now.toISOString() : null,
      verifiedAt: null,
      checkInAt: null,
      checkOutAt: null,
      cancelledReason: null,
      rescheduledFromId: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    setAppointments((prev) => [record, ...prev]);
    setSelectedVisitorQuery(record.visitorName);
    toast.success(
      `Created ${formType} appointment (${passCode}) awaiting ${approvals.length} approval step(s).`,
    );
    clearForm();
  }

  /** One yes or no for the whole visit. */
  function handleDecideVisit(appt: VisitorAppointmentRecord, yes: boolean) {
    const who = {
      name: currentUser?.fullName ?? "Staff",
      isSupervisor: hasRole(["admin", "security_supervisor"]),
    };
    void saved(
      changeVisitor(appt.id, (v) =>
        yes ? approveVisit(v, who) : denyVisitor(v, rejectReason.trim() || "Not approved"),
      ),
      `${appt.visitorName} ${yes ? "approved" : "denied"}`,
    );
  }

  function handleDecideStep(
    appt: VisitorAppointmentRecord,
    stepId: string,
    decision: "approved" | "rejected" | "revoked",
  ) {
    if (visitById.has(appt.id)) {
      const who = {
        name: currentUser?.fullName ?? "Staff",
        isSupervisor: hasRole(["admin", "security_supervisor"]),
      };
      void saved(
        changeVisitor(appt.id, (v) =>
          decision === "revoked"
            ? denyVisitor(v, rejectReason)
            : decideVisit(v, stepId as ApprovalStep, decision === "approved", who, {
                note: rejectReason,
              }),
        ),
        `${appt.visitorName}: ${decision}`,
      );
      return;
    }
    const res = decideApprovalStep(
      appt,
      stepId,
      decision,
      currentUser?.fullName ?? "Approving Officer",
      decision === "approved" ? undefined : rejectReason || "Not approved by authority",
    );
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setAppointments((prev) => prev.map((a) => (a.id === appt.id ? res.appointment : a)));
    toast.success(`Step marked ${decision}. Stage: ${res.appointment.lifecycleStage}`);
  }

  function handleCheckInAppt(appt: VisitorAppointmentRecord) {
    if (visitById.has(appt.id)) {
      const permits = safety?.permits ?? [];
      void saved(
        changeVisitor(appt.id, (v) =>
          letVisitorIn(v, { facilities, visitors, permits, blacklist }),
        ),
        `${appt.visitorName} checked in`,
      );
      return;
    }
    const check = evaluateVisitorGateCheckIn(appt);
    if (!check.allowed) {
      toast.error(check.blockReason ?? "Check-in blocked.");
      return;
    }
    if (check.warning) toast.info(check.warning);
    const now = new Date().toISOString();

    if (appt.parkingRequired && appt.vehicleNumber) {
      const alloc = allocateDecoupledParkingSlot({
        slots: parkingSlots,
        sessions: parkingSessions,
        locationId: appt.locationId,
        plateNumber: appt.vehicleNumber,
        visitorId: appt.visitorId,
        visitorName: appt.visitorName,
        preferredSlotType: appt.appointmentType === "vip" ? "vip" : "visitor",
        nowIso: now,
      });
      if (alloc.ok) {
        setParkingSlots(alloc.slots);
        setParkingSessions(alloc.sessions);
        toast.success(
          `Allocated parking bay ${alloc.allocated.slotCode} for ${appt.vehicleNumber}.`,
        );
      } else {
        toast.warning(alloc.error);
      }
    }

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appt.id
          ? {
              ...a,
              arrivedAt: a.arrivedAt ?? now,
              verifiedAt: now,
              checkInAt: now,
              lifecycleStage: "in_progress",
              updatedAt: now,
            }
          : a,
      ),
    );
    toast.success(`${appt.visitorName} checked in.`);
  }

  function handleCheckOutAppt(appt: VisitorAppointmentRecord) {
    const visit = visitById.get(appt.id);
    if (visit) {
      if (equipmentInside(visit).length > 0) {
        toast.error("Check the equipment first. Use Check out in Live Tracking");
        return;
      }
      void saved(
        changeVisitor(appt.id, (v) => checkOutVisitor(v)),
        `${appt.visitorName} checked out`,
      );
      return;
    }
    const now = new Date().toISOString();
    const plateKey = compactPlateKey(appt.vehicleNumber);
    const vehicleStillInside =
      Boolean(plateKey) &&
      activeVisits.some((v) => compactPlateKey(v.normalizedPlate || v.plateNumber) === plateKey);

    if (plateKey) {
      const park = handleDecoupledCheckoutOrVehicleExit({
        trigger: "visitor_checkout",
        plateNumber: plateKey,
        vehicleStillInside,
        slots: parkingSlots,
        sessions: parkingSessions,
        nowIso: now,
      });
      setParkingSlots(park.slots);
      setParkingSessions(park.sessions);
      if (!park.slotReleased && vehicleStillInside) {
        toast.warning(park.notice);
      } else if (park.slotReleased) {
        toast.info(park.notice);
      }
    }

    setAppointments((prev) =>
      prev.map((a) =>
        a.id === appt.id ? { ...a, checkOutAt: now, lifecycleStage: "closed", updatedAt: now } : a,
      ),
    );
    toast.success(`${appt.visitorName} checked out & visit closed.`);
  }

  const visitTable = (pick: (a: VisitorAppointmentRecord) => boolean) =>
    tableOf(appointments.filter(pick), [
      ["Name", (a) => a.visitorName],
      ["Company", (a) => a.organization],
      ["Meeting", (a) => a.hostEmployee],
      ["Site", (a) => a.locationName],
      ["Stage", (a) => a.lifecycleStage.replace(/_/g, " ")],
      ["Expected", (a) => detailTime(a.expectedArrival)],
      ["Checked in", (a) => detailTime(a.checkInAt)],
      ["Vehicle", (a) => a.vehicleNumber],
    ]);
  const occupiedSlots = locSlots.filter((s) => s.status === "occupied").length;
  const availableSlots = locSlots.filter((s) => s.status === "available").length;
  const reservedSlots = locSlots.filter((s) => s.status === "reserved").length;
  const parkingUtilPct =
    locSlots.length > 0 ? Math.round((occupiedSlots / locSlots.length) * 100) : 0;

  return (
    <div className="space-y-5" aria-label="Visitor 360, Approvals and Parking">
      <PageHeader
        title="Visitor 360° & Parking"
        description="Earlier visits, approvals and parking places of each visitor."
      />

      {queueMetrics.queueAlertTriggered && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300"
        >
          <AlertTriangle className="size-4 shrink-0" />
          <span>{queueMetrics.queueAlertMessage}</span>
        </div>
      )}

      <StatRow
        label="Visitor queue and parking metrics"
        stats={[
          {
            label: "Awaiting Approval",
            details: () => visitTable((a) => a.lifecycleStage === "pending_approval"),
            value: queueMetrics.awaitingApprovalCount,
            note: "multi-tier",
          },
          {
            label: "Waiting at Gate",
            details: () => visitTable((a) => Boolean(a.arrivedAt) && !a.checkInAt),
            value: queueMetrics.waitingAtGateCount,
            note: `Avg wait ${queueMetrics.avgWaitingMinutes}m`,
            alert: queueMetrics.queueAlertTriggered,
          },
          {
            label: "Currently Inside",
            details: () =>
              visitTable((a) => ["checked_in", "in_progress"].includes(a.lifecycleStage)),
            value: queueMetrics.currentlyInsideCount,
            note: `${queueMetrics.overstayingCount} overstaying`,
          },
          {
            label: "No-Show Rate",
            details: () => visitTable((a) => ["no_show", "cancelled"].includes(a.lifecycleStage)),
            value: `${queueMetrics.noShowRatePercent}%`,
            note: `${queueMetrics.noShowCount} no-shows · ${queueMetrics.cancelledCount} cancelled`,
          },
          {
            label: "Parking Capacity",
            details: () =>
              tableOf(locSlots, [
                ["Place", (s) => s.slotCode],
                ["Zone", (s) => s.zoneName],
                ["For", (s) => s.slotType],
                ["Status", (s) => s.status],
                ["Reserved for", (s) => s.reservedFor],
              ]),
            value: `${occupiedSlots}/${locSlots.length}`,
            note: `${parkingUtilPct}% used · ${availableSlots} free · ${reservedSlots} reserved`,
            alert: parkingUtilPct >= 90,
          },
        ]}
      />

      <nav className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-card p-1.5">
        {(
          [
            ["profile360", "Visitor 360° Profile", UserRound],
            ["approvals", `Approval Queue & Lifecycle (${queue.length})`, ShieldCheck],
            ["parking", `Decoupled Visitor Parking (${availableSlots} Free)`, ParkingSquare],
            ["create", "New Appointment / Walk-In", Plus],
          ] as const
        ).map(([id, label, Icon]) => (
          <Button
            key={id}
            type="button"
            size="sm"
            variant={subView === id ? "default" : "ghost"}
            onClick={() => setSubView(id)}
            className="gap-1.5 text-xs"
          >
            <Icon className="size-3.5" />
            {label}
          </Button>
        ))}
      </nav>

      {/* 1. VISITOR 360 PROFILE (SECTION 10) */}
      {subView === "profile360" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchInput.trim()) setSelectedVisitorQuery(searchInput.trim());
            }}
            className="flex flex-wrap gap-2"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                list="visitor-360-names"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search visitor name or phone..."
                className="h-9 w-64 pl-8 text-xs"
              />
              <datalist id="visitor-360-names">
                {knownVisitorNames.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </div>
            <Button type="submit" size="sm" className="h-9">
              Open Visitor 360°
            </Button>
          </form>

          {!profile360 ? (
            <p className={`${opsPanel} py-10 text-center text-xs text-muted-foreground`}>
              No visitor records found. Create an appointment or register a visitor to view their
              360° profile.
            </p>
          ) : (
            <div className="space-y-4">
              {(() => {
                const liveRecord = visitors.find(
                  (v) =>
                    (profile360.rawPhone && v.phone === profile360.rawPhone) ||
                    v.name.toLowerCase() === profile360.name.toLowerCase(),
                );
                const liveGender = liveRecord?.extra?.gender;
                const liveArea =
                  liveRecord && safety
                    ? whereInside([liveRecord], safety.events).get(liveRecord.id)?.zoneName
                    : undefined;
                const overstay = liveRecord ? isOverstaying(liveRecord) : false;
                const overdue =
                  liveRecord && overstay ? Math.max(0, Date.now() - stayEnds(liveRecord)) : 0;
                return (
                  <section className={`${opsPanel} space-y-3`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-xl font-bold">{profile360.name}</h2>
                          {liveGender && (
                            <Badge variant="secondary" className="text-xs">
                              {liveGender}
                            </Badge>
                          )}
                          {liveArea && (
                            <Badge variant="outline" className="text-xs">
                              Area: {liveArea}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {profile360.organization} · Contact:{" "}
                          {canSeeRawContact ? profile360.rawPhone || "—" : profile360.maskedPhone}
                          {profile360.maskedEmail ? ` · ${profile360.maskedEmail}` : ""} · ID:{" "}
                          {profile360.idProofSummary}
                        </p>
                      </div>
                      <Badge variant="outline" className="text-[11px]">
                        Attendance {profile360.attendanceRatePercent}%
                      </Badge>
                    </div>
                    {overstay && liveRecord && (
                      <div
                        role="alert"
                        className="flex items-start gap-2.5 rounded-lg border-2 border-rose-500/60 bg-rose-500/10 p-3 text-rose-950 dark:text-rose-100"
                      >
                        <AlertTriangle
                          className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 text-xs">
                          <p className="font-semibold">
                            Overstay Alert — {durationText(overdue)} past scheduled check-out
                          </p>
                          <p className="mt-0.5">
                            {liveRecord.name} is still inside
                            {liveArea ? ` (${liveArea})` : ""}. Host: {liveRecord.host}. Please
                            assist check-out at the exit gate.
                          </p>
                        </div>
                      </div>
                    )}

                    <p className="rounded-md border border-border bg-ops-panel/60 px-3 py-1.5 text-[11px] text-muted-foreground">
                      {profile360.objectiveAnalysisNotice}
                    </p>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                      <div className="rounded-lg border border-border/70 p-2.5">
                        <p className="text-[10px] uppercase text-muted-foreground">Total Visits</p>
                        <p className="mt-0.5 font-mono text-lg font-bold">
                          {profile360.totalVisits}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/70 p-2.5">
                        <p className="text-[10px] uppercase text-muted-foreground">Avg Duration</p>
                        <p className="mt-0.5 font-mono text-lg font-bold">
                          {profile360.avgVisitDurationFormatted}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/70 p-2.5">
                        <p className="text-[10px] uppercase text-muted-foreground">Total Time</p>
                        <p className="mt-0.5 font-mono text-lg font-bold">
                          {profile360.totalTimeOnPremisesFormatted}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/70 p-2.5">
                        <p className="text-[10px] uppercase text-muted-foreground">
                          No-Show / Cancel
                        </p>
                        <p className="mt-0.5 font-mono text-lg font-bold">
                          {profile360.noShowCount} / {profile360.cancelledCount}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/70 p-2.5">
                        <p className="text-[10px] uppercase text-muted-foreground">
                          Overstays / Rej
                        </p>
                        <p className="mt-0.5 font-mono text-lg font-bold">
                          {profile360.overstayCount} / {profile360.rejectedCount}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border/70 p-2.5">
                        <p className="text-[10px] uppercase text-muted-foreground">Incidents</p>
                        <p className="mt-0.5 font-mono text-lg font-bold">
                          {profile360.incidents.length}
                        </p>
                      </div>
                    </div>
                  </section>
                );
              })()}

              <div className="grid gap-4 lg:grid-cols-2">
                <article className={`${opsPanel} space-y-2`}>
                  <h3 className="text-sm font-semibold">Monthly Visit Frequency</h3>
                  <div className="h-48 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={profile360.monthlyFrequency}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--border)"
                          opacity={0.45}
                        />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Bar dataKey="visits" name="Visits" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </article>

                <article className={`${opsPanel} space-y-2`}>
                  <h3 className="text-sm font-semibold">Visit Duration Trend (Minutes)</h3>
                  <div className="h-48 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={profile360.durationTrends}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--border)"
                          opacity={0.45}
                        />
                        <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} unit="m" />
                        <Tooltip />
                        <Line
                          type="monotone"
                          dataKey="durationMinutes"
                          name="Duration (m)"
                          stroke="#10b981"
                          strokeWidth={2}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </article>
              </div>

              <div className="grid gap-4 lg:grid-cols-2 text-xs">
                <section className={`${opsPanel} space-y-2`}>
                  <h3 className="text-sm font-semibold">
                    Hosts, Locations &amp; Associated Vehicles
                  </h3>
                  <p>
                    <span className="text-muted-foreground">Frequent Hosts: </span>
                    {profile360.hostInteractionHistory
                      .slice(0, 4)
                      .map((h) => `${h.host} (${h.count})`)
                      .join(", ") || "—"}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Frequent Locations: </span>
                    {profile360.frequentLocations
                      .slice(0, 4)
                      .map((l) => `${l.location} (${l.count})`)
                      .join(", ") || "—"}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-muted-foreground">Vehicles:</span>
                    {profile360.associatedVehicles.length === 0 ? (
                      <span>None recorded</span>
                    ) : (
                      profile360.associatedVehicles.map((plate) =>
                        onSelectVehicle ? (
                          <button
                            key={plate}
                            type="button"
                            onClick={() => onSelectVehicle(plate)}
                            className="rounded border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono font-semibold text-primary hover:underline"
                          >
                            {plate}
                          </button>
                        ) : (
                          <Badge key={plate} variant="outline" className="font-mono">
                            {plate}
                          </Badge>
                        ),
                      )
                    )}
                  </div>
                </section>

                <section className={`${opsPanel} space-y-2`}>
                  <h3 className="text-sm font-semibold">Historical Visit Timeline</h3>
                  <ul className="max-h-48 divide-y divide-border overflow-y-auto">
                    {profile360.timeline.slice(0, 12).map((t, i) => (
                      <li key={`${t.timestamp}-${i}`} className="flex justify-between gap-2 py-1.5">
                        <div>
                          <p className="font-medium">{t.title}</p>
                          <p className="text-muted-foreground">{t.detail}</p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                          {new Date(t.timestamp).toLocaleDateString("en-IN")}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. MULTI-TIER APPROVALS & LIFECYCLE */}
      {subView === "approvals" && (
        <section className={`${opsPanel} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">
              Visitor Approval Workflow &amp; Gate Lifecycle
            </h2>
            <Input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Reason (needed when revoking)..."
              className="h-8 w-72 text-xs"
            />
          </div>
          {queue.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No appointments queued yet. Use "New Appointment / Walk-In" to test multi-tier
              approvals.
            </p>
          ) : (
            <ul className="divide-y divide-border text-xs">
              {queue.map((appt) => (
                <li key={appt.id} className="space-y-2 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{appt.visitorName}</span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {appt.passCode}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px] uppercase">
                          {appt.appointmentType.replace(/_/g, " ")}
                        </Badge>
                        <Badge variant="default" className="text-[10px] uppercase">
                          {appt.lifecycleStage.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground">
                        {appt.organization} · Meeting {appt.hostEmployee} ({appt.visitingDepartment}
                        ) · {appt.purpose}{" "}
                        {appt.vehicleNumber ? `· Vehicle ${appt.vehicleNumber}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {visitById.has(appt.id) &&
                        mayApprove(
                          visitById.get(appt.id)!,
                          hasRole(["admin", "security_supervisor"]),
                        ) && (
                          <>
                            <Button
                              type="button"
                              className="h-10 px-5"
                              onClick={() => handleDecideVisit(appt, true)}
                            >
                              Approve
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-10 px-5"
                              onClick={() => handleDecideVisit(appt, false)}
                            >
                              Deny
                            </Button>
                          </>
                        )}
                      {appt.lifecycleStage === "approved" && (
                        <Button type="button" size="sm" onClick={() => handleCheckInAppt(appt)}>
                          <CheckCircle2 className="size-3.5" /> Check In
                        </Button>
                      )}
                      {appt.lifecycleStage === "in_progress" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleCheckOutAppt(appt)}
                        >
                          Check Out
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Multi-Tier Approval Steps */}
                  <div className="flex flex-wrap gap-2">
                    {appt.approvals.map((step) => {
                      const pendingMins =
                        step.status === "pending"
                          ? Math.max(
                              0,
                              Math.round(
                                (Date.now() - new Date(step.requestedAt).getTime()) / 60000,
                              ),
                            )
                          : null;
                      return (
                        <div
                          key={step.id}
                          className="flex items-center gap-2 rounded-md border border-border bg-ops-panel/60 px-2.5 py-1.5"
                        >
                          <div>
                            <p className="font-semibold uppercase text-[10px]">
                              {step.approvalType.replace(/_/g, " ")} · {step.status}
                            </p>
                            <p className="text-[10px] text-muted-foreground">
                              {step.approverName}
                              {pendingMins !== null ? ` · Pending ${pendingMins}m` : ""}
                              {step.rejectionReason ? ` · ${step.rejectionReason}` : ""}
                            </p>
                          </div>
                          {step.status === "pending" && !visitById.has(appt.id) && (
                            <div className="flex gap-1">
                              <Button
                                type="button"
                                size="sm"
                                className="h-6 px-2 text-[10px]"
                                onClick={() => handleDecideStep(appt, step.id, "approved")}
                              >
                                Approve
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                className="h-6 px-2 text-[10px]"
                                onClick={() => handleDecideStep(appt, step.id, "rejected")}
                              >
                                Reject
                              </Button>
                            </div>
                          )}
                          {step.status === "approved" && appt.lifecycleStage === "approved" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[10px]"
                              onClick={() => handleDecideStep(appt, step.id, "revoked")}
                            >
                              <XCircle className="size-3" /> Revoke
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* 3. DECOUPLED VISITOR PARKING (SECTION 11) */}
      {subView === "parking" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className={`${opsPanel} space-y-3`}>
            <h2 className="text-base font-semibold">
              Live Parking Slots ({occupiedSlots} Occupied / {availableSlots} Available /{" "}
              {reservedSlots} Reserved)
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {locSlots.map((slot) => (
                <div
                  key={slot.id}
                  className={`rounded-lg border p-2.5 text-center text-xs ${
                    slot.status === "occupied"
                      ? "border-rose-500/50 bg-rose-500/10"
                      : slot.status === "reserved"
                        ? "border-amber-500/50 bg-amber-500/10"
                        : "border-emerald-500/50 bg-emerald-500/10"
                  }`}
                >
                  <p className="font-mono font-bold">{slot.slotCode}</p>
                  <p className="text-[10px] uppercase text-muted-foreground">{slot.slotType}</p>
                  <p className="mt-1 text-[10px] font-semibold uppercase">{slot.status}</p>
                </div>
              ))}
            </div>
          </section>

          <section className={`${opsPanel} space-y-3`}>
            <h2 className="text-base font-semibold">Active &amp; Historical Parking Sessions</h2>
            <p className="text-xs text-muted-foreground">
              The gate gives the lowest free place at check-in. It is free again after check-out.
            </p>
            {parkingSessions.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                No parking allocations recorded yet.
              </p>
            ) : (
              <ul className="max-h-72 divide-y divide-border overflow-y-auto text-xs">
                {parkingSessions.map((ps) => (
                  <li key={ps.id} className="flex items-center justify-between gap-2 py-2">
                    <div>
                      <p className="font-mono font-bold">
                        {ps.slotCode} · {ps.normalizedPlate}
                      </p>
                      <p className="text-muted-foreground">
                        {ps.visitorName || "Visitor"} · Since{" "}
                        {new Date(ps.occupiedAt).toLocaleTimeString("en-IN")}
                        {ps.releasedAt
                          ? ` · Released (${ps.releaseReason?.replace(/_/g, " ")})`
                          : " · Active"}
                      </p>
                    </div>
                    {!ps.releasedAt && !visitById.has(ps.visitorId ?? "") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          const res = handleDecoupledCheckoutOrVehicleExit({
                            trigger: "vehicle_exit",
                            plateNumber: ps.normalizedPlate,
                            slots: parkingSlots,
                            sessions: parkingSessions,
                          });
                          setParkingSlots(res.slots);
                          setParkingSessions(res.sessions);
                          toast.success(res.notice);
                        }}
                      >
                        <Car className="size-3.5" /> Record Vehicle Exit
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* 4. CREATE APPOINTMENT / WALK-IN */}
      {subView === "create" && (
        <form onSubmit={handleCreateAppointment} className={`${opsPanel} space-y-4`}>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <CalendarClock className="size-4 text-primary" />
            Register Scheduled, Walk-In, Group, VIP, Multi-Day or Recurring Visit
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <Label htmlFor="va-name">Full Name</Label>
              <Input
                id="va-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="va-phone">Contact Number</Label>
              <Input
                id="va-phone"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="va-email">Email Address</Label>
              <Input
                id="va-email"
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="va-org">Organization</Label>
              <Input
                id="va-org"
                value={formOrg}
                onChange={(e) => setFormOrg(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="va-host">Host Employee</Label>
              <Input
                id="va-host"
                value={formHost}
                onChange={(e) => setFormHost(e.target.value)}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="va-dept">Visiting Department</Label>
              <Input
                id="va-dept"
                value={formDept}
                onChange={(e) => setFormDept(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="va-type">Visit Type</Label>
              <select
                id="va-type"
                className={`${opsSelect} mt-1`}
                value={formType}
                onChange={(e) => setFormType(e.target.value as VisitCategoryType)}
              >
                <option value="scheduled">Scheduled Appointment</option>
                <option value="walk_in">Walk-in Visitor</option>
                <option value="repeat">Repeat Visitor</option>
                <option value="group">Group Visit</option>
                <option value="vip">VIP Visitor</option>
                <option value="contractor">Contractor</option>
                <option value="vendor">Vendor</option>
                <option value="delivery">Delivery Personnel</option>
                <option value="interview">Interview Candidate</option>
                <option value="multi_day">Multi-day Visit (24h+)</option>
                <option value="overnight">Overnight Visit</option>
                <option value="recurring">Recurring Appointment</option>
              </select>
            </div>
            <div>
              <Label htmlFor="va-dur">Approved Duration (Hours)</Label>
              <Input
                id="va-dur"
                type="number"
                min={1}
                max={720}
                value={formDurationHours}
                onChange={(e) => setFormDurationHours(Number(e.target.value) || 4)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="va-veh">Vehicle Registration (Optional)</Label>
              <Input
                id="va-veh"
                value={formVehicle}
                onChange={(e) => setFormVehicle(e.target.value)}
                placeholder="TN 09 CK 1482"
                className="mt-1 font-mono uppercase"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Label htmlFor="va-purpose">Purpose of Visit</Label>
              <Input
                id="va-purpose"
                value={formPurpose}
                onChange={(e) => setFormPurpose(e.target.value)}
                required
                className="mt-1"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold">Required Approval Stages</p>
            <div className="flex flex-wrap gap-2 text-xs">
              {(
                ["host", "security", "department", "restricted_area", "high_security"] as const
              ).map((stage) => (
                <label
                  key={stage}
                  className="flex items-center gap-1.5 rounded border border-border px-2.5 py-1"
                >
                  <input
                    type="checkbox"
                    checked={formStages.includes(stage)}
                    onChange={() => toggleApprovalStage(stage)}
                  />
                  <span className="capitalize">{stage.replace(/_/g, " ")}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={formParking}
                onChange={(e) => setFormParking(e.target.checked)}
              />
              Allocate Visitor Parking Bay
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={formConsent}
                onChange={(e) => setFormConsent(e.target.checked)}
                required
              />
              Consent &amp; privacy acknowledgement obtained (minimal personal data, masked ID
              storage)
            </label>
          </div>

          <Button type="submit" className="gap-1.5">
            <Plus className="size-4" /> Create Appointment &amp; Trigger Approvals
          </Button>
        </form>
      )}
    </div>
  );
}
