import type { SupabaseClient } from "@supabase/supabase-js";

import { explainError, type Row } from "./shared-store";
import { newUuid } from "./uuid";

// Rows and rules are defined in docs/database/migrations/006_shared_app_records.sql and 007.

export type SharedName =
  | "access_events"
  | "alerts"
  | "ambulance_trips"
  | "anomaly_rules"
  | "appointments"
  | "blacklist"
  | "cameras"
  | "captures"
  | "companies"
  | "contractors"
  | "detections"
  | "devices"
  | "employees"
  | "escalations"
  | "evidence"
  | "gates"
  | "handovers"
  | "incident_cases"
  | "incident_overrides"
  | "incidents"
  | "meal_plans"
  | "mismatch_alerts"
  | "organizations"
  | "parking_sessions"
  | "parking_slots"
  | "policies"
  | "roll_calls"
  | "safety_permits"
  | "security_checks"
  | "sensor_events"
  | "sent_alerts"
  | "sensors"
  | "vehicle_associations"
  | "vehicle_meta"
  | "vehicle_permissions"
  | "vehicle_tags"
  | "vehicles"
  | "visits";

export interface SharedRow {
  id: string;
  data: Row;
  version: number;
}

export type SaveResult =
  | { version: number }
  /** The database said no. Trying again will not help. */
  | { refused: string; noPermission: boolean }
  /** Not reached. The change is kept and sent later. */
  | { offline: string };

/** What a list needs from the database. */
export interface SharedDb {
  /** Newest first. Throws when it cannot be read. */
  load: (name: SharedName, limit: number) => Promise<SharedRow[]>;
  save: (name: SharedName, id: string, data: Row, version: number) => Promise<SaveResult>;
  remove: (name: SharedName, id: string) => Promise<SaveResult>;
  watch: (
    name: SharedName,
    on: { row: (row: SharedRow) => void; gone: (id: string) => void; again: () => void },
  ) => () => void;
  /** Uploads photos held inside a record and returns it with their addresses. Throws when offline. */
  putFiles: (data: Row) => Promise<Row>;
  /** Replaces stored addresses with links that open for a limited time. */
  linkFiles: (rows: SharedRow[]) => Promise<SharedRow[]>;
}

/** The same text for the same content, whatever order the fields are in. */
export function stableText(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

const SIGNED = /https?:\/\/[^"\s]+?\/storage\/v1\/object\/sign\/([^"?\s]+)\?[^"\s]*/g;
const STORED = /"storage:([^"/]+)\/([^"]+)"/g;
const INLINE = /"(data:image\/[^"]+)"/g;

/** Links expire, so what is saved is the file's place, not the link. */
export const withoutLinks = (text: string) =>
  text.replace(SIGNED, (_link, place: string) => `storage:${decodeURI(place)}`);

// ---------------------------------------------------------------------------------------------
// Changes that have not reached the database yet. They survive closing the page.
// ---------------------------------------------------------------------------------------------

const UNSENT_KEY = "gatewatch_unsent_v1";

interface Unsent {
  user: string;
  name: SharedName;
  id: string;
  /** Null when it was deleted. */
  data: Row | null;
  version: number;
}

let unsentMemory: Unsent[] | null = null;
const unsentListeners = new Set<() => void>();

function unsent(): Unsent[] {
  if (unsentMemory) return unsentMemory;
  try {
    unsentMemory = JSON.parse(window.localStorage.getItem(UNSENT_KEY) ?? "[]") as Unsent[];
  } catch {
    unsentMemory = [];
  }
  return unsentMemory;
}

function setUnsent(next: Unsent[]) {
  if (next.length === 0 && unsent().length === 0) return;
  unsentMemory = next;
  try {
    const text = JSON.stringify(next);
    try {
      window.localStorage.setItem(UNSENT_KEY, text);
    } catch {
      // No room: keep the record and drop its photos.
      window.localStorage.setItem(UNSENT_KEY, text.replace(INLINE, '""'));
    }
  } catch {
    // Still kept while this page stays open.
  }
  unsentListeners.forEach((listener) => listener());
}

export const unsentCount = () => (typeof window === "undefined" ? 0 : unsent().length);
export function onUnsentChange(listener: () => void) {
  unsentListeners.add(listener);
  return () => void unsentListeners.delete(listener);
}

// ---------------------------------------------------------------------------------------------

export interface SharedListOptions<T> {
  idOf: (item: T) => string;
  user: string;
  /** Shown until someone saves their own. */
  defaults?: T[];
  /** Fields each screen works out for itself; a change in them is not saved. */
  ignore?: string[];
  /** Things only this browser can open, such as a video picked from its disk. */
  onlyHere?: (item: T) => boolean;
  /** The list keeps only this many, so an item that falls off the end was not deleted. */
  cap?: number;
  limit?: number;
  /** The app makes these by itself, so a refusal is not a message for the person. */
  quiet?: boolean;
  /** For example uploading a recording. Throws when offline. */
  prepare?: (item: T) => Promise<T>;
}

const RETRY_MS = 15_000;

/** Keeps one list on this screen the same as in the shared database. */
export class SharedList<T extends object> {
  private items: T[] = [];
  /** What the database holds, as far as this screen knows. */
  private base = new Map<string, { text: string; version: number }>();
  private texts = new WeakMap<object, string>();
  /** Ids whose own copy lost to the database's. */
  private discard = new Set<string>();
  /** Changes the database refused quietly. */
  private refusedTexts = new Map<string, string>();
  private loaded = false;
  private sending = false;
  private stopped = false;
  private work: Promise<unknown> = Promise.resolve();
  private retry: ReturnType<typeof setTimeout> | undefined;
  private unwatch: () => void;
  private lastProblem = "";

  constructor(
    private db: SharedDb,
    private name: SharedName,
    private options: SharedListOptions<T>,
    private show: (items: T[]) => void,
    private say: (message: string) => void,
    private onLoaded: () => void = () => undefined,
  ) {
    this.unwatch = db.watch(name, {
      row: (row) => void this.queue(async () => this.merge(await db.linkFiles([row]), false)),
      gone: (id) => void this.queue(async () => this.dropped(id)),
      again: () => void this.reload(),
    });
    void this.reload();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    this.unwatch();
  }

  /** One at a time, so answers cannot overtake each other. */
  private queue(step: () => Promise<void>) {
    this.work = this.work
      .then(() => (this.stopped ? undefined : step()))
      .catch((error: unknown) => this.problem(error instanceof Error ? error.message : ""));
    return this.work;
  }

  private problem(message: string) {
    if (this.stopped) return;
    if (message && message !== this.lastProblem) {
      this.lastProblem = message;
      if (!this.options.quiet) this.say(message);
    }
    this.retryLater();
  }

  private retryLater() {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.tryAgain(), RETRY_MS);
  }

  tryAgain() {
    if (this.stopped) return;
    if (this.loaded) void this.send();
    else void this.reload();
  }

  reload() {
    return this.queue(async () => {
      let rows: SharedRow[];
      try {
        rows = await this.db.load(this.name, this.options.limit ?? 5000);
        rows = await this.db.linkFiles(rows);
      } catch (error) {
        // Show what this person has not sent yet, even without a connection.
        if (!this.loaded) this.addUnsent();
        throw error;
      }
      this.lastProblem = "";
      const first = !this.loaded;
      this.loaded = true;
      this.merge(rows, true);
      if (first) {
        this.addUnsent();
        this.onLoaded();
      }
      void this.send();
    });
  }

  /** The text used to see whether something changed. */
  private textOf(item: T): string {
    let text = this.texts.get(item);
    if (text === undefined) {
      const { ignore = [] } = this.options;
      const kept = ignore.length
        ? Object.fromEntries(Object.entries(item).filter(([key]) => !ignore.includes(key)))
        : item;
      text = withoutLinks(stableText(kept));
      this.texts.set(item, text);
    }
    return text;
  }

  private mine() {
    return unsent().filter((u) => u.name === this.name && u.user === this.options.user);
  }

  private setMine(id: string, entry: Unsent | null) {
    const same = (u: Unsent) => u.name === this.name && u.user === this.options.user && u.id === id;
    if (!entry && !unsent().some(same)) return;
    setUnsent([...unsent().filter((u) => !same(u)), ...(entry ? [entry] : [])]);
  }

  private addUnsent() {
    const waiting = this.mine();
    if (waiting.length === 0) return;
    const items = new Map(this.items.map((item) => [this.options.idOf(item), item]));
    const added: T[] = [];
    for (const { id, data, version } of waiting) {
      // The version it was changed from, so a newer change by someone else is noticed.
      if (version > 0 || this.base.has(id)) this.base.set(id, { text: "", version });
      if (!data) items.delete(id);
      else if (items.has(id)) items.set(id, data as T);
      else added.push(data as T);
    }
    this.replace([...added, ...items.values()]);
  }

  private replace(items: T[]) {
    this.items = items;
    this.show(items);
  }

  private dropped(id: string) {
    const item = this.items.find((i) => this.options.idOf(i) === id);
    this.base.delete(id);
    this.setMine(id, null);
    if (item) this.replace(this.items.filter((i) => i !== item));
  }

  private merge(rows: SharedRow[], complete: boolean) {
    const { idOf, defaults = [], ignore = [] } = this.options;
    const fromDb = new Map(rows.map((r) => [r.id, r]));
    const seen = new Set<string>();
    const next: T[] = [];

    for (const item of this.items) {
      const id = idOf(item);
      if (seen.has(id)) continue;
      seen.add(id);
      const row = fromDb.get(id);
      const known = this.base.get(id);
      const text = this.textOf(item);
      const theirs = row ? (row.data as T) : null;
      const theirText = theirs ? this.textOf(theirs) : null;

      if (theirText === text) {
        this.base.set(id, { text, version: row!.version });
        // It arrived, even if the answer that said so was lost.
        this.setMine(id, null);
        // A new link for the same photo.
        next.push(
          theirs && JSON.stringify(theirs).includes("/object/sign/") ? keep(theirs, item) : item,
        );
        this.discard.delete(id);
        continue;
      }
      const edited = !this.discard.has(id) && (known ? known.text !== text : !theirs);
      if (edited) {
        next.push(item);
        continue;
      }
      this.discard.delete(id);
      if (theirs) {
        if (known && row!.version < known.version) {
          next.push(item);
          continue;
        }
        this.base.set(id, { text: theirText!, version: row!.version });
        next.push(keep(theirs, item));
      } else if (!complete || known?.version === 0) {
        next.push(item);
      } else {
        this.base.delete(id);
      }
    }

    const added: T[] = [];
    for (const row of rows) {
      if (seen.has(row.id)) continue;
      // Deleted here and not sent yet, or no longer kept on this screen.
      if (this.base.has(row.id) && !this.discard.delete(row.id)) continue;
      const item = row.data as T;
      this.base.set(row.id, { text: this.textOf(item), version: row.version });
      seen.add(row.id);
      added.push(item);
    }
    if (complete) {
      for (const item of defaults) {
        const id = idOf(item);
        if (seen.has(id) || this.base.has(id)) continue;
        this.base.set(id, { text: this.textOf(item), version: 0 });
        added.push(item);
      }
    }
    const { cap } = this.options;
    const all = [...added, ...next];
    this.replace(cap ? all.slice(0, cap) : all);

    function keep(theirs: T, ours: T): T {
      if (ignore.length === 0) return theirs;
      const own = Object.entries(ours).filter(([key]) => ignore.includes(key));
      return { ...theirs, ...Object.fromEntries(own) };
    }
  }

  /** The person or the app changed the list on this screen. */
  changed(items: T[]) {
    if (items === this.items) return;
    this.items = items;
    if (this.loaded) void this.send();
  }

  private nextChange(): { id: string; item: T | null } | null {
    const { idOf, cap } = this.options;
    const here = new Set<string>();
    for (const item of this.items) {
      const id = idOf(item);
      here.add(id);
      const text = this.textOf(item);
      if (this.options.onlyHere?.(item)) continue;
      if (this.base.get(id)?.text !== text && this.refusedTexts.get(id) !== text) {
        return { id, item };
      }
    }
    const gone = [...this.base.keys()].filter((id) => !here.has(id));
    // Clearing a busy list only clears this screen. Removing one item removes it for everyone.
    if (cap && (this.items.length >= cap || gone.length > 1)) {
      gone.forEach((id) => this.base.delete(id));
      return null;
    }
    return gone[0] === undefined ? null : { id: gone[0], item: null };
  }

  private async send() {
    if (this.sending || this.stopped) return;
    this.sending = true;
    try {
      for (let change = this.nextChange(); change; change = this.nextChange()) {
        if (!(await this.sendOne(change.id, change.item)) || this.stopped) return;
      }
    } finally {
      this.sending = false;
    }
  }

  /** False when there is no connection. */
  private async sendOne(id: string, item: T | null): Promise<boolean> {
    const version = this.base.get(id)?.version ?? 0;
    let result: SaveResult;
    let sent = item;
    if (item === null) {
      result = version === 0 ? { version: 0 } : await this.db.remove(this.name, id);
    } else {
      try {
        if (this.options.prepare) sent = await this.options.prepare(item);
        const plain = JSON.parse(withoutLinks(JSON.stringify(sent))) as Row;
        const data = await this.db.putFiles(plain);
        if (data !== plain) sent = data as T;
        result = await this.db.save(this.name, id, data, version);
      } catch (error) {
        result = { offline: error instanceof Error ? error.message : "" };
      }
    }
    if (this.stopped) return false;

    if ("offline" in result) {
      const data = item && (JSON.parse(withoutLinks(JSON.stringify(item))) as Row);
      this.setMine(id, { user: this.options.user, name: this.name, id, data, version });
      this.problem(result.offline);
      return false;
    }
    this.setMine(id, null);

    if ("refused" in result) {
      if (this.options.quiet && result.noPermission && item) {
        this.refusedTexts.set(id, this.textOf(item));
        return true;
      }
      const before = item ? this.textOf(item) : null;
      this.discard.add(id);
      const { refused } = result;
      await this.reload();
      const now = this.items.find((i) => this.options.idOf(i) === id);
      if (this.discard.has(id)) {
        this.discard.delete(id);
        this.base.delete(id);
        if (now) this.replace(this.items.filter((i) => i !== now));
      }
      const same = before !== null && now !== undefined && this.textOf(now) === before;
      // A record the app made under a fixed id may already have been saved by another screen.
      if (!same && !this.options.quiet) this.say(refused);
      return true;
    }

    this.lastProblem = "";
    if (item === null) {
      this.base.delete(id);
      return true;
    }
    this.base.set(id, { text: this.textOf(sent!), version: result.version });
    if (sent !== item && this.items.includes(item)) {
      const [shown] = await this.db
        .linkFiles([{ id, data: sent as Row, version: result.version }])
        .catch(() => [{ data: sent as Row }]);
      this.replace(this.items.map((i) => (i === item ? (shown!.data as T) : i)));
    }
    return true;
  }
}

// ---------------------------------------------------------------------------------------------
// Supabase
// ---------------------------------------------------------------------------------------------

const LINK_SECONDS = 8 * 60 * 60;
const REFUSED = /^(P0001|42501|22|23)/;

export function supabaseShared(client: SupabaseClient): SharedDb {
  const uploads = new Map<string, Promise<string>>();
  const listeners = new Map<SharedName, Set<Parameters<SharedDb["watch"]>[1]>>();
  let stopWatching: (() => void) | null = null;

  const outcome = (
    error: { code?: string; message: string } | null,
    version: number,
  ): SaveResult => {
    if (!error) return { version };
    const message = explainError(error);
    return REFUSED.test(error.code ?? "")
      ? { refused: message, noPermission: /permission/.test(message) }
      : { offline: message };
  };

  async function upload(dataUrl: string, folder: string): Promise<string> {
    const [head = "", body = ""] = dataUrl.split(",");
    const type = /data:([^;,]+)/.exec(head)?.[1] ?? "image/jpeg";
    const bytes = head.includes(";base64")
      ? Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(body));
    const ending = type.split("/")[1]?.replace(/\W.*/, "") || "jpg";
    const path = `${folder}/${newUuid()}.${ending}`;
    const { error } = await client.storage
      .from("vehicle-snapshots")
      .upload(path, new Blob([bytes], { type }), { contentType: type });
    if (!error) return `storage:vehicle-snapshots/${path}`;
    // Refused: the record matters more than its photo.
    if ("statusCode" in error && /^4/.test(String(error.statusCode))) return "";
    throw new Error("Not saved. Check the connection and try again");
  }

  function startWatching() {
    let joined = false;
    const channel = client
      .channel(`records-${newUuid()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "app_records" }, (event) => {
        const row = (event.eventType === "DELETE" ? event.old : event.new) as Row;
        for (const on of listeners.get(row["collection"] as SharedName) ?? []) {
          if (event.eventType === "DELETE") on.gone(String(row["id"]));
          else if (row["data"]) on.row(row as unknown as SharedRow);
          else on.again();
        }
      })
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // Changes made while the connection was down were missed.
        if (joined) everyone();
        joined = true;
      });
    const everyone = () => listeners.forEach((set) => set.forEach((on) => on.again()));
    window.addEventListener("online", everyone);
    return () => {
      window.removeEventListener("online", everyone);
      void client.removeChannel(channel);
    };
  }

  return {
    async load(name, limit) {
      const rows: SharedRow[] = [];
      while (rows.length < limit) {
        const { data, error } = await client
          .from("app_records")
          .select("id,data,version")
          .eq("collection", name)
          .order("created_at", { ascending: false })
          .order("id")
          .range(rows.length, Math.min(rows.length + 999, limit - 1));
        if (error) throw new Error(explainError(error));
        rows.push(...(data as SharedRow[]));
        if (data.length < 1000) break;
      }
      return rows;
    },
    async save(name, id, data, version) {
      const { data: saved, error } = await client.rpc("save_app_record", {
        kind: name,
        record_id: id,
        record: data,
        expected: version,
      });
      return outcome(error, Number(saved));
    },
    async remove(name, id) {
      const { error } = await client.rpc("delete_app_record", { kind: name, record_id: id });
      return outcome(error, 0);
    },
    watch(name, on) {
      const set = listeners.get(name) ?? new Set();
      listeners.set(name, set.add(on));
      stopWatching ??= startWatching();
      return () => {
        set.delete(on);
        if ([...listeners.values()].some((s) => s.size > 0)) return;
        stopWatching?.();
        stopWatching = null;
      };
    },
    async putFiles(data) {
      const text = JSON.stringify(data);
      const found = [...new Set([...text.matchAll(INLINE)].map((m) => m[1]!))];
      if (found.length === 0) return data;
      const camera = String(data["cameraId"] ?? data["entryCameraId"] ?? "").trim();
      const folder = camera.replace(/[^\w.-]/g, "_") || "no-camera";
      let next = text;
      for (const dataUrl of found) {
        // The same photo is in the detection, the movement and the alert.
        let place = uploads.get(dataUrl);
        if (!place) {
          place = upload(JSON.parse(`"${dataUrl}"`) as string, folder);
          uploads.set(dataUrl, place);
          place.catch(() => uploads.delete(dataUrl));
          if (uploads.size > 40) uploads.delete(uploads.keys().next().value!);
        }
        next = next.replaceAll(dataUrl, await place);
      }
      return JSON.parse(next) as Row;
    },
    async linkFiles(rows) {
      const texts = rows.map((r) => JSON.stringify(r.data));
      const wanted = new Map<string, Set<string>>();
      for (const text of texts) {
        for (const [, bucket, path] of text.matchAll(STORED)) {
          wanted.set(bucket!, (wanted.get(bucket!) ?? new Set()).add(path!));
        }
      }
      if (wanted.size === 0) return rows;
      const links = new Map<string, string>();
      for (const [bucket, paths] of wanted) {
        const all = [...paths];
        for (let from = 0; from < all.length; from += 500) {
          const { data } = await client.storage
            .from(bucket)
            .createSignedUrls(all.slice(from, from + 500), LINK_SECONDS);
          for (const file of data ?? []) {
            if (file.path && file.signedUrl) links.set(`${bucket}/${file.path}`, file.signedUrl);
          }
        }
      }
      return rows.map((row, i) => ({
        ...row,
        data: JSON.parse(
          texts[i]!.replace(STORED, (same, bucket: string, path: string) => {
            const link = links.get(`${bucket}/${path}`);
            return link ? JSON.stringify(link) : same;
          }),
        ) as Row,
      }));
    },
  };
}
