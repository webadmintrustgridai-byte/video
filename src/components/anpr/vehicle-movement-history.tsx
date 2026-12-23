import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Filter,
  History,
  MapPin,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import type { VehicleMovementRecord } from "@/lib/anpr/registry-types";

export function VehicleMovementHistory({
  onSelectVehicle,
}: {
  onSelectVehicle?: ((plateNumber: string) => void) | undefined;
} = {}) {
  const { visits } = useRegistry();
  const { cameras } = useCameraPlatform();

  const [searchPlate, setSearchPlate] = useState("");
  const [cameraFilter, setCameraFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [dateFilter, setDateFilter] = useState(""); // YYYY-MM-DD
  const [previewSnapshot, setPreviewSnapshot] = useState<{
    url: string;
    title: string;
    time: string;
  } | null>(null);

  const filteredVisits = useMemo(() => {
    const q = searchPlate.trim().toLowerCase();
    return visits.filter((v) => {
      if (
        cameraFilter !== "ALL" &&
        v.entryCameraId !== cameraFilter &&
        v.exitCameraId !== cameraFilter
      ) {
        return false;
      }
      if (categoryFilter !== "ALL" && v.vehicleCategory !== categoryFilter) {
        return false;
      }
      if (statusFilter !== "ALL" && v.status !== statusFilter) {
        return false;
      }
      if (dateFilter) {
        const entryDate = v.entryTimestamp.slice(0, 10);
        const exitDate = v.exitTimestamp?.slice(0, 10);
        if (entryDate !== dateFilter && exitDate !== dateFilter) {
          return false;
        }
      }
      if (!q) return true;
      return [
        v.plateNumber,
        v.ownerName ?? "",
        v.departmentOrFlat ?? "",
        v.entryCameraName,
        v.exitCameraName ?? "",
      ].some((f) => f.toLowerCase().includes(q));
    });
  }, [visits, searchPlate, cameraFilter, categoryFilter, statusFilter, dateFilter]);

  function exportCsv() {
    const headers = [
      "Visit ID",
      "Plate Number",
      "Category",
      "Owner",
      "Entry Time",
      "Entry Gate",
      "Exit Time",
      "Exit Gate",
      "Duration (Mins)",
      "Parking Charge (INR)",
      "Status",
    ];

    const rows = filteredVisits.map((v) => [
      v.id,
      v.plateNumber,
      v.vehicleCategory,
      `"${v.ownerName || ""}"`,
      v.entryTimestamp,
      `"${v.entryCameraName}"`,
      v.exitTimestamp || "ACTIVE",
      `"${v.exitCameraName || ""}"`,
      v.durationMinutes || 0,
      v.parkingCharge,
      v.status,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `vehicle_movement_history_${new Date().toISOString().slice(0, 10)}.csv`,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Vehicle Movement History
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Complete chronological access audit · Inbound/outbound snapshots, durations, fee
            settlements & overstay tracking
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={exportCsv}
          className="gap-2 border-border/80 text-xs"
        >
          <Download className="size-4" aria-hidden="true" />
          Export CSV History
        </Button>
      </div>

      {/* Multi-faceted Search & Filter Bar */}
      <div className="grid gap-3 rounded-lg border border-border/80 bg-card p-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2">
          <Search
            className="absolute left-3 top-2.5 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={searchPlate}
            onChange={(e) => setSearchPlate(e.target.value)}
            placeholder="Search license plate, owner, flat, camera..."
            className="h-9 border-border/70 bg-ops-panel pl-9 text-xs"
          />
        </div>

        <div>
          <Select value={cameraFilter} onValueChange={setCameraFilter}>
            <SelectTrigger className="h-9 border-border/70 bg-ops-panel text-xs">
              <SelectValue placeholder="All Cameras" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Cameras</SelectItem>
              {cameras.map((c) => (
                <SelectItem key={c.id} value={c.cameraId}>
                  {c.cameraId} · {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="h-9 border-border/70 bg-ops-panel text-xs">
              <SelectValue placeholder="All Categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Categories</SelectItem>
              <SelectItem value="Resident">Resident</SelectItem>
              <SelectItem value="Employee">Employee</SelectItem>
              <SelectItem value="Visitor">Visitor</SelectItem>
              <SelectItem value="VIP">VIP</SelectItem>
              <SelectItem value="Delivery">Delivery</SelectItem>
              <SelectItem value="Contractor">Contractor</SelectItem>
              <SelectItem value="Commercial">Commercial</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 border-border/70 bg-ops-panel text-xs">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              <SelectItem value="ACTIVE">Currently Parked</SelectItem>
              <SelectItem value="COMPLETED">Completed Trips</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Movement Timeline Table */}
      <div className="overflow-hidden rounded-lg border border-border/80 bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border/70 bg-ops-panel/80 text-[10px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Vehicle / Plate</th>
                <th className="px-3 py-3">Category & Owner</th>
                <th className="px-4 py-3">Inbound Entry Details</th>
                <th className="px-4 py-3">Outbound Exit Details</th>
                <th className="px-3 py-3">Parking Duration</th>
                <th className="px-3 py-3">Charge</th>
                <th className="px-3 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredVisits.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-xs text-muted-foreground">
                    No vehicle movement records match the selected parameters.
                  </td>
                </tr>
              ) : (
                filteredVisits.map((v) => {
                  const isActive = v.status === "ACTIVE";

                  return (
                    <tr key={v.id} className="transition-colors hover:bg-ops-panel/50">
                      <td className="px-4 py-3">
                        {onSelectVehicle ? (
                          <button
                            type="button"
                            onClick={() => onSelectVehicle(v.plateNumber)}
                            className="font-mono font-bold text-primary hover:underline"
                          >
                            {v.plateNumber}
                          </button>
                        ) : (
                          <div className="font-mono font-bold text-foreground">{v.plateNumber}</div>
                        )}
                        <div className="text-[10px] text-muted-foreground">
                          {v.vehicleColor} · {v.vehicleType}
                        </div>
                      </td>

                      <td className="px-3 py-3">
                        <p className="font-medium text-foreground">{v.ownerName || "Visitor"}</p>
                        <Badge
                          variant="outline"
                          className="mt-0.5 border-border bg-ops-panel text-[9px]"
                        >
                          {v.vehicleCategory}
                        </Badge>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewImageSafe(
                                v.entrySnapshotUrl,
                                `${v.plateNumber} Inbound Entry`,
                                v.entryTimestamp,
                              )
                            }
                            className="group relative block size-10 shrink-0 overflow-hidden rounded border border-border bg-black"
                          >
                            <img
                              src={v.entrySnapshotUrl}
                              alt="Entry snapshot"
                              className="size-full object-cover"
                            />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100">
                              <Eye className="size-3 text-white" />
                            </span>
                          </button>
                          <div>
                            <div className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                              <ArrowDownRight className="size-3" />
                              <span className="font-medium text-foreground">
                                {v.entryCameraName}
                              </span>
                            </div>
                            <p className="font-mono text-[10px] text-muted-foreground">
                              {new Date(v.entryTimestamp).toLocaleString("en-IN", {
                                dateStyle: "short",
                                timeStyle: "medium",
                              })}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        {v.exitTimestamp ? (
                          <div className="flex items-start gap-2.5">
                            {v.exitSnapshotUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewImageSafe(
                                    v.exitSnapshotUrl!,
                                    `${v.plateNumber} Outbound Exit`,
                                    v.exitTimestamp!,
                                  )
                                }
                                className="group relative block size-10 shrink-0 overflow-hidden rounded border border-border bg-black"
                              >
                                <img
                                  src={v.exitSnapshotUrl}
                                  alt="Exit snapshot"
                                  className="size-full object-cover"
                                />
                                <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100">
                                  <Eye className="size-3 text-white" />
                                </span>
                              </button>
                            )}
                            <div>
                              <div className="flex items-center gap-1 text-sky-700 dark:text-sky-400">
                                <ArrowUpRight className="size-3" />
                                <span className="font-medium text-foreground">
                                  {v.exitCameraName}
                                </span>
                              </div>
                              <p className="font-mono text-[10px] text-muted-foreground">
                                {new Date(v.exitTimestamp).toLocaleString("en-IN", {
                                  dateStyle: "short",
                                  timeStyle: "medium",
                                })}
                              </p>
                            </div>
                          </div>
                        ) : (
                          <span className="font-mono text-[11px] text-primary">
                            Currently inside premises
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-3 font-mono tabular-nums">
                        {v.durationFormatted ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-foreground">{v.durationFormatted}</span>
                            {v.isOverstay && (
                              <Badge
                                variant="outline"
                                className="border-ops-warning/60 bg-ops-warning/15 px-1 py-0 text-[8px] font-bold text-ops-warning"
                              >
                                Overstay
                              </Badge>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>

                      <td className="px-3 py-3 font-mono tabular-nums">
                        {v.parkingCharge > 0 ? (
                          <span className="font-bold text-foreground">₹{v.parkingCharge}</span>
                        ) : (
                          <span className="text-muted-foreground">Free</span>
                        )}
                      </td>

                      <td className="px-3 py-3">
                        <Badge
                          variant="outline"
                          className={
                            isActive
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold"
                              : "border-border bg-ops-panel text-muted-foreground"
                          }
                        >
                          {v.status}
                        </Badge>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Snapshot Preview Dialog */}
      <Dialog
        open={Boolean(previewSnapshot)}
        onOpenChange={(open) => {
          if (!open) setPreviewSnapshot(null);
        }}
      >
        <DialogContent className="max-w-2xl border-border/80 bg-card p-4 text-foreground">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">{previewSnapshot?.title}</DialogTitle>
          </DialogHeader>
          <div className="relative aspect-video w-full overflow-hidden rounded bg-black">
            {previewSnapshot && (
              <img
                src={previewSnapshot.url}
                alt={previewSnapshot.title}
                className="size-full object-contain"
              />
            )}
            <div className="absolute bottom-2 left-2 rounded bg-black/80 px-2 py-1 font-mono text-[10px] text-white">
              Timestamp: {previewSnapshot?.time}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );

  function setPreviewImageSafe(url: string, title: string, time: string) {
    setPreviewSnapshot({ url, title, time });
  }
}
