import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { UserApp } from "@/components/anpr/user-app";
import { ROLE_DEFINITIONS } from "@/lib/anpr/auth-types";
import { DEMO_CLIENT, withDemoSites } from "@/lib/anpr/demo-sites";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

const menu = () =>
  within(screen.getByRole("navigation", { name: "Live operations navigation" }))
    .getAllByRole("button")
    .map((b) => b.textContent ?? "");

describe("the User app for clients", () => {
  it("has monitoring screens but no visitors, staff or setup", async () => {
    render(<UserApp view="web" />);
    await screen.findByRole("heading", { name: "Overview" });
    const labels = menu();
    for (const shown of ["Overview", "Live Monitoring", "Incidents", "Camera Health", "Reports"]) {
      expect(
        labels.some((l) => l.startsWith(shown)),
        shown,
      ).toBe(true);
    }
    for (const hidden of [
      "Visitor",
      "Pre-registrations",
      "KYC",
      "Staff",
      "Gate Operations",
      "Vehicle Registry",
      "Mobile Capture",
      "Rules",
      "Master",
    ]) {
      expect(
        labels.some((l) => l.startsWith(hidden)),
        hidden,
      ).toBe(false);
    }
    expect(screen.queryByText("Visitors")).toBeNull();
  });

  it("shows only the client's own locations", async () => {
    render(<UserApp view="web" />);
    await screen.findByRole("heading", { name: "Overview" });
    const sites = within(screen.getByRole("combobox", { name: "Location" }))
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(sites).toEqual([
      "All locations",
      "Madurai Plant (Demo)",
      "Chennai Yard (Demo)",
      "Bengaluru Tech Park (Demo)",
    ]);
  });

  it("does not show a camera that belongs to another client, even under All locations", async () => {
    render(<UserApp view="web" />);
    await screen.findByRole("heading", { name: "Overview" });
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Live operations navigation" })).getByRole(
        "button",
        { name: /^Camera Health/ },
      ),
    );
    const table = await screen.findByRole("table");
    const stored = JSON.parse(
      window.localStorage.getItem("gatewatch_manufacturing_facilities_v1") ?? "[]",
    ) as { videoSources: { cameraId: string }[] }[];
    const own = stored.flatMap((f) => f.videoSources.map((s) => s.cameraId));
    expect(own.length).toBeGreaterThan(0);
    expect(within(table).getAllByRole("row")).toHaveLength(own.length + 1);
    expect(screen.queryByRole("button", { name: "Drop" })).toBeNull();
  });

  it("opens on large buttons in the mobile app", async () => {
    render(<UserApp view="mobile" />);
    await screen.findByRole("heading", { name: "Your locations today" });
    expect(screen.queryByRole("button", { name: /visitor/i })).toBeNull();
    fireEvent.click(within(screen.getByRole("main")).getByRole("button", { name: /^Crowd/ }));
    expect(await screen.findByRole("heading", { name: /Crowd/ })).toBeInTheDocument();
  });

  it("cannot be opened as another role from saved settings", async () => {
    window.localStorage.setItem("gatewatch_demo_role_v1", "admin");
    render(<UserApp view="web" />);
    await screen.findByRole("heading", { name: "Overview" });
    fireEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getByText("client@gatewatch.demo")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "View as" })).toBeNull();
  });

  it("gives the client role no way to see visitors or change setup", () => {
    const { permissions } = ROLE_DEFINITIONS.client;
    for (const p of [
      "visitors:view",
      "registry:view",
      "cameras:manage",
      "settings:manage",
      "gates:control",
      "audit:view",
    ] as const) {
      expect(permissions).not.toContain(p);
    }
    const owners = new Set(withDemoSites([], []).map((f) => f.companyName));
    expect(owners).toEqual(new Set([DEMO_CLIENT, "Demo Client B"]));
  });
});
