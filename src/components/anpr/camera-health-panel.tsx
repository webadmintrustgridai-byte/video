import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCheck,
  Clock3,
  Gauge,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  WifiOff,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { formatRelativeHeartbeat, formatUptimeDuration } from "@/lib/anpr/camera-health-engine";
import type { CameraRecord, SimulatedFaultMode } from "@/lib/anpr/types";
import { CameraStatusBadge, StreamProtocolBadge } from "./camera-status-badge";

export function CameraHealthPanel({
  readOnly = false,
  onFocusCamera,
}: {
  onFocusCamera: (camera: CameraRecord) => void;
  /** Hides the test and polling controls. */
  readOnly?: boolean;
}) {
  const {
    cameras,
    healthById,
    alerts,
    faultModes,
    healthCheckIntervalSec,
    isHealthPollingPaused,
    runHealthSweepNow,
    setHealthCheckIntervalSec,
    setHealthPollingPaused,
    setCameraFaultMode,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    clearAlerts,
  } = useCameraPlatform();

  const [selectedCameraId, setSelectedCameraId] = useState<string>(cameras[0]?.id ?? "");

  const selectedCamera = useMemo(
    () => cameras.find((c) => c.id === selectedCameraId) ?? cameras[0] ?? null,
    [cameras, selectedCameraId],
  );

  const selectedHealth = selectedCamera ? healthById[selectedCamera.id] : undefined;

  const summary = useMemo(() => {
    const enabledCams = cameras.filter((c) => c.enabled);
    let onlineCount = 0;
    let offlineCount = 0;
    let laggingCount = 0;
    let latencySum = 0;
    let latencyCount = 0;
    let uptimeSum = 0;
    let totalFailures = 0;
    let totalReconnects = 0;

    for (const cam of enabledCams) {
      const h = healthById[cam.id];
      const status = h?.status ?? cam.status;
      if (status === "ONLINE") onlineCount += 1;
      else if (status === "LAGGING") laggingCount += 1;
      else if (status === "OFFLINE" || status === "ERROR") offlineCount += 1;

      if (h) {
        uptimeSum += h.uptimePercent;
        totalFailures += h.connectionFailures;
        totalReconnects += h.reconnectionCount;
        if (h.latencyMs > 0) {
          latencySum += h.latencyMs;
          latencyCount += 1;
        }
      }
    }

    return {
      enabledCount: enabledCams.length,
      onlineCount,
      offlineCount,
      laggingCount,
      avgLatencyMs: latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0,
      avgUptime: enabledCams.length > 0 ? Number((uptimeSum / enabledCams.length).toFixed(1)) : 100,
      totalFailures,
      totalReconnects,
    };
  }, [cameras, healthById]);

  const faultActions: Array<{ mode: SimulatedFaultMode; label: string }> = [
    { mode: "none", label: "Restore" },
    { mode: "lagging", label: "Lag" },
    { mode: "offline", label: "Drop" },
    { mode: "error", label: "Error" },
  ];

  return (
    <section className="space-y-5" aria-label="Camera health monitoring">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
              Camera Health Monitoring
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[10px] uppercase ${
                isHealthPollingPaused
                  ? "border-ops-warning/40 bg-ops-warning/10 text-ops-warning"
                  : "border-ops-positive/40 bg-ops-positive/10 text-ops-positive"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  isHealthPollingPaused ? "bg-ops-warning" : "animate-pulse bg-ops-positive"
                }`}
              />
              {isHealthPollingPaused ? "Polling paused" : `Every ${healthCheckIntervalSec}s`}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground sm:text-sm">
            Real-time FPS, stream latency, uptime, heartbeats, failure counts, and automatic offline
            alerting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <Select
              value={String(healthCheckIntervalSec)}
              onValueChange={(v) => setHealthCheckIntervalSec(Number(v))}
            >
              <SelectTrigger
                aria-label="Health check interval"
                className="h-8 w-28 bg-card text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="3" className="text-xs">
                  Every 3s
                </SelectItem>
                <SelectItem value="5" className="text-xs">
                  Every 5s
                </SelectItem>
                <SelectItem value="10" className="text-xs">
                  Every 10s
                </SelectItem>
                <SelectItem value="30" className="text-xs">
                  Every 30s
                </SelectItem>
              </SelectContent>
            </Select>
          )}

          {!readOnly && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setHealthPollingPaused(!isHealthPollingPaused)}
            >
              {isHealthPollingPaused ? (
                <>
                  <Play className="size-3.5" aria-hidden="true" />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="size-3.5" aria-hidden="true" />
                  Pause
                </>
              )}
            </Button>
          )}

          <Button type="button" size="sm" onClick={runHealthSweepNow}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Run Health Check
          </Button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <article className="rounded-lg border border-border/80 bg-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Fleet Uptime</p>
            <Gauge className="size-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground">
            {summary.avgUptime}%
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {summary.onlineCount}/{summary.enabledCount} enabled online
          </p>
        </article>

        <article className="rounded-lg border border-border/80 bg-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Avg Stream Latency</p>
            <Activity className="size-4 text-primary" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground">
            {summary.avgLatencyMs} <span className="text-sm font-normal">ms</span>
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {summary.laggingCount > 0
              ? `${summary.laggingCount} camera(s) lagging`
              : "Within nominal threshold"}
          </p>
        </article>

        <article className="rounded-lg border border-border/80 bg-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Offline / Faulted</p>
            <WifiOff className="size-4 text-ops-warning" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-ops-warning">
            {String(summary.offlineCount).padStart(2, "0")}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">Triggers instant dashboard alert</p>
        </article>

        <article className="rounded-lg border border-border/80 bg-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Failures / Reconnects</p>
            <Clock3 className="size-4 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground">
            {summary.totalFailures}
            <span className="mx-1 text-muted-foreground">/</span>
            {summary.totalReconnects}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">Exponential backoff active</p>
        </article>
      </div>

      {/* Live Telemetry Chart + Alert Log */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.9fr)]">
        <div className="rounded-lg border border-border/80 bg-card p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Live Stream Telemetry Trend</h2>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                FPS and Latency (ms) across recent periodic health checks
              </p>
            </div>
            <Select value={selectedCamera?.id ?? ""} onValueChange={setSelectedCameraId}>
              <SelectTrigger
                aria-label="Select camera for chart"
                className="h-8 w-52 bg-ops-panel text-xs"
              >
                <SelectValue placeholder="Choose camera…" />
              </SelectTrigger>
              <SelectContent>
                {cameras.map((cam) => (
                  <SelectItem key={cam.id} value={cam.id} className="text-xs">
                    {cam.cameraId} · {cam.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="h-60 w-full">
            {selectedHealth && selectedHealth.history.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={selectedHealth.history}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="fpsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#34d399" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="latGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#eab308" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#eab308" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis
                    dataKey="timeLabel"
                    tick={{ fill: "#94a3b8", fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    yAxisId="fps"
                    tick={{ fill: "#34d399", fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    yAxisId="lat"
                    orientation="right"
                    tick={{ fill: "#eab308", fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#141c22",
                      border: "1px solid #2b3842",
                      borderRadius: "6px",
                      fontSize: "11px",
                    }}
                  />
                  <Area
                    yAxisId="fps"
                    type="monotone"
                    dataKey="fps"
                    name="FPS"
                    stroke="#34d399"
                    strokeWidth={2}
                    fill="url(#fpsGrad)"
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="lat"
                    type="monotone"
                    dataKey="latencyMs"
                    name="Latency (ms)"
                    stroke="#eab308"
                    strokeWidth={2}
                    fill="url(#latGrad)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                Waiting for telemetry ticks…
              </div>
            )}
          </div>
        </div>

        {/* Live Offline & Recovery Alert Log */}
        <div className="flex flex-col rounded-lg border border-border/80 bg-card">
          <div className="flex items-center justify-between border-b border-border/70 px-4 py-3.5">
            <div className="flex items-center gap-2">
              <Bell className="size-4 text-ops-warning" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-foreground">Camera Alert Log</h2>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={acknowledgeAllAlerts}
                disabled={alerts.every((a) => a.acknowledged)}
              >
                <CheckCheck className="size-3.5" aria-hidden="true" />
                Ack all
              </Button>
              {!readOnly && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground"
                  aria-label="Clear all alerts"
                  onClick={clearAlerts}
                  disabled={alerts.length === 0}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>

          <div className="max-h-64 flex-1 divide-y divide-border/60 overflow-y-auto">
            {alerts.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-muted-foreground">
                All cameras healthy. No offline or error alerts recorded.
              </p>
            ) : (
              alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`flex items-start justify-between gap-2.5 px-4 py-3 text-xs ${
                    alert.acknowledged ? "opacity-60" : "bg-ops-panel/40"
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className={`mt-0.5 size-3.5 shrink-0 ${
                        alert.severity === "critical"
                          ? "text-destructive"
                          : alert.severity === "warning"
                            ? "text-ops-warning"
                            : "text-ops-positive"
                      }`}
                      aria-hidden="true"
                    />
                    <div>
                      <p className="leading-4 text-foreground">{alert.message}</p>
                      <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                        {formatRelativeHeartbeat(alert.createdAt)} · {alert.zone}
                      </p>
                    </div>
                  </div>
                  {!alert.acknowledged && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 shrink-0 px-2 text-[10px]"
                      onClick={() => acknowledgeAlert(alert.id)}
                    >
                      Ack
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Per-Camera Health Diagnostics Table */}
      <div className="overflow-hidden rounded-lg border border-border/80 bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Per-Camera Health Diagnostics</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {readOnly
                ? "The latest check of each camera."
                : "Simulate offline drops or stream lag to verify dashboard notifications and reconnect counters."}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/80 bg-ops-panel text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-2.5">Camera</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">FPS</th>
                <th className="px-3 py-2.5">Latency</th>
                <th className="px-3 py-2.5">Uptime</th>
                <th className="px-3 py-2.5">Last Heartbeat</th>
                <th className="px-3 py-2.5">Failures / Reconnects</th>
                {!readOnly && <th className="px-4 py-2.5 text-right">Fault Simulation</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {cameras.map((cam) => {
                const h = healthById[cam.id];
                const fault = faultModes[cam.id] ?? "none";
                const status = h?.status ?? cam.status;
                return (
                  <tr key={cam.id} className="hover:bg-ops-panel/50">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onFocusCamera(cam)}
                        className="text-left hover:underline"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-primary">
                            {cam.cameraId}
                          </span>
                          <span className="font-medium text-foreground">{cam.name}</span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          <StreamProtocolBadge
                            streamType={cam.streamType}
                            {...(cam.gatewayProtocol
                              ? { gatewayProtocol: cam.gatewayProtocol }
                              : {})}
                          />
                          <span>{cam.zone}</span>
                        </div>
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <CameraStatusBadge status={status} enabled={cam.enabled} compact />
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums">
                      <span className="text-foreground">{h?.currentFps ?? 0}</span>
                      <span className="text-muted-foreground">/{cam.fps}</span>
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums">
                      <span
                        className={
                          (h?.latencyMs ?? 0) > 1500 ? "text-ops-warning" : "text-foreground"
                        }
                      >
                        {h?.latencyMs ?? 0} ms
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums">
                      <span className="text-ops-positive">{h?.uptimePercent ?? 0}%</span>
                      <span className="ml-1.5 text-[10px] text-muted-foreground">
                        ({formatUptimeDuration(h?.uptimeSeconds ?? 0)})
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] tabular-nums text-muted-foreground">
                      {formatRelativeHeartbeat(h?.lastHeartbeat ?? cam.lastHeartbeat)}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums">
                      <span className="text-foreground">{h?.connectionFailures ?? 0}</span>
                      <span className="mx-1 text-muted-foreground">/</span>
                      <span className="text-sky-700 dark:text-sky-300">
                        {h?.reconnectionCount ?? 0}
                      </span>
                    </td>
                    {!readOnly && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          {faultActions.map((act) => (
                            <Button
                              key={act.mode}
                              type="button"
                              size="sm"
                              variant={fault === act.mode ? "secondary" : "ghost"}
                              className="h-6 px-2 text-[10px]"
                              disabled={!cam.enabled}
                              onClick={() => setCameraFaultMode(cam.id, act.mode)}
                            >
                              {act.label}
                            </Button>
                          ))}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
