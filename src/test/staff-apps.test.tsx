import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IntegrationApp } from "@/components/anpr/integration-app";
import { PlatformProviders } from "@/components/anpr/platform-providers";
import { testAddress } from "@/lib/anpr/use-devices";
import { MobileApp } from "../../mobile-app/src/mobile-app";

vi.mock("@/lib/anpr/plan-picture", () => ({
  planPicture: () => Promise.resolve("data:image/jpeg;base64,AAAA"),
}));

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "";
  window.scrollTo = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const go = async (page: string) => {
  fireEvent.click(screen.getAllByRole("button", { name: page })[0]!);
  await waitFor(() =>
    expect(screen.getAllByRole("button", { name: page })[0]).toHaveAttribute(
      "aria-current",
      "page",
    ),
  );
};
/** Opens one of the three parts of the app. */
const part = async (name: string, first: string) => {
  fireEvent.click(screen.getAllByRole("button", { name })[0]!);
  await screen.findAllByRole("button", { name: first });
};
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("Integration part", () => {
  it("adds a device, tests it, and writes the problem down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    render(<IntegrationApp />, { wrapper: PlatformProviders });
    await part("Integration", "Other devices");
    expect(await screen.findByRole("heading", { name: "Connect your devices" })).toBeVisible();
    await go("Other devices");
    press("Add a device");
    type("Device code", "ACS-1");
    type("Name", "Lobby reader");
    type(/Web address/, "https://user:secret@reader.test");
    press("Save");
    expect(screen.getByRole("alert")).toHaveTextContent(/Remove the user name and password/);
    type(/Web address/, "https://reader.test/health");
    press("Save");
    const card = (await screen.findByRole("heading", { name: "Lobby reader" })).closest("li")!;
    expect(card).toHaveTextContent("Not connected yet");
    fireEvent.click(within(card).getByRole("button", { name: "Test" }));
    await waitFor(() => expect(card).toHaveTextContent("Not answering"));
    expect(card).toHaveTextContent(/No answer/);
    await go("Tests & errors");
    expect(screen.getByRole("region", { name: "Error list" })).toHaveTextContent("Lobby reader");
  });

  it("says plainly what a browser can and cannot test", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({}));
    expect(await testAddress("https://reader.test")).toMatchObject({ ok: true });
    expect(await testAddress("rtsp://10.0.0.5/live")).toMatchObject({ ok: false });
    expect(await testAddress("")).toMatchObject({ ok: false });
    expect(await testAddress("reader.test")).toMatchObject({ ok: false });
  });
});

describe("Setup part", () => {
  it("sets up a company, a location, an area and a floor plan", async () => {
    render(<IntegrationApp />, { wrapper: PlatformProviders });
    await go("Company");
    type("Company name", "Client One");
    type("Company ID", "client-one");
    type("Industry", "Hospital");
    press("Save company");

    await go("Locations");
    press("Add a location");
    expect(screen.getByLabelText("Company")).toHaveValue("Client One");
    type("Location name", "Chennai Branch");
    type("Visitor parking places", "12");
    press("Save location");
    await screen.findByRole("heading", { name: "Chennai Branch" });

    await go("Floors & areas");
    type("Name", "Main gate");
    type("Building (optional)", "Block A");
    press("Add area");
    expect(await screen.findByText("Main gate")).toBeVisible();

    await go("Floor plans");
    fireEvent.change(screen.getByLabelText("Floor plan picture"), {
      target: { files: [new File(["x"], "plan.png", { type: "image/png" })] },
    });
    fireEvent.change(await screen.findByLabelText("Name of the plan"), {
      target: { value: "Ground floor" },
    });
    press("Save plan");
    const plan = await screen.findByAltText("Floor plan: Ground floor");
    type(/Name, then press/, "Main gate");
    fireEvent.click(plan);
    expect(await screen.findByLabelText("Marks")).toHaveTextContent("Gate: Main gate");

    await go("Start");
    expect(screen.getByRole("heading", { name: "Set up Client One" })).toBeVisible();
    expect(screen.getByText("3 of 9 done")).toBeVisible();
    expect(screen.getByText("1 of 2 done")).toBeVisible();
  });
});

describe("One app for Setup, Integration and the Control Room", () => {
  it("goes from a step to the page, to the Control Room and back to the same page", async () => {
    render(<IntegrationApp />, { wrapper: PlatformProviders });
    const step = screen.getByText("Connect your devices").closest("li")!;
    fireEvent.click(within(step).getByRole("button", { name: "Start" }));
    expect(await screen.findByRole("heading", { name: "Connect your devices" })).toBeVisible();
    await go("Sensors");
    fireEvent.click(screen.getAllByRole("button", { name: "Control Room" })[0]!);
    expect(await screen.findByRole("region", { name: "Counts" })).toBeVisible();
    expect(screen.queryByRole("navigation")).toBeNull();
    press("Menu");
    await waitFor(() => expect(window.location.hash).toBe("#sensors"));
    expect(screen.getAllByRole("button", { name: "Sensors" })[0]).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("opens only the Control Room for staff who may only watch", async () => {
    localStorage.setItem("gatewatch_demo_role_v1", "security_operator");
    window.location.hash = "#company";
    render(<IntegrationApp />, { wrapper: PlatformProviders });
    expect(await screen.findByRole("region", { name: "Counts" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Menu" })).toBeNull();
    expect(screen.queryByLabelText("Company name")).toBeNull();
  });
});

describe("Control Room part", () => {
  it("shows no invented pictures or counts, and opens the records behind a number", async () => {
    window.location.hash = "#control";
    render(<IntegrationApp />, { wrapper: PlatformProviders });
    const counts = screen.getByRole("region", { name: "Counts" });
    expect(within(counts).getByRole("button", { name: /Visitors inside/ })).toHaveTextContent("0");
    expect(within(counts).getByRole("button", { name: /Cameras live/ })).toHaveTextContent(/^0/);
    expect(screen.queryByText("Live")).toBeNull();
    expect(screen.queryByText("Sample picture")).toBeNull();
    press("3×3");
    expect(localStorage.getItem("trustgrid_wall_grid_v1")).toBe("3");
    fireEvent.click(within(counts).getByRole("button", { name: /Cameras live/ }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Download CSV");
  });
});

describe("Phone app", () => {
  it("opens the records behind a number on Home", async () => {
    localStorage.setItem("gatewatch_staff_entered_v1", "yes");
    render(<MobileApp />);
    fireEvent.click(await screen.findByRole("button", { name: /^Visitors in/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Download PDF");
    fireEvent.click(within(dialog).getByRole("button", { name: "Go to the list" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
