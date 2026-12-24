import { useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppsScriptClient } from "@/lib/anpr/apps-script-client";
import type { Row } from "@/lib/anpr/shared-store";
import { sheetError } from "@/lib/anpr/sheet-error";

import { AppBrand } from "./app-brand";
import { opsPanel } from "./ops-ui";

const ANSWERED: Record<string, string> = {
  approved: "You approved this visit. The visitor can come in at the gate.",
  refused: "This visit was rejected. The visitor will not be let in.",
  closed: "This visit is already over or was closed.",
};

/** Opened from the email to the person being visited. They approve or reject one visit. */
export function HostPage({ sheetUrl, code }: { sheetUrl: string; code: string }) {
  const client = useMemo(
    () => new AppsScriptClient({ webAppUrl: sheetUrl, apiKey: "" }),
    [sheetUrl],
  );
  const [visit, setVisit] = useState<Row | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRejecting, setIsRejecting] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const ask = useCallback(
    async (action: string, body: Record<string, unknown> = {}) => {
      setIsSending(true);
      try {
        setVisit((await client.records<Row>(action, { ...body, code })).data ?? null);
        setError(null);
      } catch (e) {
        setError(sheetError(e, "The page could not connect. Try again"));
      }
      setIsSending(false);
    },
    [client, code],
  );
  useEffect(() => void ask("hostVisit"), [ask]);

  const text = (key: string) => String(visit?.[key] ?? "");
  const status = text("status");
  const rows = [
    ["Type", text("visitor_type")],
    ["Company", text("company")],
    ["Purpose", text("purpose")],
    [
      "When",
      text("visit_at") &&
        new Date(text("visit_at")).toLocaleString("en-IN", {
          dateStyle: "medium",
          timeStyle: "short",
        }),
    ],
    ["Where", text("site")],
    ["Vehicle", text("vehicle_number") || "No vehicle"],
    ["Meeting", text("host")],
  ].filter(([, value]) => value);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card px-4 py-3">
        <div className="mx-auto max-w-lg">
          <AppBrand app="visitor" />
        </div>
      </header>
      <main className="mx-auto max-w-lg space-y-5 px-4 py-6">
        {error && (
          <p role="alert" className={opsPanel}>
            {error}
          </p>
        )}
        {!visit && !error && <p role="status">Opening the visit…</p>}
        {visit && (
          <>
            <div>
              <h1 className="text-2xl font-semibold">{text("name")}</h1>
              <p className="text-muted-foreground">wants to visit you</p>
            </div>
            <dl className={`${opsPanel} grid grid-cols-[6rem_1fr] gap-y-2`}>
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="break-words font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {status !== "waiting" ? (
              <p role="status" className={opsPanel}>
                {ANSWERED[status]}
              </p>
            ) : isRejecting ? (
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const note = String(new FormData(event.currentTarget).get("note") ?? "");
                  void ask("hostDecision", { approve: false, note });
                }}
              >
                <Label htmlFor="host-note">Reason (the visitor can read this)</Label>
                <Input id="host-note" name="note" required maxLength={200} className="h-11" />
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12"
                    onClick={() => setIsRejecting(false)}
                  >
                    Back
                  </Button>
                  <Button type="submit" variant="destructive" className="h-12" disabled={isSending}>
                    Reject visit
                  </Button>
                </div>
              </form>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  className="h-12 text-base"
                  disabled={isSending}
                  onClick={() => void ask("hostDecision", { approve: true })}
                >
                  Approve
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 text-base"
                  onClick={() => setIsRejecting(true)}
                >
                  Reject
                </Button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
