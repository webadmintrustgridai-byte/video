import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppsScriptClient, readSavedAppsScriptConfig } from "@/lib/anpr/apps-script-client";
import { explainSheetError, useAuth } from "@/lib/anpr/auth-context";
import { ROLE_DEFINITIONS, STAFF_ROLES, type AppRole, type StaffRole } from "@/lib/anpr/auth-types";
import { isDemoSite } from "@/lib/anpr/demo-sites";
import { useFacilities } from "@/lib/anpr/facility-context";
import type { StaffRow } from "@/lib/anpr/sheet-session";

import { opsPanel, opsSelect } from "./ops-ui";

type StaffAnswer = { staff: StaffRow; code: string | null };

const ROLE_HELP: Record<StaffRole, string> = {
  admin: "Everything: locations, cameras, settings and staff.",
  security_supervisor: "Incidents, watchlist, vehicle list, reports and gate control.",
  security_operator:
    "Watch cameras, check number plates, look up vehicles, check visitors in and out.",
};
const ROLES = STAFF_ROLES;

const STATUS: Record<StaffRow["status"], string> = {
  active: "Switched on",
  off: "Switched off",
  waiting: "Waiting for your approval",
};

function RoleOptions() {
  return ROLES.map((role) => (
    <option key={role} value={role}>
      {ROLE_DEFINITIONS[role].title}
    </option>
  ));
}

/** Staff kept in the STAFF tab of the Google Sheet. Every change is checked again by the script. */
export function SheetStaffPanel() {
  const { provider, currentUser, hasRole } = useAuth();
  const { facilities } = useFacilities();
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [given, setGiven] = useState<{ name: string; email: string; code: string } | null>(null);
  const allowed = provider === "sheets" && hasRole("admin");
  const sites = facilities.filter((f) => !isDemoSite(f));

  const ask = useCallback(<T,>(action: string, body: Record<string, unknown> = {}) => {
    const { webAppUrl } = readSavedAppsScriptConfig();
    return new AppsScriptClient({ webAppUrl, apiKey: "" }, undefined, 30_000).records<T>(
      action,
      body,
    );
  }, []);

  const load = useCallback(async () => {
    try {
      setStaff((await ask<StaffRow[]>("listStaff")).data ?? []);
      setError(null);
    } catch (e) {
      setError(explainSheetError(e));
    }
  }, [ask]);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  if (!allowed) {
    return (
      <section className={opsPanel}>
        <h2 className="font-semibold">Staff sign-in is off</h2>
        <p className="mt-1 text-sm">
          Everyone who opens this app is the administrator. To give each person their own account:
        </p>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm">
          <li>Paste the newest Code.gs into the Apps Script of your Google Sheet and deploy it.</li>
          <li>In Apps Script, choose createAdminCode and press Run. Copy the one-time code.</li>
          <li>
            Connect the sheet under Google Sheets & Video, then press Sign in at the top of the app.
          </li>
        </ol>
      </section>
    );
  }

  const save = async (action: string, body: Record<string, unknown>) => {
    setBusy(true);
    let done = false;
    try {
      const { data } = await ask<StaffAnswer>(action, body);
      if (data?.code) {
        setGiven({ name: data.staff.full_name, email: data.staff.email, code: data.code });
      }
      done = true;
    } catch (e) {
      toast.error(explainSheetError(e));
    }
    // Read back what was really saved, including after a refusal.
    await load();
    setBusy(false);
    return done;
  };

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (await save("addStaff", { staff: values })) form.reset();
  }

  const waiting = staff?.filter((p) => p.status === "waiting").length ?? 0;

  return (
    <div className="space-y-5">
      {given && (
        <div role="status" className="rounded-lg border border-primary/50 bg-primary/5 p-4 text-sm">
          <p className="font-semibold">One-time code for {given.name}</p>
          <p className="my-2 select-all font-mono text-xl tracking-wider">{given.code}</p>
          <p>
            Give it to them yourself. They open Admin login, enter {given.email}, and type this code
            as the password. Then they choose their own password. It works once, for 7 days, and is
            not shown again.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-3"
            onClick={() => setGiven(null)}
          >
            I have noted it
          </Button>
        </div>
      )}

      <section aria-labelledby="add-staff" className={opsPanel}>
        <h2 id="add-staff" className="font-semibold">
          Add a person
        </h2>
        <form onSubmit={(e) => void handleAdd(e)} className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="staff-name">Name</Label>
            <Input id="staff-name" name="full_name" required minLength={2} maxLength={100} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="staff-email">Email</Label>
            <Input id="staff-email" name="email" type="email" required maxLength={200} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="staff-role">Role</Label>
            <select
              id="staff-role"
              name="role"
              className={`${opsSelect} w-full`}
              defaultValue="security_operator"
            >
              <RoleOptions />
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="staff-badge">Badge number (optional)</Label>
            <Input id="staff-badge" name="badge_number" maxLength={100} />
          </div>
          <Button type="submit" disabled={busy} className="sm:w-fit">
            {busy ? "Saving…" : "Add person"}
          </Button>
        </form>
        <dl className="mt-4 space-y-1 text-sm">
          {ROLES.map((role) => (
            <div key={role}>
              <dt className="inline font-medium">{ROLE_DEFINITIONS[role].title}: </dt>
              <dd className="inline text-muted-foreground">{ROLE_HELP[role]}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="staff-list" className={opsPanel}>
        <h2 id="staff-list" className="font-semibold">
          Staff{waiting > 0 && ` (${waiting} waiting for approval)`}
        </h2>
        {error && (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            <span className="text-destructive">{error}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        )}
        {!staff && !error && <p className="mt-3 text-sm">Loading staff…</p>}
        <ul className="mt-1 divide-y divide-border">
          {[...(staff ?? [])]
            .sort((a, b) => Number(b.status === "waiting") - Number(a.status === "waiting"))
            .map((person) => {
              const self = person.id === currentUser?.id;
              const on = person.status === "active";
              const change = (changes: Partial<StaffRow>) =>
                void save("updateStaff", { id: person.id, changes });
              return (
                <li key={person.id} className="space-y-3 py-4">
                  <div>
                    <p className="font-medium">
                      {person.full_name}
                      {self && " (you)"}
                    </p>
                    <p className="break-words text-sm text-muted-foreground">
                      {person.email} · {STATUS[person.status]}
                      {on && !person.has_password && " · has not signed in with the code yet"}
                    </p>
                  </div>
                  {!self && (
                    <div className="flex flex-wrap gap-2">
                      <select
                        aria-label={`Role for ${person.full_name}`}
                        className={`${opsSelect} w-full sm:w-52`}
                        value={person.role}
                        disabled={busy}
                        onChange={(e) => change({ role: e.target.value as AppRole })}
                      >
                        <RoleOptions />
                      </select>
                      <Button
                        type="button"
                        variant={on ? "outline" : "default"}
                        disabled={busy}
                        aria-label={`${on ? "Switch off" : "Approve"} ${person.full_name}`}
                        onClick={() => change({ status: on ? "off" : "active" })}
                      >
                        {on ? "Switch off" : person.status === "waiting" ? "Approve" : "Switch on"}
                      </Button>
                      {on && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          aria-label={`New code for ${person.full_name}`}
                          onClick={() => void save("newStaffCode", { id: person.id })}
                        >
                          New code
                        </Button>
                      )}
                      {person.status === "waiting" && (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => change({ status: "off" })}
                        >
                          Refuse
                        </Button>
                      )}
                    </div>
                  )}
                  {person.role === "admin" ? (
                    <p className="text-sm text-muted-foreground">
                      Administrators see every location.
                    </p>
                  ) : (
                    <fieldset disabled={busy} className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                      <legend className="mb-1 font-medium">Locations they can use</legend>
                      {sites.length === 0 && (
                        <p className="text-muted-foreground">
                          Add your own location first. Demo locations are not shared.
                        </p>
                      )}
                      {sites.map((site) => (
                        <label key={site.id} className="flex items-center gap-2 py-1">
                          <input
                            type="checkbox"
                            className="size-4 accent-primary"
                            checked={person.location_ids.includes(site.id)}
                            onChange={(e) =>
                              change({
                                location_ids: e.target.checked
                                  ? [...person.location_ids, site.id]
                                  : person.location_ids.filter((id) => id !== site.id),
                              })
                            }
                          />
                          {site.name}
                        </label>
                      ))}
                    </fieldset>
                  )}
                </li>
              );
            })}
        </ul>
      </section>
    </div>
  );
}
