import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { OperationsDashboard } from "@/components/anpr/operations-dashboard";
import {
  BarList,
  ChartPanel,
  ColumnChart,
  countNames,
  ShareBar,
} from "@/components/anpr/ops-charts";
import { SubTabs } from "@/components/anpr/ops-ui";

vi.mock("hls.js", () => ({ default: class {} }));

describe("Shared parts of the admin pages", () => {
  it("counts names, most first, and says so when there is nothing", () => {
    expect(countNames(["b", "a", "b"])).toEqual([
      { name: "b", count: 2 },
      { name: "a", count: 1 },
    ]);
    const { container } = render(
      <>
        <BarList items={[]} empty="No incidents." />
        <ShareBar parts={[{ label: "Low", count: 0, tone: "info" }]} empty="Nothing is open." />
      </>,
    );
    expect(container).toHaveTextContent("No incidents.");
    expect(container).toHaveTextContent("Nothing is open.");
  });

  it("gives every chart a title and a table with its own numbers", () => {
    render(
      <ChartPanel title="In and out">
        <ColumnChart
          labelTitle="Gate"
          data={[{ label: "Gate A", in: 3, out: 1 }]}
          series={[
            { key: "in", name: "In" },
            { key: "out", name: "Out" },
          ]}
        />
      </ChartPanel>,
    );
    const panel = screen.getByRole("region", { name: "In and out" });
    fireEvent.click(within(panel).getByText("Show as a table"));
    const row = within(panel).getByText("Gate A").closest("tr")!;
    expect(row).toHaveTextContent(/Gate A\s*3\s*1/);
  });

  it("marks the open part of a page and switches it", () => {
    const onChange = vi.fn();
    render(
      <SubTabs
        label="View"
        value="list"
        onChange={onChange}
        tabs={[
          ["list", "List"],
          ["calendar", "Calendar"],
        ]}
      />,
    );
    expect(screen.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Calendar" }));
    expect(onChange).toHaveBeenCalledWith("calendar");
  });

  it("shows one title and its own figures on each page, and a figure filters the list", async () => {
    render(<OperationsDashboard demoByDefault />);
    const nav = screen.getByRole("complementary", { name: "Main navigation sidebar" });
    const go = (name: RegExp | string) =>
      fireEvent.click(within(nav).getByRole("button", { name }));
    for (const [menu, title, figures] of [
      [/^Incidents/, "Incidents", "Incident figures"],
      ["Timeline", "Event Timeline", "Timeline figures"],
      ["Rules & Policies", "Rules & Policies", "Rule figures"],
      ["Reports", "Reports", "Report figures"],
      ["Vehicles", "Vehicles", "Vehicle figures"],
    ] as const) {
      go(menu);
      expect(await screen.findByRole("heading", { level: 1, name: title })).toBeInTheDocument();
      expect(screen.getAllByLabelText(figures).length).toBeGreaterThan(0);
    }
    const blocked = within(screen.getByLabelText("Vehicle figures")).getByRole("button", {
      name: /Blocked/,
    });
    fireEvent.click(blocked);
    expect(blocked).toHaveTextContent(/Blocked\s*\d+/);
  }, 60_000);

  it("puts a recording on the day it was made, also just after midnight", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 28, 1, 0) });
    try {
      render(<OperationsDashboard demoByDefault />);
      const nav = screen.getByRole("complementary", { name: "Main navigation sidebar" });
      fireEvent.click(within(nav).getByRole("button", { name: "Yearly Heatmap" }));
      const days = [...document.body.textContent!.matchAll(/(Dec \d+|\d+ Dec)/g)].map((m) => m[0]);
      expect(days.some((d) => /29/.test(d))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  }, 60_000);
});
