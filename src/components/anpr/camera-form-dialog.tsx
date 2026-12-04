import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Camera, FileVideo2, Radio, Sparkles, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useForm, type Resolver } from "react-hook-form";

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { cameraFormSchema, type CameraFormValues } from "@/lib/anpr/camera-validation";
import {
  CAMERA_QUICK_PRESETS,
  CAMERA_SCENE_ASSETS,
  PUBLIC_TEST_HLS_URL,
} from "@/lib/anpr/default-cameras";
import { buildMediaMtxUrl, isDirectRtspUrl } from "@/lib/anpr/gateway";
import {
  DIRECTION_OPTIONS,
  FPS_PRESETS,
  RESOLUTION_PRESETS,
  STREAM_TYPE_LABELS,
  type CameraFormInput,
  type CameraRecord,
  type GatewayProtocol,
  type StreamType,
} from "@/lib/anpr/types";

interface CameraFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingCamera: CameraRecord | null;
}

function getNextCameraId(existing: CameraRecord[]): string {
  const used = new Set(existing.map((c) => c.cameraId.toUpperCase()));
  let num = existing.length + 1;
  while (used.has(`CAM-${String(num).padStart(2, "0")}`)) {
    num += 1;
  }
  return `CAM-${String(num).padStart(2, "0")}`;
}

export function CameraFormDialog({ open, onOpenChange, editingCamera }: CameraFormDialogProps) {
  const {
    cameras,
    zones,
    gatewayConfig,
    uploadedVideos,
    addCamera,
    updateCamera,
    registerUploadedVideo,
  } = useCameraPlatform();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const form = useForm<CameraFormValues>({
    resolver: zodResolver(cameraFormSchema) as unknown as Resolver<CameraFormValues>,
    defaultValues: {
      cameraId: getNextCameraId(cameras),
      name: "",
      location: "",
      zone: zones[0] ?? "Building A",
      ipAddress: "192.168.10.30",
      streamType: "hls",
      streamUrl: PUBLIC_TEST_HLS_URL,
      rtspSourceUrl: "",
      gatewayProtocol: "hls",
      resolution: "1920x1080",
      fps: 25,
      direction: "Entry",
      enabled: true,
      installationDate: new Date().toISOString().slice(0, 10),
      description: "",
      previewImage: CAMERA_SCENE_ASSETS.campusEntry,
      uploadedVideoName: "",
      scene: "Gate lane",
    },
  });

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    if (editingCamera) {
      form.reset({
        cameraId: editingCamera.cameraId,
        name: editingCamera.name,
        location: editingCamera.location,
        zone: editingCamera.zone,
        ipAddress: editingCamera.ipAddress,
        streamType: editingCamera.streamType,
        streamUrl: editingCamera.streamUrl,
        rtspSourceUrl: editingCamera.rtspSourceUrl ?? "",
        gatewayProtocol: editingCamera.gatewayProtocol ?? "hls",
        resolution: editingCamera.resolution,
        fps: editingCamera.fps,
        direction: editingCamera.direction,
        enabled: editingCamera.enabled,
        installationDate: editingCamera.installationDate || new Date().toISOString().slice(0, 10),
        description: editingCamera.description,
        previewImage: editingCamera.previewImage ?? CAMERA_SCENE_ASSETS.campusEntry,
        uploadedVideoName: editingCamera.uploadedVideoName ?? "",
        scene: editingCamera.scene ?? "Gate lane",
      });
    } else {
      form.reset({
        cameraId: getNextCameraId(cameras),
        name: "",
        location: "",
        zone: zones[0] ?? "Building A",
        ipAddress: `192.168.10.${21 + cameras.length}`,
        streamType: "simulated",
        streamUrl: `sim://cam-${cameras.length + 1}`,
        rtspSourceUrl: "",
        gatewayProtocol: "hls",
        resolution: "1920x1080",
        fps: 25,
        direction: "Entry",
        enabled: true,
        installationDate: new Date().toISOString().slice(0, 10),
        description: "",
        previewImage: CAMERA_SCENE_ASSETS.campusEntry,
        uploadedVideoName: "",
        scene: "Gate lane",
      });
    }
  }, [open, editingCamera, cameras, zones, form]);

  const watchStreamType = form.watch("streamType");
  const watchStreamUrl = form.watch("streamUrl");
  const watchRtspSource = form.watch("rtspSourceUrl");
  const watchGatewayProtocol = form.watch("gatewayProtocol") ?? "hls";
  const watchCameraId = form.watch("cameraId");
  const watchEnabled = form.watch("enabled");
  const watchUploadedName = form.watch("uploadedVideoName");

  const rtspDetectedInDirectMode =
    (watchStreamType === "hls" || watchStreamType === "webrtc") && isDirectRtspUrl(watchStreamUrl);

  const computedGatewayPreview =
    watchStreamType === "rtsp_gateway"
      ? buildMediaMtxUrl(
          watchStreamUrl || watchRtspSource || watchCameraId,
          watchGatewayProtocol,
          gatewayConfig,
          watchCameraId || "cam-01",
        )
      : null;

  function convertDirectRtspToGateway() {
    const rawRtsp = watchStreamUrl.trim();
    form.setValue("streamType", "rtsp_gateway", { shouldValidate: true });
    form.setValue("rtspSourceUrl", rawRtsp, { shouldValidate: true });
    form.setValue("streamUrl", (watchCameraId || "cam-05").toLowerCase(), { shouldValidate: true });
    form.setValue("gatewayProtocol", "hls", { shouldValidate: true });
  }

  function applyQuickPreset(presetId: string) {
    const preset = CAMERA_QUICK_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const built = preset.build(cameras.length + 1);
    form.reset({
      cameraId: editingCamera ? form.getValues("cameraId") : getNextCameraId(cameras),
      name: built.name,
      location: built.location,
      zone: built.zone,
      ipAddress: built.ipAddress,
      streamType: built.streamType,
      streamUrl: built.streamUrl,
      rtspSourceUrl: built.rtspSourceUrl ?? "",
      gatewayProtocol: built.gatewayProtocol ?? "hls",
      resolution: built.resolution,
      fps: built.fps,
      direction: built.direction,
      enabled: built.enabled,
      installationDate: built.installationDate,
      description: built.description,
      previewImage: built.previewImage ?? CAMERA_SCENE_ASSETS.campusEntry,
      uploadedVideoName: built.uploadedVideoName ?? "",
      scene: built.scene ?? "Gate lane",
    });
  }

  function handleVideoFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const asset = registerUploadedVideo(file);
    form.setValue("streamUrl", asset.url, { shouldValidate: true });
    form.setValue("uploadedVideoName", asset.name, { shouldValidate: true });
  }

  async function onSubmit(values: CameraFormValues) {
    setSubmitError(null);
    setIsSaving(true);
    try {
      const payload: CameraFormInput = {
        cameraId: values.cameraId.trim().toUpperCase(),
        name: values.name.trim(),
        location: values.location.trim(),
        zone: values.zone.trim(),
        ipAddress: values.ipAddress.trim(),
        streamType: values.streamType,
        streamUrl: values.streamUrl.trim(),
        ...(values.rtspSourceUrl ? { rtspSourceUrl: values.rtspSourceUrl.trim() } : {}),
        ...(values.gatewayProtocol ? { gatewayProtocol: values.gatewayProtocol } : {}),
        resolution: values.resolution.trim(),
        fps: Number(values.fps),
        direction: values.direction,
        enabled: values.enabled,
        installationDate: values.installationDate,
        description: values.description.trim(),
        ...(values.previewImage ? { previewImage: values.previewImage } : {}),
        ...(values.uploadedVideoName ? { uploadedVideoName: values.uploadedVideoName } : {}),
        ...(values.scene ? { scene: values.scene } : {}),
      };

      if (editingCamera) {
        await updateCamera(editingCamera.id, payload);
      } else {
        await addCamera(payload);
      }
      onOpenChange(false);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to save camera");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto border-border bg-card p-0 text-foreground">
        <DialogHeader className="border-b border-border/80 px-5 py-4 pr-12 text-left sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary">
              <Camera className="size-4" aria-hidden="true" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold">
                {editingCamera ? `Edit Camera · ${editingCamera.cameraId}` : "Add New Camera"}
              </DialogTitle>
              <DialogDescription className="mt-0.5 text-xs">
                Configure network identity, zone placement, and browser-safe video streaming
                protocol.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 p-5 sm:p-6">
          {!editingCamera && (
            <div className="rounded-md border border-border/80 bg-ops-panel p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                Quick Stream Templates
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {CAMERA_QUICK_PRESETS.map((preset) => (
                  <Button
                    key={preset.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-[11px]"
                    onClick={() => applyQuickPreset(preset.id)}
                  >
                    <span className="rounded-sm bg-primary/15 px-1 py-0.5 font-mono text-[9px] text-primary">
                      {preset.badge}
                    </span>
                    {preset.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Identity & Location */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cam-id" className="text-xs">
                Camera ID *
              </Label>
              <Input
                id="cam-id"
                placeholder="CAM-05"
                className="font-mono text-xs uppercase"
                {...form.register("cameraId")}
              />
              {form.formState.errors.cameraId && (
                <p className="text-[11px] text-destructive">
                  {form.formState.errors.cameraId.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cam-name" className="text-xs">
                Camera Name *
              </Label>
              <Input
                id="cam-name"
                placeholder="Main Gate Inbound ANPR"
                className="text-xs"
                {...form.register("name")}
              />
              {form.formState.errors.name && (
                <p className="text-[11px] text-destructive">{form.formState.errors.name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cam-zone" className="text-xs">
                Building / Zone *
              </Label>
              <Input
                id="cam-zone"
                list="gatewatch-zones-list"
                placeholder="Building A"
                className="text-xs"
                {...form.register("zone")}
              />
              <datalist id="gatewatch-zones-list">
                {zones.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
              {form.formState.errors.zone && (
                <p className="text-[11px] text-destructive">{form.formState.errors.zone.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cam-location" className="text-xs">
                Camera Location *
              </Label>
              <Input
                id="cam-location"
                placeholder="North Gate · Lane 2"
                className="text-xs"
                {...form.register("location")}
              />
              {form.formState.errors.location && (
                <p className="text-[11px] text-destructive">
                  {form.formState.errors.location.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cam-ip" className="text-xs">
                Camera IP Address *
              </Label>
              <Input
                id="cam-ip"
                placeholder="192.168.10.25"
                className="font-mono text-xs"
                {...form.register("ipAddress")}
              />
              {form.formState.errors.ipAddress && (
                <p className="text-[11px] text-destructive">
                  {form.formState.errors.ipAddress.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cam-install-date" className="text-xs">
                Installation Date *
              </Label>
              <Input
                id="cam-install-date"
                type="date"
                className="font-mono text-xs"
                {...form.register("installationDate")}
              />
              {form.formState.errors.installationDate && (
                <p className="text-[11px] text-destructive">
                  {form.formState.errors.installationDate.message}
                </p>
              )}
            </div>
          </div>

          {/* Streaming & MediaMTX Gateway */}
          <div className="space-y-4 rounded-md border border-border/80 bg-ops-panel p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Radio className="size-3.5 text-primary" aria-hidden="true" />
                Video Streaming & Gateway Routing
              </p>
              <span className="font-mono text-[10px] text-muted-foreground">
                No direct browser RTSP
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">Stream Type *</Label>
                <Select
                  value={watchStreamType}
                  onValueChange={(value) => {
                    const nextType = value as StreamType;
                    form.setValue("streamType", nextType, { shouldValidate: true });
                    if (nextType === "hls" && !form.getValues("streamUrl").startsWith("http")) {
                      form.setValue("streamUrl", PUBLIC_TEST_HLS_URL);
                    } else if (nextType === "webrtc") {
                      form.setValue("streamUrl", "webrtc://loopback");
                    } else if (nextType === "simulated") {
                      form.setValue("streamUrl", `sim://${(watchCameraId || "cam").toLowerCase()}`);
                    } else if (nextType === "rtsp_gateway") {
                      form.setValue("streamUrl", (watchCameraId || "cam-05").toLowerCase());
                    } else if (nextType === "uploaded_video") {
                      form.setValue("streamUrl", uploadedVideos[0]?.url ?? "");
                      form.setValue("uploadedVideoName", uploadedVideos[0]?.name ?? "");
                    }
                  }}
                >
                  <SelectTrigger aria-label="Stream Type" className="text-xs">
                    <SelectValue placeholder="Choose stream type" />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(STREAM_TYPE_LABELS) as StreamType[]).map((key) => (
                      <SelectItem key={key} value={key} className="text-xs">
                        {STREAM_TYPE_LABELS[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {watchStreamType === "rtsp_gateway" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Gateway Output Protocol</Label>
                  <Select
                    value={watchGatewayProtocol}
                    onValueChange={(v) =>
                      form.setValue("gatewayProtocol", v as GatewayProtocol, {
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger aria-label="Gateway Output Protocol" className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="hls" className="text-xs">
                        Low-Latency HLS (.m3u8 via Hls.js)
                      </SelectItem>
                      <SelectItem value="webrtc" className="text-xs">
                        WebRTC (WHEP sub-second)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {watchStreamType === "simulated" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Simulated Scene Backdrop</Label>
                  <Select
                    value={form.watch("previewImage") ?? CAMERA_SCENE_ASSETS.campusEntry}
                    onValueChange={(v) => form.setValue("previewImage", v)}
                  >
                    <SelectTrigger aria-label="Simulated Scene Backdrop" className="text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={CAMERA_SCENE_ASSETS.campusEntry} className="text-xs">
                        Campus Entry Gate
                      </SelectItem>
                      <SelectItem value={CAMERA_SCENE_ASSETS.parkingDeck} className="text-xs">
                        Parking Deck Ramp
                      </SelectItem>
                      <SelectItem value={CAMERA_SCENE_ASSETS.westGate} className="text-xs">
                        West Community Gate
                      </SelectItem>
                      <SelectItem value={CAMERA_SCENE_ASSETS.logisticsYard} className="text-xs">
                        Logistics Loading Yard
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {watchStreamType === "uploaded_video" ? (
              <div className="space-y-2">
                <Label className="text-xs">Uploaded Test Video Clip *</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/*"
                    className="hidden"
                    onChange={handleVideoFileUpload}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="size-3.5" aria-hidden="true" />
                    Choose MP4 / WebM Clip
                  </Button>
                  {uploadedVideos.length > 0 && (
                    <Select
                      value={watchStreamUrl}
                      onValueChange={(url) => {
                        const match = uploadedVideos.find((v) => v.url === url);
                        form.setValue("streamUrl", url, { shouldValidate: true });
                        if (match) form.setValue("uploadedVideoName", match.name);
                      }}
                    >
                      <SelectTrigger className="h-8 w-56 text-xs">
                        <SelectValue placeholder="Or pick session clip…" />
                      </SelectTrigger>
                      <SelectContent>
                        {uploadedVideos.map((clip) => (
                          <SelectItem key={clip.id} value={clip.url} className="text-xs">
                            {clip.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                {watchUploadedName && (
                  <p className="flex items-center gap-1.5 font-mono text-[11px] text-primary">
                    <FileVideo2 className="size-3.5" aria-hidden="true" />
                    Attached: {watchUploadedName}
                  </p>
                )}
                {form.formState.errors.streamUrl && (
                  <p className="text-[11px] text-destructive">
                    {form.formState.errors.streamUrl.message}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cam-stream-url" className="text-xs">
                    {watchStreamType === "rtsp_gateway"
                      ? "MediaMTX Stream Path *"
                      : watchStreamType === "webrtc"
                        ? "WebRTC WHEP Endpoint or Loopback URL *"
                        : watchStreamType === "hls"
                          ? "HLS Stream URL (.m3u8) *"
                          : watchStreamType === "mobile_stream"
                            ? "Mobile Camera Stream ID *"
                            : "Simulated Feed Identifier"}
                  </Label>
                  <Input
                    id="cam-stream-url"
                    placeholder={
                      watchStreamType === "rtsp_gateway"
                        ? "cam-05"
                        : watchStreamType === "webrtc"
                          ? "http://localhost:8889/cam-01/whep or webrtc://loopback"
                          : watchStreamType === "hls"
                            ? "https://.../index.m3u8"
                            : watchStreamType === "mobile_stream"
                              ? "MOB-GUARD-01"
                              : "sim://north-entrance"
                    }
                    className="font-mono text-xs"
                    {...form.register("streamUrl")}
                  />
                  {form.formState.errors.streamUrl && (
                    <p className="text-[11px] text-destructive">
                      {form.formState.errors.streamUrl.message}
                    </p>
                  )}
                </div>

                {rtspDetectedInDirectMode && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-ops-warning/50 bg-ops-warning/10 p-3 text-xs">
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className="mt-0.5 size-4 shrink-0 text-ops-warning"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold text-ops-warning">
                          Direct RTSP cannot play in browsers
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Route this RTSP feed through the MediaMTX gateway for browser-safe HLS or
                          WebRTC playback.
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={convertDirectRtspToGateway}
                    >
                      Convert to MediaMTX Gateway
                    </Button>
                  </div>
                )}

                {watchStreamType === "rtsp_gateway" && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="cam-rtsp-source" className="text-xs">
                        Upstream Camera RTSP Source (for MediaMTX config reference)
                      </Label>
                      <Input
                        id="cam-rtsp-source"
                        placeholder="rtsp://192.168.10.25:554/Streaming/Channels/101"
                        className="font-mono text-xs"
                        {...form.register("rtspSourceUrl")}
                      />
                    </div>
                    {computedGatewayPreview && (
                      <div className="rounded-sm border border-primary/30 bg-primary/5 px-3 py-2 font-mono text-[11px] text-primary">
                        Resolved browser playback URL: {computedGatewayPreview}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Optics, Direction & Status */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Resolution *</Label>
              <Select
                value={form.watch("resolution")}
                onValueChange={(v) => form.setValue("resolution", v, { shouldValidate: true })}
              >
                <SelectTrigger aria-label="Resolution" className="font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RESOLUTION_PRESETS.map((res) => (
                    <SelectItem key={res} value={res} className="font-mono text-xs">
                      {res}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {form.formState.errors.resolution && (
                <p className="text-[11px] text-destructive">
                  {form.formState.errors.resolution.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Target FPS *</Label>
              <Select
                value={String(form.watch("fps"))}
                onValueChange={(v) => form.setValue("fps", Number(v), { shouldValidate: true })}
              >
                <SelectTrigger aria-label="Target FPS" className="font-mono text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FPS_PRESETS.map((fpsVal) => (
                    <SelectItem key={fpsVal} value={String(fpsVal)} className="font-mono text-xs">
                      {fpsVal} FPS
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {form.formState.errors.fps && (
                <p className="text-[11px] text-destructive">{form.formState.errors.fps.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Traffic Direction *</Label>
              <Select
                value={form.watch("direction")}
                onValueChange={(v) =>
                  form.setValue("direction", v as CameraFormValues["direction"], {
                    shouldValidate: true,
                  })
                }
              >
                <SelectTrigger aria-label="Traffic Direction" className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DIRECTION_OPTIONS.map((dir) => (
                    <SelectItem key={dir} value={dir} className="text-xs">
                      {dir}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cam-description" className="text-xs">
              Description
            </Label>
            <Textarea
              id="cam-description"
              rows={2}
              placeholder="Camera mounting angle, lens focal length, IR illuminator, or gate notes…"
              className="text-xs"
              {...form.register("description")}
            />
          </div>

          <div className="flex items-center justify-between rounded-md border border-border/80 bg-ops-panel px-4 py-3">
            <div>
              <p className="text-xs font-medium text-foreground">Camera Enabled</p>
              <p className="text-[11px] text-muted-foreground">
                Disabled cameras stop streaming and will not raise offline outage alerts.
              </p>
            </div>
            <Switch
              checked={watchEnabled}
              onCheckedChange={(checked) => form.setValue("enabled", checked)}
              aria-label="Enable camera"
            />
          </div>

          {submitError && (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {submitError}
            </p>
          )}

          <DialogFooter className="border-t border-border/70 pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Saving…" : editingCamera ? "Save Camera Changes" : "Register Camera"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
