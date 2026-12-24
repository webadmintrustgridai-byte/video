import { AppsScriptClient } from "./apps-script-client";
import { explainError, type DbError, type Row } from "./shared-store";
import { sheetError } from "./sheet-error";
import { SUPABASE_LINK } from "./registration";
import { getEnvSupabaseConfig } from "./supabase-config";

const NO_ANSWER = "The page could not connect. Try again";

/** Sends what a visitor or host does to the database their link belongs to. No sign-in is used. */
export function visitorRequests(address: string) {
  if (address === SUPABASE_LINK) return askSupabase;
  const client = new AppsScriptClient({ webAppUrl: address, apiKey: "" });
  return async (action: string, body: Record<string, unknown>): Promise<Row> => {
    try {
      return (await client.records<Row>(action, body)).data ?? {};
    } catch (error) {
      throw new Error(sheetError(error, NO_ANSWER));
    }
  };
}

async function askSupabase(action: string, body: Record<string, unknown>): Promise<Row> {
  const { url, anonKey } = getEnvSupabaseConfig();
  if (!url || !anonKey) throw new Error("This page is not connected yet. Contact the company");
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(`${url.replace(/\/+$/, "")}/rest/v1/rpc/gatewatch_visitor`, {
      method: "POST",
      headers: { apikey: anonKey, "content-type": "application/json" },
      body: JSON.stringify({ action, body }),
    });
    data = await response.json();
  } catch {
    throw new Error(NO_ANSWER);
  }
  if (!response.ok) throw new Error(explainError(data as DbError));
  const row = data as Row;
  if (row["error"]) throw new Error(String(row["error"]));
  return row;
}
