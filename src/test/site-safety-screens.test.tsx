import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OperationsDashboard } from "@/components/anpr/operations-dashboard";
import type { SocPrimaryTab } from "@/lib/anpr/soc-engine";

beforeEach(() => {
  localStorage.clear();
  window.scrollTo = vi.fn();
});
afterEach(cleanup);

const open = async (tab: SocPrimaryTab) => {
  render(<OperationsDashboard initialTab={tab} demoByDefault />);
  await screen.findAllByText(/Demo/);
};
const region = (name: string | RegExp) => screen.getByRole("region", { name });
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const firstChoice = (label: string) => {
  const box = screen.getByLabelText<HTMLSelectElement>(label);
  type(label, [...box.options].find((o) => o.value)!.value);
};

describe("site safety screens with sample records", () => {
  it("answers and closes an overstay alert", async () => {
    await open("safety");
    const alerts = region("Overstay alerts");
    const open_ = () => within(alerts).queryAllByRole("button", { name: "I am on it" }).length;
    const before = open_();
    expect(before).toBeGreaterThan(1);
    fireEvent.click(within(alerts).getAllByRole("button", { name: "I am on it" })[0]!);
    expect(open_()).toBeLessThan(before);
    fireEvent.click(within(alerts).getAllByRole("button", { name: "Close" })[0]!);
    fireEvent.change(within(alerts).getByLabelText("What was done"), {
      target: { value: "Walked to the gate" },
    });
    fireEvent.click(within(alerts).getByRole("button", { name: "Save" }));
    expect(within(alerts).getByText(/Walked to the gate/)).toBeInTheDocument();
  });

  it("refuses an area that is not on the pass, and writes it down", async () => {
    await open("areas");
    const areas = screen.getByLabelText<HTMLSelectElement>("Area");
    const chemical = [...areas.options].find((o) => /Chemical Storage/.test(o.text))!;
    type("Area", chemical.value);
    firstChoice("Person");
    press("Going in");
    expect(screen.getByRole("alert")).toHaveTextContent(/Do not let .* in/);
    expect(region("Latest entries")).toHaveTextContent(/was refused: Chemical Storage/);
    expect(screen.getByText(/No door reader/)).toBeInTheDocument();
  });

  it("follows an ambulance from the call to leaving", async () => {
    await open("ambulances");
    press("Ambulance or fire vehicle");
    type("Hospital or service", "City Hospital");
    press("It is on the way");
    const now = () => within(region("Now"));
    expect(now().getByText(/City Hospital/)).toBeInTheDocument();
    press("Arrived");
    expect(screen.queryByRole("button", { name: "Arrived" })).toBeNull();
    const left = now().getAllByRole("button", { name: "Left" }).length;
    fireEvent.click(now().getAllByRole("button", { name: "Left" })[0]!);
    await waitFor(() =>
      expect(screen.queryAllByRole("button", { name: "Left" }).length).toBe(left - 1),
    );
  });

  it("counts everyone in a roll call, and asks about those not found", async () => {
    await open("emergency");
    type("What happened?", "Fire drill");
    press("Start roll call");
    const call = screen.getByRole("region", { name: /^Roll call at/ });
    expect(within(call).getByRole("status")).toHaveTextContent(/not found yet/);
    press("End roll call");
    expect(call).toBeInTheDocument(); // Nobody is left out without a note
    for (;;) {
      const next = within(call).queryAllByRole("button", { name: "Safe" })[0];
      if (!next) break;
      fireEvent.click(next);
    }
    expect(within(call).getByRole("status")).toHaveTextContent("Everyone is safe");
    press("End roll call");
    expect(region("Earlier roll calls")).toHaveTextContent("Fire drill");
  });

  it("adds employee meals to the total", async () => {
    await open("canteen");
    const box = screen.getAllByLabelText("Employees, Lunch")[0]!;
    const total = () => Number(within(box.closest("tr")!).getAllByRole("cell").at(-1)!.textContent);
    const before = total();
    fireEvent.change(box, { target: { value: "150" } });
    fireEvent.blur(box);
    expect(total()).toBe(before + 30);
  });

  it("writes down a check, and never claims a connection", async () => {
    await open("security-checks");
    expect(screen.getByText("No government or police database is connected.")).toBeInTheDocument();
    firstChoice("Person");
    firstChoice("What to check");
    firstChoice("Why it is allowed");
    type("Reason", "Works in the data center");
    press("Write down the request");
    expect(region("Checks")).toHaveTextContent(/Works in the data center/);
    fireEvent.change(within(region("Checks")).getByLabelText("Answer"), {
      target: { value: "clear" },
    });
    type("What the authority said", "Letter 12");
    fireEvent.click(within(region("Checks")).getByRole("button", { name: "Save" }));
    expect(region("Checks")).toHaveTextContent(/Nothing found.*Letter 12/);
  });

  it("saves the rules of a site, and asks to confirm a changed legal rule again", async () => {
    await open("site-rules");
    const confirmed = () => screen.getByRole("checkbox", { name: /^Confirmed/ });
    if (!(confirmed() as HTMLInputElement).checked) fireEvent.click(confirmed());
    expect(confirmed()).toBeChecked();
    type(/^Minimum age/, "21");
    expect(confirmed()).not.toBeChecked();
    fireEvent.click(confirmed());
    press(/^Save rules of/);
    await waitFor(() =>
      expect(
        localStorage.getItem("gatewatch_enterprise_facilities_v2") ??
          JSON.stringify({ ...localStorage }),
      ).toMatch(/minAge\\*":21/),
    );
  });

  it("opens the details behind a number on All Sites", async () => {
    await open("all-sites");
    const sites = region("Each site");
    expect(within(sites).getAllByRole("row").length).toBeGreaterThan(2);
    fireEvent.click(within(region("Totals")).getByRole("button", { name: /^Items inside/ }));
    const details = await screen.findByRole("dialog", { name: /^Items inside/ });
    expect(within(details).getAllByRole("row").length).toBeGreaterThan(2);
    fireEvent.click(within(details).getByRole("button", { name: "Go to the list" }));
    expect(await screen.findByRole("heading", { name: "Equipment", level: 1 })).toBeInTheDocument();
    expect(region("Equipment list")).toBeInTheDocument();
  });

  it("shows who confirmed the rules of each site", async () => {
    await open("compliance");
    expect(region("Rules of each site")).toHaveTextContent(/Confirmed by .* on \d{4}-/);
  });
});

it("keeps security checks and site rules away from guards", async () => {
  render(<OperationsDashboard demoByDefault />);
  fireEvent.click(await screen.findByRole("button", { name: "Account" }));
  press("Gate guard");
  await screen.findByRole("heading", { name: "What do you need to do?" });
  const menu = within(screen.getByRole("navigation", { name: "Live operations navigation" }));
  for (const name of [/^Security Checks/, /^Site Rules/, /^All Sites/]) {
    expect(menu.queryByRole("button", { name })).toBeNull();
  }
  fireEvent.click(screen.getByRole("button", { name: /^Emergency Count/ }));
  expect(screen.getByRole("heading", { name: "Emergency", level: 1 })).toBeInTheDocument();
});
