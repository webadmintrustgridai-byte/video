import type { AppRole } from "./auth-types";

const SESSION_KEY = "gatewatch_sheet_session_v1";

export interface StaffRow {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  status: "waiting" | "active" | "off";
  badge_number: string;
  department: string;
  location_ids: string[];
  has_password: boolean;
  last_sign_in_at: string | null;
  created_at: string | null;
}

export interface SheetSession {
  url: string;
  session: string;
  until: number;
  staff: StaffRow;
}

const ended = new Set<() => void>();

/** Who is signed in to this Google Sheet in this browser, until the session runs out. */
export function readSheetSession(url: string): SheetSession | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null") as SheetSession | null;
    return saved && saved.url === url && saved.until > Date.now() ? saved : null;
  } catch {
    return null;
  }
}

export function saveSheetSession(session: SheetSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSheetSession() {
  localStorage.removeItem(SESSION_KEY);
  ended.forEach((listener) => listener());
}

export function onSheetSessionEnd(listener: () => void): () => void {
  ended.add(listener);
  return () => void ended.delete(listener);
}

/** Call with every refusal from the script: a session that is no longer valid signs the person out. */
export function noteSheetRefusal(message: string | undefined) {
  if (message === "Sign in again") clearSheetSession();
}
