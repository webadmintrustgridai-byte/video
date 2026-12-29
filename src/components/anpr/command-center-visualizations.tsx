import { waitText } from "@/lib/anpr/command-center-engine";
import { motion } from "framer-motion";
import {
  Activity,
  CalendarDays,
  Check,
  Edit3,
  GitBranch,
  MapPin,
  ParkingCircle,
  Radio,
  ShieldAlert,
  Timer,
  X,
} from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  CalendarActivityCell,
  CommandCenterAlertItem,
  CommandCenterGateMetric,
  GateMapTopologyNode,
  GateOperationalStatus,
  HeatmapIntensityLevel,
  ParkingAnalyticsSummary,
  SankeyFlowData,
} from "@/lib/anpr/analytics-types";

const CALENDAR_LEVEL_CLASSES: Record<HeatmapIntensityLevel, string> = {
  0: "bg-secondary/60 border-border/50 text-muted-foreground",
  1: "bg-cyan-500/20 border-cyan-500/35 text-cyan-800 dark:text-cyan-200",
  2: "bg-cyan-500/45 border-cyan-500/55 text-cyan-950 dark:text-cyan-100",
  3: "bg-emerald-500/65 border-emerald-400/75 text-white",
  4: "bg-amber-500/85 border-amber-400 text-slate-950 font-bold",
};

const GATE_STATUS_COLORS: Record<
  GateOperationalStatus,
  { stroke: string; fill: string; badge: string }
> = {
  Open: {
    stroke: "#10b981",
    fill: "rgba(16, 185, 129, 0.16)",
    badge: "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  Busy: {
    stroke: "#f59e0b",
    fill: "rgba(245, 158, 11, 0.18)",
    badge: "border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  Maintenance: {
    stroke: "#38bdf8",
    fill: "rgba(56, 189, 248, 0.16)",
    badge: "border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
  Closed: {
    stroke: "#f43f5e",
    fill: "rgba(244, 63, 94, 0.16)",
    badge: "border-rose-500/35 bg-rose-500/15 text-rose-700 dark:text-rose-300",
  },
};

export function OccupancyRadialGauge({
  parking,
  canConfigureCapacity,
  onSaveCapacity,
}: {
  parking: ParkingAnalyticsSummary;
  canConfigureCapacity: boolean;
  onSaveCapacity: (nextCapacity: number | null) => Promise<void> | void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftVal, setDraftVal] = useState(
    parking.configuredCapacity ? String(parking.configuredCapacity) : "",
  );
  const [hoveredZone, setHoveredZone] = useState<string | null>(null);

  const pct = parking.isCapacityConfigured
    ? Math.min(100, Math.max(0, parking.occupancyPercentage))
    : Math.min(100, parking.currentOccupancy > 0 ? 35 : 0);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 0.75; // 270 deg gauge
  const arcTotal = circumference * arcFraction;
  const arcFilled = (pct / 100) * arcTotal;

  const gaugeColor = pct >= 90 ? "#f43f5e" : pct >= 70 ? "#f59e0b" : "#10b981";

  const handleSave = async () => {
    const trimmed = draftVal.trim();
    if (!trimmed) {
      await onSaveCapacity(null);
      setIsEditing(false);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    await onSaveCapacity(Math.round(parsed));
    setIsEditing(false);
  };

  return (
    <section
      className="ops-glass-card flex flex-col justify-between rounded-xl border border-border/80 p-4"
      aria-label="Vehicle Occupancy and Repeat Intelligence"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
        <div className="flex items-center gap-2">
          <ParkingCircle className="size-4 text-primary" />
          <div>
            <h3 className="text-xs font-semibold text-foreground">Occupancy Gauge</h3>
            <p className="text-[10px] text-muted-foreground">
              Live bay utilization &amp; admin capacity control
            </p>
          </div>
        </div>
        {canConfigureCapacity && !isEditing && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2 text-[10px]"
            onClick={() => {
              setDraftVal(parking.configuredCapacity ? String(parking.configuredCapacity) : "");
              setIsEditing(true);
            }}
          >
            <Edit3 className="size-3" />
            Configure Capacity
          </Button>
        )}
      </div>

      {isEditing && (
        <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-primary/40 bg-ops-panel/80 p-2">
          <Input
            type="number"
            min={1}
            placeholder="Bays (e.g. 120)"
            value={draftVal}
            onChange={(e) => setDraftVal(e.target.value)}
            className="h-7 flex-1 text-xs"
            aria-label="Total parking capacity"
          />
          <Button
            type="button"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => void handleSave()}
          >
            <Check className="size-3.5" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-xs"
            onClick={() => setIsEditing(false)}
          >
            <X className="size-3.5" />
          </Button>
        </div>
      )}

      <div className="my-2 flex flex-col items-center justify-center sm:flex-row sm:justify-around gap-4">
        {/* SVG Arc Gauge */}
        <div className="relative flex items-center justify-center">
          <svg width="148" height="128" viewBox="0 0 148 140" aria-hidden="true">
            <g transform="translate(74 74) rotate(135)">
              <circle
                r={radius}
                cx={0}
                cy={0}
                fill="none"
                stroke="currentColor"
                className="text-secondary"
                strokeWidth={11}
                strokeDasharray={`${arcTotal} ${circumference}`}
                strokeLinecap="round"
              />
              <circle
                r={radius}
                cx={0}
                cy={0}
                fill="none"
                stroke={gaugeColor}
                strokeWidth={11}
                strokeDasharray={`${arcFilled} ${circumference}`}
                strokeLinecap="round"
              />
            </g>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
            <span className="font-mono text-2xl font-bold text-foreground tabular-nums">
              {parking.isCapacityConfigured
                ? `${parking.occupancyPercentage}%`
                : parking.currentOccupancy}
            </span>
            <span className="font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
              {parking.isCapacityConfigured ? "OCCUPIED" : "ON-SITE NOW"}
            </span>
          </div>
        </div>

        {/* Capacity Stats */}
        <div className="grid w-full max-w-[200px] grid-cols-2 gap-2 text-left">
          <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2">
            <p className="text-[9px] uppercase text-muted-foreground">Inside Now</p>
            <p className="font-mono text-sm font-bold text-foreground tabular-nums">
              {parking.currentOccupancy}
            </p>
          </div>
          <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2">
            <p className="text-[9px] uppercase text-muted-foreground">Capacity</p>
            <p className="font-mono text-sm font-bold text-foreground tabular-nums">
              {parking.isCapacityConfigured ? parking.configuredCapacity : "Not Set"}
            </p>
            <p className="text-[8px] text-muted-foreground">
              {parking.isCapacityConfigured ? "Admin configured bays" : "Click configure"}
            </p>
          </div>
          <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2">
            <p className="text-[9px] uppercase text-muted-foreground">Available</p>
            <p className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {parking.isCapacityConfigured ? parking.availableCapacity : "—"}
            </p>
          </div>
          <div className="rounded-lg border border-border/70 bg-ops-panel/70 p-2">
            <p className="text-[9px] uppercase text-muted-foreground">Avg Stay</p>
            <p className="font-mono text-xs font-bold text-foreground">
              {parking.averageLiveOccupancyFormatted}
            </p>
          </div>
        </div>
      </div>

      {/* Zone Breakdown Pills */}
      {parking.locationWiseOccupancy.length > 0 && (
        <div className="border-t border-border/60 pt-2.5">
          <p className="mb-1.5 text-[10px] font-medium text-muted-foreground">
            Zone Distribution {hoveredZone ? `· ${hoveredZone}` : ""}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {parking.locationWiseOccupancy.slice(0, 5).map((z) => (
              <span
                key={z.zone}
                onMouseEnter={() =>
                  setHoveredZone(`${z.zone}: ${z.occupied}${z.capacity ? `/${z.capacity}` : ""}`)
                }
                onMouseLeave={() => setHoveredZone(null)}
                className="rounded border border-border/70 bg-ops-panel/60 px-2 py-0.5 font-mono text-[10px] text-foreground"
              >
                {z.zone}: <strong>{z.occupied}</strong>
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function SankeyFlowDiagram({ flow }: { flow: SankeyFlowData }) {
  const [hoveredLink, setHoveredLink] = useState<string | null>(null);

  if (flow.totalFlowCount === 0 || flow.entryNodes.length === 0) {
    return (
      <div className="ops-glass-card rounded-xl border border-border/80 p-5 text-center">
        <GitBranch className="mx-auto size-6 text-muted-foreground/60" />
        <p className="mt-2 text-xs font-medium text-foreground">
          Entry Gate → Internal Zone → Exit Gate Flow
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          No vehicle journeys recorded for the selected date/filter window yet.
        </p>
      </div>
    );
  }

  const width = 620;
  const height = 240;
  const maxNodes = Math.max(flow.entryNodes.length, flow.zoneNodes.length, flow.exitNodes.length);
  const slotStep = (height - 40) / Math.max(1, maxNodes);

  const entryPos = new Map(
    flow.entryNodes.map((n, i) => [
      n.id,
      { x: 24, y: 28 + i * slotStep + slotStep / 2 - 10, ...n },
    ]),
  );
  const zonePos = new Map(
    flow.zoneNodes.map((n, i) => [
      n.id,
      { x: 255, y: 28 + i * slotStep + slotStep / 2 - 10, ...n },
    ]),
  );
  const exitPos = new Map(
    flow.exitNodes.map((n, i) => [
      n.id,
      { x: 486, y: 28 + i * slotStep + slotStep / 2 - 10, ...n },
    ]),
  );

  const maxFlow = Math.max(
    1,
    ...flow.entryToZoneLinks.map((l) => l.count),
    ...flow.zoneToExitLinks.map((l) => l.count),
  );

  return (
    <article className="ops-glass-card rounded-xl border border-border/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
        <div className="flex items-center gap-2">
          <GitBranch className="size-4 text-primary" />
          <div>
            <h3 className="text-xs font-semibold text-foreground">
              Sankey Vehicle Flow Diagram (Entry Gate → Internal Zone → Exit Gate)
            </h3>
            <p className="text-[10px] text-muted-foreground">
              {hoveredLink ?? `${flow.totalFlowCount} tracked movement route(s) across gate lanes`}
            </p>
          </div>
        </div>
        <Badge variant="outline" className="font-mono text-[10px]">
          {flow.totalFlowCount} Flows
        </Badge>
      </div>

      <div className="mt-3 overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full min-w-[520px]"
          role="img"
          aria-label="Sankey diagram from Entry Gate to Internal Zone to Exit Gate"
        >
          {/* Headers */}
          <text x={24} y={16} className="fill-muted-foreground font-mono text-[10px] uppercase">
            Entry Gate
          </text>
          <text x={255} y={16} className="fill-muted-foreground font-mono text-[10px] uppercase">
            Internal Zone
          </text>
          <text x={486} y={16} className="fill-muted-foreground font-mono text-[10px] uppercase">
            Exit Gate / State
          </text>

          {/* Entry -> Zone Ribbons */}
          {flow.entryToZoneLinks.map((link) => {
            const s = entryPos.get(link.from);
            const t = zonePos.get(link.to);
            if (!s || !t) return null;
            const sw = Math.max(2, (link.count / maxFlow) * 14);
            const x1 = s.x + 110;
            const y1 = s.y + 12;
            const x2 = t.x;
            const y2 = t.y + 12;
            const cx = (x1 + x2) / 2;
            const label = `${link.from} → ${link.to}: ${link.count} vehicle(s)`;
            return (
              <path
                key={`ez-${link.from}-${link.to}`}
                d={`M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`}
                fill="none"
                stroke="#06b6d4"
                strokeOpacity={hoveredLink === label ? 0.85 : 0.35}
                strokeWidth={sw}
                className="cursor-pointer transition-opacity"
                onMouseEnter={() => setHoveredLink(label)}
                onMouseLeave={() => setHoveredLink(null)}
              />
            );
          })}

          {/* Zone -> Exit Ribbons */}
          {flow.zoneToExitLinks.map((link) => {
            const s = zonePos.get(link.from);
            const t = exitPos.get(link.to);
            if (!s || !t) return null;
            const sw = Math.max(2, (link.count / maxFlow) * 14);
            const x1 = s.x + 110;
            const y1 = s.y + 12;
            const x2 = t.x;
            const y2 = t.y + 12;
            const cx = (x1 + x2) / 2;
            const isInside = link.to.includes("On-Site");
            const label = `${link.from} → ${link.to}: ${link.count} vehicle(s)`;
            return (
              <path
                key={`zx-${link.from}-${link.to}`}
                d={`M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2},${y2}`}
                fill="none"
                stroke={isInside ? "#f59e0b" : "#10b981"}
                strokeOpacity={hoveredLink === label ? 0.85 : 0.38}
                strokeWidth={sw}
                className="cursor-pointer transition-opacity"
                onMouseEnter={() => setHoveredLink(label)}
                onMouseLeave={() => setHoveredLink(null)}
              />
            );
          })}

          {/* Entry Nodes */}
          {Array.from(entryPos.values()).map((n) => (
            <g key={`en-${n.id}`} transform={`translate(${n.x}, ${n.y})`}>
              <rect
                width={110}
                height={24}
                rx={5}
                className="fill-card stroke-cyan-500/50"
                strokeWidth={1.2}
              />
              <text x={8} y={15} className="fill-foreground font-mono text-[9px] font-semibold">
                {n.label.slice(0, 12)} ({n.count})
              </text>
            </g>
          ))}

          {/* Zone Nodes */}
          {Array.from(zonePos.values()).map((n) => (
            <g key={`zn-${n.id}`} transform={`translate(${n.x}, ${n.y})`}>
              <rect
                width={110}
                height={24}
                rx={5}
                className="fill-card stroke-indigo-500/50"
                strokeWidth={1.2}
              />
              <text x={8} y={15} className="fill-foreground font-mono text-[9px] font-semibold">
                {n.label.slice(0, 12)} ({n.count})
              </text>
            </g>
          ))}

          {/* Exit Nodes */}
          {Array.from(exitPos.values()).map((n) => (
            <g key={`ex-${n.id}`} transform={`translate(${n.x}, ${n.y})`}>
              <rect
                width={118}
                height={24}
                rx={5}
                className={
                  n.label.includes("On-Site")
                    ? "fill-card stroke-amber-500/60"
                    : "fill-card stroke-emerald-500/55"
                }
                strokeWidth={1.2}
              />
              <text x={8} y={15} className="fill-foreground font-mono text-[9px] font-semibold">
                {n.label.slice(0, 13)} ({n.count})
              </text>
            </g>
          ))}
        </svg>
      </div>
    </article>
  );
}

export function CalendarActivityHeatmap({ cells }: { cells: CalendarActivityCell[] }) {
  const [hoveredCell, setHoveredCell] = useState<CalendarActivityCell | null>(null);

  return (
    <article className="ops-glass-card rounded-xl border border-border/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
        <div className="flex items-center gap-2">
          <CalendarDays className="size-4 text-primary" />
          <div>
            <h3 className="text-xs font-semibold text-foreground">
              Calendar Activity Heatmap (35-Day Rolling Window)
            </h3>
            <p className="text-[10px] text-muted-foreground">
              {hoveredCell
                ? `${hoveredCell.weekday} ${hoveredCell.monthShort} ${hoveredCell.dayNumber} (${hoveredCell.date}): ${hoveredCell.count} events (${hoveredCell.entries} IN / ${hoveredCell.exits} OUT)`
                : "Actual recorded ingress & egress intensity across recent 5 weeks"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 text-[9px] font-mono text-muted-foreground">
          <span>Low</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span key={lvl} className={`size-3 rounded-xs border ${CALENDAR_LEVEL_CLASSES[lvl]}`} />
          ))}
          <span>Peak</span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1.5">
        {cells.map((cell) => (
          <button
            key={cell.date}
            type="button"
            onMouseEnter={() => setHoveredCell(cell)}
            onMouseLeave={() => setHoveredCell(null)}
            className={`flex flex-col items-center justify-center rounded-md border py-1.5 transition-transform hover:scale-[1.03] ${CALENDAR_LEVEL_CLASSES[cell.level]}`}
            title={`${cell.date}: ${cell.count} detections/visits`}
          >
            <span className="text-[8px] opacity-80">
              {cell.monthShort} {cell.dayNumber}
            </span>
            <span className="font-mono text-[11px] font-semibold tabular-nums">{cell.count}</span>
          </button>
        ))}
      </div>
    </article>
  );
}

export function InteractiveGateMap({
  nodes,
  selectedCameraId,
  onSelectGateCamera,
}: {
  nodes: GateMapTopologyNode[];
  selectedCameraId: string;
  onSelectGateCamera?: ((cameraId: string) => void) | undefined;
}) {
  const [hoveredNode, setHoveredNode] = useState<GateMapTopologyNode | null>(null);

  return (
    <article className="ops-glass-card rounded-xl border border-border/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5">
        <div className="flex items-center gap-2">
          <MapPin className="size-4 text-primary" />
          <div>
            <h3 className="text-xs font-semibold text-foreground">
              Interactive Perimeter Gate Map
            </h3>
            <p className="text-[10px] text-muted-foreground">
              {hoveredNode
                ? `${hoveredNode.gateCode} (${hoveredNode.name}) · ${hoveredNode.status} · Queue ${hoveredNode.queueLength} · ${waitText(hoveredNode.avgWaitSeconds)} wait`
                : "Click any perimeter gate node to filter command telemetry by camera lane"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9px]">
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
            <span className="size-1.5 rounded-full bg-emerald-400" /> Open
          </span>
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
            <span className="size-1.5 rounded-full bg-amber-400" /> Busy
          </span>
          <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400">
            <span className="size-1.5 rounded-full bg-sky-400" /> Maint
          </span>
          <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
            <span className="size-1.5 rounded-full bg-rose-500" /> Closed
          </span>
        </div>
      </div>

      <div className="relative mt-3 overflow-hidden rounded-lg border border-border/70 bg-ops-panel/70 p-2">
        <svg
          viewBox="0 0 100 100"
          className="h-52 w-full"
          role="img"
          aria-label="Interactive Gate Map"
        >
          {/* Control Grid Lines */}
          <defs>
            <pattern id="gateMapGrid" width="10" height="10" patternUnits="userSpaceOnUse">
              <path
                d="M 10 0 L 0 0 0 10"
                fill="none"
                stroke="currentColor"
                className="text-border/40"
                strokeWidth="0.25"
              />
            </pattern>
          </defs>
          <rect width="100" height="100" fill="url(#gateMapGrid)" />

          {/* Perimeter Ring */}
          <rect
            x="16"
            y="14"
            width="68"
            height="72"
            rx="8"
            fill="none"
            stroke="currentColor"
            className="text-primary/35"
            strokeWidth="0.6"
            strokeDasharray="2 1.5"
          />

          {/* Central Internal Compound Hub */}
          <rect
            x="34"
            y="36"
            width="32"
            height="28"
            rx="4"
            fill="rgba(6, 182, 212, 0.08)"
            stroke="rgba(6, 182, 212, 0.35)"
            strokeWidth="0.5"
          />
          <text
            x="50"
            y="49"
            textAnchor="middle"
            className="fill-foreground font-mono text-[3.4px] font-bold"
          >
            INTERNAL ZONES
          </text>
          <text
            x="50"
            y="54.5"
            textAnchor="middle"
            className="fill-muted-foreground font-mono text-[2.4px]"
          >
            ANPR BARRIER CORRIDORS
          </text>

          {/* Corridor Links from Gates to Core */}
          {nodes.map((node) => {
            const st = GATE_STATUS_COLORS[node.status];
            return (
              <line
                key={`link-${node.cameraId}`}
                x1={node.x}
                y1={node.y}
                x2={50}
                y2={50}
                stroke={st.stroke}
                strokeOpacity={0.35}
                strokeWidth={0.7}
                strokeDasharray={node.status === "Closed" ? "1.2 1.2" : undefined}
              />
            );
          })}

          {/* Gate Interactive Nodes */}
          {nodes.map((node) => {
            const st = GATE_STATUS_COLORS[node.status];
            const isSelected = selectedCameraId === node.cameraId;
            return (
              <g
                key={node.cameraId}
                transform={`translate(${node.x}, ${node.y})`}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredNode(node)}
                onMouseLeave={() => setHoveredNode(null)}
                onClick={() => onSelectGateCamera?.(isSelected ? "ALL" : node.cameraId)}
              >
                <circle
                  r={isSelected ? 7.8 : 6.4}
                  fill={st.fill}
                  stroke={st.stroke}
                  strokeWidth={isSelected ? 1.2 : 0.7}
                />
                <circle r={2} cx={0} cy={-1.5} fill={st.stroke} />
                <text
                  x={0}
                  y={2.8}
                  textAnchor="middle"
                  className="fill-foreground font-mono text-[3.2px] font-bold"
                >
                  {node.gateCode}
                </text>
                {node.queueLength > 0 && (
                  <g transform="translate(5.5, -5.5)">
                    <circle r={2.6} fill="#f59e0b" />
                    <text
                      x={0}
                      y={1}
                      textAnchor="middle"
                      className="fill-slate-950 font-mono text-[2.5px] font-bold"
                    >
                      {node.queueLength}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {nodes.map((node) => {
            const st = GATE_STATUS_COLORS[node.status];
            const isSelected = selectedCameraId === node.cameraId;
            return (
              <button
                key={node.cameraId}
                type="button"
                onClick={() => onSelectGateCamera?.(isSelected ? "ALL" : node.cameraId)}
                className={`rounded-md border px-2 py-1.5 text-left transition-colors ${
                  isSelected
                    ? "border-primary bg-primary/15"
                    : "border-border/70 bg-card/70 hover:border-primary/40"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[10px] font-bold text-foreground">
                    {node.gateCode}
                  </span>
                  <span className={`rounded border px-1 py-0.2 font-mono text-[8px] ${st.badge}`}>
                    {node.status}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[9px] text-muted-foreground">{node.name}</p>
              </button>
            );
          })}
        </div>
      </div>
    </article>
  );
}

export function QueueMonitoringWidget({ gates }: { gates: CommandCenterGateMetric[] }) {
  return (
    <article className="ops-glass-card rounded-xl border border-border/80 p-4">
      <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
        <div className="flex items-center gap-2">
          <Timer className="size-4 text-primary" />
          <div>
            <h3 className="text-xs font-semibold text-foreground">Queue Monitoring Widget</h3>
            <p className="text-[10px] text-muted-foreground">
              Real-time vehicles waiting &amp; clearance cycle per lane
            </p>
          </div>
        </div>
        <span className="font-mono text-[10px] text-primary">
          {gates.reduce((a, g) => a + g.queueLength, 0)} Queued
        </span>
      </div>

      <div className="mt-3 space-y-2.5">
        {gates.map((gate) => {
          const st = GATE_STATUS_COLORS[gate.status];
          const pct = Math.min(100, gate.congestionScore);
          return (
            <div
              key={gate.cameraId}
              className="rounded-lg border border-border/70 bg-ops-panel/60 px-3 py-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-foreground">{gate.gateCode}</span>
                  <span className="text-muted-foreground">{gate.name}</span>
                </div>
                <div className="flex items-center gap-2 font-mono text-[10px]">
                  <span>{gate.queueLength} vehicles</span>
                  <span className="text-muted-foreground">·</span>
                  <span>{waitText(gate.avgWaitSeconds)} wait</span>
                  <span className={`rounded border px-1.5 py-0.5 text-[9px] ${st.badge}`}>
                    {gate.status}
                  </span>
                </div>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.max(4, pct)}%`,
                    backgroundColor: st.stroke,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}

export function OperationalScorecardsStrip({
  scorecards,
}: {
  scorecards: Array<{
    id: string;
    label: string;
    score: number;
    target: string;
    status: "Optimal" | "Attention" | "Critical";
  }>;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {scorecards.map((sc, idx) => {
        const badgeClass =
          sc.status === "Optimal"
            ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
            : sc.status === "Attention"
              ? "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300"
              : "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300";
        const barColor =
          sc.status === "Optimal"
            ? "bg-emerald-400"
            : sc.status === "Attention"
              ? "bg-amber-400"
              : "bg-rose-500";
        return (
          <motion.div
            key={sc.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: idx * 0.04 }}
            className="ops-glass-card rounded-xl border border-border/80 p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-muted-foreground">{sc.label}</span>
              <span
                className={`rounded-full border px-1.5 py-0.5 font-mono text-[9px] ${badgeClass}`}
              >
                {sc.status}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between font-mono">
              <span className="text-2xl font-bold text-foreground tabular-nums">{sc.score}%</span>
              <span className="text-[10px] text-muted-foreground">Target {sc.target}</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className={`h-full rounded-full ${barColor}`}
                style={{ width: `${Math.min(100, Math.max(4, sc.score))}%` }}
              />
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}

export function RealTimeActivityFeedWidget({
  alerts,
  cameraCountOnline,
  cameraCountTotal,
}: {
  alerts: CommandCenterAlertItem[];
  cameraCountOnline: number;
  cameraCountTotal: number;
}) {
  return (
    <article className="ops-glass-card rounded-xl border border-border/80 p-4">
      <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
        <div className="flex items-center gap-2">
          <Activity className="size-4 text-primary" />
          <div>
            <h3 className="text-xs font-semibold text-foreground">Real-Time Activity Feed</h3>
            <p className="text-[10px] text-muted-foreground">
              Security exceptions, barrier commands &amp; health events
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
          <Radio className="size-3 animate-pulse" />
          {cameraCountOnline}/{cameraCountTotal} Streams
        </span>
      </div>

      <div className="mt-3 space-y-2 max-h-64 overflow-y-auto">
        {alerts.length > 0 ? (
          alerts.slice(0, 8).map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-2.5 rounded-lg border border-border/70 bg-ops-panel/60 px-3 py-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <ShieldAlert
                    className={`size-3.5 shrink-0 ${
                      item.severity === "critical"
                        ? "text-rose-700 dark:text-rose-400"
                        : "text-amber-700 dark:text-amber-400"
                    }`}
                  />
                  <span className="font-mono text-[10px] font-bold uppercase text-foreground">
                    {item.category}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] font-medium text-foreground">
                  {item.plateNumber} · {item.location}
                </p>
                <p className="truncate text-[10px] text-muted-foreground">{item.title}</p>
              </div>
              <span className="shrink-0 font-mono text-[9px] text-muted-foreground">
                {new Date(item.timestamp).toLocaleTimeString("en-IN", {
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                })}
              </span>
            </div>
          ))
        ) : (
          <p className="py-4 text-center text-xs text-muted-foreground">
            All barriers and ANPR lanes operating nominally with zero active exceptions.
          </p>
        )}
      </div>
    </article>
  );
}
