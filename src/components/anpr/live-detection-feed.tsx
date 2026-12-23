import {
  Activity,
  AlertTriangle,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  Filter,
  MapPin,
  Radio,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useANPR } from "@/lib/anpr/anpr-context";
import type { DetectionRecord, VehicleType, VerificationStatus } from "@/lib/anpr/anpr-types";
import { DetectionDetailsModal } from "./detection-details-modal";

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: "ALL", label: "All Statuses" },
  { value: "verified", label: "Verified Only" },
  { value: "review_recommended", label: "Review Recommended" },
  { value: "manual_verification_required", label: "Needs Manual Review" },
  { value: "manually_corrected", label: "Manually Corrected" },
];

const VEHICLE_FILTERS: Array<{ value: string; label: string }> = [
  { value: "ALL", label: "All Vehicles" },
  { value: "Car", label: "Cars" },
  { value: "SUV", label: "SUVs" },
  { value: "Truck", label: "Trucks" },
  { value: "Bus", label: "Buses" },
  { value: "Motorcycle", label: "Motorcycles" },
  { value: "Van", label: "Vans" },
  { value: "Commercial", label: "Commercial" },
];

export function LiveDetectionFeed({
  onSelectCamera,
  onSelectDetection,
  onSelectVehicle,
}: {
  onSelectCamera?: (cameraId: string) => void;
  onSelectDetection?: (detection: DetectionRecord) => void;
  onSelectVehicle?: ((plateNumber: string) => void) | undefined;
}) {
  const {
    detections,
    unreviewedCount,
    isProcessingActive,
    markVerificationStatus,
    deleteDetection,
    clearDetections,
    triggerManualTestDetection,
  } = useANPR();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [vehicleFilter, setVehicleFilter] = useState("ALL");
  const [selectedDetection, setSelectedDetection] = useState<DetectionRecord | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return detections.filter((item) => {
      if (statusFilter !== "ALL" && item.verificationStatus !== statusFilter) return false;
      if (vehicleFilter !== "ALL" && item.vehicleType !== vehicleFilter) return false;
      if (!q) return true;
      return [
        item.plateNumber,
        item.rawOcrText,
        item.vehicleType,
        item.vehicleColor,
        item.cameraName,
        item.cameraId,
        item.zone,
        item.cameraLocation,
      ].some((f) => f.toLowerCase().includes(q));
    });
  }, [detections, search, statusFilter, vehicleFilter]);

  const kpis = useMemo(() => {
    let high = 0;
    let med = 0;
    let low = 0;
    for (const d of detections) {
      if (d.confidenceTier === "high") high += 1;
      else if (d.confidenceTier === "medium") med += 1;
      else low += 1;
    }
    return { total: detections.length, high, med, low };
  }, [detections]);

  return (
    <section className="space-y-4" aria-label="Live detection feed">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
              Live ANPR Detections
            </h1>
            <Badge
              variant="outline"
              className={`font-mono text-[10px] uppercase ${
                isProcessingActive
                  ? "border-sky-400/40 bg-sky-400/10 text-sky-700 dark:text-sky-300"
                  : "border-ops-positive/40 bg-ops-positive/10 text-ops-positive"
              }`}
            >
              <span
                className={`mr-1.5 size-1.5 rounded-full ${
                  isProcessingActive ? "animate-ping bg-sky-400" : "bg-ops-positive"
                }`}
              />
              {isProcessingActive ? "AI Processing…" : "Realtime Active"}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            Continuous vehicle detection, Indian registration plate extraction, confidence scoring,
            and forensic cropping.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void triggerManualTestDetection()}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            Trigger Test Frame
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground"
            onClick={clearDetections}
            disabled={detections.length === 0}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Clear
          </Button>
        </div>
      </div>

      {/* KPI summary strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border/80 bg-card p-3">
          <p className="text-[11px] text-muted-foreground">Total Detections</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
            {kpis.total}
          </p>
        </div>
        <div className="rounded-lg border border-border/80 bg-card p-3">
          <p className="text-[11px] text-muted-foreground">High Conf (90–100%)</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-ops-positive">
            {kpis.high}
          </p>
        </div>
        <div className="rounded-lg border border-border/80 bg-card p-3">
          <p className="text-[11px] text-muted-foreground">Medium Conf (75–89%)</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-ops-warning">
            {kpis.med}
          </p>
        </div>
        <div className="rounded-lg border border-border/80 bg-card p-3">
          <p className="text-[11px] text-muted-foreground">Needs Manual Review (&lt;75%)</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-destructive">
            {unreviewedCount}
          </p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-2.5 rounded-lg border border-border/80 bg-card p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-0 flex-1 sm:min-w-48">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search plate, vehicle, camera or location…"
            aria-label="Search detections"
            className="h-8 bg-ops-panel pl-8 text-xs"
          />
        </div>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-8 w-44 bg-ops-panel text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_FILTERS.map((s) => (
              <SelectItem key={s.value} value={s.value} className="text-xs">
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={vehicleFilter} onValueChange={setVehicleFilter}>
          <SelectTrigger className="h-8 w-36 bg-ops-panel text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VEHICLE_FILTERS.map((v) => (
              <SelectItem key={v.value} value={v.value} className="text-xs">
                {v.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Detection Cards Feed */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border/80 bg-card p-10 text-center text-xs text-muted-foreground">
          No vehicle detections match the active filters.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => {
            const isHigh = item.confidence >= 90;
            const isMedium = item.confidence >= 75 && item.confidence < 90;
            const confBadgeClass = isHigh
              ? "border-ops-positive/40 bg-ops-positive/10 text-ops-positive"
              : isMedium
                ? "border-ops-warning/40 bg-ops-warning/10 text-ops-warning"
                : "border-destructive/40 bg-destructive/10 text-destructive";

            return (
              <article
                key={item.id}
                className="group flex flex-col justify-between overflow-hidden rounded-lg border border-border/80 bg-card transition-colors hover:border-primary/50"
              >
                {/* Top Image Strip: Vehicle Snapshot + Cropped Plate Inset */}
                <div className="relative aspect-video w-full overflow-hidden bg-black">
                  <img
                    src={item.vehicleSnapshotUrl}
                    alt={`Snapshot of ${item.plateNumber}`}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />

                  {/* Cropped Plate Inset */}
                  <div className="absolute bottom-2 left-2 max-w-[140px] overflow-hidden rounded border border-border/80 bg-background/95 p-1 shadow-md">
                    <img
                      src={item.plateSnapshotUrl}
                      alt={`Cropped ${item.plateNumber}`}
                      className="h-7 w-auto object-contain"
                    />
                  </div>

                  {/* Confidence Pill Top-Right */}
                  <div className="absolute right-2 top-2 flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 font-mono text-[9px] font-bold ${confBadgeClass}`}
                    >
                      {item.confidence}% CONF
                    </span>
                  </div>

                  {/* Camera ID Pill Top-Left */}
                  <div className="absolute left-2 top-2">
                    <span className="rounded-sm bg-background/85 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-foreground">
                      {item.cameraId}
                    </span>
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      {onSelectVehicle ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectVehicle(item.plateNumber);
                          }}
                          className="font-mono text-base font-bold tracking-wide text-primary hover:underline"
                        >
                          {item.plateNumber}
                        </button>
                      ) : (
                        <h3 className="font-mono text-base font-bold tracking-wide text-foreground">
                          {item.plateNumber}
                        </h3>
                      )}
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                        <Car className="size-3" aria-hidden="true" />
                        <span>
                          {item.vehicleColor} {item.vehicleType}
                        </span>
                      </p>
                    </div>

                    <Badge
                      variant="outline"
                      className={`capitalize text-[9px] font-mono ${
                        item.verificationStatus === "verified"
                          ? "border-ops-positive/40 text-ops-positive"
                          : item.verificationStatus === "manually_corrected"
                            ? "border-sky-400/40 text-sky-700 dark:text-sky-300"
                            : item.verificationStatus === "review_recommended"
                              ? "border-ops-warning/40 text-ops-warning"
                              : "border-destructive/40 text-destructive"
                      }`}
                    >
                      {item.verificationStatus.replace(/_/g, " ")}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-1 border-t border-border/60">
                    <span className="flex items-center gap-1 truncate max-w-[180px]">
                      <MapPin className="size-3 shrink-0" aria-hidden="true" />
                      {item.zone} · {item.cameraLocation}
                    </span>
                    <span className="font-mono">{item.detectionTimestamp.slice(11, 19)}</span>
                  </div>
                </div>

                {/* Card Actions Footer */}
                <div className="flex items-center justify-between border-t border-border/70 bg-ops-panel/60 px-3 py-2 text-xs">
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-[10px]"
                      onClick={() => {
                        setSelectedDetection(item);
                        onSelectDetection?.(item);
                      }}
                    >
                      <Eye className="mr-1 size-3" aria-hidden="true" />
                      Inspect
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-[10px] text-primary"
                      onClick={() => {
                        setSelectedDetection(item);
                        onSelectDetection?.(item);
                      }}
                    >
                      <Edit3 className="mr-1 size-3" aria-hidden="true" />
                      Correct OCR
                    </Button>
                  </div>

                  <div className="flex items-center gap-1">
                    {item.verificationStatus !== "verified" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-6 text-ops-positive hover:text-ops-positive"
                        title="Approve detection"
                        aria-label={`Approve ${item.plateNumber}`}
                        onClick={() => markVerificationStatus(item.id, "verified")}
                      >
                        <Check className="size-3.5" aria-hidden="true" />
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6 text-muted-foreground hover:text-destructive"
                      title="Delete record"
                      aria-label={`Delete ${item.plateNumber}`}
                      onClick={() => deleteDetection(item.id)}
                    >
                      <Trash2 className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Details & Correction Modal */}
      <DetectionDetailsModal
        detection={selectedDetection}
        open={Boolean(selectedDetection)}
        onOpenChange={(open) => {
          if (!open) setSelectedDetection(null);
        }}
      />
    </section>
  );
}
