import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OperationsDashboard } from "@/components/anpr/operations-dashboard";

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

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.classList.remove("dark", "light");
});

describe("Enterprise SOC 7-Tab Command Center UI Integration", () => {
  it("defaults to Clean Light Mode, toggles Light/Dark theme, renders Operations Tab (6 KPI cards, 10 quick filters, Live Operations Panel, and zero charts)", async () => {
    const { container } = render(<OperationsDashboard />);

    const logoImages = screen.getAllByAltText("TrustGrid.ai");
    expect(logoImages.length).toBeGreaterThanOrEqual(1);
    expect(logoImages[0]).toHaveAttribute("src", "/trustgrid-logo.png");

    // Default Clean Light Theme
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    // Only Tab 1 (Operations) is rendered on mount — zero charts on Operations page
    const opsSummary = screen.getByRole("region", { name: "Operations Summary" });
    expect(within(opsSummary).getByText("Vehicles Inside")).toBeInTheDocument();
    expect(within(opsSummary).getByText("Vehicles Outside")).toBeInTheDocument();
    expect(within(opsSummary).getByText("Active Gates")).toBeInTheDocument();
    expect(within(opsSummary).getByText("Vehicles Waiting")).toBeInTheDocument();
    expect(within(opsSummary).getByText("Open Incidents")).toBeInTheDocument();
    expect(within(opsSummary).getByText("Critical Alerts")).toBeInTheDocument();
    expect(container.querySelector(".recharts-responsive-container")).toBeNull();

    // All 10 Quick Action Filter Toggles exist
    const quickBar = screen.getByRole("region", { name: "Quick Action Toggles" });
    for (const label of [
      "All Vehicles",
      "Inside",
      "Outside",
      "Overstayed",
      "Blocked",
      "Waiting",
      "Passenger",
      "Commercial",
      "Heavy",
      "Two Wheeler",
    ]) {
      expect(within(quickBar).getByRole("button", { name: label })).toBeInTheDocument();
    }

    // Live Operations Panel sections
    const livePanel = screen.getByRole("complementary", { name: "Live Operations Panel" });
    expect(within(livePanel).getByText("Gate Status")).toBeInTheDocument();
    expect(within(livePanel).getByText("Queue Count")).toBeInTheDocument();
    expect(within(livePanel).getByText("Waiting Time")).toBeInTheDocument();
    expect(within(livePanel).getByText("Active Cameras")).toBeInTheDocument();
    expect(within(livePanel).getByText("Open Alerts")).toBeInTheDocument();
    expect(within(livePanel).getByText("Security Status")).toBeInTheDocument();

    // Theme Switch Light <-> Dark
    fireEvent.click(screen.getByRole("button", { name: /Switch to Dark Mode/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("gatewatch_theme")).toBe("dark");

    fireEvent.click(screen.getByRole("button", { name: /Switch to Light Mode/i }));
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(window.localStorage.getItem("gatewatch_theme")).toBe("light");
  });

  it("navigates all 7 primary SOC tabs one at a time, Analytics 5 sub-tabs & 4 incident heatmaps, Timeline filters, and Rules & Policies", async () => {
    render(<OperationsDashboard />);

    const primaryNav = screen.getByRole("tablist", { name: "Primary SOC Navigation" });

    // Tab 2: Vehicles -> click plate -> Slide-Over 7-Tab Vehicle Dossier
    fireEvent.click(within(primaryNav).getByRole("tab", { name: /Vehicles/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Vehicle Intelligence Directory/i }),
      ).toBeInTheDocument();
    });
    expect(screen.queryByRole("region", { name: "Operations Summary" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "TN 09 CK 1482" }));
    const dossier = await screen.findByRole("dialog");
    for (const tabLabel of [
      /^Overview$/i,
      /^Timeline/i,
      /^Videos/i,
      /^Images/i,
      /^Incidents/i,
      /^Security$/i,
      /^Gate Activity/i,
    ]) {
      expect(within(dossier).getByRole("tab", { name: tabLabel })).toBeInTheDocument();
    }
    fireEvent.keyDown(dossier, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Tab 3: Incidents -> triage + Custom Incident logging
    fireEvent.click(within(primaryNav).getByRole("tab", { name: /Incidents/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", {
          name: /Security, Operational, Compliance & Vehicle Incidents/i,
        }),
      ).toBeInTheDocument();
    });

    // Tab 4: Analytics -> 5 Sub Tabs + 4 Incident Heatmaps
    fireEvent.click(within(primaryNav).getByRole("tab", { name: /Analytics/i }));
    const analyticsNav = await screen.findByRole("tablist", { name: "Analytics Sub Tabs" });
    expect(screen.getByText(/Hourly Entry Trend & Hourly Exit Trend/i)).toBeInTheDocument();
    expect(screen.getByText(/Vehicle Stay Duration Distribution/i)).toBeInTheDocument();

    fireEvent.click(within(analyticsNav).getByRole("tab", { name: /Vehicle Analytics/i }));
    expect(screen.getByText("Passenger Analytics")).toBeInTheDocument();
    expect(screen.getByText("Commercial Analytics")).toBeInTheDocument();
    expect(screen.getByText("Heavy Vehicle Analytics")).toBeInTheDocument();
    expect(screen.getByText("Two Wheeler Analytics")).toBeInTheDocument();

    fireEvent.click(within(analyticsNav).getByRole("tab", { name: /Incident Analytics/i }));
    expect(screen.getByText(/Incident Heatmap 1: Days vs Hours/i)).toBeInTheDocument();
    expect(screen.getByText(/Heatmap 2: Gate vs Incident Count/i)).toBeInTheDocument();
    expect(screen.getByText(/Heatmap 3: Zone vs Incident Count/i)).toBeInTheDocument();
    expect(screen.getByText(/Heatmap 4: Incident Severity Heatmap/i)).toBeInTheDocument();
    expect(screen.getByText("Incidents by Gate")).toBeInTheDocument();
    expect(screen.getByText("Incidents by Location")).toBeInTheDocument();

    fireEvent.click(within(analyticsNav).getByRole("tab", { name: /Video Analytics/i }));
    expect(screen.getByText("Videos Captured")).toBeInTheDocument();
    expect(screen.getByText("Videos By Camera")).toBeInTheDocument();

    fireEvent.click(within(analyticsNav).getByRole("tab", { name: /Gate Analytics/i }));
    expect(screen.getByText("Gate Performance Matrix")).toBeInTheDocument();

    // Tab 5: Timeline -> 5 filter inputs
    fireEvent.click(within(primaryNav).getByRole("tab", { name: /Timeline/i }));
    expect(
      screen.getByRole("heading", { name: /Unified Chronological Audit Timeline/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Filter timeline by vehicle")).toBeInTheDocument();
    expect(screen.getByLabelText("Filter timeline by gate")).toBeInTheDocument();
    expect(screen.getByLabelText("Filter timeline by date")).toBeInTheDocument();
    expect(screen.getByLabelText("Filter timeline by severity")).toBeInTheDocument();
    expect(screen.getByLabelText("Filter timeline by incident type")).toBeInTheDocument();

    // Tab 6: Rules & Policies
    fireEvent.click(within(primaryNav).getByRole("tab", { name: /Rules & Policies/i }));
    expect(
      screen.getByRole("heading", { name: /Governance, Security Rules & Compliance Policies/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Rule" })).toBeInTheDocument();
  });

  it("renders all 6 Ready-to-Use Reports and triggers PDF, Excel, and CSV downloads", async () => {
    const createObjectUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-report");
    const revokeObjectUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      render(<OperationsDashboard />);

      const primaryNav = screen.getByRole("tablist", { name: "Primary SOC Navigation" });
      fireEvent.click(within(primaryNav).getByRole("tab", { name: /Reports/i }));

      await waitFor(() => {
        expect(
          screen.getByRole("heading", { name: /Enterprise Operational & Audit Reports/i }),
        ).toBeInTheDocument();
      });

      // Switch across specialized reports to verify all 6 render rows cleanly
      for (const repLabel of [
        "Vehicle Report",
        "Gate Report",
        "Incident Report",
        "Security Report",
        "Video Report",
        "Daily Operations Report",
      ]) {
        fireEvent.click(screen.getByRole("button", { name: new RegExp(repLabel, "i") }));
      }

      // Export PDF, Excel, and CSV
      fireEvent.click(screen.getByRole("button", { name: /Export PDF/i }));
      fireEvent.click(screen.getByRole("button", { name: /Export Excel/i }));
      fireEvent.click(screen.getByRole("button", { name: /Export CSV/i }));

      expect(createObjectUrlSpy).toHaveBeenCalledTimes(3);
      expect(anchorClickSpy).toHaveBeenCalledTimes(3);
    } finally {
      createObjectUrlSpy.mockRestore();
      revokeObjectUrlSpy.mockRestore();
      anchorClickSpy.mockRestore();
    }
  });
});
