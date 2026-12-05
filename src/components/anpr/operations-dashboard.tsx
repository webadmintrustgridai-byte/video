import {
  Activity,
  AlertTriangle,
  Bell,
  Camera,
  Car,
  CheckCheck,
  Cpu,
  DoorOpen,
  FileCheck,
  FileSpreadsheet,
  FileVideo2,
  Film,
  Gauge,
  History,
  KeyRound,
  Menu,
  Moon,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Users,
  Video,
  Wrench,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useANPR } from "@/lib/anpr/anpr-context";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import { computeOperationalAnalyticsSync } from "@/lib/anpr/analytics-engine";
import type { CommandCenterGateMetric } from "@/lib/anpr/analytics-types";
import { useAuth } from "@/lib/anpr/auth-context";
import { type AppRole } from "@/lib/anpr/auth-types";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { formatRelativeHeartbeat } from "@/lib/anpr/camera-health-engine";
import { computeCommandCenterData } from "@/lib/anpr/command-center-engine";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSettings } from "@/lib/anpr/settings-context";
import {
  buildSocVehicleRows,
  buildUnifiedSocTimeline,
  computeSocIncidentAnalytics,
  computeSocVideoAnalytics,
  DEFAULT_GOVERNANCE_POLICIES,
  deriveEnterpriseIncidents,
  SOC_PRIMARY_TABS,
  type EnterpriseIncidentRecord,
  type GovernancePolicyRule,
  type IncidentClassificationGroup,
  type IncidentSeverity,
  type IncidentWorkflowOverride,
  type SocPrimaryTab,
} from "@/lib/anpr/soc-engine";
import type { CameraRecord } from "@/lib/anpr/types";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";
import { ANPRPipelineControls } from "./anpr-pipeline-controls";
import { AssignZoneDialog } from "./assign-zone-dialog";
import { BarrierGatePanel } from "./barrier-gate-panel";
import { BlacklistPanel } from "./blacklist-panel";
import { CameraDetailsDialog } from "./camera-details-dialog";
import { CameraFormDialog } from "./camera-form-dialog";
import { CameraHealthPanel } from "./camera-health-panel";
import { CameraManagementPanel } from "./camera-management-panel";
import { CCTVPlaybackPanel } from "./cctv-playback-panel";
import { DetectionDetailsModal } from "./detection-details-modal";
import { GateDetailDrawer } from "./gate-detail-drawer";
import { GatewaySettingsPanel } from "./gateway-settings-panel";
import { RecordingsLibraryPanel } from "./incidents-center-panel";
import { MobileCapturePWA } from "./mobile-capture-pwa";
import { MultiCameraWall } from "./multi-camera-wall";
import { PlatformProviders } from "./platform-providers";
import { SecurityAlertModal } from "./security-alert-modal";
import { SecurityAuditPanel } from "./security-audit-panel";
import { SocAnalyticsTab } from "./soc-analytics-tab";
import { SocIncidentsTab } from "./soc-incidents-tab";
import { SocOperationsTab } from "./soc-operations-tab";
import { SocReportsTab } from "./soc-reports-tab";
import { SocRulesTab } from "./soc-rules-tab";
import { SocTimelineTab } from "./soc-timeline-tab";
import { SocVehiclesTab } from "./soc-vehicles-tab";
import { SystemSettingsPanel } from "./system-settings-panel";
import { UserManagementPanel } from "./user-management-panel";
import { VehicleDetailDrawer, type VehicleDetailTabId } from "./vehicle-detail-drawer";
import { VehicleRegistryPanel } from "./vehicle-registry-panel";
import { VideoAnalysisDialog } from "./video-analysis-dialog";

type UtilitySheetKind =
  | "camera-wall"
  | "mobile-capture"
  | "recordings"
  | "camera-management"
  | "camera-health"
  | "barrier-gates"
  | "vehicle-registry"
  | "blacklist"
  | "cctv-playback"
  | "pipeline-controls"
  | "gateway-settings"
  | "user-management"
  | "system-settings"
  | "security-audit"
  | null;

const UTILITY_TITLES: Record<Exclude<UtilitySheetKind, null>, string> = {
  "camera-wall": "Live Camera Wall & Multi-Stream Monitoring",
  "mobile-capture": "Mobile Field Capture PWA",
  recordings: "Video Recordings & Evidence Vault",
  "camera-management": "Camera Infrastructure Management",
  "camera-health": "Camera Health & Telemetry Diagnostics",
  "barrier-gates": "Barrier Gate Hardware Controls",
  "vehicle-registry": "Vehicle Master Registry",
  blacklist: "Blacklist & BOLO Watchlist",
  "cctv-playback": "CCTV Historical Playback",
  "pipeline-controls": "AI Pipeline & OCR Calibration",
  "gateway-settings": "Gateway & Apps Script Backend",
  "user-management": "User Management & RBAC",
  "system-settings": "System Configuration",
  "security-audit": "Security Operator Audit Ledger",
};

const TAB_ICONS: Record<SocPrimaryTab, typeof Activity> = {
  operations: Activity,
  vehicles: Car,
  incidents: AlertTriangle,
  analytics: Gauge,
  timeline: History,
  rules: Shield,
  reports: FileSpreadsheet,
};

const INCIDENT_OVERRIDES_STORAGE = "gatewatch_soc_incident_overrides_v1";
const CUSTOM_INCIDENTS_STORAGE = "gatewatch_soc_custom_incidents_v1";
const POLICIES_STORAGE = "gatewatch_soc_policies_v1";

function formatClock(date: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function LoginDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { users, currentUser, activeRole, switchRole, switchUser } = useAuth();

  const handleSelectRole = (role: AppRole) => {
    switchRole(role);
    const target = users.find((u) => u.role === role);
    if (target) switchUser(target.id);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-3">
            <div className="flex h-10 shrink-0 items-center justify-center rounded-md border border-border/70 bg-white px-2 py-1 shadow-xs">
              <img
                src="/trustgrid-logo.png"
                alt="TrustGrid.ai"
                className="h-7 w-auto object-contain"
              />
            </div>
            <DialogTitle className="flex items-center gap-2 text-base font-semibold">
              <KeyRound className="size-4 text-primary" />
              Account Login &amp; Shift Sign-in
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            Select Administrator for full governance &amp; infrastructure access or Operator for
            live gate operations.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-border/70 bg-card p-3 shadow-xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Current Authenticated User
          </p>
          <div className="mt-2 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-full bg-primary/15 font-mono text-xs font-bold text-primary">
                {currentUser
                  ? currentUser.fullName
                      .split(" ")
                      .map((n) => n[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()
                  : "OP"}
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {currentUser?.fullName || "Operations"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {currentUser?.email || "operator@gatewatch.internal"}
                </p>
              </div>
            </div>
            <Badge variant="outline" className="font-mono text-[10px] uppercase">
              {activeRole === "admin" ? "ADMIN" : "OPERATOR"}
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
          <Button
            type="button"
            variant={activeRole === "admin" ? "default" : "outline"}
            onClick={() => handleSelectRole("admin")}
            className="h-auto justify-start p-3 text-left"
          >
            <div>
              <p className="text-xs font-semibold">Administrator</p>
              <p className="text-[10px] opacity-80">Full settings, cameras &amp; audit</p>
            </div>
          </Button>
          <Button
            type="button"
            variant={activeRole !== "admin" ? "default" : "outline"}
            onClick={() => handleSelectRole("security_operator")}
            className="h-auto justify-start p-3 text-left"
          >
            <div>
              <p className="text-xs font-semibold">Standard Operator</p>
              <p className="text-[10px] opacity-80">Live gates &amp; incident triage</p>
            </div>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function OperationsDashboardContent() {
  const {
    cameras,
    healthById,
    alerts,
    unreadAlertCount,
    syncMode,
    focusCameraInWall,
    acknowledgeAlert: ackCameraAlert,
    acknowledgeAllAlerts,
    registerUploadedVideo,
    addCamera,
  } = useCameraPlatform();

  const { detections: liveDetections, captureAndProcessFromDataUrl, failureLogs } = useANPR();

  const {
    visits,
    vehicles,
    blacklist,
    securityAlerts,
    barrierGates,
    auditLogs,
    recordMovementFromDetection,
    acknowledgeAlert: ackSecurityAlert,
    resolveAlert: resolveSecurityAlert,
  } = useRegistry();

  const { config } = useSettings();
  const { evidenceList, recordingCameraIds } = useVideoEvidence();
  const { users, currentUser, activeRole, switchRole, switchUser } = useAuth();

  const lastProcessedDetectionIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (liveDetections.length === 0) return;
    const latest = liveDetections[0];
    if (!latest || latest.id === lastProcessedDetectionIdRef.current) return;
    lastProcessedDetectionIdRef.current = latest.id;
    recordMovementFromDetection(latest);
  }, [liveDetections, recordMovementFromDetection]);

  const [isLightMode, setIsLightMode] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("gatewatch_theme") !== "dark";
  });

  useEffect(() => {
    if (isLightMode) {
      document.documentElement.classList.remove("dark");
      document.documentElement.classList.add("light");
    } else {
      document.documentElement.classList.remove("light");
      document.documentElement.classList.add("dark");
    }
  }, [isLightMode]);

  const toggleTheme = () => {
    const next = !isLightMode;
    setIsLightMode(next);
    localStorage.setItem("gatewatch_theme", next ? "light" : "dark");
  };

  // Primary 7-Tab SOC State
  const [activeTab, setActiveTab] = useState<SocPrimaryTab>("operations");
  const [searchTerm, setSearchTerm] = useState("");
  const [timelineVehicleFilter, setTimelineVehicleFilter] = useState("");
  const [clock, setClock] = useState(() => formatClock(new Date()));

  useEffect(() => {
    const timer = window.setInterval(() => setClock(formatClock(new Date())), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Slide-over / Modal States
  const [vehicleDetailState, setVehicleDetailState] = useState<{
    plateNumber: string;
    tab: VehicleDetailTabId;
  } | null>(null);
  const [selectedGateCameraId, setSelectedGateCameraId] = useState<string | null>(null);
  const [selectedDetection, setSelectedDetection] = useState<DetectionRecord | null>(null);
  const [utilitySheet, setUtilitySheet] = useState<UtilitySheetKind>(null);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isVideoDialogOpen, setIsVideoDialogOpen] = useState(false);
  const [isQuickAddCameraOpen, setIsQuickAddCameraOpen] = useState(false);
  const [editingCamera, setEditingCamera] = useState<CameraRecord | null>(null);
  const [inspectCameraId, setInspectCameraId] = useState<string | null>(null);
  const [assignZoneCameraId, setAssignZoneCameraId] = useState<string | null>(null);

  // Incident Workflow Persistence
  const [incidentOverrides, setIncidentOverrides] = useState<
    Record<string, IncidentWorkflowOverride>
  >(() => {
    if (typeof window === "undefined") return {};
    try {
      const raw = localStorage.getItem(INCIDENT_OVERRIDES_STORAGE);
      return raw ? (JSON.parse(raw) as Record<string, IncidentWorkflowOverride>) : {};
    } catch {
      return {};
    }
  });
  const [customIncidents, setCustomIncidents] = useState<EnterpriseIncidentRecord[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(CUSTOM_INCIDENTS_STORAGE);
      return raw ? (JSON.parse(raw) as EnterpriseIncidentRecord[]) : [];
    } catch {
      return [];
    }
  });

  // Governance Policies Persistence
  const [policies, setPolicies] = useState<GovernancePolicyRule[]>(() => {
    if (typeof window === "undefined") return DEFAULT_GOVERNANCE_POLICIES;
    try {
      const raw = localStorage.getItem(POLICIES_STORAGE);
      return raw ? (JSON.parse(raw) as GovernancePolicyRule[]) : DEFAULT_GOVERNANCE_POLICIES;
    } catch {
      return DEFAULT_GOVERNANCE_POLICIES;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(INCIDENT_OVERRIDES_STORAGE, JSON.stringify(incidentOverrides));
    } catch {
      // Ignore storage quota error
    }
  }, [incidentOverrides]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_INCIDENTS_STORAGE, JSON.stringify(customIncidents));
    } catch {
      // Ignore storage quota error
    }
  }, [customIncidents]);

  useEffect(() => {
    try {
      localStorage.setItem(POLICIES_STORAGE, JSON.stringify(policies));
    } catch {
      // Ignore storage quota error
    }
  }, [policies]);

  // Unified Analytical & Operational Derived State
  const socData = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const analytics = computeOperationalAnalyticsSync({
      timeRange: "today",
      customStart: todayIso,
      customEnd: todayIso,
      filters: { cameraId: "ALL", vehicleType: "ALL", timeWindowPreset: "all_day" },
      timezone: config.timezone || "Asia/Kolkata",
      localVisits: visits,
      localDetections: liveDetections,
      localVehicles: vehicles,
      localAlerts: securityAlerts,
      cameras,
      parkingCapacity: config.parkingCapacity,
      zoneCapacities: config.zoneCapacities,
    });
    const commandData = computeCommandCenterData({
      analytics,
      timeRange: "today",
      customStart: todayIso,
      customEnd: todayIso,
      filters: { cameraId: "ALL", vehicleType: "ALL", timeWindowPreset: "all_day" },
      timezone: config.timezone || "Asia/Kolkata",
      cameras,
      healthById,
      cameraAlerts: alerts,
      detections: liveDetections,
      visits,
      vehicles,
      blacklist,
      securityAlerts,
      barrierGates,
      auditLogs,
      failureLogs,
    });

    const vehicleRows = buildSocVehicleRows({
      detections: liveDetections,
      visits,
      vehicles,
      blacklist,
      securityAlerts,
      cameras,
      evidenceList,
    });

    const incidents = deriveEnterpriseIncidents({
      gates: commandData.gatePerformance.gates,
      cameras,
      healthById,
      cameraAlerts: alerts,
      detections: liveDetections,
      visits,
      vehicles,
      blacklist,
      securityAlerts,
      videoEvidence: evidenceList,
      barrierGates,
      overrides: incidentOverrides,
      customIncidents,
    });

    const incidentAnalytics = computeSocIncidentAnalytics(
      incidents,
      commandData.gatePerformance.gates,
      config.timezone || "Asia/Kolkata",
    );

    const videoAnalytics = computeSocVideoAnalytics({
      evidenceList,
      cameras,
      healthById,
      recordingCameraIds,
    });

    const timelineEvents = buildUnifiedSocTimeline({
      visits,
      detections: liveDetections,
      evidenceList,
      incidents,
      auditLogs,
    });

    return {
      analytics,
      commandData,
      vehicleRows,
      incidents,
      incidentAnalytics,
      videoAnalytics,
      timelineEvents,
    };
  }, [
    config.timezone,
    config.parkingCapacity,
    config.zoneCapacities,
    visits,
    liveDetections,
    vehicles,
    securityAlerts,
    cameras,
    healthById,
    alerts,
    blacklist,
    barrierGates,
    auditLogs,
    failureLogs,
    evidenceList,
    incidentOverrides,
    customIncidents,
    recordingCameraIds,
  ]);

  const cameraStats = useMemo(() => {
    let online = 0;
    for (const cam of cameras) {
      if (!cam.enabled) continue;
      const st = healthById[cam.id]?.status ?? cam.status;
      if (st === "ONLINE" || st === "LAGGING") online += 1;
    }
    return { online, total: cameras.length };
  }, [cameras, healthById]);

  const activeGateMetric = useMemo<CommandCenterGateMetric | null>(() => {
    if (!selectedGateCameraId) return null;
    return (
      socData.commandData.gatePerformance.gates.find(
        (g) => g.cameraId === selectedGateCameraId || g.gateId === selectedGateCameraId,
      ) ??
      socData.commandData.gatePerformance.gates[0] ??
      null
    );
  }, [selectedGateCameraId, socData.commandData.gatePerformance.gates]);

  const inspectCamera = useMemo(
    () => cameras.find((c) => c.id === inspectCameraId) ?? null,
    [cameras, inspectCameraId],
  );
  const assignZoneCamera = useMemo(
    () => cameras.find((c) => c.id === assignZoneCameraId) ?? null,
    [cameras, assignZoneCameraId],
  );

  function handleOpenVehicleDetail(plateNumber: string, tab: VehicleDetailTabId = "overview") {
    setVehicleDetailState({ plateNumber, tab });
  }

  function handleWatchCameraLive(camera: CameraRecord) {
    focusCameraInWall(camera.id);
    setUtilitySheet("camera-wall");
  }

  async function handleMountUploadedVideoAsCamera(
    file: File,
    metadata: { width: number; height: number; duration: number } | null,
  ) {
    const asset = registerUploadedVideo(file);
    const nextNum = cameras.length + 1;
    const resolution =
      metadata && metadata.width > 0 && metadata.height > 0
        ? `${metadata.width}x${metadata.height}`
        : "1920x1080";
    const created = await addCamera({
      cameraId: `CLIP-${String(nextNum).padStart(2, "0")}`,
      name: file.name.replace(/\.[^.]+$/, "").slice(0, 40) || `Test Clip ${nextNum}`,
      location: "Local test bench",
      zone: "Test Lab",
      ipAddress: "127.0.0.1",
      streamType: "uploaded_video",
      streamUrl: asset.url,
      uploadedVideoName: asset.name,
      resolution,
      fps: 30,
      direction: "Bidirectional",
      enabled: true,
      installationDate: new Date().toISOString().slice(0, 10),
      description: `Mounted from local video clip (${file.name}).`,
    });
    focusCameraInWall(created.id);
    setUtilitySheet("camera-wall");
  }

  function handleAssignIncident(id: string, assignee: string) {
    setIncidentOverrides((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        assignedUser: assignee,
        status: prev[id]?.status === "Resolved" ? "Resolved" : "In Progress",
      },
    }));
    toast.success(`Incident ${id} assigned to ${assignee}`);
  }

  function handleEscalateIncident(id: string) {
    setIncidentOverrides((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        severity: "Critical",
        status: "In Progress",
      },
    }));
    toast.warning(`Incident ${id} escalated to Critical priority`);
  }

  function handleResolveIncident(id: string, notes: string) {
    const now = new Date().toISOString();
    setIncidentOverrides((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        status: "Resolved",
        resolutionNotes: notes,
        resolvedAt: now,
      },
    }));
    const target = socData.incidents.find((i) => i.id === id);
    if (target?.sourceKind === "security_alert" && target.sourceId) {
      resolveSecurityAlert(target.sourceId, notes, currentUser?.fullName ?? "SOC Supervisor");
    } else if (target?.sourceKind === "camera_alert" && target.sourceId) {
      ackCameraAlert(target.sourceId);
    }
    toast.success(`Incident ${id} marked Resolved`);
  }

  function handleCreateCustomIncident(input: {
    classification: IncidentClassificationGroup;
    category: string;
    severity: IncidentSeverity;
    vehicleNumber: string;
    cameraId: string;
    description: string;
  }) {
    const cam = cameras.find((c) => c.cameraId === input.cameraId);
    const inc: EnterpriseIncidentRecord = {
      id: `INC-${Date.now().toString(36).toUpperCase()}`,
      classification: input.classification,
      category: input.category,
      severity: input.severity,
      vehicleNumber: input.vehicleNumber,
      gateId: input.cameraId,
      gateName: cam?.name ?? input.cameraId,
      cameraId: input.cameraId,
      cameraName: cam?.name ?? input.cameraId,
      location: cam?.location ?? "Perimeter Gate",
      zone: cam?.zone ?? "Main Zone",
      timestamp: new Date().toISOString(),
      assignedUser: currentUser?.fullName ?? "Officer Rajiv Sharma",
      status: "Open",
      title: `${input.category}: ${input.vehicleNumber}`,
      description: input.description,
      sourceKind: "custom",
    };
    setCustomIncidents((prev) => [inc, ...prev]);
    toast.success(`Created incident ${inc.id}`);
  }

  function handleTogglePolicy(id: string) {
    const today = new Date().toISOString().slice(0, 10);
    setPolicies((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              status: p.status === "Active" ? "Disabled" : "Active",
              lastUpdated: today,
            }
          : p,
      ),
    );
  }

  function handleAddPolicy(rule: Omit<GovernancePolicyRule, "id" | "lastUpdated">) {
    const created: GovernancePolicyRule = {
      ...rule,
      id: `POL-${Date.now().toString(36).toUpperCase()}`,
      lastUpdated: new Date().toISOString().slice(0, 10),
    };
    setPolicies((prev) => [created, ...prev]);
    toast.success(`Added policy ${created.name}`);
  }

  const openIncidentCount = socData.incidents.filter((i) => i.status !== "Resolved").length;

  return (
    <div id="overview" className="min-h-screen bg-background text-foreground">
      {/* Unified Sticky Enterprise SOC Top Bar + 7-Tab Primary Navigation */}
      <header className="sticky top-0 z-30 border-b border-border/80 bg-card/95 backdrop-blur-md">
        {/* Top Row: Brand, Search, Tools Drawer Trigger, Notifications, Theme & Role */}
        <div className="mx-auto flex h-14 max-w-[1680px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Open navigation"
              className="lg:hidden"
              onClick={() => setIsMobileDrawerOpen(true)}
            >
              <Menu className="size-4" aria-hidden="true" />
            </Button>

            <div className="flex items-center gap-2.5">
              <div className="flex h-8 shrink-0 items-center justify-center rounded-md border border-border/70 bg-white px-2 py-0.5 shadow-2xs">
                <img
                  src="/trustgrid-logo.png"
                  alt="TrustGrid.ai"
                  className="h-6 w-auto object-contain"
                />
              </div>
              <div className="hidden sm:block">
                <p className="font-mono text-xs font-bold tracking-wide text-foreground">
                  GATEWATCH SOC
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Vehicle Intelligence &amp; Video Platform
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative hidden w-56 md:block lg:w-64">
              <Input
                id="header-event-search"
                autoComplete="off"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search plate, gate, event..."
                aria-label="Search vehicle or gate events"
                className="h-8 bg-background text-xs"
              />
            </div>

            {/* Quick System & Hardware Slide-Over Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                  <Wrench className="size-3.5 text-primary" aria-hidden="true" />
                  <span className="hidden sm:inline">System &amp; Tools</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel className="text-[10px] uppercase text-muted-foreground">
                  Video &amp; Capture
                </DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setUtilitySheet("camera-wall")}>
                  <Camera className="mr-2 size-3.5 text-primary" />
                  Live Cameras Wall
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUtilitySheet("mobile-capture")}>
                  <Smartphone className="mr-2 size-3.5 text-cyan-500" />
                  Mobile Capture PWA
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUtilitySheet("recordings")}>
                  <Video className="mr-2 size-3.5" />
                  Recordings Vault
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsVideoDialogOpen(true)}>
                  <FileVideo2 className="mr-2 size-3.5" />
                  Analyze Video Clip
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-[10px] uppercase text-muted-foreground">
                  Infrastructure &amp; Admin
                </DropdownMenuLabel>
                <DropdownMenuItem onClick={() => setUtilitySheet("camera-management")}>
                  <SlidersHorizontal className="mr-2 size-3.5" />
                  Camera Management
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUtilitySheet("camera-health")}>
                  <Gauge className="mr-2 size-3.5" />
                  Camera Health
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUtilitySheet("barrier-gates")}>
                  <DoorOpen className="mr-2 size-3.5" />
                  Barrier Gates
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUtilitySheet("vehicle-registry")}>
                  <Car className="mr-2 size-3.5" />
                  Vehicle Registry
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUtilitySheet("blacklist")}>
                  <ShieldAlert className="mr-2 size-3.5 text-rose-500" />
                  Blacklist Watchlist
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUtilitySheet("security-audit")}>
                  <FileCheck className="mr-2 size-3.5" />
                  Security Audit Ledger
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUtilitySheet("cctv-playback")}>
                  <Film className="mr-2 size-3.5" />
                  CCTV Playback
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setUtilitySheet("gateway-settings")}>
                  <Server className="mr-2 size-3.5" />
                  Gateway &amp; Google Sheets
                </DropdownMenuItem>
                {activeRole === "admin" && (
                  <>
                    <DropdownMenuItem onClick={() => setUtilitySheet("pipeline-controls")}>
                      <Cpu className="mr-2 size-3.5" />
                      AI Pipeline &amp; OCR
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setUtilitySheet("user-management")}>
                      <Users className="mr-2 size-3.5" />
                      User Management
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setUtilitySheet("system-settings")}>
                      <Settings className="mr-2 size-3.5" />
                      System Configuration
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Notifications Popover */}
            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Notifications"
                aria-expanded={isNotificationsOpen}
                onClick={() => setIsNotificationsOpen((o) => !o)}
                className="relative size-8"
              >
                <Bell className="size-4" aria-hidden="true" />
                {unreadAlertCount > 0 && (
                  <span
                    data-testid="unread-alert-badge"
                    className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-rose-500 font-mono text-[9px] font-bold text-white"
                  >
                    {unreadAlertCount > 9 ? "9+" : unreadAlertCount}
                  </span>
                )}
              </Button>
              {isNotificationsOpen && (
                <div className="absolute right-0 top-10 z-40 w-80 rounded-lg border border-border bg-popover p-3 shadow-xl">
                  <div className="flex items-center justify-between border-b border-border/70 pb-2">
                    <p className="text-xs font-semibold text-foreground">
                      Camera Health Notices ({unreadAlertCount})
                    </p>
                    <div className="flex items-center gap-1">
                      {unreadAlertCount > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-1.5 text-[10px]"
                          onClick={acknowledgeAllAlerts}
                        >
                          <CheckCheck className="mr-1 size-3" />
                          Ack all
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-6"
                        aria-label="Close notices"
                        onClick={() => setIsNotificationsOpen(false)}
                      >
                        <X className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-2 max-h-60 space-y-1.5 overflow-y-auto">
                    {alerts.length === 0 ? (
                      <p className="py-4 text-center text-[11px] text-muted-foreground">
                        All cameras nominal.
                      </p>
                    ) : (
                      alerts.slice(0, 6).map((alert) => (
                        <div
                          key={alert.id}
                          className="flex items-start justify-between gap-2 rounded-md border border-border/60 p-2 text-[11px]"
                        >
                          <div>
                            <p className="text-foreground">{alert.message}</p>
                            <p className="font-mono text-[9px] text-muted-foreground">
                              {formatRelativeHeartbeat(alert.createdAt)} · {alert.zone}
                            </p>
                          </div>
                          {!alert.acknowledged && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-5 px-1.5 text-[9px]"
                              onClick={() => ackCameraAlert(alert.id)}
                            >
                              Ack
                            </Button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                  <div className="mt-2 border-t border-border/70 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 w-full text-[11px]"
                      onClick={() => {
                        setIsNotificationsOpen(false);
                        setUtilitySheet("camera-health");
                      }}
                    >
                      Open Health Console
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Theme Toggle (Clean Enterprise Light Mode Default) */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={isLightMode ? "Switch to Dark Mode" : "Switch to Light Mode"}
              className="size-8"
            >
              {isLightMode ? (
                <Moon className="size-4 text-indigo-500" aria-hidden="true" />
              ) : (
                <Sun className="size-4 text-amber-400" aria-hidden="true" />
              )}
            </Button>

            {/* Role Pill + Sign In */}
            <div className="hidden items-center gap-1 rounded-md border border-border/80 bg-background p-0.5 sm:flex">
              {(
                [
                  { id: "admin", label: "Admin" },
                  { id: "security_supervisor", label: "Supervisor" },
                  { id: "security_operator", label: "Operator" },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    switchRole(r.id);
                    const target = users.find((u) => u.role === r.id);
                    if (target) switchUser(target.id);
                  }}
                  className={`rounded px-2 py-0.5 font-mono text-[10px] transition-colors ${
                    activeRole === r.id
                      ? "bg-primary text-primary-foreground font-semibold"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => setIsLoginModalOpen(true)}
            >
              <KeyRound className="size-3.5 text-primary" aria-hidden="true" />
              <span className="hidden md:inline">Sign In</span>
            </Button>
          </div>
        </div>

        {/* Second Header Strip: ONLY 7 Top-Level SOC Navigation Tabs */}
        <div className="border-t border-border/60 bg-background/80">
          <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <nav
              role="tablist"
              aria-label="Primary SOC Navigation"
              className="flex items-center gap-1 overflow-x-auto py-1.5"
            >
              {SOC_PRIMARY_TABS.map((tab) => {
                const Icon = TAB_ICONS[tab.id];
                const isActive = activeTab === tab.id;
                const badge =
                  tab.id === "incidents" && openIncidentCount > 0 ? openIncidentCount : null;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-all ${
                      isActive
                        ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                    {badge !== null && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                          isActive
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                        }`}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="hidden items-center gap-3 font-mono text-[10px] text-muted-foreground xl:flex">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="size-3.5 text-emerald-500" aria-hidden="true" />
                {syncMode === "apps_script" ? "Apps Script Sync" : "Live SOC"}
              </span>
              <span>{clock} IST</span>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {isMobileDrawerOpen && (
        <>
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 z-40 bg-background/75 backdrop-blur-xs lg:hidden"
            onClick={() => setIsMobileDrawerOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-border bg-card p-4 lg:hidden overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <span className="font-mono text-xs font-bold">GATEWATCH SOC</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => setIsMobileDrawerOpen(false)}
              >
                <X className="size-4" />
              </Button>
            </div>
            <div className="mt-3 space-y-1">
              <p className="px-2 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                Workspaces
              </p>
              {SOC_PRIMARY_TABS.map((t) => (
                <Button
                  key={t.id}
                  type="button"
                  variant={activeTab === t.id ? "default" : "ghost"}
                  size="sm"
                  className="w-full justify-start text-xs"
                  onClick={() => {
                    setActiveTab(t.id);
                    setIsMobileDrawerOpen(false);
                  }}
                >
                  {t.label}
                </Button>
              ))}
            </div>
            <div className="mt-4 space-y-1 border-t border-border/70 pt-3">
              <p className="px-2 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                System &amp; Tools
              </p>
              {(
                [
                  ["camera-wall", "Live Camera Wall"],
                  ["mobile-capture", "Mobile Capture PWA"],
                  ["recordings", "Recordings Vault"],
                  ["camera-management", "Camera Management"],
                  ["camera-health", "Camera Health"],
                  ["barrier-gates", "Barrier Gates"],
                  ["vehicle-registry", "Vehicle Registry"],
                  ["blacklist", "Blacklist Watchlist"],
                  ["gateway-settings", "Gateway & Apps Script"],
                ] as const
              ).map(([kind, label]) => (
                <Button
                  key={kind}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start text-xs"
                  onClick={() => {
                    setUtilitySheet(kind);
                    setIsMobileDrawerOpen(false);
                  }}
                >
                  {label}
                </Button>
              ))}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start text-xs"
                onClick={() => {
                  setIsVideoDialogOpen(true);
                  setIsMobileDrawerOpen(false);
                }}
              >
                Analyze Video Clip
              </Button>
            </div>
          </aside>
        </>
      )}

      {/* Main Content Workspace — ONLY ONE TAB VISIBLE AT A TIME */}
      <main className="mx-auto max-w-[1680px] px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-12">
        {activeTab === "operations" && (
          <SocOperationsTab
            vehicleRows={socData.vehicleRows}
            gateMetrics={socData.commandData.gatePerformance.gates}
            rightPanelData={socData.commandData.rightPanel}
            incidents={socData.incidents}
            onlineCameras={cameraStats.online}
            totalCameras={cameraStats.total}
            searchTerm={searchTerm}
            onSelectVehicle={(plate) => handleOpenVehicleDetail(plate, "overview")}
            onSelectGate={(gate) => setSelectedGateCameraId(gate.cameraId)}
            onOpenCameraWall={() => setUtilitySheet("camera-wall")}
            onOpenIncidentsTab={() => setActiveTab("incidents")}
            onOpenBarrierSheet={() => setUtilitySheet("barrier-gates")}
          />
        )}

        {activeTab === "vehicles" && (
          <SocVehiclesTab
            vehicleRows={socData.vehicleRows}
            searchTerm={searchTerm}
            onSearchTermChange={setSearchTerm}
            onSelectVehicle={(plate) => handleOpenVehicleDetail(plate, "overview")}
            onOpenRegistryDrawer={() => setUtilitySheet("vehicle-registry")}
            onOpenBlacklistDrawer={() => setUtilitySheet("blacklist")}
          />
        )}

        {activeTab === "incidents" && (
          <SocIncidentsTab
            incidents={socData.incidents}
            onAssignIncident={handleAssignIncident}
            onEscalateIncident={handleEscalateIncident}
            onResolveIncident={handleResolveIncident}
            onCreateCustomIncident={handleCreateCustomIncident}
            onSelectVehicle={(plate, tab) => handleOpenVehicleDetail(plate, tab ?? "overview")}
            onSelectGateCamera={(camId) => setSelectedGateCameraId(camId)}
            onOpenTimelineForVehicle={(plate) => {
              setTimelineVehicleFilter(
                plate === "SITE-WIDE" || plate === "BARRIER-CTRL" ? "" : plate,
              );
              setActiveTab("timeline");
            }}
          />
        )}

        {activeTab === "analytics" && (
          <SocAnalyticsTab
            analytics={socData.analytics}
            commandData={socData.commandData}
            incidentAnalytics={socData.incidentAnalytics}
            videoAnalytics={socData.videoAnalytics}
          />
        )}

        {activeTab === "timeline" && (
          <SocTimelineTab
            events={socData.timelineEvents}
            initialVehicleFilter={timelineVehicleFilter}
            onSelectVehicle={(plate) => handleOpenVehicleDetail(plate, "overview")}
            onSelectGateCamera={(camId) => setSelectedGateCameraId(camId)}
          />
        )}

        {activeTab === "rules" && (
          <SocRulesTab
            policies={policies}
            onTogglePolicy={handleTogglePolicy}
            onAddPolicy={handleAddPolicy}
          />
        )}

        {activeTab === "reports" && (
          <SocReportsTab
            incidents={socData.incidents}
            gateMetrics={socData.commandData.gatePerformance.gates}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-border/80 bg-card/95 px-1 py-1.5 backdrop-blur-md lg:hidden"
      >
        {(
          [
            { id: "operations", label: "Ops" },
            { id: "vehicles", label: "Vehicles" },
            { id: "incidents", label: "Incidents" },
            { id: "analytics", label: "Analytics" },
            { id: "timeline", label: "Timeline" },
          ] as const
        ).map((navItem) => {
          const Icon = TAB_ICONS[navItem.id];
          const active = activeTab === navItem.id;
          return (
            <button
              key={navItem.id}
              type="button"
              onClick={() => setActiveTab(navItem.id)}
              className={`flex min-h-[42px] min-w-[54px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium ${
                active ? "bg-primary/12 text-primary font-semibold" : "text-muted-foreground"
              }`}
            >
              <Icon className="size-4" aria-hidden="true" />
              <span>{navItem.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Focused Slide-Over Sheet for Infrastructure & Field Tools */}
      <Sheet open={Boolean(utilitySheet)} onOpenChange={(o) => !o && setUtilitySheet(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto p-6 sm:max-w-3xl lg:max-w-5xl">
          {utilitySheet && (
            <>
              <SheetHeader className="mb-4 border-b border-border/70 pb-3 pr-8">
                <SheetTitle>{UTILITY_TITLES[utilitySheet]}</SheetTitle>
                <SheetDescription className="text-xs">
                  Enterprise utility console · Closes cleanly without leaving your active workspace
                </SheetDescription>
              </SheetHeader>

              {utilitySheet === "camera-wall" && (
                <MultiCameraWall
                  clock={clock}
                  onAddCamera={() => {
                    setEditingCamera(null);
                    setIsQuickAddCameraOpen(true);
                  }}
                  onInspectCamera={(cam) => setInspectCameraId(cam.id)}
                  onSelectGate={(cam) => setSelectedGateCameraId(cam.cameraId)}
                  onOpenMobileCapture={() => setUtilitySheet("mobile-capture")}
                />
              )}
              {utilitySheet === "mobile-capture" && (
                <MobileCapturePWA
                  onSelectVehicle={(plate) => handleOpenVehicleDetail(plate, "videos")}
                />
              )}
              {utilitySheet === "recordings" && (
                <RecordingsLibraryPanel
                  onSelectVehicle={(plate, tab) => handleOpenVehicleDetail(plate, tab ?? "videos")}
                  onSelectGateCamera={(camId) => setSelectedGateCameraId(camId)}
                />
              )}
              {utilitySheet === "camera-management" && (
                <CameraManagementPanel onWatchCameraLive={handleWatchCameraLive} />
              )}
              {utilitySheet === "camera-health" && (
                <CameraHealthPanel onFocusCamera={handleWatchCameraLive} />
              )}
              {utilitySheet === "barrier-gates" && <BarrierGatePanel />}
              {utilitySheet === "vehicle-registry" && (
                <VehicleRegistryPanel
                  onSelectVehicle={(plate) => handleOpenVehicleDetail(plate, "overview")}
                />
              )}
              {utilitySheet === "blacklist" && <BlacklistPanel />}
              {utilitySheet === "security-audit" && <SecurityAuditPanel />}
              {utilitySheet === "cctv-playback" && <CCTVPlaybackPanel />}
              {utilitySheet === "pipeline-controls" && <ANPRPipelineControls />}
              {utilitySheet === "gateway-settings" && <GatewaySettingsPanel />}
              {utilitySheet === "user-management" && <UserManagementPanel />}
              {utilitySheet === "system-settings" && <SystemSettingsPanel />}
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Slide-Over 7-Tab Vehicle Details Dossier */}
      <VehicleDetailDrawer
        plateNumber={vehicleDetailState?.plateNumber ?? null}
        initialTab={vehicleDetailState?.tab ?? "overview"}
        open={Boolean(vehicleDetailState)}
        onOpenChange={(open) => {
          if (!open) setVehicleDetailState(null);
        }}
        incidents={socData.incidents}
        onSelectGateCamera={(camId) => {
          setVehicleDetailState(null);
          setSelectedGateCameraId(camId);
        }}
        onSelectIncident={() => {
          setVehicleDetailState(null);
          setActiveTab("incidents");
        }}
      />

      {/* Interactive Gate Detail Modal */}
      <GateDetailDrawer
        gateMetric={activeGateMetric}
        open={Boolean(selectedGateCameraId && activeGateMetric)}
        onOpenChange={(open) => {
          if (!open) setSelectedGateCameraId(null);
        }}
        onSelectVehicle={(plate) => {
          setSelectedGateCameraId(null);
          handleOpenVehicleDetail(plate, "overview");
        }}
      />

      <VideoAnalysisDialog
        open={isVideoDialogOpen}
        onOpenChange={setIsVideoDialogOpen}
        onMountAsCamera={handleMountUploadedVideoAsCamera}
        onRunAnprOnVideo={async (_file, frames) => {
          for (const f of frames) {
            const camId = cameras[0]?.id ?? "CAM-01";
            await captureAndProcessFromDataUrl(camId, f.imageUrl, true);
          }
          setActiveTab("operations");
        }}
      />

      <CameraFormDialog
        open={isQuickAddCameraOpen}
        onOpenChange={setIsQuickAddCameraOpen}
        editingCamera={editingCamera}
      />

      <CameraDetailsDialog
        camera={inspectCamera}
        open={Boolean(inspectCamera)}
        onOpenChange={(open) => {
          if (!open) setInspectCameraId(null);
        }}
        onEdit={(cam) => {
          setEditingCamera(cam);
          setIsQuickAddCameraOpen(true);
        }}
        onAssignZone={(cam) => setAssignZoneCameraId(cam.id)}
        onWatchLive={handleWatchCameraLive}
      />

      <AssignZoneDialog
        camera={assignZoneCamera}
        open={Boolean(assignZoneCamera)}
        onOpenChange={(open) => {
          if (!open) setAssignZoneCameraId(null);
        }}
      />

      {selectedDetection && (
        <DetectionDetailsModal
          detection={selectedDetection}
          open={Boolean(selectedDetection)}
          onOpenChange={(open) => {
            if (!open) setSelectedDetection(null);
          }}
        />
      )}

      <LoginDialog open={isLoginModalOpen} onOpenChange={setIsLoginModalOpen} />
      <SecurityAlertModal />
    </div>
  );
}

export function OperationsDashboard() {
  return (
    <PlatformProviders>
      <OperationsDashboardContent />
    </PlatformProviders>
  );
}
