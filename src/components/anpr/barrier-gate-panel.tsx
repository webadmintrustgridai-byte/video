import {
  AlertOctagon,
  CheckCircle2,
  Cpu,
  KeyRound,
  Lock,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Unlock,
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
import { useRegistry } from "@/lib/anpr/registry-context";
import type { BarrierGateState, GateMode } from "@/lib/anpr/registry-types";

export function BarrierGatePanel() {
  const { barrierGates, operateGate, setGateMode } = useRegistry();

  const [authDialogGate, setAuthDialogGate] = useState<{
    gate: BarrierGateState;
    action: "OPEN" | "CLOSE" | "HOLD_CLOSED" | "EMERGENCY_LOCK";
  } | null>(null);
  const [operatorPin, setOperatorPin] = useState("");
  const [overrideReason, setOverrideReason] = useState("");

  function handleTriggerAction(
    gate: BarrierGateState,
    action: "OPEN" | "CLOSE" | "HOLD_CLOSED" | "EMERGENCY_LOCK",
  ) {
    if (gate.isRealHardware) {
      setAuthDialogGate({ gate, action });
      setOperatorPin("");
      setOverrideReason("");
      return;
    }

    // Simulated barrier: executes directly without hardware PIN check
    operateGate(
      gate.gateId,
      action,
      "Security Operator",
      undefined,
      "Manual simulated control command",
    );
  }

  function handleConfirmHardwareAction() {
    if (!authDialogGate) return;
    operateGate(
      authDialogGate.gate.gateId,
      authDialogGate.action,
      "Security Supervisor (Authenticated)",
      operatorPin,
      overrideReason || "Physical hardware gate manual actuation",
    );
    setAuthDialogGate(null);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Barrier Gate Control Systems
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Perimeter barrier controllers · Automated ANPR clearance, manual override & hardware authentication security
          </p>
        </div>
      </div>

      {/* Hardware vs Simulation Notice */}
      <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 text-xs">
        <div className="flex items-start gap-3">
          <Cpu className="size-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-foreground">
              Physical Hardware vs Simulated Barrier Architecture
            </p>
            <p className="leading-relaxed text-muted-foreground">
              Simulated gate barriers actuate immediately with synthetic mechanical feedback for testing. Real physical gate controllers enforce an authenticated operator authorization PIN (e.g. <span className="font-mono text-primary font-bold">9944</span>) and hardware confirmation handshake to prevent unauthorized perimeter breaches.
            </p>
          </div>
        </div>
      </div>

      {/* Gates Grid */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {barrierGates.map((gate) => {
          const isOpen = gate.status === "OPEN";
          const isHoldClosed = gate.status === "HOLD_CLOSED";
          const isEmergency = gate.status === "EMERGENCY_LOCKED";
          const isClosed = gate.status === "CLOSED";

          const statusColor = isOpen
            ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
            : isHoldClosed || isEmergency
              ? "border-destructive/60 bg-destructive/15 text-destructive"
              : "border-border bg-ops-panel text-muted-foreground";

          return (
            <article
              key={gate.gateId}
              className="flex flex-col justify-between rounded-lg border border-border/80 bg-card p-4 transition-colors hover:border-border"
            >
              <div>
                <div className="flex items-center justify-between border-b border-border/70 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-foreground">
                      {gate.gateId}
                    </span>
                    <Badge
                      variant="outline"
                      className={
                        gate.isRealHardware
                          ? "border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-bold text-[9px]"
                          : "border-border bg-ops-panel text-[9px] text-muted-foreground"
                      }
                    >
                      {gate.isRealHardware ? "Physical Hardware" : "Simulated Barrier"}
                    </Badge>
                  </div>

                  <Badge variant="outline" className={`font-mono text-[10px] font-bold ${statusColor}`}>
                    {gate.status}
                  </Badge>
                </div>

                <div className="mt-3 space-y-2 text-xs">
                  <div>
                    <h2 className="font-semibold text-foreground">{gate.name}</h2>
                    <p className="text-[11px] text-muted-foreground">
                      Paired Camera: <span className="font-mono font-medium">{gate.cameraId}</span> · Direction:{" "}
                      <span className="font-medium text-foreground">{gate.direction}</span>
                    </p>
                  </div>

                  {/* Mode Selector */}
                  <div className="flex items-center justify-between rounded border border-border/60 bg-ops-panel/60 px-2.5 py-1.5">
                    <span className="text-[11px] text-muted-foreground">Mode:</span>
                    <div className="inline-flex gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant={gate.mode === "AUTOMATIC" ? "secondary" : "ghost"}
                        className="h-6 px-2 text-[10px]"
                        onClick={() =>
                          setGateMode(
                            gate.gateId,
                            "AUTOMATIC",
                            "Security Operator",
                          )
                        }
                      >
                        Auto (ANPR)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={gate.mode === "MANUAL" ? "secondary" : "ghost"}
                        className="h-6 px-2 text-[10px]"
                        onClick={() =>
                          setGateMode(
                            gate.gateId,
                            "MANUAL",
                            "Security Operator",
                          )
                        }
                      >
                        Manual
                      </Button>
                    </div>
                  </div>

                  <div className="text-[10px] text-muted-foreground">
                    Last command: {gate.lastAction} ({gate.lastActionBy})
                  </div>
                </div>
              </div>

              {/* Action Controls */}
              <div className="mt-4 grid grid-cols-2 gap-1.5 border-t border-border/70 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
                  disabled={isOpen}
                  onClick={() => handleTriggerAction(gate, "OPEN")}
                >
                  <Unlock className="mr-1.5 size-3.5" />
                  Open Barrier
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs border-border/70"
                  disabled={isClosed}
                  onClick={() => handleTriggerAction(gate, "CLOSE")}
                >
                  <Lock className="mr-1.5 size-3.5" />
                  Close Barrier
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs border-ops-warning/50 text-ops-warning hover:bg-ops-warning/10"
                  disabled={isHoldClosed}
                  onClick={() => handleTriggerAction(gate, "HOLD_CLOSED")}
                >
                  Hold Closed
                </Button>

                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={isEmergency}
                  onClick={() => handleTriggerAction(gate, "EMERGENCY_LOCK")}
                >
                  Emergency Lock
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Hardware Authorization Dialog */}
      <Dialog open={Boolean(authDialogGate)} onOpenChange={(open) => !open && setAuthDialogGate(null)}>
        <DialogContent className="max-w-md border-border/80 bg-card text-foreground">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <KeyRound className="size-4 text-amber-700 dark:text-amber-400" />
              Physical Hardware Authentication Required
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {authDialogGate?.gate.name} is connected to a physical hardware controller. Execution of{" "}
              <span className="font-bold text-foreground">{authDialogGate?.action}</span> requires an authorized supervisor security PIN.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-700 dark:text-amber-300">
              Authorized PINs for test environment: <span className="font-mono font-bold">9944</span> or <span className="font-mono font-bold">8822</span>.
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Security Authorization PIN</Label>
              <Input
                type="password"
                value={operatorPin}
                onChange={(e) => setOperatorPin(e.target.value)}
                placeholder="Enter 4-digit PIN"
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Command Reason / Dispatch Authorization</Label>
              <Input
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Fire alarm dispatch / VIP motorcade passage"
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAuthDialogGate(null)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmHardwareAction}
              disabled={!operatorPin.trim()}
              className="text-xs"
            >
              Authorize & Actuate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
