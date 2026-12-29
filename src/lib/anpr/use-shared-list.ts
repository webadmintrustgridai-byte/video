import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from "react";
import { toast } from "sonner";

import { AuthContext } from "./auth-context";
import {
  onUnsentChange,
  SharedList,
  supabaseShared,
  unsentCount,
  type SharedDb,
  type SharedListOptions,
  type SharedName,
} from "./shared-list";
import { getSupabaseClient } from "./supabase-client";

let testDb: SharedDb | null = null;
/** For tests: a stand-in for the shared database. */
export const useThisDbForTests = (db: SharedDb | null) => void (testDb = db);

const dbs = new WeakMap<object, SharedDb>();
export function getSharedDb(): SharedDb | null {
  if (testDb) return testDb;
  const client = getSupabaseClient();
  if (!client) return null;
  const db = dbs.get(client) ?? supabaseShared(client);
  dbs.set(client, db);
  return db;
}

/** Whether records are shared through Supabase. If not, each browser keeps its own. */
export const isShared = () => getSharedDb() !== null;

type Options<T> = Omit<SharedListOptions<T>, "user">;

/** Keeps a list that a store already has the same as in the shared database. */
export function useSharedList<T extends object>(
  name: SharedName,
  items: T[],
  setItems: (items: T[]) => void,
  options: Options<T>,
): { loaded: boolean } {
  const db = getSharedDb();
  const user = useContext(AuthContext)?.currentUser?.id ?? "";
  const list = useRef<SharedList<T> | null>(null);
  const latest = useRef({ items, setItems, options });
  latest.current = { items, setItems, options };
  const [loaded, setLoaded] = useState(db === null);
  // How often the database changed this list, and how much of that the screen has drawn.
  const arrived = useRef(0);
  const [drawn, setDrawn] = useState(0);

  useEffect(() => {
    if (!db) return;
    const own = new SharedList<T>(
      db,
      name,
      { ...latest.current.options, user },
      (next) => {
        arrived.current += 1;
        setDrawn(arrived.current);
        latest.current.setItems(next);
      },
      (message) => toast.error(message),
      () => setLoaded(true),
    );
    list.current = own;
    const again = () => own.tryAgain();
    window.addEventListener("online", again);
    return () => {
      window.removeEventListener("online", again);
      own.stop();
      list.current = null;
    };
  }, [db, name, user]);

  useEffect(() => {
    // A screen drawn before the latest records arrived does not have them yet. That is not a
    // deletion, and its older texts are not changes. It is drawn again in a moment.
    if (drawn === arrived.current) list.current?.changed(items);
  }, [items, drawn]);
  return { loaded };
}

function readKept<T>(key: string): T | null {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** State kept in the shared database, or in this browser when there is none. */
export function useKept<T extends object>(
  name: SharedName,
  key: string,
  seed: () => T[],
  options: Options<T>,
): [items: T[], setItems: Dispatch<SetStateAction<T[]>>, loaded: boolean] {
  const shared = isShared();
  const [items, setItems] = useState<T[]>(() => (shared ? [] : (readKept<T[]>(key) ?? seed())));
  useEffect(() => {
    if (shared) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(items));
    } catch {
      // Storage is full; the copy on this screen keeps working.
    }
  }, [shared, key, items]);
  const { loaded } = useSharedList(name, items, setItems, options);
  return [items, setItems, loaded];
}

/** For records that have their own id. */
export const BY_ID = { idOf: (item: { id: string }) => item.id };

interface Entry<V> {
  id: string;
  value: V;
}

/** The same for records kept by a key, such as a number plate. */
export function useKeptMap<V>(
  name: SharedName,
  key: string,
): [Record<string, V>, Dispatch<SetStateAction<Record<string, V>>>] {
  const shared = isShared();
  const [map, setMap] = useState<Record<string, V>>(() =>
    shared ? {} : (readKept<Record<string, V>>(key) ?? {}),
  );
  useEffect(() => {
    if (shared) return;
    try {
      window.localStorage.setItem(key, JSON.stringify(map));
    } catch {
      // Storage is full; the copy on this screen keeps working.
    }
  }, [shared, key, map]);
  const entries = useMemo(
    () => (shared ? Object.entries(map).map(([id, value]) => ({ id, value })) : []),
    [shared, map],
  );
  const setEntries = useCallback(
    (next: Entry<V>[]) => setMap(Object.fromEntries(next.map((e) => [e.id, e.value]))),
    [],
  );
  useSharedList<Entry<V>>(name, entries, setEntries, BY_ID);
  return [map, setMap];
}

/** How many changes on this computer still have to reach the shared database. */
export const useUnsentCount = () => useSyncExternalStore(onUnsentChange, unsentCount, () => 0);
