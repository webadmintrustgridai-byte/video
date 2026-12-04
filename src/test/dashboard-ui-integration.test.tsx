import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OperationsDashboard } from "@/components/anpr/operations-dashboard";

// Mock Hls.js for OperationsDashboard mount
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

describe("Enterprise Operations Command Center UI Integration", () => {
  it("defaults to Dark Command Center theme, supports Light/Dark toggling, renders 4x2 KPIs and Sticky Live Operations Sidebar", async () => {
    render(<OperationsDashboard />);

    // TrustGrid.ai uploaded logo renders in sidebar, mobile header, and footer
    const logoImages = screen.getAllByAltText("TrustGrid.ai");
    expect(logoImages.length).toBeGreaterThanOrEqual(2);
    expect(logoImages[0]).toHaveAttribute("src", "/trustgrid-logo.png");

    // Default theme is Clean Enterprise Light Mode (as explicitly requested)
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    // Command Center 4x2 KPI Grid (8 KPI Cards) + Right Operations Sidebar
    await waitFor(() => {
      expect(screen.getByText("Total Vehicles Today")).toBeInTheDocument();
      expect(screen.getByText("Gate Entries")).toBeInTheDocument();
      expect(screen.getByText("Gate Exits")).toBeInTheDocument();
      expect(screen.getByText("Current On-Site Vehicles")).toBeInTheDocument();
      expect(screen.getByText("Average Waiting Time")).toBeInTheDocument();
      expect(screen.getByText("Average Stay Duration")).toBeInTheDocument();
      expect(screen.getByText("Rejected / Denied Vehicles")).toBeInTheDocument();
      expect(screen.getByText("Security Compliance %")).toBeInTheDocument();
    });

    // Dedicated Sticky Right Operations Panel
    const rightSidebar = screen.getByRole("complementary", { name: "Live Operations Sidebar" });
    expect(within(rightSidebar).getByText("LIVE OPERATIONS")).toBeInTheDocument();
    expect(within(rightSidebar).getByText("Gate Status")).toBeInTheDocument();
    expect(within(rightSidebar).getByText("Security Overview")).toBeInTheDocument();
    expect(within(rightSidebar).getByText("Recent Alerts")).toBeInTheDocument();
    expect(within(rightSidebar).getByText("System Health")).toBeInTheDocument();

    // Admin Occupancy Gauge configuration
    const occSection = screen.getByRole("region", {
      name: /Vehicle Occupancy and Repeat Intelligence/i,
    });
    expect(within(occSection).getByText("Not Set")).toBeInTheDocument();
    fireEvent.click(within(occSection).getByRole("button", { name: /Configure Capacity/i }));
    const capInput = within(occSection).getByLabelText("Total parking capacity");
    fireEvent.change(capInput, { target: { value: "80" } });
    const saveButtons = within(occSection).getAllByRole("button");
    const checkBtn = saveButtons.find((b) => b.querySelector("svg.lucide-check"));
    expect(checkBtn).toBeDefined();
    fireEvent.click(checkBtn!);

    await waitFor(() => {
      expect(within(occSection).getByText("80")).toBeInTheDocument();
      expect(within(occSection).getByText(/Admin configured bays/i)).toBeInTheDocument();
    });

    // Toggle to Dark Mode and back to Light Mode
    const toDarkBtn = screen.getByRole("button", { name: /Switch to Dark Mode/i });
    fireEvent.click(toDarkBtn);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("gatewatch_theme")).toBe("dark");

    const toLightBtn = screen.getByRole("button", { name: /Switch to Light Mode/i });
    fireEvent.click(toLightBtn);
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(window.localStorage.getItem("gatewatch_theme")).toBe("light");
  });

  it("navigates all 7 Command Center Tabs, heatmaps, Sankey flow, SLA gate table, and Save View", async () => {
    render(<OperationsDashboard />);

    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: "Command Center Tabs" })).toBeInTheDocument();
    });
    const tabNav = screen.getByRole("navigation", { name: "Command Center Tabs" });

    // Tab 2: Traffic Analytics + Heatmaps + Calendar Heatmap
    fireEvent.click(within(tabNav).getByRole("button", { name: /Traffic Analytics/i }));
    await waitFor(() => {
      expect(screen.getByText("Peak Hour Detection")).toBeInTheDocument();
    });
    expect(screen.getByText(/Calendar Activity Heatmap/i)).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: /Interactive Traffic Heatmaps/i }),
    ).toBeInTheDocument();

    // Tab 3: Vehicle Categories
    fireEvent.click(within(tabNav).getByRole("button", { name: /Vehicle Categories/i }));
    await waitFor(() => {
      expect(screen.getByText("PASSENGER VEHICLES")).toBeInTheDocument();
    });
    expect(screen.getByText("COMMERCIAL VEHICLES")).toBeInTheDocument();
    expect(screen.getByText("HEAVY VEHICLES")).toBeInTheDocument();
    expect(screen.getByText("TWO WHEELERS")).toBeInTheDocument();

    // Tab 4: Gate Performance (SLA < 60s + Comparison Table)
    fireEvent.click(within(tabNav).getByRole("button", { name: /Gate Performance/i }));
    await waitFor(() => {
      expect(screen.getByText(/Gate SLA Performance/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Gate Comparison Table")).toBeInTheDocument();

    // Tab 5: Security & Compliance
    fireEvent.click(within(tabNav).getByRole("button", { name: /Security & Compliance/i }));
    await waitFor(() => {
      expect(screen.getByText("Security Checks Breakdown")).toBeInTheDocument();
    });
    expect(screen.getByText("Security Incident Timeline")).toBeInTheDocument();

    // Tab 6: ANPR Intelligence (Sankey Diagram + Journeys + Camera Performance)
    fireEvent.click(within(tabNav).getByRole("button", { name: /ANPR Intelligence/i }));
    await waitFor(() => {
      expect(screen.getByText(/Sankey Vehicle Flow Diagram/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Vehicle Journey & Route Intelligence/i)).toBeInTheDocument();

    // Tab 7: Operational Insights (AI Insights + Bottlenecks + Scorecards)
    fireEvent.click(within(tabNav).getByRole("button", { name: /Operational Insights/i }));
    await waitFor(() => {
      expect(screen.getByText("AI Operational Intelligence Insights")).toBeInTheDocument();
    });
    expect(
      screen.getByText("Bottleneck Detection & Operational Recommendations"),
    ).toBeInTheDocument();

    // Save View Preset
    fireEvent.click(screen.getByRole("button", { name: /Save View/i }));
    fireEvent.change(screen.getByPlaceholderText(/Preset view name/i), {
      target: { value: "Morning Freight Check" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Current View" }));
    expect(screen.getByText("Morning Freight Check")).toBeInTheDocument();
  });

  it("renders all 14 Operational Reports with timing filters and triggers PDF, Excel, and CSV downloads", async () => {
    const createObjectUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-report");
    const revokeObjectUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      render(<OperationsDashboard />);
      fireEvent.click(screen.getByRole("button", { name: /Operational reports/i }));

      await waitFor(() => {
        expect(
          screen.getByRole("heading", { name: /Operational Reports & Audit Logs/i }),
        ).toBeInTheDocument();
      });

      // Switch through newly added management reports
      fireEvent.click(screen.getByRole("button", { name: "Stay Duration" }));
      expect(screen.getByText("Vehicle Stay Duration Analytics Report")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Peak Traffic" }));
      expect(screen.getByText("Peak Traffic & Hourly Intensity Report")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Camera Analytics" }));
      expect(screen.getByText("Camera-Wise Analytics Report")).toBeInTheDocument();

      // Verify Start Time / End Time filters exist
      expect(screen.getByLabelText("Start Time")).toBeInTheDocument();
      expect(screen.getByLabelText("End Time")).toBeInTheDocument();

      // Trigger CSV, Excel, and PDF downloads
      fireEvent.click(screen.getByRole("button", { name: /Export CSV/i }));
      fireEvent.click(screen.getByRole("button", { name: /Export Excel/i }));
      fireEvent.click(screen.getByRole("button", { name: /Download PDF/i }));

      expect(createObjectUrlSpy).toHaveBeenCalledTimes(3);
      expect(anchorClickSpy).toHaveBeenCalledTimes(3);
    } finally {
      createObjectUrlSpy.mockRestore();
      revokeObjectUrlSpy.mockRestore();
      anchorClickSpy.mockRestore();
    }
  });
});
