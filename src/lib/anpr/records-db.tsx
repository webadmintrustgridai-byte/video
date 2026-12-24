import type { SupabaseClient } from "@supabase/supabase-js";
import { createContext, Fragment, useContext, useMemo, type ReactNode } from "react";

import { AppsScriptClient, isValidAppsScriptUrl } from "./apps-script-client";
import { useCameraPlatform } from "./camera-context";
import { SUPABASE_LINK } from "./registration";
import {
  deleteRow,
  explainError,
  insertRow,
  loadFacilityRows,
  loadSiteOps,
  mapSiteOps,
  rowToVisitor,
  updateFacilityRow,
  updateVisitorRow,
  visitorChanges,
  type Row,
  type SiteOpsRecords,
} from "./shared-store";
import { sheetError } from "./sheet-error";
import { readSheetSession } from "./sheet-session";
import { getSupabaseClient } from "./supabase-client";
import type { AppsScriptConfig } from "./types";
import { newUuid } from "./uuid";
import type { VisitorRecord } from "./visitor-engine";

export type RecordTable =
  "manufacturing_facilities" | "crowd_zones" | "crowd_readings" | "visitors";

/** Where locations, crowd counts and visitors are shared. Messages are null when saved. */
export interface RecordsDb {
  name: string;
  /** These throw when the records cannot be read. */
  loadFacilities: () => Promise<Row[]>;
  loadSiteOps: () => Promise<SiteOpsRecords>;
  insert: (table: RecordTable, row: object) => Promise<string | null>;
  /** Skips records that are already there, so it can be repeated safely. */
  addMissing: (table: RecordTable, rows: object[]) => Promise<string | null>;
  updateFacility: (row: { id: string }) => Promise<string | null>;
  updateVisitor: (
    before: VisitorRecord,
    after: VisitorRecord,
  ) => Promise<{ visitor: VisitorRecord } | { error: string }>;
  remove: (table: RecordTable, id: string) => Promise<string | null>;
  /** Registrations made before coming. A Google Sheet has them only with staff sign-in. */
  gate?: {
    load: () => Promise<{ registrations: Row[]; vehicles: Row[] }>;
    /** Throws with a message for the person when it was refused. */
    send: (action: string, body: Record<string, unknown>) => Promise<unknown>;
    /** Which database the links for visitors belong to. */
    linkAddress: string;
    /** When false, staff send the host the link to answer with. */
    emailsHosts: boolean;
  };
  /** Calls back when another computer may have changed something. Returns how to stop. */
  watch: (tables: readonly string[], onChange: () => void) => () => void;
}

export function supabaseRecords(client: SupabaseClient): RecordsDb {
  const send = async (action: string, body: Record<string, unknown>) => {
    const { data, error } = await client.rpc("gatewatch_staff", { action, body });
    if (error) throw new Error(explainError(error));
    return data as unknown;
  };
  return {
    name: "Supabase",
    gate: {
      load: async () =>
        (await send("listRegistrations", {})) as { registrations: Row[]; vehicles: Row[] },
      send,
      linkAddress: SUPABASE_LINK,
      emailsHosts: false,
    },
    loadFacilities: () => loadFacilityRows(client),
    loadSiteOps: () => loadSiteOps(client),
    insert: (table, row) => insertRow(client, table, row),
    addMissing: async (table, rows) => {
      const { error } = await client
        .from(table)
        .upsert(rows, { onConflict: "id", ignoreDuplicates: true });
      return error ? explainError(error) : null;
    },
    updateFacility: (row) => updateFacilityRow(client, row),
    updateVisitor: (before, after) => updateVisitorRow(client, before, after),
    remove: (table, id) => deleteRow(client, table, id),
    watch: (tables, onChange) => {
      const channel = client.channel(`shared-${newUuid()}`);
      for (const table of tables) {
        channel.on("postgres_changes", { event: "*", schema: "public", table }, onChange);
      }
      channel.subscribe();
      return () => void client.removeChannel(channel);
    },
  };
}

// Google limits how long scripts may run each day, so an open screen asks only now and then.
const SHEET_REFRESH_MS = 5 * 60_000;

/** Google Sheets through `apps-script/Code.gs`, which checks every rule again before saving. */
export function sheetRecords(config: AppsScriptConfig, fetchFn?: typeof fetch): RecordsDb {
  const client = new AppsScriptClient(config, fetchFn, 30_000);
  const attempt = async (action: string, body: Record<string, unknown>) => {
    try {
      await client.records(action, body);
      return null;
    } catch (error) {
      return sheetError(error);
    }
  };
  const list = async (...tables: RecordTable[]) => {
    try {
      const { data } = await client.records<Record<string, Row[]>>("listRecords", { tables });
      return data ?? {};
    } catch (error) {
      throw new Error(sheetError(error));
    }
  };
  const send = async (action: string, body: Record<string, unknown>) => {
    try {
      return (await client.records<unknown>(action, body)).data;
    } catch (error) {
      throw new Error(sheetError(error));
    }
  };
  return {
    name: "Google Sheets",
    ...(readSheetSession(config.webAppUrl)
      ? {
          gate: {
            load: async () =>
              (await send("listRegistrations", {})) as { registrations: Row[]; vehicles: Row[] },
            send,
            linkAddress: config.webAppUrl,
            emailsHosts: true,
          },
        }
      : {}),
    loadFacilities: async () =>
      (await list("manufacturing_facilities"))["manufacturing_facilities"] ?? [],
    loadSiteOps: async () => {
      const data = await list("crowd_zones", "crowd_readings", "visitors");
      return mapSiteOps(
        data["crowd_zones"] ?? [],
        data["crowd_readings"] ?? [],
        data["visitors"] ?? [],
      );
    },
    insert: (table, row) => attempt("addRecords", { table, rows: [row] }),
    addMissing: (table, rows) => attempt("addRecords", { table, rows }),
    updateFacility: (row) =>
      attempt("updateRecord", { table: "manufacturing_facilities", id: row.id, changes: row }),
    updateVisitor: async (before, after) => {
      try {
        const { data } = await client.records<Row>("updateRecord", {
          table: "visitors",
          id: before.id,
          version: before.version ?? 1,
          changes: visitorChanges(before, after),
        });
        return data ? { visitor: rowToVisitor(data) } : { error: "Not saved. Try again" };
      } catch (error) {
        return { error: sheetError(error) };
      }
    },
    remove: (table, id) => attempt("deleteRecord", { table, id }),
    watch: (_tables, onChange) => {
      const timer = setInterval(() => {
        if (document.visibilityState === "visible") onChange();
      }, SHEET_REFRESH_MS);
      return () => clearInterval(timer);
    },
  };
}

const RecordsDbContext = createContext<RecordsDb | null | undefined>(undefined);

/** Supabase when it is set up, else Google Sheets when it has a key, else this browser only. */
export function RecordsDbProvider({ children }: { children: ReactNode }) {
  const { appsScriptConfig } = useCameraPlatform();
  const { webAppUrl, apiKey } = appsScriptConfig;
  const db = useMemo(() => {
    const supabase = getSupabaseClient();
    if (supabase) return supabaseRecords(supabase);
    // Visitor details are personal, so an address without a key or a signed-in person is not enough.
    const allowed = Boolean(apiKey) || readSheetSession(webAppUrl) !== null;
    return allowed && isValidAppsScriptUrl(webAppUrl) ? sheetRecords({ webAppUrl, apiKey }) : null;
  }, [webAppUrl, apiKey]);
  return (
    <RecordsDbContext.Provider value={db}>
      {/* Changing the database starts again with what the new one holds. */}
      <Fragment key={db ? `${db.name} ${webAppUrl} ${apiKey}` : "browser"}>{children}</Fragment>
    </RecordsDbContext.Provider>
  );
}

/** Null while records are kept only in this browser. */
export function useRecordsDb(): RecordsDb | null {
  const provided = useContext(RecordsDbContext);
  const fallback = useMemo(() => {
    const client = provided === undefined ? getSupabaseClient() : null;
    return client ? supabaseRecords(client) : null;
  }, [provided]);
  return provided === undefined ? fallback : provided;
}
