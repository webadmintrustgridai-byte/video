import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OperationsDashboard } from "@/components/anpr/operations-dashboard";

vi.mock("hls.js", () => ({ default: class {} }));

beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

const sidebar = () => screen.getByRole("complementary", { name: "Main navigation sidebar" });
const go = (name: string) => fireEvent.click(within(sidebar()).getByRole("button", { name }));

async function addLocation(name: string, code: string) {
  fireEvent.click(screen.getAllByRole("button", { name: /Add location/i })[0]!);
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText(/^Location name/i), { target: { value: name } });
  fireEvent.change(within(dialog).getByLabelText(/code/i), { target: { value: code } });
  fireEvent.submit(dialog.querySelector("form")!);
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

describe("Command Center and locations", () => {
  it("opens on the Command Center, in light mode", () => {
    render(<OperationsDashboard />);
    expect(screen.getByRole("heading", { name: "Command Center", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Key figures" })).toBeInTheDocument();
    expect(document.documentElement).toHaveClass("light");
  });

  it("adds a location, assigns a camera, and filters every view by it", async () => {
    render(<OperationsDashboard />);
    go("Locations");
    await addLocation("Madurai Plant", "MDU-01");

    fireEvent.change(screen.getByLabelText("Location for CAM-01"), {
      target: {
        value: screen.getAllByRole<HTMLOptionElement>("option", { name: "Madurai Plant" })[0]!
          .value,
      },
    });
    const selector = screen.getByLabelText<HTMLSelectElement>("Location");
    const option = within(selector).getByRole<HTMLOptionElement>("option", {
      name: "Madurai Plant",
    });
    fireEvent.change(selector, { target: { value: option.value } });

    // CAM-01 is the only camera here, so its gate must still be the one it is everywhere else.
    go("Vehicle Operations");
    expect(screen.queryByText(/Gate B/)).not.toBeInTheDocument();

    go("Live Monitoring");
    const wall = await screen.findByLabelText("Multi-camera monitoring wall");
    await waitFor(() => expect(within(wall).getAllByTestId(/^camera-tile-/)).toHaveLength(1));
  });

  it("finds a phone streaming to the gateway and puts it on the wall", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (!String(url).includes("/v3/paths/list")) throw new Error("offline");
        return new Response(
          JSON.stringify({
            items: [
              { name: "mobile/unassigned/phone-a1", ready: true },
              { name: "mobile/unassigned/phone-gone", ready: false },
              { name: "cam-01", ready: true },
            ],
          }),
        );
      }),
    );
    render(<OperationsDashboard />);
    go("Live Monitoring");
    const panel = await screen.findByRole("region", { name: "Phone cameras" });
    const watch = await within(panel).findByRole("button", { name: /Watch phone-a1/ });
    expect(within(panel).queryByRole("button", { name: /phone-gone/ })).not.toBeInTheDocument();
    fireEvent.click(watch);
    expect((await screen.findAllByText(/Phone a1/)).length).toBeGreaterThan(0);
  });

  it("raises an incident when a test reading crosses the threshold", async () => {
    render(<OperationsDashboard />);
    go("IoT & Sensors");
    fireEvent.click(screen.getByRole("button", { name: "Register sensor" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Name"), { target: { value: "Server room" } });
    fireEvent.change(within(dialog).getByLabelText("Device ID"), { target: { value: "TEMP-01" } });
    fireEvent.submit(dialog.querySelector("form")!);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(screen.getByText("No device data yet")).toBeInTheDocument();
    const value = screen.getByLabelText("Test value for Server room");
    fireEvent.change(value, { target: { value: "95" } });
    fireEvent.submit(value.closest("form")!);
    expect(await screen.findByText(/Test reading/)).toBeInTheDocument();

    go("Command Center");
    const open = screen.getByRole("region", { name: "Open alerts" });
    expect(within(open).getAllByText(/Server room/).length).toBeGreaterThan(0);
  });
});
