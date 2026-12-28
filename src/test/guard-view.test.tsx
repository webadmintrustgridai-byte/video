import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { OperationsDashboard } from "@/components/anpr/operations-dashboard";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

it("gives a guard a short menu and only the jobs at a gate", async () => {
  render(<OperationsDashboard />);
  fireEvent.click(await screen.findByRole("button", { name: "Account" }));
  fireEvent.click(screen.getByRole("button", { name: "Gate guard" }));
  await screen.findByRole("heading", { name: "What do you need to do?" });

  const menu = within(screen.getByRole("navigation", { name: "Live operations navigation" }));
  const labels = menu.getAllByRole("button").map((b) => b.textContent);
  expect(labels.slice(0, 10)).toEqual([
    "Home",
    "Visitor Tracking",
    "KYC Verification",
    "Safety & Overstay",
    "Areas & Permits",
    "Ambulances",
    "Emergency",
    "Vehicle Registry",
    "Live Monitoring",
    "Mobile Capture",
  ]);
  for (const hidden of ["Staff", "Reports", "Incidents", "Gate Operations", "Rules & Policies"]) {
    expect(
      labels.some((l) => l?.startsWith(hidden)),
      hidden,
    ).toBe(false);
  }

  fireEvent.click(screen.getByRole("button", { name: /^Check an ID/ }));
  expect(screen.getByRole("heading", { name: "KYC Verification" })).toBeInTheDocument();
});
