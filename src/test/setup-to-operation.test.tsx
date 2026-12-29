import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { majorAlerts } from "@/components/anpr/alert-sender";
import { IntegrationApp } from "@/components/anpr/integration-app";
import { PlaceNote } from "@/components/anpr/place-note";
import { PlatformProviders } from "@/components/anpr/platform-providers";
import { EMPTY_FACILITY } from "@/components/anpr/facility-monitoring-platform";
import { readCompanyVehicles } from "@/lib/anpr/company-vehicles";
import type { ManagedIncidentRecord } from "@/lib/anpr/incident-workflow-engine";
import { readEmployeeRows } from "@/lib/anpr/master-data-engine";
import {
  areaOf,
  gateNames,
  readPosition,
  whatsappNumber,
  withPublicPlace,
} from "@/lib/anpr/site-gates";
import { formRules, NO_RULES } from "@/lib/anpr/site-rules";
import type { useOpenAlerts } from "@/lib/anpr/use-open-alerts";
import { whoseVehicle, type VehicleLists } from "@/lib/anpr/whose-vehicle";

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "";
  window.scrollTo = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const people = readEmployeeRows(
  [
    ["Employee ID", "Name", "Department", "Role", "Manager ID", "Phone"],
    ["E-1", "Head Person", "Production", "Manager", "", "9876543210"],
    ["E-2", "Team Person", "Production", "Technician", "e-1", "9876543211"],
    ["E-2", "Twice", "Production", "", "", ""],
  ],
  [],
  "org",
  "site",
);

describe("Lists from files", () => {
  it("reads employees with their manager, and says what is wrong", () => {
    expect(people.validRecords.map((e) => [e.employeeCode, e.managerCode])).toEqual([
      ["E-1", undefined],
      ["E-2", "E-1"],
    ]);
    expect(people.duplicateRows).toHaveLength(1);
  });

  it("links vehicles to employees and to the company, never by guessing", () => {
    const { ready, problems } = readCompanyVehicles(
      [
        ["Plate Number", "Employee ID", "Vehicle Type"],
        ["TN 09 CK 1482", "E-2", "Car"],
        ["TN 09 CK 1483", "company", "Van"],
        ["TN 09 CK 1484", "E-9", "Car"],
        ["wrong", "E-1", "Car"],
        ["TN 09 CK 1485", "", "Car"],
      ],
      [],
      people.validRecords,
      "Client One",
    );
    expect(ready.map((r) => [r.vehicle.ownerName, r.employee?.employeeCode])).toEqual([
      ["Team Person", "E-2"],
      ["Client One", undefined],
    ]);
    expect(problems.map((p) => p.row)).toEqual([4, 5, 6]);
    expect(problems[0]!.reason).toBe("No employee has the ID E-9");
  });
});

describe("Whose vehicle is this", () => {
  const [, person] = people.validRecords;
  const now = Date.now();
  const visitor = {
    name: "Guest",
    host: "Head Person",
    vehicleNumber: "TN 10 AA 1111",
    status: "expected",
    expectedAt: new Date(now).toISOString(),
  } as VehicleLists["visitors"][number];
  const lists: VehicleLists = {
    blacklist: [
      { vehicleNumber: "TN 01 BB 0001", status: "ACTIVE", reason: "Stolen" },
    ] as unknown as VehicleLists["blacklist"],
    vehicles: [],
    employees: people.validRecords,
    associations: [
      {
        normalizedPlate: "TN09CK1482",
        subjectType: "employee",
        subjectId: person!.id,
        subjectName: person!.fullName,
        isActive: true,
        revokedAt: null,
        validFrom: "2020-01-01T00:00:00Z",
        validUntil: null,
      },
    ] as unknown as VehicleLists["associations"],
    visitors: [visitor],
  };
  it("tells employee, visitor, watchlist and unknown apart", () => {
    expect(whoseVehicle("tn-09-ck-1482", lists).kind).toBe("employee");
    expect(whoseVehicle("TN10AA1111", lists)).toMatchObject({
      kind: "visitor",
      who: "Guest, to meet Head Person",
    });
    expect(whoseVehicle("TN01BB0001", lists).kind).toBe("watchlist");
    expect(whoseVehicle("TN 55 ZZ 9999", lists).kind).toBe("unknown");
    expect(whoseVehicle("", lists).kind).toBe("unknown");
  });
  it("does not count someone who left, or a visit on another day", () => {
    const gone = { ...person!, status: "OFFBOARDED" as const };
    expect(whoseVehicle("TN09CK1482", { ...lists, employees: [gone] })).toMatchObject({
      kind: "unknown",
      label: "Left the company",
    });
    const later = { ...visitor, expectedAt: new Date(now + 5 * 86_400_000).toISOString() };
    expect(whoseVehicle("TN10AA1111", { ...lists, visitors: [later] }).kind).toBe("unknown");
  });
});

describe("Places and gates", () => {
  const site = withPublicPlace({
    ...EMPTY_FACILITY,
    id: "s1",
    address: "1 Road",
    city: "Chennai",
    latitude: 12.9,
    longitude: 80.2,
    rules: {
      helpWhatsapp: "98765 43210",
      gates: [
        { id: "a", name: "Walk gate", visitors: true, vehicles: false, directions: "" },
        {
          id: "b",
          name: "Main gate",
          visitors: true,
          vehicles: true,
          directions: "By the bus stop",
        },
        { id: "c", name: "Back gate", visitors: false, vehicles: true, directions: "Goods only" },
      ],
    },
  });
  it("reads typed numbers and copied map links", () => {
    expect(readPosition("12.9716, 80.2209")).toEqual([12.9716, 80.2209]);
    expect(readPosition("https://www.google.com/maps/@12.5,80.25,17z")).toEqual([12.5, 80.25]);
    expect(readPosition("https://maps.google.com/?q=12.5,80.25")).toEqual([12.5, 80.25]);
    expect(readPosition("120, 80")).toBeNull();
    expect(readPosition("Chennai")).toBeNull();
    expect(whatsappNumber("123")).toBe("");
  });
  it("measures the boundary", () => {
    const side = 0.0009; // about 100 metres
    const size = areaOf([
      [0, 0],
      [0, side],
      [side, side],
      [side, 0],
    ]);
    expect(size).toBeGreaterThan(9_900);
    expect(size).toBeLessThan(10_100);
  });
  it("gives the public form only the gates for visitors", () => {
    const place = formRules({ ...NO_RULES, ...site.rules }).form.place;
    expect(JSON.stringify(formRules({ ...NO_RULES, ...site.rules }))).not.toContain("Back gate");
    expect(gateNames(place, false)).toBe("Walk gate or Main gate");
    expect(gateNames(place, true)).toBe("Main gate");
    render(<PlaceNote place={place} hasVehicle help="Help" />);
    expect(screen.getByText("Enter by Main gate")).toBeVisible();
    expect(screen.getByRole("link", { name: "WhatsApp security" })).toHaveAttribute(
      "href",
      "https://wa.me/919876543210?text=Help",
    );
  });
  it("changes nothing for a location that was never set up this way", () => {
    const old = { ...EMPTY_FACILITY, id: "old", rules: {} };
    expect(withPublicPlace(old)).toBe(old);
  });
});

describe("Alerts that are sent on", () => {
  it("sends major and recent ones, without the visitor's name", () => {
    const at = new Date().toISOString();
    const base = { text: "", place: "Site", at, facilityId: "", markSeen: () => {} };
    const alerts = [
      {
        ...base,
        id: "first reminder",
        ticketId: "1",
        kind: "overstay",
        isMajor: true,
        title: "Overstay: Private Name",
        publicTitle: "Visitor overstay",
      },
      {
        ...base,
        id: "second reminder",
        ticketId: "1",
        kind: "overstay",
        isMajor: true,
        title: "x",
        publicTitle: "x",
      },
      {
        ...base,
        id: "2",
        ticketId: "2",
        kind: "camera",
        isMajor: false,
        title: "x",
        publicTitle: "x",
      },
      {
        ...base,
        id: "3",
        ticketId: "3",
        kind: "watchlist",
        isMajor: true,
        title: "x",
        publicTitle: "x",
        at: "2020-01-01T00:00:00Z",
      },
    ] as unknown as ReturnType<typeof useOpenAlerts>;
    const incident = {
      id: "4",
      severity: "High",
      stage: "created",
      createdAt: at,
      incidentCode: "I-1",
    };
    const incidents = [
      incident,
      { ...incident, id: "5", stage: "closed" },
      { ...incident, id: "6", severity: "Low" },
    ];
    const logged = {
      id: "7",
      severity: "Critical",
      status: "Open",
      timestamp: at,
      category: "Theft",
    };
    const found = majorAlerts(
      alerts,
      incidents as ManagedIncidentRecord[],
      [
        logged,
        { ...logged, id: "8", status: "Resolved" },
        { ...logged, id: "9", severity: "Medium" },
        { ...logged, id: "DEMO-INC-1" },
        { ...logged, id: "10", facilityId: "de30da7a-0001-4000-8000-000000000001" },
      ] as unknown as Parameters<typeof majorAlerts>[2],
    );
    expect(found.map((a) => a.id)).toEqual(["1", "4", "7"]);
    expect(found[2]!.title).toBe("Critical incident: Theft");
    expect(JSON.stringify(found)).not.toContain("Private Name");
  });
});

describe("Setup in the app", () => {
  const go = async (page: string, heading: string | RegExp) => {
    fireEvent.click((await screen.findAllByRole("button", { name: page }))[0]!);
    return screen.findByRole("heading", { level: 1, name: heading });
  };
  const type = (label: string | RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

  it("adds an employee, their vehicle, the security team and the gates", async () => {
    render(<IntegrationApp />, { wrapper: PlatformProviders });
    expect(await screen.findByRole("region", { name: "Ready for daily work" })).toHaveTextContent(
      /steps left/,
    );

    await go("Employees", "Employees & structure");
    for (const [id, name, manager] of [
      ["E-1", "Head Person", ""],
      ["E-2", "Team Person", "E-1"],
    ]) {
      press("Add an employee");
      type("Employee ID", id!);
      type("Full name", name!);
      type("Department", "Production");
      type("Manager's employee ID", manager!);
      press("Save employee");
    }
    const tree = await screen.findByRole("region", { name: "Structure" });
    expect(within(tree).getByText("Head Person").closest("summary")).toHaveTextContent("(1)");
    press("Change Head Person");
    type("Manager's employee ID", "E-2");
    press("Save employee");
    expect(screen.getByRole("alert")).toHaveTextContent("cannot be above their own manager");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    await go("Vehicles", "Employee & company vehicles");
    press("Add a vehicle");
    type("Number plate", "TN 09 CK 1482");
    type("Employee ID or COMPANY", "E-2");
    press("Save vehicle");
    await screen.findByRole("region", { name: "Vehicle list" });
    type("Number plate to check", "TN09CK1482");
    expect(screen.getByText("Team Person, E-2, Production")).toBeVisible();
    press("Remove TN 09 CK 1482");
    await waitFor(() => expect(screen.getByText("Unknown")).toBeVisible());

    await go("Security team", "Security team");
    press("Add a person");
    type("Employee ID (optional)", "E-1");
    expect(screen.getByLabelText("Name")).toHaveValue("Head Person");
    type("Phone", "9876543210");
    type("Email", "head@example.com");
    press("Add to the team");
    expect(await screen.findByRole("heading", { name: "Head Person" })).toBeVisible();

    await go("Locations", "Locations");
    press("Add a location");
    type("Location name", "Chennai Branch");
    type(/Map position/, "somewhere");
    press("Save location");
    expect(await screen.findByRole("alert")).toHaveTextContent("Write the map position like this");
    type(/Map position/, "12.9716, 80.2209");
    press("Save location");
    await screen.findByRole("heading", { name: "Chennai Branch" });

    await go("Gates", "Gates");
    fireEvent.change(screen.getByLabelText("Location"), {
      target: {
        value: within(screen.getByLabelText("Location"))
          .getByRole("option", { name: "Chennai Branch" })
          .getAttribute("value"),
      },
    });
    for (const [name, visitors] of [
      ["Main gate", true],
      ["Back gate", false],
    ] as const) {
      press("Add a gate");
      type("Gate name", name);
      if (!visitors) fireEvent.click(screen.getByLabelText("Visitors may use this gate"));
      press("Save gate");
      await screen.findByRole("heading", { name });
    }
    expect(screen.getByRole("status")).toHaveTextContent("Enter by Main gate");
    expect(screen.getByRole("status")).not.toHaveTextContent("Back gate");
  }, 60_000);

  it("adds several CMS and says honestly that Jira is not connected", async () => {
    render(<IntegrationApp />, { wrapper: PlatformProviders });
    fireEvent.click((await screen.findAllByRole("button", { name: "Integration" }))[0]!);
    await go("CMS", "CMS");
    for (const code of ["CMS-A", "CMS-B"]) {
      press("Add a CMS");
      type("Device code", code);
      type("Name", code);
      press("Save");
      await screen.findByRole("heading", { name: code });
    }
    await go("Jira & messages", "Jira, email & WhatsApp");
    expect(screen.getByRole("region", { name: "Jira" })).toHaveTextContent("Not connected");
    expect(screen.getByRole("button", { name: "Test Jira" })).toBeDisabled();
    await go("Database", "Database");
    expect(screen.getByRole("region", { name: "Shared database" })).toHaveTextContent(
      "Not connected",
    );
  }, 60_000);
});
