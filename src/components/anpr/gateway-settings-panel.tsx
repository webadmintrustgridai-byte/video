import {
  CheckCircle2,
  CloudUpload,
  Database,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import {
  buildMediaMtxUrl,
  probeMediaMtxGateway,
  type GatewayHealthResult,
} from "@/lib/anpr/gateway";

export function GatewaySettingsPanel() {
  const {
    appsScriptConfig,
    gatewayConfig,
    syncMode,
    lastSyncAt,
    lastSyncError,
    isSyncing,
    updateAppsScriptConfig,
    updateGatewayConfig,
    testAppsScriptConnection,
    syncFromAppsScript,
    pushCamerasToAppsScript,
  } = useCameraPlatform();

  const [webAppUrl, setWebAppUrl] = useState(appsScriptConfig.webAppUrl);
  const [apiKey, setApiKey] = useState(appsScriptConfig.apiKey);
  const [appsScriptTestResult, setAppsScriptTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isTestingGas, setIsTestingGas] = useState(false);

  const [hlsBaseUrl, setHlsBaseUrl] = useState(gatewayConfig.hlsBaseUrl);
  const [webrtcBaseUrl, setWebrtcBaseUrl] = useState(gatewayConfig.webrtcBaseUrl);
  const [apiBaseUrl, setApiBaseUrl] = useState(gatewayConfig.apiBaseUrl);
  const [stunInput, setStunInput] = useState(gatewayConfig.stunServers.join(", "));
  const [sampleRtspPath, setSampleRtspPath] = useState("cam-01");
  const [gatewayProbe, setGatewayProbe] = useState<GatewayHealthResult | null>(null);
  const [isProbingGateway, setIsProbingGateway] = useState(false);

  function saveAppsScript() {
    updateAppsScriptConfig({
      webAppUrl: webAppUrl.trim(),
      apiKey: apiKey.trim(),
    });
  }

  async function handleTestAppsScript() {
    setIsTestingGas(true);
    setAppsScriptTestResult(null);
    try {
      const cfg = { webAppUrl: webAppUrl.trim(), apiKey: apiKey.trim() };
      const res = await testAppsScriptConnection(cfg);
      if (res.ok) {
        setAppsScriptTestResult({
          ok: true,
          message: `Connected (${res.latencyMs}ms) · ${res.cameraCount} cameras, ${res.alertCount} alerts in Google Sheets`,
        });
        toast.success("Google Apps Script backend reachable");
      } else {
        setAppsScriptTestResult({
          ok: false,
          message: res.error ?? "Unable to reach Web App URL",
        });
        toast.error(res.error ?? "Apps Script connection test failed");
      }
    } finally {
      setIsTestingGas(false);
    }
  }

  function saveGateway() {
    const stunServers = stunInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    updateGatewayConfig({
      hlsBaseUrl: hlsBaseUrl.trim() || "http://localhost:8888",
      webrtcBaseUrl: webrtcBaseUrl.trim() || "http://localhost:8889",
      apiBaseUrl: apiBaseUrl.trim() || "http://localhost:9997",
      stunServers: stunServers.length > 0 ? stunServers : ["stun:stun.l.google.com:19302"],
    });
  }

  async function handleProbeGateway() {
    setIsProbingGateway(true);
    try {
      const result = await probeMediaMtxGateway({
        hlsBaseUrl: hlsBaseUrl.trim() || "http://localhost:8888",
        webrtcBaseUrl: webrtcBaseUrl.trim() || "http://localhost:8889",
        apiBaseUrl: apiBaseUrl.trim() || "http://localhost:9997",
        stunServers: gatewayConfig.stunServers,
      });
      setGatewayProbe(result);
      if (result.reachable) {
        toast.success(`MediaMTX Gateway online (${result.latencyMs}ms)`);
      } else {
        toast.warning(result.error ?? "MediaMTX API not reachable");
      }
    } finally {
      setIsProbingGateway(false);
    }
  }

  const previewGateway = {
    hlsBaseUrl: hlsBaseUrl.trim() || "http://localhost:8888",
    webrtcBaseUrl: webrtcBaseUrl.trim() || "http://localhost:8889",
    apiBaseUrl: apiBaseUrl.trim() || "http://localhost:9997",
    stunServers: gatewayConfig.stunServers,
  };

  return (
    <section className="space-y-5" aria-label="Video gateway and backend settings">
      <div>
        <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
          Gateway & Apps Script Backend
        </h1>
        <p className="mt-1.5 text-xs text-muted-foreground sm:text-sm">
          Connect your Google Apps Script Web App database and configure the MediaMTX
          RTSP-to-HLS/WebRTC bridge.
        </p>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Google Apps Script Backend */}
        <div className="space-y-4 rounded-lg border border-border/80 bg-card p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Database className="size-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Google Apps Script Database
                </h2>
                <p className="text-[11px] text-muted-foreground">
                  Stores Cameras, CameraHealthLogs & CameraAlerts in Google Sheets
                </p>
              </div>
            </div>
            <span
              className={`rounded-sm border px-2 py-0.5 font-mono text-[10px] uppercase ${
                syncMode === "apps_script"
                  ? "border-ops-positive/40 bg-ops-positive/10 text-ops-positive"
                  : syncMode === "apps_script_error"
                    ? "border-destructive/40 bg-destructive/10 text-destructive"
                    : "border-border bg-ops-panel text-muted-foreground"
              }`}
            >
              {syncMode === "apps_script"
                ? "Synced"
                : syncMode === "apps_script_error"
                  ? "Sync Error"
                  : "Local Fallback"}
            </span>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="gas-url" className="text-xs">
                Deployed Web App URL (or set VITE_APPS_SCRIPT_URL)
              </Label>
              <Input
                id="gas-url"
                value={webAppUrl}
                onChange={(e) => setWebAppUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gas-key" className="text-xs">
                Optional API Key (matches Script Property API_KEY)
              </Label>
              <Input
                id="gas-key"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Leave blank if API_KEY is not set"
                className="font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={saveAppsScript}>
              Save Backend URL
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!webAppUrl.trim() || isTestingGas}
              onClick={() => void handleTestAppsScript()}
            >
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              {isTestingGas ? "Testing…" : "Test Connection"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!appsScriptConfig.webAppUrl || isSyncing}
              onClick={() => void syncFromAppsScript()}
            >
              <RefreshCw
                className={`size-3.5 ${isSyncing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              Pull from Sheets
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!appsScriptConfig.webAppUrl || isSyncing}
              onClick={() => void pushCamerasToAppsScript()}
            >
              <CloudUpload className="size-3.5" aria-hidden="true" />
              Seed Sheets
            </Button>
          </div>

          {appsScriptTestResult && (
            <div
              className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
                appsScriptTestResult.ok
                  ? "border-ops-positive/40 bg-ops-positive/10 text-ops-positive"
                  : "border-destructive/40 bg-destructive/10 text-destructive"
              }`}
            >
              {appsScriptTestResult.ok ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              )}
              <span>{appsScriptTestResult.message}</span>
            </div>
          )}

          {lastSyncError && !appsScriptTestResult && (
            <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              Last sync error: {lastSyncError}
            </p>
          )}

          {lastSyncAt && (
            <p className="font-mono text-[10px] text-muted-foreground">
              Last successful sync: {lastSyncAt.replace("T", " ").slice(0, 19)} UTC
            </p>
          )}

          <div className="rounded-md border border-border/80 bg-ops-panel p-3 text-[11px] leading-5 text-muted-foreground">
            <p className="font-semibold text-foreground">
              Quick Setup (<code className="font-mono">apps-script/Code.gs</code> v5.3 — 5 Clean
              Tabs, plus getOperationsSnapshot, syncIncident, and acknowledgeAllAlerts)
            </p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4">
              <li>Open your Google Sheet and open Extensions → Apps Script.</li>
              <li>
                Paste <code className="font-mono text-primary">apps-script/Code.gs</code> and run{" "}
                <code className="font-mono text-primary">initializeDatabase()</code> to consolidate
                all data into 5 clean tabs (<code className="font-mono">VEHICLES</code>,{" "}
                <code className="font-mono">VEHICLE_MOVEMENTS</code>,{" "}
                <code className="font-mono">VIDEO_EVIDENCE</code>,{" "}
                <code className="font-mono">CAMERAS_AND_GATES</code>,{" "}
                <code className="font-mono">SECURITY_AND_ALERTS</code>) plus internal{" "}
                <code className="font-mono">.gs</code> storage, automatically removing unwanted
                extra tabs.
              </li>
              <li>
                For an existing deployment, choose Deploy → Manage deployments → Edit → New version
                to keep your exact <code className="font-mono">/exec</code> URL.
              </li>
            </ol>
          </div>
        </div>

        {/* MediaMTX RTSP-to-HLS / WebRTC Video Gateway */}
        <div className="space-y-4 rounded-lg border border-border/80 bg-card p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Server className="size-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">MediaMTX Video Gateway</h2>
                <p className="text-[11px] text-muted-foreground">
                  Transcodes CCTV RTSP streams to browser-safe LL-HLS (.m3u8) & WebRTC (WHEP)
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="gw-hls" className="text-xs">
                HLS Base URL (:8888)
              </Label>
              <Input
                id="gw-hls"
                value={hlsBaseUrl}
                onChange={(e) => setHlsBaseUrl(e.target.value)}
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gw-webrtc" className="text-xs">
                WebRTC WHEP Base URL (:8889)
              </Label>
              <Input
                id="gw-webrtc"
                value={webrtcBaseUrl}
                onChange={(e) => setWebrtcBaseUrl(e.target.value)}
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gw-api" className="text-xs">
                Control API URL (:9997)
              </Label>
              <Input
                id="gw-api"
                value={apiBaseUrl}
                onChange={(e) => setApiBaseUrl(e.target.value)}
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gw-stun" className="text-xs">
                WebRTC STUN Servers
              </Label>
              <Input
                id="gw-stun"
                value={stunInput}
                onChange={(e) => setStunInput(e.target.value)}
                className="font-mono text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={saveGateway}>
              Save Gateway Config
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isProbingGateway}
              onClick={() => void handleProbeGateway()}
            >
              <RefreshCw
                className={`size-3.5 ${isProbingGateway ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              {isProbingGateway ? "Probing…" : "Probe MediaMTX API"}
            </Button>
          </div>

          {gatewayProbe && (
            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                gatewayProbe.reachable
                  ? "border-ops-positive/40 bg-ops-positive/10 text-ops-positive"
                  : "border-ops-warning/40 bg-ops-warning/10 text-ops-warning"
              }`}
            >
              {gatewayProbe.reachable
                ? `MediaMTX reachable (${gatewayProbe.latencyMs}ms) · Active paths: ${
                    gatewayProbe.activePaths.length > 0
                      ? gatewayProbe.activePaths.join(", ")
                      : "none publishing yet"
                  }`
                : `${gatewayProbe.error ?? "Gateway unreachable"} — run docker compose up -d inside gateway/`}
            </div>
          )}

          {/* Interactive RTSP Route Translator */}
          <div className="space-y-2 rounded-md border border-border/80 bg-ops-panel p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-foreground">RTSP → Browser URL Translator</span>
              <Input
                value={sampleRtspPath}
                onChange={(e) => setSampleRtspPath(e.target.value)}
                aria-label="Test RTSP path"
                className="h-7 w-40 bg-card font-mono text-[11px]"
                placeholder="cam-01"
              />
            </div>
            <div className="space-y-1 font-mono text-[10px]">
              <p className="text-muted-foreground">
                HLS (Hls.js):{" "}
                <span className="text-primary">
                  {buildMediaMtxUrl(sampleRtspPath, "hls", previewGateway, "cam-01")}
                </span>
              </p>
              <p className="text-muted-foreground">
                WebRTC (WHEP):{" "}
                <span className="text-sky-300">
                  {buildMediaMtxUrl(sampleRtspPath, "webrtc", previewGateway, "cam-01")}
                </span>
              </p>
            </div>
          </div>

          <div className="rounded-md border border-border/80 bg-ops-panel p-3 text-[11px] text-muted-foreground">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <Terminal className="size-3.5 text-primary" aria-hidden="true" />
              Run Local MediaMTX Gateway (`gateway/docker-compose.yml`)
            </p>
            <pre className="mt-2 overflow-x-auto rounded bg-background px-2.5 py-2 font-mono text-[10px] text-foreground">
              cd gateway && docker compose --profile test-stream up -d
            </pre>
          </div>
        </div>
      </div>
    </section>
  );
}
