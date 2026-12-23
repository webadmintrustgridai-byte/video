import { afterEach, describe, expect, it, vi } from "vitest";

import { rankCameraActivity } from "@/lib/anpr/activity-engine";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import { isRepeatCameraAlert } from "@/lib/anpr/camera-health-engine";
import type { ManufacturingFacility } from "@/lib/anpr/facility-types";
import { computeHourlyMovements, computeVehicleCounts } from "@/lib/anpr/gate-counts";
import { assignCamera, facilityCameraScope, scopePlatformData } from "@/lib/anpr/location-scope";
import { processMovementEvent } from "@/lib/anpr/movement-engine";
import type {
  BlacklistRecord,
  SecurityAlert,
  VehicleMovementRecord,
} from "@/lib/anpr/registry-types";
import {
  appendReading,
  ingestReading,
  sensorConnectivity,
  sensorEventsToIncidents,
} from "@/lib/anpr/sensor-engine";
import type { SensorReading, SensorRecord } from "@/lib/anpr/sensor-types";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import type { CameraAlert, CameraRecord } from "@/lib/anpr/types";
import { buildPhonePath, parsePhonePath, publishWhip, whipUrl } from "@/lib/anpr/whip-publisher";

const TZ = "Asia/Kolkata";
const NOW = new Date("2026-03-10T10:30:00+05:30");
const at = (time: string, day = "2026-03-10") => new Date(`${day}T${time}:00+05:30`).toISOString();

const camera = (cameraId: string, direction: CameraRecord["direction"] = "Entry") =>
  ({
    id: `row-${cameraId}`,
    cameraId,
    name: cameraId,
    location: "",
    zone: "",
    direction,
  }) as CameraRecord;

const visit = (patch: Partial<VehicleMovementRecord>) =>
  ({
    id: `V-${Math.random()}`,
    plateNumber: "TN 01 AA 0001",
    normalizedPlate: "TN01AA0001",
    entryTimestamp: at("09:00"),
    entryCameraId: "CAM-01",
    exitTimestamp: null,
    exitCameraId: null,
    status: "ACTIVE",
    barrierAction: "ALLOWED",
    missingEntry: false,
    ...patch,
  }) as VehicleMovementRecord;

const alert = (patch: Partial<SecurityAlert>) =>
  ({
    id: `A-${Math.random()}`,
    vehicleNumber: "KA 03 MN 9091",
    cameraId: "CAM-01",
    detectionTimestamp: at("09:30"),
    barrierActionTaken: "HELD_CLOSED",
    status: "NEW",
    ...patch,
  }) as SecurityAlert;

const facility = (id: string, cameraIds: string[] = []) =>
  ({
    id,
    facilityId: id.toUpperCase(),
    name: id,
    locations: [],
    videoSources: cameraIds.map((cameraId) => ({ id: cameraId, cameraId })),
  }) as unknown as ManufacturingFacility;

describe("vehicle counts", () => {
  const count = (visits: VehicleMovementRecord[], alerts: SecurityAlert[] = []) =>
    computeVehicleCounts({ visits, alerts, detections: [], timeZone: TZ, now: NOW });

  it("counts entries, exits and vehicles inside, including one that arrived yesterday", () => {
    const result = count([
      visit({}),
      visit({ status: "COMPLETED", exitTimestamp: at("10:00"), exitCameraId: "CAM-02" }),
      visit({ entryTimestamp: at("20:00", "2026-03-09") }),
      visit({
        entryTimestamp: at("20:00", "2026-03-09"),
        status: "COMPLETED",
        exitTimestamp: at("08:00"),
      }),
    ]);
    expect(result).toMatchObject({ checkIns: 2, checkOuts: 2, totalMovements: 4, inside: 2 });
  });

  it("uses the site's own midnight, not UTC", () => {
    // 01:00 IST is still the previous day in UTC.
    expect(count([visit({ entryTimestamp: at("01:00") })]).checkIns).toBe(1);
  });

  it("keeps blocked attempts out of entries and occupancy, and counts one attempt once", () => {
    const result = count(
      [
        visit({
          barrierAction: "HELD",
          plateNumber: "KA 03 MN 9091",
          entryTimestamp: at("09:30"),
        }),
      ],
      [alert({}), alert({ cameraId: "CAM-02", detectionTimestamp: at("10:00") })],
    );
    expect(result).toMatchObject({ checkIns: 0, inside: 0, blockedAttempts: 2 });
  });

  it("puts each movement in its local hour", () => {
    const rows = computeHourlyMovements([visit({})], TZ, NOW);
    expect(rows).toHaveLength(11);
    expect(rows[9]).toMatchObject({ hour: "09:00", checkIns: 1, checkOuts: 0 });
  });

  it("does not open a visit for a blacklisted vehicle", () => {
    const detection = {
      id: "D1",
      plateNumber: "KA 03 MN 9091",
      cameraId: "CAM-01",
      detectionTimestamp: at("09:30"),
    } as DetectionRecord;
    const watchlisted = {
      id: "B1",
      vehicleNumber: "KA 03 MN 9091",
      normalizedPlate: "KA 03 MN 9091",
      threatLevel: "CRITICAL",
      reason: "Test",
      status: "ACTIVE",
    } as unknown as BlacklistRecord;
    const result = processMovementEvent(detection, camera("CAM-01"), [], [watchlisted], [], []);
    expect(result.newVisit ?? result.updatedVisit).toBeUndefined();
    expect(result.securityAlert?.barrierActionTaken).toBe("HELD_CLOSED");
  });
});

describe("location scope", () => {
  it("moves a camera so it belongs to one location only", () => {
    const moved = assignCamera([facility("a", ["CAM-01"]), facility("b")], camera("cam-01"), "b");
    expect(moved[0]!.videoSources).toHaveLength(0);
    expect(moved[1]!.videoSources.map((s) => s.cameraId)).toEqual(["cam-01"]);
    const removed = assignCamera(moved, camera("CAM-01"), null);
    expect(removed.every((f) => f.videoSources.length === 0)).toBe(true);
  });

  it("shows only the selected location's records, and everything when none is selected", () => {
    const data = {
      cameras: [camera("CAM-01"), camera("CAM-09")],
      cameraAlerts: [],
      detections: [],
      visits: [visit({}), visit({ entryCameraId: "CAM-09" })],
      securityAlerts: [alert({}), alert({ cameraId: "CAM-09" })],
      barrierGates: [],
      auditLogs: [],
      evidenceList: [],
    };
    const local = scopePlatformData(data, facilityCameraScope(facility("a", ["CAM-01"])));
    expect(local.cameras).toHaveLength(1);
    expect(local.visits).toHaveLength(1);
    expect(local.securityAlerts).toHaveLength(1);
    expect(scopePlatformData(data, facilityCameraScope(facility("empty"))).visits).toHaveLength(0);
    expect(scopePlatformData(data, facilityCameraScope(null)).visits).toHaveLength(2);
  });
});

describe("sensors", () => {
  const sensor: SensorRecord = {
    id: "S1",
    deviceId: "TEMP-01",
    name: "Server room",
    type: "temperature",
    facilityId: "a",
    cameraId: "CAM-01",
    warnAt: 40,
    criticalAt: 60,
    enabled: true,
    createdAt: at("08:00"),
  };

  function send(values: Array<[number, string]>, source: "gateway" | "manual_test" = "gateway") {
    let readings: SensorReading[] = [];
    const events = values.flatMap(([value, time]) => {
      const result = ingestReading(
        { deviceId: "temp-01", value, recordedAt: at(time) },
        [sensor],
        readings,
        source,
      );
      if (!result.ok) return [];
      readings = appendReading(readings, result.reading);
      return result.event ? [result.event] : [];
    });
    return { readings, events };
  }

  it("alerts when the level rises, not on every high reading", () => {
    const { events } = send([
      [25, "09:00"],
      [45, "09:01"],
      [46, "09:02"],
      [70, "09:03"],
      [30, "09:04"],
      [45, "09:05"],
    ]);
    expect(events.map((e) => e.level)).toEqual(["warning", "critical", "warning"]);
  });

  it("ignores duplicates and never alerts about a late reading", () => {
    const { readings, events } = send([
      [25, "09:10"],
      [70, "09:05"],
      [25, "09:10"],
    ]);
    expect(readings).toHaveLength(2);
    expect(events).toHaveLength(0);
  });

  it("rejects unknown devices and malformed payloads", () => {
    expect(ingestReading({ deviceId: "X", value: 1 }, [sensor], [], "gateway").ok).toBe(false);
    expect(ingestReading({ deviceId: "TEMP-01", value: "hot" }, [sensor], [], "gateway").ok).toBe(
      false,
    );
  });

  it("does not call a sensor online because of a test reading", () => {
    const now = Date.parse(at("09:01"));
    expect(sensorConnectivity(sensor, send([[25, "09:00"]], "manual_test").readings, now)).toBe(
      "never_reported",
    );
    expect(sensorConnectivity(sensor, send([[25, "09:00"]]).readings, now)).toBe("online");
    expect(
      sensorConnectivity(sensor, send([[25, "09:00"]]).readings, Date.parse(at("09:30"))),
    ).toBe("offline");
  });

  it("raises an incident on the linked camera and location", () => {
    const incidents = sensorEventsToIncidents(
      send([[70, "09:00"]]).events,
      [sensor],
      [camera("CAM-01")],
      [facility("a")],
    );
    expect(incidents[0]).toMatchObject({
      cameraId: "CAM-01",
      facilityId: "a",
      severity: "Critical",
      status: "Open",
    });
  });
});

describe("camera alerts", () => {
  it("does not repeat an open alert, but alerts again after acknowledgement or recovery", () => {
    const camAlert = (eventType: string, acknowledged = false, cameraId = "CAM-01") =>
      ({ cameraId, eventType, acknowledged }) as CameraAlert;
    const drop = camAlert("offline");
    expect(isRepeatCameraAlert(drop, [camAlert("offline")])).toBe(true);
    expect(isRepeatCameraAlert(drop, [camAlert("offline", true)])).toBe(false);
    expect(isRepeatCameraAlert(drop, [camAlert("recovered"), camAlert("offline")])).toBe(false);
    expect(isRepeatCameraAlert(drop, [camAlert("offline", false, "CAM-02")])).toBe(false);
  });
});

describe("activity ranking", () => {
  it("puts the most severe open feed first and leaves quiet feeds out", () => {
    const incident = (cameraId: string, severity: string, status = "Open") =>
      ({
        id: cameraId,
        cameraId,
        severity,
        status,
        timestamp: at("09:00"),
        vehicleNumber: "",
      }) as EnterpriseIncidentRecord;
    const ranked = rankCameraActivity(
      [camera("CAM-01"), camera("CAM-02"), camera("CAM-03")],
      [
        incident("CAM-01", "Medium"),
        incident("CAM-02", "Critical"),
        incident("CAM-03", "Critical", "Resolved"),
      ],
      [],
    );
    expect(ranked.map((r) => r.camera.cameraId)).toEqual(["CAM-02", "CAM-01"]);
  });
});

describe("phone publishing", () => {
  afterEach(() => vi.unstubAllGlobals());

  class FakePeer {
    static last: FakePeer;
    iceGatheringState = "complete";
    connectionState = "new";
    localDescription = { sdp: "offer" };
    onconnectionstatechange: (() => void) | null = null;
    addTransceiver = vi.fn();
    createOffer = vi.fn(async () => ({}));
    setLocalDescription = vi.fn(async () => undefined);
    setRemoteDescription = vi.fn(async () => undefined);
    close = vi.fn();
    constructor() {
      FakePeer.last = this;
    }
  }
  const stream = { getTracks: () => [{}] } as unknown as MediaStream;

  it("names a phone's path so the dashboard can find its site", () => {
    const path = buildPhonePath("MDU 01", "phone-a1");
    expect(path).toBe("mobile/mdu-01/phone-a1");
    expect(parsePhonePath(path)).toEqual({ siteSlug: "mdu-01", deviceId: "phone-a1" });
    expect(parsePhonePath("cam-01")).toBeNull();
  });

  it("reports live only after the connection is up, and ends the session on close", async () => {
    vi.stubGlobal("RTCPeerConnection", FakePeer);
    const fetchFn = vi.fn(
      async () => new Response("answer", { status: 201, headers: { Location: "/session/1" } }),
    );
    const states: string[] = [];
    const session = await publishWhip(
      whipUrl("http://gw:8889/", "mobile/a/b"),
      stream,
      [],
      (s) => states.push(s),
      fetchFn as unknown as typeof fetch,
    );
    expect(states).toEqual(["connecting"]);
    FakePeer.last.connectionState = "connected";
    FakePeer.last.onconnectionstatechange?.();
    expect(states).toEqual(["connecting", "live"]);
    await session.close();
    expect(fetchFn).toHaveBeenLastCalledWith("http://gw:8889/session/1", { method: "DELETE" });
  });

  it("fails clearly when the gateway refuses or cannot be reached", async () => {
    vi.stubGlobal("RTCPeerConnection", FakePeer);
    const run = (fetchFn: () => Promise<Response>) =>
      publishWhip("http://gw/x/whip", stream, [], () => {}, fetchFn as unknown as typeof fetch);
    await expect(run(async () => new Response("", { status: 401 }))).rejects.toThrow("HTTP 401");
    await expect(run(() => Promise.reject(new Error("net")))).rejects.toThrow("not be reached");
    expect(FakePeer.last.close).toHaveBeenCalled();
  });
});
