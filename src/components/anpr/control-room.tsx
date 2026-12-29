import {
  ArrowLeft,
  Bell,
  Camera,
  Car,
  DoorOpen,
  Expand,
  Grid3x3,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Minimize,
  Moon,
  ParkingCircle,
  Sun,
  TimerReset,
  UserCheck,
  UserRound,
  Users,
  VideoOff,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { CAMERA_SCENE_ASSETS } from "@/lib/anpr/default-cameras";
import {
  cameraTable,
  detailTime,
  movementTable,
  tableOf,
  visitorTable,
} from "@/lib/anpr/detail-table";
import type { DetailTable } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import { vehicleGroups } from "@/lib/anpr/gate-counts";
import { useWhoseVehicle } from "@/lib/anpr/use-whose-vehicle";
import { facilityCameraScope, inScope, visitInScope } from "@/lib/anpr/location-scope";
import { useMasterData } from "@/lib/anpr/master-data-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSettings } from "@/lib/anpr/settings-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import type { CameraRecord } from "@/lib/anpr/types";
import { useOpenAlerts } from "@/lib/anpr/use-open-alerts";
import { visitorCounts, visitorGroups } from "@/lib/anpr/visit-tracking";

import { AccountDialog } from "./account-dialog";
import { BRAND, BrandLogo } from "./app-brand";
import { useTheme } from "./app-shell";
import { CameraStreamPlayer } from "./camera-stream-player";
import { useDemoData } from "./demo-data-bar";
import { LocationSelector } from "./location-selector";
import { DetailsDialog } from "./ops-details";
import { PlanPicture } from "./setup-pages";
import { SharedDataNotice } from "./shared-data-notice";
import { VehicleKindPill } from "./vehicle-kind-pill";

const GRIDS = [1, 2, 3, 4] as const;
type Grid = (typeof GRIDS)[number];
const GRID_KEY = "trustgrid_wall_grid_v1";
/** With more cameras than places, the wall moves on by itself. */
const TURN_SECONDS = 20;

const GRID_CLASS: Record<Grid, string> = {
  1: "grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 xl:grid-cols-3",
  4: "sm:grid-cols-2 xl:grid-cols-4",
};

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** A TV has no mouse moving over it, so the screen would otherwise go dark. */
function useStayAwake() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then(
        (l) => (lock = l),
        () => undefined,
      );
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, []);
}

function useFullScreen() {
  const [isFull, setIsFull] = useState(false);
  useEffect(() => {
    const read = () => setIsFull(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", read);
    return () => document.removeEventListener("fullscreenchange", read);
  }, []);
  const toggle = () => {
    const change = isFull
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen?.();
    void change?.catch(() => undefined);
  };
  return { isFull, toggle };
}

interface Figure {
  label: string;
  value: number;
  note?: string;
  icon: LucideIcon;
  look: string;
  isAlert?: boolean;
  table: () => DetailTable;
}

const LOOK = {
  navy: "bg-primary/10 text-primary",
  green: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  blue: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  amber: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  red: "bg-red-500/15 text-red-700 dark:text-red-300",
};

function BigFigure({ figure, onOpen }: { figure: Figure; onOpen: () => void }) {
  const { icon: Icon } = figure;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex min-w-0 items-center gap-3 rounded-xl border bg-card p-3 text-left shadow-xs transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring 2xl:p-4 ${
        figure.isAlert ? "border-red-500/60" : "border-border/80"
      }`}
    >
      <span
        className={`hidden size-11 shrink-0 items-center justify-center rounded-xl sm:flex 2xl:size-14 ${figure.look}`}
      >
        <Icon className="size-5 2xl:size-7" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span
          className={`block text-3xl font-bold leading-none tabular-nums 2xl:text-5xl ${
            figure.isAlert ? "text-red-700 dark:text-red-300" : ""
          }`}
        >
          {figure.value}
        </span>
        <span className="mt-1 block text-sm font-medium leading-tight text-muted-foreground 2xl:text-lg">
          {figure.label}
        </span>
        {figure.note && (
          <span className="block text-xs text-muted-foreground 2xl:text-sm">{figure.note}</span>
        )}
      </span>
    </button>
  );
}

function CameraTile({
  camera,
  isOnline,
  sample,
}: {
  camera: CameraRecord | undefined;
  isOnline: boolean;
  /** A still picture, shown only while someone has switched the sample data on. */
  sample: string | undefined;
}) {
  const { gatewayConfig, uploadedBlobUrls } = useCameraPlatform();
  const isReal = camera !== undefined && camera.streamType !== "simulated";
  const state = !camera ? "" : !isReal ? "Not connected" : isOnline ? "Live" : "No picture";
  return (
    <figure className="relative min-h-0 overflow-hidden rounded-xl border border-border bg-slate-900 text-white max-sm:aspect-video">
      {isReal && camera.enabled ? (
        <CameraStreamPlayer
          camera={camera}
          gatewayConfig={gatewayConfig}
          uploadedBlobUrls={uploadedBlobUrls}
          muted
          zoom={1}
          pan={{ x: 0, y: 0 }}
          refreshNonce={0}
        />
      ) : camera && sample ? (
        <img src={sample} alt="" className="size-full object-cover" />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-2 p-4 text-center text-slate-300">
          <VideoOff className="size-8" aria-hidden="true" />
          <p className="text-sm 2xl:text-lg">
            {camera ? "Connect this camera under Integration" : "No camera here"}
          </p>
        </div>
      )}
      {camera && (
        <figcaption className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/85 to-transparent px-3 pb-2 pt-6 text-sm 2xl:text-lg">
          <span className="min-w-0 truncate font-semibold">{camera.name}</span>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold 2xl:text-sm ${
              sample && !isReal
                ? "bg-amber-400 text-black"
                : state === "Live"
                  ? "bg-emerald-400 text-black"
                  : "bg-slate-200 text-slate-900"
            }`}
          >
            {sample && !isReal ? "Sample picture" : state}
          </span>
        </figcaption>
      )}
    </figure>
  );
}

/** One large screen for the control room: live cameras, counts and alerts, without any menus. */
export function ControlRoom({
  onMenu,
}: {
  /** Goes back to the menu. Left out for people who may only watch. */
  onMenu: (() => void) | undefined;
}) {
  const { cameras, healthById } = useCameraPlatform();
  const { facilities, selectedFacility } = useFacilities();
  const { visits, activeVisits } = useRegistry();
  const { visitors } = useSiteOps();
  const { config } = useSettings();
  const { activeOrganization } = useMasterData();
  const allAlerts = useOpenAlerts();
  const whose = useWhoseVehicle();
  const demo = useDemoData();
  const now = useClock();
  const theme = useTheme();
  const full = useFullScreen();
  useStayAwake();

  const [grid, setGrid] = useState<Grid>(() => {
    const saved = Number(localStorage.getItem(GRID_KEY));
    return GRIDS.find((g) => g === saved) ?? 2;
  });
  const [view, setView] = useState<"cameras" | "plan">("cameras");
  const [turn, setTurn] = useState(0);
  const [opened, setOpened] = useState<Figure | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);

  const minute = Math.floor(now.getTime() / 60_000);
  const timeZone = config.timezone;
  const siteName = (id: string) => facilities.find((f) => f.id === id)?.name ?? "";

  const data = useMemo(() => {
    const at = new Date(minute * 60_000 + 59_999);
    const scope = facilityCameraScope(selectedFacility);
    const here = selectedFacility ? [selectedFacility] : facilities;
    const people = visitors.filter(
      (v) => !selectedFacility || v.facilityId === selectedFacility.id,
    );
    const shown = cameras.filter((c) => inScope(scope, c.cameraId));
    const isUp = (c: CameraRecord) =>
      c.streamType !== "simulated" &&
      c.enabled &&
      (healthById[c.id]?.status ?? c.status) === "ONLINE";
    return {
      here,
      cameras: shown,
      up: shown.filter(isUp),
      down: shown.filter((c) => !isUp(c)),
      groups: visitorGroups(people, timeZone, at),
      counts: visitorCounts(people, timeZone, at, here),
      vehicles: vehicleGroups({
        visits: visits.filter((v) => visitInScope(scope, v)),
        detections: [],
        timeZone,
        now: at,
      }),
      latest: visits
        .filter((v) => visitInScope(scope, v))
        .sort((a, b) =>
          (b.exitTimestamp ?? b.entryTimestamp).localeCompare(a.exitTimestamp ?? a.entryTimestamp),
        )
        .slice(0, 8),
    };
  }, [cameras, healthById, facilities, selectedFacility, visitors, visits, timeZone, minute]);

  const alerts = selectedFacility
    ? allAlerts.filter(
        (a) => a.place === selectedFacility.name || data.cameras.some((c) => c.name === a.place),
      )
    : allAlerts;

  const places = grid * grid;
  const turns = Math.max(1, Math.ceil(data.cameras.length / places));
  useEffect(() => {
    if (turns < 2) return;
    const timer = setInterval(() => setTurn((t) => t + 1), TURN_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [turns]);
  const from = (turn % turns) * places;
  const onWall = Array.from({ length: places }, (_, i) => data.cameras[from + i]);

  const plans = (activeOrganization.plans ?? []).filter((p) =>
    data.here.some((f) => f.id === p.facilityId),
  );
  const plan = plans[turn % Math.max(1, plans.length)];

  const { groups, counts, vehicles } = data;
  const parking = data.here.reduce((sum, f) => sum + (f.visitorParking ?? 0), 0);
  const figures: Figure[] = [
    {
      label: "Visitors inside",
      value: groups.inside.length,
      icon: Users,
      look: LOOK.navy,
      table: () => visitorTable(groups.inside, siteName),
    },
    {
      label: "Expected today",
      value: groups.expected.length,
      icon: UserCheck,
      look: LOOK.blue,
      table: () => visitorTable(groups.expected, siteName),
    },
    {
      label: "Waiting at gate",
      value: groups.waiting.length,
      icon: DoorOpen,
      look: LOOK.amber,
      table: () => visitorTable(groups.waiting, siteName),
    },
    {
      label: "Staying too long",
      value: groups.overstaying.length,
      icon: TimerReset,
      look: LOOK.red,
      isAlert: groups.overstaying.length > 0,
      table: () => visitorTable(groups.overstaying, siteName),
    },
    {
      label: "Vehicles inside",
      value: vehicles.inside.length,
      icon: Car,
      look: LOOK.navy,
      table: () => movementTable(vehicles.inside),
    },
    {
      label: "Vehicles in today",
      value: vehicles.checkedIn.length,
      icon: LogIn,
      look: LOOK.green,
      table: () => movementTable(vehicles.checkedIn),
    },
    {
      label: "Vehicles out today",
      value: vehicles.checkedOut.length,
      icon: LogOut,
      look: LOOK.blue,
      table: () => movementTable(vehicles.checkedOut),
    },
    {
      label: "Parking free",
      value: counts.parkingFree,
      note: `of ${parking} visitor places`,
      icon: ParkingCircle,
      look: LOOK.green,
      table: () => visitorTable(groups.parked, siteName),
    },
    {
      label: "Cameras live",
      value: data.up.length,
      note: data.cameras.some((c) => c.streamType === "simulated")
        ? `of ${data.cameras.length}, samples are not counted`
        : `of ${data.cameras.length}`,
      icon: Camera,
      look: data.down.length > 0 ? LOOK.amber : LOOK.green,
      table: () => cameraTable(data.cameras, healthById),
    },
    {
      label: "New alerts",
      note: "nobody has looked yet",
      value: alerts.length,
      icon: Bell,
      look: LOOK.red,
      isAlert: alerts.length > 0,
      table: () =>
        tableOf(alerts, [
          ["Alert", (a) => a.title],
          ["What to do", (a) => a.text],
          ["Place", (a) => a.place],
          ["Time", (a) => detailTime(a.at)],
        ]),
    },
  ];

  const scenes = Object.values(CAMERA_SCENE_ASSETS);
  return (
    <div className="flex min-h-screen flex-col gap-3 bg-background p-3 text-foreground lg:h-screen lg:overflow-hidden 2xl:gap-4 2xl:p-5">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {onMenu && !full.isFull && (
          <Button type="button" variant="outline" className="h-10" onClick={onMenu}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Menu
          </Button>
        )}
        <BrandLogo className="h-10 2xl:h-16" />
        <div className="leading-tight">
          <p className="text-lg font-bold tracking-wide text-primary 2xl:text-3xl">{BRAND}</p>
          <h1 className="text-sm text-muted-foreground 2xl:text-xl">Control Room</h1>
        </div>
        {demo.isOn && (
          <p
            role="note"
            className="rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-black 2xl:text-base"
          >
            Sample data
          </p>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <LocationSelector />
          <div role="group" aria-label="Cameras on the screen" className="flex gap-1">
            {GRIDS.map((g) => (
              <Button
                key={g}
                type="button"
                size="sm"
                className="h-9 px-2.5"
                variant={view === "cameras" && g === grid ? "default" : "outline"}
                aria-pressed={view === "cameras" && g === grid}
                onClick={() => {
                  setGrid(g);
                  setTurn(0);
                  setView("cameras");
                  localStorage.setItem(GRID_KEY, String(g));
                }}
              >
                {g}×{g}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              className="h-9 px-2.5"
              variant={view === "plan" ? "default" : "outline"}
              aria-pressed={view === "plan"}
              onClick={() => setView(view === "plan" ? "cameras" : "plan")}
            >
              <ImageIcon className="size-4" aria-hidden="true" />
              Plan
            </Button>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-9"
            aria-label={theme.isLight ? "Switch to Dark Mode" : "Switch to Light Mode"}
            onClick={theme.toggle}
          >
            {theme.isLight ? <Moon className="size-4" /> : <Sun className="size-4" />}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-9"
            aria-label="Your account"
            onClick={() => setAccountOpen(true)}
          >
            <UserRound className="size-4" aria-hidden="true" />
          </Button>
          <Button type="button" size="sm" className="h-9" onClick={full.toggle}>
            {full.isFull ? (
              <Minimize className="size-4" aria-hidden="true" />
            ) : (
              <Expand className="size-4" aria-hidden="true" />
            )}
            {full.isFull ? "Leave full screen" : "Full screen"}
          </Button>
        </div>
        <p className="text-right leading-none max-sm:w-full max-sm:text-left">
          <span className="block text-2xl font-bold tabular-nums 2xl:text-5xl">
            {now.toLocaleTimeString("en-IN", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
              hour12: false,
              timeZone,
            })}
          </span>
          <span className="mt-1 block text-xs text-muted-foreground 2xl:text-lg">
            {now.toLocaleDateString("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone,
            })}
          </span>
        </p>
      </header>
      <SharedDataNotice />

      <section
        aria-label="Counts"
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5 2xl:gap-3"
      >
        {figures.map((f) => (
          <BigFigure key={f.label} figure={f} onOpen={() => setOpened(f)} />
        ))}
      </section>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[1fr_19rem] 2xl:grid-cols-[1fr_28rem] 2xl:gap-4">
        <section
          aria-label={view === "plan" ? "Floor plan" : "Cameras"}
          className="relative min-h-0"
        >
          {view === "plan" ? (
            <div className="grid size-full place-items-center overflow-hidden rounded-xl border border-border/80 bg-card p-3">
              {plan ? (
                <div className="space-y-2 text-center">
                  <p className="font-semibold 2xl:text-xl">
                    {[siteName(plan.facilityId), plan.name].filter(Boolean).join(" · ")}
                  </p>
                  <PlanPicture plan={plan} />
                </div>
              ) : (
                <p className="text-muted-foreground">Add a floor plan under Setup.</p>
              )}
            </div>
          ) : data.cameras.length === 0 ? (
            <div className="grid size-full min-h-60 place-items-center rounded-xl border border-dashed border-border bg-card p-6 text-center">
              <div className="space-y-2">
                <Grid3x3 className="mx-auto size-10 text-muted-foreground" aria-hidden="true" />
                <p className="font-semibold 2xl:text-2xl">No cameras at this location</p>
                <p className="text-sm text-muted-foreground 2xl:text-lg">
                  Add them under Integration. They appear here by themselves.
                </p>
              </div>
            </div>
          ) : (
            <div
              className={`grid size-full gap-2 2xl:gap-3 ${GRID_CLASS[grid]}`}
              style={{ gridTemplateRows: `repeat(${grid}, minmax(0, 1fr))` }}
            >
              {onWall.map((camera, i) => (
                <CameraTile
                  key={camera?.id ?? `empty-${i}`}
                  camera={camera}
                  isOnline={camera !== undefined && data.up.includes(camera)}
                  sample={demo.isOn ? scenes[(from + i) % scenes.length] : undefined}
                />
              ))}
            </div>
          )}
          {view === "cameras" && turns > 1 && (
            <p className="absolute right-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
              {(turn % turns) + 1} of {turns}
            </p>
          )}
        </section>

        <aside className="grid min-h-0 gap-3 lg:grid-rows-2 2xl:gap-4">
          <SidePanel title="Alerts" isEmpty={alerts.length === 0} empty="No new alerts">
            {alerts.slice(0, 12).map((a) => (
              <li key={a.id} className="border-l-4 border-red-500 bg-red-500/5 px-3 py-2">
                <p className="font-semibold leading-tight">{a.title}</p>
                <p className="text-xs text-muted-foreground 2xl:text-base">
                  {[a.place, detailTime(a.at)].filter(Boolean).join(" · ")}
                </p>
              </li>
            ))}
          </SidePanel>
          <SidePanel
            title={selectedFacility ? "Latest vehicles" : "Locations"}
            isEmpty={selectedFacility ? data.latest.length === 0 : facilities.length === 0}
            empty={selectedFacility ? "No vehicles yet" : "No locations yet"}
          >
            {selectedFacility
              ? data.latest.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span className="min-w-0 space-y-0.5">
                      <span className="block font-mono font-semibold">{v.plateNumber}</span>
                      <VehicleKindPill answer={whose(v.plateNumber)} />
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground 2xl:text-base">
                      {v.exitTimestamp ? "Out" : "In"}{" "}
                      {detailTime(v.exitTimestamp ?? v.entryTimestamp)}
                    </span>
                  </li>
                ))
              : facilities.map((f) => {
                  const scope = facilityCameraScope(f);
                  const people = visitors.filter(
                    (v) => v.facilityId === f.id && v.status === "inside",
                  ).length;
                  const cars = activeVisits.filter((v) => visitInScope(scope, v)).length;
                  return (
                    <li key={f.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="min-w-0 truncate font-semibold">{f.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground 2xl:text-base">
                        {people} visitors · {cars} vehicles
                      </span>
                    </li>
                  );
                })}
          </SidePanel>
        </aside>
      </div>

      {opened && (
        <DetailsDialog
          title={opened.label}
          value={opened.value}
          note={opened.note}
          table={opened.table()}
          onClose={() => setOpened(null)}
          onOpenPage={undefined}
        />
      )}
      <AccountDialog open={accountOpen} onOpenChange={setAccountOpen} />
    </div>
  );
}

function SidePanel({
  title,
  isEmpty,
  empty,
  children,
}: {
  title: string;
  isEmpty: boolean;
  empty: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border/80 bg-card"
    >
      <h2 className="border-b border-border/70 px-3 py-2 font-semibold 2xl:px-4 2xl:py-3 2xl:text-2xl">
        {title}
      </h2>
      {isEmpty ? (
        <p className="p-3 text-sm text-muted-foreground 2xl:p-4 2xl:text-lg">{empty}</p>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-border/70 overflow-y-auto text-sm 2xl:text-lg">
          {children}
        </ul>
      )}
    </section>
  );
}
