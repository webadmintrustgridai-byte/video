export interface WebRtcStatsSnapshot {
  fps: number;
  latencyMs: number;
  packetsLost: number;
  connectionState: string;
}

export interface WebRtcSessionHandle {
  mode: "whep" | "loopback";
  getStats: () => Promise<WebRtcStatsSnapshot>;
  close: () => Promise<void>;
}

export interface WebRtcSessionCallbacks {
  onStream: (stream: MediaStream) => void;
  onStateChange: (state: "connecting" | "connected" | "disconnected" | "failed") => void;
  onError: (message: string) => void;
}

export function isWebRtcLoopbackUrl(url: string): boolean {
  const normalized = url.trim().toLowerCase();
  return (
    normalized === "" ||
    normalized.startsWith("webrtc://loopback") ||
    normalized.startsWith("loopback://")
  );
}

async function waitForIceGatheringComplete(
  pc: RTCPeerConnection,
  timeoutMs: number = 2500,
): Promise<void> {
  if (pc.iceGatheringState === "complete") return;
  await new Promise<void>((resolve) => {
    const timer = globalThis.setTimeout(() => {
      pc.removeEventListener("icegatheringstatechange", onChange);
      resolve();
    }, timeoutMs);

    const onChange = () => {
      if (pc.iceGatheringState === "complete") {
        globalThis.clearTimeout(timer);
        pc.removeEventListener("icegatheringstatechange", onChange);
        resolve();
      }
    };
    pc.addEventListener("icegatheringstatechange", onChange);
  });
}

async function readInboundStats(pc: RTCPeerConnection): Promise<WebRtcStatsSnapshot> {
  let fps = 0;
  let latencyMs = 45;
  let packetsLost = 0;

  try {
    const stats = await pc.getStats();
    stats.forEach((report) => {
      if (report.type === "inbound-rtp" && report.kind === "video") {
        const typed = report as RTCInboundRtpStreamStats & {
          framesPerSecond?: number;
          jitterBufferDelay?: number;
          jitterBufferEmittedCount?: number;
          packetsLost?: number;
        };
        if (typeof typed.framesPerSecond === "number" && Number.isFinite(typed.framesPerSecond)) {
          fps = Math.round(typed.framesPerSecond);
        }
        if (
          typeof typed.jitterBufferDelay === "number" &&
          typeof typed.jitterBufferEmittedCount === "number" &&
          typed.jitterBufferEmittedCount > 0
        ) {
          latencyMs = Math.max(
            12,
            Math.round((typed.jitterBufferDelay / typed.jitterBufferEmittedCount) * 1000),
          );
        }
        if (typeof typed.packetsLost === "number") {
          packetsLost = typed.packetsLost;
        }
      }
      if (
        report.type === "candidate-pair" &&
        (report as RTCIceCandidatePairStats).state === "succeeded"
      ) {
        const pair = report as RTCIceCandidatePairStats;
        if (
          typeof pair.currentRoundTripTime === "number" &&
          Number.isFinite(pair.currentRoundTripTime)
        ) {
          latencyMs = Math.max(latencyMs, Math.round(pair.currentRoundTripTime * 1000));
        }
      }
    });
  } catch {
    // Ignore transient stats errors while tearing down
  }

  return {
    fps,
    latencyMs,
    packetsLost,
    connectionState: pc.iceConnectionState || pc.connectionState || "connected",
  };
}

/**
 * Establishes a MediaMTX / RFC WHEP WebRTC playback session via SDP Offer/Answer over HTTP.
 */
export async function connectWhepStream(
  whepUrl: string,
  stunServers: string[],
  callbacks: WebRtcSessionCallbacks,
  fetchFn: typeof fetch = (...args) => globalThis.fetch(...args),
): Promise<WebRtcSessionHandle> {
  if (typeof RTCPeerConnection === "undefined") {
    throw new Error("WebRTC (RTCPeerConnection) is not supported in this browser.");
  }

  callbacks.onStateChange("connecting");
  const pc = new RTCPeerConnection({
    iceServers: stunServers.length > 0 ? [{ urls: stunServers }] : [],
  });

  let resourceUrl: string | null = null;
  let closed = false;

  pc.addTransceiver("video", { direction: "recvonly" });
  pc.addTransceiver("audio", { direction: "recvonly" });

  pc.ontrack = (event) => {
    if (closed) return;
    const stream = event.streams[0] ?? new MediaStream([event.track]);
    callbacks.onStream(stream);
  };

  pc.oniceconnectionstatechange = () => {
    if (closed) return;
    const state = pc.iceConnectionState;
    if (state === "connected" || state === "completed") {
      callbacks.onStateChange("connected");
    } else if (state === "disconnected") {
      callbacks.onStateChange("disconnected");
    } else if (state === "failed" || state === "closed") {
      callbacks.onStateChange("failed");
    }
  };

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGatheringComplete(pc);

    const localSdp = pc.localDescription?.sdp ?? offer.sdp ?? "";
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 8000);

    let response: Response;
    try {
      response = await fetchFn(whepUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/sdp",
          Accept: "application/sdp",
        },
        body: localSdp,
        signal: controller.signal,
      });
    } finally {
      globalThis.clearTimeout(timer);
    }

    if (!response.ok) {
      throw new Error(`WHEP signaling failed (HTTP ${response.status})`);
    }

    const answerSdp = await response.text();
    const locationHeader = response.headers.get("Location");
    if (locationHeader) {
      try {
        resourceUrl = new URL(locationHeader, whepUrl).toString();
      } catch {
        resourceUrl = locationHeader;
      }
    }

    if (!closed) {
      await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
    }
  } catch (err) {
    pc.close();
    const message = err instanceof Error ? err.message : "WebRTC WHEP handshake failed";
    callbacks.onError(message);
    throw err;
  }

  return {
    mode: "whep",
    getStats: () => readInboundStats(pc),
    close: async () => {
      if (closed) return;
      closed = true;
      pc.close();
      if (resourceUrl) {
        try {
          await fetchFn(resourceUrl, { method: "DELETE" });
        } catch {
          // Best-effort WHEP resource cleanup
        }
      }
    },
  };
}

/**
 * Establishes a real local browser-to-browser RTCPeerConnection loopback stream
 * backed by a live synthesized CCTV canvas feed, enabling offline verification
 * of WebRTC SDP negotiation, MediaStream rendering, and RTCPeerConnection.getStats().
 */
export async function connectLoopbackWebRtcStream(
  cameraId: string,
  cameraName: string,
  targetFps: number,
  backgroundImageUrl: string | undefined,
  callbacks: WebRtcSessionCallbacks,
): Promise<WebRtcSessionHandle> {
  if (typeof RTCPeerConnection === "undefined" || typeof document === "undefined") {
    throw new Error("WebRTC loopback is unavailable in this environment.");
  }

  callbacks.onStateChange("connecting");

  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");

  let bgImage: HTMLImageElement | null = null;
  if (backgroundImageUrl) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = backgroundImageUrl;
    img.onload = () => {
      bgImage = img;
    };
  }

  let frame = 0;
  const intervalMs = Math.max(33, Math.round(1000 / Math.min(30, Math.max(10, targetFps))));

  const drawFrame = () => {
    if (!ctx) return;
    frame += 1;
    ctx.fillStyle = "#0e151a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
      ctx.drawImage(bgImage, 0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "rgba(10, 18, 24, 0.28)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.strokeStyle = "rgba(45, 212, 191, 0.16)";
      for (let x = 0; x < canvas.width; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
      }
    }

    // Moving synthetic vehicle tracking target
    const progress = (frame * 2.5) % (canvas.width + 160);
    const boxX = progress - 80;
    const boxY = 175 + Math.sin(frame / 18) * 14;
    ctx.strokeStyle = "#34d399";
    ctx.lineWidth = 2;
    ctx.strokeRect(boxX, boxY, 128, 68);
    ctx.fillStyle = "rgba(52, 211, 153, 0.9)";
    ctx.fillRect(boxX, boxY - 18, 92, 18);
    ctx.fillStyle = "#0b1a16";
    ctx.font = "600 10px monospace";
    ctx.fillText("WEBRTC · LIVE", boxX + 6, boxY - 5);

    // Subtle HUD bar burned into loopback video frame
    ctx.fillStyle = "rgba(12, 18, 24, 0.72)";
    ctx.fillRect(10, canvas.height - 30, 310, 20);
    ctx.fillStyle = "#e2f1f8";
    ctx.font = "11px monospace";
    const stamp = new Date().toISOString().replace("T", " ").slice(0, 19);
    ctx.fillText(`${cameraId} · ${cameraName.slice(0, 16)} · ${stamp}`, 16, canvas.height - 16);
  };

  drawFrame();
  const drawTimer = globalThis.setInterval(drawFrame, intervalMs);

  const captureStreamFn = (
    canvas as HTMLCanvasElement & {
      captureStream?: (frameRate?: number) => MediaStream;
    }
  ).captureStream;

  if (typeof captureStreamFn !== "function") {
    globalThis.clearInterval(drawTimer);
    throw new Error("Canvas captureStream() is not supported in this browser.");
  }

  const localStream = captureStreamFn.call(canvas, Math.min(30, targetFps));
  const senderPc = new RTCPeerConnection();
  const receiverPc = new RTCPeerConnection();
  let closed = false;

  senderPc.onicecandidate = (event) => {
    if (event.candidate && !closed) {
      void receiverPc.addIceCandidate(event.candidate);
    }
  };
  receiverPc.onicecandidate = (event) => {
    if (event.candidate && !closed) {
      void senderPc.addIceCandidate(event.candidate);
    }
  };

  receiverPc.ontrack = (event) => {
    if (closed) return;
    const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
    callbacks.onStream(remoteStream);
    callbacks.onStateChange("connected");
  };

  receiverPc.oniceconnectionstatechange = () => {
    if (closed) return;
    if (
      receiverPc.iceConnectionState === "connected" ||
      receiverPc.iceConnectionState === "completed"
    ) {
      callbacks.onStateChange("connected");
    } else if (receiverPc.iceConnectionState === "failed") {
      callbacks.onStateChange("failed");
    }
  };

  for (const track of localStream.getTracks()) {
    senderPc.addTrack(track, localStream);
  }

  const offer = await senderPc.createOffer();
  await senderPc.setLocalDescription(offer);
  await receiverPc.setRemoteDescription(offer);
  const answer = await receiverPc.createAnswer();
  await receiverPc.setLocalDescription(answer);
  await senderPc.setRemoteDescription(answer);

  return {
    mode: "loopback",
    getStats: async () => {
      const stats = await readInboundStats(receiverPc);
      return {
        ...stats,
        fps: stats.fps > 0 ? stats.fps : Math.min(30, targetFps),
        latencyMs: Math.max(18, Math.min(140, stats.latencyMs || 38)),
      };
    },
    close: async () => {
      if (closed) return;
      closed = true;
      globalThis.clearInterval(drawTimer);
      for (const track of localStream.getTracks()) {
        track.stop();
      }
      senderPc.close();
      receiverPc.close();
    },
  };
}
