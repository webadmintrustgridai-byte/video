import {
  AlertTriangle,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  History,
  Layers,
  MapPin,
  Maximize2,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useANPR } from "@/lib/anpr/anpr-context";
import type { DetectionRecord, VehicleType, VerificationStatus } from "@/lib/anpr/anpr-types";
import { normalizeIndianPlateNumber } from "@/lib/anpr/indian-plate-normalizer";

const VEHICLE_TYPES: VehicleType[] = [
  "Car",
  "SUV",
  "Truck",
  "Bus",
  "Motorcycle",
  "Van",
  "Auto Rickshaw",
  "Commercial",
  "Other",
];

const VERIFICATION_STATUSES: Array<{ value: VerificationStatus; label: string }> = [
  { value: "verified", label: "Verified (Auto-Approved)" },
  { value: "review_recommended", label: "Review Recommended" },
  { value: "manual_verification_required", label: "Manual Verification Required" },
  { value: "manually_corrected", label: "Manually Corrected" },
  { value: "rejected", label: "Rejected (False Positive)" },
];

export function DetectionDetailsModal({
  detection,
  open,
  onOpenChange,
}: {
  detection: DetectionRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { correctDetectionOcr, markVerificationStatus } = useANPR();

  const [activeTab, setActiveTab] = useState<"overview" | "correction" | "audit">("overview");
  const [editPlate, setEditPlate] = useState(detection?.plateNumber ?? "");
  const [editVehicleType, setEditVehicleType] = useState<VehicleType>(
    detection?.vehicleType ?? "Car",
  );
  const [editStatus, setEditStatus] = useState<VerificationStatus>(
    detection?.verificationStatus ?? "manually_corrected",
  );
  const [correctionReason, setCorrectionReason] = useState("");
  const [operatorName, setOperatorName] = useState("Security Officer");
  const [showOverlays, setShowOverlays] = useState(true);

  if (!detection) return null;

  const previewNorm = normalizeIndianPlateNumber(editPlate || detection.plateNumber);

  function handleSaveCorrection() {
    if (!detection) return;
    correctDetectionOcr(
      detection.id,
      editPlate || detection.plateNumber,
      editVehicleType,
      editStatus,
      correctionReason || "Operator manual review",
      operatorName || "Security Officer",
    );
    setActiveTab("overview");
  }

  function handleQuickVerify(status: VerificationStatus) {
    if (!detection) return;
    markVerificationStatus(detection.id, status);
  }

  const confidenceColor =
    detection.confidence >= 90
      ? "text-ops-positive border-ops-positive/40 bg-ops-positive/10"
      : detection.confidence >= 75
        ? "text-ops-warning border-ops-warning/45 bg-ops-warning/10"
        : "text-destructive border-destructive/50 bg-destructive/15";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto border-border bg-card p-0 text-foreground">
        <DialogHeader className="border-b border-border/80 px-5 py-4 pr-12 text-left sm:px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <DialogTitle className="text-base font-semibold">
              Vehicle Intelligence · {detection.plateNumber}
            </DialogTitle>
            <Badge
              variant="outline"
              className={`font-mono text-[10px] uppercase ${confidenceColor}`}
            >
              {detection.confidence}% Confidence
            </Badge>
            <Badge variant="secondary" className="font-mono text-[10px] uppercase">
              {detection.source === "real_ai" ? "Real AI Detection" : "Simulated"}
            </Badge>
          </div>
          <DialogDescription className="mt-0.5 text-xs">
            {detection.cameraName} ({detection.cameraId}) · {detection.zone} ·{" "}
            {detection.cameraLocation}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as typeof activeTab)}
          className="w-full"
        >
          <div className="border-b border-border/70 px-5 pt-2 sm:px-6">
            <TabsList className="bg-ops-panel text-xs">
              <TabsTrigger value="overview" className="text-xs">
                Snapshot & Forensics
              </TabsTrigger>
              <TabsTrigger value="correction" className="text-xs">
                <Edit3 className="mr-1.5 size-3.5" aria-hidden="true" />
                Operator Correction
              </TabsTrigger>
              <TabsTrigger value="audit" className="text-xs">
                <History className="mr-1.5 size-3.5" aria-hidden="true" />
                Audit Trail ({detection.auditTrail.length})
              </TabsTrigger>
            </TabsList>
          </div>

          {/* TAB 1: OVERVIEW & FORENSIC SNAPSHOTS */}
          <TabsContent value="overview" className="p-5 sm:p-6 space-y-5 mt-0">
            <div className="grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
              {/* Left: Full Vehicle Snapshot with BBox */}
              <div className="space-y-3">
                <div className="relative aspect-video overflow-hidden rounded-lg border border-border/80 bg-black">
                  <img
                    src={detection.vehicleSnapshotUrl}
                    alt={`Full vehicle snapshot for ${detection.plateNumber}`}
                    className="h-full w-full object-contain"
                  />

                  {/* Bounding box overlays */}
                  {showOverlays && (
                    <>
                      {/* Vehicle Bounding Box */}
                      <div
                        className="pointer-events-none absolute border-2 border-primary/90"
                        style={{
                          left: `${detection.vehicleBBox.x * 100}%`,
                          top: `${detection.vehicleBBox.y * 100}%`,
                          width: `${detection.vehicleBBox.width * 100}%`,
                          height: `${detection.vehicleBBox.height * 100}%`,
                        }}
                      >
                        <span className="absolute -top-5 left-0 rounded-t-sm bg-primary px-1.5 py-0.5 font-mono text-[9px] font-semibold text-primary-foreground">
                          {detection.vehicleColor} {detection.vehicleType}
                        </span>
                      </div>

                      {/* Plate Bounding Box */}
                      <div
                        className="pointer-events-none absolute border-2 border-ops-positive bg-ops-positive/10"
                        style={{
                          left: `${detection.plateBBox.x * 100}%`,
                          top: `${detection.plateBBox.y * 100}%`,
                          width: `${detection.plateBBox.width * 100}%`,
                          height: `${detection.plateBBox.height * 100}%`,
                        }}
                      >
                        <span className="absolute -bottom-5 left-0 rounded-b-sm bg-ops-positive px-1.5 py-0.5 font-mono text-[9px] font-bold text-background">
                          {detection.plateNumber}
                        </span>
                      </div>
                    </>
                  )}

                  <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 bg-background/80 text-[10px] backdrop-blur-sm"
                      onClick={() => setShowOverlays(!showOverlays)}
                    >
                      <Layers className="size-3" aria-hidden="true" />
                      {showOverlays ? "Hide BBox" : "Show BBox"}
                    </Button>
                    <a
                      href={detection.vehicleSnapshotUrl}
                      download={`vehicle_${detection.plateNumber.replace(/\s+/g, "_")}.jpg`}
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-border/80 bg-background/80 px-2 text-[10px] text-foreground backdrop-blur-sm hover:bg-secondary"
                    >
                      <Download className="size-3" aria-hidden="true" />
                      Save
                    </a>
                  </div>
                </div>

                {/* Cropped High-Resolution Plate Snapshot */}
                <div className="rounded-lg border border-border/80 bg-ops-panel p-3.5">
                  <div className="flex items-center justify-between pb-2">
                    <p className="text-xs font-semibold text-foreground">
                      Cropped Number Plate Snapshot
                    </p>
                    <span className="font-mono text-[10px] text-primary">
                      Preprocessed & Deskewed
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <div className="overflow-hidden rounded border border-border bg-black max-w-[240px]">
                      <img
                        src={detection.plateSnapshotUrl}
                        alt={`Cropped plate ${detection.plateNumber}`}
                        className="h-20 w-auto object-contain"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                      <p className="font-mono text-xl font-bold tracking-wider text-foreground">
                        {detection.plateNumber}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Raw OCR text:{" "}
                        <span className="font-mono text-foreground">{detection.rawOcrText}</span>
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Plate format:{" "}
                        <span className="capitalize text-foreground">{detection.formatType}</span>
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Forensic Metadata & Quick Verification */}
              <div className="flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="divide-y divide-border/60 rounded-md border border-border/80 bg-ops-panel/60 text-xs">
                    <div className="flex items-center justify-between px-3.5 py-2">
                      <span className="text-muted-foreground">Registration Plate</span>
                      <span className="font-mono font-bold text-foreground">
                        {detection.plateNumber}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2">
                      <span className="text-muted-foreground">Vehicle Classification</span>
                      <span className="font-medium text-foreground">
                        {detection.vehicleColor} {detection.vehicleType}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2">
                      <span className="text-muted-foreground">Detection Timestamp</span>
                      <span className="font-mono text-foreground">
                        {detection.detectionTimestamp.slice(0, 19).replace("T", " ")} UTC
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2">
                      <span className="text-muted-foreground">Camera / Zone</span>
                      <span className="text-foreground">
                        {detection.cameraId} · {detection.zone}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2">
                      <span className="text-muted-foreground">Confidence Score</span>
                      <span className="font-mono font-semibold text-foreground">
                        {detection.confidence}% ({detection.confidenceTier.toUpperCase()})
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3.5 py-2">
                      <span className="text-muted-foreground">Verification Status</span>
                      <span className="capitalize font-medium text-foreground">
                        {detection.verificationStatus.replace(/_/g, " ")}
                      </span>
                    </div>
                  </div>

                  {/* Quick Verification Actions */}
                  <div className="rounded-md border border-border/80 bg-ops-panel p-3 space-y-2">
                    <p className="text-xs font-semibold text-foreground">Operator Actions</p>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px] border-ops-positive/40 text-ops-positive hover:bg-ops-positive/10"
                        onClick={() => handleQuickVerify("verified")}
                      >
                        <Check className="size-3" aria-hidden="true" />
                        Approve Plate
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px] border-destructive/40 text-destructive hover:bg-destructive/10"
                        onClick={() => handleQuickVerify("rejected")}
                      >
                        <X className="size-3" aria-hidden="true" />
                        Flag / Reject
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          setEditPlate(detection.plateNumber);
                          setEditVehicleType(detection.vehicleType);
                          setActiveTab("correction");
                        }}
                      >
                        <Edit3 className="size-3" aria-hidden="true" />
                        Correct OCR
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="rounded-md border border-border/80 bg-ops-panel/50 p-3 text-[10px] text-muted-foreground">
                  <p className="font-semibold text-foreground flex items-center gap-1.5">
                    <ShieldAlert className="size-3.5 text-primary" aria-hidden="true" />
                    Chain of Custody & Audit Trail
                  </p>
                  <p className="mt-1 leading-4">
                    Any modification to vehicle registration or classification is logged permanently
                    with timestamp and operator ID.
                  </p>
                </div>
              </div>
            </div>
          </TabsContent>

          {/* TAB 2: OPERATOR MANUAL CORRECTION */}
          <TabsContent value="correction" className="p-5 sm:p-6 space-y-4 mt-0">
            <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-xs text-primary flex items-start gap-2">
              <Sparkles className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">Operator OCR Correction Mode</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Update misread alphanumeric characters, adjust vehicle classification, or override
                  confidence. Indian plate format normalization rules apply automatically.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-plate-num" className="text-xs">
                  Plate Registration Number *
                </Label>
                <Input
                  id="edit-plate-num"
                  value={editPlate}
                  onChange={(e) => setEditPlate(e.target.value.toUpperCase())}
                  placeholder="TN 09 CK 1482"
                  className="font-mono text-sm uppercase font-semibold"
                />
                {previewNorm.isValidIndianFormat ? (
                  <p className="flex items-center gap-1 text-[11px] text-ops-positive">
                    <CheckCircle2 className="size-3" aria-hidden="true" />
                    Valid format: {previewNorm.normalizedPlate} ({previewNorm.formatType})
                  </p>
                ) : (
                  <p className="flex items-center gap-1 text-[11px] text-ops-warning">
                    <AlertTriangle className="size-3" aria-hidden="true" />
                    Non-standard format: will be preserved as manual entry
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Vehicle Classification</Label>
                <Select
                  value={editVehicleType}
                  onValueChange={(v) => setEditVehicleType(v as VehicleType)}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VEHICLE_TYPES.map((type) => (
                      <SelectItem key={type} value={type} className="text-xs">
                        {type}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Verification Status</Label>
                <Select
                  value={editStatus}
                  onValueChange={(v) => setEditStatus(v as VerificationStatus)}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VERIFICATION_STATUSES.map((st) => (
                      <SelectItem key={st.value} value={st.value} className="text-xs">
                        {st.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="operator-name-input" className="text-xs">
                  Operator Signature
                </Label>
                <Input
                  id="operator-name-input"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="correction-reason" className="text-xs">
                Reason for Correction / Operator Notes *
              </Label>
              <Textarea
                id="correction-reason"
                rows={2}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="e.g. Corrected character 'O' to '0' on RTO slot; verified via front grill badge."
                className="text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-border/70 pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActiveTab("overview")}
              >
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={handleSaveCorrection}>
                Save Correction & Log Audit
              </Button>
            </div>
          </TabsContent>

          {/* TAB 3: AUDIT TRAIL */}
          <TabsContent value="audit" className="p-5 sm:p-6 space-y-3 mt-0">
            <div className="flex items-center justify-between pb-1">
              <h3 className="text-xs font-semibold text-foreground">Operator Audit Trail</h3>
              <span className="font-mono text-[10px] text-muted-foreground">
                {detection.auditTrail.length} modification
                {detection.auditTrail.length === 1 ? "" : "s"}
              </span>
            </div>

            {detection.auditTrail.length === 0 ? (
              <div className="rounded-md border border-dashed border-border/80 bg-ops-panel py-8 text-center text-xs text-muted-foreground">
                No manual modifications made. Initial automated AI detection intact.
              </div>
            ) : (
              <div className="divide-y divide-border/60 rounded-md border border-border/80 bg-ops-panel">
                {detection.auditTrail.map((entry) => (
                  <div key={entry.id} className="p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-primary">
                        {entry.operatorName} ({entry.operatorId})
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {entry.timestamp.slice(0, 19).replace("T", " ")}
                      </span>
                    </div>
                    <p className="text-foreground">
                      Changed{" "}
                      <span className="font-mono line-through text-muted-foreground">
                        {entry.previousValue}
                      </span>{" "}
                      →{" "}
                      <span className="font-mono font-bold text-ops-positive">
                        {entry.newValue}
                      </span>
                    </p>
                    <p className="text-[11px] text-muted-foreground italic">"{entry.reason}"</p>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
