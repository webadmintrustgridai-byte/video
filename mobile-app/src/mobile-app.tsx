import {
  AlertTriangle,
  Ambulance,
  ArrowLeft,
  Camera,
  Car,
  ClipboardList,
  Database,
  DoorOpen,
  Download,
  House,
  IdCard,
  Laptop,
  Moon,
  Siren,
  Sun,
  TimerReset,
  UserRound,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

import { AccountDialog } from "@/components/anpr/account-dialog";
import { AmbulanceTab } from "@/components/anpr/ambulance-tab";
import { AreasTab } from "@/components/anpr/areas-tab";
import { EmergencyTab } from "@/components/anpr/emergency-tab";
import { EquipmentTab } from "@/components/anpr/equipment-tab";
import { OccupancyTab } from "@/components/anpr/occupancy-tab";
import { DetailsDialog } from "@/components/anpr/ops-details";
import { OverstayWatcher } from "@/components/anpr/overstay-watcher";
import { BrandLogo } from "@/components/anpr/app-brand";
import { CommandPostAndDevicePanel } from "@/components/anpr/command-post-handover";
import { DemoChip, DemoDataByDefault } from "@/components/anpr/demo-data-bar";
import { GatewaySettingsPanel } from "@/components/anpr/gateway-settings-panel";
import { AlertList, HomeTiles } from "@/components/anpr/guard-home";
import { KycTab } from "@/components/anpr/kyc-tab";
import { LocationSelector } from "@/components/anpr/location-selector";
import { MobileCapturePWA } from "@/components/anpr/mobile-capture-pwa";
import { PlatformProviders } from "@/components/anpr/platform-providers";
import { OfflineBar } from "@/components/anpr/pwa-bar";
import { VisitorQrButton } from "@/components/anpr/registration-links";
import { SharedDataNotice } from "@/components/anpr/shared-data-notice";
import { VehicleDetailDrawer } from "@/components/anpr/vehicle-detail-drawer";
import { VehicleRegistryPanel } from "@/components/anpr/vehicle-registry-panel";
import { VisitorsTab } from "@/components/anpr/visitors-tab";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { useAuth } from "@/lib/anpr/auth-context";
import { useFacilities } from "@/lib/anpr/facility-context";
import { promptPwaInstall, usePwaStatus } from "@/lib/anpr/pwa-service";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { detailTime, movementTable, tableOf, visitorTable } from "@/lib/anpr/detail-table";
import { useOpenAlerts, type OpenAlert } from "@/lib/anpr/use-open-alerts";
import { isOverstaying } from "@/lib/anpr/visitor-engine";

type Screen =
  | "home"
  | "visitors"
  | "ids"
  | "capture"
  | "vehicles"
  | "alerts"
  | "handover"
  | "sheets"
  | "safety"
  | "areas"
  | "equipment"
  | "ambulances"
  | "emergency";

const SCREEN_TITLES: Partial<Record<Screen, string>> = {
  ids: "ID Verification",
  safety: "Safety & Overstay",
  areas: "Areas & Permits",
  equipment: "Equipment",
  ambulances: "Ambulances & Emergency Vehicles",
  emergency: "Emergency Roll Call",
  handover: "Command Post & Handover",
  sheets: "Connections",
};

const NAV: { id: Screen; label: string; icon: LucideIcon }[] = [
  { id: "home", label: "Home", icon: House },
  { id: "visitors", label: "Visitors", icon: UserCheck },
  { id: "capture", label: "Capture", icon: Camera },
  { id: "vehicles", label: "Vehicles", icon: Car },
  { id: "alerts", label: "Alerts", icon: AlertTriangle },
];

function Home({ open, alerts }: { open: (screen: Screen) => void; alerts: OpenAlert[] }) {
  const alertCount = alerts.length;
  const [shown, setShown] = useState<"visitors" | "vehicles" | "alerts" | null>(null);
  const { visitors } = useSiteOps();
  const { activeVisits } = useRegistry();
  const { selectedFacility, facilities } = useFacilities();
  const { canInstall } = usePwaStatus();
  const { hasPermission, provider } = useAuth();
  const here = visitors.filter((v) => !selectedFacility || v.facilityId === selectedFacility.id);
  const insideHere = here.filter((v) => v.status === "inside");
  const visitorsInside = insideHere.length;
  const visitorsExpected = here.filter((v) => v.status === "expected").length;
  const femaleInside = insideHere.filter((v) => v.extra?.gender === "Female").length;
  const maleInside = insideHere.filter((v) => v.extra?.gender === "Male").length;
  const overstayingInside = insideHere.filter((v) => isOverstaying(v)).length;

  const gateTiles: { id: Screen; title: string; text: string; icon: LucideIcon }[] = [
    {
      id: "visitors",
      title: "Visitors",
      text: `${visitorsInside} inside (${femaleInside}F · ${maleInside}M), ${visitorsExpected} expected`,
      icon: UserCheck,
    },
    { id: "ids", title: "Check an ID", text: "Record that you saw it", icon: IdCard },
    { id: "capture", title: "Photo or video", text: "Record something at the gate", icon: Camera },
    {
      id: "vehicles",
      title: "Vehicles",
      text: `${activeVisits.length} inside, all sites`,
      icon: Car,
    },
  ];

  const safetyTiles: { id: Screen; title: string; text: string; icon: LucideIcon }[] = [
    {
      id: "safety",
      title: "Safety & Overstay",
      text:
        overstayingInside > 0
          ? `${overstayingInside} overstaying · ${femaleInside}F · ${maleInside}M inside`
          : "Who is inside, until when",
      icon: TimerReset,
    },
    { id: "areas", title: "Areas", text: "Who goes in and out", icon: DoorOpen },
    { id: "equipment", title: "Equipment", text: "What was brought in", icon: Laptop },
    { id: "ambulances", title: "Ambulance", text: "Coming, inside or gone", icon: Ambulance },
    { id: "emergency", title: "Emergency", text: "Count everyone inside", icon: Siren },
    {
      id: "alerts",
      title: "Alerts",
      text: alertCount === 0 ? "Nothing new" : `${alertCount} not seen yet`,
      icon: AlertTriangle,
    },
    {
      id: "handover",
      title: "Shift Handover",
      text: "Handover notes & device health",
      icon: ClipboardList,
    },
    ...(hasPermission("settings:manage")
      ? [
          {
            id: "sheets" as const,
            title: "Connections",
            text: "Database & video gateway",
            icon: Database,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">What do you need to do?</h1>
          <p className="text-xs text-muted-foreground">{selectedFacility?.name ?? "All sites"}</p>
        </div>
        {provider === "supabase" && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            Live Sync
          </span>
        )}
      </div>

      {/* Live At-a-Glance Strip */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setShown("visitors")}
          className="rounded-xl border border-border/80 bg-card p-3 text-center shadow-xs transition-colors hover:border-primary/60"
        >
          <p className="text-xs text-muted-foreground">Visitors in</p>
          <p className="mt-0.5 text-2xl font-bold tabular-nums">{visitorsInside}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {femaleInside}F · {maleInside}M
            {overstayingInside > 0 && (
              <span className="ml-1 font-semibold text-rose-600 dark:text-rose-400">
                · {overstayingInside} over
              </span>
            )}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setShown("vehicles")}
          className="rounded-xl border border-border/80 bg-card p-3 text-center shadow-xs transition-colors hover:border-primary/60"
        >
          <p className="text-xs text-muted-foreground">Vehicles in</p>
          <p className="mt-0.5 text-2xl font-bold tabular-nums">{activeVisits.length}</p>
        </button>
        <button
          type="button"
          onClick={() => setShown("alerts")}
          className="rounded-xl border border-border/80 bg-card p-3 text-center shadow-xs transition-colors hover:border-primary/60"
        >
          <p className="text-xs text-muted-foreground">Open alerts</p>
          <p
            className={`mt-0.5 text-2xl font-bold tabular-nums ${
              alertCount > 0 ? "text-orange-700 dark:text-orange-300" : ""
            }`}
          >
            {alertCount}
          </p>
        </button>
      </div>

      {shown && (
        <DetailsDialog
          title={{ visitors: "Visitors in", vehicles: "Vehicles in", alerts: "Open alerts" }[shown]}
          value={
            { visitors: visitorsInside, vehicles: activeVisits.length, alerts: alertCount }[shown]
          }
          table={
            shown === "visitors"
              ? visitorTable(insideHere, (id) => facilities.find((f) => f.id === id)?.name ?? "")
              : shown === "vehicles"
                ? movementTable(activeVisits)
                : tableOf(alerts, [
                    ["Alert", (a) => a.title],
                    ["What to do", (a) => a.text],
                    ["Place", (a) => a.place],
                    ["Time", (a) => detailTime(a.at)],
                  ])
          }
          onClose={() => setShown(null)}
          onOpenPage={() => open(shown)}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <VisitorQrButton />
        {canInstall && (
          <Button
            type="button"
            variant="outline"
            className="h-10"
            onClick={() => void promptPwaInstall()}
          >
            <Download className="size-4" aria-hidden="true" />
            Install app
          </Button>
        )}
      </div>

      <section aria-label="Gate Desk" className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Gate Desk
        </h2>
        <HomeTiles
          tiles={gateTiles.map(({ id, ...tile }) => ({ ...tile, onOpen: () => open(id) }))}
        />
      </section>

      <section aria-label="Site Safety and Operations" className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Site Safety &amp; Operations
        </h2>
        <HomeTiles
          tiles={safetyTiles.map(({ id, ...tile }) => ({ ...tile, onOpen: () => open(id) }))}
        />
      </section>

      <DemoChip />
    </div>
  );
}

function Alerts({ alerts }: { alerts: OpenAlert[] }) {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Alerts</h1>
      <p className="text-sm text-muted-foreground">
        Mark an alert as seen once you have looked at it. Full incident work is in the web app.
      </p>
      <AlertList alerts={alerts} />
    </div>
  );
}

function Screens() {
  const [screen, setScreen] = useState<Screen>("home");
  const [accountOpen, setAccountOpen] = useState(false);
  const [selectedPlate, setSelectedPlate] = useState<string | null>(null);
  const [isLightMode, setIsLightMode] = useState(() =>
    typeof window === "undefined" ? true : localStorage.getItem("gatewatch_theme") !== "dark",
  );
  useEffect(() => {
    document.documentElement.classList.toggle("dark", !isLightMode);
    document.documentElement.classList.toggle("light", isLightMode);
  }, [isLightMode]);
  const toggleTheme = () => {
    const next = !isLightMode;
    setIsLightMode(next);
    localStorage.setItem("gatewatch_theme", next ? "light" : "dark");
  };
  const alerts = useOpenAlerts();
  const open = (next: Screen) => {
    setScreen(next);
    window.scrollTo(0, 0);
  };
  const active = screen === "ids" ? "visitors" : NAV.some((n) => n.id === screen) ? screen : "home";
  const subTitle = SCREEN_TITLES[screen];

  return (
    <div className="mx-auto min-h-screen max-w-xl bg-background text-foreground">
      <header
        className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/80 bg-card/95 px-3 py-2 backdrop-blur-md"
        style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
      >
        <BrandLogo className="h-8" />
        <span className="font-semibold text-primary">Post</span>
        <div className="ml-auto min-w-0">
          <LocationSelector />
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10 shrink-0"
          aria-label={isLightMode ? "Switch to Dark Mode" : "Switch to Light Mode"}
          onClick={toggleTheme}
        >
          {isLightMode ? (
            <Moon className="size-4" aria-hidden="true" />
          ) : (
            <Sun className="size-4" aria-hidden="true" />
          )}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10 shrink-0"
          aria-label="Your account"
          onClick={() => setAccountOpen(true)}
        >
          <UserRound className="size-5" aria-hidden="true" />
        </Button>
      </header>

      <main className="px-3 pb-28 pt-4">
        <AccountDialog open={accountOpen} onOpenChange={setAccountOpen} />
        <OfflineBar />
        <SharedDataNotice />
        {subTitle && (
          <div className="mb-3 flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 gap-1.5 px-2 text-primary"
              onClick={() => open("home")}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Home
            </Button>
            <span className="text-xs text-muted-foreground">/</span>
            <span className="truncate text-sm font-medium">{subTitle}</span>
          </div>
        )}
        {screen === "home" && <Home open={open} alerts={alerts} />}
        {screen === "visitors" && <VisitorsTab searchTerm="" onOpenKyc={() => open("ids")} />}
        {screen === "ids" && <KycTab />}
        {screen === "safety" && <OccupancyTab />}
        {screen === "areas" && <AreasTab />}
        {screen === "equipment" && <EquipmentTab />}
        {screen === "ambulances" && <AmbulanceTab />}
        {screen === "emergency" && <EmergencyTab />}
        <OverstayWatcher />
        {screen === "capture" && <MobileCapturePWA onSelectVehicle={(p) => setSelectedPlate(p)} />}
        {screen === "vehicles" && (
          <VehicleRegistryPanel onSelectVehicle={(p) => setSelectedPlate(p)} />
        )}
        {screen === "alerts" && <Alerts alerts={alerts} />}
        {screen === "handover" && <CommandPostAndDevicePanel />}
        {screen === "sheets" && <GatewaySettingsPanel />}
        <VehicleDetailDrawer
          plateNumber={selectedPlate}
          open={Boolean(selectedPlate)}
          onOpenChange={(o) => !o && setSelectedPlate(null)}
        />
      </main>

      <nav
        aria-label="Main menu"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-card/95 backdrop-blur-md"
        style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto grid max-w-xl grid-cols-5 gap-1 px-2 pt-1.5">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={active === id ? "page" : undefined}
              onClick={() => open(id)}
              className={`relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg text-xs transition-colors ${
                active === id
                  ? "bg-primary/12 font-semibold text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-5" aria-hidden="true" />
              {label}
              {id === "alerts" && alerts.length > 0 && (
                <span className="absolute right-2 top-0.5 rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white">
                  {alerts.length}
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function MobileApp() {
  return (
    <PlatformProviders withLogins>
      <DemoDataByDefault />
      <Screens />
      <Toaster position="top-center" richColors closeButton />
    </PlatformProviders>
  );
}
