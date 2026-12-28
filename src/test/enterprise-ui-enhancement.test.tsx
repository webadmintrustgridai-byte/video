import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OperationsDashboard } from "@/components/anpr/operations-dashboard";
import { LOCAL_FACILITIES_KEY } from "@/lib/anpr/facility-context";
import { SITE_OPS_KEYS } from "@/lib/anpr/site-ops-context";
import { NEW_SITE_RULES } from "@/lib/anpr/site-rules";
import type { VisitorRecord } from "@/lib/anpr/visitor-engine";

vi.mock("hls.js", () => ({ default: class {} }));

const FACILITIES_KEY = LOCAL_FACILITIES_KEY;

function seedConnectedVisitors() {
  const now = Date.now();
  const h = 3_600_000;
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

  const facilities = [
    {
      id: "site-chn",
      facilityId: "TG-CHN-01",
      name: "TRUSTGRID Chennai Plant",
      companyName: "TRUSTGRID.AI",
      category: "Manufacturing Facility",
      description: "",
      status: "ACTIVE",
      contactName: "Rajesh Kumar",
      contactEmail: "admin@trustgrid.ai",
      contactPhone: "9840100101",
      country: "India",
      state: "Tamil Nadu",
      city: "Chennai",
      address: "Chennai",
      latitude: 13.08,
      longitude: 80.27,
      locationType: "Both",
      visitorParking: 25,
      rules: { ...NEW_SITE_RULES, form: { ...NEW_SITE_RULES.form, gender: true } },
      locations: [
        {
          id: "chn-area-1",
          name: "Administration",
          area: "Reception",
          status: "ACTIVE",
          access: { open: true, limit: 80, permits: [] },
        },
        {
          id: "chn-area-2",
          name: "Meeting Rooms",
          area: "Wing A",
          status: "ACTIVE",
          access: { open: true, limit: 40, permits: [] },
        },
      ],
      videoSources: [],
      createdAt: iso(-24 * h),
      updatedAt: iso(-1 * h),
    },
    {
      id: "site-blr",
      facilityId: "TG-BLR-02",
      name: "TRUSTGRID Bengaluru Tech Campus",
      companyName: "TRUSTGRID.AI",
      category: "Tech Campus",
      description: "",
      status: "ACTIVE",
      contactName: "Ananya Rao",
      contactEmail: "supervisor@trustgrid.ai",
      contactPhone: "9845200201",
      country: "India",
      state: "Karnataka",
      city: "Bengaluru",
      address: "Bengaluru",
      latitude: 12.97,
      longitude: 77.59,
      locationType: "Both",
      visitorParking: 50,
      rules: { ...NEW_SITE_RULES, form: { ...NEW_SITE_RULES.form, gender: true } },
      locations: [
        {
          id: "blr-area-1",
          name: "Research Lab",
          area: "Tower 2",
          status: "ACTIVE",
          access: { open: true, limit: 20, permits: [] },
        },
      ],
      videoSources: [],
      createdAt: iso(-24 * h),
      updatedAt: iso(-1 * h),
    },
  ];

  const kycSeen = {
    status: "id_seen" as const,
    idType: "Aadhaar" as const,
    idLast4: "1001",
    consentAt: iso(-3 * h),
    reviewedBy: "Gate Officer",
    reviewedAt: iso(-3 * h),
    note: "",
  };
  const kycNone = {
    status: "not_started" as const,
    idType: null,
    idLast4: "",
    consentAt: null,
    reviewedBy: null,
    reviewedAt: null,
    note: "",
  };

  const visitors: VisitorRecord[] = [
    {
      id: "v-1",
      name: "Visitor 1",
      phone: "9800000001",
      company: "Apex Solutions",
      purpose: "Quarterly review",
      host: "Rajesh Kumar",
      vehicleNumber: "TN 09 AB 1001",
      facilityId: "site-chn",
      status: "inside",
      expectedAt: iso(-3.25 * h),
      arrivedAt: iso(-3.3 * h),
      checkInAt: iso(-3.25 * h),
      checkOutAt: null,
      leaveAt: iso(-1.25 * h),
      needsParking: true,
      parkingSlot: 1,
      deniedReason: "",
      kyc: kycSeen,
      visitorType: "Business Meeting",
      extra: { category: "visitor", department: "Administration", gender: "Female" },
      createdAt: iso(-4 * h),
    },
    {
      id: "v-2",
      name: "Visitor 2",
      phone: "9800000002",
      company: "Kaveri Audits",
      purpose: "Safety audit",
      host: "Karthik Subramanian",
      vehicleNumber: "TN 01 CD 2002",
      facilityId: "site-chn",
      status: "inside",
      expectedAt: iso(-2.75 * h),
      arrivedAt: iso(-2.8 * h),
      checkInAt: iso(-2.75 * h),
      checkOutAt: null,
      leaveAt: iso(-0.75 * h),
      needsParking: true,
      parkingSlot: 2,
      deniedReason: "",
      kyc: kycSeen,
      visitorType: "Audit and Inspection",
      extra: { category: "visitor", department: "Production", gender: "Male" },
      createdAt: iso(-3.5 * h),
    },
    {
      id: "v-3",
      name: "Visitor 3",
      phone: "9800000003",
      company: "Deccan Cloud",
      purpose: "Hardware demo",
      host: "Ananya Rao",
      vehicleNumber: "KA 01 EF 3003",
      facilityId: "site-blr",
      status: "inside",
      expectedAt: iso(-1 * h),
      arrivedAt: iso(-1.1 * h),
      checkInAt: iso(-1 * h),
      checkOutAt: null,
      leaveAt: iso(2 * h),
      needsParking: true,
      parkingSlot: 1,
      deniedReason: "",
      kyc: kycSeen,
      visitorType: "Vendor / Supplier Visit",
      extra: { category: "visitor", department: "Engineering", gender: "Female" },
      createdAt: iso(-2 * h),
    },
    {
      id: "v-4",
      name: "Visitor 4",
      phone: "9800000004",
      company: "Coromandel Robotics",
      purpose: "Partnership meeting",
      host: "Rajesh Kumar",
      vehicleNumber: "",
      facilityId: "site-chn",
      status: "expected",
      expectedAt: iso(1 * h),
      checkInAt: null,
      checkOutAt: null,
      leaveAt: iso(3 * h),
      deniedReason: "",
      kyc: kycNone,
      visitorType: "Business Meeting",
      extra: { category: "visitor", department: "Administration", gender: "Male" },
      createdAt: iso(-0.5 * h),
    },
    {
      id: "v-5",
      name: "Visitor 5",
      phone: "9800000005",
      company: "SouthStar Consulting",
      purpose: "HR briefing",
      host: "Priya Nair",
      vehicleNumber: "TN 02 PQ 9009",
      facilityId: "site-chn",
      status: "left",
      expectedAt: iso(-4 * h),
      arrivedAt: iso(-4.1 * h),
      checkInAt: iso(-4 * h),
      checkOutAt: iso(-1 * h),
      leaveAt: iso(-0.5 * h),
      deniedReason: "",
      kyc: kycSeen,
      visitorType: "Interview",
      extra: { category: "visitor", department: "Human Resources", gender: "Female" },
      createdAt: iso(-4.5 * h),
    },
  ];

  window.localStorage.setItem(FACILITIES_KEY, JSON.stringify(facilities));
  window.localStorage.setItem(SITE_OPS_KEYS.visitors, JSON.stringify(visitors));
}

beforeEach(() => {
  window.localStorage.clear();
  window.scrollTo = vi.fn();
  document.documentElement.classList.remove("dark", "light");
  seedConnectedVisitors();
});

afterEach(cleanup);

describe("Gatewatch Admin Enterprise UI/UX Enhancement", () => {
  it("renders collapsible sidebar groups, grouped intelligence KPIs, overstay alerts, all 8 charts, filters, table, and Visitor 360 side drawer", async () => {
    render(<OperationsDashboard initialTab="visitors" />);

    // 1. Collapsible sidebar groups & shortened sub-tab labels
    const sidebar = screen.getByRole("complementary", { name: "Main navigation sidebar" });
    for (const group of ["Overview", "People & Safety", "Vehicles & Sites", "Reports & Team"]) {
      expect(within(sidebar).getByText(group)).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Live Tracking" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Visitor 360° & Parking" })).toBeInTheDocument();

    // 2. Demo data banner does NOT occupy a dashboard row when demo is off
    expect(screen.queryByText("Demo data is off")).toBeNull();

    // 3. 4 Grouped Intelligence KPI sections inside Visitor figures
    const figures = screen.getByRole("region", { name: "Visitor figures" });
    for (const sectionTitle of [
      "Visitor Intelligence",
      "Occupancy Intelligence",
      "Safety Intelligence",
      "Vehicle Intelligence",
    ]) {
      expect(within(figures).getByText(sectionTitle)).toBeInTheDocument();
    }
    expect(within(figures).getByText("Parking utilization").nextSibling).toHaveTextContent("4%");

    // 4. Dedicated Safety & Overstay Alerts panel + Parking Utilization summary
    const safetyPanel = screen.getByRole("region", { name: "Safety and overstay alerts" });
    expect(within(safetyPanel).getByText("2 Active")).toBeInTheDocument();
    expect(within(safetyPanel).getByText("Visitor 1")).toBeInTheDocument();
    expect(within(safetyPanel).getByText("Visitor 2")).toBeInTheDocument();

    const parkingPanel = screen.getByRole("region", { name: "Parking utilization summary" });
    expect(within(parkingPanel).getByText("4% occupied")).toBeInTheDocument();
    expect(within(parkingPanel).getByText(/72/)).toBeInTheDocument();

    // 5. All 8 real-data analytical charts render
    const analytics = screen.getByRole("region", { name: "Visitor analytics" });
    for (const chartTitle of [
      "Hourly Visitor Movement",
      "Check-in vs Check-out",
      "Visit Purpose Distribution",
      "Visitor Duration Analytics",
      "Department-wise Occupancy",
      "Site-wise Visitor Distribution",
      "Male & Female Occupancy",
      "Parking Utilization",
    ]) {
      expect(within(analytics).getByText(chartTitle)).toBeInTheDocument();
    }

    // 6. Multi-faceted filters work (Department filter narrows list)
    const deptSelect = screen.getByLabelText("Department");
    fireEvent.change(deptSelect, { target: { value: "Production" } });
    const listRegion = screen.getByRole("region", { name: "Visitor list" });
    expect(within(listRegion).getByText("Visitor 2")).toBeInTheDocument();
    expect(within(listRegion).queryByText("Visitor 1")).toBeNull();
    fireEvent.click(within(listRegion).getByRole("button", { name: "Reset" }));
    expect(within(listRegion).getByText("Visitor 1")).toBeInTheDocument();

    // 7. Table view shows enhanced columns + 360° action opening right-side drawer
    fireEvent.click(within(listRegion).getByRole("button", { name: "Table" }));
    const tableRegion = within(screen.getByRole("region", { name: "Visitor table" }));
    for (const col of ["Visitor", "Gender", "Department", "Area", "Status", "Actions"]) {
      expect(tableRegion.getByRole("columnheader", { name: col })).toBeInTheDocument();
    }

    // Open Visitor 360° side drawer via Safety Alert "Review" button
    fireEvent.click(within(safetyPanel).getAllByRole("button", { name: "Review" })[0]!);
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("Visitor 1")).toBeInTheDocument();
    expect(within(drawer).getByRole("alert")).toHaveTextContent(/Overstay Alert/);
    expect(within(drawer).getByText(/Visit history \(1\)/)).toBeInTheDocument();

    // 8. Dark mode toggle works cleanly
    fireEvent.keyDown(drawer, { key: "Escape" });
    const themeBtn = screen.getByRole("button", { name: /Switch to Dark Mode/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });
});
