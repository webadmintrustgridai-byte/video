import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Car,
  Clock,
  Database,
  Flame,
  Gauge,
  ParkingCircle,
  PieChart as PieIcon,
  Radio,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useANPR } from "@/lib/anpr/anpr-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { computeOperationalAnalytics } from "@/lib/anpr/analytics-engine";
import type { OperationalAnalyticsReportData } from "@/lib/anpr/analytics-types";
import { useRegistry } from "@/lib/anpr/registry-context";
import { getSupabaseClient } from "@/lib/anpr/supabase-client";

const CHART_COLORS = {
  primary: "#14b8a6", // teal-500
  secondary: "#38bdf8", // sky-400
  warning: "#f59e0b", // amber-500
  danger: "#ef4444", // red-500
  purple: "#a855f7", // purple-500
  pink: "#ec4899", // pink-500
  gray: "#64748b", // slate-500
};

const PIE_COLORS = [
  "#14b8a6",
  "#38bdf8",
  "#f59e0b",
  "#a855f7",
  "#ec4899",
  "#10b981",
  "#64748b",
];

export function AnalyticsDashboardPanel() {
  const { cameras } = useCameraPlatform();
  const { detections } = useANPR();
  const { visits, vehicles, securityAlerts } = useRegistry();

  const [timeRange, setTimeRange] = useState<"today" | "yesterday" | "last_7_days" | "last_30_days" | "custom">("today");
  const [customStart, setCustomStart] = useState<string>(new Date().toISOString().slice(0, 10));
  const [customEnd, setCustomEnd] = useState<string>(new Date().toISOString().slice(0, 10));
  const [activeAnalyticsTab, setActiveAnalyticsTab] = useState<string>("traffic");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [data, setData] = useState<OperationalAnalyticsReportData | null>(null);

  const supabaseClient = getSupabaseClient();

  // Load analytics dataset
  async function refreshAnalytics() {
    setIsLoading(true);
    try {
      const res = await computeOperationalAnalytics({
        timeRange,
        customStart,
        customEnd,
        supabaseClient,
        localVisits: visits,
        localDetections: detections,
        localVehicles: vehicles,
        localAlerts: securityAlerts,
        cameras,
        parkingCapacity: 120,
      });
      setData(res);
    } catch (_err) {
      toast.error("Failed to refresh operational analytics");
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    refreshAnalytics();
  }, [timeRange, customStart, customEnd, visits.length, detections.length, securityAlerts.length]);

  if (!data) {
    return (
      <div className="flex min-h-[400px] items-center justify-center rounded-lg border border-border/80 bg-card p-12 text-center text-xs text-muted-foreground">
        <RefreshCw className="size-6 animate-spin text-primary" />
        <span className="ml-2 font-mono">Aggregating database analytics records…</span>
      </div>
    );
  }

  const { kpis, hourlyTraffic, dailyTraffic, weeklyTraffic, monthlyTraffic, peakHours, vehicleTypes, registeredVsUnregistered, residentVsVisitor, vehicleColors, cameraTraffic, parking } = data;

  return (
    <div className="space-y-6">
      {/* Top Header & Range Selection */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
              Operational Analytics
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-primary/35 bg-primary/10 px-2 py-1 font-mono text-[9px] font-semibold uppercase text-primary">
              <span className="size-1.5 rounded-full bg-primary" />
              Real Database Aggregation
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            Live traffic volumes, vehicle demographics, parking occupancy curves and peak dwell times · ISI Campus
          </p>
        </div>

        {/* Global Filter Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Preset Buttons */}
          <div className="flex items-center rounded-md border border-border/80 bg-card p-1 text-xs">
            {(["today", "yesterday", "last_7_days", "last_30_days", "custom"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setTimeRange(r)}
                className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  timeRange === r
                    ? "bg-primary text-primary-foreground font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {r === "today"
                  ? "Today"
                  : r === "yesterday"
                    ? "Yesterday"
                    : r === "last_7_days"
                      ? "7 Days"
                      : r === "last_30_days"
                        ? "30 Days"
                        : "Custom"}
              </button>
            ))}
          </div>

          {/* Custom Date Pickers */}
          {timeRange === "custom" && (
            <div className="flex items-center gap-1.5 rounded-md border border-border/80 bg-card px-2 py-1 text-xs">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="bg-transparent font-mono text-[11px] text-foreground focus:outline-none"
              />
              <span className="text-muted-foreground">-</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="bg-transparent font-mono text-[11px] text-foreground focus:outline-none"
              />
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={refreshAnalytics}
            disabled={isLoading}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={`size-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* =========================================================================
          SECTION 1: 8 COMPREHENSIVE KPI TILES
         ========================================================================= */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8" aria-label="KPI Metrics">
        {/* Total Vehicles Today */}
        <div className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[10px] font-medium uppercase text-muted-foreground">Total Vehicles</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {kpis.totalVehiclesToday}
          </p>
          <p className="mt-1 text-[9px] text-muted-foreground">Unique detected</p>
        </div>

        {/* Total Entries */}
        <div className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[10px] font-medium uppercase text-muted-foreground">Total Entries</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-primary">
            {kpis.totalEntries}
          </p>
          <p className="mt-1 text-[9px] text-muted-foreground">Gate inbound</p>
        </div>

        {/* Total Exits */}
        <div className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[10px] font-medium uppercase text-muted-foreground">Total Exits</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {kpis.totalExits}
          </p>
          <p className="mt-1 text-[9px] text-muted-foreground">Gate outbound</p>
        </div>

        {/* Currently Parked */}
        <div className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[10px] font-medium uppercase text-muted-foreground">Currently Parked</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-secondary-foreground">
            {kpis.currentlyParked}
          </p>
          <p className="mt-1 text-[9px] text-muted-foreground">Active on site</p>
        </div>

        {/* Registered Vehicles */}
        <div className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[10px] font-medium uppercase text-muted-foreground">Registered</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-ops-positive">
            {kpis.registeredVehicles}
          </p>
          <p className="mt-1 text-[9px] text-muted-foreground">Active permits</p>
        </div>

        {/* Unregistered Vehicles */}
        <div className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[10px] font-medium uppercase text-muted-foreground">Unregistered</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-ops-warning">
            {kpis.unregisteredVehicles}
          </p>
          <p className="mt-1 text-[9px] text-muted-foreground">Visitor & delivery</p>
        </div>

        {/* Blacklist Incidents */}
        <div className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[10px] font-medium uppercase text-muted-foreground">Threat Alerts</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-destructive">
            {kpis.blacklistIncidents}
          </p>
          <p className="mt-1 text-[9px] text-muted-foreground">BOLO / FIR matches</p>
        </div>

        {/* Average Parking Duration */}
        <div className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[10px] font-medium uppercase text-muted-foreground">Avg Dwell Time</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {kpis.averageParkingDurationFormatted}
          </p>
          <p className="mt-1 text-[9px] text-muted-foreground">Per completed visit</p>
        </div>
      </section>

      {/* Analytics Category Tabs */}
      <Tabs value={activeAnalyticsTab} onValueChange={setActiveAnalyticsTab} className="space-y-4">
        <TabsList className="bg-card border border-border/80">
          <TabsTrigger value="traffic" className="gap-1.5 text-xs">
            <Activity className="size-3.5" />
            Traffic Analytics
          </TabsTrigger>
          <TabsTrigger value="vehicles" className="gap-1.5 text-xs">
            <Car className="size-3.5" />
            Vehicle Analytics
          </TabsTrigger>
          <TabsTrigger value="parking" className="gap-1.5 text-xs">
            <ParkingCircle className="size-3.5" />
            Parking Analytics
          </TabsTrigger>
        </TabsList>

        {/* =========================================================================
            SECTION 2: TRAFFIC ANALYTICS
           ========================================================================= */}
        <TabsContent value="traffic" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Hourly Entry vs Exit Comparison Chart */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border/70 pb-2">
                <div>
                  <h3 className="text-xs font-semibold text-foreground">Hourly Entry & Exit Traffic</h3>
                  <p className="text-[10px] text-muted-foreground">
                    Inbound and outbound vehicle throughput across 24 hours
                  </p>
                </div>
                <Badge variant="outline" className="font-mono text-[9px]">
                  24 Hours
                </Badge>
              </div>

              <div className="h-64 w-full pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlyTraffic} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                    <XAxis dataKey="hour" stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="entries" name="Entries" fill={CHART_COLORS.primary} radius={[2, 2, 0, 0]} />
                    <Bar dataKey="exits" name="Exits" fill={CHART_COLORS.secondary} radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Daily Vehicle Traffic Trend */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border/70 pb-2">
                <div>
                  <h3 className="text-xs font-semibold text-foreground">Daily Traffic Volume Trend</h3>
                  <p className="text-[10px] text-muted-foreground">Total daily movements over date range</p>
                </div>
                <Badge variant="outline" className="font-mono text-[9px]">
                  Daily Volume
                </Badge>
              </div>

              <div className="h-64 w-full pt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailyTraffic} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="trafficGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={CHART_COLORS.primary} stopOpacity={0.4} />
                        <stop offset="95%" stopColor={CHART_COLORS.primary} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                    <XAxis dataKey="displayDate" stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="total"
                      name="Total Vehicles"
                      stroke={CHART_COLORS.primary}
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#trafficGradient)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Weekly Traffic Trends */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border/70 pb-2">
                <h3 className="text-xs font-semibold text-foreground">Weekly Traffic Patterns</h3>
                <span className="font-mono text-[9px] text-muted-foreground">Day of Week</span>
              </div>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklyTraffic} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                    <XAxis dataKey="day" stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }}
                    />
                    <Bar dataKey="total" fill={CHART_COLORS.secondary} radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Monthly Traffic Trends */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border/70 pb-2">
                <h3 className="text-xs font-semibold text-foreground">Monthly Trends</h3>
                <span className="font-mono text-[9px] text-muted-foreground">Annual Curve</span>
              </div>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyTraffic} margin={{ top: 5, right: 5, left: -25, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                    <XAxis dataKey="month" stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="total"
                      stroke={CHART_COLORS.warning}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Peak Traffic Hours Callout */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-border/70 pb-2">
                  <div className="flex items-center gap-1.5">
                    <Flame className="size-3.5 text-ops-warning" />
                    <h3 className="text-xs font-semibold text-foreground">Peak Traffic Hours</h3>
                  </div>
                  <Badge variant="outline" className="font-mono text-[9px]">
                    Top Throughput
                  </Badge>
                </div>
                <div className="mt-3 space-y-2">
                  {peakHours.map((pk, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded border border-border/60 bg-ops-panel p-2 text-xs"
                    >
                      <div>
                        <p className="font-mono font-bold text-foreground">{pk.hour}</p>
                        <p className="text-[10px] text-muted-foreground">{pk.period}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-bold text-primary">{pk.totalVolume}</span>
                        <p className="text-[9px] text-muted-foreground">
                          {pk.entryVolume} in · {pk.exitVolume} out
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground border-t border-border/60 pt-2 font-mono">
                Security gate staffing recommended during morning peak hours (08:00 - 11:00).
              </p>
            </div>
          </div>
        </TabsContent>

        {/* =========================================================================
            SECTION 3: VEHICLE DEMOGRAPHICS & FLEET ANALYTICS
           ========================================================================= */}
        <TabsContent value="vehicles" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Vehicle Type Distribution */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border/70 pb-2">
                <h3 className="text-xs font-semibold text-foreground">Vehicle Type Distribution</h3>
                <span className="font-mono text-[9px] text-muted-foreground">Class Breakdown</span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={vehicleTypes} layout="vertical" margin={{ top: 5, right: 15, left: 15, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                    <XAxis type="number" stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <YAxis dataKey="type" type="category" stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }}
                    />
                    <Bar dataKey="count" fill={CHART_COLORS.primary} radius={[0, 2, 2, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Registered vs Unregistered Donut */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border/70 pb-2">
                <h3 className="text-xs font-semibold text-foreground">Registered vs Unregistered</h3>
                <span className="font-mono text-[9px] text-muted-foreground">Access Type</span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        { name: "Registered", value: registeredVsUnregistered.registered },
                        { name: "Unregistered", value: registeredVsUnregistered.unregistered },
                      ]}
                      innerRadius={45}
                      outerRadius={70}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      <Cell fill={CHART_COLORS.primary} />
                      <Cell fill={CHART_COLORS.warning} />
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Resident vs Visitor Demographics */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border/70 pb-2">
                <h3 className="text-xs font-semibold text-foreground">Category Composition</h3>
                <span className="font-mono text-[9px] text-muted-foreground">Permissions</span>
              </div>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[
                      { name: "Resident", count: residentVsVisitor.resident },
                      { name: "Visitor", count: residentVsVisitor.visitor },
                      { name: "Employee", count: residentVsVisitor.employee },
                      { name: "VIP", count: residentVsVisitor.vip },
                      { name: "Delivery", count: residentVsVisitor.delivery },
                      { name: "Commercial", count: residentVsVisitor.commercial },
                    ]}
                    margin={{ top: 5, right: 5, left: -25, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                    <XAxis dataKey="name" stroke="#94a3b8" fontSize={9} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }}
                    />
                    <Bar dataKey="count" fill={CHART_COLORS.secondary} radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Camera-Wise Traffic Matrix */}
          <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-border/70 pb-2">
              <div>
                <h3 className="text-xs font-semibold text-foreground">Camera-Wise Vehicle Traffic Breakdown</h3>
                <p className="text-[10px] text-muted-foreground">Volume distributed across physical CCTV capture points</p>
              </div>
              <Badge variant="outline" className="font-mono text-[9px]">
                {cameraTraffic.length} Cameras
              </Badge>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/70 bg-secondary/30 font-mono text-[10px] uppercase text-muted-foreground">
                    <th className="p-2.5">Camera ID</th>
                    <th className="p-2.5">Camera Name</th>
                    <th className="p-2.5">Location</th>
                    <th className="p-2.5">Zone</th>
                    <th className="p-2.5 text-right">Inbound</th>
                    <th className="p-2.5 text-right">Outbound</th>
                    <th className="p-2.5 text-right">Total Traffic</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {cameraTraffic.map((cam) => (
                    <tr key={cam.cameraId} className="hover:bg-ops-panel/60 font-mono">
                      <td className="p-2.5 font-bold text-primary">{cam.cameraId}</td>
                      <td className="p-2.5 font-sans font-medium text-foreground">{cam.cameraName}</td>
                      <td className="p-2.5 text-muted-foreground">{cam.location}</td>
                      <td className="p-2.5 text-muted-foreground">{cam.zone}</td>
                      <td className="p-2.5 text-right text-foreground">{cam.entries}</td>
                      <td className="p-2.5 text-right text-foreground">{cam.exits}</td>
                      <td className="p-2.5 text-right font-bold text-primary">{cam.totalTraffic}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        {/* =========================================================================
            SECTION 4: PARKING ANALYTICS
           ========================================================================= */}
        <TabsContent value="parking" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-4">
            {/* Occupancy Progress */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
              <p className="text-xs font-semibold text-foreground">Parking Occupancy Rate</p>
              <div className="flex items-baseline justify-between font-mono">
                <span className="text-3xl font-bold text-primary">{parking.occupancyPercentage}%</span>
                <span className="text-xs text-muted-foreground">
                  {parking.currentOccupancy} / {parking.totalCapacity} bays
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-300"
                  style={{ width: `${parking.occupancyPercentage}%` }}
                />
              </div>
              <p className="text-[10px] text-muted-foreground">
                {parking.totalCapacity - parking.currentOccupancy} parking spaces available
              </p>
            </div>

            {/* Dwell Times */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
              <p className="text-xs font-semibold text-foreground">Average & Maximum Dwell Time</p>
              <div className="space-y-2 font-mono">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Average Dwell:</span>
                  <span className="font-bold text-foreground">{parking.averageDwellTimeFormatted}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Max Observed:</span>
                  <span className="font-bold text-ops-warning">{parking.maximumDwellTimeFormatted}</span>
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground pt-1 border-t border-border/60">
                Calculated across verified completed vehicle visits
              </p>
            </div>

            {/* Overstay Warnings */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
              <p className="text-xs font-semibold text-foreground">Overstay Violations</p>
              <div className="space-y-2 font-mono">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Overstay &gt; 4 Hours:</span>
                  <span className="font-bold text-ops-warning">{parking.overstay4hCount}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">Extended &gt; 12 Hours:</span>
                  <span className="font-bold text-destructive">{parking.overstay12hCount}</span>
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground pt-1 border-t border-border/60">
                Triggers security audit and parking surcharge alerts
              </p>
            </div>

            {/* Zone Breakdown Summary */}
            <div className="rounded-lg border border-border/80 bg-card p-4 space-y-2">
              <p className="text-xs font-semibold text-foreground">Zone Utilization</p>
              <div className="space-y-1.5 text-xs font-mono">
                {parking.locationWiseOccupancy.map((loc) => (
                  <div key={loc.zone} className="flex justify-between items-center text-[11px]">
                    <span className="text-muted-foreground truncate max-w-[120px]">{loc.zone}</span>
                    <span className="font-semibold text-foreground">{loc.percentage}%</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Daily Parking Occupancy Trend Curve */}
          <div className="rounded-lg border border-border/80 bg-card p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-border/70 pb-2">
              <div>
                <h3 className="text-xs font-semibold text-foreground">Daily Parking Occupancy Trend</h3>
                <p className="text-[10px] text-muted-foreground">
                  Hourly parking accumulation and space demand across the campus
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-[9px]">
                Capacity Curve
              </Badge>
            </div>

            <div className="h-64 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={parking.dailyParkingTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="parkingGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={CHART_COLORS.secondary} stopOpacity={0.4} />
                      <stop offset="95%" stopColor={CHART_COLORS.secondary} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                  <XAxis dataKey="hour" stroke="#94a3b8" fontSize={10} tickLine={false} />
                  <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: 11 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="occupancy"
                    name="Parked Vehicles"
                    stroke={CHART_COLORS.secondary}
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#parkingGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
