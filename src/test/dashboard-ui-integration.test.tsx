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
  it("renders the reference-style command center with filters, quick actions, KPI cards, and live operations", async () => {
    const { container } = render(<OperationsDashboard initialTab="operations" />);

    expect(JSON.parse(window.localStorage.getItem("gatewatch_users_v6") || "[]")).toHaveLength(1);
    expect(screen.queryByText(/single operator|full access/i)).not.toBeInTheDocument();

    const logoImages = screen.getAllByAltText("TrustGrid.ai");
    expect(logoImages.length).toBeGreaterThanOrEqual(1);
    expect(logoImages[0]).toHaveAttribute("src", "/trustgrid-logo.png");

    // Light is the default
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    expect(screen.getByRole("heading", { name: "Operations overview" })).toBeInTheDocument();
    expect(screen.getByText("Live CCTV Network")).toBeInTheDocument();
    const sidebar = screen.getByRole("complementary", { name: "Main navigation sidebar" });
    expect(
      within(sidebar).getByRole("navigation", { name: "Live operations navigation" }),
    ).toBeInTheDocument();
    expect(within(sidebar).getByRole("button", { name: "Vehicle Operations" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    const kpiGrid = screen.getByRole("region", { name: "Operations Command Center KPIs" });
    const quickFilters = screen.getByRole("region", { name: "Quick Action Toggles" });
    const vehicleActivity = screen.getByRole("region", { name: "Vehicle Activity List" });
    const isBefore = (first: Element, second: Element) =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(isBefore(quickFilters, vehicleActivity)).toBe(true);
    expect(isBefore(vehicleActivity, kpiGrid)).toBe(true);

    for (const label of [
      "Total Vehicles Today",
      "Gate Entries",
      "Gate Exits",
      "Current On-Site Vehicles",
      "Average Waiting Time",
      "Average Stay Duration",
      "Rejected / Denied Vehicles",
      "Security Compliance %",
    ]) {
      expect(within(kpiGrid).getByText(label)).toBeInTheDocument();
    }

    const quickBar = screen.getByRole("region", { name: "Quick command actions" });
    for (const label of [
      "Vehicles Inside",
      "Vehicles Outside",
      "Live Cameras",
      "Security Alerts",
      "Gate Queues",
      "Commercial Vehicles",
      "Heavy Vehicles",
      "Passenger Vehicles",
      "Reports",
      "Heat Maps",
      "Mobile Capture PWA",
    ]) {
      expect(within(quickBar).getByRole("button", { name: new RegExp(label) })).toBeInTheDocument();
    }

    const livePanel = screen.getByRole("complementary", { name: "Live Operations Panel" });
    expect(isBefore(kpiGrid, livePanel)).toBe(true);
    expect(within(livePanel).getByText("Gate Status")).toBeInTheDocument();
    expect(within(livePanel).getByText("Queue Count")).toBeInTheDocument();
    expect(within(livePanel).getByText("Waiting Time")).toBeInTheDocument();
    expect(within(livePanel).getByText("Active Cameras")).toBeInTheDocument();
    expect(within(livePanel).getByText("Open Alerts")).toBeInTheDocument();
    expect(within(livePanel).getByText("Security Status")).toBeInTheDocument();
    expect(container.querySelector(".recharts-responsive-container")).toBeNull();

    // Theme Switch Light <-> Dark
    fireEvent.click(screen.getByRole("button", { name: /Switch to Dark Mode/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("gatewatch_theme")).toBe("dark");

    fireEvent.click(screen.getByRole("button", { name: /Switch to Light Mode/i }));
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(window.localStorage.getItem("gatewatch_theme")).toBe("light");
  });

  it("shows a single editable operator profile instead of account provisioning", async () => {
    render(<OperationsDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    fireEvent.click(screen.getByRole("button", { name: /Operator Profile/i }));

    expect(
      await screen.findByRole("heading", { name: "Operator Profile", level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText("Access role")).toBeInTheDocument();
    expect(
      screen.queryByText(/single account|full system access|full access/i),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Save profile/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add User/i })).not.toBeInTheDocument();
  });

  it("migrates legacy multi-account storage to the single full-access operator", async () => {
    window.localStorage.setItem(
      "gatewatch_users_v6",
      JSON.stringify([
        { id: "usr-admin-01", role: "security_operator", isActive: false },
        { id: "usr-supervisor-01", role: "security_supervisor", isActive: true },
      ]),
    );
    window.localStorage.setItem("gatewatch_current_user_v6", "usr-supervisor-01");

    render(<OperationsDashboard />);

    await waitFor(() => {
      const storedUsers = JSON.parse(window.localStorage.getItem("gatewatch_users_v6") || "[]");
      expect(storedUsers).toHaveLength(1);
      expect(storedUsers[0].id).toBe("usr-admin-01");
      expect(storedUsers[0].role).toBe("admin");
      expect(storedUsers[0].isActive).toBe(true);
      expect(window.localStorage.getItem("gatewatch_current_user_v6")).toBe("usr-admin-01");
    });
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
    fireEvent.click(within(primaryNav).getByRole("tab", { name: /^Analytics/i }));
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
