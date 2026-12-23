import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Car,
  Clock,
  ExternalLink,
  Eye,
  LogOut,
  ParkingCircle,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getStayDurationTier, type OverstayTier } from "@/lib/anpr/movement-engine";
import { useRegistry } from "@/lib/anpr/registry-context";
import type { VehicleMovementRecord } from "@/lib/anpr/registry-types";
import {
  vehicleTaggingEngine,
  type VehicleIntelligenceProfile,
} from "@/lib/anpr/vehicle-tagging-engine";

function computeElapsedMinutes(entryIso: string, nowMs: number) {
  return Math.max(0, Math.round((nowMs - new Date(entryIso).getTime()) / 60000));
}

function formatElapsed(entryIso: string, nowMs: number) {
  const mins = computeElapsedMinutes(entryIso, nowMs);
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours > 0) {
    return `${hours}h ${remMins}m`;
  }
  return `${mins}m`;
}

export function CurrentlyParkedDashboard({
  onSelectVehicle,
}: {
  onSelectVehicle?: ((plateNumber: string) => void) | undefined;
} = {}) {
  const {
    activeVisits,
    completedVisits,
    currentlyParkedSummary,
    manualCheckoutVisit,
    vehicles,
    visits,
    securityAlerts,
  } = useRegistry();

  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState<string>("ALL");
  const [tagFilter, setTagFilter] = useState<string>("ALL");
  const [nowMs, setNowMs] = useState(Date.now());
  const [selectedVisitForCheckout, setSelectedVisitForCheckout] =
    useState<VehicleMovementRecord | null>(null);
  const [checkoutNotes, setCheckoutNotes] = useState("");
  const [previewImage, setPreviewImage] = useState<{ url: string; title: string } | null>(null);

  // Live timer tick every 10 seconds to keep elapsed minutes fresh
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);

  const profilesByPlate = useMemo(() => {
    const map = new Map<string, VehicleIntelligenceProfile>();
    for (const v of activeVisits) {
      if (!map.has(v.plateNumber)) {
        map.set(
          v.plateNumber,
          vehicleTaggingEngine.generateProfile(v.plateNumber, {
            vehicles,
            visits,
            alerts: securityAlerts,
          }),
        );
      }
    }
    return map;
  }, [activeVisits, vehicles, visits, securityAlerts]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of profilesByPlate.values()) {
      p.assignedTags.forEach((t) => set.add(t));
    }
    return Array.from(set).sort();
  }, [profilesByPlate]);

  const filteredActive = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeVisits.filter((v) => {
      const elapsedMins = computeElapsedMinutes(v.entryTimestamp, nowMs);
      const tierInfo = getStayDurationTier(elapsedMins);

      if (tierFilter !== "ALL" && tierInfo.tier !== tierFilter) {
        return false;
      }

      const profile = profilesByPlate.get(v.plateNumber);
      if (tagFilter !== "ALL") {
        if (!profile || !profile.assignedTags.includes(tagFilter)) {
          return false;
        }
      }

      if (!q) return true;
      return [
        v.plateNumber,
        v.ownerName ?? "",
        v.departmentOrFlat ?? "",
        v.entryCameraName,
        v.vehicleType,
        v.vehicleColor,
        ...(profile?.assignedTags ?? []),
      ].some((f) => f.toLowerCase().includes(q));
    });
  }, [activeVisits, search, tierFilter, tagFilter, nowMs, profilesByPlate]);

  const latestEntries = useMemo(() => {
    return [...activeVisits, ...completedVisits]
      .sort((a, b) => new Date(b.entryTimestamp).getTime() - new Date(a.entryTimestamp).getTime())
      .slice(0, 6);
  }, [activeVisits, completedVisits]);

  const latestExits = useMemo(() => {
    return completedVisits
      .filter((v) => Boolean(v.exitTimestamp))
      .sort((a, b) => new Date(b.exitTimestamp!).getTime() - new Date(a.exitTimestamp!).getTime())
      .slice(0, 6);
  }, [completedVisits]);

  function handleConfirmCheckout() {
    if (!selectedVisitForCheckout) return;
    manualCheckoutVisit(selectedVisitForCheckout.id, checkoutNotes || "Manual gate exit override");
    setSelectedVisitForCheckout(null);
    setCheckoutNotes("");
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Currently Parked Vehicles
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Real-time on-premises vehicle occupancy, duration tracking, overstay detection &
            entry/exit feeds
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <article className="rounded-lg border border-border/80 bg-card p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-muted-foreground">Vehicles Inside</p>
            <ParkingCircle className="size-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
            {currentlyParkedSummary.totalInside}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Active parking sessions</p>
        </article>

        <article className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[11px] text-muted-foreground">Registered</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {currentlyParkedSummary.registeredCount}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Residents & Staff</p>
        </article>

        <article className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[11px] text-muted-foreground">Visitors</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
            {currentlyParkedSummary.visitorCount}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Authorized guest visits</p>
        </article>

        <article className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[11px] text-muted-foreground">Unregistered</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-muted-foreground">
            {currentlyParkedSummary.unregisteredCount}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Temporary clearance</p>
        </article>

        <article
          className={`rounded-lg border p-3.5 ${
            currentlyParkedSummary.overstayCount > 0
              ? "border-ops-warning/60 bg-ops-warning/10"
              : "border-border/80 bg-card"
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-muted-foreground">Overstay Alert</p>
            <AlertTriangle
              className={`size-4 ${
                currentlyParkedSummary.overstayCount > 0
                  ? "text-ops-warning"
                  : "text-muted-foreground"
              }`}
              aria-hidden="true"
            />
          </div>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
              currentlyParkedSummary.overstayCount > 0 ? "text-ops-warning" : "text-foreground"
            }`}
          >
            {currentlyParkedSummary.overstayCount}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">&gt; 4 hrs without clearance</p>
        </article>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search
            className="absolute left-3 top-2.5 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter parked vehicles by license plate, owner, department, camera..."
            className="h-9 border-border/70 bg-card pl-9 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Overstay Tier Filter */}
          <Select value={tierFilter} onValueChange={setTierFilter}>
            <SelectTrigger
              aria-label="Filter by stay duration tier"
              className="h-9 w-[150px] bg-card text-xs"
            >
              <SelectValue placeholder="All stay tiers" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">
                All Stay Tiers
              </SelectItem>
              <SelectItem value="NORMAL" className="text-xs">
                Normal (0-2h)
              </SelectItem>
              <SelectItem value="EXTENDED" className="text-xs">
                Extended (2-5h)
              </SelectItem>
              <SelectItem value="LONG_STAY" className="text-xs">
                Long Stay (5-12h)
              </SelectItem>
              <SelectItem value="OVERSTAY" className="text-xs">
                Overstay (&gt;12h)
              </SelectItem>
            </SelectContent>
          </Select>

          {/* Intelligent Tag Filter */}
          <Select value={tagFilter} onValueChange={setTagFilter}>
            <SelectTrigger
              aria-label="Filter by vehicle tag"
              className="h-9 w-[160px] bg-card text-xs"
            >
              <SelectValue placeholder="All vehicle tags" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">
                All Vehicle Tags
              </SelectItem>
              {availableTags.map((tag) => (
                <SelectItem key={tag} value={tag} className="text-xs">
                  {tag}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Active Parked Vehicles Container */}
      <section className="overflow-hidden rounded-lg border border-border/80 bg-card">
        <div className="border-b border-border/70 bg-ops-panel/80 px-4 py-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Live On-Premises Vehicles ({filteredActive.length})
          </h2>
        </div>

        {/* Mobile Responsive Cards */}
        <div className="block sm:hidden divide-y divide-border/60">
          {filteredActive.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No active parked vehicles matching your search or filters.
            </div>
          ) : (
            filteredActive.map((v) => {
              const elapsedMins = computeElapsedMinutes(v.entryTimestamp, nowMs);
              const tierInfo = getStayDurationTier(elapsedMins);
              const profile = profilesByPlate.get(v.plateNumber);

              return (
                <article key={v.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      {onSelectVehicle ? (
                        <button
                          type="button"
                          onClick={() => onSelectVehicle(v.plateNumber)}
                          className="font-mono text-base font-bold text-primary hover:underline"
                        >
                          {v.plateNumber}
                        </button>
                      ) : (
                        <p className="font-mono text-base font-bold text-foreground">
                          {v.plateNumber}
                        </p>
                      )}
                      <p className="text-[11px] text-muted-foreground">
                        {v.vehicleColor} · {v.vehicleType}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge variant="outline" className={tierInfo.badgeClass}>
                        {tierInfo.label}
                      </Badge>
                      <Badge
                        variant="outline"
                        className="text-[10px] bg-ops-panel text-muted-foreground"
                      >
                        {v.vehicleCategory}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewImage({
                          url: v.entrySnapshotUrl,
                          title: `Vehicle ${v.plateNumber} Entry Snapshot`,
                        })
                      }
                      className="group relative size-14 shrink-0 overflow-hidden rounded border border-border bg-black"
                    >
                      <img
                        src={v.entrySnapshotUrl}
                        alt={v.plateNumber}
                        className="size-full object-cover"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                        <Eye className="size-3.5 text-white" />
                      </span>
                    </button>
                    <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                      <p className="font-medium text-foreground truncate">
                        {v.ownerName || "Unregistered"} · {v.departmentOrFlat || "Visitor"}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Gate: {v.entryCameraName} (
                        {new Date(v.entryTimestamp).toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: false,
                        })}
                        )
                      </p>
                      <p className="flex items-center gap-1 font-mono text-[11px] font-semibold text-foreground">
                        <Clock className="size-3 text-muted-foreground" />
                        Stay: {formatElapsed(v.entryTimestamp, nowMs)}
                      </p>
                    </div>
                  </div>

                  {profile && profile.assignedTags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {profile.assignedTags.slice(0, 4).map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-0.5 rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground"
                        >
                          <Tag className="size-2.5 text-primary" />
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full h-9 gap-1.5 text-xs font-medium"
                    onClick={() => {
                      setSelectedVisitForCheckout(v);
                      setCheckoutNotes("");
                    }}
                  >
                    <LogOut className="size-3.5" aria-hidden="true" />
                    Checkout Vehicle
                  </Button>
                </article>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border/70 bg-ops-panel/40 text-[10px] uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Snapshot</th>
                <th className="px-3 py-2.5">Registration Number</th>
                <th className="px-3 py-2.5">Owner / Unit</th>
                <th className="px-3 py-2.5">Category</th>
                <th className="px-3 py-2.5">Entry Gate & Time</th>
                <th className="px-3 py-2.5">Duration Inside & Tier</th>
                <th className="px-3 py-2.5">Tags</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredActive.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-xs text-muted-foreground">
                    No active parked vehicles matching your search or filters.
                  </td>
                </tr>
              ) : (
                filteredActive.map((v) => {
                  const elapsedMins = computeElapsedMinutes(v.entryTimestamp, nowMs);
                  const tierInfo = getStayDurationTier(elapsedMins);
                  const profile = profilesByPlate.get(v.plateNumber);

                  return (
                    <tr
                      key={v.id}
                      className={`transition-colors hover:bg-ops-panel/50 ${
                        tierInfo.tier === "OVERSTAY" ? "bg-ops-warning/5" : ""
                      }`}
                    >
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImage({
                              url: v.entrySnapshotUrl,
                              title: `Vehicle ${v.plateNumber} Entry Snapshot`,
                            })
                          }
                          className="group relative block size-12 overflow-hidden rounded border border-border bg-black"
                        >
                          <img
                            src={v.entrySnapshotUrl}
                            alt={v.plateNumber}
                            className="size-full object-cover transition-transform group-hover:scale-110"
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
                            <Eye className="size-3.5 text-white" />
                          </span>
                        </button>
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        {onSelectVehicle ? (
                          <button
                            type="button"
                            onClick={() => onSelectVehicle(v.plateNumber)}
                            className="font-bold text-primary hover:underline"
                          >
                            {v.plateNumber}
                          </button>
                        ) : (
                          <p className="font-bold text-foreground">{v.plateNumber}</p>
                        )}
                        <p className="text-[10px] text-muted-foreground">
                          {v.vehicleColor} · {v.vehicleType}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-foreground">
                          {v.ownerName || "Unregistered"}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {v.departmentOrFlat || "Visitor"}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge
                          variant="outline"
                          className={
                            v.vehicleCategory === "Resident"
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : v.vehicleCategory === "Employee"
                                ? "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400"
                                : v.vehicleCategory === "VIP"
                                  ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                  : "border-border bg-ops-panel text-muted-foreground"
                          }
                        >
                          {v.vehicleCategory}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-foreground">{v.entryCameraName}</p>
                        <p className="font-mono text-[10px] text-muted-foreground">
                          {new Date(v.entryTimestamp).toLocaleTimeString("en-IN", {
                            hour12: false,
                          })}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-col gap-1">
                          <span className="font-mono font-semibold tabular-nums text-foreground">
                            {formatElapsed(v.entryTimestamp, nowMs)}
                          </span>
                          <Badge
                            variant="outline"
                            className={`w-fit text-[10px] ${tierInfo.badgeClass}`}
                          >
                            {tierInfo.label}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1 max-w-[180px]">
                          {profile?.assignedTags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-0.5 rounded bg-secondary px-1.5 py-0.5 text-[9px] text-muted-foreground"
                            >
                              <Tag className="size-2 text-primary" />
                              {tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1 border-border/80 px-2 text-[11px] hover:border-primary hover:text-primary"
                          onClick={() => {
                            setSelectedVisitForCheckout(v);
                            setCheckoutNotes("");
                          }}
                        >
                          <LogOut className="size-3" aria-hidden="true" />
                          Checkout
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Real-time Movement Feeds: Recent Entries & Exits */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Latest Entries */}
        <section className="rounded-lg border border-border/80 bg-card p-4">
          <div className="flex items-center gap-2 border-b border-border/70 pb-3">
            <ArrowDownRight className="size-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">Latest Inbound Entries</h2>
          </div>
          <div className="mt-3 divide-y divide-border/60">
            {latestEntries.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">No recent entries</p>
            ) : (
              latestEntries.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-2 text-xs">
                  <div>
                    {onSelectVehicle ? (
                      <button
                        type="button"
                        onClick={() => onSelectVehicle(item.plateNumber)}
                        className="font-mono font-bold text-primary hover:underline"
                      >
                        {item.plateNumber}
                      </button>
                    ) : (
                      <span className="font-mono font-bold text-foreground">
                        {item.plateNumber}
                      </span>
                    )}
                    <span className="ml-2 text-[10px] text-muted-foreground">
                      {item.entryCameraName}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {new Date(item.entryTimestamp).toLocaleTimeString("en-IN", { hour12: false })}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Latest Exits */}
        <section className="rounded-lg border border-border/80 bg-card p-4">
          <div className="flex items-center gap-2 border-b border-border/70 pb-3">
            <ArrowUpRight className="size-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">Latest Outbound Exits</h2>
          </div>
          <div className="mt-3 divide-y divide-border/60">
            {latestExits.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">No recent exits</p>
            ) : (
              latestExits.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-2 text-xs">
                  <div>
                    {onSelectVehicle ? (
                      <button
                        type="button"
                        onClick={() => onSelectVehicle(item.plateNumber)}
                        className="font-mono font-bold text-primary hover:underline"
                      >
                        {item.plateNumber}
                      </button>
                    ) : (
                      <span className="font-mono font-bold text-foreground">
                        {item.plateNumber}
                      </span>
                    )}
                    <span className="ml-2 text-[10px] text-muted-foreground">
                      Parked {item.durationFormatted}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-[11px] tabular-nums text-foreground">
                      {new Date(item.exitTimestamp!).toLocaleTimeString("en-IN", { hour12: false })}
                    </span>
                    {item.parkingCharge > 0 && (
                      <span className="ml-2 font-mono text-[10px] text-primary">
                        ₹{item.parkingCharge}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Manual Checkout Dialog */}
      <Dialog
        open={Boolean(selectedVisitForCheckout)}
        onOpenChange={(open) => {
          if (!open) setSelectedVisitForCheckout(null);
        }}
      >
        <DialogContent className="max-w-md border-border/80 bg-card text-foreground">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Manual Vehicle Checkout</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Authorize manual departure for {selectedVisitForCheckout?.plateNumber}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="rounded-md border border-border/70 bg-ops-panel p-3">
              <p className="font-mono text-sm font-bold text-foreground">
                {selectedVisitForCheckout?.plateNumber}
              </p>
              <p className="mt-1 text-muted-foreground">
                Owner: {selectedVisitForCheckout?.ownerName || "Unregistered Visitor"} · Category:{" "}
                {selectedVisitForCheckout?.vehicleCategory}
              </p>
              <p className="mt-0.5 text-muted-foreground">
                Entered:{" "}
                {selectedVisitForCheckout &&
                  new Date(selectedVisitForCheckout.entryTimestamp).toLocaleString("en-IN")}
              </p>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Checkout Notes / Reason</Label>
              <Input
                value={checkoutNotes}
                onChange={(e) => setCheckoutNotes(e.target.value)}
                placeholder="e.g. Lost ticket / manual gate opening / authorized early release"
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedVisitForCheckout(null)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleConfirmCheckout} className="text-xs">
              Confirm Departure
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Snapshot Preview Dialog */}
      <Dialog
        open={Boolean(previewImage)}
        onOpenChange={(open) => {
          if (!open) setPreviewImage(null);
        }}
      >
        <DialogContent className="max-w-2xl border-border/80 bg-card p-4 text-foreground">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">{previewImage?.title}</DialogTitle>
          </DialogHeader>
          <div className="relative aspect-video w-full overflow-hidden rounded bg-black">
            {previewImage && (
              <img
                src={previewImage.url}
                alt={previewImage.title}
                className="size-full object-contain"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
