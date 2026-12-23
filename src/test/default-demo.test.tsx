import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { OperationsDashboard } from "@/components/anpr/operations-dashboard";
import { MENU_HELP, TOOLS } from "@/lib/anpr/menu-guide";

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.classList.remove("dark", "light");
});

const removeButton = () => screen.queryByRole("button", { name: "Remove demo data" });

describe("Demo data by default", () => {
  it("fills the first visit with labelled samples, and stays empty once removed", async () => {
    render(<OperationsDashboard demoByDefault />);
    await waitFor(() => expect(removeButton()).toBeInTheDocument());
    expect(screen.getAllByText(/\(Demo\)/).length).toBeGreaterThan(0);

    fireEvent.click(removeButton()!);
    await waitFor(() => expect(removeButton()).not.toBeInTheDocument());
    cleanup();
    render(<OperationsDashboard demoByDefault />);
    expect(screen.getByRole("heading", { name: "Command Center", level: 1 })).toBeInTheDocument();
    expect(removeButton()).not.toBeInTheDocument();
  });
});

describe("Menu guide", () => {
  it("explains every menu and opens the one chosen", async () => {
    render(<OperationsDashboard />);
    fireEvent.click(screen.getAllByRole("button", { name: "What each menu does" })[0]!);
    const guide = await screen.findByRole("dialog");
    for (const help of [...Object.values(MENU_HELP), ...Object.values(TOOLS).map((t) => t.help)]) {
      expect(within(guide).getByText(help)).toBeInTheDocument();
    }
    fireEvent.click(within(guide).getByRole("button", { name: /^Visitor Tracking/ }));
    expect(
      await screen.findByRole("heading", { name: "Visitor Tracking", level: 1 }),
    ).toBeInTheDocument();
  });
});
