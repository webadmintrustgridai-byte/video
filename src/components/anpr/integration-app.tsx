import {
  Activity,
  Camera,
  CheckCircle2,
  Clapperboard,
  Cpu,
  Database,
  Drone,
  KeyRound,
  LayoutGrid,
  MessageSquareWarning,
  MonitorPlay,
  PlugZap,
  Plus,
  QrCode,
  RadioTower,
  Server,
  Smartphone,
  Trash2,
  TriangleAlert,
  Unplug,
  Webhook,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import {
  DEVICE_STATUS,
  DEVICE_TYPES,
  deviceTable,
  testAddress,
  testCamera,
  useAllDevices,
  useOwnDevices,
  type DeviceRow,
  type DeviceStatus,
  type DeviceType,
  type TestResult,
  type UnifiedDeviceRecord,
} from "@/lib/anpr/use-devices";
import type { CameraRecord } from "@/lib/anpr/types";
import { newUuid } from "@/lib/anpr/uuid";

import { AppShell, StepList, usePage, type AppPage } from "./app-shell";
import { CameraManagementPanel } from "./camera-management-panel";
import { CameraStreamPlayer } from "./camera-stream-player";
import { DatabaseStatus, Messages } from "./connect-pages";
import { ControlRoom } from "./control-room";
import { Field, Problem } from "./form-field";
import { GatewaySettingsPanel } from "./gateway-settings-panel";
import {
  EmptyState,
  opsPanel,
  opsSelect,
  opsTableBox,
  opsTableHead,
  PageHeader,
  StatRow,
} from "./ops-ui";
import { SensorsTab } from "./sensors-tab";
import { SETUP_PAGES, SetupPage, type SetupPageId } from "./setup-pages";

/** Pages that list what staff added themselves. Every kind of device is on one of them. */
const GROUPS = {
  drones: {
    title: "Drones & phones",
    description: "Drones, and phones that send live video. On the phone, open Photo or video.",
    add: "Add a drone or phone",
    types: ["drone_feed", "mobile_camera"],
  },
  devices: {
    title: "Other devices",
    description: "Access control, QR scanners, RFID readers, and systems of other companies.",
    add: "Add a device",
    types: [
      "access_control",
      "qr_scanner",
      "rfid_reader",
      "barrier_controller",
      "parking_system",
      "iot_sensor",
      "vibration_sensor",
      "visitor_system",
      "third_party_api",
      "cctv_camera",
      "anpr_camera",
    ],
  },
  cms: {
    title: "CMS",
    description: "The video management systems you already have. Add one, or several.",
    add: "Add a CMS",
    types: ["cms_connector"],
  },
  database: {
    title: "Database",
    description: "Where records are kept, and other databases of the company, such as HR.",
    add: "Add a company database",
    types: ["directory_sync"],
  },
} satisfies Record<
  string,
  { title: string; description: string; add: string; types: [DeviceType, ...DeviceType[]] }
>;
type Group = keyof typeof GROUPS;

type Page =
  | SetupPageId
  | Group
  | "overview"
  | "cameras"
  | "sensors"
  | "messages"
  | "servers"
  | "tests"
  | "control";

const toConnect = { section: "Integration", needs: "cameras:manage" } as const;
const PAGES: AppPage<Page>[] = [
  ...SETUP_PAGES,
  { id: "overview", label: "Overview", icon: LayoutGrid, ...toConnect },
  { id: "cameras", label: "Cameras", icon: Camera, ...toConnect },
  { id: "drones", label: "Drones & phones", icon: Drone, ...toConnect },
  { id: "sensors", label: "Sensors", icon: RadioTower, ...toConnect },
  { id: "devices", label: "Other devices", icon: Cpu, ...toConnect },
  { id: "cms", label: "CMS", icon: Clapperboard, ...toConnect },
  { id: "database", label: "Database", icon: Database, ...toConnect },
  { id: "messages", label: "Jira & messages", icon: MessageSquareWarning, ...toConnect },
  { id: "servers", label: "Video server", icon: Server, ...toConnect },
  { id: "tests", label: "Tests & errors", icon: Activity, ...toConnect },
  {
    id: "control",
    label: "Control Room",
    icon: MonitorPlay,
    section: "Control Room",
    needs: "stream:view",
  },
];

/** What can be connected, and the page where it is done. */
const KINDS: { title: string; icon: LucideIcon; types: DeviceType[]; page: Page }[] = [
  { title: "CCTV cameras", icon: Camera, types: ["cctv_camera"], page: "cameras" },
  { title: "Number plate cameras", icon: Camera, types: ["anpr_camera"], page: "cameras" },
  { title: "Phone cameras", icon: Smartphone, types: ["mobile_camera"], page: "drones" },
  { title: "Drones", icon: Drone, types: ["drone_feed"], page: "drones" },
  {
    title: "IoT sensors",
    icon: RadioTower,
    types: ["iot_sensor", "vibration_sensor"],
    page: "sensors",
  },
  {
    title: "Access control",
    icon: KeyRound,
    types: ["access_control", "barrier_controller", "rfid_reader", "parking_system"],
    page: "devices",
  },
  { title: "QR scanners", icon: QrCode, types: ["qr_scanner"], page: "devices" },
  { title: "CMS", icon: Clapperboard, types: ["cms_connector"], page: "cms" },
  { title: "Company databases", icon: Database, types: ["directory_sync"], page: "database" },
  {
    title: "Other systems (API)",
    icon: Webhook,
    types: ["third_party_api", "visitor_system"],
    page: "devices",
  },
];

const STATUS_LOOK: Record<DeviceStatus, string> = {
  online: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  degraded: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  offline: "bg-red-500/12 text-red-700 dark:text-red-300",
  unconfigured: "bg-muted text-muted-foreground",
  simulated_test: "bg-blue-500/12 text-blue-700 dark:text-blue-300",
};

export function StatusPill({ status }: { status: DeviceStatus }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_LOOK[status]}`}
    >
      {DEVICE_STATUS[status]}
    </span>
  );
}

const RESULTS_KEY = "trustgrid_connection_tests_v1";
function readResults(): Record<string, TestResult> {
  try {
    return JSON.parse(localStorage.getItem(RESULTS_KEY) ?? "{}") as Record<string, TestResult>;
  } catch {
    return {};
  }
}

/** Tests connections. What was found stays on this computer, and with devices staff added. */
function useTests(setOwn: React.Dispatch<React.SetStateAction<UnifiedDeviceRecord[]>>) {
  const { cameras, gatewayConfig } = useCameraPlatform();
  const [results, setResults] = useState(readResults);
  const [testing, setTesting] = useState<string[]>([]);

  const testOne = async (device: DeviceRow): Promise<TestResult> => {
    const camera = device.source === "camera" && cameras.find((c) => c.id === device.id);
    const outcome = camera
      ? await testCamera(camera, gatewayConfig)
      : device.source === "own"
        ? await testAddress(device.address ?? "")
        : device.connectivityStatus === "online"
          ? { ok: true, text: "It is sending data" }
          : { ok: false, text: "No data from this device yet" };
    return { id: device.id, at: new Date().toISOString(), ...outcome };
  };

  const test = async (devices: DeviceRow[]) => {
    setTesting(devices.map((d) => d.id));
    const found = await Promise.all(devices.map(testOne));
    setResults((before) => {
      const next = { ...before, ...Object.fromEntries(found.map((r) => [r.id, r])) };
      localStorage.setItem(RESULTS_KEY, JSON.stringify(next));
      return next;
    });
    const byId = new Map(found.map((r) => [r.id, r]));
    setOwn((list) =>
      list.map((d) => {
        const r = byId.get(d.id);
        if (!r || !d.address) return d;
        const { lastError: _old, ...rest } = d;
        return {
          ...rest,
          connectivityStatus: r.ok ? "online" : "offline",
          lastTestAt: r.at,
          ...(r.ok ? { lastHeartbeat: r.at } : { lastError: r.text }),
        };
      }),
    );
    setTesting([]);
    const good = found.filter((r) => r.ok).length;
    if (found.length === 1) (good ? toast.success : toast.error)(found[0]!.text);
    else toast.info(`${good} of ${found.length} answered`);
  };
  return { results, testing, test };
}
type Tests = ReturnType<typeof useTests>;

/** Setup, the connections and the Control Room screen, in one app away from the daily work. */
export function IntegrationApp() {
  const { hasPermission } = useAuth();
  const pages = PAGES.filter((p) => hasPermission(p.needs));
  const [page, open] = usePage(pages);
  const before = useRef<Page | undefined>(undefined);
  useEffect(() => {
    if (page !== "control") before.current = page;
  }, [page]);
  const [own, setOwn] = useOwnDevices();
  const devices = useAllDevices(own);
  const tests = useTests(setOwn);
  const [watching, setWatching] = useState<CameraRecord | null>(null);
  // The phone's QR scanner and the barriers are there from the start, so they do not count.
  const connected = devices.some(
    (d) =>
      d.connectivityStatus === "online" &&
      (d.source === "camera" || d.source === "sensor" || Boolean(d.address)),
  );
  const setupPage = SETUP_PAGES.find((p) => p.id === page)?.id;

  if (page === "control") {
    const menu = before.current ?? pages.find((p) => p.id !== "control")?.id;
    return <ControlRoom onMenu={menu && (() => open(menu))} />;
  }
  return (
    <AppShell pages={pages} page={page} onOpen={open}>
      {setupPage && <SetupPage page={setupPage} open={open} hasDevices={connected} />}
      {page === "overview" && <Overview devices={devices} tests={tests} open={open} />}
      {page === "cameras" && (
        <CameraManagementPanel
          onWatchCameraLive={(camera) => {
            setWatching(camera);
            const device = devices.find((d) => d.id === camera.id);
            if (device) void tests.test([device]);
          }}
        />
      )}
      {watching && <CameraPicture camera={watching} onClose={() => setWatching(null)} />}
      {page === "sensors" && <SensorsTab />}
      {(page === "drones" || page === "devices" || page === "cms" || page === "database") && (
        <OtherDevices
          key={page}
          group={GROUPS[page]}
          own={own}
          setOwn={setOwn}
          rows={devices}
          tests={tests}
        >
          {page === "database" && <DatabaseStatus />}
        </OtherDevices>
      )}
      {page === "messages" && (
        <Messages onSites={() => open("sites")} onTeam={() => open("team")} />
      )}
      {page === "servers" && <GatewaySettingsPanel videoOnly />}
      {page === "tests" && <TestsAndErrors devices={devices} tests={tests} />}
    </AppShell>
  );
}

function CameraPicture({ camera, onClose }: { camera: CameraRecord; onClose: () => void }) {
  const { gatewayConfig, uploadedBlobUrls } = useCameraPlatform();
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{camera.name}</DialogTitle>
          <DialogDescription>
            {camera.streamType === "simulated"
              ? "This is a sample picture, not a real camera."
              : "The picture as it reaches this computer."}
          </DialogDescription>
        </DialogHeader>
        <div className="relative aspect-video overflow-hidden rounded-lg bg-black">
          <CameraStreamPlayer
            camera={camera}
            gatewayConfig={gatewayConfig}
            uploadedBlobUrls={uploadedBlobUrls}
            muted
            zoom={1}
            pan={{ x: 0, y: 0 }}
            refreshNonce={0}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function useDeviceStats(devices: DeviceRow[]) {
  const list = (status: DeviceStatus[]) =>
    devices.filter((d) => status.includes(d.connectivityStatus));
  const connected = list(["online", "degraded"]);
  const failing = list(["offline"]);
  const waiting = list(["unconfigured", "simulated_test"]);
  const noPlace = devices.filter((d) => !d.site);
  return { connected, failing, waiting, noPlace };
}

function Overview({
  devices,
  tests,
  open,
}: {
  devices: DeviceRow[];
  tests: Tests;
  open: (page: Page) => void;
}) {
  const { connected, failing, waiting, noPlace } = useDeviceStats(devices);
  const { gatewayConfig } = useCameraPlatform();
  const { facilities } = useFacilities();
  const realCameras = devices.filter(
    (d) => d.source === "camera" && d.connectivityStatus !== "simulated_test",
  );
  const hasServer = !/\/\/(localhost|127\.)/.test(gatewayConfig.hlsBaseUrl);
  return (
    <>
      <PageHeader
        title="Connect your devices"
        description="Do this once. After that, everything appears in the Command Center and on the Control Room screen."
        action={
          <Button type="button" onClick={() => open("tests")}>
            <PlugZap className="size-4" aria-hidden="true" />
            Test connections
          </Button>
        }
      />
      <StatRow
        label="Devices"
        stats={[
          {
            label: "All devices",
            value: devices.length,
            icon: Cpu,
            tone: "navy",
            details: () => deviceTable(devices),
          },
          {
            label: "Connected",
            value: connected.length,
            icon: CheckCircle2,
            tone: "success",
            details: () => deviceTable(connected),
          },
          {
            label: "Not answering",
            value: failing.length,
            icon: TriangleAlert,
            alert: failing.length > 0,
            details: () => deviceTable(failing),
          },
          {
            label: "Not connected yet",
            value: waiting.length,
            icon: Unplug,
            note: "Samples are counted here",
            details: () => deviceTable(waiting),
          },
          {
            label: "Without a site",
            value: noPlace.length,
            icon: LayoutGrid,
            tone: noPlace.length > 0 ? "warning" : "default",
            details: () => deviceTable(noPlace),
          },
        ]}
      />
      <section aria-label="What you can connect" className="space-y-3">
        <h2 className="text-base font-semibold">What you can connect</h2>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {KINDS.map(({ title, icon: Icon, types, page }) => {
            const mine = devices.filter((d) => types.includes(d.deviceType));
            const live = mine.filter((d) => d.connectivityStatus === "online").length;
            return (
              <li key={title}>
                <button
                  type="button"
                  onClick={() => open(page)}
                  className="flex h-full w-full items-center gap-3 rounded-xl border border-border/80 bg-card p-4 text-left shadow-xs transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold">{title}</span>
                    <span className="block text-sm text-muted-foreground">
                      {mine.length === 0 ? "None added" : `${mine.length} added, ${live} connected`}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <StepList
        label="Steps"
        steps={[
          {
            title: "Set the video server",
            text: "It turns the camera's signal into a picture a browser can show.",
            isDone: hasServer,
            onOpen: () => open("servers"),
          },
          {
            title: "Add your cameras",
            text: "CCTV, number plate, phone and drone cameras.",
            isDone: realCameras.length > 0,
            onOpen: () => open("cameras"),
          },
          {
            title: "Add sensors and other devices",
            text: "IoT sensors, access control, QR scanners and other systems.",
            isDone: devices.some((d) => d.source === "sensor" || (d.source === "own" && d.address)),
            onOpen: () => open("devices"),
          },
          {
            title: "Add your CMS and company databases",
            text: "The video management systems you have, and HR or other lists.",
            isDone: devices.some(
              (d) =>
                (d.deviceType === "cms_connector" || d.deviceType === "directory_sync") &&
                d.address,
            ),
            onOpen: () => open("cms"),
          },
          {
            title: "Send alerts to Jira, email and WhatsApp",
            text: "Major alerts reach the security team even when nobody looks at the screen.",
            isDone: facilities.some((f) => f.rules?.helpWhatsapp),
            onOpen: () => open("messages"),
          },
          {
            title: "Give each device its place",
            text:
              noPlace.length === 0
                ? "Every device has a site."
                : `${noPlace.length} devices have no site. Cameras get theirs under Setup, Device places.`,
            isDone: devices.length > 0 && noPlace.length === 0,
            onOpen: () => open("devices"),
          },
          {
            title: "Test every connection",
            text: "See what answers and what does not.",
            isDone: Object.keys(tests.results).length > 0,
            onOpen: () => open("tests"),
          },
        ]}
      />
    </>
  );
}

const EMPTY_DEVICE = {
  deviceCode: "",
  name: "",
  deviceType: "access_control" as DeviceType,
  protocol: "",
  address: "",
  facilityId: "",
  zoneId: "",
  loginKeptIn: "",
};

function OtherDevices({
  group,
  children,
  own,
  setOwn,
  rows,
  tests,
}: {
  group: { title: string; description: string; add: string; types: [DeviceType, ...DeviceType[]] };
  children?: React.ReactNode;
  own: UnifiedDeviceRecord[];
  setOwn: React.Dispatch<React.SetStateAction<UnifiedDeviceRecord[]>>;
  rows: DeviceRow[];
  tests: Tests;
}) {
  const [editing, setEditing] = useState<Partial<UnifiedDeviceRecord> | null>(null);
  const [removing, setRemoving] = useState<UnifiedDeviceRecord | null>(null);
  const mine = rows.filter((d) => d.source === "own" && group.types.includes(d.deviceType));
  return (
    <>
      <PageHeader
        title={group.title}
        description={group.description}
        action={
          <Button type="button" onClick={() => setEditing({})}>
            <Plus className="size-4" aria-hidden="true" />
            {group.add}
          </Button>
        }
      />
      {children}
      {mine.length === 0 ? (
        <EmptyState
          icon={Cpu}
          title="Nothing here yet"
          description={`Press ${group.add} to begin.`}
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {mine.map((d) => {
            const isTesting = tests.testing.includes(d.id);
            return (
              <li key={d.id} className={`${opsPanel} flex flex-col gap-3`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="break-words font-semibold">{d.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {DEVICE_TYPES[d.deviceType]} · {d.deviceCode}
                    </p>
                  </div>
                  <StatusPill status={d.connectivityStatus} />
                </div>
                <dl className="grid grid-cols-[5.5rem_1fr] gap-x-2 gap-y-1 text-sm">
                  <dt className="text-muted-foreground">Place</dt>
                  <dd>{[d.site, d.area || d.location].filter(Boolean).join(", ") || "Not set"}</dd>
                  <dt className="text-muted-foreground">Address</dt>
                  <dd className="break-all">{d.address || "Not set"}</dd>
                  <dt className="text-muted-foreground">Login</dt>
                  <dd>{d.loginKeptIn || "Not set"}</dd>
                  {d.lastTestAt && (
                    <>
                      <dt className="text-muted-foreground">Last test</dt>
                      <dd>{detailTime(d.lastTestAt)}</dd>
                    </>
                  )}
                </dl>
                {d.lastError && (
                  <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
                    {d.lastError}
                  </p>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    className="h-9"
                    disabled={isTesting}
                    onClick={() => void tests.test([d])}
                  >
                    <PlugZap className="size-4" aria-hidden="true" />
                    {isTesting ? "Testing…" : "Test"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9"
                    onClick={() => setEditing(own.find((o) => o.id === d.id) ?? null)}
                  >
                    Change
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-9"
                    aria-label={`Remove ${d.name}`}
                    onClick={() => setRemoving(d)}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing && (
        <DeviceForm
          device={editing}
          types={group.types}
          codes={own.filter((d) => d.id !== editing.id).map((d) => d.deviceCode)}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            setOwn((list) =>
              list.some((d) => d.id === next.id)
                ? list.map((d) => (d.id === next.id ? next : d))
                : [next, ...list],
            );
            setEditing(null);
            toast.success("Device saved. Press Test to check it");
          }}
        />
      )}
      <Dialog open={removing !== null} onOpenChange={(isOpen) => !isOpen && setRemoving(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove {removing?.name}?</DialogTitle>
            <DialogDescription>It leaves the list for everyone.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setOwn((list) => list.filter((d) => d.id !== removing?.id));
                setRemoving(null);
              }}
            >
              Remove
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function DeviceForm({
  device,
  types,
  codes,
  onClose,
  onSave,
}: {
  device: Partial<UnifiedDeviceRecord>;
  types: [DeviceType, ...DeviceType[]];
  codes: string[];
  onClose: () => void;
  onSave: (device: UnifiedDeviceRecord) => void;
}) {
  const { facilities } = useFacilities();
  const [draft, setDraft] = useState({ ...EMPTY_DEVICE, deviceType: types[0], ...device });
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }));
  const site = facilities.find((f) => f.id === draft.facilityId);

  const save = (event: FormEvent) => {
    event.preventDefault();
    const code = draft.deviceCode.trim();
    if (codes.some((c) => c.toLowerCase() === code.toLowerCase())) {
      return setError("Another device already has this code");
    }
    if (/\/\/[^/]*@/.test(draft.address)) {
      return setError("Remove the user name and password from the address");
    }
    const zone = site?.locations.find((l) => l.id === draft.zoneId);
    const isMoved = draft.address.trim() !== (device.address ?? "");
    const { lastError, ...rest } = draft;
    onSave({
      ...rest,
      id: device.id ?? `DEV-${newUuid()}`,
      deviceCode: code,
      name: draft.name.trim(),
      address: draft.address.trim(),
      location: zone?.name ?? site?.name ?? device.location ?? "",
      connectivityStatus: isMoved ? "unconfigured" : (device.connectivityStatus ?? "unconfigured"),
      lastHeartbeat: device.lastHeartbeat ?? null,
      eventType: device.eventType ?? draft.deviceType,
      ...(lastError && !isMoved ? { lastError } : {}),
    });
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {device.id ? `Change ${device.name}` : `Add: ${DEVICE_TYPES[draft.deviceType]}`}
          </DialogTitle>
          <DialogDescription>Passwords and keys are never written here.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="dev-type" label="What is it?">
              <select
                id="reg-dev-type"
                className={`${opsSelect} h-11`}
                value={draft.deviceType}
                onChange={(e) => set({ deviceType: e.target.value as DeviceType })}
              >
                {types.map((id) => (
                  <option key={id} value={id}>
                    {DEVICE_TYPES[id]}
                  </option>
                ))}
              </select>
            </Field>
            <Field name="dev-code" label="Device code">
              <Input
                id="reg-dev-code"
                required
                maxLength={40}
                className="h-11"
                placeholder="ACS-GATE-1"
                value={draft.deviceCode}
                onChange={(e) => set({ deviceCode: e.target.value })}
              />
            </Field>
            <Field name="dev-name" label="Name">
              <Input
                id="reg-dev-name"
                required
                maxLength={80}
                className="h-11"
                placeholder="Main gate access reader"
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </Field>
            <Field name="dev-protocol" label="How it sends data (optional)">
              <Input
                id="reg-dev-protocol"
                maxLength={60}
                className="h-11"
                placeholder="REST, MQTT, Wiegand…"
                value={draft.protocol}
                onChange={(e) => set({ protocol: e.target.value })}
              />
            </Field>
            <Field name="dev-site" label="Site">
              <select
                id="reg-dev-site"
                className={`${opsSelect} h-11`}
                value={draft.facilityId}
                onChange={(e) => set({ facilityId: e.target.value, zoneId: "" })}
              >
                <option value="">Choose later</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field name="dev-zone" label="Area">
              <select
                id="reg-dev-zone"
                className={`${opsSelect} h-11`}
                disabled={!site}
                value={draft.zoneId}
                onChange={(e) => set({ zoneId: e.target.value })}
              >
                <option value="">Whole site</option>
                {site?.locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field name="dev-address" label="Web address for the test (optional)">
            <Input
              id="reg-dev-address"
              type="url"
              maxLength={300}
              className="h-11"
              placeholder="https://"
              value={draft.address}
              onChange={(e) => set({ address: e.target.value })}
            />
          </Field>
          <Field name="dev-login" label="Where is its login kept? (optional)">
            <Input
              id="reg-dev-login"
              maxLength={80}
              className="h-11"
              placeholder="In the video server, with the IT team…"
              value={draft.loginKeptIn}
              onChange={(e) => set({ loginKeptIn: e.target.value })}
            />
          </Field>
          <Problem text={error} />
          <Button type="submit" className="h-11 w-full">
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TestsAndErrors({ devices, tests }: { devices: DeviceRow[]; tests: Tests }) {
  const { alerts } = useCameraPlatform();
  const isTesting = tests.testing.length > 0;
  const nameOf = new Map(devices.map((d) => [d.id, d.name]));
  const errors = [
    ...Object.values(tests.results)
      .filter((r) => !r.ok && nameOf.has(r.id))
      .map((r) => ({ id: `test-${r.id}`, device: nameOf.get(r.id)!, text: r.text, at: r.at })),
    ...alerts
      .filter((a) => a.eventType !== "recovered")
      .map((a) => ({ id: a.id, device: a.cameraName, text: a.message, at: a.createdAt })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const answered = devices.filter((d) => tests.results[d.id]?.ok);
  const failed = devices.filter((d) => tests.results[d.id] && !tests.results[d.id]!.ok);
  return (
    <>
      <PageHeader
        title="Tests & errors"
        description="A test asks the device's address for an answer. It does not change the device."
        action={
          <Button
            type="button"
            disabled={isTesting || devices.length === 0}
            onClick={() => void tests.test(devices)}
          >
            <PlugZap className="size-4" aria-hidden="true" />
            {isTesting ? "Testing…" : "Test all now"}
          </Button>
        }
      />
      <StatRow
        label="Test results"
        stats={[
          {
            label: "Answered",
            value: answered.length,
            tone: "success",
            icon: CheckCircle2,
            details: () => deviceTable(answered),
          },
          {
            label: "No answer",
            value: failed.length,
            alert: failed.length > 0,
            icon: TriangleAlert,
            details: () => deviceTable(failed),
          },
          {
            label: "Not tested yet",
            value: devices.length - answered.length - failed.length,
            icon: Unplug,
            details: () => deviceTable(devices.filter((d) => !tests.results[d.id])),
          },
          {
            label: "Errors",
            value: errors.length,
            tone: errors.length > 0 ? "warning" : "default",
            icon: Activity,
            details: () =>
              tableOf(errors, [
                ["Device", (e) => e.device],
                ["Problem", (e) => e.text],
                ["Time", (e) => detailTime(e.at)],
              ]),
          },
        ]}
      />
      <section aria-label="Every connection" className={opsPanel}>
        <h2 className="text-base font-semibold">Every connection</h2>
        <div className={opsTableBox}>
          <table className="w-full min-w-[46rem] text-left text-sm">
            <thead className={opsTableHead}>
              <tr>
                {["Device", "Type", "Place", "Status", "Last test", ""].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2.5 font-medium">
                    {h || <span className="sr-only">Test</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {devices.map((d) => {
                const result = tests.results[d.id];
                return (
                  <tr key={d.id}>
                    <td className="px-3 py-2.5">
                      <span className="block font-medium">{d.name}</span>
                      <span className="text-xs text-muted-foreground">{d.deviceCode}</span>
                    </td>
                    <td className="px-3 py-2.5">{DEVICE_TYPES[d.deviceType]}</td>
                    <td className="px-3 py-2.5">
                      {d.site || <span className="text-muted-foreground">No site yet</span>}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusPill status={d.connectivityStatus} />
                    </td>
                    <td className="px-3 py-2.5">
                      {result ? (
                        <>
                          <span
                            className={
                              result.ok
                                ? "text-emerald-700 dark:text-emerald-300"
                                : "text-red-700 dark:text-red-300"
                            }
                          >
                            {result.text}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {detailTime(result.at)}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Not tested</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={tests.testing.includes(d.id)}
                        aria-label={`Test ${d.name}`}
                        onClick={() => void tests.test([d])}
                      >
                        Test
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-label="Error list" className={opsPanel}>
        <h2 className="text-base font-semibold">Error list</h2>
        {errors.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No errors.</p>
        ) : (
          <ul className="mt-2 max-h-96 divide-y divide-border/70 overflow-y-auto">
            {errors.slice(0, 100).map((e) => (
              <li key={e.id} className="flex items-start gap-3 py-2.5 text-sm">
                <TriangleAlert
                  className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{e.device}</p>
                  <p className="text-muted-foreground">{e.text}</p>
                </div>
                <time className="shrink-0 text-xs text-muted-foreground">{detailTime(e.at)}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
