import { waitText } from "@/lib/anpr/command-center-engine";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  DoorClosed,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Wifi,
  Wrench,
} from "lucide-react";

import type {
  CommandCenterGateMetric,
  CommandCenterRightPanelData,
  GateOperationalStatus,
} from "@/lib/anpr/analytics-types";

const GATE_STATE_BADGE: Record<
  GateOperationalStatus,
  { pill: string; dot: string; label: string }
> = {
  Open: {
    pill: "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]",
    label: "Open",
  },
  Busy: {
    pill: "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300",
    dot: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]",
    label: "Busy",
  },
  Maintenance: {
    pill: "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
    dot: "bg-sky-400",
    label: "Maintenance",
  },
  Closed: {
    pill: "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300",
    dot: "bg-rose-500",
    label: "Closed",
  },
};

function formatAlertClock(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "--:--";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function CommandCenterRightPanel({
  data,
  onSelectGate,
  onSelectVehicle,
  onOpenSecurityTab,
  onOpenBarrierControls,
  onOpenCameraHealth,
}: {
  data: CommandCenterRightPanelData;
  onSelectGate?: ((gate: CommandCenterGateMetric) => void) | undefined;
  onSelectVehicle?: ((plateNumber: string) => void) | undefined;
  onOpenSecurityTab?: (() => void) | undefined;
  onOpenBarrierControls?: (() => void) | undefined;
  onOpenCameraHealth?: (() => void) | undefined;
}) {
  const { gateStatuses, securityOverview, recentAlerts, systemHealth } = data;
  const totalQueue = gateStatuses.reduce((acc, g) => acc + g.queueLength, 0);

  return (
    <aside
      aria-label="Live Operations Sidebar"
      className="ops-glass-card flex flex-col gap-4 rounded-xl border border-border/80 p-4 xl:sticky xl:top-20 xl:max-h-[calc(100vh-5.75rem)] xl:overflow-y-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border/60 pb-3">
        <div className="flex items-center gap-2">
          <span className="flex size-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)] animate-pulse" />
          <div>
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-foreground">
              LIVE OPERATIONS
            </h2>
            <p className="text-[10px] text-muted-foreground">
              Perimeter gates, queues &amp; subsystem health
            </p>
          </div>
        </div>
        <span className="rounded border border-primary/35 bg-primary/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-primary">
          {totalQueue} Q
        </span>
      </div>

      {/* 1. Gate Status */}
      <section className="space-y-2" aria-label="Gate Status">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Gate Status
          </p>
          {onOpenBarrierControls && (
            <button
              type="button"
              onClick={onOpenBarrierControls}
              className="text-[10px] font-medium text-primary hover:underline"
            >
              Gate Controls
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1">
          {gateStatuses.map((gate) => {
            const st = GATE_STATE_BADGE[gate.status];
            return (
              <motion.button
                key={gate.cameraId}
                type="button"
                whileHover={{ x: 2 }}
                onClick={() => onSelectGate?.(gate)}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-ops-panel/70 px-3 py-2 text-left transition-colors hover:border-primary/45"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-foreground">
                      {gate.gateCode}
                    </span>
                    <span className="truncate text-[11px] text-muted-foreground">
                      · {gate.name}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[9px] text-muted-foreground">
                    {gate.inCount} IN / {gate.outCount} OUT · {gate.zone}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold ${st.pill}`}
                >
                  <span className={`size-1.5 rounded-full ${st.dot}`} />
                  {st.label}
                </span>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* 2. Current Queue & Live Waiting Time */}
      <section
        className="space-y-2 border-t border-border/60 pt-3"
        aria-label="Current Queue and Live Waiting Time"
      >
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Current Queue &amp; Live Wait
          </p>
          <span className="font-mono text-[9px] text-muted-foreground">arrival to check-in</span>
        </div>
        <div className="space-y-2 rounded-lg border border-border/70 bg-ops-panel/60 p-2.5">
          {gateStatuses.map((gate) => {
            const waitRatio = Math.min(100, Math.round((gate.avgWaitSeconds / 90) * 100));
            const waitBarColor =
              gate.avgWaitSeconds > 60
                ? "bg-rose-500"
                : gate.avgWaitSeconds > 35
                  ? "bg-amber-400"
                  : "bg-emerald-400";
            return (
              <div key={gate.cameraId} className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-medium text-foreground truncate">
                    {gate.gateCode} ({gate.queueLength} waiting)
                  </span>
                  <span className="font-mono font-semibold text-foreground tabular-nums">
                    <Clock className="mr-1 inline size-3 text-muted-foreground" />
                    {waitText(gate.avgWaitSeconds)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className={`h-full rounded-full transition-all ${waitBarColor}`}
                    style={{ width: `${Math.max(gate.status === "Closed" ? 0 : 8, waitRatio)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. Security Overview */}
      <section className="space-y-2 border-t border-border/60 pt-3" aria-label="Security Overview">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Security Overview
          </p>
          {onOpenSecurityTab && (
            <button
              type="button"
              onClick={onOpenSecurityTab}
              className="text-[10px] font-medium text-primary hover:underline"
            >
              Audit View
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2 text-center">
            <p className="font-mono text-base font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
              {securityOverview.checksCompleted}
            </p>
            <p className="text-[9px] text-muted-foreground leading-tight">Completed</p>
          </div>
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2 text-center">
            <p className="font-mono text-base font-bold text-amber-700 dark:text-amber-300 tabular-nums">
              {securityOverview.checksPending}
            </p>
            <p className="text-[9px] text-muted-foreground leading-tight">Pending</p>
          </div>
          <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-2 text-center">
            <p className="font-mono text-base font-bold text-rose-700 dark:text-rose-300 tabular-nums">
              {securityOverview.failedVerification}
            </p>
            <p className="text-[9px] text-muted-foreground leading-tight">Failed</p>
          </div>
        </div>
      </section>

      {/* 4. Recent Alerts */}
      <section
        className="space-y-2 border-t border-border/60 pt-3"
        aria-label="Recent Security Alerts"
      >
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Recent Alerts
          </p>
          <span className="font-mono text-[9px] text-rose-700 dark:text-rose-400">
            {recentAlerts.length} active log{recentAlerts.length === 1 ? "" : "s"}
          </span>
        </div>
        <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
          {recentAlerts.length > 0 ? (
            recentAlerts.slice(0, 6).map((alert) => {
              const sevStyle =
                alert.severity === "critical"
                  ? "border-rose-500/40 bg-rose-500/10"
                  : alert.severity === "warning"
                    ? "border-amber-500/35 bg-amber-500/10"
                    : "border-border/70 bg-ops-panel/70";
              return (
                <div
                  key={alert.id}
                  className={`rounded-lg border px-2.5 py-2 text-left ${sevStyle}`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-tight text-foreground">
                      <ShieldAlert className="size-3 text-rose-700 dark:text-rose-400 shrink-0" />
                      {alert.category}
                    </span>
                    <span className="font-mono text-[9px] text-muted-foreground">
                      {formatAlertClock(alert.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[10px] font-medium text-foreground">
                    {onSelectVehicle ? (
                      <button
                        type="button"
                        onClick={() => onSelectVehicle(alert.plateNumber)}
                        className="font-mono font-semibold text-primary hover:underline"
                      >
                        {alert.plateNumber}
                      </button>
                    ) : (
                      alert.plateNumber
                    )}{" "}
                    · {alert.location}
                  </p>
                  <p className="mt-0.5 truncate text-[9px] text-muted-foreground">{alert.title}</p>
                </div>
              );
            })
          ) : (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-[10px] text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>Zero active perimeter threats or expired permits.</span>
            </div>
          )}
        </div>
      </section>

      {/* 5. System Health */}
      <section className="space-y-2 border-t border-border/60 pt-3" aria-label="System Health">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            System Health
          </p>
          {onOpenCameraHealth && (
            <button
              type="button"
              onClick={onOpenCameraHealth}
              className="text-[10px] font-medium text-primary hover:underline"
            >
              Diagnostics
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <Camera className="size-3 text-primary" />
              <span>ANPR Cameras</span>
            </div>
            <p className="mt-1 font-mono text-xs font-bold text-foreground">
              {systemHealth.anprCamerasOnline}/{systemHealth.anprCamerasTotal} Online
            </p>
          </div>
          <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <DoorClosed className="size-3 text-primary" />
              <span>Barrier Status</span>
            </div>
            <p className="mt-1 font-mono text-xs font-bold text-foreground">
              {systemHealth.barriersOperational}/{systemHealth.barriersTotal} Ready
            </p>
          </div>
          <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <Wifi className="size-3 text-primary" />
              <span>Network Status</span>
            </div>
            <p className="mt-1 font-mono text-xs font-bold text-foreground flex items-center gap-1">
              {systemHealth.networkStatus}
              <span className="text-[9px] font-normal text-muted-foreground">
                ({systemHealth.avgLatencyMs}ms)
              </span>
            </p>
          </div>
          <div className="rounded-lg border border-border/70 bg-ops-panel/60 p-2">
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <Cpu className="size-3 text-primary" />
              <span>Sensors Online</span>
            </div>
            <p className="mt-1 font-mono text-xs font-bold text-foreground">
              {systemHealth.sensorsOnline}/{systemHealth.sensorsTotal} Active
            </p>
          </div>
        </div>
        {systemHealth.barriersLockedOrHeld > 0 && (
          <div className="flex items-center gap-1.5 rounded border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] text-amber-700 dark:text-amber-300">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>
              {systemHealth.barriersLockedOrHeld} barrier lane locked / held in security hold
            </span>
          </div>
        )}
        <div className="flex items-center justify-between pt-1 text-[9px] font-mono text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="size-3 text-emerald-700 dark:text-emerald-400" />
            TLS Telemetry Active
          </span>
          <span className="inline-flex items-center gap-1">
            <Radio className="size-3 text-cyan-700 dark:text-cyan-400" />
            <Wrench className="size-2.5 opacity-60" />
            Sync OK
          </span>
        </div>
      </section>
    </aside>
  );
}
