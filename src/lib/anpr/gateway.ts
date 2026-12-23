import type { CameraRecord, GatewayConfig, GatewayProtocol } from "./types";

export const DEFAULT_GATEWAY_CONFIG: GatewayConfig = {
  hlsBaseUrl: "http://localhost:8888",
  webrtcBaseUrl: "http://localhost:8889",
  apiBaseUrl: "http://localhost:9997",
  stunServers: ["stun:stun.l.google.com:19302"],
};

export interface ResolvedPlaybackSource {
  protocol: "hls" | "webrtc" | "simulated" | "uploaded_video" | "mobile_stream" | "blocked_rtsp";
  playbackUrl: string;
  viaGateway: boolean;
  gatewayProtocol?: GatewayProtocol;
  gatewayNote?: string;
  error?: string;
}

export function isDirectRtspUrl(url: string): boolean {
  return /^rtsps?:\/\//i.test(url.trim());
}

export function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/**
 * Extracts a clean MediaMTX stream path slug from either an RTSP URL,
 * an explicit path name, or a camera ID.
 */
export function deriveGatewayPath(sourceOrPath: string, fallbackCameraId: string): string {
  const trimmed = sourceOrPath.trim();
  if (!trimmed) {
    return fallbackCameraId.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
  }

  if (isDirectRtspUrl(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const pathSegment = parsed.pathname
        .replace(/^\/+|\/+$/g, "")
        .replace(/[^a-zA-Z0-9/_-]+/g, "-");
      if (pathSegment) return pathSegment.toLowerCase();
    } catch {
      // Fallback to sanitized camera ID when RTSP URL contains unencoded characters
    }
    return fallbackCameraId.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
  }

  // If user pasted a full HTTP gateway URL, leave as-is via caller check; otherwise slugify path
  return trimmed
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-zA-Z0-9/_-]+/g, "-")
    .toLowerCase();
}

export function buildMediaMtxUrl(
  pathOrRtsp: string,
  protocol: GatewayProtocol,
  gateway: GatewayConfig,
  fallbackCameraId: string,
): string {
  const trimmed = pathOrRtsp.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  const slug = deriveGatewayPath(trimmed, fallbackCameraId);
  if (protocol === "webrtc") {
    return `${stripTrailingSlash(gateway.webrtcBaseUrl)}/${slug}/whep`;
  }
  return `${stripTrailingSlash(gateway.hlsBaseUrl)}/${slug}/index.m3u8`;
}

/**
 * Resolves any camera configuration into a browser-compatible playback source.
 * Strictly prevents direct RTSP playback in browsers.
 */
export function resolvePlaybackSource(
  camera: CameraRecord,
  gateway: GatewayConfig,
  uploadedBlobUrls: Record<string, string> = {},
): ResolvedPlaybackSource {
  const streamUrl = camera.streamUrl.trim();

  if (camera.streamType === "mobile_stream") {
    return {
      protocol: "mobile_stream",
      playbackUrl: streamUrl || `mobile://${camera.cameraId.toLowerCase()}`,
      viaGateway: false,
    };
  }

  if (camera.streamType === "simulated") {
    return {
      protocol: "simulated",
      playbackUrl: streamUrl || `sim://${camera.cameraId.toLowerCase()}`,
      viaGateway: false,
    };
  }

  if (camera.streamType === "uploaded_video") {
    const resolvedBlob =
      uploadedBlobUrls[camera.id] ??
      uploadedBlobUrls[camera.cameraId] ??
      uploadedBlobUrls[streamUrl] ??
      streamUrl;

    if (isDirectRtspUrl(resolvedBlob)) {
      return {
        protocol: "blocked_rtsp",
        playbackUrl: "",
        viaGateway: false,
        error: "Direct RTSP URLs cannot play in uploaded video mode. Use MediaMTX Gateway instead.",
      };
    }

    return {
      protocol: "uploaded_video",
      playbackUrl: resolvedBlob,
      viaGateway: false,
    };
  }

  if (camera.streamType === "rtsp_gateway") {
    const protocol: GatewayProtocol = camera.gatewayProtocol ?? "hls";
    const sourceHint =
      streamUrl && !isDirectRtspUrl(streamUrl)
        ? streamUrl
        : camera.rtspSourceUrl || camera.cameraId;
    const playbackUrl = buildMediaMtxUrl(sourceHint, protocol, gateway, camera.cameraId);

    return {
      protocol,
      playbackUrl,
      viaGateway: true,
      gatewayProtocol: protocol,
      gatewayNote: `Bridged via MediaMTX (${protocol === "webrtc" ? "WHEP" : "LL-HLS"}) from RTSP ingest`,
    };
  }

  // Strictly block direct rtsp:// URLs for HLS and WebRTC modes
  if (isDirectRtspUrl(streamUrl)) {
    return {
      protocol: "blocked_rtsp",
      playbackUrl: "",
      viaGateway: false,
      error:
        "Direct RTSP playback inside the browser is disabled. Switch Stream Type to 'RTSP via MediaMTX Gateway' to transcode to HLS/WebRTC.",
    };
  }

  if (camera.streamType === "webrtc") {
    return {
      protocol: "webrtc",
      playbackUrl: streamUrl || "webrtc://loopback",
      viaGateway: streamUrl.includes(stripTrailingSlash(gateway.webrtcBaseUrl)),
    };
  }

  return {
    protocol: "hls",
    playbackUrl: streamUrl,
    viaGateway: streamUrl.includes(stripTrailingSlash(gateway.hlsBaseUrl)),
  };
}

export interface GatewayHealthResult {
  reachable: boolean;
  latencyMs: number;
  activePaths: string[];
  /** Paths that have a publisher sending video right now. */
  readyPaths: string[];
  error?: string;
}

export async function probeMediaMtxGateway(
  gateway: GatewayConfig,
  fetchFn: typeof fetch = fetch,
): Promise<GatewayHealthResult> {
  const start = performance.now();
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), 4500);

  try {
    const endpoint = `${stripTrailingSlash(gateway.apiBaseUrl)}/v3/paths/list`;
    const response = await fetchFn(endpoint, {
      method: "GET",
      signal: controller.signal,
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - start));

    if (!response.ok) {
      return {
        reachable: false,
        latencyMs,
        activePaths: [],
        readyPaths: [],
        error: `Gateway API responded with HTTP ${response.status}`,
      };
    }

    const payload = (await response.json()) as {
      items?: Array<{ name?: string; ready?: boolean; available?: boolean }>;
    };
    const activePaths = (payload.items ?? [])
      .map((item) => item.name)
      .filter((name): name is string => Boolean(name));

    return {
      reachable: true,
      latencyMs,
      activePaths,
      // `ready` is the older name; MediaMTX 1.23 marks it deprecated in favour of `available`.
      readyPaths: (payload.items ?? []).flatMap((i) =>
        (i.available ?? i.ready) && i.name ? [i.name] : [],
      ),
    };
  } catch (err) {
    return {
      reachable: false,
      latencyMs: Math.max(1, Math.round(performance.now() - start)),
      activePaths: [],
      readyPaths: [],
      error:
        err instanceof Error
          ? err.name === "AbortError"
            ? "Gateway probe timed out (4.5s)"
            : err.message
          : "Unable to reach MediaMTX API",
    };
  } finally {
    globalThis.clearTimeout(timeout);
  }
}
