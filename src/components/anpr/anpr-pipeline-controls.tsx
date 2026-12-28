import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Wifi,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useANPR } from "@/lib/anpr/anpr-context";
import type { AIProviderType } from "@/lib/anpr/anpr-types";
import { getSupabaseClient } from "@/lib/anpr/supabase-client";

export function ANPRPipelineControls() {
  const {
    pipelineConfig,
    failureLogs,
    supabaseConfig,
    isSupabaseConnected,
    updatePipelineConfig,
    updateSupabaseConfig,
    clearFailureLogs,
  } = useANPR();

  const [samplingSec, setSamplingSec] = useState(pipelineConfig.samplingIntervalSec);
  const [motionEnabled, setMotionEnabled] = useState(pipelineConfig.motionDetectionEnabled);
  const [motionSensitivity, setMotionSensitivity] = useState(pipelineConfig.motionSensitivity);
  const [highThreshold, setHighThreshold] = useState(pipelineConfig.highConfidenceThreshold);
  const [medThreshold, setMedThreshold] = useState(pipelineConfig.mediumConfidenceThreshold);
  const [cooldownSec, setCooldownSec] = useState(pipelineConfig.duplicateCooldownSec);
  const [aiProvider, setAiProvider] = useState<AIProviderType>(pipelineConfig.aiProvider);
  const [edgeEndpoint, setEdgeEndpoint] = useState(pipelineConfig.edgeYoloEndpoint);

  // Supabase state
  const [sbUrl, setSbUrl] = useState(supabaseConfig.url);
  const [sbKey, setSbKey] = useState(supabaseConfig.anonKey);
  const [saveToStorage, setSaveToStorage] = useState(pipelineConfig.saveSnapshotsToSupabase);
  const [isTestingSb, setIsTestingSb] = useState(false);

  function handleSavePipelineSettings() {
    updatePipelineConfig({
      samplingIntervalSec: Number(samplingSec),
      motionDetectionEnabled: motionEnabled,
      motionSensitivity: Number(motionSensitivity),
      highConfidenceThreshold: Number(highThreshold),
      mediumConfidenceThreshold: Number(medThreshold),
      duplicateCooldownSec: Number(cooldownSec),
      aiProvider,
      edgeYoloEndpoint: edgeEndpoint.trim(),
      saveSnapshotsToSupabase: saveToStorage,
    });
  }

  async function handleTestSupabase() {
    setIsTestingSb(true);
    try {
      const client = getSupabaseClient({ url: sbUrl.trim(), anonKey: sbKey.trim() });
      if (!client) {
        toast.error("Invalid Supabase URL or Anon Key");
        return;
      }
      const { data, error } = await client.from("vehicles").select("count").limit(1);
      if (error && error.code !== "PGRST116") {
        toast.error(`Supabase query failed: ${error.message}`);
      } else {
        toast.success("Supabase connection verified successfully");
        updateSupabaseConfig({ url: sbUrl.trim(), anonKey: sbKey.trim() });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Connection failed");
    } finally {
      setIsTestingSb(false);
    }
  }

  return (
    <section className="space-y-5" aria-label="ANPR AI Pipeline & OCR Engine Settings">
      <div>
        <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
          AI Pipeline & OCR Configuration
        </h1>
        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
          Fine-tune frame sampling cadence, motion differencing thresholds, confidence verification
          tiers, and database sync.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Card 1: Frame Sampling & Motion Detection */}
        <div className="space-y-4 rounded-lg border border-border/80 bg-card p-5">
          <div className="flex items-center justify-between pb-1 border-b border-border/70">
            <div className="flex items-center gap-2">
              <Cpu className="size-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-foreground">
                Frame Sampling & Motion Queue
              </h2>
            </div>
            <Badge variant="outline" className="font-mono text-[10px]">
              Every {samplingSec}s
            </Badge>
          </div>

          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <Label htmlFor="sample-cadence-select">Frame Capture Interval (2–5 seconds)</Label>
                <span className="font-mono text-primary font-semibold">{samplingSec} seconds</span>
              </div>
              <Select value={String(samplingSec)} onValueChange={(v) => setSamplingSec(Number(v))}>
                <SelectTrigger id="sample-cadence-select" className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2" className="text-xs">
                    Every 2 seconds (High density gate)
                  </SelectItem>
                  <SelectItem value="3" className="text-xs">
                    Every 3 seconds (Standard balanced)
                  </SelectItem>
                  <SelectItem value="4" className="text-xs">
                    Every 4 seconds (Low traffic lane)
                  </SelectItem>
                  <SelectItem value="5" className="text-xs">
                    Every 5 seconds (Perimeter conservation)
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground">
                Limits compute / API requests while capturing all approaching vehicles smoothly.
              </p>
            </div>

            <div className="flex items-center justify-between rounded-md border border-border/80 bg-ops-panel p-3">
              <div>
                <Label className="text-xs font-medium">Motion-Triggered Capture</Label>
                <p className="text-[11px] text-muted-foreground">
                  Skips static scenes; only enqueues when pixel change is detected.
                </p>
              </div>
              <Switch
                checked={motionEnabled}
                onCheckedChange={setMotionEnabled}
                aria-label="Toggle motion detection"
              />
            </div>

            {motionEnabled && (
              <div className="space-y-2 rounded-md border border-border/80 bg-ops-panel p-3">
                <div className="flex justify-between text-xs">
                  <Label>Motion Sensitivity Delta Threshold</Label>
                  <span className="font-mono text-primary font-semibold">{motionSensitivity}%</span>
                </div>
                <Slider
                  value={[motionSensitivity]}
                  onValueChange={(val) => setMotionSensitivity(val[0] ?? 25)}
                  min={10}
                  max={60}
                  step={5}
                />
              </div>
            )}

            <div className="space-y-2 rounded-md border border-border/80 bg-ops-panel p-3">
              <div className="flex justify-between text-xs">
                <Label>Duplicate Plate Cooldown Window</Label>
                <span className="font-mono text-primary font-semibold">{cooldownSec}s</span>
              </div>
              <Slider
                value={[cooldownSec]}
                onValueChange={(val) => setCooldownSec(val[0] ?? 25)}
                min={10}
                max={60}
                step={5}
              />
              <p className="text-[10px] text-muted-foreground">
                Prevents duplicate alerts when the same vehicle idles in the gate lane.
              </p>
            </div>
          </div>
        </div>

        {/* Card 2: AI Provider & Confidence Verification Tiers */}
        <div className="space-y-4 rounded-lg border border-border/80 bg-card p-5">
          <div className="flex items-center justify-between pb-1 border-b border-border/70">
            <div className="flex items-center gap-2">
              <Sliders className="size-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-foreground">
                AI Provider & Verification Thresholds
              </h2>
            </div>
            <Badge variant="outline" className="font-mono text-[10px] uppercase">
              {aiProvider.replace(/_/g, " ")}
            </Badge>
          </div>

          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs">Computer Vision & OCR Engine</Label>
              <Select value={aiProvider} onValueChange={(v) => setAiProvider(v as AIProviderType)}>
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="builtin_cv_ocr" className="text-xs">
                    Sample readings (does not read real plates)
                  </SelectItem>
                  <SelectItem value="edge_yolo" className="text-xs">
                    Your own plate reading service (reads real plates)
                  </SelectItem>
                  <SelectItem value="cloud_vision" className="text-xs" disabled>
                    Cloud Vision (not available yet)
                  </SelectItem>
                  <SelectItem value="simulated_benchmark" className="text-xs">
                    Sample readings for testing
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {aiProvider === "edge_yolo" && (
              <div className="space-y-1.5">
                <Label htmlFor="edge-endpoint-input" className="text-xs">
                  YOLO Microservice HTTP Endpoint
                </Label>
                <Input
                  id="edge-endpoint-input"
                  value={edgeEndpoint}
                  onChange={(e) => setEdgeEndpoint(e.target.value)}
                  placeholder="http://localhost:5000/api/v1/detect"
                  className="font-mono text-xs"
                />
              </div>
            )}

            {/* Threshold sliders */}
            <div className="space-y-3 rounded-md border border-border/80 bg-ops-panel p-3">
              <div className="flex justify-between text-xs">
                <span className="text-ops-positive font-semibold">High Confidence Threshold</span>
                <span className="font-mono font-bold text-ops-positive">{highThreshold}%</span>
              </div>
              <Slider
                value={[highThreshold]}
                onValueChange={(val) => setHighThreshold(val[0] ?? 90)}
                min={80}
                max={98}
                step={1}
              />
              <p className="text-[10px] text-muted-foreground">
                Detections at or above this score are auto-approved and marked{" "}
                <strong>Verified</strong>.
              </p>

              <div className="pt-2 border-t border-border/60">
                <div className="flex justify-between text-xs">
                  <span className="text-ops-warning font-semibold">
                    Medium Confidence Threshold
                  </span>
                  <span className="font-mono font-bold text-ops-warning">{medThreshold}%</span>
                </div>
                <Slider
                  className="mt-1"
                  value={[medThreshold]}
                  onValueChange={(val) => setMedThreshold(val[0] ?? 75)}
                  min={60}
                  max={88}
                  step={1}
                />
                <p className="mt-1 text-[10px] text-muted-foreground">
                  Scores below {medThreshold}% mandate <strong>Manual Verification Required</strong>
                  .
                </p>
              </div>
            </div>

            <Button type="button" className="w-full" size="sm" onClick={handleSavePipelineSettings}>
              Apply Pipeline Settings
            </Button>
          </div>
        </div>
      </div>

      {/* Supabase & Snapshot Archival Config */}
      <div className="rounded-lg border border-border/80 bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-border/70">
          <div className="flex items-center gap-2">
            <Database className="size-4 text-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">
              Supabase Realtime & Snapshot Archival
            </h2>
          </div>
          <Badge
            variant="outline"
            className={`font-mono text-[10px] ${
              isSupabaseConnected
                ? "border-ops-positive/40 bg-ops-positive/10 text-ops-positive"
                : "border-border text-muted-foreground"
            }`}
          >
            {isSupabaseConnected ? "Realtime Connected" : "Local / Offline Mode"}
          </Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sb-url-input" className="text-xs">
              Supabase Project URL (or VITE_SUPABASE_URL)
            </Label>
            <Input
              id="sb-url-input"
              value={sbUrl}
              onChange={(e) => setSbUrl(e.target.value)}
              placeholder="https://xyzcompany.supabase.co"
              className="font-mono text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sb-key-input" className="text-xs">
              Supabase Anon Key (or VITE_SUPABASE_ANON_KEY)
            </Label>
            <Input
              id="sb-key-input"
              type="password"
              value={sbKey}
              onChange={(e) => setSbKey(e.target.value)}
              placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
              className="font-mono text-xs"
            />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-md border border-border/80 bg-ops-panel p-3">
          <div>
            <Label className="text-xs font-medium">
              Upload Snapshots to `vehicle-snapshots` Bucket
            </Label>
            <p className="text-[11px] text-muted-foreground">
              Stores full vehicle JPEG and cropped plate PNG directly in Supabase Storage.
            </p>
          </div>
          <Switch
            checked={saveToStorage}
            onCheckedChange={setSaveToStorage}
            aria-label="Toggle storage bucket upload"
          />
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!sbUrl.trim() || !sbKey.trim() || isTestingSb}
            onClick={() => void handleTestSupabase()}
          >
            <Wifi className="size-3.5" aria-hidden="true" />
            {isTestingSb ? "Connecting…" : "Test Supabase Connection"}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              updateSupabaseConfig({ url: sbUrl.trim(), anonKey: sbKey.trim() });
              updatePipelineConfig({ saveSnapshotsToSupabase: saveToStorage });
              toast.success("Saved Supabase configuration");
            }}
          >
            Save Supabase Config
          </Button>
        </div>
      </div>

      {/* Processing Failure Logs Table */}
      <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-border/70">
          <div className="flex items-center gap-2">
            <AlertOctagon className="size-4 text-ops-warning" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-foreground">
              Processing Failure Logs ({failureLogs.length})
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs text-muted-foreground"
            onClick={clearFailureLogs}
            disabled={failureLogs.length === 0}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Clear logs
          </Button>
        </div>

        {failureLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No pipeline processing failures recorded. All frames processed cleanly.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-ops-panel text-[10px] uppercase font-semibold text-muted-foreground">
                  <th className="px-4 py-2.5">Camera</th>
                  <th className="px-3 py-2.5">Error Detail</th>
                  <th className="px-3 py-2.5">Attempt</th>
                  <th className="px-3 py-2.5">Sample Time</th>
                  <th className="px-4 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {failureLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-ops-panel/50">
                    <td className="px-4 py-2.5 font-mono font-semibold text-foreground">
                      {log.cameraId}
                    </td>
                    <td className="px-3 py-2.5 text-destructive">{log.error}</td>
                    <td className="px-3 py-2.5 font-mono">{log.retryAttempt} / 3</td>
                    <td className="px-3 py-2.5 font-mono text-muted-foreground">
                      {log.timestamp.slice(11, 19)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono uppercase text-[10px] text-destructive">
                      {log.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
