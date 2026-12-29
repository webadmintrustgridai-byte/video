import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ChartHeading } from "@/components/anpr/ops-details";
import { KpiCard } from "@/components/anpr/ops-ui";
import { OperationsDashboard } from "@/components/anpr/operations-dashboard";
import { tableFromData, tableOf } from "@/lib/anpr/detail-table";

let saved: { name: string; blob: Blob }[] = [];
beforeEach(() => {
  localStorage.clear();
  window.scrollTo = vi.fn();
  saved = [];
  let last: Blob;
  vi.stubGlobal("URL", Object.assign(URL, { revokeObjectURL: vi.fn() }));
  URL.createObjectURL = vi.fn((blob: Blob) => {
    last = blob;
    return "blob:test";
  }) as typeof URL.createObjectURL;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    if (this.download) saved.push({ name: this.download, blob: last });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const read = (blob: Blob) =>
  new Promise<string>((done) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.readAsText(blob);
  });

const people = [
  { name: "Asha", company: "Alpha" },
  { name: 'Ravi "R"', company: "Beta, Ltd" },
];
const table = () =>
  tableOf(people, [
    ["Name", (p) => p.name],
    ["Company", (p) => p.company],
  ]);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("details behind a figure", () => {
  it("opens the records when a card is pressed, and saves them as CSV and PDF", async () => {
    const onOpen = vi.fn();
    render(<KpiCard stat={{ label: "Inside", value: 2, details: table, onClick: onOpen }} />);
    press(/Inside/);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByRole("row")).toHaveLength(3);

    press("Download CSV");
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toMatch(/\.csv$/);
    const csv = await read(saved[0]!.blob);
    expect(csv).toContain("Asha");
    expect(csv).toContain('"Beta, Ltd"');

    press("Download PDF");
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[1]!.name).toMatch(/\.pdf$/);
    expect((await read(saved[1]!.blob)).slice(0, 5)).toBe("%PDF-");

    press("Go to the list");
    expect(onOpen).toHaveBeenCalled();
  });

  it("searches the records, and a chart opens its numbers", async () => {
    render(
      <article>
        <ChartHeading title="By hour" table={table} />
      </article>,
    );
    press(/Details/);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "beta" } });
    expect(within(dialog).getAllByRole("row")).toHaveLength(2);
    expect(within(dialog).queryByText("Asha")).toBeNull();
  });

  it("gives the numbers of a chart names people can read", () => {
    const made = tableFromData([{ hourLabel: "09:00", checkIns: 3, color: "#fff" }]);
    expect(made).toEqual({ columns: ["Hour label", "Check ins"], rows: [["09:00", 3]] });
  });

  it("lists as many records as the card on the Command Center says", async () => {
    render(<OperationsDashboard initialTab="visitors" demoByDefault />);
    await screen.findAllByText(/Demo/);
    const cards = document.querySelectorAll<HTMLElement>("button:has(.ops-kpi-card)");
    expect(cards.length).toBeGreaterThan(3);
    let checked = 0;
    for (const card of [...cards].slice(0, 6)) {
      const label = card.querySelector("p")!.textContent!;
      const value = Number(card.querySelectorAll("p")[1]!.textContent);
      fireEvent.click(card);
      const dialog = await screen.findByRole("dialog");
      const rows = within(dialog).queryAllByRole("row").length;
      // The free parking places are a number without records of their own.
      if (!/free/i.test(label) && Number.isInteger(value)) {
        expect(Math.max(0, rows - 1), label).toBe(value);
        checked += 1;
      }
      fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    }
    expect(checked).toBeGreaterThan(2);
  });
});
