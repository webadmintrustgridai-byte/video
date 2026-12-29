import {
  Car,
  CircleParking,
  Clock,
  Hourglass,
  LogOut,
  Plus,
  Search,
  ShieldAlert,
  ShieldOff,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VEHICLE_TYPE_LABELS } from "@/lib/anpr/anpr-types";
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import type { SocVehicleRow, SocVehicleStatus } from "@/lib/anpr/soc-engine";

import { BarList, ChartPanel, countNames, ShareBar } from "./ops-charts";
import { opsTableHead, PageHeader, StatRow, type StatTone } from "./ops-ui";

const STATUSES: Array<[SocVehicleStatus, StatTone, LucideIcon]> = [
  ["Inside", "success", CircleParking],
  ["Outside", "info", LogOut],
  ["Waiting", "warning", Hourglass],
  ["Overstayed", "navy", Clock],
  ["Blocked", "critical", ShieldOff],
];

const STATUS_FILTERS: Array<SocVehicleStatus | "All"> = [
  "All",
  "Inside",
  "Outside",
  "Waiting",
  "Overstayed",
  "Blocked",
];

const STATUS_BADGE: Record<SocVehicleStatus, string> = {
  Inside: "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  Outside: "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
  Waiting: "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  Overstayed: "border-orange-500/35 bg-orange-500/12 text-orange-700 dark:text-orange-300",
  Blocked: "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300",
};

const rowTable = (rows: SocVehicleRow[]) =>
  tableOf(rows, [
    ["Number plate", (r) => r.plateNumber],
    ["Type", (r) => VEHICLE_TYPE_LABELS[r.vehicleType]],
    ["Colour", (r) => r.vehicleColor],
    ["Status", (r) => r.status],
    ["Gate", (r) => r.gateName],
    ["In", (r) => detailTime(r.entryTime)],
    ["Out", (r) => detailTime(r.exitTime)],
    ["Time inside", (r) => r.dwellLabel],
    ["Driver", (r) => r.driverName],
  ]);

export function SocVehiclesTab({
  vehicleRows,
  searchTerm,
  onSearchTermChange,
  onSelectVehicle,
  onOpenRegistryDrawer,
  onOpenBlacklistDrawer,
}: {
  vehicleRows: SocVehicleRow[];
  searchTerm: string;
  onSearchTermChange: (val: string) => void;
  onSelectVehicle: (plateNumber: string) => void;
  onOpenRegistryDrawer?: () => void;
  onOpenBlacklistDrawer?: () => void;
}) {
  const [statusFilter, setStatusFilter] = useState<SocVehicleStatus | "All">("All");

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return vehicleRows.filter((row) => {
      if (statusFilter !== "All" && row.status !== statusFilter) return false;
      if (!q) return true;
      return [
        row.plateNumber,
        row.vehicleType,
        VEHICLE_TYPE_LABELS[row.vehicleType],
        row.status,
        row.location,
        row.gateName,
        row.securityStatus,
        row.driverName,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [vehicleRows, statusFilter, searchTerm]);

  return (
    <div className="space-y-5" aria-label="Vehicle Intelligence Tab">
      <PageHeader
        title="Vehicles"
        description="Press a vehicle to see its visits, pictures and incidents."
        action={
          <>
            {onOpenBlacklistDrawer && (
              <Button type="button" variant="outline" size="sm" onClick={onOpenBlacklistDrawer}>
                <ShieldAlert className="size-4 text-[var(--ops-critical)]" aria-hidden="true" />
                Blacklist
              </Button>
            )}
            {onOpenRegistryDrawer && (
              <Button type="button" size="sm" onClick={onOpenRegistryDrawer}>
                <Plus className="size-4" aria-hidden="true" />
                Manage Registry
              </Button>
            )}
          </>
        }
      />
      <StatRow
        label="Vehicle figures"
        stats={[
          {
            label: "All vehicles",
            details: () => rowTable(vehicleRows),
            value: vehicleRows.length,
            icon: Car,
            tone: "navy",
            onClick: () => setStatusFilter("All"),
          },
          ...STATUSES.map(([label, tone, icon]) => ({
            label,
            icon,
            tone,
            value: vehicleRows.filter((r) => r.status === label).length,
            details: () => rowTable(vehicleRows.filter((r) => r.status === label)),
            alert: label === "Blocked" && vehicleRows.some((r) => r.status === label),
            onClick: () => setStatusFilter(label),
          })),
        ]}
      />
      {vehicleRows.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2">
          <ChartPanel title="Where vehicles are">
            <ShareBar
              parts={STATUSES.map(([label, tone]) => ({
                label,
                tone,
                count: vehicleRows.filter((r) => r.status === label).length,
              }))}
            />
          </ChartPanel>
          <ChartPanel title="By type">
            <BarList
              items={countNames(vehicleRows.map((r) => VEHICLE_TYPE_LABELS[r.vehicleType]))}
            />
          </ChartPanel>
        </div>
      )}
      <section className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
        {/* Status Toggle Pills + Search */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_FILTERS.map((st) => {
              const active = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border/80 bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  }`}
                >
                  {st}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(e) => onSearchTermChange(e.target.value)}
              placeholder="Search vehicle plate, gate, security status..."
              aria-label="Search vehicle directory"
              className="h-8 pl-8 text-xs"
            />
          </div>
        </div>
      </section>

      {/* Clean Vehicle Intelligence Table */}
      <section className="rounded-xl border border-border/80 bg-card shadow-2xs overflow-hidden">
        <div className="max-h-[36rem] overflow-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead className={opsTableHead}>
              <tr>
                <th className="px-4 py-3">Vehicle Number</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Entry Time</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Gate</th>
                <th className="px-4 py-3">Security Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {filtered.length > 0 ? (
                filtered.map((row) => (
                  <tr
                    key={row.key}
                    onClick={() => onSelectVehicle(row.plateNumber)}
                    className="cursor-pointer transition-colors hover:bg-muted/40"
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectVehicle(row.plateNumber);
                        }}
                        className="font-mono text-xs font-bold text-primary hover:underline"
                      >
                        {row.plateNumber}
                      </button>
                      <div className="text-[10px] text-muted-foreground">{row.driverName}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className="text-[10px]">
                        {VEHICLE_TYPE_LABELS[row.vehicleType]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${STATUS_BADGE[row.status]}`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-foreground">
                      {row.entryTime
                        ? new Date(row.entryTime).toLocaleString("en-IN", {
                            dateStyle: "short",
                            timeStyle: "short",
                          })
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-foreground">{row.location}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                      {row.gateName}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-[11px] font-medium ${
                          row.isBlacklisted
                            ? "text-rose-700 dark:text-rose-400"
                            : row.securityStatus.includes("Pending")
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-foreground"
                        }`}
                      >
                        {row.securityStatus}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-xs text-muted-foreground">
                    No vehicles match the active status or search filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
