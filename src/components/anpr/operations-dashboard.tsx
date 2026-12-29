import {
  Activity,
  AlertTriangle,
  Ambulance,
  Building,
  Laptop,
  LayoutDashboard,
  MapPin,
  RadioTower,
  IdCard,
  UserCheck,
  UsersRound,
  Bell,
  Building2,
  CalendarDays,
  Camera,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Car,
  CheckCheck,
  Cpu,
  DoorOpen,
  Download,
  ExternalLink,
  FileCheck,
  FileSpreadsheet,
  FileVideo2,
  Film,
  FlaskConical,
  Gauge,
  Grid3X3,
  History,
  Maximize2,
  Menu,
  Minimize2,
  MapPinned,
  Moon,
  ScrollText,
  Search,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Siren,
  SlidersHorizontal,
  Smartphone,
  Sun,
  TimerReset,
  UserRound,
  Utensils,
  Video,
  Wrench,
  X,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { promptPwaInstall, usePwaStatus } from "@/lib/anpr/pwa-service";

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
import { INTEGRATION_NEEDS, INTEGRATION_URL } from "@/lib/anpr/app-links";
import { ANALYZE_VIDEO, MENU_HELP, TAB_NEEDS, TOOLS, type ToolId } from "@/lib/anpr/menu-guide";
import { recordsMovementOf, useANPR } from "@/lib/anpr/anpr-context";
import { BY_ID, isShared, useKept, useKeptMap } from "@/lib/anpr/use-shared-list";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import { computeOperationalAnalyticsSync, normalizePlateKey } from "@/lib/anpr/analytics-engine";
import type { CommandCenterGateMetric } from "@/lib/anpr/analytics-types";
import { useAuth } from "@/lib/anpr/auth-context";
import { ROLE_DEFINITIONS } from "@/lib/anpr/auth-types";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { formatRelativeHeartbeat } from "@/lib/anpr/camera-health-engine";
import { computeCommandCenterData, waitText } from "@/lib/anpr/command-center-engine";
import { detailTime, incidentTable, movementTable, tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import {
  computeHourlyMovements,
  computeVehicleCounts,
  vehicleGroups,
} from "@/lib/anpr/gate-counts";
import {
  facilityCameraScope,
  facilityForCamera,
  scopePlatformData,
  type ScopedPlatformData,
} from "@/lib/anpr/location-scope";
import {
  countOnlineCameras,
  incidentAtLocation,
  summarizeLocations,
} from "@/lib/anpr/location-summary";
import { crowdIncidents, peopleOnSite, zoneStatuses } from "@/lib/anpr/crowd-engine";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { gateWaits } from "@/lib/anpr/visit-tracking";
import { useOptionalSiteSafety } from "@/lib/anpr/site-safety-context";
import { complianceIncidents, complianceProblems, type Permit } from "@/lib/anpr/visit-extra";
import { tailgatingIncidents } from "@/lib/anpr/tailgating-engine";
import { isOverstaying, visitorIncidents } from "@/lib/anpr/visitor-engine";
import { useSensors } from "@/lib/anpr/sensor-context";
import {
  latestReading,
  sensorConnectivity,
  sensorEventsToIncidents,
} from "@/lib/anpr/sensor-engine";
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
import { CommandCenterTab } from "./command-center-tab";
import { CrowdTab } from "./crowd-tab";
import { DetectionDetailsModal } from "./detection-details-modal";
import { GateDetailDrawer } from "./gate-detail-drawer";
import { GatewaySettingsPanel } from "./gateway-settings-panel";
import { RecordingsLibraryPanel } from "./incidents-center-panel";
import type { MapSite } from "./india-map";
import { KycTab } from "./kyc-tab";
import { AllSitesTab } from "./all-sites-tab";
import { AmbulanceTab } from "./ambulance-tab";
import { AreasTab } from "./areas-tab";
import { CanteenTab } from "./canteen-tab";
import { ComplianceTab } from "./compliance-tab";
import { EmergencyTab } from "./emergency-tab";
import { EquipmentTab } from "./equipment-tab";
import { OccupancyTab } from "./occupancy-tab";
import { OverstayWatcher } from "./overstay-watcher";
import { SecurityChecksTab } from "./security-checks-tab";
import { SiteRulesTab } from "./site-rules-tab";
import { LocationSelector } from "./location-selector";
import { LocationsTab } from "./locations-tab";
import { MobileCapturePWA } from "./mobile-capture-pwa";
import { MultiCameraWall } from "./multi-camera-wall";
import { PhoneStreamsPanel } from "./phone-streams-panel";
import { PlatformProviders } from "./platform-providers";
import { SecurityAlertModal } from "./security-alert-modal";
import { SecurityAuditPanel } from "./security-audit-panel";
import { SensorsTab } from "./sensors-tab";
import { SocAnalyticsTab } from "./soc-analytics-tab";
import { SocIncidentsTab } from "./soc-incidents-tab";
import { SocOperationsTab } from "./soc-operations-tab";
import { SocReportsTab } from "./soc-reports-tab";
import { SocRulesTab } from "./soc-rules-tab";
import { SocTimelineTab } from "./soc-timeline-tab";
import { SocVehiclesTab } from "./soc-vehicles-tab";
import { SystemSettingsPanel } from "./system-settings-panel";
import { DemoChip, DemoDataByDefault, useDemoData } from "./demo-data-bar";
import { SubTabs } from "./ops-ui";
import { AccountDialog } from "./account-dialog";
import { BrandLogo } from "./app-brand";
import { OfflineBar } from "./pwa-bar";
import { IncidentCasesPanel } from "./incident-cases-panel";
import { SharedDataNotice } from "./shared-data-notice";
import { VisitorQrButton } from "./registration-links";
import { GuardHome } from "./guard-home";
import { SheetStaffPanel } from "./sheet-staff-panel";
import { StaffAccessPanel } from "./staff-access-panel";
import { OperatorProfilePanel } from "./operator-profile-panel";
import { VehicleDetailDrawer, type VehicleDetailTabId } from "./vehicle-detail-drawer";
import { VehicleRegistryPanel } from "./vehicle-registry-panel";
import { RegistrationsTab } from "./registrations-tab";
import { VisitorsTab } from "./visitors-tab";
import { MenuGuideDialog, type MenuGuideGroup } from "./menu-guide-dialog";
import { VideoAnalysisDialog } from "./video-analysis-dialog";
import { FacilityMonitoringPlatform } from "./facility-monitoring-platform";
import { MasterDataPanel } from "./master-data-panel";
import { Vehicle360Profile } from "./vehicle-360-profile";
import { Visitor360AndLifecyclePanel } from "./visitor-360-profile";
import { MismatchVerificationPanel } from "./mismatch-verification-panel";
import { GlobalIntelligenceSearchDialog } from "./global-intelligence-search";
import { InvestigationWorkspace } from "./investigation-workspace";
import { CommandPostAndDevicePanel } from "./command-post-handover";

type UtilitySheetKind = ToolId | null;

const TOOL_GROUPS: { title: string; items: ToolId[] }[] = [
  { title: "Video", items: ["camera-wall", "mobile-capture", "recordings", "cctv-playback"] },
  {
    title: "Setup",
    items: [
      "gateway-settings",
      "camera-management",
      "camera-health",
      "barrier-gates",
      "vehicle-registry",
      "blacklist",
      "security-audit",
      "pipeline-controls",
      "staff",
      "operator-profile",
      "system-settings",
    ],
  },
];

const TOOL_ICONS: Record<ToolId, typeof Activity> = {
  "camera-wall": Camera,
  "mobile-capture": Smartphone,
  recordings: Video,
  "cctv-playback": Film,
  "gateway-settings": Server,
  "camera-management": SlidersHorizontal,
  "camera-health": Gauge,
  "barrier-gates": DoorOpen,
  "vehicle-registry": Car,
  blacklist: ShieldAlert,
  "security-audit": FileCheck,
  "pipeline-controls": Cpu,
  staff: UsersRound,
  "operator-profile": UserRound,
  "system-settings": Settings,
};

const TAB_ICONS: Record<SocPrimaryTab, typeof Activity> = {
  command: LayoutDashboard,
  locations: MapPin,
  sensors: RadioTower,
  crowd: UsersRound,
  visitors: UserCheck,
  kyc: IdCard,
  registrations: ClipboardCheck,
  operations: Activity,
  vehicles: Car,
  incidents: AlertTriangle,
  analytics: Gauge,
  timeline: History,
  rules: Shield,
  reports: FileSpreadsheet,
  calendar: CalendarDays,
  heatmap: Grid3X3,
  facilities: MapPinned,
  master: Building2,
  "all-sites": Building,
  safety: TimerReset,
  areas: DoorOpen,
  equipment: Laptop,
  compliance: ScrollText,
  ambulances: Ambulance,
  canteen: Utensils,
  "security-checks": ShieldQuestion,
  emergency: Siren,
  "site-rules": SlidersHorizontal,
};

type NavItem = { tab: SocPrimaryTab } | { sheet: ToolId };

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Monitor",
    items: [
      { tab: "command" },
      { sheet: "camera-wall" },
      { tab: "incidents" },
      { tab: "locations" },
      { tab: "sensors" },
      { tab: "timeline" },
      { sheet: "recordings" },
      { sheet: "mobile-capture" },
    ],
  },
  {
    title: "Vehicles & Gates",
    items: [
      { tab: "operations" },
      { tab: "vehicles" },
      { sheet: "barrier-gates" },
      { sheet: "vehicle-registry" },
    ],
  },
  {
    title: "People",
    items: [{ tab: "visitors" }, { tab: "registrations" }, { tab: "kyc" }, { tab: "crowd" }],
  },
  {
    title: "Site Safety",
    items: [
      { tab: "all-sites" },
      { tab: "safety" },
      { tab: "areas" },
      { tab: "equipment" },
      { tab: "compliance" },
      { tab: "ambulances" },
      { tab: "canteen" },
      { tab: "security-checks" },
      { tab: "emergency" },
    ],
  },
  {
    title: "Insights",
    items: [{ tab: "analytics" }, { tab: "heatmap" }, { tab: "calendar" }, { tab: "reports" }],
  },
  {
    title: "Administration",
    items: [
      { sheet: "staff" },
      { tab: "facilities" },
      { tab: "site-rules" },
      { tab: "master" },
      { tab: "rules" },
    ],
  },
];

/** What each role uses every day. Everything else stays one click away under More screens. */
const ADMIN_DAILY_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Overview",
    items: [
      { tab: "command" },
      { tab: "all-sites" },
      { sheet: "camera-wall" },
      { tab: "incidents" },
    ],
  },
  {
    title: "People & Safety",
    items: [{ tab: "visitors" }, { tab: "registrations" }, { tab: "kyc" }, { tab: "safety" }],
  },
  {
    title: "Vehicles & Sites",
    items: [{ sheet: "vehicle-registry" }, { sheet: "barrier-gates" }, { tab: "locations" }],
  },
  {
    title: "Reports & Team",
    items: [{ tab: "reports" }, { sheet: "staff" }],
  },
];
const DAILY: NavItem[] = ADMIN_DAILY_GROUPS.flatMap((g) => g.items);
const GUARD_DAILY: NavItem[] = [
  { tab: "command" },
  { tab: "visitors" },
  { tab: "kyc" },
  { tab: "safety" },
  { tab: "areas" },
  { tab: "ambulances" },
  { tab: "emergency" },
  { sheet: "vehicle-registry" },
  { sheet: "camera-wall" },
  { sheet: "mobile-capture" },
];
const navId = (item: NavItem) => ("tab" in item ? item.tab : item.sheet);

const NO_PERMITS: Permit[] = [];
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

export function OperationsDashboardContent({
  initialTab = "command",
}: {
  initialTab?: SocPrimaryTab;
}) {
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
    runHealthSweepNow,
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
  const { currentUser, activeRole, hasPermission, provider } = useAuth();
  const { facilities, selectedFacility, selectFacility } = useFacilities();
  const { sensors, readings: sensorReadings, events: sensorEvents } = useSensors();
  const { zones: crowdZones, readings: crowdReadings, visitors } = useSiteOps();
  const permits = useOptionalSiteSafety()?.permits ?? NO_PERMITS;
  const cameraScope = useMemo(() => facilityCameraScope(selectedFacility), [selectedFacility]);
  const timeZone = config.timezone || "Asia/Kolkata";

  const lastProcessedDetectionIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (liveDetections.length === 0) return;
    const latest = liveDetections[0];
    if (!latest || latest.id === lastProcessedDetectionIdRef.current) return;
    lastProcessedDetectionIdRef.current = latest.id;
    if (recordsMovementOf(latest.id)) recordMovementFromDetection(latest);
  }, [liveDetections, recordMovementFromDetection]);

  const [isLightMode, setIsLightMode] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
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

  // Home screen shortcuts open one screen directly, for example /?section=camera-wall
  const [shortcut] = useState(() => new URLSearchParams(window.location.search).get("section"));
  const canOpenTab = (id: SocPrimaryTab) => !TAB_NEEDS[id] || hasPermission(TAB_NEEDS[id]);
  const canUseTool = (id: ToolId) => !TOOLS[id].needs || hasPermission(TOOLS[id].needs);
  const [wantedTab, setWantedTab] = useState<SocPrimaryTab>(
    () => SOC_PRIMARY_TABS.find((t) => t.id === shortcut)?.id ?? initialTab,
  );
  // A role can change while the app is open, so this is checked on every render.
  const activeTab = canOpenTab(wantedTab) ? wantedTab : "command";
  const notAllowed = () => toast.info("Your role does not include this screen");
  const setActiveTab = (id: SocPrimaryTab) => (canOpenTab(id) ? setWantedTab(id) : notAllowed());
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
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [isFullScreenSoc, setIsFullScreenSoc] = useState(false);
  const [vehicle360Plate, setVehicle360Plate] = useState<string | null>(null);
  const [vehiclesSubView, setVehiclesSubView] = useState<"directory" | "profile360">("directory");
  const [visitorsSubView, setVisitorsSubView] = useState<"tracking" | "lifecycle360">("tracking");
  const [masterSubView, setMasterSubView] = useState<"enterprise" | "facilities">("enterprise");
  const [rulesSubView, setRulesSubView] = useState<"mismatch" | "policies">("policies");
  const [timelineSubView, setTimelineSubView] = useState<"timeline" | "investigation">("timeline");
  const [incidentsSubView, setIncidentsSubView] = useState<"list" | "cases">("list");
  const [sensorsSubView, setSensorsSubView] = useState<"sensors" | "commandpost">("sensors");
  const [wantedTool, setWantedTool] = useState<UtilitySheetKind>(
    () => TOOL_GROUPS.flatMap((g) => g.items).find((id) => id === shortcut) ?? null,
  );
  const utilitySheet = wantedTool && canUseTool(wantedTool) ? wantedTool : null;
  const setUtilitySheet = (id: UtilitySheetKind) =>
    id === null || canUseTool(id) ? setWantedTool(id) : notAllowed();
  const { canInstall } = usePwaStatus();
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const navGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((i) => ("tab" in i ? canOpenTab(i.tab) : canUseTool(i.sheet))),
  })).filter((group) => group.items.length > 0);
  const isGuard = activeRole === "security_operator";
  const canAnalyzeVideo = hasPermission("detections:verify");
  const dailyItems = (isGuard ? GUARD_DAILY : DAILY).filter((i) =>
    "tab" in i ? canOpenTab(i.tab) : canUseTool(i.sheet),
  );
  const dailyIds = new Set(dailyItems.map(navId));
  const moreGroups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => !dailyIds.has(navId(i))) }))
    .filter((g) => g.items.length > 0);
  const inMore = moreGroups.some((g) => g.items.some((i) => navId(i) === activeTab));
  const tabLabel = (id: SocPrimaryTab) =>
    isGuard && id === "command" ? "Home" : SOC_PRIMARY_TABS.find((t) => t.id === id)!.label;
  const toolEntry = (id: ToolId) => ({ ...TOOLS[id], onOpen: () => setUtilitySheet(id) });
  const inSidebar = new Set(
    NAV_GROUPS.flatMap((g) => g.items.flatMap((i) => ("sheet" in i ? [i.sheet] : []))),
  );
  const otherTools: NavItem[] = TOOL_GROUPS.flatMap((g) => g.items)
    .filter((id) => canUseTool(id) && !inSidebar.has(id))
    .map((sheet) => ({ sheet }));
  const guideGroups: MenuGuideGroup[] = [
    ...navGroups.map((group) => ({
      title: group.title,
      items: group.items.map((item) =>
        "tab" in item
          ? {
              label: tabLabel(item.tab),
              help: MENU_HELP[item.tab],
              onOpen: () => setActiveTab(item.tab),
            }
          : toolEntry(item.sheet),
      ),
    })),
    {
      title: "System & Tools",
      items: [
        ...otherTools.flatMap((i) => ("sheet" in i ? [toolEntry(i.sheet)] : [])),
        ...(canAnalyzeVideo
          ? [{ ...ANALYZE_VIDEO, onOpen: () => setIsVideoDialogOpen(true) }]
          : []),
      ],
    },
  ].filter((group) => group.items.length > 0);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isVideoDialogOpen, setIsVideoDialogOpen] = useState(false);
  const [isQuickAddCameraOpen, setIsQuickAddCameraOpen] = useState(false);
  const [editingCamera, setEditingCamera] = useState<CameraRecord | null>(null);
  const [inspectCameraId, setInspectCameraId] = useState<string | null>(null);
  const [assignZoneCameraId, setAssignZoneCameraId] = useState<string | null>(null);

  // Incident Workflow Persistence
  const [incidentOverrides, setIncidentOverrides] = useKeptMap<IncidentWorkflowOverride>(
    "incident_overrides",
    INCIDENT_OVERRIDES_STORAGE,
  );
  const [customIncidents, setCustomIncidents] = useKept<EnterpriseIncidentRecord>(
    "incidents",
    CUSTOM_INCIDENTS_STORAGE,
    () => [],
    BY_ID,
  );

  // Governance Policies Persistence
  const [policies, setPolicies] = useKept<GovernancePolicyRule>(
    "policies",
    POLICIES_STORAGE,
    () => DEFAULT_GOVERNANCE_POLICIES,
    { ...BY_ID, defaults: DEFAULT_GOVERNANCE_POLICIES },
  );

  // Clock-dependent: `minute` moves the "today" window on without waiting for new data.
  const minute = clock.slice(0, 5);
  const allData = useMemo(
    () => ({
      cameras,
      cameraAlerts: alerts,
      detections: liveDetections,
      visits,
      securityAlerts,
      barrierGates,
      auditLogs,
      evidenceList,
    }),
    [
      cameras,
      alerts,
      liveDetections,
      visits,
      securityAlerts,
      barrierGates,
      auditLogs,
      evidenceList,
    ],
  );
  // Everything below the header reads `scoped`, so the location filter applies everywhere at once.
  const scoped = useMemo(() => scopePlatformData(allData, cameraScope), [allData, cameraScope]);
  const extraIncidents = useMemo(
    () => [
      ...sensorEventsToIncidents(sensorEvents, sensors, cameras, facilities),
      ...tailgatingIncidents(liveDetections),
      ...crowdIncidents(crowdZones, crowdReadings, facilities),
      ...visitorIncidents(visitors, facilities),
      ...complianceIncidents(complianceProblems(visitors, facilities, permits), facilities),
      ...customIncidents,
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      sensorEvents,
      sensors,
      cameras,
      facilities,
      customIncidents,
      liveDetections,
      crowdZones,
      crowdReadings,
      visitors,
      permits,
      minute,
    ],
  );
  const scopedExtraIncidents = useMemo(
    () => extraIncidents.filter((i) => incidentAtLocation(i, selectedFacility, cameraScope)),
    [extraIncidents, selectedFacility, cameraScope],
  );

  const waitSecondsByCamera = useMemo(
    () => gateWaits(visitors, facilities),
    [visitors, facilities],
  );
  const deriveCore = useCallback(
    (data: ScopedPlatformData, customIncidents: EnterpriseIncidentRecord[]) => {
      const todayIso = new Date().toISOString().slice(0, 10);
      const period = {
        timeRange: "today" as const,
        customStart: todayIso,
        customEnd: todayIso,
        filters: {
          cameraId: "ALL",
          vehicleType: "ALL",
          timeWindowPreset: "all_day",
        } as const,
        timezone: timeZone,
      };
      const analytics = computeOperationalAnalyticsSync({
        ...period,
        localVisits: data.visits,
        localDetections: data.detections,
        localVehicles: vehicles,
        localAlerts: data.securityAlerts,
        cameras: data.cameras,
        parkingCapacity: config.parkingCapacity,
        zoneCapacities: config.zoneCapacities,
      });
      const commandData = computeCommandCenterData({
        ...period,
        ...data,
        analytics,
        allCameras: cameras,
        healthById,
        vehicles,
        blacklist,
        failureLogs,
        waitSecondsByCamera,
      });
      const incidents = deriveEnterpriseIncidents({
        ...data,
        gates: commandData.gatePerformance.gates,
        healthById,
        vehicles,
        blacklist,
        videoEvidence: data.evidenceList,
        overrides: incidentOverrides,
        customIncidents,
      });
      return { analytics, commandData, incidents };
    },
    [
      timeZone,
      config.parkingCapacity,
      config.zoneCapacities,
      cameras,
      healthById,
      vehicles,
      blacklist,
      failureLogs,
      waitSecondsByCamera,
      incidentOverrides,
    ],
  );
  // Kept for the location comparison, which covers every site whatever the filter says.
  const allCore = useMemo(
    () => deriveCore(allData, extraIncidents),
    [deriveCore, allData, extraIncidents],
  );

  const socData = useMemo(() => {
    const core = cameraScope ? deriveCore(scoped, scopedExtraIncidents) : allCore;
    const { commandData, incidents } = core;

    const allRows = buildSocVehicleRows({ ...scoped, vehicles, blacklist });
    // The watchlist and registry are shared by all sites, so a single site lists only plates seen there.
    const seen = new Set(
      [
        ...scoped.visits.map((v) => v.plateNumber),
        ...scoped.detections.map((d) => d.plateNumber),
        ...scoped.securityAlerts.map((a) => a.vehicleNumber),
        ...scoped.evidenceList.map((e) => e.vehicleNumber),
      ].map(normalizePlateKey),
    );
    const vehicleRows = cameraScope
      ? allRows.filter((row) => seen.has(normalizePlateKey(row.plateNumber)))
      : allRows;

    return {
      ...core,
      vehicleRows,
      incidentAnalytics: computeSocIncidentAnalytics(
        incidents,
        commandData.gatePerformance.gates,
        timeZone,
      ),
      videoAnalytics: computeSocVideoAnalytics({
        evidenceList: scoped.evidenceList,
        cameras: scoped.cameras,
        healthById,
        recordingCameraIds,
      }),
      timelineEvents: buildUnifiedSocTimeline({ ...scoped, incidents }),
    };
  }, [
    deriveCore,
    allCore,
    scoped,
    scopedExtraIncidents,
    cameraScope,
    timeZone,
    vehicles,
    blacklist,
    healthById,
    recordingCameraIds,
  ]);

  const counts = useMemo(
    () =>
      computeVehicleCounts({
        visits: scoped.visits,
        alerts: scoped.securityAlerts,
        detections: scoped.detections,
        timeZone,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scoped, timeZone, minute],
  );
  const hourly = useMemo(
    () => computeHourlyMovements(scoped.visits, timeZone),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scoped.visits, timeZone, minute],
  );
  const locationSummaries = useMemo(
    () =>
      summarizeLocations({
        facilities,
        data: allData,
        incidents: allCore.incidents,
        healthById,
        timeZone,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [facilities, allData, allCore.incidents, healthById, timeZone, minute],
  );
  const crowdStatuses = useMemo(
    () => zoneStatuses(crowdZones, crowdReadings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [crowdZones, crowdReadings, minute],
  );
  const mapSites = useMemo<MapSite[]>(
    () =>
      locationSummaries.map((s) => ({
        facility: s.facility,
        openAlerts: s.openAlerts,
        criticalAlerts: s.criticalAlerts,
        vehiclesInside: s.counts.inside,
        people: peopleOnSite(crowdStatuses.filter((c) => c.zone.facilityId === s.facility.id)),
        visitorsInside: visitors.filter(
          (v) => v.facilityId === s.facility.id && v.status === "inside",
        ).length,
      })),
    [locationSummaries, crowdStatuses, visitors],
  );
  const localCrowd = crowdStatuses.filter(
    (c) => c.count !== null && (!selectedFacility || c.zone.facilityId === selectedFacility.id),
  );
  const localVisitorsInside = visitors.filter(
    (v) => v.status === "inside" && (!selectedFacility || v.facilityId === selectedFacility.id),
  );
  const visitorsInside = localVisitorsInside.length;
  const femaleVisitorsInside = localVisitorsInside.filter(
    (v) => v.extra?.gender === "Female",
  ).length;
  const maleVisitorsInside = localVisitorsInside.filter((v) => v.extra?.gender === "Male").length;
  const overstayingVisitorsInside = localVisitorsInside.filter((v) => isOverstaying(v)).length;
  const visitorsNote =
    femaleVisitorsInside > 0 || maleVisitorsInside > 0 || overstayingVisitorsInside > 0
      ? [
          `${femaleVisitorsInside} Female · ${maleVisitorsInside} Male`,
          overstayingVisitorsInside > 0 ? `${overstayingVisitorsInside} overstaying` : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : "inside now";
  const devices = useMemo(() => {
    const cams = countOnlineCameras(scoped.cameras, healthById);
    const local = sensors.filter((x) => !selectedFacility || x.facilityId === selectedFacility.id);
    const online = local.filter((x) => sensorConnectivity(x, sensorReadings) === "online").length;
    return { online: cams.online + online, total: cams.total + local.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoped.cameras, healthById, sensors, sensorReadings, selectedFacility, minute]);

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

  function handleOpenVehicle360(plateNumber: string) {
    setVehicleDetailState(null);
    setVehicle360Plate(plateNumber);
    setVehiclesSubView("profile360");
    setActiveTab("vehicles");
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
        ...placeOf(id),
        assignedUser: assignee,
        status: prev[id]?.status === "Resolved" ? "Resolved" : "In Progress",
      },
    }));
    toast.success(`Incident ${id} assigned to ${assignee}`);
  }

  /** The database uses the camera to decide who may see the change. */
  function placeOf(id: string) {
    const cameraId = socData.incidents.find((i) => i.id === id)?.cameraId;
    return cameraId ? { cameraId } : {};
  }

  function handleEscalateIncident(id: string) {
    setIncidentOverrides((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        ...placeOf(id),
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
        ...placeOf(id),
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
      assignedUser: currentUser?.fullName ?? "Chief Commander Davis",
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
  const demo = useDemoData();
  const cameraStats = useMemo(
    () => countOnlineCameras(scoped.cameras, healthById),
    [scoped.cameras, healthById],
  );

  /** The same menu buttons for the desktop sidebar and the phone menu. */
  const navButtons = (items: NavItem[]) =>
    items.map((item) => {
      const isTab = "tab" in item;
      const isActive = isTab && activeTab === item.tab;
      const label = isTab ? tabLabel(item.tab) : TOOLS[item.sheet].label;
      const Icon = isTab ? TAB_ICONS[item.tab] : TOOL_ICONS[item.sheet];
      const help = isTab ? MENU_HELP[item.tab] : TOOLS[item.sheet].help;
      const showIncidentBadge = isTab && item.tab === "incidents" && openIncidentCount > 0;
      const showOverstayBadge =
        !isGuard && isTab && item.tab === "safety" && overstayingVisitorsInside > 0;
      return (
        <button
          key={label}
          type="button"
          title={help}
          aria-current={isActive ? "page" : undefined}
          onClick={() => {
            if (isTab) setActiveTab(item.tab);
            else setUtilitySheet(item.sheet);
            setIsMobileDrawerOpen(false);
          }}
          className={`group/nav relative flex min-h-11 w-full lg:min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-sm lg:text-[13px] transition-all ${
            isActive
              ? "bg-sidebar-primary font-semibold text-sidebar-primary-foreground shadow-xs"
              : "text-sidebar-foreground/90 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          }`}
        >
          <Icon
            className={`size-4 shrink-0 transition-colors ${
              isActive
                ? "text-sidebar-primary-foreground"
                : "text-muted-foreground group-hover/nav:text-sidebar-accent-foreground"
            }`}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {showOverstayBadge && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                isActive ? "bg-white/20 text-white" : "bg-red-500/15 text-red-700 dark:text-red-300"
              }`}
              title={`${overstayingVisitorsInside} overstaying visitor(s)`}
            >
              {overstayingVisitorsInside}
            </span>
          )}
          {showIncidentBadge && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                isActive ? "bg-white/20 text-white" : "bg-red-500/15 text-red-700 dark:text-red-300"
              }`}
            >
              {openIncidentCount}
            </span>
          )}
        </button>
      );
    });

  const moreScreens = (groups: typeof navGroups) => (
    <details key={String(inMore)} open={inMore} className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-foreground lg:min-h-9 lg:text-[13px] [&::-webkit-details-marker]:hidden">
        <ChevronRight
          className="size-4 shrink-0 transition-transform group-open:rotate-90"
          aria-hidden="true"
        />
        More screens
      </summary>
      <div className="mt-2 space-y-3.5">
        {groups
          .filter((group) => group.items.length > 0)
          .map((group) => (
            <section key={group.title} aria-label={group.title}>
              <p className="mb-1 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.title}
              </p>
              <div className="space-y-0.5">{navButtons(group.items)}</div>
            </section>
          ))}
      </div>
    </details>
  );

  return (
    <div id="overview" className="min-h-screen bg-background text-foreground">
      <aside
        aria-label="Main navigation sidebar"
        className={`fixed inset-y-0 left-0 z-40 w-60 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground ${
          isFullScreenSoc ? "hidden" : "hidden lg:flex"
        }`}
      >
        <div className="flex h-14 items-center border-b border-sidebar-border px-4">
          <div className="flex items-center gap-2.5">
            <BrandLogo className="h-8" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-primary">ISI</p>
              <p className="truncate text-[11px] font-medium text-muted-foreground">
                Command Center
              </p>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 py-3.5 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
          <nav aria-label="Live operations navigation" className="space-y-3">
            {!isGuard ? (
              <div className="space-y-2.5">
                {ADMIN_DAILY_GROUPS.map((group) => {
                  const allowed = group.items.filter((i) =>
                    "tab" in i ? canOpenTab(i.tab) : canUseTool(i.sheet),
                  );
                  if (allowed.length === 0) return null;
                  return (
                    <details
                      key={group.title}
                      open
                      className="group/sec rounded-lg"
                      aria-label={group.title}
                    >
                      <summary className="mb-1 flex cursor-pointer list-none items-center justify-between rounded-md px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground [&::-webkit-details-marker]:hidden">
                        <span>{group.title}</span>
                        <ChevronRight
                          className="size-3.5 shrink-0 transition-transform group-open/sec:rotate-90"
                          aria-hidden="true"
                        />
                      </summary>
                      <div className="space-y-0.5">{navButtons(allowed)}</div>
                    </details>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-0.5">{navButtons(dailyItems)}</div>
            )}
            {moreScreens(moreGroups)}
          </nav>

          {provider === "supabase" && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" />
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  Supabase Live Sync
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                Real-time sync active across sites, visitors &amp; gates.
              </p>
            </div>
          )}

          <div
            className={`rounded-lg border border-sidebar-border bg-sidebar-accent p-3 ${provider === "supabase" || !["apps_script", "apps_script_error"].includes(syncMode) ? "hidden" : ""}`}
          >
            <div className="flex items-center gap-2">
              <span
                className={`size-2 rounded-sm ${
                  syncMode === "apps_script" ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              <span className="text-xs font-semibold">
                {syncMode === "apps_script"
                  ? "Google Sheets Live"
                  : syncMode === "apps_script_error"
                    ? "Sync needs attention"
                    : "Local Data Ready"}
              </span>
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {syncMode === "apps_script"
                ? "Camera and vehicle data synchronized."
                : syncMode === "apps_script_error"
                  ? "Cloud sync is unavailable; local operations remain active."
                  : "Operations data is available on this device."}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsLoginModalOpen(true)}
          className="flex items-center gap-2.5 border-t border-sidebar-border px-3 py-3 text-left hover:bg-sidebar-accent"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
            {(currentUser?.fullName ?? "OP")
              .split(" ")
              .map((part) => part[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold">
              {currentUser?.fullName ?? "Operator"}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {ROLE_DEFINITIONS[activeRole].title}
            </span>
          </span>
          <Settings className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </button>
      </aside>

      <div className={isFullScreenSoc ? "" : "lg:pl-60"}>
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
                {/* On a wide screen the menu beside this already shows it. */}
                <span className="flex lg:hidden">
                  <BrandLogo className="h-8" />
                </span>
                <div className="hidden sm:block">
                  <p className="text-sm font-bold text-primary">ISI</p>
                  <p className="text-xs text-muted-foreground">Gates, vehicles and visitors</p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => setIsGlobalSearchOpen(true)}
                aria-label="Unified Intelligence Search"
              >
                <Search className="size-3.5 text-primary" aria-hidden="true" />
                <span className="hidden md:inline">Global Search</span>
                <kbd className="hidden rounded border border-border px-1 font-mono text-[10px] text-muted-foreground xl:inline">
                  Ctrl+K
                </kbd>
              </Button>

              <Button
                type="button"
                variant={isFullScreenSoc ? "default" : "ghost"}
                size="icon"
                className="hidden size-8 lg:inline-flex"
                aria-label={
                  isFullScreenSoc ? "Exit Full-Screen SOC Mode" : "Full-Screen Command Center Mode"
                }
                title={
                  isFullScreenSoc ? "Exit Full-Screen Mode" : "Full-Screen Command Center Mode"
                }
                onClick={() => setIsFullScreenSoc((v) => !v)}
              >
                {isFullScreenSoc ? (
                  <Minimize2 className="size-4" />
                ) : (
                  <Maximize2 className="size-4" />
                )}
              </Button>
              {/* Quick System & Hardware Slide-Over Menu */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                    <Wrench className="size-3.5 text-primary" aria-hidden="true" />
                    <span className="hidden sm:inline">System &amp; Tools</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  {TOOL_GROUPS.map((group, i) => (
                    <Fragment key={group.title}>
                      {i > 0 && <DropdownMenuSeparator />}
                      <DropdownMenuLabel className="text-xs text-muted-foreground">
                        {group.title}
                      </DropdownMenuLabel>
                      {i === 0 && canAnalyzeVideo && (
                        <DropdownMenuItem onClick={() => setIsVideoDialogOpen(true)}>
                          <FileVideo2 className="mr-2 size-4" />
                          {ANALYZE_VIDEO.label}
                        </DropdownMenuItem>
                      )}
                      {group.items.filter(canUseTool).map((id) => {
                        const Icon = TOOL_ICONS[id];
                        return (
                          <DropdownMenuItem key={id} onClick={() => setUtilitySheet(id)}>
                            <Icon className="mr-2 size-4" />
                            {TOOLS[id].label}
                          </DropdownMenuItem>
                        );
                      })}
                    </Fragment>
                  ))}
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-xs text-muted-foreground">
                      Demo &amp; Testing
                    </DropdownMenuLabel>
                    <DropdownMenuItem onClick={demo.toggle}>
                      <FlaskConical className="mr-2 size-4" />
                      <span className="flex-1">
                        {demo.isOn ? "Remove demo data" : "Load demo data"}
                      </span>
                      <span
                        className={`size-2 rounded-full ${demo.isOn ? "bg-amber-500" : "bg-muted-foreground/40"}`}
                        aria-hidden="true"
                      />
                    </DropdownMenuItem>
                  </>
                  {canInstall && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => void promptPwaInstall()}>
                        <Download className="mr-2 size-4" />
                        Install app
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
                  <Sun className="size-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                )}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => setIsLoginModalOpen(true)}
              >
                <UserRound className="size-3.5 text-primary" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Account</span>
              </Button>
            </div>
          </div>

          {/* Compact Breadcrumb, Site Filter, Quick Search & Menu Guide */}
          <div className="border-t border-border/50 bg-ops-panel/80">
            <div className="mx-auto flex max-w-[1680px] flex-col gap-2 px-3 py-1.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
              <div className="flex min-w-0 items-center gap-2 text-xs">
                <span className="truncate font-medium text-muted-foreground">
                  {selectedFacility?.name ?? "All locations"}
                </span>
                <span aria-hidden="true" className="text-border">
                  /
                </span>
                <span className="truncate font-semibold text-foreground">
                  {tabLabel(activeTab)}
                </span>
                <button
                  type="button"
                  title="What each menu does"
                  className="ml-1 inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium text-primary/90 transition-colors hover:bg-accent hover:text-primary"
                  onClick={() => setIsGuideOpen(true)}
                >
                  <CircleHelp className="size-3.5" aria-hidden="true" />
                  <span className="sr-only sm:not-sr-only lg:sr-only xl:not-sr-only">
                    What each menu does
                  </span>
                </button>
                <DemoChip />
              </div>
              <div className="flex w-full items-center gap-2 lg:w-auto">
                <div className="min-w-0 flex-1">
                  <LocationSelector />
                </div>
                <div className="relative min-w-0 flex-1 lg:w-64">
                  <Input
                    id="header-event-search"
                    autoComplete="off"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search plate, visitor, gate..."
                    aria-label="Search vehicle or gate events"
                    className="h-8 bg-card text-xs sm:text-sm"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Primary SOC Navigation remains visible on small screens; desktop uses the sidebar. */}
          <div className="hidden border-t border-border/60 bg-background/80 sm:block lg:hidden">
            <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
              <nav
                role="tablist"
                aria-label="Primary SOC Navigation"
                className="flex items-center gap-1 overflow-x-auto py-1.5"
              >
                {SOC_PRIMARY_TABS.filter((tab) => canOpenTab(tab.id)).map((tab) => {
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
                      <span>{tabLabel(tab.id)}</span>
                      {badge !== null && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                            isActive
                              ? "bg-primary-foreground/20 text-primary-foreground"
                              : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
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
                  <ShieldCheck
                    className="size-3.5 text-emerald-700 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  {syncMode === "apps_script" ? "Apps Script Sync" : "Live SOC"}
                </span>
                <span>{clock} IST</span>
              </div>
            </div>
          </div>
        </header>

        {/* Phone menu: the same groups as the desktop sidebar */}
        <Sheet open={isMobileDrawerOpen} onOpenChange={setIsMobileDrawerOpen}>
          <SheetContent
            side="left"
            className="w-[19rem] max-w-[85vw] overflow-y-auto p-3 lg:hidden"
          >
            <SheetHeader className="px-2.5 text-left">
              <SheetTitle className="text-primary">ISI</SheetTitle>
              <SheetDescription>Choose a screen to open.</SheetDescription>
            </SheetHeader>
            <nav aria-label="Phone menu" className="mt-3 space-y-4">
              <div>{navButtons(dailyItems)}</div>
              {moreScreens([...moreGroups, { title: "System & Tools", items: otherTools }])}
              {[
                ...(canAnalyzeVideo
                  ? [
                      {
                        ...ANALYZE_VIDEO,
                        icon: FileVideo2,
                        open: () => setIsVideoDialogOpen(true),
                      },
                    ]
                  : []),
                {
                  label: "What each menu does",
                  icon: CircleHelp,
                  open: () => setIsGuideOpen(true),
                },
                ...(canInstall
                  ? [
                      {
                        label: "Install app",
                        icon: Download,
                        open: () => void promptPwaInstall(),
                      },
                    ]
                  : []),
              ].map(({ label, icon: Icon, open }) => (
                <button
                  key={label}
                  type="button"
                  className="!mt-0 flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm hover:bg-sidebar-accent"
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    open();
                  }}
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </nav>
          </SheetContent>
        </Sheet>

        {/* Main Content Workspace — ONLY ONE TAB VISIBLE AT A TIME */}
        <main className="mx-auto max-w-[1680px] px-3 pb-24 pt-3 sm:px-6 sm:pt-4 lg:px-8 lg:pb-10">
          <OfflineBar />
          <SharedDataNotice />
          {activeTab === "command" && isGuard && (
            <GuardHome
              onOpen={(screen) => {
                if (screen === "visitors") setActiveTab("visitors");
                else if (screen === "ids") setActiveTab("kyc");
                else if (screen === "areas" || screen === "ambulances" || screen === "emergency")
                  setActiveTab(screen);
                else if (screen === "plates") setUtilitySheet("vehicle-registry");
                else if (screen === "cameras") setUtilitySheet("camera-wall");
                else setUtilitySheet("mobile-capture");
              }}
            />
          )}
          {activeTab === "command" && !isGuard && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/80 bg-card p-2.5 shadow-xs">
                <div className="flex max-w-full items-center gap-2 overflow-x-auto py-0.5 [scrollbar-width:none] sm:flex-wrap">
                  <span className="hidden px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:inline">
                    Quick actions
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveTab("visitors")}
                  >
                    <UserCheck className="size-4" aria-hidden="true" />
                    Visitors
                  </Button>
                  <VisitorQrButton />
                  {canOpenTab("all-sites") && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setActiveTab("all-sites")}
                    >
                      <Building className="size-4" aria-hidden="true" />
                      All Sites
                    </Button>
                  )}
                  {canUseTool("camera-wall") && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setUtilitySheet("camera-wall")}
                    >
                      <Camera className="size-4" aria-hidden="true" />
                      Live Cameras
                    </Button>
                  )}
                  {canOpenTab("reports") && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setActiveTab("reports")}
                    >
                      <FileSpreadsheet className="size-4" aria-hidden="true" />
                      Reports
                    </Button>
                  )}
                </div>
                {INTEGRATION_NEEDS.some(hasPermission) && (
                  <Button size="sm" variant="outline" className="lg:ml-auto" asChild>
                    <a href={INTEGRATION_URL} target="_blank" rel="noreferrer">
                      Setup, Integration & Control Room
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  </Button>
                )}
              </div>
              <CommandCenterTab
                title="Command Center"
                locationName={selectedFacility?.name ?? "All locations"}
                counts={counts}
                devices={devices}
                hourly={hourly}
                cameras={scoped.cameras}
                incidents={socData.incidents}
                detections={scoped.detections}
                visits={scoped.visits}
                alerts={scoped.securityAlerts}
                zones={localCrowd}
                healthById={healthById}
                sensorTable={() =>
                  tableOf(
                    sensors.filter(
                      (x) => !selectedFacility || x.facilityId === selectedFacility.id,
                    ),
                    [
                      ["Kind", () => "Sensor"],
                      ["Device", (x) => x.deviceId],
                      ["Name", (x) => x.name],
                      ["Status", (x) => sensorConnectivity(x, sensorReadings).replace(/_/g, " ")],
                      [
                        "Last seen",
                        (x) => detailTime(latestReading(sensorReadings, x.id)?.recordedAt),
                      ],
                    ],
                  )
                }
                locations={selectedFacility ? [] : locationSummaries}
                people={localCrowd.length > 0 ? peopleOnSite(localCrowd) : null}
                visitorsInside={visitorsInside}
                visitorsNote={visitorsNote}
                visitorsAlert={overstayingVisitorsInside > 0}
                overstayingCount={overstayingVisitorsInside}
                mapSites={mapSites}
                selectedLocationId={selectedFacility?.id ?? null}
                unassignedCameraCount={
                  cameras.filter((c) => !facilityForCamera(facilities, c.cameraId)).length
                }
                onWatchCamera={handleWatchCameraLive}
                onOpenIncidents={() => setActiveTab("incidents")}
                onOpenSafety={() => setActiveTab("safety")}
                onOpenVisitors={() => setActiveTab("visitors")}
                onAcknowledge={(id) =>
                  handleAssignIncident(id, currentUser?.fullName ?? "Duty operator")
                }
                onSelectLocation={selectFacility}
                onOpenLocations={() => setActiveTab("locations")}
              />
            </div>
          )}

          {activeTab === "locations" && (
            <LocationsTab
              locations={locationSummaries}
              mapSites={mapSites}
              onOpenMasterData={() => setActiveTab("facilities")}
            />
          )}

          {activeTab === "sensors" && (
            <div className="space-y-4">
              <SubTabs
                label="Sensors view"
                tabs={[
                  ["sensors", "IoT & Sensors"],
                  ["commandpost", "Handover & Devices"],
                ]}
                value={sensorsSubView}
                onChange={setSensorsSubView}
              />
              {sensorsSubView === "sensors" ? (
                <SensorsTab />
              ) : (
                <CommandPostAndDevicePanel
                  onEmergencyEscalate={(reason) =>
                    handleCreateCustomIncident({
                      category: "Gate Emergency Escalation",
                      classification: "Security Incidents",
                      severity: "Critical",
                      vehicleNumber: "SITE-WIDE",
                      cameraId: cameras[0]?.cameraId ?? "CAM-01",
                      description: `Command Post Emergency Escalation: ${reason}`,
                    })
                  }
                />
              )}
            </div>
          )}
          {activeTab === "crowd" && <CrowdTab />}
          {activeTab === "visitors" && (
            <div className="space-y-4">
              <SubTabs
                label="Visitor view"
                tabs={[
                  ["tracking", "Live Tracking"],
                  ["lifecycle360", "Visitor 360° & Parking"],
                ]}
                value={visitorsSubView}
                onChange={setVisitorsSubView}
              />
              {visitorsSubView === "tracking" ? (
                <VisitorsTab
                  searchTerm={searchTerm}
                  onOpenKyc={() => setActiveTab("kyc")}
                  onOpenSafety={() => setActiveTab("safety")}
                />
              ) : (
                <Visitor360AndLifecyclePanel
                  incidents={socData.incidents}
                  onSelectVehicle={handleOpenVehicle360}
                />
              )}
            </div>
          )}
          {activeTab === "registrations" && <RegistrationsTab />}
          {activeTab === "kyc" && <KycTab />}
          <OverstayWatcher />
          {activeTab === "all-sites" && (
            <AllSitesTab
              locations={locationSummaries}
              canOpen={canOpenTab}
              onOpen={(tab, facilityId) => {
                if (facilityId) selectFacility(facilityId);
                setActiveTab(tab);
              }}
            />
          )}
          {activeTab === "safety" && <OccupancyTab />}
          {activeTab === "areas" && <AreasTab />}
          {activeTab === "equipment" && <EquipmentTab />}
          {activeTab === "compliance" && (
            <ComplianceTab
              onOpenRules={canOpenTab("site-rules") ? () => setActiveTab("site-rules") : undefined}
            />
          )}
          {activeTab === "ambulances" && <AmbulanceTab />}
          {activeTab === "canteen" && <CanteenTab />}
          {activeTab === "security-checks" && <SecurityChecksTab />}
          {activeTab === "emergency" && <EmergencyTab />}
          {activeTab === "site-rules" && <SiteRulesTab />}

          {activeTab === "operations" && (
            <SocOperationsTab
              clock={clock}
              dutyName={currentUser?.fullName ?? "On duty"}
              dutyRole={ROLE_DEFINITIONS[activeRole].title}
              kpis={socData.commandData.kpis}
              kpiTable={(id) => {
                const groups = vehicleGroups({
                  visits: scoped.visits,
                  detections: scoped.detections,
                  timeZone,
                });
                if (id === "rejected_denied" || id === "security_compliance")
                  return incidentTable(socData.incidents);
                if (id === "avg_waiting_time")
                  return tableOf(socData.commandData.gatePerformance.gates, [
                    ["Gate", (g) => g.name],
                    ["Zone", (g) => g.zone],
                    ["Waiting now", (g) => g.queueLength],
                    ["Average wait", (g) => waitText(g.avgWaitSeconds)],
                    ["In", (g) => g.inCount],
                    ["Out", (g) => g.outCount],
                  ]);
                if (id === "avg_stay_duration")
                  return movementTable(scoped.visits.filter((v) => v.durationMinutes !== null));
                if (id === "gate_entries") return movementTable(groups.checkedIn);
                if (id === "gate_exits") return movementTable(groups.checkedOut);
                if (id === "current_onsite") return movementTable(groups.inside);
                return movementTable([...new Set([...groups.checkedIn, ...groups.checkedOut])]);
              }}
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
              onOpenReports={() => setActiveTab("reports")}
              onOpenHeatMaps={() => setActiveTab("analytics")}
              onOpenMobileCapture={() => setUtilitySheet("mobile-capture")}
              onSelectKpi={(kpi) => {
                if (kpi.id === "rejected_denied" || kpi.id === "security_compliance") {
                  setActiveTab("incidents");
                } else if (kpi.id === "avg_waiting_time") {
                  setUtilitySheet("barrier-gates");
                } else if (kpi.id === "avg_stay_duration") {
                  setActiveTab("analytics");
                } else {
                  setActiveTab("vehicles");
                }
              }}
              onAddCamera={() => {
                setEditingCamera(null);
                setIsQuickAddCameraOpen(true);
              }}
              canAddCamera={hasPermission("cameras:manage")}
              onAnalyzeVideo={() => setIsVideoDialogOpen(true)}
              onCheckHealth={runHealthSweepNow}
            />
          )}

          {activeTab === "vehicles" && (
            <div className="space-y-4">
              <SubTabs
                label="Vehicle view"
                tabs={[
                  ["directory", "Vehicle Directory"],
                  ["profile360", "Vehicle 360°"],
                ]}
                value={vehiclesSubView}
                onChange={setVehiclesSubView}
              />
              {vehiclesSubView === "directory" ? (
                <SocVehiclesTab
                  vehicleRows={socData.vehicleRows}
                  searchTerm={searchTerm}
                  onSearchTermChange={setSearchTerm}
                  onSelectVehicle={(plate) => handleOpenVehicleDetail(plate, "overview")}
                  onOpenRegistryDrawer={() => setUtilitySheet("vehicle-registry")}
                  onOpenBlacklistDrawer={() => setUtilitySheet("blacklist")}
                />
              ) : (
                <Vehicle360Profile
                  initialPlate={vehicle360Plate}
                  incidents={socData.incidents}
                  onInspectDetection={(det) => setSelectedDetection(det)}
                />
              )}
            </div>
          )}

          {activeTab === "incidents" && (
            <div className="mb-4">
              <SubTabs
                label="Incident view"
                tabs={[
                  ["list", "Incidents"],
                  ["cases", "Cases & evidence"],
                ]}
                value={incidentsSubView}
                onChange={setIncidentsSubView}
              />
            </div>
          )}
          {activeTab === "incidents" && incidentsSubView === "cases" && (
            <IncidentCasesPanel incidents={socData.incidents} />
          )}
          {activeTab === "incidents" && incidentsSubView === "list" && (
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
              visits={scoped.visits}
              cameras={scoped.cameras}
              healthById={healthById}
              timeZone={timeZone}
            />
          )}

          {activeTab === "timeline" && (
            <div className="space-y-4">
              <SubTabs
                label="Timeline view"
                tabs={[
                  ["timeline", "Event Timeline"],
                  ["investigation", "Investigations"],
                ]}
                value={timelineSubView}
                onChange={setTimelineSubView}
              />
              {timelineSubView === "timeline" ? (
                <SocTimelineTab
                  events={socData.timelineEvents}
                  initialVehicleFilter={timelineVehicleFilter}
                  onSelectVehicle={(plate) => handleOpenVehicleDetail(plate, "overview")}
                  onSelectGateCamera={(camId) => setSelectedGateCameraId(camId)}
                />
              ) : (
                <InvestigationWorkspace
                  incidents={socData.incidents}
                  onSelectVehicle360={handleOpenVehicle360}
                />
              )}
            </div>
          )}

          {activeTab === "rules" && (
            <div className="space-y-4">
              <SubTabs
                label="Rules view"
                tabs={[
                  ["policies", "Rules"],
                  ["mismatch", "Mismatch checks"],
                ]}
                value={rulesSubView}
                onChange={setRulesSubView}
              />
              {rulesSubView === "mismatch" ? (
                <MismatchVerificationPanel onSelectVehicle={handleOpenVehicle360} />
              ) : (
                <SocRulesTab
                  policies={policies}
                  onTogglePolicy={handleTogglePolicy}
                  onAddPolicy={handleAddPolicy}
                />
              )}
            </div>
          )}

          {activeTab === "reports" && (
            <SocReportsTab
              incidents={socData.incidents}
              gateMetrics={socData.commandData.gatePerformance.gates}
              cameraScope={cameraScope}
              locationName={selectedFacility?.name}
            />
          )}

          {activeTab === "calendar" && (
            <FacilityMonitoringPlatform
              mapSites={mapSites}
              key="calendar"
              initialSubTab="calendar"
              cameraScope={cameraScope}
            />
          )}

          {activeTab === "heatmap" && (
            <FacilityMonitoringPlatform
              mapSites={mapSites}
              key="heatmap"
              initialSubTab="heatmap"
              cameraScope={cameraScope}
            />
          )}

          {activeTab === "facilities" && (
            <FacilityMonitoringPlatform
              mapSites={mapSites}
              key="facilities"
              initialSubTab="facilities"
              cameraScope={cameraScope}
            />
          )}

          {activeTab === "master" && (
            <div className="space-y-4">
              <SubTabs
                label="Master data view"
                tabs={[
                  ["enterprise", "People & Vehicles"],
                  ["facilities", "Sites & Cameras"],
                ]}
                value={masterSubView}
                onChange={setMasterSubView}
              />
              {masterSubView === "enterprise" ? (
                <MasterDataPanel onSelectVehicle={handleOpenVehicle360} />
              ) : (
                <FacilityMonitoringPlatform
                  mapSites={mapSites}
                  key="master"
                  initialSubTab="master"
                  cameraScope={cameraScope}
                />
              )}
            </div>
          )}
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile quick navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-card/95 backdrop-blur-md lg:hidden"
          style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
        >
          <div className="grid grid-cols-5 gap-1 px-2 py-1.5">
            {[
              {
                label: isGuard ? "Home" : "Command",
                icon: LayoutDashboard,
                tab: "command" as const,
              },
              { label: "Live", icon: Camera, onClick: () => setUtilitySheet("camera-wall") },
              canOpenTab("incidents")
                ? { label: "Incidents", icon: AlertTriangle, tab: "incidents" as const }
                : { label: "Visitors", icon: UserCheck, tab: "visitors" as const },
              isGuard
                ? {
                    label: "Vehicles",
                    icon: Car,
                    onClick: () => setUtilitySheet("vehicle-registry"),
                  }
                : { label: "Sites", icon: MapPin, tab: "locations" as const },
              { label: "More", icon: Menu, onClick: () => setIsMobileDrawerOpen(true) },
            ].map(({ label, icon: Icon, tab, onClick }) => {
              const active = tab !== undefined && activeTab === tab;
              return (
                <button
                  key={label}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={onClick ?? (() => tab && setActiveTab(tab))}
                  className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-medium ${
                    active ? "bg-primary/12 text-primary" : "text-muted-foreground"
                  }`}
                >
                  <Icon className="size-5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      <MenuGuideDialog open={isGuideOpen} onOpenChange={setIsGuideOpen} groups={guideGroups} />

      {/* Focused Slide-Over Sheet for Infrastructure & Field Tools */}
      <Sheet open={Boolean(utilitySheet)} onOpenChange={(o) => !o && setUtilitySheet(null)}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto p-4 sm:max-w-3xl sm:p-6 lg:max-w-5xl"
        >
          {utilitySheet && (
            <>
              <SheetHeader className="mb-4 border-b border-border/70 pb-3 pr-8">
                <SheetTitle>{TOOLS[utilitySheet].label}</SheetTitle>
                <SheetDescription className="text-sm">{TOOLS[utilitySheet].help}</SheetDescription>
              </SheetHeader>

              {/* The title above already names the tool. */}
              <div className="[&_[data-page-help]]:sr-only [&_h1]:sr-only">
                {utilitySheet === "camera-wall" && (
                  <>
                    <PhoneStreamsPanel />
                    <MultiCameraWall
                      clock={clock}
                      cameraScope={cameraScope}
                      onAddCamera={() => {
                        setEditingCamera(null);
                        setIsQuickAddCameraOpen(true);
                      }}
                      onOpenMobileCapture={() => setUtilitySheet("mobile-capture")}
                      onInspectCamera={(cam) => setInspectCameraId(cam.id)}
                      onSelectGate={(cam) => setSelectedGateCameraId(cam.cameraId)}
                    />
                  </>
                )}
                {utilitySheet === "mobile-capture" && (
                  <MobileCapturePWA
                    onSelectVehicle={(plate) => handleOpenVehicleDetail(plate, "videos")}
                  />
                )}
                {utilitySheet === "recordings" && (
                  <RecordingsLibraryPanel
                    onSelectVehicle={(plate, tab) =>
                      handleOpenVehicleDetail(plate, tab ?? "videos")
                    }
                    onSelectGateCamera={(camId) => setSelectedGateCameraId(camId)}
                  />
                )}
                {utilitySheet === "camera-management" && (
                  <CameraManagementPanel onWatchCameraLive={handleWatchCameraLive} />
                )}
                {utilitySheet === "camera-health" && (
                  <CameraHealthPanel
                    onFocusCamera={handleWatchCameraLive}
                    readOnly={!hasPermission("cameras:manage")}
                  />
                )}
                {utilitySheet === "barrier-gates" && (
                  <BarrierGatePanel gateMetrics={socData.commandData.gatePerformance.gates} />
                )}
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
                {utilitySheet === "staff" &&
                  (provider === "supabase" ? <StaffAccessPanel /> : <SheetStaffPanel />)}
                {utilitySheet === "operator-profile" && (
                  <div className="space-y-5">
                    <OperatorProfilePanel />
                  </div>
                )}
                {utilitySheet === "system-settings" && <SystemSettingsPanel />}
              </div>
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
        onOpenFull360={handleOpenVehicle360}
        onSelectGateCamera={(camId) => {
          setVehicleDetailState(null);
          setSelectedGateCameraId(camId);
        }}
        onSelectIncident={() => {
          setVehicleDetailState(null);
          setActiveTab("incidents");
        }}
      />

      <GlobalIntelligenceSearchDialog
        open={isGlobalSearchOpen}
        onOpenChange={setIsGlobalSearchOpen}
        incidents={socData.incidents}
        onSelectVehicle360={handleOpenVehicle360}
        onSelectFacility={(facId) => selectFacility(facId)}
        onOpenIncidents={() => setActiveTab("incidents")}
        onOpenVisitor360={() => {
          setVisitorsSubView("lifecycle360");
          setActiveTab("visitors");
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

      <AccountDialog open={isLoginModalOpen} onOpenChange={setIsLoginModalOpen} />
      <SecurityAlertModal />
    </div>
  );
}

export function OperationsDashboard({
  initialTab,
  demoByDefault = false,
  withLogins = false,
}: {
  initialTab?: SocPrimaryTab;
  /** Fills the screens with labelled sample data until someone removes it. */
  demoByDefault?: boolean;
  /** Asks for the Admin login first. */
  withLogins?: boolean;
}) {
  return (
    <PlatformProviders withLogins={withLogins}>
      {demoByDefault && <DemoDataByDefault />}
      <OperationsDashboardContent {...(initialTab ? { initialTab } : {})} />
    </PlatformProviders>
  );
}
