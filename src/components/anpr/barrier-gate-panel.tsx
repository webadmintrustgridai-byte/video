import {
  AlertOctagon,
  CheckCircle2,
  Cpu,
  DoorOpen,
  Hourglass,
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
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import { useRegistry } from "@/lib/anpr/registry-context";
import type { CommandCenterGateMetric } from "@/lib/anpr/analytics-types";
import type { BarrierGateState, GateMode, GateStatus } from "@/lib/anpr/registry-types";

import { ChartPanel, ColumnChart, NoData } from "./ops-charts";
import { opsTime, PageHeader, StatRow } from "./ops-ui";

const gateTable = (gates: BarrierGateState[]) =>
  tableOf(gates, [
    ["Gate", (g) => g.name],
    ["Way", (g) => g.direction],
    ["Status", (g) => g.status.replace(/_/g, " ").toLowerCase()],
    ["Mode", (g) => g.mode.replace(/_/g, " ").toLowerCase()],
    ["Controller", (g) => (g.isRealHardware ? "Connected" : "Not connected")],
    ["Last action", (g) => g.lastAction],
    ["By", (g) => g.lastActionBy],
    ["Time", (g) => detailTime(g.lastActionAt)],
  ]);

export function BarrierGatePanel({
  gateMetrics = [],
}: {
  gateMetrics?: CommandCenterGateMetric[];
}) {
  const { barrierGates, operateGate, setGateMode, visits } = useRegistry();
  const gatesIn = (status: GateStatus) => barrierGates.filter((g) => g.status === status).length;
  const latest = visits
    .flatMap((v) => [
      ...(v.missingEntry
        ? []
        : [
            {
              key: `${v.id}-in`,
              plate: v.plateNumber,
              what: "came in",
              gate: v.entryCameraName,
              at: v.entryTimestamp,
            },
          ]),
      ...(v.exitTimestamp
        ? [
            {
              key: `${v.id}-out`,
              plate: v.plateNumber,
              what: "went out",
              gate: v.exitCameraName ?? "a gate",
              at: v.exitTimestamp,
            },
          ]
        : []),
    ])
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);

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
      <PageHeader
        title="Gate Operations"
        description="Open, close or hold each barrier. Every command is written down."
      />
      <p
        role="note"
        className="flex items-start gap-3 rounded-xl border border-border bg-card p-3 text-sm"
      >
        <Cpu className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        Gates marked “Simulated Barrier” only change on this screen. A real gate needs a
        supervisor’s PIN, and is never opened by itself.
      </p>
      <StatRow
        label="Gate figures"
        stats={[
          {
            label: "Gates",
            details: () => gateTable(barrierGates),
            value: barrierGates.length,
            icon: DoorOpen,
            tone: "navy",
          },
          {
            label: "Open",
            details: () => gateTable(barrierGates.filter((g) => g.status === "OPEN")),
            value: gatesIn("OPEN"),
            note: "now",
            icon: Unlock,
            tone: "success",
          },
          {
            label: "Closed",
            details: () => gateTable(barrierGates.filter((g) => g.status === "CLOSED")),
            value: gatesIn("CLOSED"),
            note: "now",
            icon: Lock,
          },
          {
            label: "Held or locked",
            details: () =>
              gateTable(
                barrierGates.filter(
                  (g) => g.status === "HOLD_CLOSED" || g.status === "EMERGENCY_LOCKED",
                ),
              ),
            value: gatesIn("HOLD_CLOSED") + gatesIn("EMERGENCY_LOCKED"),
            icon: AlertOctagon,
            alert: gatesIn("EMERGENCY_LOCKED") > 0,
            tone: "warning",
          },
          {
            label: "Vehicles waiting",
            details: () =>
              tableOf(gateMetrics, [
                ["Gate", (g) => g.name],
                ["Zone", (g) => g.zone],
                ["Waiting", (g) => g.queueLength],
                ["In", (g) => g.inCount],
                ["Out", (g) => g.outCount],
                ["Busiest hour", (g) => g.peakHour],
              ]),
            value: gateMetrics.reduce((n, g) => n + g.queueLength, 0),
            note: "at all gates",
            icon: Hourglass,
            tone: "info",
          },
        ]}
      />
      <div className="grid gap-5 md:grid-cols-2">
        <ChartPanel title="In and out" note="Vehicles by gate, today">
          <ColumnChart
            labelTitle="Gate"
            data={gateMetrics.map((g) => ({ label: g.gateCode, in: g.inCount, out: g.outCount }))}
            series={[
              { key: "in", name: "In" },
              { key: "out", name: "Out" },
            ]}
          />
        </ChartPanel>
        <ChartPanel title="Latest entries and exits">
          {latest.length === 0 ? (
            <NoData>No vehicle has come in or gone out yet.</NoData>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {latest.map((m) => (
                <li key={m.key} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">
                    <span className="font-medium">{m.plate}</span> {m.what} at {m.gate}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{opsTime(m.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </ChartPanel>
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

                  <Badge
                    variant="outline"
                    className={`font-mono text-[10px] font-bold ${statusColor}`}
                  >
                    {gate.status}
                  </Badge>
                </div>

                <div className="mt-3 space-y-2 text-xs">
                  <div>
                    <h2 className="font-semibold text-foreground">{gate.name}</h2>
                    <p className="text-[11px] text-muted-foreground">
                      Paired Camera: <span className="font-mono font-medium">{gate.cameraId}</span>{" "}
                      · Direction:{" "}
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
                        onClick={() => setGateMode(gate.gateId, "AUTOMATIC", "Security Operator")}
                      >
                        Auto (ANPR)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={gate.mode === "MANUAL" ? "secondary" : "ghost"}
                        className="h-6 px-2 text-[10px]"
                        onClick={() => setGateMode(gate.gateId, "MANUAL", "Security Operator")}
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
      <Dialog
        open={Boolean(authDialogGate)}
        onOpenChange={(open) => !open && setAuthDialogGate(null)}
      >
        <DialogContent className="max-w-md border-border/80 bg-card text-foreground">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <KeyRound className="size-4 text-amber-700 dark:text-amber-400" />
              Physical Hardware Authentication Required
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {authDialogGate?.gate.name} is connected to a physical hardware controller. Execution
              of <span className="font-bold text-foreground">{authDialogGate?.action}</span>{" "}
              requires an authorized supervisor security PIN.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] text-amber-700 dark:text-amber-300">
              Enter your site-issued supervisor barrier authorization PIN. Every override is
              recorded in the immutable security audit trail.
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
