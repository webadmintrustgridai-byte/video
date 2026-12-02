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

describe("Enterprise Dashboard UI Integration — Light Theme, Timings, Heatmaps, Occupancy & Exports", () => {
  it("defaults to crisp Light Theme, supports theme toggling, and shows 24h Overview timings", () => {
    render(<OperationsDashboard />);

    // TrustGrid.ai uploaded logo renders in sidebar, mobile header, and footer
    const logoImages = screen.getAllByAltText("TrustGrid.ai");
    expect(logoImages.length).toBeGreaterThanOrEqual(2);
    expect(logoImages[0]).toHaveAttribute("src", "/trustgrid-logo.png");

    // Default theme is Light
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    // Overview renders live database metrics & 24h timing strip
    expect(screen.getByText("Operations overview")).toBeInTheDocument();
    expect(screen.getByText("Vehicle Classification Snapshot")).toBeInTheDocument();
    expect(screen.getByText("Vehicle movement (All 24h Timings)")).toBeInTheDocument();
    expect(screen.queryByText("184")).not.toBeInTheDocument();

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

  it("renders full Operational Analytics, Timing Filters, Heatmaps, Occupancy Config & Live Monitoring", async () => {
    render(<OperationsDashboard />);

    fireEvent.click(screen.getByRole("button", { name: /Operational analytics/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Vehicle Intelligence & Analytics" }),
      ).toBeInTheDocument();
    });

    // Overall Statistics + IN/OUT + Shift Breakdown + 9 Vehicle Classifications
    expect(screen.getByText("Total Vehicles Detected")).toBeInTheDocument();
    expect(screen.getByText("IN VEHICLES (Ingress)")).toBeInTheDocument();
    expect(screen.getByText("OUT VEHICLES (Egress)")).toBeInTheDocument();
    expect(screen.getByText("All Timings & Shift Breakdown (24 Hours)")).toBeInTheDocument();
    expect(screen.getByText("Morning Shift")).toBeInTheDocument();
    expect(screen.getByText("Night Shift")).toBeInTheDocument();

    const classificationSection = screen.getByRole("region", {
      name: "Vehicle Classification Statistics",
    });
    expect(within(classificationSection).getByText("Auto Rickshaws")).toBeInTheDocument();
    expect(within(classificationSection).getByText("Two Wheelers")).toBeInTheDocument();

    // Test Timing Filter Switching
    fireEvent.click(screen.getByRole("button", { name: /Morning \(06–12\)/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/Morning \(06:00 – 12:00\)/i).length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getByRole("button", { name: /All Timings \(24h\)/i }));

    // Test Heatmap Tabs
    const heatmapSection = screen.getByRole("region", { name: /Interactive Traffic Heatmaps/i });
    fireEvent.click(within(heatmapSection).getByRole("button", { name: "Entry / Exit" }));
    expect(within(heatmapSection).getByText("Peak Entry Hour")).toBeInTheDocument();

    fireEvent.click(within(heatmapSection).getByRole("button", { name: "Camera & Zones" }));
    expect(within(heatmapSection).getByText(/High-Traffic Zone:/i)).toBeInTheDocument();

    fireEvent.click(within(heatmapSection).getByRole("button", { name: "Vehicle Types" }));
    expect(
      within(heatmapSection).getByRole("button", { name: "By Day of Week" }),
    ).toBeInTheDocument();

    // Test Vehicle Occupancy Admin Capacity Configuration (unconfigured -> configured)
    const occSection = screen.getByRole("region", {
      name: /Vehicle Occupancy and Repeat Intelligence/i,
    });
    expect(within(occSection).getByText("Not Set")).toBeInTheDocument();
    fireEvent.click(within(occSection).getByRole("button", { name: /Configure Capacity/i }));
    const capInput = within(occSection).getByLabelText("Total parking capacity");
    fireEvent.change(capInput, { target: { value: "80" } });
    // Click check button next to input
    const saveButtons = within(occSection).getAllByRole("button");
    const checkBtn = saveButtons.find((b) => b.querySelector("svg.lucide-check"));
    expect(checkBtn).toBeDefined();
    fireEvent.click(checkBtn!);

    await waitFor(() => {
      expect(within(occSection).getByText("80")).toBeInTheDocument();
      expect(within(occSection).getByText(/Admin configured bays/i)).toBeInTheDocument();
    });

    // Real-Time Monitoring Dashboard
    expect(screen.getByText("Real-Time Monitoring Dashboard")).toBeInTheDocument();
    expect(screen.getByText("Latest Vehicle Entries")).toBeInTheDocument();
    expect(screen.getByText("Latest Vehicle Exits")).toBeInTheDocument();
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
