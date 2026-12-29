import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useAuth } from "./auth-context";
import { demoCrowd, type CrowdReading, type CrowdZone } from "./crowd-engine";
import { isDemoSite } from "./demo-sites";
import { useRecordsDb } from "./records-db";
import { readingToRow, visitorToRow, zoneToRow } from "./shared-store";
import { useSharedRefresh } from "./use-shared-refresh";
import { newUuid } from "./uuid";
import type { VisitExtra } from "./visit-extra";
import {
  demoVisitors,
  registerVisitor,
  type VisitorInput,
  type VisitorRecord,
  type VisitorResult,
} from "./visitor-engine";

export const SITE_OPS_KEYS = {
  zones: "gatewatch_crowd_zones_v1",
  readings: "gatewatch_crowd_readings_v1",
  visitors: "gatewatch_visitors_v1",
} as const;
const TABLES = ["crowd_zones", "crowd_readings", "visitors"] as const;
const MAX_READINGS = 20_000;

interface SiteOpsStore {
  zones: CrowdZone[];
  readings: CrowdReading[];
  visitors: VisitorRecord[];
}

interface SiteOpsContextValue extends SiteOpsStore {
  hasDemoData: boolean;
  /** Set when the shared records could not be read; what is on screen may be old. */
  loadError: string | null;
  reload: () => Promise<void>;
  /** Each of these returns an error message, or null when saved. */
  addZone: (input: Omit<CrowdZone, "id">) => Promise<string | null>;
  addCount: (zoneId: string, count: number) => Promise<string | null>;
  addVisitor: (input: VisitorInput, extra?: VisitExtra) => Promise<string | null>;
  /** Applies one visitor rule from `visitor-engine` to the current record. */
  changeVisitor: (
    id: string,
    change: (visitor: VisitorRecord) => VisitorResult,
  ) => Promise<string | null>;
  removeZone: (id: string) => Promise<string | null>;
  removeVisitor: (id: string) => Promise<string | null>;
  loadDemoData: (facilityIds: string[]) => void;
  clearDemoData: () => void;
}

const SiteOpsContext = createContext<SiteOpsContextValue | null>(null);

function read<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(key) || "[]") as T[];
  } catch {
    return [];
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is full; the in-memory copy keeps working for this session.
  }
}

const withoutDemo = (s: SiteOpsStore): SiteOpsStore => ({
  zones: s.zones.filter((z) => !z.demo),
  readings: s.readings.filter((r) => r.source !== "demo"),
  visitors: s.visitors.filter((v) => !v.demo),
});

export function SiteOpsProvider({ children }: { children: ReactNode }) {
  const db = useRecordsDb();
  const seesVisitors = useAuth().hasPermission("visitors:view");
  const [store, setStore] = useState<SiteOpsStore>(() =>
    // With a database, visitor details are never written to this browser.
    db
      ? { zones: [], readings: [], visitors: [] }
      : {
          zones: read(SITE_OPS_KEYS.zones),
          readings: read(SITE_OPS_KEYS.readings),
          visitors: read(SITE_OPS_KEYS.visitors),
        },
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  // Rules check the current record, so two quick clicks must not both see the old one.
  const storeRef = useRef(store);
  const commit = useCallback((patch: Partial<SiteOpsStore>) => {
    storeRef.current = { ...storeRef.current, ...patch };
    setStore(storeRef.current);
  }, []);

  const reload = useCallback(async () => {
    if (!db) return;
    try {
      const loaded = await db.loadSiteOps();
      const { zones, readings, visitors } = storeRef.current;
      commit({
        zones: [...loaded.zones, ...zones.filter((z) => z.demo)],
        readings: [...loaded.readings, ...readings.filter((r) => r.source === "demo")],
        visitors: [...loaded.visitors, ...visitors.filter((v) => v.demo)],
      });
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Shared records could not be read");
    }
  }, [commit, db]);
  useSharedRefresh(db, TABLES, reload);

  useEffect(() => {
    if (!db) write(SITE_OPS_KEYS.zones, store.zones);
  }, [db, store.zones]);
  useEffect(() => {
    if (!db) write(SITE_OPS_KEYS.readings, store.readings);
  }, [db, store.readings]);
  useEffect(() => {
    if (!db) write(SITE_OPS_KEYS.visitors, store.visitors);
  }, [db, store.visitors]);

  const value = useMemo<SiteOpsContextValue>(
    () => ({
      ...store,
      visitors: seesVisitors ? store.visitors : [],
      loadError,
      reload,
      hasDemoData: store.zones.some((z) => z.demo) || store.visitors.some((v) => v.demo),
      addZone: async (input) => {
        const { zones } = storeRef.current;
        const name = input.name.trim();
        if (!name) return "Enter a zone name";
        if (!input.facilityId) return "Choose a location";
        if (!Number.isInteger(input.capacity) || input.capacity < 1) {
          return "Capacity must be a whole number above zero";
        }
        const exists = zones.some(
          (z) => z.facilityId === input.facilityId && z.name.toLowerCase() === name.toLowerCase(),
        );
        if (exists) return `${name} already exists at this location`;
        const zone: CrowdZone = {
          ...input,
          name,
          id: newUuid(),
          ...(isDemoSite({ id: input.facilityId }) ? { demo: true } : {}),
        };
        const target = zone.demo ? null : db;
        const refused = target && (await target.insert("crowd_zones", zoneToRow(zone)));
        if (refused) return refused;
        commit({ zones: [...storeRef.current.zones.filter((z) => z.id !== zone.id), zone] });
        return null;
      },
      addCount: async (zoneId, count) => {
        if (!Number.isInteger(count) || count < 0) return "Enter a whole number of people";
        const reading: CrowdReading = {
          id: newUuid(),
          zoneId,
          count,
          at: new Date().toISOString(),
          // A count typed into a demo zone is part of the demo and goes with it.
          source: storeRef.current.zones.find((z) => z.id === zoneId)?.demo ? "demo" : "manual",
        };
        const target = reading.source === "demo" ? null : db;
        const refused = target && (await target.insert("crowd_readings", readingToRow(reading)));
        if (refused) return refused;
        const others = storeRef.current.readings.filter((r) => r.id !== reading.id);
        commit({ readings: [reading, ...others].slice(0, MAX_READINGS) });
        return null;
      },
      addVisitor: async (input, extra) => {
        const all = storeRef.current.visitors;
        const result = registerVisitor(input, all, newUuid(), new Date(), extra);
        if (!result.ok) return result.error;
        const visitor: VisitorRecord = isDemoSite({ id: result.visitor.facilityId })
          ? { ...result.visitor, demo: true }
          : { ...result.visitor, version: 1 };
        const target = visitor.demo ? null : db;
        const refused = target && (await target.insert("visitors", visitorToRow(visitor)));
        if (refused) return refused;
        const others = storeRef.current.visitors.filter((v) => v.id !== visitor.id);
        commit({ visitors: [visitor, ...others] });
        return null;
      },
      changeVisitor: async (id, change) => {
        const { visitors } = storeRef.current;
        const visitor = visitors.find((v) => v.id === id);
        if (!visitor) return "This visitor no longer exists";
        const result = change(visitor);
        if (!result.ok) return result.error;
        let saved = result.visitor;
        const target = visitor.demo ? null : db;
        if (target) {
          const update = await target.updateVisitor(visitor, saved);
          if ("error" in update) {
            void reload();
            return update.error;
          }
          saved = update.visitor;
        }
        commit({ visitors: storeRef.current.visitors.map((v) => (v.id === id ? saved : v)) });
        return null;
      },
      removeZone: async (id) => {
        const demo = storeRef.current.zones.find((z) => z.id === id)?.demo;
        const target = demo ? null : db;
        const refused = target && (await target.remove("crowd_zones", id));
        if (refused) return refused;
        commit({
          zones: storeRef.current.zones.filter((z) => z.id !== id),
          readings: storeRef.current.readings.filter((r) => r.zoneId !== id),
        });
        return null;
      },
      removeVisitor: async (id) => {
        const demo = storeRef.current.visitors.find((v) => v.id === id)?.demo;
        const target = demo ? null : db;
        const refused = target && (await target.remove("visitors", id));
        if (refused) return refused;
        commit({ visitors: storeRef.current.visitors.filter((v) => v.id !== id) });
        return null;
      },
      loadDemoData: (facilityIds) => {
        const kept = withoutDemo(storeRef.current);
        const crowd = demoCrowd(facilityIds);
        commit({
          zones: [...kept.zones, ...crowd.zones],
          readings: [...kept.readings, ...crowd.readings],
          visitors: [...kept.visitors, ...(seesVisitors ? demoVisitors(facilityIds) : [])],
        });
      },
      clearDemoData: () => commit(withoutDemo(storeRef.current)),
    }),
    [store, commit, db, loadError, reload, seesVisitors],
  );

  return <SiteOpsContext.Provider value={value}>{children}</SiteOpsContext.Provider>;
}

export function useSiteOps() {
  const context = useContext(SiteOpsContext);
  if (!context) throw new Error("useSiteOps must be used within SiteOpsProvider");
  return context;
}
