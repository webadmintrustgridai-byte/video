import { useCallback, useEffect, useState } from "react";

import type { SentAlert } from "../connect-server";
import { INTEGRATION_URL } from "./app-links";
import { getSupabaseClient } from "./supabase-client";
import { BY_ID, isShared, useKept } from "./use-shared-list";

export type { SentAlert };

export interface ConnectStatus {
  jira: { project: string; url: string } | null;
  email: { from: string } | null;
}

/** Asks the server part of the Integration app. It holds the keys; this side never sees them. */
export async function askConnect<T>(body: object): Promise<T> {
  const session = await getSupabaseClient()?.auth.getSession();
  const token = session?.data.session?.access_token;
  if (!token) throw new Error("Sign in with the shared database first");
  const isHere =
    location.origin === new URL(INTEGRATION_URL).origin || location.hostname === "localhost";
  const answer = await fetch(`${isHere ? "/" : INTEGRATION_URL}api/connect`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error("No connection just now");
  });
  const data = (await answer.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!answer.ok || !data) throw new Error(data?.error ?? "This works only in the online app");
  return data;
}

/** What is connected on the server. Null while asking, or when it cannot be known. */
export function useConnectStatus() {
  const [status, setStatus] = useState<ConnectStatus | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (!isShared()) {
      setProblem("Sign in with the shared database first");
      return;
    }
    try {
      setStatus(await askConnect<ConnectStatus>({ action: "status" }));
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Not known");
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);
  return { status, problem, refresh };
}

const NONE = () => [];
/** Alerts that were sent to Jira and by email. The server writes them; this only reads. */
export function useSentAlerts() {
  const [sent, , loaded] = useKept<SentAlert>(
    "sent_alerts",
    "gatewatch_sent_alerts_v1",
    NONE,
    BY_ID,
  );
  return { sent, loaded };
}
