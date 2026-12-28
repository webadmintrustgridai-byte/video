// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Enterprise System Configuration & Application Settings Panel
// ============================================================================

import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Download,
  Globe,
  HardDrive,
  IndianRupee,
  Layers,
  Lock,
  Mail,
  RotateCcw,
  Save,
  Server,
  Settings,
  Shield,
  Sliders,
  SlidersHorizontal,
  Upload,
  Volume2,
} from "lucide-react";
import React, { useState } from "react";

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
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/anpr/auth-context";
import { useSettings } from "@/lib/anpr/settings-context";
import { DEFAULT_SYSTEM_CONFIG, type SystemConfiguration } from "@/lib/anpr/settings-types";

type SettingsTab =
  "ai_ocr" | "streaming" | "storage" | "security" | "localization" | "notifications" | "tariffs";

export function SystemSettingsPanel() {
  const { config, updateConfig, resetToDefaults, exportSettingsJson, importSettingsJson } =
    useSettings();
  const { currentUser, hasPermission } = useAuth();

  const [activeTab, setActiveTab] = useState<SettingsTab>("ai_ocr");
  const [localForm, setLocalForm] = useState<SystemConfiguration>({ ...config });
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  const canManageSettings = hasPermission("settings:manage");

  // Keep localForm in sync when config updates
  const handleFieldChange = <K extends keyof SystemConfiguration>(
    key: K,
    val: SystemConfiguration[K],
  ) => {
    setLocalForm((prev) => ({ ...prev, [key]: val }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSettings) {
      setFeedback({
        type: "error",
        text: "Unauthorized: Administrator privileges are required to save system configurations.",
      });
      return;
    }
    const res = await updateConfig(localForm, {
      userId: currentUser?.id || "usr-admin-01",
      userName: currentUser?.fullName || "Admin",
      userRole: currentUser?.role || "admin",
    });
    if (res.success) {
      setFeedback({
        type: "success",
        text: "System configuration saved and verified successfully.",
      });
    } else {
      setFeedback({ type: "error", text: res.error || "Failed to update configuration." });
    }
  };

  const handleReset = async () => {
    if (!canManageSettings) return;
    await resetToDefaults({
      userId: currentUser?.id || "usr-admin-01",
      userName: currentUser?.fullName || "Admin",
      userRole: currentUser?.role || "admin",
    });
    setLocalForm({ ...DEFAULT_SYSTEM_CONFIG });
    setIsResetConfirmOpen(false);
    setFeedback({ type: "success", text: "Settings restored to factory baseline." });
  };

  const handleExport = () => {
    const json = exportSettingsJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `gatewatch_config_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result as string;
      const res = await importSettingsJson(content, {
        userId: currentUser?.id || "usr-admin-01",
        userName: currentUser?.fullName || "Admin",
        userRole: currentUser?.role || "admin",
      });
      if (res.success) {
        try {
          const parsed = JSON.parse(content) as Partial<SystemConfiguration>;
          setLocalForm((prev) => ({ ...prev, ...parsed }));
        } catch {
          // ignore
        }
        setFeedback({ type: "success", text: "Configuration imported successfully." });
      } else {
        setFeedback({ type: "error", text: res.error || "Failed to import JSON file." });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Sliders className="size-5 text-primary" aria-hidden="true" />
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              System Configuration & Global Policies
            </h1>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Tune AI inference models, retention schedules, notification channels, streaming
            parameters & tariffs
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExport}
            className="gap-1.5 text-xs border-border/80"
          >
            <Download className="size-3.5" />
            Export Config
          </Button>

          {canManageSettings && (
            <label className="inline-flex items-center gap-1.5 rounded-md border border-border/80 bg-background px-3 py-1.5 text-xs font-semibold cursor-pointer hover:bg-secondary/60">
              <Upload className="size-3.5" />
              Import JSON
              <input type="file" accept=".json" onChange={handleImport} className="hidden" />
            </label>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-md border px-4 py-3 text-xs ${
            feedback.type === "success"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
              : "border-destructive/40 bg-destructive/10 text-destructive"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="size-4 shrink-0" />
            ) : (
              <AlertTriangle className="size-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setFeedback(null)}
            className="h-6 text-[11px]"
          >
            Dismiss
          </Button>
        </div>
      )}

      {/* Settings Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-border/80 pb-2 text-xs">
        {[
          { id: "ai_ocr", label: "AI & OCR Detection", icon: Cpu },
          { id: "streaming", label: "CCTV & Streaming", icon: Layers },
          { id: "storage", label: "Storage & Retention", icon: HardDrive },
          { id: "security", label: "Alerts & Gate Control", icon: Shield },
          { id: "localization", label: "Timezone & Localization", icon: Globe },
          { id: "notifications", label: "SMTP & Webhooks", icon: Mail },
          { id: "tariffs", label: "Parking Tariffs", icon: IndianRupee },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as SettingsTab)}
              className={`flex items-center gap-2 rounded-md px-3 py-2 font-medium transition-colors ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              }`}
            >
              <Icon className="size-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Main Settings Form */}
      <form onSubmit={handleSave} className="space-y-6">
        {/* TAB 1: AI & OCR DETECTION */}
        {activeTab === "ai_ocr" && (
          <div className="rounded-lg border border-border/80 bg-card p-5 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Computer Vision & ANPR OCR Pipeline
              </h2>
              <p className="text-xs text-muted-foreground">
                Tune frame sampling frequency, OCR confidence verification tiering and inference
                backend.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="ocrConfidenceThreshold" className="text-xs">
                  OCR Verification Threshold (%)
                </Label>
                <div className="flex items-center gap-3">
                  <Input
                    id="ocrConfidenceThreshold"
                    type="number"
                    min={50}
                    max={99}
                    value={localForm.ocrConfidenceThreshold}
                    onChange={(e) =>
                      handleFieldChange("ocrConfidenceThreshold", Number(e.target.value))
                    }
                    className="h-9 w-28 font-mono text-xs"
                    disabled={!canManageSettings}
                  />
                  <span className="text-xs text-muted-foreground">
                    Detections scoring below {localForm.ocrConfidenceThreshold}% flag for manual
                    review.
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="frameCaptureIntervalSeconds" className="text-xs">
                  Frame Capture Sampling Interval (Seconds)
                </Label>
                <div className="flex items-center gap-3">
                  <Input
                    id="frameCaptureIntervalSeconds"
                    type="number"
                    min={1}
                    max={15}
                    value={localForm.frameCaptureIntervalSeconds}
                    onChange={(e) =>
                      handleFieldChange("frameCaptureIntervalSeconds", Number(e.target.value))
                    }
                    className="h-9 w-28 font-mono text-xs"
                    disabled={!canManageSettings}
                  />
                  <span className="text-xs text-muted-foreground">
                    Sample active stream frames every {localForm.frameCaptureIntervalSeconds}{" "}
                    seconds.
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="aiProvider" className="text-xs">
                  Primary AI Inference Engine
                </Label>
                <Select
                  value={localForm.aiProvider}
                  onValueChange={(val) =>
                    handleFieldChange("aiProvider", val as SystemConfiguration["aiProvider"])
                  }
                  disabled={!canManageSettings}
                >
                  <SelectTrigger id="aiProvider" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="yolo_v8_easyocr">
                      YOLOv8 Vehicle Detection + EasyOCR (High Accuracy)
                    </SelectItem>
                    <SelectItem value="cloud_vision">
                      Google Cloud Vision API (Managed Cloud)
                    </SelectItem>
                    <SelectItem value="tesseract_embedded">
                      Tesseract OCR Lightweight Engine (Edge)
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Saved for later. No AI service is connected, so plate readings are samples.
                </p>
              </div>

              <div className="flex items-center justify-between rounded-md border border-border/70 p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="motionSampling" className="text-xs font-medium">
                    Motion-Triggered Sampling
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Only invoke OCR inference when optical motion occurs in plate region.
                  </p>
                </div>
                <Switch
                  id="motionSampling"
                  checked={localForm.motionTriggeredSampling}
                  onCheckedChange={(checked) =>
                    handleFieldChange("motionTriggeredSampling", checked)
                  }
                  disabled={!canManageSettings}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: CCTV & STREAMING */}
        {activeTab === "streaming" && (
          <div className="rounded-lg border border-border/80 bg-card p-5 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Video Gateway & Monitoring Preferences
              </h2>
              <p className="text-xs text-muted-foreground">
                Set CCTV grid default layouts, low-latency WebRTC routing, and reconnect limits.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="defaultCameraGrid" className="text-xs">
                  Default Camera Wall Layout
                </Label>
                <Select
                  value={localForm.defaultCameraGrid}
                  onValueChange={(val) =>
                    handleFieldChange(
                      "defaultCameraGrid",
                      val as SystemConfiguration["defaultCameraGrid"],
                    )
                  }
                  disabled={!canManageSettings}
                >
                  <SelectTrigger id="defaultCameraGrid" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1x1">1x1 Single Focus (High Detail)</SelectItem>
                    <SelectItem value="2x2">2x2 Quad View (Recommended)</SelectItem>
                    <SelectItem value="3x3">3x3 9-Camera Grid</SelectItem>
                    <SelectItem value="4x4">4x4 16-Camera Enterprise Matrix</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="streamReconnectMaxAttempts" className="text-xs">
                  Max Reconnect Attempts (Exponential Backoff)
                </Label>
                <Input
                  id="streamReconnectMaxAttempts"
                  type="number"
                  min={3}
                  max={20}
                  value={localForm.streamReconnectMaxAttempts}
                  onChange={(e) =>
                    handleFieldChange("streamReconnectMaxAttempts", Number(e.target.value))
                  }
                  className="h-9 font-mono text-xs"
                  disabled={!canManageSettings}
                />
              </div>

              <div className="flex items-center justify-between rounded-md border border-border/70 p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="lowLatencyWebRtc" className="text-xs font-medium">
                    Ultra Low-Latency WebRTC
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Prefer WebRTC (WHEP) sub-second latency before falling back to HLS (.m3u8).
                  </p>
                </div>
                <Switch
                  id="lowLatencyWebRtc"
                  checked={localForm.lowLatencyWebRtcEnabled}
                  onCheckedChange={(checked) =>
                    handleFieldChange("lowLatencyWebRtcEnabled", checked)
                  }
                  disabled={!canManageSettings}
                />
              </div>

              <div className="flex items-center justify-between rounded-md border border-border/70 p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="enableDigitalZoom" className="text-xs font-medium">
                    Digital Zoom & Pan
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Enable 1x–3x optical interpolation zoom controls on CCTV stream tiles.
                  </p>
                </div>
                <Switch
                  id="enableDigitalZoom"
                  checked={localForm.enableDigitalZoom}
                  onCheckedChange={(checked) => handleFieldChange("enableDigitalZoom", checked)}
                  disabled={!canManageSettings}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: STORAGE & RETENTION */}
        {activeTab === "storage" && (
          <div className="rounded-lg border border-border/80 bg-card p-5 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Storage Policies & Archival Retention
              </h2>
              <p className="text-xs text-muted-foreground">
                Control retention duration for vehicle crops, full snapshots and NVR CCTV segments.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="snapshotRetentionDays" className="text-xs">
                  Plate Snapshot Retention (Days)
                </Label>
                <div className="flex items-center gap-3">
                  <Input
                    id="snapshotRetentionDays"
                    type="number"
                    min={7}
                    max={365}
                    value={localForm.snapshotRetentionDays}
                    onChange={(e) =>
                      handleFieldChange("snapshotRetentionDays", Number(e.target.value))
                    }
                    className="h-9 w-28 font-mono text-xs"
                    disabled={!canManageSettings}
                  />
                  <span className="text-xs text-muted-foreground">
                    High-res snapshots pruned after {localForm.snapshotRetentionDays} days.
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="videoRetentionDays" className="text-xs">
                  CCTV Historical Video Retention (Days)
                </Label>
                <div className="flex items-center gap-3">
                  <Input
                    id="videoRetentionDays"
                    type="number"
                    min={7}
                    max={180}
                    value={localForm.videoRetentionDays}
                    onChange={(e) =>
                      handleFieldChange("videoRetentionDays", Number(e.target.value))
                    }
                    className="h-9 w-28 font-mono text-xs"
                    disabled={!canManageSettings}
                  />
                  <span className="text-xs text-muted-foreground">
                    Continuous video segments expired after {localForm.videoRetentionDays} days.
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-border/70 p-3 md:col-span-2">
                <div className="space-y-0.5">
                  <Label htmlFor="autoPurgeExpired" className="text-xs font-medium">
                    Automatic Nightly Purge
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Run automated cron job at 02:00 UTC to prune expired snapshots and free Supabase
                    bucket storage.
                  </p>
                </div>
                <Switch
                  id="autoPurgeExpired"
                  checked={localForm.autoPurgeExpiredRecords}
                  onCheckedChange={(checked) =>
                    handleFieldChange("autoPurgeExpiredRecords", checked)
                  }
                  disabled={!canManageSettings}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: ALERTS & GATE CONTROL */}
        {activeTab === "security" && (
          <div className="rounded-lg border border-border/80 bg-card p-5 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Security Alert Protocols & Barrier Gates
              </h2>
              <p className="text-xs text-muted-foreground">
                Audible alarm configuration, full-screen takeover modal, and automatic barrier close
                timers.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="flex items-center justify-between rounded-md border border-border/70 p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="alertSoundEnabled" className="text-xs font-medium">
                    Audible Alert Sound
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Synthesizer chime on critical threat level blacklist hits.
                  </p>
                </div>
                <Switch
                  id="alertSoundEnabled"
                  checked={localForm.alertSoundEnabled}
                  onCheckedChange={(checked) => handleFieldChange("alertSoundEnabled", checked)}
                  disabled={!canManageSettings}
                />
              </div>

              <div className="flex items-center justify-between rounded-md border border-border/70 p-3">
                <div className="space-y-0.5">
                  <Label htmlFor="fullscreenCriticalAlert" className="text-xs font-medium">
                    Full-Screen Operator Takeover
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Pop up un-closable security alert dialog for high-severity BOLO events.
                  </p>
                </div>
                <Switch
                  id="fullscreenCriticalAlert"
                  checked={localForm.fullscreenCriticalAlert}
                  onCheckedChange={(checked) =>
                    handleFieldChange("fullscreenCriticalAlert", checked)
                  }
                  disabled={!canManageSettings}
                />
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="barrierAutoCloseDelay" className="text-xs">
                  Barrier Gate Auto-Close Delay (Seconds)
                </Label>
                <div className="flex items-center gap-3">
                  <Input
                    id="barrierAutoCloseDelay"
                    type="number"
                    min={5}
                    max={60}
                    value={localForm.barrierAutoCloseDelaySeconds}
                    onChange={(e) =>
                      handleFieldChange("barrierAutoCloseDelaySeconds", Number(e.target.value))
                    }
                    className="h-9 w-28 font-mono text-xs"
                    disabled={!canManageSettings}
                  />
                  <span className="text-xs text-muted-foreground">
                    Gate arm lowers {localForm.barrierAutoCloseDelaySeconds}s after vehicle clears
                    induction loop.
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: LOCALIZATION */}
        {activeTab === "localization" && (
          <div className="rounded-lg border border-border/80 bg-card p-5 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Timezone & Localization Preferences
              </h2>
              <p className="text-xs text-muted-foreground">
                Set facility regional timezone and timestamp formatting standards.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="timezoneSelect" className="text-xs">
                  Facility Timezone
                </Label>
                <Select
                  value={localForm.timezone}
                  onValueChange={(val) => handleFieldChange("timezone", val)}
                  disabled={!canManageSettings}
                >
                  <SelectTrigger id="timezoneSelect" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Asia/Kolkata">Asia/Kolkata (IST +05:30)</SelectItem>
                    <SelectItem value="UTC">UTC (Coordinated Universal Time)</SelectItem>
                    <SelectItem value="America/New_York">America/New_York (EST/EDT)</SelectItem>
                    <SelectItem value="Europe/London">Europe/London (GMT/BST)</SelectItem>
                    <SelectItem value="Asia/Dubai">Asia/Dubai (GST +04:00)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="dateFormatSelect" className="text-xs">
                  Date Format
                </Label>
                <Select
                  value={localForm.dateFormat}
                  onValueChange={(val) =>
                    handleFieldChange("dateFormat", val as SystemConfiguration["dateFormat"])
                  }
                  disabled={!canManageSettings}
                >
                  <SelectTrigger id="dateFormatSelect" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="YYYY-MM-DD">YYYY-MM-DD (ISO Standard)</SelectItem>
                    <SelectItem value="DD/MM/YYYY">DD/MM/YYYY (Indian Standard)</SelectItem>
                    <SelectItem value="MM/DD/YYYY">MM/DD/YYYY (US Standard)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="timeFormatSelect" className="text-xs">
                  Time Format
                </Label>
                <Select
                  value={localForm.timeFormat}
                  onValueChange={(val) =>
                    handleFieldChange("timeFormat", val as SystemConfiguration["timeFormat"])
                  }
                  disabled={!canManageSettings}
                >
                  <SelectTrigger id="timeFormatSelect" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="24h">24-Hour Military (14:30:00)</SelectItem>
                    <SelectItem value="12h">12-Hour AM/PM (02:30:00 PM)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: NOTIFICATIONS & SMTP */}
        {activeTab === "notifications" && (
          <div className="rounded-lg border border-border/80 bg-card p-5 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                SMTP Email & Webhook Delivery Engine
              </h2>
              <p className="text-xs text-muted-foreground">
                Settings for later. Email and webhook sending is not connected yet, so nothing is
                sent.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="smtpServer" className="text-xs">
                  SMTP Host
                </Label>
                <Input
                  id="smtpServer"
                  value={localForm.smtpServer}
                  onChange={(e) => handleFieldChange("smtpServer", e.target.value)}
                  className="h-9 font-mono text-xs"
                  disabled={!canManageSettings}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="smtpPort" className="text-xs">
                  SMTP Port
                </Label>
                <Input
                  id="smtpPort"
                  type="number"
                  value={localForm.smtpPort}
                  onChange={(e) => handleFieldChange("smtpPort", Number(e.target.value))}
                  className="h-9 font-mono text-xs"
                  disabled={!canManageSettings}
                />
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="alertRecipientEmails" className="text-xs">
                  Alert Recipient Emails (Comma separated)
                </Label>
                <Input
                  id="alertRecipientEmails"
                  value={localForm.alertRecipientEmails.join(", ")}
                  onChange={(e) =>
                    handleFieldChange(
                      "alertRecipientEmails",
                      e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    )
                  }
                  className="h-9 text-xs font-mono"
                  placeholder="ops@company.com, supervisor@company.com"
                  disabled={!canManageSettings}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="webhookRetryCount" className="text-xs">
                  Webhook Auto-Retry Count
                </Label>
                <Input
                  id="webhookRetryCount"
                  type="number"
                  min={1}
                  max={10}
                  value={localForm.webhookRetryCount}
                  onChange={(e) => handleFieldChange("webhookRetryCount", Number(e.target.value))}
                  className="h-9 font-mono text-xs"
                  disabled={!canManageSettings}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="webhookTimeoutMs" className="text-xs">
                  Webhook Timeout (Milliseconds)
                </Label>
                <Input
                  id="webhookTimeoutMs"
                  type="number"
                  min={1000}
                  max={30000}
                  value={localForm.webhookTimeoutMs}
                  onChange={(e) => handleFieldChange("webhookTimeoutMs", Number(e.target.value))}
                  className="h-9 font-mono text-xs"
                  disabled={!canManageSettings}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: PARKING TARIFFS */}
        {activeTab === "tariffs" && (
          <div className="rounded-lg border border-border/80 bg-card p-5 space-y-5">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Parking Tariffs & Dwell Rates
              </h2>
              <p className="text-xs text-muted-foreground">
                Automated exit billing rate cards, free grace periods, and exempt categories.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="gracePeriod" className="text-xs">
                  Free Grace Period (Minutes)
                </Label>
                <Input
                  id="gracePeriod"
                  type="number"
                  min={0}
                  max={120}
                  value={localForm.parkingGracePeriodMinutes}
                  onChange={(e) =>
                    handleFieldChange("parkingGracePeriodMinutes", Number(e.target.value))
                  }
                  className="h-9 font-mono text-xs"
                  disabled={!canManageSettings}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="hourlyRate" className="text-xs">
                  Hourly Rate (₹ / Hour)
                </Label>
                <Input
                  id="hourlyRate"
                  type="number"
                  min={0}
                  value={localForm.parkingHourlyRate}
                  onChange={(e) => handleFieldChange("parkingHourlyRate", Number(e.target.value))}
                  className="h-9 font-mono text-xs"
                  disabled={!canManageSettings}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="parkingCapacity" className="text-xs">
                  Total Parking / Site Capacity (Bays)
                </Label>
                <Input
                  id="parkingCapacity"
                  type="number"
                  min={1}
                  max={100000}
                  placeholder="Unconfigured (leave blank)"
                  value={localForm.parkingCapacity ?? ""}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    handleFieldChange(
                      "parkingCapacity",
                      val === "" ? null : Math.max(1, Number(val)),
                    );
                  }}
                  className="h-9 font-mono text-xs"
                  disabled={!canManageSettings}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="dailyMax" className="text-xs">
                  Max Daily Cap (₹ / Day)
                </Label>
                <Input
                  id="dailyMax"
                  type="number"
                  min={0}
                  value={localForm.parkingMaxDailyRate}
                  onChange={(e) => handleFieldChange("parkingMaxDailyRate", Number(e.target.value))}
                  className="h-9 font-mono text-xs"
                  disabled={!canManageSettings}
                />
              </div>

              <div className="space-y-2 md:col-span-3">
                <Label className="text-xs">Exempt Parking Categories (Free Parking)</Label>
                <div className="flex flex-wrap gap-2 pt-1">
                  {["Resident", "Employee", "VIP", "Delivery", "Contractor", "Commercial"].map(
                    (cat) => {
                      const isFree = localForm.freeParkingCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          disabled={!canManageSettings}
                          onClick={() => {
                            const next = isFree
                              ? localForm.freeParkingCategories.filter((c) => c !== cat)
                              : [...localForm.freeParkingCategories, cat];
                            handleFieldChange("freeParkingCategories", next);
                          }}
                          className={`rounded px-3 py-1 text-xs font-semibold border transition-colors ${
                            isFree
                              ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "border-border/70 text-muted-foreground hover:bg-secondary/60"
                          }`}
                        >
                          {cat} {isFree ? "✓ (Exempt)" : ""}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-col justify-between gap-3 border-t border-border/80 pt-4 sm:flex-row sm:items-center">
          <div>
            {!canManageSettings && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock className="size-3.5 text-amber-700 dark:text-amber-400" />
                Read-only mode. Configuration edits need the Admin role.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {canManageSettings && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsResetConfirmOpen(true)}
                  className="gap-1.5 text-xs text-muted-foreground hover:text-destructive"
                >
                  <RotateCcw className="size-3.5" />
                  Restore Defaults
                </Button>
                <Button type="submit" size="sm" className="gap-1.5 text-xs font-semibold">
                  <Save className="size-3.5" />
                  Apply & Save Settings
                </Button>
              </>
            )}
          </div>
        </div>
      </form>

      {/* Confirmation Modal for Reset to Factory Defaults */}
      {isResetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-lg border border-destructive/60 bg-card p-5 shadow-2xl">
            <div className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5" />
              <h3 className="font-semibold text-sm">Restore Factory Configuration?</h3>
            </div>
            <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
              This will reset all AI confidence thresholds, retention windows, alert chimes and
              parking fee tariffs to system factory baselines.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsResetConfirmOpen(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={handleReset}
                className="text-xs font-semibold"
              >
                Yes, Restore
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
