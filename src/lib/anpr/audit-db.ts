import type { Row } from "./shared-store";
import type { SecurityAuditLog } from "./registry-types";
import { getSupabaseClient } from "./supabase-client";

// The database fills in who did it and when, and chains the records (migration 005).

const WAITING_KEY = "gatewatch_audit_waiting_v1";
const ADDED = "gatewatch-audit-added";

export interface AuditEntry {
  operator_id: string;
  operator_name: string;
  action: string;
  target_type: string;
  target_id: string;
  summary: string;
  details: Record<string, unknown>;
}

const waiting = (): AuditEntry[] => {
  try {
    return JSON.parse(window.localStorage.getItem(WAITING_KEY) ?? "[]") as AuditEntry[];
  } catch {
    return [];
  }
};
const keep = (entries: AuditEntry[]) => {
  try {
    if (entries.length) window.localStorage.setItem(WAITING_KEY, JSON.stringify(entries));
    else window.localStorage.removeItem(WAITING_KEY);
  } catch {
    // Storage is full.
  }
};

/** Photos are saved with the record itself, so the log leaves them out. */
const withoutPhotos = (details: unknown) =>
  JSON.parse(
    JSON.stringify(details ?? {}, (_key, v: unknown) =>
      typeof v === "string" && v.startsWith("data:") ? "(photo)" : v,
    ),
  ) as Record<string, unknown>;

let sending: Promise<void> = Promise.resolve();

/** Adds to the shared audit log. Without a connection it is kept and sent with the next one. */
export function writeAudit(entry: AuditEntry): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return Promise.resolve();
  keep([...waiting(), { ...entry, details: withoutPhotos(entry.details) }]);
  sending = sending.then(async () => {
    const entries = waiting();
    if (entries.length === 0) return;
    const { error } = await client.from("security_audit_logs").insert(entries);
    // A refusal (for example a customer account) will not change by trying again.
    if (error && !/^(42501|22|23)/.test(error.code ?? "")) return;
    keep(waiting().slice(entries.length));
    if (!error) window.dispatchEvent(new Event(ADDED));
  });
  return sending;
}

export function onAuditAdded(listener: () => void) {
  window.addEventListener(ADDED, listener);
  return () => window.removeEventListener(ADDED, listener);
}

/** The newest records. Empty for people who may not read the log. */
export async function loadAudit(limit = 500): Promise<SecurityAuditLog[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  const { data, error } = await client
    .from("security_audit_logs")
    .select("*")
    .order("seq", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data as Row[]).map((r) => ({
    id: String(r["id"]),
    timestamp: String(r["timestamp"]),
    operatorId: String(r["operator_id"]),
    operatorName: String(r["operator_name"]),
    action: String(r["action"]) as SecurityAuditLog["action"],
    targetType: String(r["target_type"]) as SecurityAuditLog["targetType"],
    targetId: String(r["target_id"]),
    summary: String(r["summary"]),
    details: { ...(r["details"] as Row | null), recordHash: r["record_hash"] },
  }));
}
