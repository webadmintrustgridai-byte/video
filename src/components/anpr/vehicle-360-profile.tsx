// ============================================================================
// Enterprise Security Intelligence Platform — Phase 3 (HIGH PRIORITY)
// Dedicated Vehicle 360° Intelligence Profile, Chronological Movement History,
// Camera-Aware Monthly Presence Calendar & 12 Interactive Drill-Down Charts
// (Sections 13, 14, 15, 16)
// ============================================================================

import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Car,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Filter,
  History,
  MapPin,
  Search,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useANPR } from "@/lib/anpr/anpr-context";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { tableFromData, type DetailTable } from "@/lib/anpr/detail-table";
import { useMasterData } from "@/lib/anpr/master-data-context";
import { compactPlateKey } from "@/lib/anpr/master-data-engine";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSettings } from "@/lib/anpr/settings-context";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import {
  buildVehicleMonthlyCalendar,
  computeSummedDailyDwellByDate,
  computeVehicle360Profile,
  formatMinutesHuman,
  type MonitoringOutageWindow,
  type PresenceCalendarDayKind,
} from "@/lib/anpr/vehicle-intelligence-engine";
import { ChartHeading } from "./ops-details";
import { KpiCard, opsPanel, opsSelect, PageHeader } from "./ops-ui";

type SubTab = "overview" | "history" | "calendar" | "charts" | "attributes";

const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--border)",
  borderRadius: "0.5rem",
  color: "var(--popover-foreground)",
  fontSize: "11px",
};

const CALENDAR_KIND_META: Record<
  PresenceCalendarDayKind,
  { label: string; short: string; className: string }
> = {
  detected: {
    label: "Detected",
    short: "1x",
    className: "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  multiple_visits: {
    label: "Multiple Visits",
    short: "Mx",
    className: "border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
  overnight_stay: {
    label: "Overnight Stay",
    short: "OVN",
    className: "border-indigo-500/50 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
  },
  incomplete_record: {
    label: "Incomplete / Unresolved",
    short: "UNR",
    className: "border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  monitoring_unavailable: {
    label: "Monitoring Unavailable",
    short: "OFF",
    className:
      "border-slate-400/60 bg-slate-200/60 text-slate-700 dark:bg-slate-800/70 dark:text-slate-300",
  },
  not_detected: {
    label: "Not Detected",
    short: "—",
    className: "border-border/60 bg-background/60 text-muted-foreground",
  },
};

export function Vehicle360Profile({
  initialPlate,
  incidents = [],
  outageWindows = [],
  onInspectDetection,
}: {
  initialPlate?: string | null | undefined;
  incidents?: EnterpriseIncidentRecord[] | undefined;
  outageWindows?: MonitoringOutageWindow[] | undefined;
  onInspectDetection?: ((det: DetectionRecord) => void) | undefined;
}) {
  const { cameras, alerts: cameraAlerts } = useCameraPlatform();
  const { detections } = useANPR();
  const { vehicles, visits, blacklist, securityAlerts } = useRegistry();
  const { config } = useSettings();
  const { vehicleAssociations, vehiclePermissions, vehicleMetaByPlate } = useMasterData();

  const timeZone = config.timezone || "Asia/Kolkata";

  // Build searchable catalog of all known plates across registry, visits, and detections
  const knownPlates = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of vehicles) map.set(compactPlateKey(v.registrationNumber), v.registrationNumber);
    for (const v of visits) {
      const k = compactPlateKey(v.plateNumber);
      if (!map.has(k)) map.set(k, v.plateNumber);
    }
    for (const d of detections) {
      const k = compactPlateKey(d.plateNumber);
      if (!map.has(k)) map.set(k, d.plateNumber);
    }
    return [...map.values()].sort();
  }, [vehicles, visits, detections]);

  const [selectedPlate, setSelectedPlate] = useState<string>(
    () => initialPlate || knownPlates[0] || "",
  );
  const [searchInput, setSearchInput] = useState<string>(initialPlate || "");
  const [subTab, setSubTab] = useState<SubTab>("overview");
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);

  // Calendar month state
  const nowDate = new Date();
  const [calYear, setCalYear] = useState<number>(nowDate.getFullYear());
  const [calMonth, setCalMonth] = useState<number>(nowDate.getMonth());

  // Movement history filters + chart drill-down
  const [dateFilter, setDateFilter] = useState<string>("");
  const [locationFilter, setLocationFilter] = useState<string>("ALL");
  const [gateFilter, setGateFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [verifFilter, setVerifFilter] = useState<string>("ALL");
  const [drillNote, setDrillNote] = useState<string | null>(null);

  const effectivePlate = selectedPlate || initialPlate || knownPlates[0] || "";

  // Derive camera outage windows from offline camera alerts + passed outageWindows
  const combinedOutages = useMemo<MonitoringOutageWindow[]>(() => {
    const derived = cameraAlerts
      .filter((a) => a.eventType === "offline" || a.eventType === "error")
      .map((a) => ({
        cameraId: a.cameraId,
        startedAt: a.createdAt,
        endedAt: a.createdAt,
      }));
    return [...outageWindows, ...derived];
  }, [cameraAlerts, outageWindows]);

  const profile = useMemo(() => {
    if (!effectivePlate) return null;
    const key = compactPlateKey(effectivePlate);
    return computeVehicle360Profile({
      plateNumber: effectivePlate,
      vehicles,
      visits,
      detections,
      blacklist,
      alerts: securityAlerts,
      incidents,
      cameras,
      associations: vehicleAssociations,
      permissions: vehiclePermissions,
      vehicleMeta: vehicleMetaByPlate[key],
      rangeDays,
      timeZone,
    });
  }, [
    effectivePlate,
    vehicles,
    visits,
    detections,
    blacklist,
    securityAlerts,
    incidents,
    cameras,
    vehicleAssociations,
    vehiclePermissions,
    vehicleMetaByPlate,
    rangeDays,
    timeZone,
  ]);

  const calendarDays = useMemo(() => {
    if (!profile) return [];
    const plateVisits = visits.filter(
      (v) => compactPlateKey(v.normalizedPlate || v.plateNumber) === profile.normalizedKey,
    );
    const dailyDwell = computeSummedDailyDwellByDate(plateVisits, timeZone);
    const expectedWeekdays = profile.permissions.find(
      (p) => p.expectedScheduleDays && p.expectedScheduleDays.length > 0,
    )?.expectedScheduleDays;
    return buildVehicleMonthlyCalendar({
      year: calYear,
      monthIndex0: calMonth,
      movementRows: profile.movementHistory,
      dailyDwell,
      outageWindows: combinedOutages,
      expectedWeekdays,
      timeZone,
    });
  }, [profile, visits, timeZone, calYear, calMonth, combinedOutages]);

  const filteredHistory = useMemo(() => {
    if (!profile) return [];
    return profile.movementHistory.filter((r) => {
      if (dateFilter && r.date !== dateFilter) return false;
      if (locationFilter !== "ALL" && r.location !== locationFilter) return false;
      if (gateFilter !== "ALL" && r.entryGate !== gateFilter && r.exitGate !== gateFilter)
        return false;
      if (typeFilter !== "ALL" && r.vehicleType !== typeFilter) return false;
      if (categoryFilter !== "ALL" && r.category !== categoryFilter) return false;
      if (verifFilter !== "ALL" && r.verificationStatus !== verifFilter) return false;
      return true;
    });
  }, [profile, dateFilter, locationFilter, gateFilter, typeFilter, categoryFilter, verifFilter]);

  const plateDetections = useMemo(() => {
    if (!profile) return [];
    return detections.filter((d) => compactPlateKey(d.plateNumber) === profile.normalizedKey);
  }, [detections, profile]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    const key = compactPlateKey(q);
    const exact = knownPlates.find((p) => compactPlateKey(p) === key);
    const partial = knownPlates.find((p) => compactPlateKey(p).includes(key));
    setSelectedPlate(exact ?? partial ?? q.toUpperCase());
    clearDrillFilters();
  }

  function clearDrillFilters() {
    setDateFilter("");
    setLocationFilter("ALL");
    setGateFilter("ALL");
    setTypeFilter("ALL");
    setCategoryFilter("ALL");
    setVerifFilter("ALL");
    setDrillNote(null);
  }

  function drillToDate(date: string) {
    clearDrillFilters();
    setDateFilter(date);
    setDrillNote(`Filtered by date: ${date}`);
    setSubTab("history");
  }

  function drillToGate(gate: string) {
    clearDrillFilters();
    setGateFilter(gate);
    setDrillNote(`Filtered by gate: ${gate}`);
    setSubTab("history");
  }

  function drillToLocation(loc: string) {
    clearDrillFilters();
    setLocationFilter(loc);
    setDrillNote(`Filtered by location: ${loc}`);
    setSubTab("history");
  }

  const monthLabel = new Date(calYear, calMonth, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });

  const shiftMonth = (delta: number) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  return (
    <div className="space-y-5" aria-label="Vehicle 360 Intelligence Profile">
      <PageHeader
        title="Vehicle 360°"
        description="Every visit, the time inside and the alerts of one vehicle."
        action={
          <form onSubmit={handleSearchSubmit} className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                list="vehicle-360-plates"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search any plate (e.g. TN 09 CK 1482)"
                className="h-9 w-full pl-8 sm:w-64 font-mono text-xs uppercase"
              />
              <datalist id="vehicle-360-plates">
                {knownPlates.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
            <Button type="submit" size="sm" className="h-9">
              Open
            </Button>
          </form>
        }
      />

      {!profile ? (
        <div className={`${opsPanel} py-12 text-center text-sm text-muted-foreground`}>
          Enter or select any vehicle registration number above to inspect its 360° intelligence
          profile.
        </div>
      ) : (
        <>
          {/* Vehicle Identity Header + Date Range Comparison */}
          <section className={`${opsPanel} space-y-4`}>
            <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-mono text-2xl font-bold tracking-wider">
                    {profile.plateNumber}
                  </h2>
                  <Badge variant="default">{profile.vehicleClass}</Badge>
                  <Badge
                    variant="outline"
                    className={
                      profile.currentPresenceStatus === "Watchlisted"
                        ? "border-destructive text-destructive"
                        : profile.currentPresenceStatus === "Inside"
                          ? "border-emerald-500 text-emerald-700 dark:text-emerald-300"
                          : "border-border"
                    }
                  >
                    {profile.currentPresenceStatus}
                  </Badge>
                  <Badge variant="secondary">
                    {profile.registeredColor} {profile.registeredType}
                    {profile.make || profile.model
                      ? ` · ${profile.make} ${profile.model}`.trim()
                      : ""}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Associated:{" "}
                  <span className="font-medium text-foreground">
                    {profile.associatedPersonOrCompany}
                  </span>{" "}
                  · Last Confirmed:{" "}
                  <span className="font-medium text-foreground">
                    {profile.lastConfirmedLocation}
                  </span>{" "}
                  · Source: <span className="font-mono">{profile.registrationSource}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {([7, 30, 90] as const).map((d) => (
                  <Button
                    key={d}
                    type="button"
                    size="sm"
                    variant={rangeDays === d ? "default" : "outline"}
                    onClick={() => setRangeDays(d)}
                    className="h-8 text-xs"
                  >
                    Last {d}d
                  </Button>
                ))}
              </div>
            </div>

            {/* Required Vehicle 360 KPI Grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
              <KpiTile
                table={() => tableFromData(profile.movementHistory)}
                label="Total Visits"
                value={profile.totalVisits}
                note={`In ${profile.totalCheckIns} / Out ${profile.totalCheckOuts}`}
              />
              <KpiTile
                table={() => tableFromData(profile.movementHistory)}
                label="Today / 7d"
                value={`${profile.visitsToday} / ${profile.visitsLast7Days}`}
                note={`30d: ${profile.visitsLast30Days} · 90d: ${profile.visitsLast90Days}`}
              />
              <KpiTile
                table={() => tableFromData(profile.movementHistory)}
                label="Avg Daily Dwell"
                value={profile.avgDailyDwellFormatted}
                note={`Min ${profile.minDailyDwellFormatted} · Max ${profile.maxDailyDwellFormatted}`}
              />
              <KpiTile
                table={() => tableFromData(profile.movementHistory)}
                label="Total On Premises"
                value={profile.totalTimeOnPremisesFormatted}
                note="Summed valid intervals"
              />
              <KpiTile
                table={() => tableFromData(profile.movementHistory)}
                label={`${rangeDays}d Trend`}
                value={
                  profile.comparison.visitsDeltaPercent === null
                    ? `${profile.comparison.currentRangeVisits} visits`
                    : `${profile.comparison.visitsDeltaPercent >= 0 ? "+" : ""}${profile.comparison.visitsDeltaPercent}%`
                }
                note={`Prev ${rangeDays}d: ${profile.comparison.previousRangeVisits} visits`}
              />
              <KpiTile
                table={() => tableFromData(profile.movementHistory)}
                label="Alerts / Unresolved"
                value={`${profile.alerts.length} / ${profile.unresolvedCount}`}
                note={`${profile.incidents.length} linked incidents`}
                alert={profile.alerts.length > 0 || profile.unresolvedCount > 0}
              />
            </div>

            <div className="grid gap-2 border-t border-border/60 pt-3 text-xs sm:grid-cols-3">
              <div>
                <span className="text-muted-foreground">First Detected: </span>
                <span className="font-mono">
                  {profile.firstDetectedDate
                    ? new Date(profile.firstDetectedDate).toLocaleString("en-IN")
                    : "—"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Most Recent: </span>
                <span className="font-mono">
                  {profile.mostRecentDetection
                    ? new Date(profile.mostRecentDetection).toLocaleString("en-IN")
                    : "—"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Top Gates: </span>
                <span>
                  In: {profile.frequentEntryGates[0]?.gate ?? "—"} · Out:{" "}
                  {profile.frequentExitGates[0]?.gate ?? "—"}
                </span>
              </div>
            </div>
          </section>

          {/* Sub-Navigation */}
          <nav
            role="tablist"
            aria-label="Vehicle 360 Sections"
            className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-card p-1.5"
          >
            {(
              [
                ["overview", "Summary & Top Charts", TrendingUp],
                ["history", `Movement History (${profile.movementHistory.length})`, History],
                ["calendar", "Monthly Presence Calendar", Calendar],
                ["charts", "All 12 Graphical Analytics", BarChart3],
                ["attributes", `Attributes, Links & OCR (${plateDetections.length})`, ShieldAlert],
              ] as const
            ).map(([id, label, Icon]) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={subTab === id ? "default" : "ghost"}
                onClick={() => setSubTab(id)}
                className="gap-1.5 text-xs"
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {label}
              </Button>
            ))}
          </nav>

          {/* 1. OVERVIEW */}
          {subTab === "overview" && (
            <div className="grid gap-5 lg:grid-cols-2">
              <article className={`${opsPanel} space-y-3`}>
                <h3 className="text-sm font-semibold">
                  Daily Dwell Time (Summed Valid Intervals — Click Bar to Drill Down)
                </h3>
                <div className="h-60 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={profile.charts.dailyDwellTime}
                      onClick={(e) => {
                        const label = e?.activeLabel;
                        if (typeof label === "string" && label) drillToDate(label);
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} unit="h" />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Bar
                        dataKey="dwellHours"
                        name="Dwell (hrs)"
                        fill="#0ea5e9"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </article>

              <article className={`${opsPanel} space-y-3`}>
                <h3 className="text-sm font-semibold">
                  Gate Usage Distribution (Entry vs Exit — Click Gate to Drill Down)
                </h3>
                <div className="h-60 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={profile.charts.gateUsageDistribution}
                      onClick={(e) => {
                        const label = e?.activeLabel;
                        if (typeof label === "string" && label) drillToGate(label);
                      }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                      <XAxis dataKey="gate" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar dataKey="entries" name="Entries" fill="#10b981" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="exits" name="Exits" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </article>
            </div>
          )}

          {/* 2. COMPLETE MOVEMENT HISTORY (SECTION 14) */}
          {subTab === "history" && (
            <section className={`${opsPanel} space-y-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold">
                    Chronological Vehicle Movement History
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Incomplete records explicitly display Unresolved without fabricating timestamps.
                  </p>
                </div>
                {drillNote && (
                  <div className="flex items-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs">
                    <Filter className="size-3.5 text-primary" />
                    <span>{drillNote}</span>
                    <button
                      type="button"
                      onClick={clearDrillFilters}
                      className="font-semibold underline"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                <Input
                  type="date"
                  aria-label="Filter by date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="h-9 text-xs"
                />
                <select
                  aria-label="Filter by location"
                  className={`${opsSelect} h-9 text-xs`}
                  value={locationFilter}
                  onChange={(e) => setLocationFilter(e.target.value)}
                >
                  <option value="ALL">All Locations</option>
                  {profile.frequentLocations.map((l) => (
                    <option key={l.location} value={l.location}>
                      {l.location}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by gate"
                  className={`${opsSelect} h-9 text-xs`}
                  value={gateFilter}
                  onChange={(e) => setGateFilter(e.target.value)}
                >
                  <option value="ALL">All Gates</option>
                  {profile.charts.gateUsageDistribution.map((g) => (
                    <option key={g.gate} value={g.gate}>
                      {g.gate}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by vehicle type"
                  className={`${opsSelect} h-9 text-xs`}
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  <option value="ALL">All Vehicle Types</option>
                  {[...new Set(profile.movementHistory.map((m) => m.vehicleType))].map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by category"
                  className={`${opsSelect} h-9 text-xs`}
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  <option value="ALL">All Categories</option>
                  {[...new Set(profile.movementHistory.map((m) => m.category))].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by verification status"
                  className={`${opsSelect} h-9 text-xs`}
                  value={verifFilter}
                  onChange={(e) => setVerifFilter(e.target.value)}
                >
                  <option value="ALL">All Verifications</option>
                  <option value="auto_verified">Auto Verified</option>
                  <option value="manual_verified">Manual Verified</option>
                  <option value="manually_corrected">Manually Corrected</option>
                  <option value="unverified">Unverified</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-ops-panel/70 font-mono text-[10px] uppercase text-muted-foreground">
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Check-in</th>
                      <th className="px-3 py-2.5">Check-out</th>
                      <th className="px-3 py-2.5">Duration</th>
                      <th className="px-3 py-2.5">Entry Gate</th>
                      <th className="px-3 py-2.5">Exit Gate</th>
                      <th className="px-3 py-2.5">Location</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredHistory.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-muted-foreground">
                          No movement records match the current filters.
                        </td>
                      </tr>
                    ) : (
                      filteredHistory.map((r) => (
                        <tr key={r.id} className="hover:bg-ops-panel/40">
                          <td className="px-3 py-2.5 font-mono">{r.date}</td>
                          <td className="px-3 py-2.5 font-mono">
                            {r.checkIn
                              ? new Date(r.checkIn).toLocaleTimeString("en-IN", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5 font-mono">
                            {r.checkOut
                              ? new Date(r.checkOut).toLocaleTimeString("en-IN", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5 font-mono font-semibold">
                            {r.durationFormatted}
                          </td>
                          <td className="px-3 py-2.5">{r.entryGate}</td>
                          <td className="px-3 py-2.5">{r.exitGate}</td>
                          <td className="px-3 py-2.5">{r.location}</td>
                          <td className="px-3 py-2.5">
                            <Badge
                              variant="outline"
                              className={
                                r.status === "Unresolved"
                                  ? "border-amber-500 text-amber-700 dark:text-amber-300"
                                  : r.status === "Active"
                                    ? "border-emerald-500 text-emerald-700 dark:text-emerald-300"
                                    : ""
                              }
                            >
                              {r.status}
                              {r.isOvernight ? " · Overnight" : ""}
                            </Badge>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 3. MONTHLY PRESENCE CALENDAR (SECTION 15) */}
          {subTab === "calendar" && (
            <section className={`${opsPanel} space-y-4`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold">Monthly Vehicle Presence Calendar</h3>
                  <p className="text-xs text-muted-foreground">
                    Vehicle absence is never treated as employee absence. Camera outages are shown
                    as Monitoring Unavailable, never confirmed absence.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => shiftMonth(-1)}>
                    <ChevronLeft className="size-4" />
                  </Button>
                  <span className="min-w-36 text-center text-sm font-semibold">{monthLabel}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => shiftMonth(1)}>
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px]">
                {(Object.keys(CALENDAR_KIND_META) as PresenceCalendarDayKind[]).map((k) => (
                  <span
                    key={k}
                    className={`rounded border px-2 py-0.5 font-medium ${CALENDAR_KIND_META[k].className}`}
                  >
                    {CALENDAR_KIND_META[k].short} · {CALENDAR_KIND_META[k].label}
                  </span>
                ))}
                <span className="rounded border border-primary/50 px-2 py-0.5 font-medium text-primary">
                  EXP · Expected Schedule Day
                </span>
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center font-mono text-[10px] font-semibold text-muted-foreground">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {/* Leading blank cells to align day 1 to weekday */}
                {calendarDays[0] &&
                  Array.from({ length: calendarDays[0].dayOfWeek - 1 }, (_, i) => (
                    <div key={`pad-${i}`} className="min-h-16 rounded border border-transparent" />
                  ))}
                {calendarDays.map((day) => {
                  const meta = CALENDAR_KIND_META[day.kind];
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => drillToDate(day.date)}
                      className={`flex min-h-16 flex-col justify-between rounded-md border p-1.5 text-left transition hover:ring-1 hover:ring-primary ${meta.className}`}
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span>{day.dayOfMonth}</span>
                        <span className="font-mono text-[9px]">{meta.short}</span>
                      </div>
                      <div className="space-y-0.5 text-[10px]">
                        {day.visitCount > 0 && (
                          <p className="font-mono">
                            {day.visitCount}v · {formatMinutesHuman(day.summedDwellMinutes)}
                          </p>
                        )}
                        {day.scheduleDeviation && (
                          <p className="font-semibold text-amber-700 dark:text-amber-300">
                            Deviation
                          </p>
                        )}
                        {day.isExpectedDay && !day.scheduleDeviation && (
                          <p className="font-mono text-[9px] opacity-80">EXP</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* 4. ALL 12 INTERACTIVE GRAPHICAL ANALYTICS (SECTION 16) */}
          {subTab === "charts" && (
            <section className="grid gap-5 lg:grid-cols-2" aria-label="12 Vehicle Analytics Charts">
              <ChartCard title="1. Daily Visit Frequency (Click to Drill Down)">
                <BarChart
                  data={profile.charts.dailyVisitFrequency}
                  onClick={(e) => {
                    if (typeof e?.activeLabel === "string") drillToDate(e.activeLabel);
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="visits" name="Visits" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartCard>

              <ChartCard title="2. Weekly / Monthly Visit & Dwell Trends">
                <LineChart data={profile.charts.weeklyMonthlyTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Line
                    type="monotone"
                    dataKey="visits"
                    name="Visits"
                    stroke="#0ea5e9"
                    strokeWidth={2}
                  />
                  <Line
                    type="monotone"
                    dataKey="dwellHours"
                    name="Dwell (hrs)"
                    stroke="#10b981"
                    strokeWidth={2}
                  />
                </LineChart>
              </ChartCard>

              <ChartCard title="3. Daily Dwell Time (Summed Valid Intervals)">
                <AreaChart
                  data={profile.charts.dailyDwellTime}
                  onClick={(e) => {
                    if (typeof e?.activeLabel === "string") drillToDate(e.activeLabel);
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} unit="h" />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Area
                    type="monotone"
                    dataKey="dwellHours"
                    name="Dwell (hrs)"
                    stroke="#6366f1"
                    fill="#6366f1"
                    fillOpacity={0.2}
                  />
                </AreaChart>
              </ChartCard>

              <ChartCard title="4. Entry Time Distribution (Hourly)">
                <BarChart data={profile.charts.entryTimeDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="hour" tick={{ fontSize: 9 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="count" name="Entries" fill="#10b981" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ChartCard>

              <ChartCard title="5. Exit Time Distribution (Hourly)">
                <BarChart data={profile.charts.exitTimeDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="hour" tick={{ fontSize: 9 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="count" name="Exits" fill="#0ea5e9" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ChartCard>

              <ChartCard title="6. Hourly Vehicle Activity (Entry vs Exit)">
                <LineChart data={profile.charts.hourlyActivity}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="hour" tick={{ fontSize: 9 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Line
                    type="monotone"
                    dataKey="entries"
                    name="Entries"
                    stroke="#10b981"
                    strokeWidth={2}
                  />
                  <Line
                    type="monotone"
                    dataKey="exits"
                    name="Exits"
                    stroke="#f59e0b"
                    strokeWidth={2}
                  />
                </LineChart>
              </ChartCard>

              <ChartCard title="7. Day-of-Week Activity">
                <BarChart data={profile.charts.dayOfWeekActivity}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="visits" name="Visits" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartCard>

              <ChartCard title="8. Gate Usage Distribution (Click to Drill Down)">
                <BarChart
                  data={profile.charts.gateUsageDistribution}
                  onClick={(e) => {
                    if (typeof e?.activeLabel === "string") drillToGate(e.activeLabel);
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="gate" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar dataKey="entries" name="Entries" fill="#10b981" />
                  <Bar dataKey="exits" name="Exits" fill="#3b82f6" />
                </BarChart>
              </ChartCard>

              <ChartCard title="9. Location-Wise Movement (Click to Drill Down)">
                <BarChart
                  data={profile.charts.locationMovement}
                  onClick={(e) => {
                    if (typeof e?.activeLabel === "string") drillToLocation(e.activeLabel);
                  }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="location" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="visits" name="Visits" fill="#14b8a6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ChartCard>

              <article className={`${opsPanel} space-y-2`}>
                <h3 className="text-sm font-semibold">
                  10. Calendar Presence Heatmap (Last 90d Active Days)
                </h3>
                {profile.charts.calendarHeatmap.length === 0 ? (
                  <p className="py-10 text-center text-xs text-muted-foreground">
                    No detected presence days yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {profile.charts.calendarHeatmap.map((cell) => (
                      <button
                        key={cell.date}
                        type="button"
                        onClick={() => drillToDate(cell.date)}
                        title={`${cell.date}: ${cell.count} visits (${formatMinutesHuman(cell.dwellMinutes)})`}
                        className={`rounded border px-2 py-1 font-mono text-[10px] ${
                          cell.level >= 4
                            ? "border-primary bg-primary text-primary-foreground"
                            : cell.level === 3
                              ? "border-primary/70 bg-primary/50"
                              : cell.level === 2
                                ? "border-primary/40 bg-primary/25"
                                : "border-border bg-primary/10"
                        }`}
                      >
                        {cell.date.slice(5)} ({cell.count})
                      </button>
                    ))}
                  </div>
                )}
              </article>

              <ChartCard title="11. Vehicle Attribute Consistency (Baseline Match vs Mismatch)">
                <BarChart data={profile.charts.attributeConsistency}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar dataKey="consistentCount" name="Consistent" stackId="a" fill="#10b981" />
                  <Bar dataKey="mismatchCount" name="Discrepancy" stackId="a" fill="#f43f5e" />
                </BarChart>
              </ChartCard>

              <ChartCard title="12. Historical Anomaly & Alert Frequency">
                <BarChart data={profile.charts.anomalyFrequency}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" opacity={0.45} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar dataKey="critical" name="Critical" stackId="b" fill="#e11d48" />
                  <Bar dataKey="high" name="High / Warning" stackId="b" fill="#f59e0b" />
                </BarChart>
              </ChartCard>
            </section>
          )}

          {/* 5. ATTRIBUTE HISTORY, ASSOCIATIONS & OCR CORRECTION */}
          {subTab === "attributes" && (
            <div className="grid gap-5 lg:grid-cols-2">
              <section className={`${opsPanel} space-y-3`}>
                <h3 className="text-sm font-semibold">
                  Raw ANPR Detections &amp; Manual OCR Correction ({plateDetections.length})
                </h3>
                {plateDetections.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    No raw ANPR detection captures linked to {profile.plateNumber}.
                  </p>
                ) : (
                  <ul className="max-h-80 divide-y divide-border overflow-y-auto text-xs">
                    {plateDetections.map((det) => (
                      <li key={det.id} className="flex items-center justify-between gap-2 py-2.5">
                        <div>
                          <p className="font-mono font-bold">
                            {det.plateNumber} ({det.confidence}% OCR · {det.vehicleColor}{" "}
                            {det.vehicleType})
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {det.cameraName} ·{" "}
                            {new Date(det.detectionTimestamp).toLocaleString("en-IN")} ·{" "}
                            {det.verificationStatus.replace(/_/g, " ")}
                          </p>
                        </div>
                        {onInspectDetection && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 text-[11px]"
                            onClick={() => onInspectDetection(det)}
                          >
                            <Eye className="size-3.5" /> Inspect / Correct OCR
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className={`${opsPanel} space-y-3`}>
                <h3 className="text-sm font-semibold">
                  Authorized Drivers &amp; Ownership History ({profile.associations.length})
                </h3>
                {profile.associations.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    Owner from registry: {profile.associatedPersonOrCompany}. Add N:M driver links
                    in Master Data.
                  </p>
                ) : (
                  <ul className="divide-y divide-border text-xs">
                    {profile.associations.map((a) => (
                      <li key={a.id} className="py-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{a.subjectName}</span>
                          <Badge variant={a.isActive ? "default" : "secondary"}>
                            {a.isActive ? "Active" : "Historical"}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {a.subjectType} · {a.associationRole.replace(/_/g, " ")} ·{" "}
                          {a.validFrom.slice(0, 10)} → {a.validUntil?.slice(0, 10) ?? "Open"}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function KpiTile({
  table,
  ...stat
}: {
  label: string;
  value: string | number;
  note: string;
  alert?: boolean;
  table: () => DetailTable;
}) {
  return <KpiCard stat={{ ...stat, details: table }} compact />;
}

function ChartCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactElement<{ data?: unknown }>;
}) {
  return (
    <article className={`${opsPanel} space-y-2`}>
      <ChartHeading
        title={title}
        table={() => tableFromData((children.props.data ?? []) as object[])}
      />
      <div className="h-56 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </article>
  );
}
