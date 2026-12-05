import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("hls.js", () => {
  class MockHls {
    static isSupported = () => true;
    static Events = {
      MANIFEST_PARSED: "hlsManifestParsed",
      FRAG_LOADED: "hlsFragLoaded",
      ERROR: "hlsError",
    };
    static ErrorTypes = {
      NETWORK_ERROR: "networkError",
      MEDIA_ERROR: "mediaError",
      OTHER_ERROR: "otherError",
    };
    loadSource = vi.fn();
    attachMedia = vi.fn();
    recoverMediaError = vi.fn();
    destroy = vi.fn();
    on = vi.fn();
  }
  return { default: MockHls };
});

import { MobileCapturePWA } from "@/components/anpr/mobile-capture-pwa";
import { OperationsDashboard } from "@/components/anpr/operations-dashboard";
import { PlatformProviders } from "@/components/anpr/platform-providers";
import type { DetectionRecord } from "@/lib/anpr/anpr-types";
import type { CommandCenterGateMetric } from "@/lib/anpr/analytics-types";
import { createDefaultCameras } from "@/lib/anpr/default-cameras";
import { GoogleSheetsSyncService } from "@/lib/anpr/google-sheets-sync-service";
import { evaluateRealTimePlatformAlerts } from "@/lib/anpr/realtime-alerts-engine";
import type {
  BlacklistRecord,
  SecurityAlert,
  VehicleMovementRecord,
  VehicleRecord,
} from "@/lib/anpr/registry-types";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";
import { REALTIME_ALERT_CATEGORIES } from "@/lib/anpr/video-evidence-types";

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.classList.remove("dark", "light");
  if (typeof URL.createObjectURL !== "function") {
    Object.defineProperty(URL, "createObjectURL", {
      writable: true,
      value: vi.fn(() => "blob:mock-media-url"),
    });
  }
});

describe("Enterprise Video Analytics Ecosystem", () => {
  it("evaluates all 8 real-time alert categories from operational telemetry", () => {
    const cameras = createDefaultCameras();
    const now = new Date().toISOString();

    const firstCam = cameras[0]!;
    const offlineCam = { ...cameras[1]!, status: "OFFLINE" as const };

    const expiredVehicle: VehicleRecord = {
      id: "VEH-EXPIRED-TEST",
      registrationNumber: "MH 12 EX 9999",
      normalizedPlate: "MH12EX9999",
      ownerName: "Vikram Rao",
      contactNumber: "+91 9845001122",
      departmentOrFlat: "Vendor Fleet",
      vehicleType: "Commercial",
      vehicleColor: "White",
      vehicleCategory: "Commercial",
      registrationDate: now.slice(0, 10),
      status: "Expired",
      notes: "Annual pass lapsed",
      createdAt: now,
      updatedAt: now,
    };

    const overstayVisit: VehicleMovementRecord = {
      id: "VISIT-OVERSTAY-TEST",
      plateNumber: "KA 05 XX 7777",
      normalizedPlate: "KA05XX7777",
      vehicleId: null,
      vehicleCategory: "Visitor",
      ownerName: "Unknown Visitor",
      departmentOrFlat: "Visitors",
      vehicleType: "SUV",
      vehicleColor: "Black",
      entryTimestamp: new Date(Date.now() - 14 * 3600_000).toISOString(),
      entryCameraId: firstCam.cameraId,
      entryCameraName: firstCam.name,
      entrySnapshotUrl: "",
      exitTimestamp: now,
      exitCameraId: firstCam.cameraId,
      exitCameraName: firstCam.name,
      exitSnapshotUrl: "",
      durationMinutes: 840,
      durationFormatted: "14h 0m",
      status: "ACTIVE",
      parkingCharge: 0,
      isOverstay: true,
      missingEntry: true,
      barrierAction: "ALLOWED",
      notes: "Overstay & exit anomaly",
      createdAt: now,
      updatedAt: now,
    };

    const blacklist: BlacklistRecord[] = [
      {
        id: "BL-TEST-01",
        vehicleNumber: "DL 01 BL 4444",
        normalizedPlate: "DL01BL4444",
        reason: "Stolen vehicle BOLO alert",
        threatLevel: "Critical",
        addedBy: "Security Admin",
        addedDate: now.slice(0, 10),
        status: "ACTIVE",
        supportingEvidence: "",
        createdAt: now,
        updatedAt: now,
      },
    ];

    const securityAlerts: SecurityAlert[] = [
      {
        id: "SEC-TEST-BL",
        vehicleNumber: "DL 01 BL 4444",
        threatLevel: "Critical",
        reason: "Blacklisted stolen vehicle detected at North Gate",
        cameraId: firstCam.cameraId,
        cameraName: firstCam.name,
        location: firstCam.location,
        zone: firstCam.zone,
        detectionTimestamp: now,
        snapshotUrl: "",
        status: "UNACKNOWLEDGED",
        acknowledgedBy: null,
        acknowledgedAt: null,
        resolvedBy: null,
        resolvedAt: null,
        resolutionNotes: null,
        barrierActionTaken: "HELD_CLOSED",
        createdAt: now,
      },
    ];

    const pendingDetection: DetectionRecord = {
      id: "DET-PENDING-TEST",
      cameraId: firstCam.cameraId,
      cameraName: firstCam.name,
      cameraLocation: firstCam.location,
      zone: firstCam.zone,
      plateNumber: "TN 09 CK 1482",
      rawOcrText: "TN09CK1482",
      confidence: 68,
      confidenceTier: "low",
      vehicleType: "Car",
      vehicleColor: "Silver",
      vehicleSnapshotUrl: "",
      plateSnapshotUrl: "",
      detectionTimestamp: now,
      verificationStatus: "manual_verification_required",
      processingStatus: "completed",
      source: "simulated",
      vehicleBBox: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
      plateBBox: { x: 0.3, y: 0.4, width: 0.2, height: 0.1 },
      formatType: "standard",
      isDuplicateSuppressed: false,
      auditTrail: [],
      createdAt: now,
      updatedAt: now,
    };

    const congestedGate: CommandCenterGateMetric = {
      gateCode: "Gate A",
      gateId: "GATE-01-ENTRY",
      name: "North Entrance",
      cameraId: firstCam.cameraId,
      zone: firstCam.zone,
      direction: "Entry",
      status: "Busy",
      barrierState: "OPEN",
      barrierMode: "AUTOMATIC",
      cameraHealthStatus: "ONLINE",
      latencyMs: 18,
      uptimePercent: 99.2,
      inCount: 24,
      outCount: 5,
      totalCount: 29,
      queueLength: 5,
      avgWaitSeconds: 68,
      avgProcessSeconds: 18,
      peakHour: "09:00",
      utilizationPercent: 92,
      congestionScore: 88,
      slaAchievementPercent: 74,
    };

    const alerts = evaluateRealTimePlatformAlerts({
      gates: [congestedGate],
      cameras: [firstCam, offlineCam],
      healthById: {},
      cameraAlerts: [],
      detections: [pendingDetection],
      visits: [overstayVisit],
      vehicles: [expiredVehicle],
      blacklist,
      securityAlerts,
      videoEvidence: [],
    });

    const categoriesFound = new Set(alerts.map((a) => a.category));
    for (const expectedCategory of REALTIME_ALERT_CATEGORIES) {
      expect(categoriesFound.has(expectedCategory)).toBe(true);
    }
  });

  it("queues captured evidence offline and auto-syncs when network restores", async () => {
    let contextApi: ReturnType<typeof useVideoEvidence> | null = null;
    function Harness() {
      contextApi = useVideoEvidence();
      return (
        <div>
          <span data-testid="pending-count">{contextApi.pendingSyncCount}</span>
          <span data-testid="total-evidence">{contextApi.evidenceList.length}</span>
        </div>
      );
    }

    render(
      <PlatformProviders>
        <Harness />
      </PlatformProviders>,
    );

    const initialCount = Number(screen.getByTestId("total-evidence").textContent);

    contextApi!.setOfflineSimulated(true);
    await waitFor(() => expect(contextApi!.isOnline).toBe(false));

    const savedOffline = await contextApi!.captureAndLinkEvidence({
      mediaType: "image",
      sourceType: "mobile_camera",
      title: "Offline Incident Snapshot",
      mediaUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      thumbnailUrl: "",
      vehicleNumber: "KA 05 XX 7777",
      gateId: "GATE-01-ENTRY",
      gateName: "Gate A · North entrance",
      cameraId: "CAM-01",
      cameraName: "North Entrance",
      incidentCategory: "Security Incident",
      location: "Lane 1 Inspection",
      notes: "Driver refused manual barrier log",
      incidentRemarks: "Captured while offline",
      operatorName: "Guard Kumar",
    });

    expect(savedOffline.syncStatus).toBe("QUEUED_OFFLINE");
    await waitFor(() => expect(screen.getByTestId("pending-count").textContent).toBe("1"));
    expect(Number(screen.getByTestId("total-evidence").textContent)).toBe(initialCount + 1);

    contextApi!.setOfflineSimulated(false);
    await waitFor(() => expect(contextApi!.isOnline).toBe(true));

    // Auto-sync effect transitions queued offline records to SYNCED automatically when internet returns
    await waitFor(() => expect(screen.getByTestId("pending-count").textContent).toBe("0"));
    const linked = contextApi!.getMediaForVehicle("KA05XX7777");
    expect(linked.length).toBeGreaterThanOrEqual(1);
    expect(linked[0]?.syncStatus).toBe("SYNCED");
  });

  it("renders MobileCapturePWA and uploads image evidence linked to vehicle & gate", async () => {
    render(
      <PlatformProviders>
        <MobileCapturePWA standaloneRoute />
      </PlatformProviders>,
    );

    expect(screen.getByText(/Mobile Video Capture & Field Evidence PWA/i)).toBeInTheDocument();

    const plateInput = screen.getByLabelText("Vehicle Number");
    fireEvent.change(plateInput, { target: { value: "DL 8C AB 4321" } });

    const fileInput = screen.getByLabelText("Upload Existing Image");
    const mockImage = new File(["mock-image-bytes"], "gate-damage.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [mockImage] } });

    await waitFor(() => {
      expect(screen.getByText("DL 8C AB 4321")).toBeInTheDocument();
    });
  });

  it("supports Quick Actions, 1-Click Inside/Outside filtering, 6-Tab Vehicle Detail, and Full Screen Camera Wall", async () => {
    render(<OperationsDashboard />);

    // Quick Action Command Strip buttons exist
    const quickStrip = screen.getByLabelText("Quick command actions");
    expect(
      within(quickStrip).getByRole("button", { name: /Vehicles Inside/i }),
    ).toBeInTheDocument();
    expect(
      within(quickStrip).getByRole("button", { name: /Vehicles Outside/i }),
    ).toBeInTheDocument();
    expect(within(quickStrip).getByRole("button", { name: /Live Cameras/i })).toBeInTheDocument();
    expect(
      within(quickStrip).getByRole("button", { name: /Security Alerts/i }),
    ).toBeInTheDocument();
    expect(within(quickStrip).getByRole("button", { name: /Gate Queues/i })).toBeInTheDocument();
    expect(
      within(quickStrip).getByRole("button", { name: /Mobile Capture PWA/i }),
    ).toBeInTheDocument();

    // Clicking Quick Action "Vehicles Inside" immediately opens the friendly Spotlight Panel below it
    const vehiclesInsideBtn = within(quickStrip).getByRole("button", { name: /Vehicles Inside/i });
    fireEvent.click(vehiclesInsideBtn);
    const spotlight = await screen.findByRole("region", { name: "Quick action results" });
    expect(within(spotlight).getByText("Vehicles Currently Inside Premises")).toBeInTheDocument();
    expect(
      within(spotlight).getAllByRole("button", { name: "View Profile" }).length,
    ).toBeGreaterThan(0);
    fireEvent.click(within(spotlight).getByRole("button", { name: /Close quick filter view/i }));
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "Quick action results" }),
      ).not.toBeInTheDocument(),
    );

    // 1-click Inside / Outside tracking toggle works
    const insideToggle = screen.getByRole("button", { name: "Currently Inside" });
    fireEvent.click(insideToggle);
    expect(insideToggle).toHaveAttribute("aria-pressed", "true");

    // Reset back to All Vehicles so seed plates are visible
    fireEvent.click(screen.getByRole("button", { name: "All Vehicles" }));

    // Clicking any vehicle plate opens the 6-tab Vehicle Detail Modal
    const plateButton = screen.getByRole("button", { name: "TN 09 CK 1482" });
    fireEvent.click(plateButton);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("tab", { name: /^Overview$/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("tab", { name: /^Images/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("tab", { name: /^Videos/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("tab", { name: /^Gate Activity$/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("tab", { name: /^Security Checks$/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("tab", { name: /^Movement History/i })).toBeInTheDocument();

    // Switch to Videos tab inside Vehicle Detail Dialog
    fireEvent.click(within(dialog).getByRole("tab", { name: /^Videos/i }));
    expect(within(dialog).getByRole("button", { name: /View All Videos/i })).toBeInTheDocument();

    // Close vehicle detail dialog
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Live Monitoring Wall supports Source Filter, Full Screen Wall, and Return to Overview bar
    fireEvent.click(within(quickStrip).getByRole("button", { name: /Live Cameras/i }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Live Monitoring Center/i })).toBeInTheDocument();
    });
    expect(
      screen.getByRole("button", { name: "Return to Dashboard Overview" }),
    ).toBeInTheDocument();

    expect(screen.getByRole("button", { name: /Mobile Phone Streams/i })).toBeInTheDocument();
    const fullscreenBtn = screen.getByRole("button", { name: /Full Screen Wall/i });
    fireEvent.click(fullscreenBtn);
    expect(
      screen.getByLabelText("Multi-camera monitoring wall").getAttribute("data-fullscreen-wall"),
    ).toBe("true");
  });

  it("enqueues and dispatches video evidence (with inline base64 Drive payload), blacklist, alerts, gates, and audit records to Apps Script", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const sync = new GoogleSheetsSyncService();
    sync.configure("https://script.google.com/macros/s/TEST_V4_DEPLOYMENT/exec");
    sync.clearQueue();

    const now = new Date().toISOString();
    sync.syncVideoEvidence({
      id: "EVID-SYNC-01",
      mediaType: "image",
      sourceType: "mobile_camera",
      title: "Gate A Bump Evidence",
      mediaUrl: "data:image/png;base64,iVBORw0KGgo=",
      thumbnailUrl: "data:image/png;base64,iVBORw0KGgo=",
      vehicleNumber: "KA 01 AB 1234",
      normalizedPlate: "KA01AB1234",
      gateId: "GATE-01-ENTRY",
      gateName: "Gate A · North entrance",
      cameraId: "CAM-01",
      cameraName: "North Entrance",
      incidentCategory: "Security Incident",
      location: "Lane 1",
      capturedAt: now,
      dateStr: now.slice(0, 10),
      timeStr: now.slice(11, 19),
      notes: "Test note",
      incidentRemarks: "Guard photo",
      operatorName: "Guard Rao",
      syncStatus: "SYNCED",
    });

    sync.syncBlacklist({
      id: "BL-SYNC-01",
      vehicleNumber: "MH 01 ZZ 0009",
      normalizedPlate: "MH01ZZ0009",
      reason: "Stolen permit",
      threatLevel: "Critical",
      addedBy: "Admin",
      addedDate: now.slice(0, 10),
      status: "ACTIVE",
      supportingEvidence: "",
      createdAt: now,
      updatedAt: now,
    });

    sync.syncBarrierGate({
      gateId: "GATE-01-ENTRY",
      name: "North Entrance",
      cameraId: "CAM-01",
      direction: "Entry",
      status: "OPEN",
      mode: "MANUAL",
      isRealHardware: false,
      hardwareConfirmed: false,
      lastAction: "Manual Override OPEN",
      lastActionBy: "Admin",
      lastActionAt: now,
    });

    await sync.syncNow();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const firstBody = JSON.parse((fetchMock.mock.calls[0]?.[1] as { body: string }).body) as Record<
      string,
      unknown
    >;
    expect(firstBody["action"]).toBe("syncVideoEvidence");
    expect((firstBody["evidence"] as Record<string, unknown>)["mediaDataBase64"]).toBe(
      "data:image/png;base64,iVBORw0KGgo=",
    );

    const secondBody = JSON.parse(
      (fetchMock.mock.calls[1]?.[1] as { body: string }).body,
    ) as Record<string, unknown>;
    expect(secondBody["action"]).toBe("syncBlacklist");
    expect((secondBody["blacklist"] as Record<string, unknown>)["vehicleNumber"]).toBe(
      "MH 01 ZZ 0009",
    );

    const thirdBody = JSON.parse((fetchMock.mock.calls[2]?.[1] as { body: string }).body) as Record<
      string,
      unknown
    >;
    expect(thirdBody["action"]).toBe("syncBarrierGate");
    expect((thirdBody["gate"] as Record<string, unknown>)["status"]).toBe("OPEN");

    vi.unstubAllGlobals();
  });

  it("executes Code.gs v5.0 in VM: migrates & deletes unwanted tabs while preserving all 16 datasets across 5 tabs + .gs storage", () => {
    class MockSheet {
      name: string;
      rows: unknown[][];
      constructor(name: string, initialRows: unknown[][] = []) {
        this.name = name;
        this.rows = initialRows;
      }
      getName() {
        return this.name;
      }
      getLastRow() {
        return this.rows.length;
      }
      getLastColumn() {
        return this.rows[0]?.length ?? 0;
      }
      appendRow(row: unknown[]) {
        this.rows.push([...row]);
      }
      setFrozenRows() {}
      deleteRow(rowOneBased: number) {
        this.rows.splice(rowOneBased - 1, 1);
      }
      deleteRows(startOneBased: number, count: number) {
        this.rows.splice(startOneBased - 1, count);
      }
      getRange(row: number, col: number, numRows = 1, numCols = 1) {
        const rows = this.rows;
        const styleChain = {
          setBackground: () => styleChain,
          setFontColor: () => styleChain,
          setFontWeight: () => styleChain,
          setFontFamily: () => styleChain,
        };
        return {
          ...styleChain,
          getValues() {
            const out: unknown[][] = [];
            for (let r = 0; r < numRows; r++) {
              const srcRow = rows[row - 1 + r] ?? [];
              const slice: unknown[] = [];
              for (let c = 0; c < numCols; c++) {
                slice.push(srcRow[col - 1 + c] ?? "");
              }
              out.push(slice);
            }
            return out;
          },
          setValues(vals: unknown[][]) {
            for (let r = 0; r < vals.length; r++) {
              const targetIdx = row - 1 + r;
              while (rows.length <= targetIdx) rows.push([]);
              const destRow = rows[targetIdx]!;
              const srcVals = vals[r] ?? [];
              for (let c = 0; c < srcVals.length; c++) {
                destRow[col - 1 + c] = srcVals[c];
              }
            }
          },
          setValue(val: unknown) {
            const targetIdx = row - 1;
            while (rows.length <= targetIdx) rows.push([]);
            rows[targetIdx]![col - 1] = val;
          },
          clearContent() {
            for (let r = 0; r < numRows; r++) {
              const destRow = rows[row - 1 + r];
              if (destRow) {
                for (let c = 0; c < numCols; c++) destRow[col - 1 + c] = "";
              }
            }
          },
        };
      }
    }

    const sheets: MockSheet[] = [
      new MockSheet("Sheet1", []),
      new MockSheet("VEHICLE_MASTER", [
        ["Vehicle_ID", "Registration_Number", "Owner_Name", "Vehicle_Category"],
        ["V-10", "TN 07 AB 5555", "R. Kumar", "Resident"],
      ]),
      new MockSheet("VEHICLE_TAGS", [
        ["Vehicle_Number", "Frequency_Of_Visits", "Assigned_Tags"],
        ["TN 07 AB 5555", 6, "Resident, Frequent"],
      ]),
      new MockSheet("BLACKLIST", [
        ["Blacklist_ID", "Vehicle_Number", "Threat_Level", "Reason", "Status"],
        ["BL-99", "DL 09 XX 9999", "Critical", "Unauthorized Entry", "ACTIVE"],
      ]),
      new MockSheet("DAILY_REPORT", [
        ["Report_Date", "Total_Entries", "Total_Exits"],
        ["2026-12-04", 25, 20],
      ]),
      new MockSheet("Cameras", [
        ["id", "cameraId", "name", "streamType", "status", "enabled"],
        ["cam-1", "CAM-01", "Main Gate Cam", "hls", "ONLINE", true],
      ]),
      new MockSheet("CameraAlerts", [
        [
          "id",
          "cameraId",
          "cameraName",
          "severity",
          "eventType",
          "message",
          "acknowledged",
          "createdAt",
        ],
        [
          "ALT-1",
          "CAM-01",
          "Main Gate Cam",
          "critical",
          "offline",
          "Stream lost",
          false,
          "2026-12-04T10:00:00Z",
        ],
      ]),
      new MockSheet("SYSTEM_LOGS", [
        ["Log_ID", "Timestamp", "Event_Type", "Source", "Status", "Error_Message"],
        ["L-1", "2026-12-04T09:00:00Z", "INFO", "Init", "OK", "Legacy init"],
      ]),
      new MockSheet("DB_1_Candidates", [
        ["Candidate_ID", "Name"],
        ["C-01", "Sample Candidate"],
      ]),
      new MockSheet("DB_2_Academic_Profile", [
        ["Candidate_ID", "Degree"],
        ["C-01", "B.Tech"],
      ]),
      new MockSheet("DB_3_Candidate_Activities", [
        ["Activity_ID", "Title"],
        ["A-01", "Hackathon"],
      ]),
      new MockSheet("DB_4_Entrance_Exams", [
        ["Exam_ID", "Score"],
        ["E-01", 95],
      ]),
      new MockSheet("DB_5_Assessment_Master", [
        ["Assessment_ID", "Result"],
        ["AS-01", "Pass"],
      ]),
    ];

    const propMap = new Map<string, string>();
    const mockSs = {
      getId: () => "SS-123",
      getName: () => "ANPR_VEHICLE_MONITORING_DATABASE",
      getSheets: () => [...sheets],
      getSheetByName: (n: string) => sheets.find((s) => s.name === n) ?? null,
      insertSheet: (n: string) => {
        const created = new MockSheet(n);
        sheets.push(created);
        return created;
      },
      deleteSheet: (target: MockSheet) => {
        const idx = sheets.indexOf(target);
        if (idx !== -1) sheets.splice(idx, 1);
      },
      setActiveSheet: () => {},
      moveActiveSheet: () => {},
      addEditor: () => {},
    };

    const codeGsPath = path.resolve(process.cwd(), "apps-script/Code.gs");
    const codeGsSource = fs.readFileSync(codeGsPath, "utf8");

    const sandbox: Record<string, unknown> = {
      Date,
      Math,
      JSON,
      Number,
      String,
      Boolean,
      Array,
      Object,
      Error,
      SpreadsheetApp: { getActiveSpreadsheet: () => mockSs },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k: string) => propMap.get(k) ?? null,
          setProperty: (k: string, v: string) => {
            propMap.set(k, v);
          },
          deleteProperty: (k: string) => {
            propMap.delete(k);
          },
        }),
      },
      DriveApp: {
        getFoldersByName: () => ({ hasNext: () => false, next: () => null }),
        createFolder: () => ({
          createFile: () => ({
            setDescription: () => {},
            getId: () => "DRIVE-FILE-001",
            getUrl: () => "https://drive.google.com/file/d/DRIVE-FILE-001/view",
          }),
        }),
      },
      Utilities: {
        base64Decode: (b64: string) => Buffer.from(b64, "base64"),
        newBlob: (bytes: unknown, mime: string, name: string) => ({ bytes, mime, name }),
      },
      ContentService: {
        MimeType: { JSON: "application/json" },
        createTextOutput: (txt: string) => ({
          setMimeType: () => ({ getContent: () => txt }),
        }),
      },
    };

    vm.createContext(sandbox);
    vm.runInContext(codeGsSource, sandbox);

    const initFn = sandbox["initializeDatabase"] as () => Record<string, unknown>;
    const doGetFn = sandbox["doGet"] as (e: { parameter: Record<string, string> }) => {
      getContent: () => string;
    };
    const doPostFn = sandbox["doPost"] as (e: { postData: { contents: string } }) => {
      getContent: () => string;
    };

    const initResult = initFn();
    expect(initResult["ok"]).toBe(true);

    // Only the 5 clean consolidated tabs remain; Sheet1 and all legacy tabs are deleted
    expect(sheets.map((s) => s.name)).toEqual([
      "VEHICLES",
      "VEHICLE_MOVEMENTS",
      "VIDEO_EVIDENCE",
      "CAMERAS_AND_GATES",
      "SECURITY_AND_ALERTS",
    ]);

    // Migrated Master + Tags merged on same vehicle row, Blacklist preserved, Daily Report in .gs store
    const masterRes = JSON.parse(
      doGetFn({ parameter: { action: "getVehicleMaster" } }).getContent(),
    );
    const migratedVeh = (masterRes.data as Record<string, unknown>[]).find(
      (v) => v["Registration_Number"] === "TN 07 AB 5555",
    );
    expect(migratedVeh?.["Owner_Name"]).toBe("R. Kumar");
    expect(migratedVeh?.["Assigned_Tags"]).toBe("Resident, Frequent");

    const blRes = JSON.parse(doGetFn({ parameter: { action: "getBlacklist" } }).getContent());
    expect(blRes.data).toHaveLength(1);
    expect(blRes.data[0].Vehicle_Number).toBe("DL 09 XX 9999");

    const dailyRes = JSON.parse(doGetFn({ parameter: { action: "getDailyReport" } }).getContent());
    expect(dailyRes.data).toHaveLength(1);
    expect(dailyRes.data[0].Total_Entries).toBe(25);

    // Camera heartbeat updates in-place on CAMERAS_AND_GATES + saves history in .gs store
    const hbRes = JSON.parse(
      doPostFn({
        postData: {
          contents: JSON.stringify({
            action: "recordHeartbeat",
            data: [
              { cameraId: "CAM-01", status: "ONLINE", fps: 29, latencyMs: 42, uptimePercent: 99.8 },
            ],
          }),
        },
      }).getContent(),
    );
    expect(hbRes.ok).toBe(true);
    expect(hbRes.recorded).toBe(1);

    // Acknowledge migrated camera alert inside SECURITY_AND_ALERTS
    const ackRes = JSON.parse(
      doPostFn({
        postData: { contents: JSON.stringify({ action: "acknowledgeAlert", id: "ALT-1" }) },
      }).getContent(),
    );
    expect(ackRes.updated).toBe(true);
    const alertsAfterAck = JSON.parse(
      doGetFn({ parameter: { action: "listAlerts" } }).getContent(),
    );
    expect(alertsAfterAck.data[0].acknowledged).toBe(true);

    // Video evidence saves to Drive + VIDEO_EVIDENCE tab
    const evPost = JSON.parse(
      doPostFn({
        postData: {
          contents: JSON.stringify({
            action: "syncVideoEvidence",
            evidence: {
              id: "EV-500",
              vehicleNumber: "TN 07 AB 5555",
              mediaType: "image",
              mediaDataBase64: "data:image/png;base64,iVBORw0KGgo=",
            },
          }),
        },
      }).getContent(),
    );
    expect(evPost.driveFileId).toBe("DRIVE-FILE-001");
  });
});
