import { useEffect } from "react";

import type { RecordsDb } from "./records-db";

/** Loads now, when another computer changes a record, and when the user returns to this window. */
export function useSharedRefresh(
  db: RecordsDb | null,
  tables: readonly string[],
  reload: () => Promise<void>,
) {
  useEffect(() => {
    if (!db) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void reload(), 300);
    };
    void reload();
    const stop = db.watch(tables, soon);
    window.addEventListener("focus", soon);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", soon);
      stop();
    };
  }, [db, tables, reload]);
}
