import {
  AlertTriangle,
  Camera,
  Car,
  Database,
  Download,
  House,
  IdCard,
  UserRound,
  UserCheck,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { AccountDialog } from "@/components/anpr/account-dialog";
import { AppLogo } from "@/components/anpr/app-brand";
import { DemoDataBar, DemoDataByDefault } from "@/components/anpr/demo-data-bar";
import { GatewaySettingsPanel } from "@/components/anpr/gateway-settings-panel";
import { AlertList, HomeTiles } from "@/components/anpr/guard-home";
import { KycTab } from "@/components/anpr/kyc-tab";
import { LocationSelector } from "@/components/anpr/location-selector";
import { MobileCapturePWA } from "@/components/anpr/mobile-capture-pwa";
import { PlatformProviders } from "@/components/anpr/platform-providers";
import { OfflineBar } from "@/components/anpr/pwa-bar";
import { SharedDataNotice } from "@/components/anpr/shared-data-notice";
import { VehicleRegistryPanel } from "@/components/anpr/vehicle-registry-panel";
import { VisitorsTab } from "@/components/anpr/visitors-tab";
import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { useAuth } from "@/lib/anpr/auth-context";
import { useFacilities } from "@/lib/anpr/facility-context";
import { promptPwaInstall, usePwaStatus } from "@/lib/anpr/pwa-service";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useOpenAlerts, type OpenAlert } from "@/lib/anpr/use-open-alerts";

type Screen = "home" | "visitors" | "ids" | "capture" | "vehicles" | "alerts" | "sheets";

const NAV: { id: Screen; label: string; icon: LucideIcon }[] = [
  { id: "home", label: "Home", icon: House },
  { id: "visitors", label: "Visitors", icon: UserCheck },
  { id: "capture", label: "Capture", icon: Camera },
  { id: "vehicles", label: "Vehicles", icon: Car },
  { id: "alerts", label: "Alerts", icon: AlertTriangle },
];

function Home({ open, alertCount }: { open: (screen: Screen) => void; alertCount: number }) {
  const { visitors } = useSiteOps();
  const { activeVisits } = useRegistry();
  const { selectedFacility } = useFacilities();
  const { canInstall } = usePwaStatus();
  const { hasPermission } = useAuth();
  const here = visitors.filter((v) => !selectedFacility || v.facilityId === selectedFacility.id);
  const count = (status: string) => here.filter((v) => v.status === status).length;

  const tiles: { id: Screen; title: string; text: string; icon: LucideIcon }[] = [
    {
      id: "visitors",
      title: "Visitors",
      text: `${count("inside")} inside, ${count("expected")} expected`,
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
    {
      id: "alerts",
      title: "Alerts",
      text: alertCount === 0 ? "Nothing new" : `${alertCount} not seen yet, all sites`,
      icon: AlertTriangle,
    },
    ...(hasPermission("settings:manage")
      ? [
          {
            id: "sheets" as const,
            title: "Google Sheets",
            text: "Connect this phone",
            icon: Database,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">What do you need to do?</h1>
      <HomeTiles tiles={tiles.map(({ id, ...tile }) => ({ ...tile, onOpen: () => open(id) }))} />
      {canInstall && (
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          onClick={() => void promptPwaInstall()}
        >
          <Download className="size-4" aria-hidden="true" />
          Install app
        </Button>
      )}
      <DemoDataBar onlyWhenOn />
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
  const alerts = useOpenAlerts();
  const open = (next: Screen) => {
    setScreen(next);
    window.scrollTo(0, 0);
  };
  const active = screen === "ids" ? "visitors" : screen === "sheets" ? "home" : screen;

  return (
    <div className="mx-auto min-h-screen max-w-xl bg-background text-foreground">
      <header
        className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-card px-3 py-2"
        style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
      >
        <AppLogo app="admin" className="size-9" />
        <span className="font-semibold text-primary">Admin</span>
        <div className="ml-auto min-w-0">
          <LocationSelector />
        </div>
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
        {screen === "home" && <Home open={open} alertCount={alerts.length} />}
        {screen === "visitors" && <VisitorsTab searchTerm="" onOpenKyc={() => open("ids")} />}
        {screen === "ids" && <KycTab />}
        {screen === "capture" && <MobileCapturePWA />}
        {screen === "vehicles" && <VehicleRegistryPanel />}
        {screen === "alerts" && <Alerts alerts={alerts} />}
        {screen === "sheets" && <GatewaySettingsPanel />}
      </main>

      <nav
        aria-label="Main menu"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card"
        style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto grid max-w-xl grid-cols-5 gap-1 px-2 pt-1.5">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={active === id ? "page" : undefined}
              onClick={() => open(id)}
              className={`relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-md text-xs ${
                active === id ? "bg-primary/10 font-semibold text-primary" : "text-foreground"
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
