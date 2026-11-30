import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BellRing,
  Camera,
  Car,
  CheckCheck,
  ChevronDown,
  Clock3,
  Cpu,
  FileCheck,
  FileSpreadsheet,
  FileVideo2,
  Film,
  Gauge,
  History,
  KeyRound,
  LayoutDashboard,
  Menu,
  Moon,
  MoreHorizontal,
  ParkingCircle,
  Plus,
  Radio,
  RefreshCw,
  ScanLine,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Upload,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  DownloadCloud,
  Lock,
  LogOut,
  Settings,
  Shield,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ANPRProvider, useANPR } from "@/lib/anpr/anpr-context";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import { AuthProvider, useAuth } from "@/lib/anpr/auth-context";
import { type AppRole, ROLE_DEFINITIONS } from "@/lib/anpr/auth-types";
import { CameraPlatformProvider, useCameraPlatform } from "@/lib/anpr/camera-context";
import { formatRelativeHeartbeat } from "@/lib/anpr/camera-health-engine";
import { NotificationProvider, useNotifications } from "@/lib/anpr/notification-context";
import {
  promptPwaInstall,
  registerServiceWorker,
  subscribeToPwaStatus,
  type PwaStatus,
} from "@/lib/anpr/pwa-service";
import { RegistryProvider, useRegistry } from "@/lib/anpr/registry-context";
import { SettingsProvider, useSettings } from "@/lib/anpr/settings-context";
import type { CameraRecord } from "@/lib/anpr/types";
import { AnalyticsDashboardPanel } from "./analytics-dashboard-panel";
import { ANPRPipelineControls } from "./anpr-pipeline-controls";
import { AssignZoneDialog } from "./assign-zone-dialog";
import { BarrierGatePanel } from "./barrier-gate-panel";
import { BlacklistPanel } from "./blacklist-panel";
import { CameraDetailsDialog } from "./camera-details-dialog";
import { CameraFormDialog } from "./camera-form-dialog";
import { CameraHealthPanel } from "./camera-health-panel";
import { CameraManagementPanel } from "./camera-management-panel";
import { CameraStatusBadge } from "./camera-status-badge";
import { CCTVPlaybackPanel } from "./cctv-playback-panel";
import { CurrentlyParkedDashboard } from "./currently-parked-dashboard";
import { DetectionDetailsModal } from "./detection-details-modal";
import { GatewaySettingsPanel } from "./gateway-settings-panel";
import { LiveDetectionFeed } from "./live-detection-feed";
import { MultiCameraWall } from "./multi-camera-wall";
import { NotificationCenterPanel } from "./notification-center-panel";
import { ReportsPanel } from "./reports-panel";
import { SecurityAlertModal } from "./security-alert-modal";
import { SecurityAuditPanel } from "./security-audit-panel";
import { SystemSettingsPanel } from "./system-settings-panel";
import { UserManagementPanel } from "./user-management-panel";
import { VehicleMovementHistory } from "./vehicle-movement-history";
import { VehicleRegistryPanel } from "./vehicle-registry-panel";
import { VideoAnalysisDialog } from "./video-analysis-dialog";

type Detection = {
  id: string;
  plate: string;
  vehicle: string;
  camera: string;
  location: string;
  time: string;
  confidence: number;
  registered: boolean;
};

type DashboardSection =
  | "overview"
  | "camera-wall"
  | "camera-management"
  | "camera-health"
  | "live-detections"
  | "currently-parked"
  | "movement-history"
  | "vehicle-registry"
  | "blacklist"
  | "barrier-gates"
  | "security-audit"
  | "analytics"
  | "cctv-playback"
  | "reports"
  | "notifications"
  | "pipeline-controls"
  | "gateway-settings"
  | "user-management"
  | "system-settings";

const detections: Detection[] = [
  {
    id: "evt-1",
    plate: "TN 09 CK 1482",
    vehicle: "Sedan",
    camera: "North entrance",
    location: "Building A",
    time: "12:42:18",
    confidence: 98,
    registered: true,
  },
  {
    id: "evt-2",
    plate: "KA 03 MN 9091",
    vehicle: "SUV",
    camera: "Parking level 2",
    location: "East wing",
    time: "12:41:52",
    confidence: 94,
    registered: true,
  },
  {
    id: "evt-3",
    plate: "MH 12 QX 6077",
    vehicle: "Hatchback",
    camera: "West gate",
    location: "Residential block",
    time: "12:40:09",
    confidence: 81,
    registered: false,
  },
  {
    id: "evt-4",
    plate: "KL 07 BP 2214",
    vehicle: "Motorcycle",
    camera: "North entrance",
    location: "Building A",
    time: "12:38:44",
    confidence: 97,
    registered: true,
  },
];

const movementBars = [
  { hour: "07", value: 28 },
  { hour: "08", value: 46 },
  { hour: "09", value: 75 },
  { hour: "10", value: 54 },
  { hour: "11", value: 66 },
  { hour: "12", value: 90 },
  { hour: "13", value: 61 },
  { hour: "14", value: 48 },
  { hour: "15", value: 72 },
  { hour: "16", value: 38 },
  { hour: "17", value: 56 },
  { hour: "18", value: 24 },
];

const SECTION_LABELS: Record<DashboardSection, string> = {
  overview: "Overview",
  "camera-wall": "Camera wall",
  "camera-management": "Camera management",
  "camera-health": "Camera health",
  "live-detections": "Live ANPR Feed",
  "currently-parked": "Currently Parked",
  "movement-history": "Movement History",
  "vehicle-registry": "Vehicle Registry",
  blacklist: "Blacklist & Threat BOLO",
  "barrier-gates": "Barrier Gate Systems",
  "security-audit": "Security Audit Trail",
  analytics: "Operational Analytics",
  "cctv-playback": "CCTV Historical Playback",
  reports: "Operational Reports",
  notifications: "Notification Center",
  "pipeline-controls": "AI Pipeline & OCR",
  "gateway-settings": "Gateway & backend",
  "user-management": "User Management & RBAC",
  "system-settings": "System Configuration",
};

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
          <DialogTitle className="flex items-center gap-2 text-base font-semibold">
            <KeyRound className="size-4 text-primary" />
            Account Login & Shift Sign-in
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Sign in with your designated account. Select Administrator for system management or Standard User for frontline gate operations.
          </DialogDescription>
        </DialogHeader>

        {/* Current User Card */}
        <div className="rounded-lg border border-border/70 bg-card p-3 shadow-xs">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Current Authenticated User
          </p>
          <div className="mt-2 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex size-9 items-center justify-center rounded-full font-mono text-xs font-bold ${
                  activeRole === "admin"
                    ? "bg-purple-500/20 text-purple-400"
                    : "bg-emerald-500/20 text-emerald-400"
                }`}
              >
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
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                activeRole === "admin"
                  ? "bg-purple-600/20 text-purple-400 border border-purple-500/30"
                  : "bg-emerald-600/20 text-emerald-400 border border-emerald-500/30"
              }`}
            >
              {activeRole === "admin" ? "ADMIN" : "USER"}
            </span>
          </div>
        </div>

        {/* Select Account / Role */}
        <div className="space-y-2 pt-2">
          <p className="text-xs font-semibold text-foreground">Select Role Identity</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => handleSelectRole("admin")}
              className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-all ${
                activeRole === "admin"
                  ? "border-purple-500 bg-purple-500/10 shadow-xs"
                  : "border-border/70 bg-card hover:border-purple-500/50 hover:bg-muted/40"
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-semibold text-xs text-purple-400">👑 Administrator</span>
                {activeRole === "admin" && (
                  <span className="size-1.5 rounded-full bg-purple-400" />
                )}
              </div>
              <p className="text-[11px] text-foreground font-medium">Chief Commander Davis</p>
              <p className="text-[10px] text-muted-foreground">Full settings, cameras & audit</p>
            </button>

            <button
              type="button"
              onClick={() => handleSelectRole("security_operator")}
              className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-all ${
                activeRole !== "admin"
                  ? "border-emerald-500 bg-emerald-500/10 shadow-xs"
                  : "border-border/70 bg-card hover:border-emerald-500/50 hover:bg-muted/40"
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-semibold text-xs text-emerald-400">👤 Standard User</span>
                {activeRole !== "admin" && (
                  <span className="size-1.5 rounded-full bg-emerald-400" />
                )}
              </div>
              <p className="text-[11px] text-foreground font-medium">Officer Rajiv Sharma</p>
              <p className="text-[10px] text-muted-foreground">Live gates, CCTV & parking</p>
            </button>
          </div>
        </div>

        {/* Directory Accounts List */}
        <div className="space-y-1.5 pt-2 border-t border-border/70">
          <p className="text-[11px] font-semibold text-muted-foreground">All Registered Personnel</p>
          <div className="max-h-32 space-y-1 overflow-y-auto">
            {users.map((u) => {
              const isCurrent = currentUser?.id === u.id;
              return (
                <div
                  key={u.id}
                  onClick={() => {
                    switchUser(u.id);
                    switchRole(u.role);
                    onOpenChange(false);
                  }}
                  className={`flex items-center justify-between p-2 rounded-md cursor-pointer text-xs transition-colors ${
                    isCurrent ? "bg-primary/10 border border-primary/30" : "hover:bg-muted/50"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-muted-foreground">{u.badgeNumber}</span>
                    <span className="font-medium text-foreground">{u.fullName}</span>
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground uppercase">{u.role === "admin" ? "Admin" : "User"}</span>
                </div>
              );
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SidebarContent({
  activeSection,
  cameraCount,
  offlineCount,
  liveDetectionCount = 0,
  unreviewedCount = 0,
  currentlyParkedCount = 0,
  overstayCount = 0,
  blacklistCriticalCount = 0,
  unreadNotificationCount = 0,
  syncMode,
  onSelect,
  onOpenLoginModal,
}: {
  activeSection: DashboardSection;
  cameraCount: number;
  offlineCount: number;
  liveDetectionCount?: number;
  unreviewedCount?: number;
  currentlyParkedCount?: number;
  overstayCount?: number;
  blacklistCriticalCount?: number;
  unreadNotificationCount?: number;
  syncMode: string;
  onSelect: (section: string) => void;
  onOpenLoginModal?: () => void;
}) {
  const { currentUser, activeRole } = useAuth();
  const navCategories = [
    {
      title: "LIVE OPERATIONS",
      headerColor: "text-emerald-500 dark:text-emerald-400",
      indicatorColor: "bg-emerald-500",
      iconColor: "text-emerald-500 dark:text-emerald-400",
      items: [
        { id: "overview", label: "Overview", hint: "Main dashboard metrics", icon: LayoutDashboard },
        {
          id: "camera-wall",
          label: "Camera wall",
          hint: "Live CCTV monitoring",
          icon: Camera,
          badge: String(cameraCount).padStart(2, "0"),
        },
        {
          id: "live-detections",
          label: "ANPR detections",
          hint: "Live optical plate feed",
          icon: ScanLine,
          badge: liveDetectionCount > 0 ? String(liveDetectionCount).padStart(2, "0") : undefined,
          warningBadge: unreviewedCount > 0 ? `${unreviewedCount} review` : undefined,
        },
        {
          id: "currently-parked",
          label: "Currently parked",
          hint: "Active cars inside with timers",
          icon: ParkingCircle,
          badge: currentlyParkedCount > 0 ? String(currentlyParkedCount).padStart(2, "0") : undefined,
          warningBadge: overstayCount > 0 ? `${overstayCount} overstay` : undefined,
        },
        {
          id: "barrier-gates",
          label: "Barrier gates",
          hint: "Gate status & emergency open",
          icon: KeyRound,
        },
      ],
    },
    {
      title: "SECURITY & REGISTRY",
      headerColor: "text-rose-500 dark:text-rose-400",
      indicatorColor: "bg-rose-500",
      iconColor: "text-rose-500 dark:text-rose-400",
      items: [
        {
          id: "vehicle-registry",
          label: "Vehicle registry",
          hint: "Residents, employees, visitors",
          icon: Car,
        },
        {
          id: "movement-history",
          label: "Movement history",
          hint: "Past check-ins and check-outs",
          icon: History,
        },
        {
          id: "blacklist",
          label: "Blacklist & BOLO",
          hint: "Stolen / unauthorized threats",
          icon: ShieldAlert,
          warningBadge: blacklistCriticalCount > 0 ? `${blacklistCriticalCount} alert` : undefined,
        },
        {
          id: "security-audit",
          label: "Security audit",
          hint: "Who opened which gate when",
          icon: FileCheck,
        },
        {
          id: "notifications",
          label: "Notification center",
          hint: "Urgent alarms & camera warnings",
          icon: BellRing,
          warningBadge: unreadNotificationCount > 0 ? `${unreadNotificationCount} unread` : undefined,
        },
      ],
    },
    {
      title: "ANALYTICS & REPORTS",
      headerColor: "text-indigo-500 dark:text-indigo-400",
      indicatorColor: "bg-indigo-500",
      iconColor: "text-indigo-500 dark:text-indigo-400",
      items: [
        {
          id: "analytics",
          label: "Operational analytics",
          hint: "Peak traffic hours, busy days",
          icon: BarChart3,
        },
        {
          id: "cctv-playback",
          label: "CCTV playback",
          hint: "Rewind footage to any event",
          icon: Film,
        },
        {
          id: "reports",
          label: "Operational reports",
          hint: "Daily & weekly summary sheets",
          icon: FileSpreadsheet,
        },
      ],
    },
    {
      title: "SYSTEM & INFRASTRUCTURE",
      headerColor: "text-amber-500 dark:text-amber-400",
      indicatorColor: "bg-amber-500",
      iconColor: "text-amber-500 dark:text-amber-400",
      items: [
        {
          id: "camera-management",
          label: "Camera management",
          hint: "Add, edit, or delete cameras",
          icon: SlidersHorizontal,
        },
        {
          id: "camera-health",
          label: "Camera health",
          hint: "FPS, latency, connection status",
          icon: Gauge,
          warningBadge: offlineCount > 0 ? String(offlineCount) : undefined,
        },
        {
          id: "user-management",
          label: "User management",
          hint: "Assign Admin, Supervisor, Operator roles",
          icon: Users,
        },
        {
          id: "system-settings",
          label: "System settings",
          hint: "Settings & Google Sheets URL",
          icon: Settings,
        },
        { id: "pipeline-controls", label: "AI pipeline & OCR", hint: "AI model & OCR parameters", icon: Cpu },
        { id: "gateway-settings", label: "Gateway & backend", hint: "MediaMTX & RTSP streaming", icon: Server },
        { id: "video-review", label: "Video review", hint: "Analyze test video clips", icon: FileVideo2 },
      ],
    },
  ];

  return (
    <>
      <div className="flex items-center gap-3 px-5 py-4 border-b border-border/70">
        <div className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs">
          <ScanLine className="size-5" aria-hidden="true" />
        </div>
        <div>
          <p className="font-mono text-sm font-semibold tracking-normal text-foreground">
            GATEWATCH
          </p>
          <p className="text-[10px] font-medium uppercase text-muted-foreground">
            Vehicle Intelligence
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {navCategories
          .filter((cat) => activeRole === "admin" || cat.title !== "SYSTEM & INFRASTRUCTURE")
          .map((cat) => (
          <div key={cat.title} className="space-y-1">
            <p className={`px-2 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${cat.headerColor}`}>
              <span className={`size-1.5 rounded-full ${cat.indicatorColor}`} />
              <span>{cat.title}</span>
            </p>
            <nav className="space-y-0.5" aria-label={cat.title}>
              {cat.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <Button
                    key={item.id}
                    type="button"
                    variant="ghost"
                    onClick={() => onSelect(item.id)}
                    className={`h-auto min-h-[38px] w-full justify-start items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      isActive
                        ? "bg-primary/15 text-primary font-semibold shadow-xs"
                        : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    }`}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <Icon className={`size-4 shrink-0 ${isActive ? "text-primary" : cat.iconColor}`} aria-hidden="true" />
                    <div className="flex flex-col min-w-0 text-left">
                      <span className="truncate text-xs leading-tight font-medium">{item.label}</span>
                      {item.hint && (
                        <span className="truncate text-[10px] text-muted-foreground/60 leading-tight font-normal">
                          {item.hint}
                        </span>
                      )}
                    </div>
                    {item.badge && (
                      <span className="ml-auto font-mono text-[9px] text-muted-foreground shrink-0">
                        {item.badge}
                      </span>
                    )}
                    {item.warningBadge && (
                      <span className="ml-auto rounded-sm bg-ops-warning/15 px-1 py-0.5 font-mono text-[9px] font-semibold text-ops-warning shrink-0">
                        {item.warningBadge}
                      </span>
                    )}
                  </Button>
                );
              })}
            </nav>
          </div>
        ))}
      </div>

      <div className="mt-auto p-4">
        <div className="rounded-md border border-border/80 bg-ops-panel p-3">
          <div className="flex items-center gap-2">
            <span
              className={`size-2 rounded-full ${
                syncMode === "apps_script" ? "bg-ops-positive" : "bg-primary"
              }`}
            />
            <span className="text-xs font-medium text-foreground">
              {syncMode === "apps_script" ? "Google Sheets Live" : "Live Operations Active"}
            </span>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
            HLS, WebRTC & MediaMTX streaming active. Google Sheets database synchronized.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenLoginModal?.()}
          className="mt-3 flex w-full items-center justify-between border-t border-border/70 p-2 text-left hover:bg-muted/40 rounded-md transition-colors group cursor-pointer"
          title="Click to Switch User / Log in"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className={`flex size-8 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
              activeRole === "admin" ? "bg-purple-600/20 text-purple-400" : "bg-emerald-600/20 text-emerald-400"
            }`}>
              {currentUser
                ? currentUser.fullName
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()
                : "OP"}
            </div>
            <div className="min-w-0 truncate">
              <p className="truncate text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                {currentUser?.fullName || "Operations"}
              </p>
              <p className="truncate text-[10px] font-mono text-muted-foreground">
                {activeRole === "admin" ? "👑 Admin" : "👤 User"} · {currentUser?.badgeNumber || "OPS-01"}
              </p>
            </div>
          </div>
          <KeyRound className="size-3.5 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
        </button>
      </div>
    </>
  );
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  trend,
  tone = "primary",
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Activity;
  trend?: string;
  tone?: "primary" | "warning" | "neutral";
}) {
  const toneClass =
    tone === "warning"
      ? "bg-ops-warning/10 text-ops-warning"
      : tone === "neutral"
        ? "bg-secondary text-muted-foreground"
        : "bg-primary/10 text-primary";

  return (
    <article className="rounded-lg border border-border/80 bg-card px-4 py-4 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-foreground sm:text-3xl">
            {value}
          </p>
        </div>
        <div className={`flex size-9 shrink-0 items-center justify-center rounded-md ${toneClass}`}>
          <Icon className="size-4" aria-hidden="true" />
        </div>
      </div>
      <div className="mt-3 flex min-h-5 items-center gap-1.5 text-[11px] text-muted-foreground">
        {trend && <ArrowUpRight className="size-3.5 text-primary" aria-hidden="true" />}
        <span>{trend ?? detail}</span>
        {trend && <span className="text-muted-foreground">{detail}</span>}
      </div>
    </article>
  );
}

export function OperationsDashboardContent() {
  const {
    cameras,
    healthById,
    alerts,
    unreadAlertCount,
    syncMode,
    runHealthSweepNow,
    focusCameraInWall,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    registerUploadedVideo,
    addCamera,
  } = useCameraPlatform();

  const {
    detections: liveDetections,
    unreviewedCount,
    captureAndProcessFromDataUrl,
  } = useANPR();

  const {
    currentlyParkedSummary,
    blacklist,
    recordMovementFromDetection,
  } = useRegistry();

  const { unreadCount: unreadNotificationCount } = useNotifications();

  const blacklistCriticalCount = useMemo(
    () => blacklist.filter((b) => b.status === "ACTIVE" && b.threatLevel === "Critical").length,
    [blacklist],
  );

  const lastProcessedDetectionIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (liveDetections.length === 0) return;
    const latest = liveDetections[0];
    if (!latest || latest.id === lastProcessedDetectionIdRef.current) return;
    lastProcessedDetectionIdRef.current = latest.id;
    recordMovementFromDetection(latest);
  }, [liveDetections, recordMovementFromDetection]);

  const { users, currentUser, activeRole, hasPermission, switchRole, switchUser } = useAuth();
  const { config } = useSettings();

  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

  const [pwaStatus, setPwaStatus] = useState<PwaStatus>({
    isInstalled: false,
    canInstall: false,
    isOnline: true,
    serviceWorkerRegistered: false,
    notificationPermission: "default",
  });

  const [isLightMode, setIsLightMode] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return (
      document.documentElement.classList.contains("light") ||
      localStorage.getItem("gatewatch_theme") === "light"
    );
  });

  useEffect(() => {
    if (isLightMode) {
      document.documentElement.classList.add("light");
    } else {
      document.documentElement.classList.remove("light");
    }
  }, [isLightMode]);

  const toggleTheme = () => {
    const next = !isLightMode;
    setIsLightMode(next);
    if (next) {
      document.documentElement.classList.add("light");
      localStorage.setItem("gatewatch_theme", "light");
    } else {
      document.documentElement.classList.remove("light");
      localStorage.setItem("gatewatch_theme", "dark");
    }
  };

  useEffect(() => {
    registerServiceWorker();
    const unsubscribe = subscribeToPwaStatus(setPwaStatus);
    return unsubscribe;
  }, []);

  const [activeSection, setActiveSection] = useState<DashboardSection>("overview");
  const [selectedDetection, setSelectedDetection] = useState<DetectionRecord | null>(null);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isVideoDialogOpen, setIsVideoDialogOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isQuickAddCameraOpen, setIsQuickAddCameraOpen] = useState(false);
  const [editingCamera, setEditingCamera] = useState<CameraRecord | null>(null);
  const [inspectCameraId, setInspectCameraId] = useState<string | null>(null);
  const [assignZoneCameraId, setAssignZoneCameraId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [clock, setClock] = useState("");

  useEffect(() => {
    const updateClock = () => setClock(formatClock(new Date()));
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const visibleDetections = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return detections;
    return detections.filter((detection) =>
      [detection.plate, detection.vehicle, detection.camera, detection.location].some((value) =>
        value.toLowerCase().includes(query),
      ),
    );
  }, [searchTerm]);

  const cameraStats = useMemo(() => {
    let online = 0;
    let offlineOrError = 0;
    let enabled = 0;
    for (const cam of cameras) {
      if (!cam.enabled) continue;
      enabled += 1;
      const st = healthById[cam.id]?.status ?? cam.status;
      if (st === "ONLINE" || st === "LAGGING") online += 1;
      else if (st === "OFFLINE" || st === "ERROR") offlineOrError += 1;
    }
    return { total: cameras.length, enabled, online, offlineOrError };
  }, [cameras, healthById]);

  const inspectCamera = useMemo(
    () => cameras.find((c) => c.id === inspectCameraId) ?? null,
    [cameras, inspectCameraId],
  );

  const assignZoneCamera = useMemo(
    () => cameras.find((c) => c.id === assignZoneCameraId) ?? null,
    [cameras, assignZoneCameraId],
  );

  function selectNavigation(section: string) {
    setIsMobileNavOpen(false);
    if (section === "video-review") {
      setIsVideoDialogOpen(true);
      return;
    }
    setActiveSection(section as DashboardSection);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleWatchCameraLive(camera: CameraRecord) {
    focusCameraInWall(camera.id);
    setActiveSection("camera-wall");
    window.scrollTo({ top: 0, behavior: "smooth" });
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
    setActiveSection("camera-wall");
  }

  const navContent = (
    <SidebarContent
      activeSection={activeSection}
      cameraCount={cameras.length}
      offlineCount={cameraStats.offlineOrError}
      liveDetectionCount={liveDetections.length}
      unreviewedCount={unreviewedCount}
      currentlyParkedCount={currentlyParkedSummary.totalInside}
      overstayCount={currentlyParkedSummary.overstayCount}
      blacklistCriticalCount={blacklistCriticalCount}
      unreadNotificationCount={unreadNotificationCount}
      syncMode={syncMode}
      onSelect={selectNavigation}
      onOpenLoginModal={() => setIsLoginModalOpen(true)}
    />
  );

  return (
    <div id="overview" className="min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border/80 bg-card lg:flex">
        {navContent}
      </aside>

      {/* Mobile/Tablet Drawer */}
      {isMobileNavOpen && (
        <>
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 z-30 bg-background/75 backdrop-blur-sm lg:hidden"
            onClick={() => setIsMobileNavOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-border bg-card lg:hidden">
            {navContent}
          </aside>
        </>
      )}

      <div className="min-h-screen lg:pl-64">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border/80 bg-background/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Open navigation"
              className="lg:hidden"
              onClick={() => setIsMobileNavOpen(true)}
            >
              <Menu aria-hidden="true" />
            </Button>
            <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
              <span>Operations</span>
              <span className="text-border">/</span>
              <span className="text-foreground">{SECTION_LABELS[activeSection]}</span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-primary/35 bg-primary/10 px-2 py-1 font-mono text-[9px] font-semibold uppercase text-primary sm:hidden">
              <span className="size-1.5 rounded-full bg-primary" />
              {SECTION_LABELS[activeSection]}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="relative hidden w-44 md:block xl:w-60">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="header-event-search"
                autoComplete="off"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search events…"
                aria-label="Search demo vehicle events"
                className="h-8 border-border/70 bg-card pl-8 text-xs"
              />
            </div>

            {/* Live Notification Center */}
            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Notifications"
                aria-expanded={isNotificationsOpen}
                onClick={() => setIsNotificationsOpen((open) => !open)}
                className="relative"
              >
                <Bell aria-hidden="true" />
                {unreadAlertCount > 0 && (
                  <span
                    data-testid="unread-alert-badge"
                    className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-ops-warning font-mono text-[9px] font-bold text-background"
                  >
                    {unreadAlertCount > 9 ? "9+" : unreadAlertCount}
                  </span>
                )}
              </Button>
              {isNotificationsOpen && (
                <div className="absolute right-0 top-11 z-30 w-80 rounded-lg border border-border bg-popover p-3 shadow-xl">
                  <div className="flex items-center justify-between border-b border-border/70 pb-2">
                    <div>
                      <p className="text-xs font-semibold text-foreground">Camera Health Notices</p>
                      <p className="text-[10px] text-muted-foreground">
                        {unreadAlertCount} unread alert{unreadAlertCount === 1 ? "" : "s"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {unreadAlertCount > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-1.5 text-[10px]"
                          onClick={acknowledgeAllAlerts}
                        >
                          <CheckCheck className="size-3" aria-hidden="true" />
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
                        <X className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                    {alerts.length === 0 ? (
                      <p className="py-4 text-center text-[11px] text-muted-foreground">
                        All monitored cameras are operating normally.
                      </p>
                    ) : (
                      alerts.slice(0, 6).map((alert) => (
                        <div
                          key={alert.id}
                          className={`flex items-start justify-between gap-2 rounded-md border border-border/60 p-2 text-[11px] ${
                            alert.acknowledged ? "opacity-65" : "bg-ops-panel/70"
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <AlertTriangle
                              className={`mt-0.5 size-3.5 shrink-0 ${
                                alert.severity === "critical"
                                  ? "text-destructive"
                                  : alert.severity === "warning"
                                    ? "text-ops-warning"
                                    : "text-ops-positive"
                              }`}
                              aria-hidden="true"
                            />
                            <div>
                              <p className="leading-4 text-foreground">{alert.message}</p>
                              <p className="mt-0.5 font-mono text-[9px] text-muted-foreground">
                                {formatRelativeHeartbeat(alert.createdAt)} · {alert.zone}
                              </p>
                            </div>
                          </div>
                          {!alert.acknowledged && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-5 shrink-0 px-1.5 text-[9px]"
                              onClick={() => acknowledgeAlert(alert.id)}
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
                        setActiveSection("camera-health");
                      }}
                    >
                      Open Health Console
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* PWA Offline / Install Badges */}
            {!pwaStatus.isOnline && (
              <span className="inline-flex items-center gap-1 rounded bg-destructive/15 px-2 py-1 text-[10px] font-mono font-bold text-destructive">
                <WifiOff className="size-3" />
                OFFLINE SHELL
              </span>
            )}

            {pwaStatus.canInstall && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={promptPwaInstall}
                className="hidden h-7 gap-1 border-primary/40 text-[11px] font-semibold text-primary sm:inline-flex"
                title="Install Gatewatch Progressive Web App"
              >
                <DownloadCloud className="size-3" />
                Install PWA
              </Button>
            )}

            {/* Light / Dark Mode Toggle */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              title={isLightMode ? "Switch to Dark CCTV Mode" : "Switch to Clean Light Theme"}
              aria-label={isLightMode ? "Switch to Dark Mode" : "Switch to Light Mode"}
              className="size-8 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {isLightMode ? (
                <Moon className="size-4 text-indigo-500" aria-hidden="true" />
              ) : (
                <Sun className="size-4 text-amber-400" aria-hidden="true" />
              )}
            </Button>

            {/* Color-Differentiated RBAC Role Selector in Top Header: Admin & User */}
            <div className="hidden items-center gap-1.5 rounded-md border border-border/80 bg-card p-1 sm:flex shadow-xs">
              <span className="px-1 text-[9px] font-semibold uppercase text-muted-foreground">
                Role:
              </span>
              <button
                type="button"
                onClick={() => {
                  switchRole("admin");
                  const target = users.find((u) => u.role === "admin");
                  if (target) switchUser(target.id);
                }}
                className={`rounded px-2.5 py-0.5 text-[10px] font-mono transition-colors ${
                  activeRole === "admin"
                    ? "bg-purple-600 text-white shadow-xs font-bold"
                    : "text-purple-400 hover:bg-purple-500/15"
                }`}
                title="Switch role to Administrator"
              >
                👑 Admin
              </button>
              <button
                type="button"
                onClick={() => {
                  switchRole("security_operator");
                  const target = users.find((u) => u.role !== "admin");
                  if (target) switchUser(target.id);
                }}
                className={`rounded px-2.5 py-0.5 text-[10px] font-mono transition-colors ${
                  activeRole !== "admin"
                    ? "bg-emerald-600 text-white shadow-xs font-bold"
                    : "text-emerald-400 hover:bg-emerald-500/15"
                }`}
                title="Switch role to Standard User"
              >
                👤 User
              </button>
            </div>

            {/* Account Login / Shift Switcher Button */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsLoginModalOpen(true)}
              className="h-8 gap-1.5 border-border/80 text-xs font-medium hover:bg-muted/50"
              title="Open Account Login & Shift Switcher"
            >
              <KeyRound className="size-3.5 text-primary" aria-hidden="true" />
              <span className="hidden sm:inline">Sign In</span>
            </Button>

            <div className="flex items-center gap-2 border-l border-border/80 pl-2.5">
              <button
                type="button"
                onClick={() => setIsLoginModalOpen(true)}
                className={`flex size-8 items-center justify-center rounded-full font-mono text-[10px] font-bold cursor-pointer hover:ring-2 hover:ring-primary/40 transition-all ${
                  activeRole === "admin"
                    ? "bg-purple-600/20 text-purple-400"
                    : "bg-emerald-600/20 text-emerald-400"
                }`}
                title={currentUser ? `${currentUser.fullName} (${activeRole === "admin" ? "Admin" : "User"}) - Click to switch` : "Click to log in"}
              >
                {currentUser
                  ? currentUser.fullName
                      .split(" ")
                      .map((n) => n[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()
                  : "OP"}
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1680px] px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
          {/* ======================= OVERVIEW VIEW ======================= */}
          {activeSection === "overview" && (
            <>
              <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
                      Operations overview
                    </h1>
                    <span className="inline-flex items-center gap-1.5 rounded-sm border border-ops-positive/35 bg-ops-positive/10 px-2 py-1 font-mono text-[9px] font-semibold uppercase text-ops-positive">
                      <span className="size-1.5 rounded-full bg-ops-positive" />
                      Live CCTV Network
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground sm:text-sm">
                    Vehicle movement, multi-camera CCTV monitoring, and live camera health · ISI
                    campus
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="hidden items-center gap-2 pr-2 text-xs text-muted-foreground md:flex">
                    <Clock3 className="size-3.5" aria-hidden="true" />
                    <span className="font-mono tabular-nums">{clock || "--:--:--"}</span>
                    <span>IST</span>
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={runHealthSweepNow}>
                    <RefreshCw aria-hidden="true" />
                    <span className="hidden sm:inline">Check health</span>
                    <span className="sm:hidden">Check</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingCamera(null);
                      setIsQuickAddCameraOpen(true);
                    }}
                  >
                    <Plus aria-hidden="true" />
                    Add camera
                  </Button>
                  <Button type="button" size="sm" onClick={() => setIsVideoDialogOpen(true)}>
                    <Upload aria-hidden="true" />
                    Analyze video
                  </Button>
                </div>
              </section>

              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-border/80 bg-ops-panel px-3.5 py-2.5 text-[10px] text-muted-foreground sm:text-[11px]">
                <span className="inline-flex items-center gap-2 font-semibold uppercase text-primary">
                  <span className="size-1.5 rounded-full bg-primary" />
                  Live Gateway Ready
                </span>
                <span>
                  Supports Hls.js (.m3u8), WebRTC (WHEP), MediaMTX RTSP bridging, simulated CCTV,
                  and uploaded test clips.
                </span>
                <span className="hidden text-border sm:inline">|</span>
                <span>
                  Real-time ANPR vehicle plate recognition active across all monitored gates.
                </span>
              </div>

              {/* Site Metrics */}
              <section
                className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4"
                aria-label="Site operations metrics"
              >
                <MetricCard
                  label="Vehicle events today"
                  value="184"
                  detail="Illustrative count"
                  icon={Activity}
                  trend="12%"
                />
                <MetricCard
                  label="Vehicles on site"
                  value={String(currentlyParkedSummary.totalInside)}
                  detail={
                    currentlyParkedSummary.overstayCount > 0
                      ? `${currentlyParkedSummary.overstayCount} overstay alerts`
                      : `${currentlyParkedSummary.registeredCount} reg · ${currentlyParkedSummary.visitorCount} visitors`
                  }
                  icon={ArrowDownRight}
                  tone={currentlyParkedSummary.overstayCount > 0 ? "warning" : "neutral"}
                />
                <MetricCard
                  label="Plates reviewed"
                  value="156"
                  detail="Demo OCR records"
                  icon={ScanLine}
                  trend="8%"
                />
                <MetricCard
                  label="Cameras online"
                  value={`${String(cameraStats.online).padStart(2, "0")} / ${String(
                    cameraStats.total,
                  ).padStart(2, "0")}`}
                  detail={
                    cameraStats.offlineOrError > 0
                      ? `${cameraStats.offlineOrError} camera${
                          cameraStats.offlineOrError === 1 ? "" : "s"
                        } offline / error`
                      : "All enabled cameras streaming"
                  }
                  icon={Radio}
                  tone={cameraStats.offlineOrError > 0 ? "warning" : "primary"}
                />
              </section>

              {/* Multi-Camera Wall Preview on Overview */}
              <div className="mt-7">
                <MultiCameraWall
                  clock={clock}
                  compactHeader
                  onAddCamera={() => {
                    setEditingCamera(null);
                    setIsQuickAddCameraOpen(true);
                  }}
                  onInspectCamera={(cam) => setInspectCameraId(cam.id)}
                />
              </div>

              {/* Recent Vehicle Events + Hourly Movement */}
              <div className="mt-7 grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(320px,0.9fr)]">
                <section className="rounded-lg border border-border/80 bg-card">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-4 sm:px-5">
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">
                        Recent vehicle events
                      </h2>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        Illustrative records · not model-verified
                      </p>
                    </div>
                    <div className="flex items-center gap-2 md:hidden">
                      <Search className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      <Input
                        id="mobile-event-search"
                        autoComplete="off"
                        value={searchTerm}
                        onChange={(event) => setSearchTerm(event.target.value)}
                        placeholder="Search"
                        aria-label="Search demo vehicle events mobile"
                        className="h-8 w-32 border-border/70 bg-ops-panel text-xs"
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="hidden text-xs text-muted-foreground sm:inline-flex"
                    >
                      View all
                      <ArrowRight aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="divide-y divide-border/60">
                    {visibleDetections.length > 0 ? (
                      visibleDetections.map((detection) => (
                        <article
                          key={detection.id}
                          className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:grid-cols-[minmax(140px,1.2fr)_minmax(95px,0.7fr)_minmax(130px,1fr)_auto] sm:px-5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                                {detection.plate}
                              </span>
                              {detection.registered ? (
                                <span className="hidden rounded-sm bg-primary/10 px-1.5 py-0.5 text-[8px] uppercase text-primary md:inline">
                                  Known
                                </span>
                              ) : (
                                <span className="hidden rounded-sm bg-ops-warning/10 px-1.5 py-0.5 text-[8px] uppercase text-ops-warning md:inline">
                                  Review
                                </span>
                              )}
                            </div>
                            <p className="mt-1 truncate text-[10px] text-muted-foreground">
                              {detection.vehicle} · {detection.camera}
                            </p>
                          </div>
                          <div className="hidden sm:block">
                            <p className="text-[10px] text-foreground">{detection.location}</p>
                            <p className="mt-1 text-[9px] text-muted-foreground">
                              {detection.camera}
                            </p>
                          </div>
                          <div className="hidden sm:block">
                            <p className="font-mono text-[10px] tabular-nums text-foreground">
                              {detection.time}
                            </p>
                            <p className="mt-1 text-[9px] text-muted-foreground">
                              Simulated timestamp
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono text-xs tabular-nums text-foreground">
                              {detection.confidence}%
                            </p>
                            <p className="mt-1 text-[9px] text-muted-foreground">demo score</p>
                          </div>
                        </article>
                      ))
                    ) : (
                      <p className="px-5 py-8 text-center text-xs text-muted-foreground">
                        No sample events match that search.
                      </p>
                    )}
                  </div>
                  <div className="border-t border-border/70 px-4 py-2.5 text-[9px] text-muted-foreground sm:px-5">
                    Sample registration numbers and confidence scores are illustrative only.
                  </div>
                </section>

                <section className="rounded-lg border border-border/80 bg-card">
                  <div className="flex items-center justify-between border-b border-border/70 px-4 py-4 sm:px-5">
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">Vehicle movement</h2>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        Hourly sample · last 12 hours
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="More chart options"
                      title="More chart options"
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="px-4 pb-4 pt-5 sm:px-5">
                    <div
                      className="flex items-end justify-between gap-2"
                      aria-label="Illustrative hourly vehicle movement chart"
                    >
                      {movementBars.map((bar, index) => (
                        <div
                          key={bar.hour}
                          className="flex min-w-0 flex-1 flex-col items-center gap-2"
                        >
                          <span className="font-mono text-[8px] tabular-nums text-muted-foreground">
                            {index === 5 ? "18" : index === 8 ? "14" : ""}
                          </span>
                          <div className="flex h-28 w-full items-end rounded-t-sm bg-secondary/60">
                            <div
                              className={`w-full rounded-t-sm ${
                                index === 5 ? "bg-primary" : "bg-primary/45"
                              }`}
                              style={{ height: `${bar.value}%` }}
                              title={`${bar.hour}:00 · sample ${bar.value}`}
                            />
                          </div>
                          <span className="font-mono text-[8px] tabular-nums text-muted-foreground">
                            {bar.hour}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-3 text-[10px]">
                      <span className="text-muted-foreground">Peak sample hour</span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-primary">
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        12:00 · demo
                      </span>
                    </div>
                  </div>
                </section>
              </div>

              {/* Dynamic Live Camera Health Summary Strip */}
              <section
                className="mt-4 rounded-lg border border-border/80 bg-card"
                aria-label="Camera health summary"
              >
                <div className="flex items-center justify-between border-b border-border/70 px-4 py-3.5 sm:px-5">
                  <div className="flex items-center gap-2">
                    <Gauge className="size-4 text-primary" aria-hidden="true" />
                    <h2 className="text-xs font-semibold text-foreground">Live Camera Health</h2>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-[11px] text-primary"
                    onClick={() => setActiveSection("camera-health")}
                  >
                    Full diagnostics
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
                <div className="grid divide-y divide-border/60 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
                  {cameras.slice(0, 8).map((camera) => {
                    const h = healthById[camera.id];
                    const status = h?.status ?? camera.status;
                    return (
                      <button
                        key={camera.id}
                        type="button"
                        onClick={() => setInspectCameraId(camera.id)}
                        className="flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-ops-panel/60 sm:border-r sm:border-border/60 sm:px-5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[11px] font-medium text-foreground">
                            {camera.name}
                          </p>
                          <p className="mt-1 font-mono text-[9px] tabular-nums text-muted-foreground">
                            {camera.cameraId} · {h?.currentFps ?? 0}fps · {h?.latencyMs ?? 0}ms ·{" "}
                            {h?.uptimePercent ?? 0}%
                          </p>
                        </div>
                        <CameraStatusBadge status={status} enabled={camera.enabled} compact />
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {/* ==================== FULL CAMERA WALL VIEW ==================== */}
          {activeSection === "camera-wall" && (
            <MultiCameraWall
              clock={clock}
              onAddCamera={() => {
                setEditingCamera(null);
                setIsQuickAddCameraOpen(true);
              }}
              onInspectCamera={(cam) => setInspectCameraId(cam.id)}
            />
          )}

          {/* ================= CAMERA MANAGEMENT VIEW ================= */}
          {activeSection === "camera-management" && (
            <CameraManagementPanel onWatchCameraLive={handleWatchCameraLive} />
          )}

          {/* =================== CAMERA HEALTH VIEW =================== */}
          {activeSection === "camera-health" && (
            <CameraHealthPanel onFocusCamera={handleWatchCameraLive} />
          )}

          {/* ================= LIVE ANPR DETECTIONS VIEW ================= */}
          {activeSection === "live-detections" && (
            <LiveDetectionFeed onSelectDetection={(det: DetectionRecord) => setSelectedDetection(det)} />
          )}

          {/* ================= CURRENTLY PARKED VIEW ================= */}
          {activeSection === "currently-parked" && <CurrentlyParkedDashboard />}

          {/* ================= MOVEMENT HISTORY VIEW ================= */}
          {activeSection === "movement-history" && <VehicleMovementHistory />}

          {/* ================= VEHICLE REGISTRY VIEW ================= */}
          {activeSection === "vehicle-registry" && <VehicleRegistryPanel />}

          {/* ================= BLACKLIST VIEW ================= */}
          {activeSection === "blacklist" && <BlacklistPanel />}

          {/* ================= BARRIER GATES VIEW ================= */}
          {activeSection === "barrier-gates" && <BarrierGatePanel />}

          {/* ================= SECURITY AUDIT VIEW ================= */}
          {activeSection === "security-audit" && <SecurityAuditPanel />}

          {/* ================= OPERATIONAL ANALYTICS VIEW ================= */}
          {activeSection === "analytics" && <AnalyticsDashboardPanel />}

          {/* ================= CCTV HISTORICAL PLAYBACK VIEW ================= */}
          {activeSection === "cctv-playback" && <CCTVPlaybackPanel />}

          {/* ================= OPERATIONAL REPORTS VIEW ================= */}
          {activeSection === "reports" && <ReportsPanel />}

          {/* ================= NOTIFICATION CENTER VIEW ================= */}
          {activeSection === "notifications" && <NotificationCenterPanel />}

          {/* ================= AI PIPELINE CONTROLS VIEW ================= */}
          {activeSection === "pipeline-controls" && <ANPRPipelineControls />}

          {/* ================= GATEWAY & BACKEND VIEW ================= */}
          {activeSection === "gateway-settings" && <GatewaySettingsPanel />}

          {/* ================= USER MANAGEMENT & RBAC VIEW ================= */}
          {activeSection === "user-management" && <UserManagementPanel />}

          {/* ================= SYSTEM CONFIGURATION VIEW ================= */}
          {activeSection === "system-settings" && <SystemSettingsPanel />}

          <footer className="mt-8 flex flex-col gap-2 border-t border-border/70 pt-4 text-[10px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>Gatewatch · Enterprise Vehicle Intelligence & Smart Access Platform</span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-primary" aria-hidden="true" />
              AI ANPR active · RTSP bridged via MediaMTX · Persisted via{" "}
              {syncMode === "apps_script" ? "Google Apps Script" : "Local Store / Apps Script"}.
            </span>
          </footer>
        </main>
      </div>

      {/* Shared Dialogs */}
      <VideoAnalysisDialog
        open={isVideoDialogOpen}
        onOpenChange={setIsVideoDialogOpen}
        onMountAsCamera={handleMountUploadedVideoAsCamera}
        onRunAnprOnVideo={async (file, frames) => {
          let count = 0;
          for (const f of frames) {
            const camId = cameras[0]?.id ?? "CAM-01";
            const ok = await captureAndProcessFromDataUrl(camId, f.imageUrl, true);
            if (ok) count++;
          }
          setActiveSection("live-detections");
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

      {/* Account Login & Shift Sign-In Dialog */}
      <LoginDialog open={isLoginModalOpen} onOpenChange={setIsLoginModalOpen} />

      {/* Global Full-Screen Security Emergency Alert Modal */}
      <SecurityAlertModal />
    </div>
  );
}

export function OperationsDashboard() {
  return (
    <AuthProvider>
      <SettingsProvider>
        <CameraPlatformProvider>
          <ANPRProvider>
            <RegistryProvider>
              <NotificationProvider>
                <OperationsDashboardContent />
              </NotificationProvider>
            </RegistryProvider>
          </ANPRProvider>
        </CameraPlatformProvider>
      </SettingsProvider>
    </AuthProvider>
  );
}
