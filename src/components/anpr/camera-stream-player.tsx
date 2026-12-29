import Hls from "hls.js";
import {
  AlertOctagon,
  AlertTriangle,
  Loader2,
  PowerOff,
  RefreshCw,
  ShieldAlert,
  WifiOff,
} from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";

import { Button } from "@/components/ui/button";
import { CAMERA_SCENE_ASSETS } from "@/lib/anpr/default-cameras";
import { resolvePlaybackSource } from "@/lib/anpr/gateway";
import { getMobileMediaStream, subscribeMobileStreams } from "@/lib/anpr/live-mobile-stream";
import { ExponentialBackoffController } from "@/lib/anpr/reconnect-backoff";
import type {
  CameraRecord,
  CameraStatus,
  GatewayConfig,
  SimulatedFaultMode,
  StreamTelemetryReport,
} from "@/lib/anpr/types";
import {
  connectLoopbackWebRtcStream,
  connectWhepStream,
  isWebRtcLoopbackUrl,
  type WebRtcSessionHandle,
} from "@/lib/anpr/webrtc-client";

export interface CameraStreamPlayerHandle {
  captureSnapshot: () => { dataUrl: string; resolution: string } | null;
  forceReconnect: () => void;
}

export interface CameraStreamPlayerProps {
  camera: CameraRecord;
  gatewayConfig: GatewayConfig;
  uploadedBlobUrls: Record<string, string>;
  faultMode?: SimulatedFaultMode;
  muted: boolean;
  zoom: number;
  pan: { x: number; y: number };
  refreshNonce: number;
  onTelemetry?: (report: StreamTelemetryReport) => void;
  onManualRefresh?: () => void;
}

export const CameraStreamPlayer = forwardRef<CameraStreamPlayerHandle, CameraStreamPlayerProps>(
  function CameraStreamPlayer(
    {
      camera,
      gatewayConfig,
      uploadedBlobUrls,
      faultMode = "none",
      muted,
      zoom,
      pan,
      refreshNonce,
      onTelemetry,
      onManualRefresh,
    },
    ref,
  ) {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const backoffRef = useRef<ExponentialBackoffController>(new ExponentialBackoffController());
    const hlsRef = useRef<Hls | null>(null);
    const webrtcRef = useRef<WebRtcSessionHandle | null>(null);

    const [playerStatus, setPlayerStatus] = useState<CameraStatus>(
      camera.enabled ? camera.status : "OFFLINE",
    );
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [retryInfo, setRetryInfo] = useState<{ attempt: number; countdownSec: number } | null>(
      null,
    );
    const [internalRetryNonce, setInternalRetryNonce] = useState(0);

    const onTelemetryRef = useRef(onTelemetry);
    useEffect(() => {
      onTelemetryRef.current = onTelemetry;
    }, [onTelemetry]);

    const resolved = useMemo(
      () => resolvePlaybackSource(camera, gatewayConfig, uploadedBlobUrls),
      [camera, gatewayConfig, uploadedBlobUrls],
    );

    const emitTelemetry = useCallback((report: StreamTelemetryReport) => {
      setPlayerStatus(report.status);
      onTelemetryRef.current?.(report);
    }, []);

    const scheduleReconnect = useCallback(
      (reason: string, failStatus: CameraStatus = "OFFLINE") => {
        setErrorMessage(reason);
        const result = backoffRef.current.schedule(() => {
          setRetryInfo(null);
          setInternalRetryNonce((n) => n + 1);
        });

        if (result.exhausted || !result.scheduled || result.delayMs === null) {
          setRetryInfo(null);
          emitTelemetry({
            status: "ERROR",
            fps: 0,
            latencyMs: 0,
            error: `${reason} (max reconnect attempts reached)`,
            retryAttempt: result.attempt,
            nextRetryInMs: null,
            connectionFailureDelta: 1,
          });
          return;
        }

        setRetryInfo({
          attempt: result.attempt,
          countdownSec: Math.max(1, Math.ceil(result.delayMs / 1000)),
        });
        emitTelemetry({
          status: failStatus,
          fps: 0,
          latencyMs: 0,
          error: reason,
          retryAttempt: result.attempt,
          nextRetryInMs: result.delayMs,
          connectionFailureDelta: 1,
          reconnectionDelta: 1,
        });
      },
      [emitTelemetry],
    );

    // Countdown tick for UI badge during exponential backoff wait
    useEffect(() => {
      if (!retryInfo) return;
      const timer = window.setInterval(() => {
        const remaining = backoffRef.current.getRemainingMs();
        if (remaining === null) {
          setRetryInfo(null);
          return;
        }
        setRetryInfo((prev) =>
          prev ? { ...prev, countdownSec: Math.max(1, Math.ceil(remaining / 1000)) } : null,
        );
      }, 500);
      return () => window.clearInterval(timer);
    }, [retryInfo]);

    const triggerManualReconnect = useCallback(() => {
      backoffRef.current.reset();
      setRetryInfo(null);
      setErrorMessage(null);
      setInternalRetryNonce((n) => n + 1);
      onManualRefresh?.();
    }, [onManualRefresh]);

    // Sync mute property on video element
    useEffect(() => {
      if (videoRef.current) {
        videoRef.current.muted = muted;
      }
    }, [muted]);

    // Reset backoff when user triggers external refresh or changes stream URL
    useEffect(() => {
      backoffRef.current.reset();
      setRetryInfo(null);
    }, [refreshNonce, resolved.playbackUrl, camera.streamType, camera.enabled]);

    // Imperative snapshot & refresh handle
    useImperativeHandle(
      ref,
      () => ({
        forceReconnect: triggerManualReconnect,
        captureSnapshot: () => {
          const outCanvas = document.createElement("canvas");
          let srcWidth = 1280;
          let srcHeight = 720;

          if (resolved.protocol === "simulated" && canvasRef.current) {
            srcWidth = canvasRef.current.width || 640;
            srcHeight = canvasRef.current.height || 360;
            outCanvas.width = srcWidth;
            outCanvas.height = srcHeight;
            const ctx = outCanvas.getContext("2d");
            if (!ctx) return null;
            ctx.drawImage(canvasRef.current, 0, 0, srcWidth, srcHeight);
          } else if (videoRef.current && videoRef.current.videoWidth > 0) {
            srcWidth = videoRef.current.videoWidth;
            srcHeight = videoRef.current.videoHeight;
            outCanvas.width = srcWidth;
            outCanvas.height = srcHeight;
            const ctx = outCanvas.getContext("2d");
            if (!ctx) return null;
            try {
              ctx.drawImage(videoRef.current, 0, 0, srcWidth, srcHeight);
            } catch {
              // Tainted cross-origin video fallback banner
              ctx.fillStyle = "#10171b";
              ctx.fillRect(0, 0, srcWidth, srcHeight);
              ctx.fillStyle = "#e2f1f8";
              ctx.font = "16px monospace";
              ctx.fillText(
                `${camera.cameraId} · ${camera.name} (CORS-restricted frame capture)`,
                24,
                srcHeight / 2,
              );
            }
          } else {
            outCanvas.width = 640;
            outCanvas.height = 360;
            srcWidth = 640;
            srcHeight = 360;
            const ctx = outCanvas.getContext("2d");
            if (!ctx) return null;
            ctx.fillStyle = "#10171b";
            ctx.fillRect(0, 0, 640, 360);
            ctx.fillStyle = "#e2f1f8";
            ctx.font = "14px monospace";
            ctx.fillText(`${camera.cameraId} · ${camera.name} · ${playerStatus}`, 24, 180);
          }

          // Burn-in forensic snapshot watermark
          const ctx = outCanvas.getContext("2d");
          if (ctx) {
            ctx.fillStyle = "rgba(10, 16, 20, 0.78)";
            ctx.fillRect(0, outCanvas.height - 32, outCanvas.width, 32);
            ctx.fillStyle = "#5eead4";
            ctx.font = "600 12px monospace";
            const stamp = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
            ctx.fillText(
              `TRUSTGRID.AI | ${camera.cameraId} · ${camera.name} | ${camera.zone} | ${stamp}`,
              12,
              outCanvas.height - 11,
            );
          }

          return {
            dataUrl: outCanvas.toDataURL("image/png"),
            resolution: `${srcWidth}x${srcHeight}`,
          };
        },
      }),
      [
        camera.cameraId,
        camera.name,
        camera.zone,
        playerStatus,
        resolved.protocol,
        triggerManualReconnect,
      ],
    );

    // -------------------------------------------------------------------------
    // Main streaming lifecycle effect (HLS, WebRTC, Uploaded Video, Blocked RTSP)
    // -------------------------------------------------------------------------
    useEffect(() => {
      let cancelled = false;
      const cleanupCallbacks: Array<() => void> = [];

      const cleanupStreams = () => {
        cancelled = true;
        if (hlsRef.current) {
          hlsRef.current.destroy();
          hlsRef.current = null;
        }
        if (webrtcRef.current) {
          const handle = webrtcRef.current;
          webrtcRef.current = null;
          void handle.close();
        }
        if (videoRef.current) {
          videoRef.current.pause();
          videoRef.current.srcObject = null;
          videoRef.current.removeAttribute("src");
          videoRef.current.load();
        }
        for (const fn of cleanupCallbacks) {
          fn();
        }
      };

      if (!camera.enabled) {
        backoffRef.current.cancelTimer();
        setRetryInfo(null);
        setErrorMessage(null);
        setPlayerStatus("OFFLINE");
        return cleanupStreams;
      }

      if (resolved.protocol === "blocked_rtsp") {
        backoffRef.current.cancelTimer();
        setRetryInfo(null);
        setErrorMessage(
          resolved.error ??
            "Direct RTSP playback inside the browser is not allowed. Route via MediaMTX Gateway.",
        );
        emitTelemetry({
          status: "ERROR",
          fps: 0,
          latencyMs: 0,
          error: resolved.error ?? "Direct RTSP blocked",
        });
        return cleanupStreams;
      }

      if (faultMode === "offline") {
        scheduleReconnect("Camera signal lost (simulated offline fault)", "OFFLINE");
        return cleanupStreams;
      }

      if (faultMode === "error") {
        scheduleReconnect("Stream pipeline fault (simulated error)", "ERROR");
        return cleanupStreams;
      }

      // Simulated CCTV feed uses its own canvas animation effect below
      if (resolved.protocol === "simulated") {
        backoffRef.current.reset();
        setRetryInfo(null);
        setErrorMessage(null);
        emitTelemetry({
          status: faultMode === "lagging" ? "LAGGING" : "ONLINE",
          fps: faultMode === "lagging" ? Math.max(5, Math.round(camera.fps * 0.4)) : camera.fps,
          latencyMs: faultMode === "lagging" ? 2100 : 58,
          error: faultMode === "lagging" ? "Simulated high latency / frame drop" : null,
          retryAttempt: 0,
          nextRetryInMs: null,
        });
        return cleanupStreams;
      }

      const video = videoRef.current;
      if (!video) return cleanupStreams;

      // ---------------------- Live Mobile Field Camera Stream ----------------------
      if (resolved.protocol === "mobile_stream") {
        const attachMobileStream = () => {
          if (cancelled) return;
          const liveStream = getMobileMediaStream(camera.cameraId);
          if (liveStream) {
            video.srcObject = liveStream;
            video.muted = muted;
            void video.play().catch(() => {});
            backoffRef.current.reset();
            setRetryInfo(null);
            setErrorMessage(null);
            emitTelemetry({
              status: faultMode === "lagging" ? "LAGGING" : "ONLINE",
              fps: camera.fps || 30,
              latencyMs: faultMode === "lagging" ? 1850 : 42,
              error: null,
              retryAttempt: 0,
              nextRetryInMs: null,
            });
          } else {
            video.srcObject = null;
            setErrorMessage(
              "Mobile Field Capture stream awaiting broadcast from /capture PWA device.",
            );
            emitTelemetry({
              status: "OFFLINE",
              fps: 0,
              latencyMs: 0,
              error: "Awaiting live mobile PWA stream",
            });
          }
        };

        attachMobileStream();
        const unsub = subscribeMobileStreams(attachMobileStream);
        cleanupCallbacks.push(() => {
          unsub();
          try {
            video.srcObject = null;
          } catch {
            /* Ignore srcObject reset */
          }
        });
        return cleanupStreams;
      }

      // ---------------------- Uploaded Test Video ----------------------
      if (resolved.protocol === "uploaded_video") {
        if (!resolved.playbackUrl) {
          setErrorMessage("No test video file attached. Edit camera to attach an MP4/WebM clip.");
          emitTelemetry({
            status: "OFFLINE",
            fps: 0,
            latencyMs: 0,
            error: "Missing uploaded test video file",
          });
          return cleanupStreams;
        }

        emitTelemetry({ status: "CONNECTING", error: null });
        video.src = resolved.playbackUrl;
        video.loop = true;
        video.muted = muted;

        const onPlaying = () => {
          if (cancelled) return;
          backoffRef.current.reset();
          setRetryInfo(null);
          setErrorMessage(null);
          emitTelemetry({
            status: faultMode === "lagging" ? "LAGGING" : "ONLINE",
            fps: faultMode === "lagging" ? Math.max(6, Math.round(camera.fps * 0.45)) : camera.fps,
            latencyMs: faultMode === "lagging" ? 1950 : 24,
            error: null,
            retryAttempt: 0,
            nextRetryInMs: null,
          });
        };

        const onError = () => {
          if (cancelled) return;
          scheduleReconnect("Uploaded video clip could not be decoded by the browser.", "ERROR");
        };

        video.addEventListener("playing", onPlaying);
        video.addEventListener("error", onError);
        cleanupCallbacks.push(() => {
          video.removeEventListener("playing", onPlaying);
          video.removeEventListener("error", onError);
        });

        void video.play().catch(() => {
          // Autoplay may be blocked until user interaction; mark online once metadata loads
        });

        const onLoadedMetadata = () => {
          if (cancelled) return;
          onPlaying();
        };
        video.addEventListener("loadedmetadata", onLoadedMetadata);
        cleanupCallbacks.push(() => video.removeEventListener("loadedmetadata", onLoadedMetadata));

        return cleanupStreams;
      }

      // ---------------------- HLS (.m3u8) via Hls.js ----------------------
      if (resolved.protocol === "hls") {
        if (!resolved.playbackUrl) {
          setErrorMessage("HLS stream URL is empty.");
          emitTelemetry({ status: "ERROR", fps: 0, latencyMs: 0, error: "Empty HLS URL" });
          return cleanupStreams;
        }

        emitTelemetry({ status: "CONNECTING", error: null });
        let mediaErrorRecoveries = 0;
        let lastFragLatencyMs = 420;
        let lastFrameCount = 0;
        let lastSampleTs = performance.now();

        if (Hls.isSupported()) {
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
            backBufferLength: 30,
            liveSyncDurationCount: 3,
            maxBufferLength: 12,
          });
          hlsRef.current = hls;

          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (cancelled) return;
            backoffRef.current.reset();
            setRetryInfo(null);
            setErrorMessage(null);
            void video.play().catch(() => {});
            emitTelemetry({
              status: faultMode === "lagging" ? "LAGGING" : "ONLINE",
              fps: camera.fps,
              latencyMs: faultMode === "lagging" ? 2250 : lastFragLatencyMs,
              error: null,
              retryAttempt: 0,
              nextRetryInMs: null,
            });
          });

          hls.on(Hls.Events.FRAG_LOADED, (_event, data) => {
            if (cancelled) return;
            const loadTime = data.frag?.stats?.loading
              ? Math.max(
                  20,
                  Math.round(data.frag.stats.loading.end - data.frag.stats.loading.start),
                )
              : 350;
            lastFragLatencyMs = Math.round(loadTime + (hls.latency ? hls.latency * 1000 : 280));
          });

          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (cancelled) return;
            if (!data.fatal) return;

            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaErrorRecoveries < 2) {
              mediaErrorRecoveries += 1;
              hls.recoverMediaError();
              return;
            }

            hls.destroy();
            hlsRef.current = null;
            const detail = data.details || data.type || "HLS playback error";
            scheduleReconnect(
              `HLS stream interrupted (${detail})`,
              data.type === Hls.ErrorTypes.NETWORK_ERROR ? "OFFLINE" : "ERROR",
            );
          });

          hls.attachMedia(video);
          hls.loadSource(resolved.playbackUrl);
        } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = resolved.playbackUrl;
          const onNativePlay = () => {
            if (cancelled) return;
            backoffRef.current.reset();
            setRetryInfo(null);
            setErrorMessage(null);
            emitTelemetry({
              status: faultMode === "lagging" ? "LAGGING" : "ONLINE",
              fps: camera.fps,
              latencyMs: faultMode === "lagging" ? 2200 : 480,
              error: null,
            });
          };
          const onNativeErr = () => {
            if (cancelled) return;
            scheduleReconnect("Native HLS playback error", "OFFLINE");
          };
          video.addEventListener("playing", onNativePlay);
          video.addEventListener("error", onNativeErr);
          cleanupCallbacks.push(() => {
            video.removeEventListener("playing", onNativePlay);
            video.removeEventListener("error", onNativeErr);
          });
          void video.play().catch(() => {});
        } else {
          setErrorMessage("HLS playback is not supported in this browser.");
          emitTelemetry({
            status: "ERROR",
            fps: 0,
            latencyMs: 0,
            error: "Browser does not support MSE / HLS",
          });
          return cleanupStreams;
        }

        const statsTimer = window.setInterval(() => {
          if (cancelled || !video || video.paused || video.readyState < 2) return;
          const nowTs = performance.now();
          const dtSec = Math.max(0.5, (nowTs - lastSampleTs) / 1000);
          let measuredFps = camera.fps;
          const quality = video.getVideoPlaybackQuality?.();
          if (quality && typeof quality.totalVideoFrames === "number") {
            const deltaFrames = quality.totalVideoFrames - lastFrameCount;
            lastFrameCount = quality.totalVideoFrames;
            if (deltaFrames > 0) {
              measuredFps = Math.min(camera.fps, Math.round(deltaFrames / dtSec));
            }
          }
          lastSampleTs = nowTs;

          emitTelemetry({
            status: faultMode === "lagging" ? "LAGGING" : "ONLINE",
            fps: faultMode === "lagging" ? Math.max(5, Math.round(camera.fps * 0.4)) : measuredFps,
            latencyMs: faultMode === "lagging" ? 2300 : lastFragLatencyMs,
            error: null,
          });
        }, 2500);
        cleanupCallbacks.push(() => window.clearInterval(statsTimer));

        return cleanupStreams;
      }

      // ---------------------- WebRTC (WHEP / Local Loopback) ----------------------
      if (resolved.protocol === "webrtc") {
        emitTelemetry({ status: "CONNECTING", error: null });

        const callbacks = {
          onStream: (stream: MediaStream) => {
            if (cancelled || !videoRef.current) return;
            videoRef.current.srcObject = stream;
            videoRef.current.muted = muted;
            void videoRef.current.play().catch(() => {});
          },
          onStateChange: (state: "connecting" | "connected" | "disconnected" | "failed") => {
            if (cancelled) return;
            if (state === "connected") {
              backoffRef.current.reset();
              setRetryInfo(null);
              setErrorMessage(null);
              emitTelemetry({
                status: faultMode === "lagging" ? "LAGGING" : "ONLINE",
                fps: camera.fps,
                latencyMs: faultMode === "lagging" ? 1900 : 42,
                error: null,
                retryAttempt: 0,
                nextRetryInMs: null,
              });
            } else if (state === "connecting") {
              emitTelemetry({ status: "CONNECTING", error: null });
            } else if (state === "disconnected" || state === "failed") {
              scheduleReconnect(
                `WebRTC ICE connection ${state}`,
                state === "failed" ? "ERROR" : "OFFLINE",
              );
            }
          },
          onError: (msg: string) => {
            if (cancelled) return;
            scheduleReconnect(msg, "OFFLINE");
          },
        };

        const sessionPromise = isWebRtcLoopbackUrl(resolved.playbackUrl)
          ? connectLoopbackWebRtcStream(
              camera.cameraId,
              camera.name,
              camera.fps,
              camera.previewImage ?? CAMERA_SCENE_ASSETS.westGate,
              callbacks,
            )
          : connectWhepStream(resolved.playbackUrl, gatewayConfig.stunServers, callbacks);

        sessionPromise
          .then((handle) => {
            if (cancelled) {
              void handle.close();
              return;
            }
            webrtcRef.current = handle;

            const statsTimer = window.setInterval(() => {
              if (cancelled) return;
              void handle.getStats().then((stats) => {
                if (cancelled) return;
                emitTelemetry({
                  status: faultMode === "lagging" ? "LAGGING" : "ONLINE",
                  fps:
                    faultMode === "lagging"
                      ? Math.max(5, Math.round(camera.fps * 0.45))
                      : stats.fps || camera.fps,
                  latencyMs: faultMode === "lagging" ? 1950 : stats.latencyMs,
                  error: null,
                });
              });
            }, 2500);
            cleanupCallbacks.push(() => window.clearInterval(statsTimer));
          })
          .catch((err) => {
            if (cancelled) return;
            const msg = err instanceof Error ? err.message : "Unable to connect WebRTC feed";
            scheduleReconnect(msg, "OFFLINE");
          });

        return cleanupStreams;
      }

      return cleanupStreams;
    }, [
      camera.cameraId,
      camera.enabled,
      camera.fps,
      camera.name,
      camera.previewImage,
      camera.streamType,
      emitTelemetry,
      faultMode,
      gatewayConfig.stunServers,
      internalRetryNonce,
      muted,
      refreshNonce,
      resolved.error,
      resolved.playbackUrl,
      resolved.protocol,
      scheduleReconnect,
    ]);

    // -------------------------------------------------------------------------
    // Simulated CCTV Canvas Renderer (smooth live scene with vehicle tracking)
    // -------------------------------------------------------------------------
    useEffect(() => {
      if (resolved.protocol !== "simulated") return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      let active = true;
      let frameIndex = 0;
      let bgImage: HTMLImageElement | null = null;
      const bgUrl = camera.previewImage || CAMERA_SCENE_ASSETS.campusEntry;

      if (bgUrl) {
        const img = new Image();
        img.src = bgUrl;
        img.onload = () => {
          bgImage = img;
        };
      }

      const draw = () => {
        if (!active) return;
        frameIndex += 1;
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
          ctx.save();
          if (!camera.enabled || faultMode === "offline" || faultMode === "error") {
            ctx.filter = "grayscale(70%) brightness(55%)";
          }
          ctx.drawImage(bgImage, 0, 0, w, h);
          ctx.restore();
        } else {
          ctx.fillStyle = "#111920";
          ctx.fillRect(0, 0, w, h);
        }

        // Subtle tactical vignette
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, "rgba(10,16,20,0.45)");
        grad.addColorStop(0.5, "rgba(10,16,20,0.08)");
        grad.addColorStop(1, "rgba(10,16,20,0.55)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        if (camera.enabled && faultMode !== "offline" && faultMode !== "error") {
          // Animated simulated vehicle bounding track
          const speed = faultMode === "lagging" ? 0.55 : 1.45;
          const phase = ((frameIndex * speed) % (w + 180)) - 90;
          const trackX = camera.direction === "Exit" ? w - phase - 130 : phase;
          const trackY = h * 0.44 + Math.sin(frameIndex / 22) * 10;

          ctx.strokeStyle = faultMode === "lagging" ? "#eab308" : "#34d399";
          ctx.lineWidth = 2;
          ctx.strokeRect(trackX, trackY, 136, 76);

          // Corner reticles
          ctx.fillStyle = faultMode === "lagging" ? "#eab308" : "#34d399";
          ctx.fillRect(trackX, trackY - 18, 96, 18);
          ctx.fillStyle = "#0a1714";
          ctx.font = "600 10px monospace";
          ctx.fillText(
            faultMode === "lagging" ? "LAG · SIM" : "TRACK · SIM",
            trackX + 6,
            trackY - 5,
          );
        }

        // Camera resolution & frame counter in bottom-left of canvas
        ctx.fillStyle = "rgba(12, 18, 24, 0.72)";
        ctx.fillRect(10, h - 28, 224, 18);
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "10px monospace";
        ctx.fillText(
          `${camera.cameraId} · ${camera.resolution} · ${camera.direction.toUpperCase()}`,
          16,
          h - 15,
        );
      };

      draw();
      const fpsCap = faultMode === "lagging" ? 4 : Math.min(20, Math.max(8, camera.fps));
      const timer = window.setInterval(draw, Math.round(1000 / fpsCap));
      return () => {
        active = false;
        window.clearInterval(timer);
      };
    }, [
      camera.cameraId,
      camera.direction,
      camera.enabled,
      camera.fps,
      camera.previewImage,
      camera.resolution,
      faultMode,
      resolved.protocol,
    ]);

    const transformStyle = {
      transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)`,
      transformOrigin: "center center",
    };

    const showVideoElement =
      resolved.protocol === "hls" ||
      resolved.protocol === "webrtc" ||
      resolved.protocol === "uploaded_video" ||
      resolved.protocol === "mobile_stream";

    return (
      <div className="relative h-full w-full overflow-hidden bg-muted select-none">
        {resolved.protocol === "simulated" && (
          <canvas
            ref={canvasRef}
            width={640}
            height={360}
            aria-label={`Simulated CCTV feed for ${camera.name}`}
            className="h-full w-full object-cover transition-transform duration-150"
            style={transformStyle}
          />
        )}

        {showVideoElement && (
          <video
            ref={videoRef}
            playsInline
            autoPlay
            muted={muted}
            crossOrigin="anonymous"
            poster={camera.previewImage}
            aria-label={`Live stream for ${camera.name}`}
            className="h-full w-full bg-background object-cover transition-transform duration-150"
            style={transformStyle}
          />
        )}

        {/* Scanline tactical overlay */}
        <div className="camera-scanlines pointer-events-none absolute inset-0" aria-hidden="true" />

        {/* Disabled State Overlay */}
        {!camera.enabled && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/80 p-4 text-center backdrop-blur-[1px]">
            <PowerOff className="size-6 text-muted-foreground" aria-hidden="true" />
            <p className="font-mono text-xs font-semibold uppercase text-foreground">
              Camera Disabled
            </p>
            <p className="max-w-xs text-[11px] text-muted-foreground">
              Enable this camera from Camera Management to resume live streaming.
            </p>
          </div>
        )}

        {/* Blocked Direct RTSP Overlay */}
        {camera.enabled && resolved.protocol === "blocked_rtsp" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/85 p-4 text-center">
            <ShieldAlert className="size-6 text-destructive" aria-hidden="true" />
            <p className="font-mono text-xs font-semibold uppercase text-destructive">
              Direct RTSP Blocked
            </p>
            <p className="max-w-sm text-[11px] leading-4 text-muted-foreground">{errorMessage}</p>
          </div>
        )}

        {/* Connecting Overlay */}
        {camera.enabled &&
          resolved.protocol !== "blocked_rtsp" &&
          playerStatus === "CONNECTING" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/65 p-4 text-center backdrop-blur-[1px]">
              <Loader2
                className="size-6 animate-spin text-sky-700 dark:text-sky-400"
                aria-hidden="true"
              />
              <p className="font-mono text-xs font-semibold uppercase text-sky-700 dark:text-sky-300">
                Connecting stream…
              </p>
              <p className="max-w-xs truncate font-mono text-[10px] text-muted-foreground">
                {resolved.playbackUrl}
              </p>
            </div>
          )}

        {/* Offline / Error / Exponential Backoff Overlay */}
        {camera.enabled &&
          resolved.protocol !== "blocked_rtsp" &&
          (playerStatus === "OFFLINE" || playerStatus === "ERROR") && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/75 p-4 text-center backdrop-blur-[1px]">
              {playerStatus === "ERROR" ? (
                <AlertOctagon className="size-6 text-destructive" aria-hidden="true" />
              ) : (
                <WifiOff className="size-6 text-ops-warning" aria-hidden="true" />
              )}
              <p
                className={`font-mono text-xs font-semibold uppercase ${
                  playerStatus === "ERROR" ? "text-destructive" : "text-ops-warning"
                }`}
              >
                {playerStatus === "ERROR" ? "Stream Error" : "Signal Lost"}
              </p>
              {errorMessage && (
                <p className="max-w-xs text-[11px] leading-4 text-muted-foreground">
                  {errorMessage}
                </p>
              )}
              {retryInfo && (
                <span className="inline-flex items-center gap-1.5 rounded-sm border border-sky-400/35 bg-sky-400/10 px-2 py-1 font-mono text-[10px] text-sky-700 dark:text-sky-300">
                  <RefreshCw className="size-3 animate-spin" aria-hidden="true" />
                  Reconnecting in {retryInfo.countdownSec}s · Attempt {retryInfo.attempt}/
                  {backoffRef.current.getMaxAttempts()}
                </span>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="mt-1 h-7 text-[11px]"
                onClick={triggerManualReconnect}
              >
                <RefreshCw className="size-3" aria-hidden="true" />
                Retry now
              </Button>
            </div>
          )}

        {/* Lagging Subtle Banner */}
        {camera.enabled && playerStatus === "LAGGING" && (
          <div className="pointer-events-none absolute bottom-10 left-2.5 flex items-center gap-1.5 rounded-sm border border-ops-warning/50 bg-background/90 px-2 py-1 font-mono text-[9px] font-semibold uppercase text-ops-warning">
            <AlertTriangle className="size-3" aria-hidden="true" />
            High latency / low FPS
          </div>
        )}
      </div>
    );
  },
);
