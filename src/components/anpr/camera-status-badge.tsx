import { AlertOctagon, AlertTriangle, Loader2, PowerOff, Radio, WifiOff } from "lucide-react";

import type { CameraStatus, StreamType } from "@/lib/anpr/types";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<
  CameraStatus,
  {
    label: string;
    dot: string;
    badge: string;
    text: string;
    icon: typeof Radio;
    pulse?: boolean;
  }
> = {
  ONLINE: {
    label: "ONLINE",
    dot: "bg-ops-positive",
    badge: "border-ops-positive/40 bg-ops-positive/10 text-ops-positive",
    text: "text-ops-positive",
    icon: Radio,
    pulse: true,
  },
  OFFLINE: {
    label: "OFFLINE",
    dot: "bg-muted-foreground",
    badge: "border-border bg-secondary/90 text-muted-foreground",
    text: "text-muted-foreground",
    icon: WifiOff,
  },
  CONNECTING: {
    label: "CONNECTING",
    dot: "bg-sky-400",
    badge: "border-sky-400/40 bg-sky-400/10 text-sky-700 dark:text-sky-300",
    text: "text-sky-700 dark:text-sky-300",
    icon: Loader2,
  },
  LAGGING: {
    label: "LAGGING",
    dot: "bg-ops-warning",
    badge: "border-ops-warning/45 bg-ops-warning/10 text-ops-warning",
    text: "text-ops-warning",
    icon: AlertTriangle,
  },
  ERROR: {
    label: "ERROR",
    dot: "bg-destructive",
    badge: "border-destructive/50 bg-destructive/15 text-destructive",
    text: "text-destructive",
    icon: AlertOctagon,
  },
};

export function CameraStatusBadge({
  status,
  enabled = true,
  compact = false,
  className,
}: {
  status: CameraStatus;
  enabled?: boolean;
  compact?: boolean;
  className?: string;
}) {
  if (!enabled) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-sm border border-border/80 bg-background/90 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-muted-foreground",
          compact && "px-1.5 text-[9px]",
          className,
        )}
      >
        <PowerOff className="size-2.5 shrink-0" aria-hidden="true" />
        DISABLED
      </span>
    );
  }

  const config = STATUS_STYLES[status];
  const Icon = config.icon;

  return (
    <span
      data-camera-status={status}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide",
        config.badge,
        compact && "px-1.5 text-[9px]",
        className,
      )}
    >
      {status === "CONNECTING" ? (
        <Icon className="size-2.5 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        <span
          className={cn(
            "size-1.5 shrink-0 rounded-full",
            config.dot,
            config.pulse && "animate-pulse",
          )}
        />
      )}
      {config.label}
    </span>
  );
}

const STREAM_BADGE_MAP: Record<StreamType, { short: string; className: string }> = {
  hls: {
    short: "HLS",
    className: "border-primary/35 bg-primary/10 text-primary",
  },
  webrtc: {
    short: "WebRTC",
    className: "border-sky-400/35 bg-sky-400/10 text-sky-700 dark:text-sky-300",
  },
  rtsp_gateway: {
    short: "RTSP→GW",
    className: "border-violet-400/35 bg-violet-400/10 text-violet-700 dark:text-violet-300",
  },
  simulated: {
    short: "SIM",
    className: "border-ops-warning/35 bg-ops-warning/10 text-ops-warning",
  },
  uploaded_video: {
    short: "CLIP",
    className: "border-border bg-secondary text-foreground",
  },
  mobile_stream: {
    short: "MOBILE LIVE",
    className: "border-emerald-400/35 bg-emerald-400/10 text-emerald-700 dark:text-emerald-300",
  },
};

export function StreamProtocolBadge({
  streamType,
  gatewayProtocol,
  className,
}: {
  streamType: StreamType;
  gatewayProtocol?: "hls" | "webrtc";
  className?: string;
}) {
  const meta = STREAM_BADGE_MAP[streamType];
  const label =
    streamType === "rtsp_gateway" && gatewayProtocol
      ? `RTSP→${gatewayProtocol.toUpperCase()}`
      : meta.short;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm border px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-wide",
        meta.className,
        className,
      )}
    >
      {label}
    </span>
  );
}
