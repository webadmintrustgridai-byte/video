import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OperationsDashboard } from "@/components/anpr/operations-dashboard";

vi.mock("hls.js", () => ({ default: class {} }));
beforeEach(() => {
  window.localStorage.clear();
});

const go = (name: string | RegExp) =>
  fireEvent.click(
    within(screen.getByRole("complementary", { name: "Main navigation sidebar" })).getByRole(
      "button",
      { name },
    ),
  );
const click = (name: string, root: HTMLElement = document.body) =>
  fireEvent.click(within(root).getByRole("button", { name }));

/** Loading the samples is in the System & Tools menu. */
const loadDemo = () => {
  fireEvent.keyDown(screen.getByRole("button", { name: /System & Tools/ }), { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitem", { name: /Load demo data/ }));
};

describe("People modules", () => {
  it("loads labelled demo data, maps it, filters by site, and removes it all", async () => {
    render(<OperationsDashboard />);
    go("Locations");
    loadDemo();
    expect(await screen.findByText(/Demo data is on/)).toBeInTheDocument();

    const map = screen.getByRole("group", { name: /Map of India with 6 sites/ });
    fireEvent.click(within(map).getByRole("button", { name: /Madurai Plant/ }));
    expect(screen.getByText(/Madurai Plant \(Demo\) on the map/)).toBeInTheDocument();

    go("Crowd Analytics");
    const zones = screen.getByRole("region", { name: "Zones" });
    expect(within(zones).getAllByRole("button", { name: "Save count" })).toHaveLength(3);
    expect(screen.getByRole("table", { name: /zone and hour/ })).toBeInTheDocument();

    go(/^Incidents/);
    expect(screen.getAllByText(/\[DEMO\] Crowd over capacity: Canteen/).length).toBeGreaterThan(0);

    go("Crowd Analytics");
    click("Remove demo data");
    await waitFor(() => expect(screen.getByText("No crowd zones yet")).toBeInTheDocument());
    for (const key of Object.keys(window.localStorage)) {
      expect(window.localStorage.getItem(key)).not.toMatch(/demo-(site|zone|visitor)/);
    }
  });

  const chennai = () => {
    render(<OperationsDashboard />);
    go("Locations");
    loadDemo();
    fireEvent.change(screen.getByLabelText("Location"), {
      target: {
        value: screen.getAllByRole<HTMLOptionElement>("option", { name: /Chennai Yard/ })[0]!.value,
      },
    });
    go("Visitor Tracking");
  };

  it("takes a visitor from the gate through the ID check to leaving", async () => {
    chennai();
    // Admin has no form of its own: people register themselves.
    expect(screen.queryByRole("button", { name: /Register visitor/ })).toBeNull();
    click("Visitor QR code");
    expect(await screen.findByRole("dialog", { name: "Visitor QR code" })).toHaveTextContent(
      /needs the shared database/,
    );
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    const name = screen
      .getAllByRole("button", { name: "Arrived" })[0]!
      .closest("li")!
      .querySelector("p")!
      .firstChild!.textContent!.trim();
    const row = () => screen.getAllByText(name, { exact: false })[0]!.closest("li")!;
    click("Arrived", row());
    await waitFor(() => expect(row()).toHaveTextContent("Waiting at gate"));
    expect(row()).toHaveTextContent("waiting 0 min");

    go("KYC Verification");
    click("Enter ID details", row());
    const kyc = await screen.findByRole("dialog");
    fireEvent.change(within(kyc).getByLabelText(/Last 4/), { target: { value: "1234" } });
    fireEvent.submit(kyc.querySelector("form")!);
    expect(await within(kyc).findByRole("alert")).toHaveTextContent(/consent/);
    fireEvent.click(within(kyc).getByRole("checkbox"));
    fireEvent.submit(kyc.querySelector("form")!);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(row()).toHaveTextContent("Pending verification");
    click("ID seen", row());
    await waitFor(() => expect(row()).toHaveTextContent("ID seen by officer"));

    go("Visitor Tracking");
    click("Check in", row());
    await waitFor(() => expect(row()).toHaveTextContent("Inside"));
    click("Check out", row());
    await waitFor(() => expect(row()).toHaveTextContent("Left"));
  });

  it("shows visits as a table and a calendar, for one host if asked", async () => {
    chennai();
    const cards = screen.getByRole("region", { name: "Visitor figures" });
    for (const name of ["Total", "Pre-registered", "Scheduled", "Waiting", "Overnight"]) {
      expect(within(cards).getByText(name)).toBeInTheDocument();
    }
    expect(within(cards).getByText("Parking free").nextSibling).toHaveTextContent("4");
    const views = screen.getByRole("group", { name: "Show as" });
    click("Table", views);
    const table = within(screen.getByRole("region", { name: "Visitor table" }));
    for (const name of ["Waiting", "Visit", "Overstay", "Parking", "Planned departure"]) {
      expect(table.getByRole("columnheader", { name })).toBeInTheDocument();
    }
    const all = table.getAllByRole("row").length;
    const host = screen.getByLabelText<HTMLSelectElement>("Meeting");
    fireEvent.change(host, { target: { value: host.options[1]!.value } });
    expect(table.getAllByRole("row").length).toBeLessThan(all);
    fireEvent.change(host, { target: { value: "" } });

    click("Calendar", views);
    const calendar = within(screen.getByRole("region", { name: "Visit calendar" }));
    expect(calendar.getAllByRole("heading", { level: 4 })).toHaveLength(7);
    fireEvent.click(calendar.getByRole("button", { name: "Month" }));
    const busy = calendar
      .getAllByRole("button")
      .find((b) => /, [1-9]\d* visits?$/.test(b.getAttribute("aria-label") ?? ""))!;
    fireEvent.click(busy);
    const visit = calendar.getAllByRole("listitem")[0]!;
    fireEvent.click(within(visit).getByRole("button"));
    // Opens that one visit in the list.
    expect(within(views).getByRole("button", { name: "List" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("saves how many parking places a location has", async () => {
    chennai();
    go("Locations");
    const places = () => screen.getByLabelText<HTMLInputElement>("Parking places for visitors");
    expect(places().value).toBe("5");
    fireEvent.change(places(), { target: { value: "12" } });
    click("Save places");
    await waitFor(() => expect(places().defaultValue).toBe("12"));
  });
});
