import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TurnaroundPanel } from "@/components/anpr/turnaround-panel";
import type { VehicleMovementRecord } from "@/lib/anpr/registry-types";
import { computeTurnaround } from "@/lib/anpr/turnaround";

const visit = (
  id: string,
  entryTimestamp: string,
  exitTimestamp: string | null,
  more: Partial<VehicleMovementRecord> = {},
) =>
  ({
    id,
    plateNumber: id,
    entryTimestamp,
    exitTimestamp,
    durationMinutes: null,
    missingEntry: false,
    entryCameraId: "CAM-1",
    entryCameraName: "Main gate",
    vehicleType: "Car",
    ...more,
  }) as VehicleMovementRecord;

// 28 December 2026 is a Monday. 03:30 UTC is 09:00 in India.
const visits = [
  visit("A", "2026-12-28T03:30:00Z", "2026-12-28T04:00:00Z"),
  visit("B", "2026-12-28T03:40:00Z", "2026-12-28T04:30:00Z"),
  visit("C", "2026-12-28T19:00:00Z", "2026-12-28T21:00:00Z", {
    vehicleType: "Truck",
    entryCameraName: "Back gate",
  }),
  visit("D", "2026-12-28T05:00:00Z", null),
  visit("E", "2026-12-28T05:00:00Z", "2026-12-28T06:00:00Z", { missingEntry: true }),
];

describe("turnaround time", () => {
  const data = computeTurnaround(visits, "Asia/Kolkata");

  it("counts only vehicles with an entry and an exit", () => {
    expect(data.finished.map((v) => v.id)).toEqual(["A", "B", "C"]);
    expect([data.average, data.middle, data.shortest, data.longest]).toEqual([67, 50, 30, 120]);
  });

  it("groups by gate, vehicle and local day", () => {
    expect(data.byGate).toEqual([
      { name: "Back gate", minutes: 120, vehicles: 1 },
      { name: "Main gate", minutes: 40, vehicles: 2 },
    ]);
    expect(data.byKind.map((g) => g.name)).toEqual(["Truck", "Car"]);
    // 19:00 UTC is already the next day in India.
    expect(data.byDate.map((g) => g.name)).toEqual(["2026-12-28", "2026-12-29"]);
  });

  it("fills the heatmap by the local day and hour of entry", () => {
    expect(data.heat.get("Mon::9")).toMatchObject({ minutes: 40, vehicles: 2 });
    expect(data.heat.get("Tue::0")).toMatchObject({ minutes: 120, level: 4 });
    expect(data.heat.size).toBe(2);
  });

  it("shows no invented figures without finished visits", () => {
    const empty = computeTurnaround([visits[3]!], "Asia/Kolkata");
    expect([empty.average, empty.middle, empty.longest, empty.heat.size]).toEqual([0, 0, 0, 0]);
    const heatClasses = { 0: "", 1: "", 2: "", 3: "", 4: "" };
    render(
      <TurnaroundPanel visits={[visits[3]!]} timeZone="Asia/Kolkata" heatClasses={heatClasses} />,
    );
    expect(screen.getByText("No finished visits yet")).toBeTruthy();
  });

  it("shows the figures and the heatmap", () => {
    const heatClasses = { 0: "", 1: "", 2: "", 3: "", 4: "" };
    render(<TurnaroundPanel visits={visits} timeZone="Asia/Kolkata" heatClasses={heatClasses} />);
    expect(screen.getByText("1h 7m")).toBeTruthy();
    expect(screen.getByTitle("Mon 09:00: 40m, 2 vehicles")).toBeTruthy();
  });
});
