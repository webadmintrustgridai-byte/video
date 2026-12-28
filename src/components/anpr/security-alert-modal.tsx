import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Radio,
  ShieldAlert,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useState } from "react";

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
import { useAuth } from "@/lib/anpr/auth-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import type { SecurityAlert } from "@/lib/anpr/registry-types";

export function SecurityAlertModal() {
  const {
    activeFullScreenAlert,
    dismissFullScreenAlert,
    acknowledgeAlert,
    resolveAlert,
    operateGate,
    barrierGates,
    isAudioMuted,
    toggleAudioMute,
  } = useRegistry();

  const { currentUser, hasPermission } = useAuth();
  const canResolve = hasPermission("alerts:resolve");
  const canOverride = hasPermission("gates:override");
  const actorName = currentUser?.fullName || "Security Operator";

  const [isResolvePromptOpen, setIsResolvePromptOpen] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [operatorPin, setOperatorPin] = useState("");
  const [isOverrideOpen, setIsOverrideOpen] = useState(false);

  if (!activeFullScreenAlert) {
    return null;
  }

  const alert = activeFullScreenAlert;
  const isCritical = alert.threatLevel === "Critical";

  // Find associated gate if applicable
  const matchingGate = barrierGates.find((g) => g.cameraId === alert.cameraId);

  function handleAcknowledge() {
    acknowledgeAlert(alert.id, actorName);
    dismissFullScreenAlert();
  }

  function handleConfirmResolve() {
    if (!canResolve) return;
    resolveAlert(alert.id, resolutionNotes || "Security perimeter clearance verified", actorName);
    setIsResolvePromptOpen(false);
    dismissFullScreenAlert();
  }

  function handleEmergencyUnlock() {
    if (!canOverride) return;
    if (matchingGate) {
      operateGate(
        matchingGate.gateId,
        "OPEN",
        actorName,
        operatorPin || undefined,
        "Emergency security clearance override",
      );
    }
    setIsOverrideOpen(false);
    setOperatorPin("");
  }

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md">
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Security Alert: Blacklisted Vehicle Detected"
          className="relative w-full max-w-2xl overflow-hidden rounded-xl border-2 border-destructive bg-card shadow-2xl animate-in fade-in-50 zoom-in-95"
        >
          {/* Top Flashing Threat Banner */}
          <div
            className={`flex items-center justify-between px-6 py-4 text-white ${
              isCritical
                ? "bg-destructive animate-pulse"
                : "bg-ops-warning text-white dark:text-black"
            }`}
          >
            <div className="flex items-center gap-3">
              <AlertOctagon className="size-6 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wide">
                  SECURITY ALERT: BLACKLISTED VEHICLE DETECTED
                </h2>
                <p className="text-[11px] opacity-90">
                  Perimeter Access Violation · Threat Level: {alert.threatLevel.toUpperCase()}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={toggleAudioMute}
                className="size-8 text-white hover:bg-black/20"
                title={isAudioMuted ? "Unmute alarm audio" : "Mute alarm audio"}
                aria-label={isAudioMuted ? "Unmute alarm audio" : "Mute alarm audio"}
              >
                {isAudioMuted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={dismissFullScreenAlert}
                className="size-8 text-white hover:bg-black/20"
                aria-label="Close alert preview"
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>

          <div className="p-6">
            {/* Snapshot & Plate Hero */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-border bg-black">
                <img
                  src={alert.snapshotUrl}
                  alt={`Alert snapshot ${alert.vehicleNumber}`}
                  className="size-full object-cover"
                />
                <div className="absolute bottom-2 left-2 rounded bg-black/80 px-2 py-0.5 font-mono text-[9px] text-white">
                  CAM: {alert.cameraId} · {alert.cameraName}
                </div>
              </div>

              <div className="flex flex-col justify-between space-y-3">
                <div className="space-y-1">
                  <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                    Target License Plate
                  </span>
                  <div className="rounded border-2 border-destructive bg-ops-panel px-3 py-2 text-center font-mono text-2xl font-bold tracking-widest text-foreground">
                    {alert.vehicleNumber}
                  </div>
                </div>

                <div className="rounded border border-destructive/40 bg-destructive/10 p-2.5 text-xs">
                  <p className="font-semibold text-destructive">BOLO / Incident Description:</p>
                  <p className="mt-1 text-foreground">{alert.reason}</p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-muted-foreground">Gate Location:</span>
                    <p className="font-medium text-foreground">{alert.location}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Detection Time:</span>
                    <p className="font-mono text-foreground">
                      {new Date(alert.detectionTimestamp).toLocaleTimeString("en-IN", {
                        hour12: false,
                      })}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Barrier Gate Automatic Status Strip */}
            <div className="mt-5 flex items-center justify-between rounded-lg border border-border/80 bg-ops-panel p-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-full bg-destructive/20 text-destructive">
                  <Lock className="size-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    AUTOMATIC ACTION: BOOM BARRIER HELD CLOSED
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {matchingGate
                      ? `${matchingGate.name} locked · Prevents vehicle entry`
                      : "Access barrier locked down for this perimeter zone"}
                  </p>
                </div>
              </div>

              {matchingGate && canOverride && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsOverrideOpen(true)}
                  className="h-7 text-xs border-destructive/50 text-destructive hover:bg-destructive/10"
                >
                  <Unlock className="mr-1 size-3" />
                  Override Barrier
                </Button>
              )}
            </div>

            {/* Operator Actions */}
            <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAcknowledge}
                className="text-xs"
              >
                Acknowledge Alert
              </Button>
              {canResolve && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => setIsResolvePromptOpen(true)}
                  className="text-xs"
                >
                  Resolve Security Incident
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Resolve Incident Prompt */}
      <Dialog open={isResolvePromptOpen} onOpenChange={setIsResolvePromptOpen}>
        <DialogContent className="max-w-md border-border/80 bg-card text-foreground">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">Resolve Security Incident</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Provide incident disposition notes to clear this alert from active incident logs.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2 text-xs">
            <Label className="text-xs">Resolution Notes</Label>
            <Input
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
              placeholder="e.g. Police dispatched / Driver identity confirmed / Turned away at gate"
              className="text-xs"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsResolvePromptOpen(false)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleConfirmResolve} className="text-xs">
              Confirm Resolution
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Emergency Barrier Override Dialog */}
      <Dialog open={isOverrideOpen} onOpenChange={setIsOverrideOpen}>
        <DialogContent className="max-w-sm border-border/80 bg-card text-foreground">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-destructive">
              Emergency Barrier Override
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {matchingGate?.isRealHardware
                ? "Physical hardware barrier requires your site-issued supervisor authorization PIN."
                : "Confirm manual barrier opening for this vehicle."}
            </DialogDescription>
          </DialogHeader>

          {matchingGate?.isRealHardware && (
            <div className="space-y-1 py-2 text-xs">
              <Label className="text-xs">Supervisor Authorization PIN</Label>
              <Input
                type="password"
                value={operatorPin}
                onChange={(e) => setOperatorPin(e.target.value)}
                placeholder="Enter 4-digit PIN"
                className="font-mono text-xs"
              />
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsOverrideOpen(false)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleEmergencyUnlock}
              className="text-xs"
            >
              Open Barrier
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
