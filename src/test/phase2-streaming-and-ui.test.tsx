import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hlsInstances: Array<{
  handlers: Record<string, (...args: unknown[]) => void>;
  loadSource: ReturnType<typeof vi.fn>;
  attachMedia: ReturnType<typeof vi.fn>;
  recoverMediaError: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
}> = [];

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

    handlers: Record<string, (...args: unknown[]) => void> = {};
    latency = 0.4;
    loadSource = vi.fn();
    attachMedia = vi.fn();
    recoverMediaError = vi.fn();
    destroy = vi.fn();

    constructor() {
      hlsInstances.push(this);
    }

    on(event: string, cb: (...args: unknown[]) => void) {
      this.handlers[event] = cb;
    }
  }

  return { default: MockHls };
});

import { CameraStreamPlayer } from "@/components/anpr/camera-stream-player";
import { OperationsDashboard } from "@/components/anpr/operations-dashboard";
import { createDefaultCameras, PUBLIC_TEST_HLS_URL } from "@/lib/anpr/default-cameras";
import { DEFAULT_GATEWAY_CONFIG } from "@/lib/anpr/gateway";

beforeEach(() => {
  window.localStorage.clear();
  hlsInstances.length = 0;
});

describe("HLS.js live player & exponential backoff reconnect", () => {
  it("attaches Hls.js, plays HLS stream, recovers media errors, and schedules reconnect on network errors", () => {
    const onTelemetry = vi.fn();
    const hlsCamera = {
      ...createDefaultCameras()[0]!,
      id: "hls-test-1",
      cameraId: "CAM-HLS",
      name: "Highway HLS Test",
      streamType: "hls" as const,
      streamUrl: PUBLIC_TEST_HLS_URL,
      status: "CONNECTING" as const,
    };

    const { unmount } = render(
      <CameraStreamPlayer
        camera={hlsCamera}
        gatewayConfig={DEFAULT_GATEWAY_CONFIG}
        uploadedBlobUrls={{}}
        muted={true}
        zoom={1}
        pan={{ x: 0, y: 0 }}
        refreshNonce={0}
        onTelemetry={onTelemetry}
      />,
    );

    expect(hlsInstances.length).toBe(1);
    const instance = hlsInstances[0]!;
    expect(instance.attachMedia).toHaveBeenCalledTimes(1);
    expect(instance.loadSource).toHaveBeenCalledWith(PUBLIC_TEST_HLS_URL);

    // Simulate manifest parsed -> ONLINE
    instance.handlers["hlsManifestParsed"]?.();
    expect(onTelemetry).toHaveBeenCalledWith(expect.objectContaining({ status: "ONLINE" }));

    // Simulate fatal MEDIA_ERROR -> calls recoverMediaError
    instance.handlers["hlsError"]?.("hlsError", {
      fatal: true,
      type: "mediaError",
      details: "bufferStalledError",
    });
    expect(instance.recoverMediaError).toHaveBeenCalledTimes(1);

    // Simulate fatal NETWORK_ERROR -> destroys instance & schedules exponential backoff retry
    instance.handlers["hlsError"]?.("hlsError", {
      fatal: true,
      type: "networkError",
      details: "manifestLoadError",
    });
    expect(instance.destroy).toHaveBeenCalledTimes(1);
    expect(onTelemetry).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "OFFLINE",
        reconnectionDelta: 1,
        connectionFailureDelta: 1,
      }),
    );

    unmount();
  });
});

describe("Phase 2 Operations Dashboard — Camera Management, Grids, Health & Responsive Layouts", () => {
  it("preserves Operations Vehicle Activity search and Video Clip Analysis dialog", () => {
    render(<OperationsDashboard initialTab="operations" />);

    expect(screen.getByText("Vehicle Activity List")).toBeInTheDocument();
    expect(screen.getByText("TN 09 CK 1482")).toBeInTheDocument();
    expect(screen.getByText("KA 03 MN 9091")).toBeInTheDocument();

    // Header search filters active Operations activity list cleanly
    const searchInput = screen.getByLabelText("Search vehicle or gate events");
    fireEvent.change(searchInput, { target: { value: "KA 03" } });
    expect(screen.getByText("KA 03 MN 9091")).toBeInTheDocument();
    expect(screen.queryByText("TN 09 CK 1482")).not.toBeInTheDocument();

    // Open Video Analysis dialog via navigation drawer
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    fireEvent.click(screen.getByRole("button", { name: "Analyze Video Clip" }));
    expect(screen.getByText("Drop a video clip here")).toBeInTheDocument();
  });

  it("switches multi-camera monitoring grids (1x1, 2x2, 3x3, 4x4) and operates digital zoom, mute, and info HUD", async () => {
    render(<OperationsDashboard initialTab="operations" />);

    // Open Live Camera Wall slide-over from Live Operations Panel
    fireEvent.click(screen.getByRole("button", { name: /Camera Wall/i }));

    const grid = await screen.findByTestId("multi-camera-grid");
    expect(grid).toHaveAttribute("data-grid-layout", "2x2");
    expect(screen.getAllByTestId(/^camera-tile-/).length).toBe(4);

    // Switch to 1x1
    fireEvent.click(screen.getByRole("button", { name: "1x1" }));
    expect(screen.getByTestId("multi-camera-grid")).toHaveAttribute("data-grid-layout", "1x1");
    expect(screen.getAllByTestId(/^camera-tile-/).length).toBe(1);

    // Digital zoom in & info HUD toggle on slot 0 (CAM-01)
    fireEvent.click(screen.getByRole("button", { name: "Zoom in CAM-01" }));
    expect(screen.getByText("1.5× ZOOM")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reset zoom CAM-01" }));
    expect(screen.queryByText("1.5× ZOOM")).not.toBeInTheDocument();

    // Toggle Mute / Unmute
    const unmuteBtn = screen.getByRole("button", { name: "Unmute CAM-01" });
    fireEvent.click(unmuteBtn);
    expect(screen.getByRole("button", { name: "Mute CAM-01" })).toBeInTheDocument();

    // Toggle Camera Information overlay
    fireEvent.click(screen.getByRole("button", { name: "Toggle camera information for CAM-01" }));
    expect(
      screen.getByRole("region", { name: "Camera information for CAM-01" }),
    ).toBeInTheDocument();

    // Switch to 3x3 and 4x4 grids
    fireEvent.click(screen.getByRole("button", { name: "3x3" }));
    expect(screen.getByTestId("multi-camera-grid")).toHaveAttribute("data-grid-layout", "3x3");
    expect(screen.getByText(/Slot 05 · Unassigned/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "4x4" }));
    expect(screen.getByTestId("multi-camera-grid")).toHaveAttribute("data-grid-layout", "4x4");
    expect(screen.getByText(/Slot 16 · Unassigned/i)).toBeInTheDocument();
  });

  it("supports full Camera Management CRUD: Add, Edit, Assign Zone, Enable/Disable, and Delete", async () => {
    render(<OperationsDashboard initialTab="operations" />);

    // Open Camera Management via navigation drawer
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    fireEvent.click(screen.getByRole("button", { name: "Camera Management" }));
    expect(
      await screen.findByRole("heading", { name: "Camera Management", level: 1 }),
    ).toBeInTheDocument();

    // Add a new camera
    fireEvent.click(screen.getByRole("button", { name: /Add Camera/i }));
    const dialogs = screen.getAllByRole("dialog");
    const dialog = dialogs[dialogs.length - 1]!;

    fireEvent.change(within(dialog).getByLabelText(/Camera ID/i), { target: { value: "CAM-05" } });
    fireEvent.change(within(dialog).getByLabelText(/Camera Name/i), {
      target: { value: "South Perimeter ANPR" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Building \/ Zone/i), {
      target: { value: "South Annex" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Camera Location/i), {
      target: { value: "Barrier Lane 3" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Camera IP Address/i), {
      target: { value: "192.168.10.55" },
    });

    fireEvent.click(within(dialog).getByRole("button", { name: /Register Camera/i }));

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Add New Camera" })).not.toBeInTheDocument();
      expect(screen.getAllByText("South Perimeter ANPR").length).toBeGreaterThan(0);
    });

    // Edit newly created camera
    fireEvent.click(await screen.findByRole("button", { name: "Edit CAM-05" }));
    const editDialogs = screen.getAllByRole("dialog");
    const editDialog = editDialogs[editDialogs.length - 1]!;
    fireEvent.change(within(editDialog).getByLabelText(/Camera Name/i), {
      target: { value: "South Perimeter Gate V2" },
    });
    fireEvent.click(within(editDialog).getByRole("button", { name: /Save Camera Changes/i }));

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: /Edit Camera/i })).not.toBeInTheDocument();
      expect(screen.getAllByText("South Perimeter Gate V2").length).toBeGreaterThan(0);
    });

    // Assign Zone
    fireEvent.click(await screen.findByRole("button", { name: "Assign zone for CAM-05" }));
    const zoneDialogs = screen.getAllByRole("dialog");
    const zoneDialog = zoneDialogs[zoneDialogs.length - 1]!;
    fireEvent.change(within(zoneDialog).getByLabelText(/Building \/ Zone/i), {
      target: { value: "North Tower" },
    });
    fireEvent.click(within(zoneDialog).getByRole("button", { name: /Save Assignment/i }));

    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: /Assign Zone/i })).not.toBeInTheDocument();
      expect(screen.getAllByText(/North Tower/).length).toBeGreaterThan(0);
    });

    // Disable camera via switch
    const toggleSwitch = await screen.findByRole("switch", { name: "Enable or disable CAM-05" });
    fireEvent.click(toggleSwitch);
    await waitFor(() => {
      expect(screen.getAllByText("DISABLED").length).toBeGreaterThan(0);
    });

    // Delete camera with confirmation
    fireEvent.click(screen.getAllByRole("button", { name: "Delete CAM-05" })[0]!);
    const confirmDialog = screen.getByRole("alertdialog");
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Delete Camera" }));

    await waitFor(() => {
      expect(screen.queryByText("South Perimeter Gate V2")).not.toBeInTheDocument();
    });
  });

  it("triggers live dashboard offline alerts in Camera Health Monitoring and updates Notification Center", async () => {
    render(<OperationsDashboard initialTab="operations" />);

    // Initially 1 unread alert (CAM-04 seed offline)
    expect(screen.getByTestId("unread-alert-badge")).toHaveTextContent("1");

    // Open Notifications -> Open Health Console
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    fireEvent.click(screen.getByRole("button", { name: "Open Health Console" }));
    expect(
      await screen.findByRole("heading", { name: "Camera Health Monitoring" }),
    ).toBeInTheDocument();

    // Simulate offline drop on CAM-01 (first "Drop" button in diagnostics table)
    const dropButtons = screen.getAllByRole("button", { name: "Drop" });
    fireEvent.click(dropButtons[0]!);

    await waitFor(() => {
      expect(screen.getByTestId("unread-alert-badge")).toHaveTextContent("2");
    });

    // Close the Camera Health Sheet so header controls become active again, then verify Notifications popover
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Camera Health Monitoring" }),
      ).not.toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getAllByText(/CAM-01 \(North entrance\) went OFFLINE/i).length).toBeGreaterThan(
      0,
    );
  });

  it("supports mobile and tablet responsive navigation drawer", async () => {
    render(<OperationsDashboard initialTab="operations" />);

    const openNavBtn = screen.getByRole("button", { name: "Open navigation" });
    fireEvent.click(openNavBtn);

    expect(screen.getByRole("navigation", { name: "Phone menu" })).toBeInTheDocument();

    // Navigate via mobile drawer to the Google Sheets settings
    fireEvent.click(screen.getByRole("button", { name: /Google Sheets & Video/ }));

    expect(
      (await screen.findAllByRole("heading", { name: "Google Sheets & Video" })).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("navigation", { name: "Phone menu" })).not.toBeInTheDocument();
  });
});
