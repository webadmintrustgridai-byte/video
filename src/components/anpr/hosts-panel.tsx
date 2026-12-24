import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { isDemoSite } from "@/lib/anpr/demo-sites";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useRecordsDb } from "@/lib/anpr/records-db";
import { sheetId } from "@/lib/anpr/registration";

import { opsPanel, opsSelect } from "./ops-ui";

type Host = { id: string; facility_id: string; name: string; email: string };

/** People visitors may meet. Once a location has one, its visitors wait for the host's answer. */
export function HostsPanel() {
  const gate = useRecordsDb()?.gate;
  const { appsScriptConfig } = useCameraPlatform();
  const { facilities } = useFacilities();
  const isAdmin = useAuth().hasPermission("settings:manage");
  const [hosts, setHosts] = useState<Host[]>([]);
  const [error, setError] = useState<string | null>(null);

  const ask = useCallback(
    async (action: string, body: Record<string, unknown> = {}) => {
      if (!gate) return false;
      try {
        setHosts((await gate.send(action, body)) as Host[]);
        setError(null);
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      }
    },
    [gate],
  );
  useEffect(() => void ask("listHosts"), [ask]);

  if (!gate) return null;
  const sites = facilities.filter((f) => !isDemoSite(f));

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const host = Object.fromEntries(new FormData(form));
    const sheet = sheetId(appsScriptConfig.webAppUrl) ?? "";
    if (await ask("addHost", { host, sheet })) {
      toast.success(`${String(host["name"])} added`);
      form.reset();
    }
  }

  return (
    <section aria-label="Hosts" className={opsPanel}>
      <h2 className="text-base font-semibold">Hosts</h2>
      <p className="text-sm text-muted-foreground">
        People visitors come to meet.{" "}
        {gate.emailsHosts
          ? "They get an email to approve or reject each visit."
          : "Each visit waits for their answer. Send them the link from the waiting list below."}{" "}
        A location without hosts does not ask for approval.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <ul className="mt-2 divide-y divide-border">
        {hosts.map((h) => (
          <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className="min-w-0 break-words">
              <span className="font-medium">{h.name}</span>
              <span className="text-muted-foreground">
                {" "}
                · {h.email} · {facilities.find((f) => f.id === h.facility_id)?.name}
              </span>
            </span>
            {isAdmin && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={`Remove ${h.name}`}
                onClick={() => void ask("removeHost", { id: h.id })}
              >
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      {isAdmin && sites.length > 0 && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end"
        >
          <div className="space-y-1">
            <Label htmlFor="host-name">Host name</Label>
            <Input id="host-name" name="name" required maxLength={80} className="h-11" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="host-email">Host email</Label>
            <Input id="host-email" name="email" type="email" required className="h-11" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="host-site">Host location</Label>
            <select id="host-site" name="facility_id" className={`${opsSelect} h-11`}>
              {sites.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" className="h-11">
            Add host
          </Button>
        </form>
      )}
    </section>
  );
}
