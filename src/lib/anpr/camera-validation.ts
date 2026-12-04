import { z } from "zod";
import { isDirectRtspUrl } from "./gateway";

const ipv4OrHostRegex =
  /^(?:(?:\d{1,3}\.){3}\d{1,3}|(?:[a-fA-F0-9:]+:+)+[a-fA-F0-9]+|[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9-]+)*)$/;

export const cameraFormSchema = z
  .object({
    cameraId: z
      .string()
      .trim()
      .min(2, "Camera ID must be at least 2 characters (e.g. CAM-05)")
      .max(24, "Camera ID must be 24 characters or fewer")
      .regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, hyphens, or underscores only"),
    name: z.string().trim().min(2, "Camera Name is required").max(80),
    location: z.string().trim().min(2, "Camera Location is required").max(120),
    zone: z.string().trim().min(2, "Building / Zone is required").max(80),
    ipAddress: z
      .string()
      .trim()
      .min(3, "IP address or hostname is required")
      .refine((value) => ipv4OrHostRegex.test(value), {
        message: "Enter a valid IPv4, IPv6, or local hostname (e.g. 192.168.10.25)",
      }),
    streamType: z.enum([
      "hls",
      "webrtc",
      "rtsp_gateway",
      "simulated",
      "uploaded_video",
      "mobile_stream",
    ]),
    streamUrl: z.string().trim(),
    rtspSourceUrl: z.string().trim().optional(),
    gatewayProtocol: z.enum(["hls", "webrtc"]).optional(),
    resolution: z
      .string()
      .trim()
      .regex(/^\d{3,4}x\d{3,4}$/, "Use WxH format (e.g. 1920x1080)"),
    fps: z.coerce.number().int().min(1, "FPS must be at least 1").max(120, "FPS cannot exceed 120"),
    direction: z.enum(["Entry", "Exit", "Bidirectional"]),
    enabled: z.boolean(),
    installationDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format"),
    description: z.string().trim().max(400),
    previewImage: z.string().optional(),
    uploadedVideoName: z.string().optional(),
    scene: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.streamType === "hls") {
      if (!data.streamUrl) {
        ctx.addIssue({
          code: "custom",
          path: ["streamUrl"],
          message: "HLS Stream URL (.m3u8) is required",
        });
      } else if (isDirectRtspUrl(data.streamUrl)) {
        ctx.addIssue({
          code: "custom",
          path: ["streamUrl"],
          message:
            "Direct rtsp:// playback is not supported in browsers. Switch Stream Type to 'RTSP via MediaMTX Gateway'.",
        });
      } else if (!/^https?:\/\//i.test(data.streamUrl)) {
        ctx.addIssue({
          code: "custom",
          path: ["streamUrl"],
          message: "HLS URL must start with http:// or https://",
        });
      }
    }

    if (data.streamType === "webrtc") {
      if (!data.streamUrl) {
        ctx.addIssue({
          code: "custom",
          path: ["streamUrl"],
          message: "Enter a WebRTC WHEP URL (http(s)://.../whep) or webrtc://loopback",
        });
      } else if (isDirectRtspUrl(data.streamUrl)) {
        ctx.addIssue({
          code: "custom",
          path: ["streamUrl"],
          message:
            "Direct rtsp:// playback is blocked in browsers. Use 'RTSP via MediaMTX Gateway' with WebRTC output.",
        });
      } else if (
        !/^https?:\/\//i.test(data.streamUrl) &&
        !/^webrtc:\/\/loopback/i.test(data.streamUrl) &&
        !/^loopback:\/\//i.test(data.streamUrl)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["streamUrl"],
          message: "Use an http(s):// WHEP endpoint or webrtc://loopback for local testing",
        });
      }
    }

    if (data.streamType === "rtsp_gateway") {
      if (!data.streamUrl && !data.rtspSourceUrl) {
        ctx.addIssue({
          code: "custom",
          path: ["streamUrl"],
          message: "Enter a MediaMTX path slug (e.g. cam-05) or an RTSP camera source URL",
        });
      }
    }

    if (data.streamType === "uploaded_video" && !data.streamUrl) {
      ctx.addIssue({
        code: "custom",
        path: ["streamUrl"],
        message: "Upload or select a test video file to attach to this camera",
      });
    }
  });

export type CameraFormValues = z.infer<typeof cameraFormSchema>;

export const assignZoneSchema = z.object({
  zone: z.string().trim().min(2, "Building / Zone is required").max(80),
  location: z.string().trim().min(2, "Camera Location is required").max(120),
});

export type AssignZoneValues = z.infer<typeof assignZoneSchema>;
