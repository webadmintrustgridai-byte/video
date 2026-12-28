// ============================================================================
// Enterprise Security Intelligence Platform — Phase 6
// Command Post Shift Handover, Emergency Escalation & Unified 15-Source
// Device Registry (Sections 21 & 30)
// ============================================================================

import { AlertOctagon, ClipboardList, Cpu, Plus, Radio, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { auditService } from "@/lib/anpr/audit-service";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSensors } from "@/lib/anpr/sensor-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { BY_ID, useKept } from "@/lib/anpr/use-shared-list";
import { opsPanel, opsSelect, PageHeader } from "./ops-ui";

export interface ShiftHandoverRecord {
  id: string;
  locationName: string;
  outgoingOfficer: string;
  incomingOfficer: string;
  timestamp: string;
  vehiclesInside: number;
  visitorsInside: number;
  offlineCameras: number;
  openAlerts: number;
  notes: string;
  acknowledgedAt: string | null;
}

export interface UnifiedDeviceRecord {
  id: string;
  deviceCode: string;
  name: string;
  deviceType:
    | "cctv_camera"
    | "anpr_camera"
    | "mobile_camera"
    | "drone_feed"
    | "rfid_reader"
    | "qr_scanner"
    | "access_control"
    | "parking_system"
    | "iot_sensor"
    | "vibration_sensor"
    | "barrier_controller"
    | "visitor_system"
    | "directory_sync"
    | "cms_connector"
    | "third_party_api";
  location: string;
  protocol: string;
  connectivityStatus: "online" | "degraded" | "offline" | "unconfigured" | "simulated_test";
  lastHeartbeat: string | null;
  eventType: string;
}

const HANDOVER_KEY = "gatewatch_ent_shift_handovers_v1";
const DEVICES_KEY = "gatewatch_ent_devices_v1";

const DEFAULT_ADAPTER_DEVICES: UnifiedDeviceRecord[] = [
  {
    id: "DEV-RFID-01",
    deviceCode: "RFID-G1",
    name: "Main Gate UHF RFID Reader",
    deviceType: "rfid_reader",
    location: "Main Gate",
    protocol: "REST Webhook / Edge Bridge",
    connectivityStatus: "unconfigured",
    lastHeartbeat: null,
    eventType: "tag_read",
  },
  {
    id: "DEV-QR-01",
    deviceCode: "QR-GATE-PWA",
    name: "Guard PWA Camera QR Scanner",
    deviceType: "qr_scanner",
    location: "All Gates",
    protocol: "Browser MediaStream (jsQR)",
    connectivityStatus: "online",
    lastHeartbeat: new Date().toISOString(),
    eventType: "visitor_pass_scan",
  },
  {
    id: "DEV-CMS-01",
    deviceCode: "CMS-BRIDGE",
    name: "CMS & Private Media Storage Adapter",
    deviceType: "cms_connector",
    location: "Central Server",
    protocol: "Server-Side REST / Signed URL",
    connectivityStatus: "unconfigured",
    lastHeartbeat: null,
    eventType: "media_ingest_and_playback",
  },
  {
    id: "DEV-DRONE-01",
    deviceCode: "DRONE-RTMP",
    name: "Authorized Perimeter Drone Ingest",
    deviceType: "drone_feed",
    location: "Perimeter",
    protocol: "RTMP/RTSP via MediaMTX",
    connectivityStatus: "unconfigured",
    lastHeartbeat: null,
    eventType: "live_aerial_video",
  },
];

export function CommandPostAndDevicePanel({
  onEmergencyEscalate,
}: {
  onEmergencyEscalate?: ((reason: string) => void) | undefined;
}) {
  const { currentUser, activeRole } = useAuth();
  const { cameras, healthById } = useCameraPlatform();
  const { selectedFacility } = useFacilities();
  const { activeVisits, securityAlerts, barrierGates } = useRegistry();
  const { visitors } = useSiteOps();
  const { sensors } = useSensors();

  const [handovers, setHandovers] = useKept<ShiftHandoverRecord>(
    "handovers",
    HANDOVER_KEY,
    () => [],
    BY_ID,
  );
  const [extraDevices, setExtraDevices] = useKept<UnifiedDeviceRecord>(
    "devices",
    DEVICES_KEY,
    () => DEFAULT_ADAPTER_DEVICES,
    { ...BY_ID, defaults: DEFAULT_ADAPTER_DEVICES },
  );

  const [incomingOfficer, setIncomingOfficer] = useState("");
  const [handoverNotes, setHandoverNotes] = useState("");
  const [emergencyNote, setEmergencyNote] = useState("");

  // Add device form
  const [devCode, setDevCode] = useState("");
  const [devName, setDevName] = useState("");
  const [devType, setDevType] = useState<UnifiedDeviceRecord["deviceType"]>("rfid_reader");
  const [devProtocol, setDevProtocol] = useState("REST Webhook");

  const actor = currentUser?.fullName ?? "Gate Security Officer";
  const locationName = selectedFacility?.name ?? "All Locations";
  const offlineCameras = cameras.filter(
    (c) => (healthById[c.id]?.status ?? c.status) !== "ONLINE",
  ).length;
  const openAlerts = securityAlerts.filter((a) => a.status !== "RESOLVED").length;
  const visitorsInside = visitors.filter((v) => v.status === "inside").length;

  // Combine live cameras, sensors, barriers, and registered adapters into unified 15-source inventory
  const unifiedDevices: UnifiedDeviceRecord[] = [
    ...cameras.map((c) => ({
      id: c.id,
      deviceCode: c.cameraId,
      name: c.name,
      deviceType: (c.streamType === "mobile_stream"
        ? "mobile_camera"
        : c.sourceCategory === "Drone Cameras"
          ? "drone_feed"
          : "anpr_camera") as UnifiedDeviceRecord["deviceType"],
      location: c.location,
      protocol: c.streamType.toUpperCase(),
      connectivityStatus: (c.streamType === "simulated"
        ? "simulated_test"
        : (healthById[c.id]?.status ?? c.status) === "ONLINE"
          ? "online"
          : "offline") as UnifiedDeviceRecord["connectivityStatus"],
      lastHeartbeat: healthById[c.id]?.lastHeartbeat ?? c.lastHeartbeat,
      eventType: "video_stream_and_anpr",
    })),
    ...sensors.map((s) => ({
      id: s.id,
      deviceCode: s.deviceId,
      name: s.name,
      deviceType: (s.type === "vibration"
        ? "vibration_sensor"
        : "iot_sensor") as UnifiedDeviceRecord["deviceType"],
      location: s.facilityId,
      protocol: "MQTT -> Supabase Bridge",
      connectivityStatus: "unconfigured" as const,
      lastHeartbeat: null,
      eventType: `sensor_${s.type}`,
    })),
    ...barrierGates.map((g) => ({
      id: g.gateId,
      deviceCode: g.gateId,
      name: g.name,
      deviceType: "barrier_controller" as const,
      location: g.cameraId,
      protocol: g.isRealHardware ? "Relay Controller (Auth PIN)" : "Software Simulation",
      connectivityStatus: (g.isRealHardware
        ? "unconfigured"
        : "simulated_test") as UnifiedDeviceRecord["connectivityStatus"],
      lastHeartbeat: g.lastActionAt,
      eventType: "gate_actuation",
    })),
    ...extraDevices,
  ];

  async function handleSubmitHandover(e: React.FormEvent) {
    e.preventDefault();
    if (incomingOfficer.trim().length < 2) {
      toast.error("Enter the incoming officer name for shift handover.");
      return;
    }
    const rec: ShiftHandoverRecord = {
      id: `SHIFT-${Date.now()}`,
      locationName,
      outgoingOfficer: actor,
      incomingOfficer: incomingOfficer.trim(),
      timestamp: new Date().toISOString(),
      vehiclesInside: activeVisits.length,
      visitorsInside,
      offlineCameras,
      openAlerts,
      notes: handoverNotes.trim() || "Standard shift transfer — no pending escalations.",
      acknowledgedAt: null,
    };
    setHandovers((prev) => [rec, ...prev]);
    await auditService.log({
      userId: currentUser?.id ?? "usr-guard",
      userName: actor,
      userRole: activeRole,
      action: "SETTINGS_UPDATE",
      category: "AUTH",
      entity: "SHIFT_HANDOVER",
      entityId: rec.id,
      summary: `Shift handover logged by ${actor} to ${rec.incomingOfficer} at ${locationName} (${rec.vehiclesInside} vehicles, ${rec.visitorsInside} visitors inside).`,
    });
    setIncomingOfficer("");
    setHandoverNotes("");
    toast.success("Shift handover recorded and logged to officer activity audit.");
  }

  async function handleEmergency() {
    const msg =
      emergencyNote.trim() || `Emergency escalation triggered at ${locationName} by ${actor}`;
    onEmergencyEscalate?.(msg);
    await auditService.log({
      userId: currentUser?.id ?? "usr-guard",
      userName: actor,
      userRole: activeRole,
      action: "ALERT_RESOLVE",
      category: "SECURITY",
      entity: "EMERGENCY_ESCALATION",
      entityId: `SOS-${Date.now()}`,
      summary: msg,
    });
    setEmergencyNote("");
    toast.error("Emergency escalation dispatched to Command & Control Center.");
  }

  function handleRegisterDevice(e: React.FormEvent) {
    e.preventDefault();
    if (!devCode.trim() || !devName.trim()) {
      toast.error("Device code and name are required.");
      return;
    }
    setExtraDevices((prev) => [
      {
        id: `DEV-${Date.now()}`,
        deviceCode: devCode.trim().toUpperCase(),
        name: devName.trim(),
        deviceType: devType,
        location: locationName,
        protocol: devProtocol,
        connectivityStatus: "unconfigured",
        lastHeartbeat: null,
        eventType: devType,
      },
      ...prev,
    ]);
    setDevCode("");
    setDevName("");
    toast.success("Device registered as Adapter Ready (Not Configured until hardware connects).");
  }

  return (
    <div className="space-y-5" aria-label="Command Post Operations and Unified Device Registry">
      <PageHeader
        title="Command Post Operations & Unified Multi-Source Device Registry"
        description="Gate shift handovers, emergency escalation, officer activity logs, and truthful health tracking across all 15 hardware/software source types."
      />

      {/* Emergency Escalation Strip */}
      <section className="flex flex-col gap-3 rounded-xl border border-destructive/50 bg-destructive/5 p-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <AlertOctagon className="size-6 shrink-0 text-destructive" />
          <div>
            <p className="text-sm font-bold text-destructive">Gate Emergency Escalation</p>
            <p className="text-xs text-muted-foreground">
              Raises an immediate Critical incident in Command Center and logs officer attribution.
            </p>
          </div>
        </div>
        <div className="flex flex-1 gap-2 sm:justify-end">
          <Input
            value={emergencyNote}
            onChange={(e) => setEmergencyNote(e.target.value)}
            placeholder="Emergency details (e.g. Forced entry at Gate 1)..."
            className="h-9 max-w-sm text-xs"
          />
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => void handleEmergency()}
          >
            Escalate Now
          </Button>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Shift Handover */}
        <form onSubmit={(e) => void handleSubmitHandover(e)} className={`${opsPanel} space-y-3`}>
          <h2 className="flex items-center gap-1.5 text-base font-semibold">
            <ClipboardList className="size-4 text-primary" />
            Shift Handover Checklist ({locationName})
          </h2>
          <p className="text-xs text-muted-foreground">
            Current Snapshot: <strong>{activeVisits.length}</strong> vehicles inside ·{" "}
            <strong>{visitorsInside}</strong> visitors inside · <strong>{openAlerts}</strong> open
            alerts · <strong>{offlineCameras}</strong> cameras offline.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="sh-in">Incoming Officer</Label>
              <Input
                id="sh-in"
                value={incomingOfficer}
                onChange={(e) => setIncomingOfficer(e.target.value)}
                placeholder="Officer R. Karthik"
                className="mt-1"
                required
              />
            </div>
            <div>
              <Label htmlFor="sh-notes">Handover Notes</Label>
              <Input
                id="sh-notes"
                value={handoverNotes}
                onChange={(e) => setHandoverNotes(e.target.value)}
                placeholder="Pending approvals, gate status, VIP arrivals..."
                className="mt-1"
              />
            </div>
          </div>
          <Button type="submit" size="sm" className="gap-1.5">
            <ShieldCheck className="size-4" /> Log Shift Handover
          </Button>

          {handovers.length > 0 && (
            <ul className="max-h-48 divide-y divide-border pt-2 text-xs overflow-y-auto">
              {handovers.map((h) => (
                <li key={h.id} className="py-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">
                      {h.outgoingOfficer} → {h.incomingOfficer} ({h.locationName})
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {new Date(h.timestamp).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <p className="text-muted-foreground">{h.notes}</p>
                </li>
              ))}
            </ul>
          )}
        </form>

        {/* Register Multi-Source Device */}
        <form onSubmit={handleRegisterDevice} className={`${opsPanel} space-y-3`}>
          <h2 className="flex items-center gap-1.5 text-base font-semibold">
            <Cpu className="size-4 text-primary" />
            Register Integration Source / Device (15 Supported Types)
          </h2>
          <p className="text-xs text-muted-foreground">
            Unconnected devices always display as <strong>Unconfigured</strong> or{" "}
            <strong>Simulated Test</strong> — hardware is never misrepresented as live production.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="dev-code">Device Code</Label>
              <Input
                id="dev-code"
                value={devCode}
                onChange={(e) => setDevCode(e.target.value)}
                placeholder="RFID-EAST-02"
                className="mt-1 font-mono"
                required
              />
            </div>
            <div>
              <Label htmlFor="dev-name">Display Name</Label>
              <Input
                id="dev-name"
                value={devName}
                onChange={(e) => setDevName(e.target.value)}
                placeholder="East Gate RFID Boom"
                className="mt-1"
                required
              />
            </div>
            <div>
              <Label htmlFor="dev-type">Source Type</Label>
              <select
                id="dev-type"
                className={`${opsSelect} mt-1`}
                value={devType}
                onChange={(e) => setDevType(e.target.value as UnifiedDeviceRecord["deviceType"])}
              >
                <option value="cctv_camera">CCTV Camera</option>
                <option value="anpr_camera">ANPR Camera</option>
                <option value="mobile_camera">Mobile Camera</option>
                <option value="drone_feed">Authorized Drone Feed</option>
                <option value="rfid_reader">RFID Reader</option>
                <option value="qr_scanner">QR Scanner</option>
                <option value="access_control">Access Control (PACS)</option>
                <option value="parking_system">Parking System</option>
                <option value="iot_sensor">IoT Sensor</option>
                <option value="vibration_sensor">Vibration Sensor</option>
                <option value="barrier_controller">Barrier System</option>
                <option value="visitor_system">Visitor Management</option>
                <option value="directory_sync">Employee / Company DB</option>
                <option value="cms_connector">CMS Connector</option>
                <option value="third_party_api">Authorized Third-Party API</option>
              </select>
            </div>
            <div>
              <Label htmlFor="dev-proto">Protocol / API</Label>
              <Input
                id="dev-proto"
                value={devProtocol}
                onChange={(e) => setDevProtocol(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>
          <Button type="submit" size="sm" className="gap-1.5">
            <Plus className="size-4" /> Register Device Source
          </Button>
        </form>
      </div>

      {/* Unified Device Registry Table */}
      <section className={`${opsPanel} space-y-3`}>
        <h2 className="flex items-center gap-1.5 text-base font-semibold">
          <Radio className="size-4 text-primary" />
          Unified Multi-Source Device &amp; Integration Health ({unifiedDevices.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-ops-panel/70 font-mono text-[10px] uppercase text-muted-foreground">
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Source Name</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Location</th>
                <th className="px-3 py-2">Protocol</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Last Heartbeat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {unifiedDevices.map((d) => (
                <tr key={d.id}>
                  <td className="px-3 py-2 font-mono font-bold">{d.deviceCode}</td>
                  <td className="px-3 py-2 font-medium">{d.name}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{d.deviceType}</td>
                  <td className="px-3 py-2">{d.location}</td>
                  <td className="px-3 py-2 text-muted-foreground">{d.protocol}</td>
                  <td className="px-3 py-2">
                    <Badge
                      variant={
                        d.connectivityStatus === "online"
                          ? "default"
                          : d.connectivityStatus === "offline"
                            ? "destructive"
                            : "outline"
                      }
                      className="text-[10px] uppercase"
                    >
                      {d.connectivityStatus.replace(/_/g, " ")}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 font-mono text-[10px] text-muted-foreground">
                    {d.lastHeartbeat
                      ? new Date(d.lastHeartbeat).toLocaleTimeString("en-IN")
                      : "Never"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
