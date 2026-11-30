import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  FileVideo2,
  RefreshCw,
  ScanLine,
  Sparkles,
  Upload,
  Video,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type SampledFrame = {
  imageUrl: string;
  timeSeconds: number;
};

type VideoMetadata = {
  width: number;
  height: number;
  duration: number;
};

function formatVideoTime(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds)) return "—";
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = Math.floor(seconds % 60);
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function VideoAnalysisDialog({
  open,
  onOpenChange,
  onMountAsCamera,
  onRunAnprOnVideo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMountAsCamera?: (file: File, metadata: VideoMetadata | null) => Promise<void> | void;
  onRunAnprOnVideo?: (file: File, sampledFrames: SampledFrame[]) => Promise<void> | void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<VideoMetadata | null>(null);
  const [frames, setFrames] = useState<SampledFrame[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isMounting, setIsMounting] = useState(false);
  const [isRunningAnpr, setIsRunningAnpr] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!selectedFile) {
      setFileUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setFileUrl(url);
    setMetadata(null);
    setFrames([]);
    setErrorMessage("");
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  function chooseFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      setErrorMessage("Choose a supported video file to continue.");
      return;
    }
    setSelectedFile(file);
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    chooseFile(event.target.files?.[0]);
  }

  function onFileDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    chooseFile(event.dataTransfer.files[0]);
  }

  function onMetadataLoaded() {
    const video = videoRef.current;
    if (!video) return;
    setMetadata({
      width: video.videoWidth,
      height: video.videoHeight,
      duration: video.duration,
    });
  }

  async function seekTo(video: HTMLVideoElement, timeSeconds: number) {
    if (Math.abs(video.currentTime - timeSeconds) < 0.02) return;
    await new Promise<void>((resolve, reject) => {
      const onSeeked = () => {
        video.removeEventListener("error", onError);
        resolve();
      };
      const onError = () => {
        video.removeEventListener("seeked", onSeeked);
        reject(new Error("This video could not be sampled in the browser."));
      };
      video.addEventListener("seeked", onSeeked, { once: true });
      video.addEventListener("error", onError, { once: true });
      video.currentTime = timeSeconds;
    });
  }

  async function sampleVideoFrames() {
    const video = videoRef.current;
    if (!video || !metadata || metadata.duration <= 0) return;
    setIsAnalyzing(true);
    setErrorMessage("");
    setFrames([]);
    const initialTime = video.currentTime;
    const sampleTimes = [0.2, 0.5, 0.8].map((position) =>
      Math.min(metadata.duration * position, Math.max(metadata.duration - 0.1, 0)),
    );

    try {
      const sampledFrames: SampledFrame[] = [];
      for (const timeSeconds of sampleTimes) {
        await seekTo(video, timeSeconds);
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 720 / video.videoWidth);
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("This browser could not prepare a video frame.");
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        sampledFrames.push({ imageUrl: canvas.toDataURL("image/jpeg", 0.78), timeSeconds });
      }
      await seekTo(video, initialTime);
      setFrames(sampledFrames);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to sample this video.");
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleMountAsLiveFeed() {
    if (!selectedFile || !onMountAsCamera) return;
    setIsMounting(true);
    try {
      await onMountAsCamera(selectedFile, metadata);
      onOpenChange(false);
    } finally {
      setIsMounting(false);
    }
  }

  function removeSelectedFile() {
    setSelectedFile(null);
    setFileUrl(null);
    setMetadata(null);
    setFrames([]);
    setErrorMessage("");
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto border-border bg-card p-0 text-foreground">
        <DialogHeader className="border-b border-border/80 px-5 py-5 pr-14 text-left sm:px-7">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-md bg-primary/10 text-primary">
              <FileVideo2 className="size-5" aria-hidden="true" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold">Video review</DialogTitle>
              <DialogDescription className="mt-1 text-xs">
                Inspect a local clip, sample representative frames, or mount it as a live camera
                test feed.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="grid gap-5 p-5 sm:p-7 lg:grid-cols-[1.12fr_0.88fr]">
          <section aria-label="Upload video">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-foreground">Source video</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  MP4, WebM or MOV · local preview only
                </p>
              </div>
              {selectedFile && (
                <Button type="button" variant="ghost" size="sm" onClick={removeSelectedFile}>
                  <X aria-hidden="true" />
                  Remove
                </Button>
              )}
            </div>

            {!selectedFile ? (
              <div
                onDragOver={(event) => event.preventDefault()}
                onDrop={onFileDrop}
                className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-ops-panel px-5 py-8 text-center"
              >
                <div className="flex size-12 items-center justify-center rounded-md bg-secondary text-primary">
                  <Upload className="size-5" aria-hidden="true" />
                </div>
                <p className="mt-4 text-sm font-medium text-foreground">Drop a video clip here</p>
                <p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
                  The file stays in this browser session and is not uploaded to a server.
                </p>
                <Input
                  ref={inputRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/*"
                  onChange={onFileChange}
                  className="hidden"
                  aria-label="Choose a video file"
                />
                <Button
                  type="button"
                  variant="outline"
                  className="mt-5"
                  onClick={() => inputRef.current?.click()}
                >
                  <Upload aria-hidden="true" />
                  Browse files
                </Button>
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-border/80 bg-ops-panel">
                {fileUrl && (
                  <video
                    ref={videoRef}
                    src={fileUrl}
                    controls
                    playsInline
                    preload="metadata"
                    onLoadedMetadata={onMetadataLoaded}
                    className="aspect-video w-full bg-background object-contain"
                    aria-label={`Preview of ${selectedFile.name}`}
                  />
                )}
                <div className="space-y-2 border-t border-border/70 px-3.5 py-3 text-xs">
                  <p className="truncate font-medium text-foreground">{selectedFile.name}</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
                    <span>{formatFileSize(selectedFile.size)}</span>
                    <span>
                      {metadata ? formatDuration(metadata.duration) : "Reading duration…"}
                    </span>
                    {metadata && (
                      <span>
                        {metadata.width} × {metadata.height}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {errorMessage && (
              <p
                role="alert"
                className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {errorMessage}
              </p>
            )}

            {selectedFile && (
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  className="flex-1"
                  disabled={!metadata || isAnalyzing}
                  onClick={sampleVideoFrames}
                >
                  {isAnalyzing ? (
                    <RefreshCw className="animate-spin" aria-hidden="true" />
                  ) : (
                    <ScanLine aria-hidden="true" />
                  )}
                  {isAnalyzing
                    ? "Sampling video frames…"
                    : frames.length > 0
                      ? "Sample frames again"
                      : "Sample 3 frames"}
                </Button>
                {onRunAnprOnVideo && frames.length > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={isRunningAnpr}
                    onClick={async () => {
                      if (!selectedFile) return;
                      setIsRunningAnpr(true);
                      try {
                        await onRunAnprOnVideo(selectedFile, frames);
                      } finally {
                        setIsRunningAnpr(false);
                      }
                    }}
                  >
                    <Sparkles className="size-4" aria-hidden="true" />
                    {isRunningAnpr ? "Processing…" : "Run ANPR on Frames"}
                  </Button>
                )}
                {onMountAsCamera && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isMounting}
                    onClick={() => void handleMountAsLiveFeed()}
                  >
                    <Camera className="size-4" aria-hidden="true" />
                    {isMounting ? "Mounting…" : "Mount as Live Feed"}
                  </Button>
                )}
              </div>
            )}
          </section>

          <section className="min-w-0" aria-label="Video review results">
            <div className="flex items-start gap-3 rounded-md border border-ops-warning/35 bg-ops-warning/5 p-3.5">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-ops-warning"
                aria-hidden="true"
              />
              <div>
                <p className="text-xs font-semibold text-ops-warning">Local inspection mode</p>
                <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
                  Sampled frames are real clip images, and mounted videos play directly inside the live camera wall.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-b border-border/70 pb-3">
              <div>
                <p className="text-xs font-semibold text-foreground">Review frames</p>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  Evenly spaced across the selected clip
                </p>
              </div>
              <span className="font-mono text-[10px] text-muted-foreground">
                {frames.length} / 3
              </span>
            </div>

            {frames.length > 0 ? (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
                {frames.map((frame, index) => (
                  <article
                    key={`${frame.timeSeconds}-${index}`}
                    className="overflow-hidden rounded-md border border-border/80 bg-ops-panel"
                  >
                    <img
                      src={frame.imageUrl}
                      alt={`Sampled video frame at ${formatVideoTime(frame.timeSeconds)}`}
                      className="aspect-video w-full object-cover"
                    />
                    <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                      <span className="font-mono text-[10px] tabular-nums text-foreground">
                        {formatVideoTime(frame.timeSeconds)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[9px] uppercase text-muted-foreground">
                        <Check className="size-3 text-primary" aria-hidden="true" />
                        Sampled
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="mt-3 flex min-h-48 flex-col items-center justify-center rounded-md border border-dashed border-border/80 bg-ops-panel/60 px-5 text-center">
                <Video className="size-6 text-muted-foreground" aria-hidden="true" />
                <p className="mt-3 text-xs font-medium text-foreground">No frames sampled</p>
                <p className="mt-1 max-w-56 text-[10px] leading-5 text-muted-foreground">
                  Choose a clip to inspect its duration and review three real frames.
                </p>
              </div>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-3 border-t border-border/80 bg-ops-panel/60 px-5 py-4 text-[10px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <span>Uploaded clips remain strictly local to this browser session.</span>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Done
            <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
