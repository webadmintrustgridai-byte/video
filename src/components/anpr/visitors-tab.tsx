import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  Car,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Filter as FilterIcon,
  Gauge,
  LogIn,
  LogOut,
  Moon,
  ParkingCircle,
  ParkingSquare,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldX,
  UserCheck,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizePlateKey } from "@/lib/anpr/analytics-engine";
import { WEEKDAYS } from "@/lib/anpr/crowd-engine";
import { useAuth } from "@/lib/anpr/auth-context";
import { tableOf, visitorTable } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import { ALL_LOCATIONS } from "@/lib/anpr/location-scope";
import type { BadgeDetails } from "@/lib/anpr/badge";
import { matchesGateSearch, plateKey } from "@/lib/anpr/registration";
import { useRegistrations } from "@/lib/anpr/registrations-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSettings } from "@/lib/anpr/settings-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import { rulesOf } from "@/lib/anpr/site-rules";
import {
  approvalState,
  approveVisit,
  equipmentInside,
  equipmentOut,
  mayApprove,
  needsApproval,
  whereInside,
} from "@/lib/anpr/visit-extra";
import {
  checkOutVisitor,
  denyVisitor,
  isOverstaying,
  stayEnds,
  KYC_LABEL,
  markArrived,
  visitorWeekMatrix,
  type VisitorRecord,
  type VisitorResult,
  type VisitorStatus,
} from "@/lib/anpr/visitor-engine";
import {
  durationText,
  letVisitorIn,
  overstayMs,
  parkingText,
  STATE_LABEL,
  visitorCounts,
  visitorGroups,
  visitMs,
  visitState,
  waitingMs,
} from "@/lib/anpr/visit-tracking";
import { BadgeDialog } from "./badge-dialog";
import { BadgeScanner } from "./badge-scanner";
import { CheckOutDialog } from "./check-out-dialog";
import { GatePassList } from "./gate-pass-list";
import { HeatmapGrid } from "./heatmap-grid";
import {
  EmptyState,
  ErrorBanner,
  KpiCard,
  opsPanel,
  opsSelect,
  opsTime,
  PageHeader,
  type StatItem,
} from "./ops-ui";
import { ReasonDialog } from "./reason-dialog";
import { VisitorQrButton } from "./registration-links";
import { VisitCalendar } from "./visit-calendar";
import { VisitDetailsDialog } from "./visit-details-dialog";
import { VisitorAnalyticsCharts } from "./visitor-analytics-charts";
import { VisitorTable } from "./visitor-table";

type Filter = "all" | "overstaying" | "approval" | "waiting" | VisitorStatus;
type DateRangeFilter = "all" | "today" | "7d" | "30d";

const FILTERS: Record<Filter, string> = {
  all: "All",
  overstaying: "Overstaying",
  approval: "Needs approval",
  expected: "Expected",
  waiting: "Waiting",
  inside: "Inside",
  left: "Left",
  denied: "Denied",
};
const VIEWS = { list: "List", table: "Table", calendar: "Calendar" } as const;
const PAGE = 25;
const DAY_MS = 86_400_000;

const STATUS_PILL_STYLE: Record<string, { badge: string; dot: string }> = {
  inside: {
    badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  overstaying: {
    badge: "border-red-500/40 bg-red-500/12 text-red-700 dark:text-red-300",
    dot: "bg-red-600",
  },
  expected: {
    badge: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
    dot: "bg-blue-500",
  },
  waiting: {
    badge: "border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  left: {
    badge: "border-border bg-muted/70 text-muted-foreground",
    dot: "bg-slate-400",
  },
  missed: {
    badge: "border-border bg-muted/70 text-muted-foreground",
    dot: "bg-slate-400",
  },
  denied: {
    badge: "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    dot: "bg-rose-600",
  },
};

const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0]![0] ?? ""}${parts[1]!.slice(0, 2)}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
};

export function VisitorsTab({
  searchTerm,
  onOpenKyc,
  onOpenSafety,
}: {
  searchTerm: string;
  onOpenKyc: () => void;
  onOpenSafety?: () => void;
}) {
  const { visitors: all, changeVisitor, loadError, reload: reloadOps } = useSiteOps();
  const { events, permits, log } = useSiteSafety();
  const { facilities, selectedFacility, selectFacility } = useFacilities();
  const { blacklist, visits } = useRegistry();
  const { config } = useSettings();
  const { currentUser, hasPermission, hasRole } = useAuth();
  const canSeeContact = hasPermission("registry:manage");
  const isSupervisor = hasRole(["admin", "security_supervisor"]);
  const timeZone = config.timezone || "Asia/Kolkata";
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [view, setView] = useState<keyof typeof VIEWS>("list");
  const [host, setHost] = useState("");
  const [department, setDepartment] = useState("");
  const [visitorType, setVisitorType] = useState("");
  const [dateRange, setDateRange] = useState<DateRangeFilter>("all");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const [denying, setDenying] = useState<VisitorRecord | null>(null);
  const [leaving, setLeaving] = useState<VisitorRecord | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [badge, setBadge] = useState<BadgeDetails | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  const scopedFacilities = selectedFacility ? [selectedFacility] : facilities;
  const visitors = useMemo(
    () => (selectedFacility ? all.filter((v) => v.facilityId === selectedFacility.id) : all),
    [all, selectedFacility],
  );
  const effectiveNow = Math.max(now, Date.now());
  const counts = visitorCounts(visitors, timeZone, new Date(effectiveNow), scopedFacilities);
  const where = useMemo(() => whereInside(visitors, events), [visitors, events]);
  const isWaitingForAnswer = (v: VisitorRecord) =>
    needsApproval(v) && !(v.leaveAt && Date.parse(v.leaveAt) < effectiveNow);

  const asksGender = useMemo(
    () =>
      scopedFacilities.some((f) => rulesOf(f).form.gender) ||
      visitors.some((v) => Boolean(v.extra?.gender)),
    [scopedFacilities, visitors],
  );
  const insideVisitors = visitors.filter((v) => v.status === "inside");
  const femaleInside = insideVisitors.filter((v) => v.extra?.gender === "Female").length;
  const maleInside = insideVisitors.filter((v) => v.extra?.gender === "Male").length;
  const femaleTotal = visitors.filter((v) => v.extra?.gender === "Female").length;
  const maleTotal = visitors.filter((v) => v.extra?.gender === "Male").length;

  const overstayingVisitors = useMemo(
    () =>
      insideVisitors
        .filter((v) => isOverstaying(v, effectiveNow))
        .sort((a, b) => stayEnds(a) - stayEnds(b)),
    [insideVisitors, effectiveNow],
  );
  const approvalWaitingCount = useMemo(() => visitors.filter(needsApproval).length, [visitors]);

  const totalParkingPlaces = scopedFacilities.reduce((s, f) => s + (f.visitorParking ?? 0), 0);
  const parkingPct =
    totalParkingPlaces > 0 ? Math.round((counts.parked / totalParkingPlaces) * 100) : 0;

  const hosts = [...new Set(visitors.map((v) => v.host).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  const departments = [
    ...new Set(visitors.map((v) => v.extra?.department).filter((d): d is string => Boolean(d))),
  ].sort((a, b) => a.localeCompare(b));
  const visitorTypes = [
    ...new Set(
      visitors
        .map((v) => v.visitorType || (v.extra?.category === "contractor" ? "Contractor" : ""))
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b));

  const isHost = (v: VisitorRecord) => !host || v.host === host;
  const isDept = (v: VisitorRecord) => !department || v.extra?.department === department;
  const isType = (v: VisitorRecord) =>
    !visitorType ||
    (v.visitorType || (v.extra?.category === "contractor" ? "Contractor" : "")) === visitorType;
  const inDateRange = (v: VisitorRecord) => {
    if (dateRange === "all") return true;
    const ts = Date.parse(v.checkInAt ?? v.expectedAt);
    if (Number.isNaN(ts)) return true;
    if (dateRange === "today") {
      return v.status === "inside" || Math.abs(effectiveNow - ts) <= DAY_MS;
    }
    const windowDays = dateRange === "7d" ? 7 : 30;
    return effectiveNow - ts <= windowDays * DAY_MS;
  };

  const week = useMemo(() => visitorWeekMatrix(visitors, timeZone), [visitors, timeZone]);
  const { registrations, isSample, reload } = useRegistrations();
  const [find, setFind] = useState("");
  const needle = (find || searchTerm).trim().toLowerCase();
  const matches = registrations.filter(
    (r) =>
      matchesGateSearch(r, needle) && (!selectedFacility || r.facility_id === selectedFacility.id),
  );
  const matchedVisits = new Set(matches.map((r) => r.id));
  const matchedPhones = new Set(matches.map((r) => r.phone));
  const insidePhones = new Set(all.filter((v) => v.status === "inside").map((v) => v.phone));
  const passes = matches.filter((r) => r.person_type !== "visitor" && !insidePhones.has(r.phone));

  const filteredBase = useMemo(
    () => visitors.filter(isHost).filter(isDept).filter(isType).filter(inDateRange),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visitors, host, department, visitorType, dateRange, effectiveNow],
  );

  const filterCounts: Record<Filter, number> = {
    all: filteredBase.length,
    overstaying: filteredBase.filter((v) => isOverstaying(v, effectiveNow)).length,
    approval: filteredBase.filter(needsApproval).length,
    expected: filteredBase.filter((v) => v.status === "expected").length,
    waiting: filteredBase.filter((v) => v.status === "expected" && Boolean(v.arrivedAt)).length,
    inside: filteredBase.filter((v) => v.status === "inside").length,
    left: filteredBase.filter((v) => v.status === "left").length,
    denied: filteredBase.filter((v) => v.status === "denied").length,
  };

  const rows = filteredBase
    .filter(
      (v) =>
        filter === "all" ||
        (filter === "overstaying"
          ? isOverstaying(v, effectiveNow)
          : filter === "waiting"
            ? v.status === "expected" && Boolean(v.arrivedAt)
            : filter === "approval"
              ? needsApproval(v)
              : v.status === filter),
    )
    .filter(
      (v) =>
        !needle ||
        matchedVisits.has(v.id) ||
        v.id.toLowerCase() === needle ||
        (v.status === "inside" && matchedPhones.has(v.phone)) ||
        [v.name, v.phone, v.company, v.host, v.vehicleNumber, v.extra?.department ?? ""].some((t) =>
          t.toLowerCase().includes(needle),
        ) ||
        (plateKey(needle).length >= 3 && plateKey(v.vehicleNumber).includes(plateKey(needle))),
    )
    .sort(
      (a, b) =>
        // Visits that wait for an answer come first, until their time is over.
        Number(isWaitingForAnswer(b)) - Number(isWaitingForAnswer(a)) ||
        (b.checkInAt ?? b.expectedAt).localeCompare(a.checkInAt ?? a.expectedAt),
    );

  const hasActiveFilters = Boolean(
    filter !== "all" || host || department || visitorType || dateRange !== "all" || find,
  );
  const resetFilters = () => {
    setFilter("all");
    setHost("");
    setDepartment("");
    setVisitorType("");
    setDateRange("all");
    setFind("");
  };

  const letIn = (v: VisitorRecord): VisitorResult =>
    letVisitorIn(v, { facilities, visitors: all, permits, blacklist });

  const report = async (saving: Promise<string | null>, done: string) => {
    const error = await saving;
    if (error) toast.error(error);
    else toast.success(done);
    return !error;
  };

  const approve = async (v: VisitorRecord) => {
    const who = { name: currentUser?.fullName ?? "Staff", isSupervisor };
    const saved = await report(
      changeVisitor(v.id, (x) => approveVisit(x, who)),
      isSupervisor ? `${v.name} approved` : `Host's approval of ${v.name} saved`,
    );
    if (saved) log("VISIT_APPROVAL", "VISIT", v.id, `${v.name} approved`);
  };

  const triggerCheckOut = (v: VisitorRecord) => {
    if (equipmentInside(v).length > 0) setLeaving(v);
    else
      void report(
        changeVisitor(v.id, (x) => checkOutVisitor(x)),
        `${v.name} checked out`,
      );
  };

  const showBadge = (v: VisitorRecord) =>
    setBadge({
      type: v.visitorType ?? "Visitor",
      name: v.name,
      pass: registrations.find((r) => r.id === v.id)?.pass_number ?? "",
      lines: [
        v.company,
        `Meeting ${v.host}`,
        facilities.find((f) => f.id === v.facilityId)?.name ?? "",
        v.extra?.department ? `Department ${v.extra.department}` : "",
        v.extra?.zones?.length ? `Areas: ${v.extra.zones.map((z) => z.name).join(", ")}` : "",
        v.vehicleNumber,
        v.leaveAt
          ? `Valid until ${opsTime(new Date(v.checkInAt ? stayEnds(v) : v.leaveAt).toISOString())}`
          : `Valid ${opsTime(v.checkInAt ?? v.expectedAt).split(",")[0]}`,
        v.demo ? "SAMPLE" : "",
      ].filter(Boolean),
      code: v.id,
    });

  /** Where the gate cameras last saw this visitor's vehicle. */
  function vehicleSeen(v: VisitorRecord): string | null {
    const plate = normalizePlateKey(v.vehicleNumber);
    if (!plate) return null;
    const visit = visits.find((x) => normalizePlateKey(x.plateNumber) === plate);
    return visit
      ? `vehicle at ${visit.exitCameraName ?? visit.entryCameraName}, ${opsTime(visit.exitTimestamp ?? visit.entryTimestamp)}`
      : "vehicle not seen by a camera";
  }

  // 4 Intelligence Groups (business-purpose hierarchy)
  const groups = visitorGroups(visitors, timeZone, new Date(effectiveNow));
  const nameOfSite = (id: string) => facilities.find((f) => f.id === id)?.name ?? "";
  const parkingTable = () =>
    tableOf(
      scopedFacilities.filter((f) => f.visitorParking),
      [
        ["Site", (f) => f.name],
        ["Visitor places", (f) => f.visitorParking],
        ["Used", (f) => groups.parked.filter((v) => v.facilityId === f.id).length],
        [
          "Free",
          (f) =>
            Math.max(
              0,
              (f.visitorParking ?? 0) - groups.parked.filter((v) => v.facilityId === f.id).length,
            ),
        ],
      ],
    );
  const kpiGroups: Array<{ title: string; subtitle: string; items: StatItem[] }> = [
    {
      title: "Visitor Intelligence",
      subtitle: "Arrivals & pre-registrations",
      items: [
        {
          label: "Total",
          details: () => visitorTable(groups.today, nameOfSite),
          value: counts.today,
          note: "today",
          icon: Users,
          tone: "navy",
        },
        {
          label: "Expected",
          details: () => visitorTable(groups.expected, nameOfSite),
          value: counts.expected,
          note: "today",
          icon: CalendarClock,
          tone: "info",
          onClick: () => setFilter("expected"),
        },
        {
          label: "Pre-registered",
          details: () => visitorTable(groups.preRegistered, nameOfSite),
          value: counts.preRegistered,
          note: "online, still to come",
          icon: ClipboardCheck,
          tone: "info",
        },
        {
          label: "Scheduled",
          details: () => visitorTable(groups.scheduled, nameOfSite),
          value: counts.scheduled,
          note: "later days",
          icon: CalendarDays,
          tone: "default",
        },
        {
          label: "Waiting",
          details: () => visitorTable(groups.waiting, nameOfSite),
          value: counts.waiting,
          note: "at the gate",
          icon: Clock,
          tone: counts.waiting > 0 ? "warning" : "default",
          onClick: () => setFilter("waiting"),
        },
      ],
    },
    {
      title: "Occupancy Intelligence",
      subtitle: "Live on-site presence",
      items: [
        {
          label: "Inside",
          details: () => visitorTable(groups.inside, nameOfSite),
          value: counts.inside,
          note: "live occupancy",
          icon: UserCheck,
          tone: "success",
          onClick: () => setFilter("inside"),
        },
        ...(asksGender
          ? [
              {
                label: "Female",
                details: () =>
                  visitorTable(
                    visitors.filter((v) => v.extra?.gender === "Female"),
                    nameOfSite,
                  ),
                value: femaleInside,
                note: `inside · ${femaleTotal} total`,
                icon: UserRound,
                tone: "info" as const,
              },
              {
                label: "Male",
                details: () =>
                  visitorTable(
                    visitors.filter((v) => v.extra?.gender === "Male"),
                    nameOfSite,
                  ),
                value: maleInside,
                note: `inside · ${maleTotal} total`,
                icon: UserRound,
                tone: "navy" as const,
              },
            ]
          : []),
        {
          label: "Overnight",
          details: () => visitorTable(groups.overnight, nameOfSite),
          value: counts.overnight,
          note: "inside since earlier day",
          icon: Moon,
          tone: counts.overnight > 0 ? "warning" : "default",
        },
      ],
    },
    {
      title: "Safety Intelligence",
      subtitle: "Overstays & gate movement",
      items: [
        {
          label: "Overstaying",
          details: () => visitorTable(groups.overstaying, nameOfSite),
          value: counts.overstaying,
          note: counts.overstaying > 0 ? "requires attention" : "all on schedule",
          alert: counts.overstaying > 0,
          icon: AlertTriangle,
          tone: counts.overstaying > 0 ? "critical" : "success",
          onClick: () => setFilter("overstaying"),
        },
        {
          label: "Denied",
          details: () => visitorTable(groups.denied, nameOfSite),
          value: counts.denied,
          note: "today",
          alert: counts.denied > 0,
          icon: ShieldX,
          tone: counts.denied > 0 ? "critical" : "default",
          onClick: () => setFilter("denied"),
        },
        {
          label: "Checked in",
          details: () => visitorTable(groups.checkedInToday, nameOfSite),
          value: counts.checkedInToday,
          note: "today",
          icon: LogIn,
          tone: "navy",
        },
        {
          label: "Checked out",
          details: () => visitorTable(groups.checkedOutToday, nameOfSite),
          value: counts.checkedOutToday,
          note: "today",
          icon: LogOut,
          tone: "success",
          onClick: () => setFilter("left"),
        },
      ],
    },
    {
      title: "Vehicle Intelligence",
      subtitle: "Visitor vehicles & parking",
      items: [
        {
          label: "With vehicles",
          details: () => visitorTable(groups.withVehicles, nameOfSite),
          value: counts.withVehicles,
          note: "inside now",
          icon: Car,
          tone: "navy",
        },
        {
          label: "Parking used",
          details: () => visitorTable(groups.parked, nameOfSite),
          value: counts.parked,
          note: "occupied slots",
          icon: ParkingSquare,
          tone: "info",
        },
        {
          label: "Parking free",
          details: parkingTable,
          value: counts.parkingFree,
          note: "available slots",
          icon: ParkingCircle,
          tone: "success",
        },
        {
          label: "Parking utilization",
          details: parkingTable,
          value: `${parkingPct}%`,
          note:
            totalParkingPlaces > 0
              ? `${counts.parked} of ${totalParkingPlaces} used`
              : "no cap set",
          icon: Gauge,
          tone: parkingPct >= 85 ? "critical" : parkingPct >= 60 ? "warning" : "navy",
        },
      ],
    },
  ];

  return (
    <div className="space-y-4" aria-label="Visitor Tracking">
      <PageHeader
        title="Visitor Tracking"
        description="Live occupancy, safety monitoring, and gate operations."
        badge={
          overstayingVisitors.length > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/12 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:text-red-300">
              <span className="size-1.5 rounded-full bg-red-600" aria-hidden="true" />
              {overstayingVisitors.length} Overstay Alert
              {overstayingVisitors.length === 1 ? "" : "s"}
            </span>
          ) : undefined
        }
        action={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 gap-1.5"
              onClick={() => setIsScanning(true)}
            >
              <QrCode className="size-4" aria-hidden="true" />
              Scan badge
            </Button>
            {!isSample && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 gap-1.5"
                onClick={() => void reload()}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                Refresh
              </Button>
            )}
            <VisitorQrButton />
          </>
        }
      />

      {/* Demo banner only appears if local demo mode is active; toggled under System & Tools */}
      {loadError && <ErrorBanner message={loadError} onRetry={() => void reloadOps()} />}

      {/* 4 Grouped Intelligence Sections */}
      <section aria-label="Visitor figures" className="grid gap-3.5 xl:grid-cols-2">
        {kpiGroups.map((group) => (
          <div
            key={group.title}
            className="rounded-xl border border-border/80 bg-card/70 p-3.5 shadow-[0_1px_2px_rgba(23,32,51,0.04)]"
          >
            <div className="mb-2.5 flex items-baseline justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-primary">
                {group.title}
              </h2>
              <span className="text-[11px] text-muted-foreground">{group.subtitle}</span>
            </div>
            <div
              className={`grid gap-2.5 ${
                group.items.length >= 5
                  ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
                  : group.items.length === 4
                    ? "grid-cols-2 sm:grid-cols-4"
                    : "grid-cols-2 sm:grid-cols-3"
              }`}
            >
              {group.items.map((stat) => (
                <KpiCard key={stat.label} stat={stat} compact />
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* Dedicated Safety & Overstay Alerts Panel + Parking Utilization Summary */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <section
          aria-label="Safety and overstay alerts"
          className={`rounded-xl border p-4 shadow-[0_1px_3px_rgba(23,32,51,0.05)] ${
            overstayingVisitors.length > 0 || counts.denied > 0
              ? "border-red-500/40 bg-red-500/[0.04] dark:bg-red-500/[0.07]"
              : "border-emerald-500/30 bg-emerald-500/[0.04]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {overstayingVisitors.length > 0 ? (
                <ShieldAlert className="size-4 text-red-600 dark:text-red-400" aria-hidden="true" />
              ) : (
                <CheckCircle2
                  className="size-4 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
              )}
              <h2 className="text-sm font-semibold text-foreground">
                Safety &amp; Overstay Alerts
              </h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  overstayingVisitors.length > 0
                    ? "bg-red-500/15 text-red-700 dark:text-red-300"
                    : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {overstayingVisitors.length > 0
                  ? `${overstayingVisitors.length} Active`
                  : "All Clear"}
              </span>
              {approvalWaitingCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilter("approval")}
                  className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/25 dark:text-amber-300"
                >
                  {approvalWaitingCount} Pending approval
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {overstayingVisitors.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 border-red-500/40 text-xs text-red-700 hover:bg-red-500/10 dark:text-red-300"
                  onClick={() => setFilter("overstaying")}
                >
                  Filter list
                </Button>
              )}
              {onOpenSafety && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs"
                  onClick={onOpenSafety}
                >
                  Open Safety Console
                </Button>
              )}
            </div>
          </div>

          {overstayingVisitors.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              No visitors have exceeded their approved stay duration. All active visits are within
              schedule.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-red-500/15">
              {overstayingVisitors.slice(0, 4).map((v) => {
                const overdue = overstayMs(v, effectiveNow);
                const area = where.get(v.id)?.zoneName;
                const site = facilities.find((f) => f.id === v.facilityId)?.name;
                return (
                  <li
                    key={v.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                        <span>{v.name}</span>
                        {v.extra?.gender && (
                          <span className="rounded bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {v.extra.gender}
                          </span>
                        )}
                        <span className="text-xs font-semibold text-red-600 dark:text-red-400">
                          +{durationText(overdue)} over
                        </span>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[site, area && `Area: ${area}`, `Host: ${v.host}`, v.vehicleNumber]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      className="h-7 px-3 text-xs"
                      onClick={() => setOpenId(v.id)}
                    >
                      Review
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          aria-label="Parking utilization summary"
          className="flex flex-col justify-between rounded-xl border border-border/80 bg-card p-4 shadow-[0_1px_3px_rgba(23,32,51,0.05)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Parking Utilization</h2>
              <p className="text-xs text-muted-foreground">
                {selectedFacility ? selectedFacility.name : "Across all active sites"}
              </p>
            </div>
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ParkingSquare className="size-4" aria-hidden="true" />
            </span>
          </div>
          <div className="my-3">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-2xl font-bold tabular-nums text-foreground">
                {counts.parked}{" "}
                <span className="text-sm font-medium text-muted-foreground">
                  / {totalParkingPlaces}
                </span>
              </p>
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums">
                {parkingPct}% occupied
              </span>
            </div>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full transition-all ${
                  parkingPct >= 85 ? "bg-red-600" : parkingPct >= 60 ? "bg-amber-500" : "bg-primary"
                }`}
                style={{
                  width: `${Math.min(100, Math.max(counts.parked > 0 ? 4 : 0, parkingPct))}%`,
                }}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              <strong className="text-foreground">{counts.parkingFree}</strong> parking spaces
              available
            </span>
            <span>
              <strong className="text-foreground">{counts.withVehicles}</strong> visitor vehicles
              inside
            </span>
          </div>
        </section>
      </div>

      {/* 8 Real-Data Analytical Charts */}
      <VisitorAnalyticsCharts
        visitors={filteredBase}
        facilities={scopedFacilities}
        timeZone={timeZone}
        now={effectiveNow}
      />

      {/* Gate Quick Lookup + Live Visitor Activity Table / List / Calendar */}
      <section aria-label="Visitor list" className={`${opsPanel} space-y-3.5`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">Live Visitor Activity</h2>
            <p className="text-xs text-muted-foreground">
              Showing {rows.length} of {visitors.length} visitor record
              {visitors.length === 1 ? "" : "s"}. Click any visitor to open their 360° drawer.
            </p>
          </div>
          <div
            role="group"
            aria-label="Show as"
            className="inline-flex gap-1 rounded-lg border border-border bg-ops-panel p-0.5"
          >
            {(Object.keys(VIEWS) as Array<keyof typeof VIEWS>).map((id) => (
              <Button
                key={id}
                type="button"
                size="sm"
                className="h-7 rounded-md px-2.5 text-xs"
                variant={id === view ? "default" : "ghost"}
                aria-pressed={id === view}
                onClick={() => setView(id)}
              >
                {VIEWS[id]}
              </Button>
            ))}
          </div>
        </div>

        {/* Search & Multi-Faceted Enterprise Filter Bar */}
        <div className="space-y-2.5 rounded-xl border border-border/70 bg-ops-panel/70 p-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
            <div className="sm:col-span-2">
              <Label
                htmlFor="gate-find"
                className="mb-1 block text-[11px] font-medium text-muted-foreground"
              >
                Vehicle or pass number
              </Label>
              <Input
                id="gate-find"
                type="search"
                className="h-9 bg-card text-sm"
                placeholder="Search name, pass (GW-...), or plate (TN 01...)"
                autoComplete="off"
                value={find}
                onChange={(e) => setFind(e.target.value)}
              />
            </div>

            {facilities.length > 1 && (
              <div>
                <Label
                  htmlFor="filter-site"
                  className="mb-1 block text-[11px] font-medium text-muted-foreground"
                >
                  Site
                </Label>
                <select
                  id="filter-site"
                  aria-label="Filter by site"
                  className={`${opsSelect} bg-card`}
                  value={selectedFacility?.id ?? ALL_LOCATIONS}
                  onChange={(e) => selectFacility(e.target.value)}
                >
                  <option value={ALL_LOCATIONS}>All sites</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <Label
                htmlFor="filter-dept"
                className="mb-1 block text-[11px] font-medium text-muted-foreground"
              >
                Department
              </Label>
              <select
                id="filter-dept"
                aria-label="Department"
                className={`${opsSelect} bg-card`}
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </div>

            <div>
              <Label
                htmlFor="filter-host"
                className="mb-1 block text-[11px] font-medium text-muted-foreground"
              >
                Host
              </Label>
              <select
                id="filter-host"
                aria-label="Meeting"
                className={`${opsSelect} bg-card`}
                value={host}
                onChange={(e) => setHost(e.target.value)}
              >
                <option value="">Meeting anyone</option>
                {hosts.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              <div>
                <Label
                  htmlFor="filter-type"
                  className="mb-1 block text-[11px] font-medium text-muted-foreground"
                >
                  Visitor type
                </Label>
                <select
                  id="filter-type"
                  aria-label="Visitor type"
                  className={`${opsSelect} bg-card`}
                  value={visitorType}
                  onChange={(e) => setVisitorType(e.target.value)}
                >
                  <option value="">All types</option>
                  {visitorTypes.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div
              className={`flex-wrap items-center gap-1.5 ${view === "calendar" ? "hidden" : "flex"}`}
              role="group"
              aria-label="Filter by status"
            >
              <FilterIcon className="mr-0.5 size-3.5 text-muted-foreground" aria-hidden="true" />
              {(Object.keys(FILTERS) as Filter[]).map((f) => {
                const count = filterCounts[f];
                const isOver = f === "overstaying" && count > 0;
                return (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                    className={`inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors ${
                      filter === f
                        ? isOver
                          ? "border-red-600 bg-red-600 text-white"
                          : "border-primary bg-primary text-primary-foreground"
                        : isOver
                          ? "border-red-500/40 bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:text-red-300"
                          : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    <span>{FILTERS[f]}</span>
                    <span
                      className={`rounded-full px-1.5 text-[10px] tabular-nums ${
                        filter === f ? "bg-white/20" : "bg-muted text-foreground"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Date range"
                className="h-7 rounded-lg border border-input bg-card px-2 text-xs text-foreground"
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
              >
                <option value="all">All dates</option>
                <option value="today">Today</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                  onClick={resetFilters}
                >
                  <RotateCcw className="size-3" aria-hidden="true" />
                  Reset
                </Button>
              )}
            </div>
          </div>
        </div>

        {passes.length > 0 && <GatePassList found={passes} />}

        {view === "calendar" ? (
          <VisitCalendar
            visitors={filteredBase}
            timeZone={timeZone}
            now={effectiveNow}
            onOpen={(v) => {
              setFilter("all");
              setFind(v.id);
              setView("list");
            }}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={UserRound}
            title={
              visitors.length > 0
                ? "No visitor matches your filters"
                : facilities.length === 0
                  ? "Add a location first"
                  : "No visitors yet"
            }
            description={
              visitors.length > 0
                ? "Try clearing filters or selecting another site."
                : "Visitors appear here immediately once they register using your site link or QR code."
            }
            action={
              hasActiveFilters ? (
                <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
                  Reset filters
                </Button>
              ) : undefined
            }
          />
        ) : view === "table" ? (
          <VisitorTable
            rows={rows.slice(0, limit)}
            now={effectiveNow}
            siteName={(v) => facilities.find((f) => f.id === v.facilityId)?.name ?? ""}
            areaOf={(v) => where.get(v.id)?.zoneName ?? ""}
            passOf={(v) => registrations.find((r) => r.id === v.id)?.pass_number ?? ""}
            contactOf={(v) =>
              canSeeContact
                ? [v.phone, registrations.find((r) => r.id === v.id)?.email]
                    .filter(Boolean)
                    .join(", ")
                : `••••••${v.phone.slice(-4)}`
            }
            onOpenDetails={(v) => setOpenId(v.id)}
            mayApprove={(v) => mayApprove(v, isSupervisor)}
            onApprove={(v) => void approve(v)}
            onDeny={setDenying}
            onCheckIn={(v) =>
              void report(
                changeVisitor(v.id, (x) => letIn(x)),
                `${v.name} checked in`,
              )
            }
            onCheckOut={triggerCheckOut}
          />
        ) : (
          <ul className="divide-y divide-border">
            {rows.slice(0, limit).map((v) => {
              const seen = vehicleSeen(v);
              const state = visitState(v, effectiveNow);
              const parking = parkingText(v);
              const online = registrations.find((r) => r.id === v.id);
              const areaName = where.get(v.id)?.zoneName;
              const overdue = state === "overstaying" ? overstayMs(v, effectiveNow) : null;
              const stay = visitMs(v, effectiveNow);
              const pill = STATUS_PILL_STYLE[state] ?? STATUS_PILL_STYLE["left"]!;
              const canAnswer = mayApprove(v, isSupervisor);
              return (
                <li
                  key={v.id}
                  className={`grid gap-3 py-3 text-sm transition-colors md:grid-cols-[minmax(0,1.45fr)_minmax(0,1.35fr)_minmax(0,1fr)_16.5rem] md:items-center ${
                    state === "overstaying" ? "bg-red-500/[0.025] -mx-2 px-2 rounded-lg" : ""
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        state === "overstaying"
                          ? "bg-red-500/15 text-red-700 dark:text-red-300"
                          : "bg-primary/10 text-primary"
                      }`}
                      aria-hidden="true"
                    >
                      {initialsOf(v.name)}
                    </span>
                    <div className="min-w-0">
                      {/* Keep visitor name as firstChild of the first <p> for gate desk accessibility & tests */}
                      <p className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                        {canAnswer ? (
                          <button
                            type="button"
                            aria-label={`Details of ${v.name}`}
                            className="rounded-sm text-left underline-offset-4 hover:underline"
                            onClick={() => setOpenId(v.id)}
                          >
                            {v.name}
                          </button>
                        ) : (
                          v.name
                        )}
                        {v.extra?.gender && (
                          <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
                            {v.extra.gender}
                          </span>
                        )}
                        {v.demo && (
                          <span className="text-xs font-normal text-muted-foreground">Demo</span>
                        )}
                        {v.registeredOnline && (
                          <span className="text-xs font-normal text-muted-foreground">
                            Registered online
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[
                          online?.pass_number,
                          v.extra?.department,
                          v.visitorType,
                          v.company,
                          `••••••${v.phone.slice(-4)}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-foreground">
                      {v.purpose}, meeting <span className="font-medium">{v.host}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        !selectedFacility && facilities.find((f) => f.id === v.facilityId)?.name,
                        areaName && `Area: ${areaName}`,
                        v.vehicleNumber,
                        seen,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {(parking || online?.id_type) && (
                      <p className="break-words text-xs text-muted-foreground">
                        {[
                          parking,
                          online?.id_type && `Bringing ${online.id_type}`,
                          canSeeContact && online?.email,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${pill.badge}`}
                    >
                      <span className={`size-1.5 rounded-full ${pill.dot}`} aria-hidden="true" />
                      {STATE_LABEL[state]}
                      {overdue ? ` (+${durationText(overdue)})` : ""}
                    </span>
                    <p className="text-xs text-muted-foreground">
                      {v.status === "denied"
                        ? v.deniedReason
                        : v.checkInAt
                          ? `in ${opsTime(v.checkInAt)}${v.checkOutAt ? `, out ${opsTime(v.checkOutAt)}` : stay !== null ? ` · ${durationText(stay)}` : ""}`
                          : `due ${opsTime(v.expectedAt)}`}
                    </p>
                    {state === "waiting" && (
                      <p className="text-xs text-muted-foreground">
                        waiting {durationText(waitingMs(v, effectiveNow))}
                      </p>
                    )}
                    {v.leaveAt && (v.status === "expected" || v.status === "inside") && (
                      <p className="text-xs text-muted-foreground">
                        leaves by{" "}
                        {opsTime(new Date(v.checkInAt ? stayEnds(v) : v.leaveAt).toISOString())}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">ID: {KYC_LABEL[v.kyc.status]}</p>
                    {needsApproval(v) && (
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                        Needs approval
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5 md:justify-end">
                    {canAnswer && (
                      <>
                        <Button
                          type="button"
                          className="h-11 flex-1"
                          aria-label={`Approve ${v.name}`}
                          onClick={() => void approve(v)}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-11 flex-1"
                          aria-label={`Deny ${v.name}`}
                          onClick={() => setDenying(v)}
                        >
                          Deny
                        </Button>
                      </>
                    )}
                    {!canAnswer && v.status === "expected" && (
                      <>
                        {!v.arrivedAt && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void report(
                                changeVisitor(v.id, (x) => markArrived(x)),
                                `${v.name} is waiting at the gate`,
                              )
                            }
                          >
                            Arrived
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            void report(
                              changeVisitor(v.id, (x) => letIn(x)),
                              `${v.name} checked in`,
                            )
                          }
                        >
                          Check in
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setDenying(v)}
                        >
                          Deny
                        </Button>
                      </>
                    )}
                    {v.status === "inside" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => triggerCheckOut(v)}
                      >
                        Check out
                      </Button>
                    )}
                    {!canAnswer && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Details of ${v.name}`}
                        onClick={() => setOpenId(v.id)}
                      >
                        Details
                      </Button>
                    )}
                    {(v.status === "inside" ||
                      (v.status === "expected" &&
                        ["not_needed", "approved"].includes(approvalState(v.extra)))) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Badge for ${v.name}`}
                        onClick={() => showBadge(v)}
                      >
                        Badge
                      </Button>
                    )}
                    {!canAnswer &&
                      (v.status === "expected" || v.status === "inside") &&
                      v.kyc.status !== "id_seen" && (
                        <Button type="button" size="sm" variant="ghost" onClick={onOpenKyc}>
                          Check ID
                        </Button>
                      )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {view !== "calendar" && rows.length > limit && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setLimit(limit + PAGE)}>
            Show more ({rows.length - limit})
          </Button>
        )}
      </section>

      {week.some((row) => row.some((n) => n > 0)) && (
        <section aria-label="Arrival heatmap" className={opsPanel}>
          <h2 className="text-base font-semibold">When visitors arrive</h2>
          <p className="mb-3 text-xs text-muted-foreground">Check-ins by weekday and hour.</p>
          <HeatmapGrid
            label="Visitor check-ins by weekday and hour"
            unit="check-ins"
            rows={WEEKDAYS.map((name, i) => ({ name, values: week[i]! }))}
          />
        </section>
      )}

      <VisitDetailsDialog visitorId={openId} onClose={() => setOpenId(null)} />
      <CheckOutDialog
        visitor={leaving}
        onClose={() => setLeaving(null)}
        onDone={async (v, answers) => {
          const missing = Object.values(answers).filter((a) => a === "missing").length;
          const saved = await report(
            changeVisitor(v.id, (x) => {
              const result = checkOutVisitor(x);
              return result.ok
                ? { ok: true, visitor: equipmentOut(result.visitor, answers) }
                : result;
            }),
            `${v.name} checked out`,
          );
          if (saved && missing > 0) {
            log(
              "EQUIPMENT_CHANGE",
              "VISIT",
              v.id,
              `${v.name} left with ${missing} item(s) missing`,
            );
          }
          return saved;
        }}
      />
      <BadgeDialog badge={badge} onClose={() => setBadge(null)} />
      {isScanning && (
        <BadgeScanner
          onClose={() => setIsScanning(false)}
          onFound={(code) => {
            setIsScanning(false);
            setFilter("all");
            setFind(code);
          }}
        />
      )}
      <ReasonDialog
        title="Deny entry"
        name={denying?.name}
        suggestion={denying && needsApproval(denying) ? "Not approved" : undefined}
        onClose={() => setDenying(null)}
        onSubmit={(reason) =>
          report(
            changeVisitor(denying!.id, (x) => denyVisitor(x, reason)),
            `${denying!.name} denied`,
          )
        }
      />
    </div>
  );
}
