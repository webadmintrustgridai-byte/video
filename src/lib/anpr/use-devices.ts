import { useMemo } from "react";

import { useCameraPlatform } from "./camera-context";
import { tableOf } from "./detail-table";
import { useFacilities } from "./facility-context";
import { deriveGatewayPath, isDirectRtspUrl, resolvePlaybackSource } from "./gateway";
import { cameraKey } from "./location-scope";
import { useRegistry } from "./registry-context";
import { useSensors } from "./sensor-context";
import { latestReading, sensorConnectivity } from "./sensor-engine";
import type { CameraRecord, GatewayConfig } from "./types";
import { BY_ID, useKept } from "./use-shared-list";

export const DEVICE_TYPES = {
  cctv_camera: "CCTV camera",
  anpr_camera: "Number plate camera",
  mobile_camera: "Phone camera",
  drone_feed: "Drone camera",
  rfid_reader: "RFID reader",
  qr_scanner: "QR scanner",
  access_control: "Access control",
  parking_system: "Parking system",
  iot_sensor: "IoT sensor",
  vibration_sensor: "Vibration sensor",
  barrier_controller: "Barrier",
  visitor_system: "Visitor system",
  directory_sync: "Company database (HR, payroll)",
  cms_connector: "CMS (video management)",
  third_party_api: "Other company's API",
} as const;

export type DeviceType = keyof typeof DEVICE_TYPES;
export type DeviceStatus = "online" | "degraded" | "offline" | "unconfigured" | "simulated_test";

export const DEVICE_STATUS: Record<DeviceStatus, string> = {
  online: "Connected",
  degraded: "Slow",
  offline: "Not answering",
  unconfigured: "Not connected yet",
  simulated_test: "Sample only",
};

export interface UnifiedDeviceRecord {
  id: string;
  deviceCode: string;
  name: string;
  deviceType: DeviceType;
  location: string;
  protocol: string;
  connectivityStatus: DeviceStatus;
  lastHeartbeat: string | null;
  eventType: string;
  /** Web address used to test the connection. Never holds a password. */
  address?: string;
  facilityId?: string;
  zoneId?: string;
  /** Where the login is kept, for example "in the video server". Never the login itself. */
  loginKeptIn?: string;
  lastTestAt?: string;
  lastError?: string;
}

const DEVICES_KEY = "gatewatch_ent_devices_v1";

const STARTING_DEVICES: UnifiedDeviceRecord[] = [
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

/** The devices staff registered themselves. Cameras, sensors and barriers have their own lists. */
export const useOwnDevices = () =>
  useKept<UnifiedDeviceRecord>("devices", DEVICES_KEY, () => STARTING_DEVICES, {
    ...BY_ID,
    defaults: STARTING_DEVICES,
  });

export interface DeviceRow extends UnifiedDeviceRecord {
  source: "camera" | "sensor" | "barrier" | "own";
  site: string;
  area: string;
}

function cameraType(camera: CameraRecord): DeviceType {
  if (camera.streamType === "mobile_stream") return "mobile_camera";
  if (camera.sourceCategory === "Drone Cameras") return "drone_feed";
  if (camera.sourceCategory === "CCTV Cameras" || camera.sourceCategory === "IP Cameras") {
    return "cctv_camera";
  }
  return "anpr_camera";
}

/** Everything that is or can be connected, in one list, with the place it belongs to. */
export function useAllDevices(own: UnifiedDeviceRecord[]): DeviceRow[] {
  const { cameras, healthById } = useCameraPlatform();
  const { facilities } = useFacilities();
  const { sensors, readings } = useSensors();
  const { barrierGates } = useRegistry();

  return useMemo(() => {
    const placeOfCamera = (cameraId: string) => {
      const key = cameraKey(cameraId);
      for (const f of facilities) {
        const source = f.videoSources.find((s) => cameraKey(s.cameraId) === key);
        if (!source) continue;
        const area = f.locations.find((l) => l.id === source.locationId)?.name ?? "";
        return { facilityId: f.id, zoneId: source.locationId, site: f.name, area };
      }
      return { facilityId: "", zoneId: "", site: "", area: "" };
    };
    const placeOf = (facilityId = "", zoneId = "") => {
      const f = facilities.find((x) => x.id === facilityId);
      return { site: f?.name ?? "", area: f?.locations.find((l) => l.id === zoneId)?.name ?? "" };
    };
    return [
      ...cameras.map((c): DeviceRow => {
        const health = healthById[c.id];
        return {
          id: c.id,
          source: "camera",
          deviceCode: c.cameraId,
          name: c.name,
          deviceType: cameraType(c),
          location: c.location,
          protocol: c.streamType.toUpperCase(),
          connectivityStatus:
            c.streamType === "simulated"
              ? "simulated_test"
              : (health?.status ?? c.status) === "ONLINE"
                ? "online"
                : "offline",
          lastHeartbeat: health?.lastHeartbeat ?? c.lastHeartbeat,
          eventType: "video_stream_and_anpr",
          ...(health?.lastError ? { lastError: health.lastError } : {}),
          ...placeOfCamera(c.cameraId),
        };
      }),
      ...sensors.map((s): DeviceRow => {
        const latest = latestReading(readings, s.id);
        const state = sensorConnectivity(s, readings);
        return {
          id: s.id,
          source: "sensor",
          deviceCode: s.deviceId,
          name: s.name,
          deviceType: s.type === "vibration" ? "vibration_sensor" : "iot_sensor",
          location: s.facilityId,
          protocol: "MQTT",
          connectivityStatus:
            state === "online" ? "online" : state === "offline" ? "offline" : "unconfigured",
          lastHeartbeat: latest?.recordedAt ?? null,
          eventType: `sensor_${s.type}`,
          facilityId: s.facilityId,
          ...placeOf(s.facilityId),
        };
      }),
      ...barrierGates.map((g): DeviceRow => ({
        id: g.gateId,
        source: "barrier",
        deviceCode: g.gateId,
        name: g.name,
        deviceType: "barrier_controller",
        location: g.cameraId,
        protocol: g.isRealHardware ? "Relay controller" : "Software only",
        connectivityStatus: g.isRealHardware
          ? g.hardwareConfirmed
            ? "online"
            : "unconfigured"
          : "simulated_test",
        lastHeartbeat: g.isRealHardware ? g.lastActionAt : null,
        eventType: "gate_actuation",
        ...placeOfCamera(g.cameraId),
      })),
      ...own.map((d): DeviceRow => ({ ...d, source: "own", ...placeOf(d.facilityId, d.zoneId) })),
    ];
  }, [cameras, healthById, facilities, sensors, readings, barrierGates, own]);
}

export const deviceTable = (devices: readonly DeviceRow[]) =>
  tableOf(devices, [
    ["Code", (d) => d.deviceCode],
    ["Name", (d) => d.name],
    ["Type", (d) => DEVICE_TYPES[d.deviceType]],
    ["Site", (d) => d.site || "No site yet"],
    ["Area", (d) => d.area || d.location],
    ["Status", (d) => DEVICE_STATUS[d.connectivityStatus]],
    ["Connection", (d) => d.protocol],
    ["Problem", (d) => d.lastError],
  ]);

export interface TestResult {
  id: string;
  ok: boolean;
  text: string;
  at: string;
}

type Outcome = Pick<TestResult, "ok" | "text">;

/** Only asks whether the address answers. A browser may not read more from another computer. */
export async function testAddress(address: string, waitMs = 6000): Promise<Outcome> {
  const url = address.trim();
  if (!url) return { ok: false, text: "No address yet. Write the address first" };
  if (isDirectRtspUrl(url) || /^(rtmp|mqtt|tcp):/i.test(url)) {
    return { ok: false, text: "A browser cannot test this kind of address. Use the video server" };
  }
  if (!/^https?:\/\/\S+$/i.test(url)) {
    return { ok: false, text: "The address must start with https:// or http://" };
  }
  if (/\/\/[^/]*@/.test(url)) {
    return { ok: false, text: "Remove the user name and password from the address" };
  }
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), waitMs);
  try {
    await fetch(url, { mode: "no-cors", cache: "no-store", signal: stop.signal });
    return { ok: true, text: "The address answers" };
  } catch {
    return {
      ok: false,
      text: "No answer. Check that the device is on, and that this computer is on its network",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function testCamera(camera: CameraRecord, gateway: GatewayConfig): Promise<Outcome> {
  if (!camera.enabled) return { ok: false, text: "This camera is switched off" };
  const source = resolvePlaybackSource(camera, gateway);
  if (source.protocol === "simulated") {
    return { ok: false, text: "Sample camera. Change it and write the real address" };
  }
  if (source.protocol === "mobile_stream") {
    return { ok: false, text: "A phone sends this picture. Open Photo or video on the phone" };
  }
  if (source.error) return { ok: false, text: source.error };
  const result = await testAddress(source.playbackUrl);
  if (result.ok || !source.viaGateway) return result;
  const path = deriveGatewayPath(camera.streamUrl, camera.cameraId);
  return { ok: false, text: `The video server gives no answer for "${path}"` };
}
