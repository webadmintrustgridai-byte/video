import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useLayoutEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { IncidentCasesPanel } from "@/components/anpr/incident-cases-panel";
import { PlatformProviders } from "@/components/anpr/platform-providers";
import {
  SharedList,
  stableText,
  unsentCount,
  withoutLinks,
  type SaveResult,
  type SharedDb,
  type SharedListOptions,
  type SharedName,
  type SharedRow,
} from "@/lib/anpr/shared-list";
import type { Row } from "@/lib/anpr/shared-store";
import { useSharedList, useThisDbForTests as setTestDb } from "@/lib/anpr/use-shared-list";
import { useRegistry } from "@/lib/anpr/registry-context";

/** Follows the same rules as save_app_record() in migration 006. */
class FakeDatabase {
  rows = new Map<string, SharedRow>();
  online = true;
  allowed = true;
  saves = 0;
  removed: string[] = [];
  loseNextAnswer = false;
  private listeners = new Set<{ name: SharedName; on: Parameters<SharedDb["watch"]>[1] }>();

  private tell(name: SharedName, run: (on: Parameters<SharedDb["watch"]>[1]) => void) {
    if (this.online) this.listeners.forEach((l) => l.name === name && run(l.on));
  }

  connect(): SharedDb {
    const offline = { offline: "Not saved. Check the connection and try again" };
    return {
      load: async (name) => {
        if (!this.online) throw new Error(offline.offline);
        return [...this.rows.entries()]
          .filter(([key]) => key.startsWith(`${name}/`))
          .map(([, row]) => structuredClone(row));
      },
      save: async (name, id, data, version): Promise<SaveResult> => {
        if (!this.online) return offline;
        if (!this.allowed)
          return { refused: "You do not have permission to do this", noPermission: true };
        this.saves++;
        const key = `${name}/${id}`;
        const old = this.rows.get(key);
        const next = (old?.version ?? 0) + 1;
        if (old && stableText(old.data) !== stableText(data) && old.version !== version)
          return { refused: "Someone else just changed this", noPermission: false };
        if (old && stableText(old.data) === stableText(data)) return { version: old.version };
        const row = { id, data: structuredClone(data), version: next };
        this.rows.set(key, row);
        this.tell(name, (on) => on.row(structuredClone(row)));
        if (this.loseNextAnswer) {
          this.loseNextAnswer = false;
          return offline;
        }
        return { version: next };
      },
      remove: async (name, id): Promise<SaveResult> => {
        if (!this.online) return offline;
        this.rows.delete(`${name}/${id}`);
        this.removed.push(id);
        this.tell(name, (on) => on.gone(id));
        return { version: 0 };
      },
      watch: (name, on) => {
        const entry = { name, on };
        this.listeners.add(entry);
        return () => void this.listeners.delete(entry);
      },
      putFiles: async (data) => data,
      linkFiles: async (rows) => rows,
    };
  }
}

interface Item {
  id: string;
  name: string;
  live?: string;
}

const lists: Array<SharedList<Item>> = [];
/** One computer looking at the list. */
function openScreen(db: FakeDatabase, options: Partial<SharedListOptions<Item>> = {}) {
  const computer = {
    items: [] as Item[],
    messages: [] as string[],
    list: null as unknown as SharedList<Item>,
    set(items: Item[]) {
      computer.items = items;
      computer.list.changed(items);
    },
  };
  computer.list = new SharedList<Item>(
    db.connect(),
    "vehicles",
    { idOf: (i) => i.id, user: "me", ...options },
    (items) => (computer.items = items),
    (message) => computer.messages.push(message),
  );
  lists.push(computer.list);
  return computer;
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => localStorage.clear());
afterEach(() => {
  lists.splice(0).forEach((l) => l.stop());
  cleanup();
  setTestDb(null);
});

describe("shared lists", () => {
  it("shows a new record, a change and a deletion on the other computer", async () => {
    const db = new FakeDatabase();
    const [a, b] = [openScreen(db), openScreen(db)];
    await settle();
    a.set([{ id: "1", name: "First" }]);
    await settle();
    expect(b.items).toEqual([{ id: "1", name: "First" }]);
    b.set([{ id: "1", name: "Changed" }]);
    await settle();
    expect(a.items[0]!.name).toBe("Changed");
    a.set([]);
    await settle();
    expect(b.items).toEqual([]);
    expect(db.rows.size).toBe(0);
  });

  it("keeps the first of two changes made at the same time and tells the second person", async () => {
    const db = new FakeDatabase();
    const [a, b] = [openScreen(db), openScreen(db)];
    await settle();
    a.set([{ id: "1", name: "Start" }]);
    await settle();
    a.set([{ id: "1", name: "From A" }]);
    b.set([{ id: "1", name: "From B" }]);
    await settle();
    expect(a.items[0]!.name).toBe("From A");
    expect(b.items[0]!.name).toBe("From A");
    expect(b.messages).toEqual(["Someone else just changed this"]);
  });

  it("keeps changes made without a connection, even after the page is closed, and sends them once", async () => {
    const db = new FakeDatabase();
    const a = openScreen(db);
    await settle();
    db.online = false;
    a.set([{ id: "1", name: "Made offline" }]);
    await settle();
    expect(unsentCount()).toBe(1);
    a.list.stop();

    const again = openScreen(db);
    await settle();
    expect(again.items).toEqual([{ id: "1", name: "Made offline" }]);
    db.online = true;
    again.list.tryAgain();
    await settle();
    expect(db.rows.get("vehicles/1")!.data).toEqual({ id: "1", name: "Made offline" });
    expect(unsentCount()).toBe(0);
    again.list.tryAgain();
    await settle();
    expect(db.saves).toBe(1);
  });

  it("does not report a conflict when the answer to a saved change was lost", async () => {
    const db = new FakeDatabase();
    const a = openScreen(db);
    await settle();
    db.loseNextAnswer = true;
    a.set([{ id: "1", name: "Saved" }]);
    await settle();
    a.list.tryAgain();
    await settle();
    expect(a.items).toEqual([{ id: "1", name: "Saved" }]);
    expect(db.rows.get("vehicles/1")!.version).toBe(1);
    expect(unsentCount()).toBe(0);
  });

  it("does not overwrite a newer change with one made offline", async () => {
    const db = new FakeDatabase();
    const [a, b] = [openScreen(db), openScreen(db)];
    await settle();
    a.set([{ id: "1", name: "Start" }]);
    await settle();
    db.online = false;
    b.set([{ id: "1", name: "Offline change" }]);
    await settle();
    db.online = true;
    a.set([{ id: "1", name: "Newer" }]);
    await settle();
    b.list.tryAgain();
    await settle();
    expect(db.rows.get("vehicles/1")!.data["name"]).toBe("Newer");
    expect(b.items[0]!.name).toBe("Newer");
    expect(b.messages).toContain("Someone else just changed this");
  });

  it("puts a refused change back and says why", async () => {
    const db = new FakeDatabase();
    const a = openScreen(db);
    await settle();
    a.set([{ id: "1", name: "Start" }]);
    await settle();
    db.allowed = false;
    a.set([
      { id: "2", name: "Not allowed" },
      { id: "1", name: "Not allowed" },
    ]);
    await settle();
    expect(a.items).toEqual([{ id: "1", name: "Start" }]);
    expect(a.messages[0]).toBe("You do not have permission to do this");
  });

  it("saves no change for what each screen works out itself", async () => {
    const db = new FakeDatabase();
    const a = openScreen(db, { ignore: ["live"] });
    await settle();
    a.set([{ id: "1", name: "Camera", live: "ONLINE" }]);
    await settle();
    for (let i = 0; i < 5; i++) a.set([{ id: "1", name: "Camera", live: `beat ${i}` }]);
    await settle();
    expect(db.saves).toBe(1);
  });

  it("does not delete records that fell off the end of a short list or were cleared from the screen", async () => {
    const db = new FakeDatabase();
    const a = openScreen(db, { cap: 2 });
    await settle();
    a.set([{ id: "1", name: "1" }]);
    a.set([{ id: "2", name: "2" }, ...a.items].slice(0, 2));
    await settle();
    a.set([{ id: "3", name: "3" }, ...a.items].slice(0, 2));
    await settle();
    expect(db.rows.size).toBe(3);
    a.set([]);
    await settle();
    expect(db.rows.size).toBe(3);
  });

  it("shows standard items without saving them until they are changed", async () => {
    const db = new FakeDatabase();
    const a = openScreen(db, { defaults: [{ id: "rule", name: "On" }] });
    await settle();
    expect(a.items).toEqual([{ id: "rule", name: "On" }]);
    expect(db.rows.size).toBe(0);
    a.set([{ id: "rule", name: "Off" }]);
    await settle();
    expect(db.rows.get("vehicles/rule")!.data["name"]).toBe("Off");
  });

  it("saves the place of a photo, never its temporary link", () => {
    const link =
      "https://abc.supabase.co/storage/v1/object/sign/vehicle-snapshots/CAM-01/a.jpg?token=secret";
    expect(withoutLinks(JSON.stringify({ photo: link }))).toBe(
      '{"photo":"storage:vehicle-snapshots/CAM-01/a.jpg"}',
    );
  });
});

describe("something arrives while the screen is being drawn", () => {
  let redraw = () => {};
  /** Draws itself again now and then, like the camera check does. `onDrawn` runs before the list is told. */
  function Screen({ onDrawn }: { onDrawn: { current: (() => void) | null } }) {
    const [items, setItems] = useState<Item[]>([]);
    redraw = () => setItems((prev) => prev.map((i) => ({ ...i, live: String(Math.random()) })));
    useLayoutEffect(() => {
      const run = onDrawn.current;
      onDrawn.current = null;
      run?.();
    }, [items, onDrawn]);
    useSharedList("vehicles", items, setItems, { idOf: (i) => i.id, ignore: ["live"] });
    return <p>{items.map((i) => i.name).join(", ")}</p>;
  }

  it("does not delete the new record, and does not undo the change of someone else", async () => {
    const db = new FakeDatabase();
    const other = openScreen(db);
    await settle();
    other.set([{ id: "1", name: "First" }]);
    await settle();
    setTestDb(db.connect());
    const onDrawn: { current: (() => void) | null } = { current: null };
    const flag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    render(<Screen onDrawn={onDrawn} />);
    await screen.findByText("First");
    flag.IS_REACT_ACT_ENVIRONMENT = false;

    onDrawn.current = () => other.set([...other.items, { id: "2", name: "Second" }]);
    redraw();
    await settle();
    await settle();
    expect(db.removed).toEqual([]);
    expect([...db.rows.keys()].sort()).toEqual(["vehicles/1", "vehicles/2"]);

    onDrawn.current = () =>
      other.set(other.items.map((i) => (i.id === "1" ? { ...i, name: "Changed" } : i)));
    redraw();
    await settle();
    await settle();
    expect(db.rows.get("vehicles/1")).toMatchObject({ version: 2, data: { name: "Changed" } });
    flag.IS_REACT_ACT_ENVIRONMENT = true;
  });
});

describe("the app with a shared database", () => {
  let registry: ReturnType<typeof useRegistry>;
  function Probe() {
    registry = useRegistry();
    return <p>{registry.vehicles.map((v) => v.registrationNumber).join()}</p>;
  }

  it("starts without sample data, saves a vehicle and leaves nothing in the browser", async () => {
    const db = new FakeDatabase();
    setTestDb(db.connect());
    render(
      <PlatformProviders>
        <Probe />
      </PlatformProviders>,
    );
    await waitFor(() => expect(registry).toBeDefined());
    await act(settle);
    expect(registry.vehicles).toEqual([]);
    expect(registry.visits).toEqual([]);
    expect(registry.blacklist).toEqual([]);
    await act(async () => {
      await registry.addVehicle({
        registrationNumber: "TN 01 AB 1234",
        normalizedPlate: "TN 01 AB 1234",
        ownerName: "Test Owner",
      } as Parameters<typeof registry.addVehicle>[0]);
      await settle();
    });
    const saved = [...db.rows.entries()].filter(([key]) => key.startsWith("vehicles/"));
    expect(saved).toHaveLength(1);
    expect((saved[0]![1].data as Row)["ownerName"]).toBe("Test Owner");
    expect(localStorage.getItem("gatewatch_p4_vehicles_v1")).toBeNull();
    expect(localStorage.getItem("gatewatch_p4_visits_v1")).toBeNull();
  });

  it("takes a case from opening to closure and keeps it in the database", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = new FakeDatabase();
    setTestDb(db.connect());
    const press = async (name: string) => {
      fireEvent.click(await screen.findByRole("button", { name }));
      await act(settle);
    };
    const write = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    render(
      <PlatformProviders>
        <IncidentCasesPanel incidents={[]} />
      </PlatformProviders>,
    );
    await press("Open a case");
    write("What happened", "Gate forced open");
    await press("Open case");
    write("Who handles it", "Asha");
    await press("Mark as assigned");
    await press("Mark as investigating");
    // It cannot be marked as done without saying what was done.
    await press("Mark as action taken");
    write("What was done", "Lock replaced");
    await press("Mark as action taken");
    write("What was done", "Checked again");
    await press("Mark as resolved");
    await press("Approve and close");
    await waitFor(() => {
      const [row] = [...db.rows.entries()].filter(([k]) => k.startsWith("incident_cases/"));
      expect(row![1].data).toMatchObject({ stage: "closed", assignedOfficer: "Asha" });
    });
    expect(screen.getByText(/Closed by/)).toBeTruthy();
  });
});
