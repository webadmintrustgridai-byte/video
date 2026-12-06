import { afterEach, describe, expect, it, vi } from "vitest";

import { AppsScriptClient, getEnvAppsScriptConfig } from "@/lib/anpr/apps-script-client";
import { createInitialHealth, evaluateCameraHealthTick } from "@/lib/anpr/camera-health-engine";
import { cameraFormSchema } from "@/lib/anpr/camera-validation";
import { createDefaultCameras } from "@/lib/anpr/default-cameras";
import {
  buildMediaMtxUrl,
  DEFAULT_GATEWAY_CONFIG,
  isDirectRtspUrl,
  resolvePlaybackSource,
} from "@/lib/anpr/gateway";
import { computeBackoffDelay, ExponentialBackoffController } from "@/lib/anpr/reconnect-backoff";
import { connectWhepStream } from "@/lib/anpr/webrtc-client";

describe("MediaMTX Video Gateway & RTSP protection", () => {
  it("blocks direct rtsp:// URLs in HLS and WebRTC modes", () => {
    const cam = {
      ...createDefaultCameras()[0]!,
      streamType: "hls" as const,
      streamUrl: "rtsp://192.168.10.21:554/stream1",
    };

    expect(isDirectRtspUrl(cam.streamUrl)).toBe(true);
    const resolved = resolvePlaybackSource(cam, DEFAULT_GATEWAY_CONFIG);
    expect(resolved.protocol).toBe("blocked_rtsp");
    expect(resolved.playbackUrl).toBe("");
    expect(resolved.error).toMatch(/Direct RTSP/i);
  });

  it("translates rtsp_gateway cameras into MediaMTX HLS and WebRTC WHEP URLs", () => {
    const base = createDefaultCameras()[0]!;

    const hlsGateway = resolvePlaybackSource(
      {
        ...base,
        streamType: "rtsp_gateway",
        streamUrl: "cam-01",
        rtspSourceUrl: "rtsp://192.168.10.21:554/Streaming/Channels/101",
        gatewayProtocol: "hls",
      },
      DEFAULT_GATEWAY_CONFIG,
    );
    expect(hlsGateway.protocol).toBe("hls");
    expect(hlsGateway.viaGateway).toBe(true);
    expect(hlsGateway.playbackUrl).toBe("http://localhost:8888/cam-01/index.m3u8");

    const whepGateway = resolvePlaybackSource(
      {
        ...base,
        streamType: "rtsp_gateway",
        streamUrl: "cam-01",
        gatewayProtocol: "webrtc",
      },
      DEFAULT_GATEWAY_CONFIG,
    );
    expect(whepGateway.protocol).toBe("webrtc");
    expect(whepGateway.playbackUrl).toBe("http://localhost:8889/cam-01/whep");

    expect(
      buildMediaMtxUrl("rtsp://10.0.0.5:554/gate/entry", "hls", DEFAULT_GATEWAY_CONFIG, "CAM-09"),
    ).toBe("http://localhost:8888/gate/entry/index.m3u8");
  });

  it("rejects direct rtsp:// URLs during form validation", () => {
    const parsed = cameraFormSchema.safeParse({
      cameraId: "CAM-09",
      name: "Direct RTSP Attempt",
      location: "Gate 9",
      zone: "Building A",
      ipAddress: "192.168.10.99",
      streamType: "hls",
      streamUrl: "rtsp://192.168.10.99:554/live",
      resolution: "1920x1080",
      fps: 25,
      direction: "Entry",
      enabled: true,
      installationDate: "2026-03-01",
      description: "",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toMatch(/MediaMTX/i);
    }
  });
});

describe("Exponential backoff reconnection", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("doubles backoff delay up to maxDelayMs cap", () => {
    const deterministic = () => 0.5; // zero jitter offset
    expect(computeBackoffDelay(1, { initialDelayMs: 1000, maxDelayMs: 10000 }, deterministic)).toBe(
      1000,
    );
    expect(computeBackoffDelay(2, { initialDelayMs: 1000, maxDelayMs: 10000 }, deterministic)).toBe(
      2000,
    );
    expect(computeBackoffDelay(3, { initialDelayMs: 1000, maxDelayMs: 10000 }, deterministic)).toBe(
      4000,
    );
    expect(computeBackoffDelay(4, { initialDelayMs: 1000, maxDelayMs: 10000 }, deterministic)).toBe(
      8000,
    );
    expect(computeBackoffDelay(5, { initialDelayMs: 1000, maxDelayMs: 10000 }, deterministic)).toBe(
      10000,
    );
  });

  it("schedules retries, enforces maxAttempts, and resets cleanly", () => {
    vi.useFakeTimers();
    const controller = new ExponentialBackoffController(
      { initialDelayMs: 500, multiplier: 2, maxDelayMs: 5000, jitterRatio: 0, maxAttempts: 2 },
      () => 0.5,
    );
    const spy = vi.fn();

    const r1 = controller.schedule(spy);
    expect(r1.scheduled).toBe(true);
    expect(r1.attempt).toBe(1);
    expect(r1.delayMs).toBe(500);
    vi.advanceTimersByTime(500);
    expect(spy).toHaveBeenCalledWith(1);

    const r2 = controller.schedule(spy);
    expect(r2.attempt).toBe(2);
    expect(r2.delayMs).toBe(1000);
    vi.advanceTimersByTime(1000);
    expect(spy).toHaveBeenCalledWith(2);

    const r3 = controller.schedule(spy);
    expect(r3.scheduled).toBe(false);
    expect(r3.exhausted).toBe(true);

    controller.reset();
    expect(controller.getAttempt()).toBe(0);
    const r4 = controller.schedule(spy);
    expect(r4.scheduled).toBe(true);
    expect(r4.attempt).toBe(1);
  });
});

describe("Camera health monitoring & offline detection", () => {
  it("detects offline transition, increments connection failures, and emits a critical alert", () => {
    const cam = createDefaultCameras()[0]!; // CAM-01 ONLINE
    const initial = createInitialHealth(cam, new Date("2026-11-30T13:00:00Z"));
    expect(initial.status).toBe("ONLINE");

    const offlineTick = evaluateCameraHealthTick(
      cam,
      initial,
      undefined,
      "offline",
      5,
      new Date("2026-11-30T13:00:05Z"),
      () => 0.5,
    );

    expect(offlineTick.metrics.status).toBe("OFFLINE");
    expect(offlineTick.metrics.currentFps).toBe(0);
    expect(offlineTick.metrics.connectionFailures).toBe(1);
    expect(offlineTick.metrics.uptimePercent).toBe(50);
    expect(offlineTick.alert).not.toBeNull();
    expect(offlineTick.alert?.eventType).toBe("offline");
    expect(offlineTick.alert?.severity).toBe("critical");

    // Recover back online -> emits recovered alert
    const recoverTick = evaluateCameraHealthTick(
      cam,
      offlineTick.metrics,
      { status: "ONLINE", fps: 30, latencyMs: 65, error: null },
      "none",
      5,
      new Date("2026-11-30T13:00:10Z"),
      () => 0.5,
    );
    expect(recoverTick.metrics.status).toBe("ONLINE");
    expect(recoverTick.alert?.eventType).toBe("recovered");
  });

  it("escalates ONLINE streams to LAGGING when latency exceeds threshold", () => {
    const cam = createDefaultCameras()[0]!;
    const initial = createInitialHealth(cam);

    const laggingTick = evaluateCameraHealthTick(
      cam,
      initial,
      { status: "ONLINE", fps: 28, latencyMs: 2150 },
      "none",
      5,
    );
    expect(laggingTick.metrics.status).toBe("LAGGING");
    expect(laggingTick.alert?.eventType).toBe("lagging");
  });
});

describe("WebRTC WHEP signaling client", () => {
  it("exchanges SDP Offer/Answer over WHEP and tears down Location resource on close", async () => {
    const closeSpy = vi.fn();
    const setLocalSpy = vi.fn(async () => {});
    const setRemoteSpy = vi.fn(async () => {});

    class MockRTCPeerConnection {
      iceGatheringState = "complete";
      iceConnectionState = "connected";
      connectionState = "connected";
      localDescription = { type: "offer", sdp: "v=0\r\nmock-offer" };
      ontrack: ((e: { streams: MediaStream[]; track: MediaStreamTrack }) => void) | null = null;
      oniceconnectionstatechange: (() => void) | null = null;
      addTransceiver = vi.fn();
      addEventListener = vi.fn();
      removeEventListener = vi.fn();
      createOffer = vi.fn(async () => ({ type: "offer" as const, sdp: "v=0\r\nmock-offer" }));
      setLocalDescription = setLocalSpy;
      setRemoteDescription = setRemoteSpy;
      getStats = vi.fn(async () => new Map());
      close = closeSpy;
    }

    vi.stubGlobal("RTCPeerConnection", MockRTCPeerConnection);

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        return new Response("v=0\r\nmock-answer", {
          status: 201,
          headers: { Location: "/cam-01/whep/session-42" },
        });
      }
      return new Response(null, { status: 204 });
    });

    const onStateChange = vi.fn();
    const handle = await connectWhepStream(
      "http://localhost:8889/cam-01/whep",
      ["stun:stun.l.google.com:19302"],
      {
        onStream: vi.fn(),
        onStateChange,
        onError: vi.fn(),
      },
      mockFetch as unknown as typeof fetch,
    );

    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:8889/cam-01/whep",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "Content-Type": "application/sdp" }),
      }),
    );
    expect(setRemoteSpy).toHaveBeenCalledWith({ type: "answer", sdp: "v=0\r\nmock-answer" });

    await handle.close();
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:8889/cam-01/whep/session-42",
      expect.objectContaining({ method: "DELETE" }),
    );

    vi.unstubAllGlobals();
  });
});

describe("Google Apps Script backend client", () => {
  it("does not use deployment environment settings in tests", () => {
    expect(getEnvAppsScriptConfig()).toEqual({ webAppUrl: "", apiKey: "" });
  });

  it("sends CORS-safe text/plain POST payloads and parses envelopes", async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ok: true,
          service: "gatewatch-apps-script-backend",
          cameraCount: 4,
          alertCount: 1,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const client = new AppsScriptClient(
      {
        webAppUrl: "https://script.google.com/macros/s/test-deploy/exec",
        apiKey: "secret-123",
      },
      mockFetch as unknown as typeof fetch,
    );

    const health = await client.checkHealth();
    expect(health.ok).toBe(true);
    expect(health.cameraCount).toBe(4);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("action=health&apiKey=secret-123"),
      expect.objectContaining({ method: "GET" }),
    );

    await client.deleteCamera("cam-uuid-01");
    expect(mockFetch).toHaveBeenLastCalledWith(
      "https://script.google.com/macros/s/test-deploy/exec",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
      }),
    );
  });
});
