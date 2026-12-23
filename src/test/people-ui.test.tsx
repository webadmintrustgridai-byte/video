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

describe("People modules", () => {
  it("loads labelled demo data, maps it, filters by site, and removes it all", async () => {
    render(<OperationsDashboard />);
    go("Locations");
    click("Load demo data");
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

  it("takes a visitor from registration through the ID check to leaving", async () => {
    render(<OperationsDashboard />);
    go("Locations");
    click("Load demo data");
    fireEvent.change(screen.getByLabelText("Location"), {
      target: {
        value: screen.getAllByRole<HTMLOptionElement>("option", { name: /Chennai Yard/ })[0]!.value,
      },
    });

    go("Visitor Tracking");
    click("Register visitor");
    const form = await screen.findByRole("dialog");
    const fill = (label: RegExp, value: string) =>
      fireEvent.change(within(form).getByLabelText(label), { target: { value } });
    fill(/Visitor name/, "Test Person");
    fill(/Mobile number/, "9876543210");
    fill(/Meeting/, "Stores");
    fill(/Purpose/, "Audit");
    fireEvent.submit(form.querySelector("form")!);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    go("KYC Verification");
    const row = () => screen.getByText("Test Person").closest("li")!;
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
});
