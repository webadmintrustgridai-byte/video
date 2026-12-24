import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/anpr/auth-context";
import { ROLE_DEFINITIONS, type AppRole } from "@/lib/anpr/auth-types";
import { isDemoSite } from "@/lib/anpr/demo-sites";
import { useFacilities } from "@/lib/anpr/facility-context";
import {
  loadStaff,
  saveStaffAccess,
  setStaffLocation,
  type StaffRecord,
} from "@/lib/anpr/shared-store";
import { getSupabaseClient } from "@/lib/anpr/supabase-client";

import { opsPanel, opsSelect } from "./ops-ui";

/** Who may sign in, what they may do, and which locations they see. Administrators only. */
export function StaffAccessPanel() {
  const { mode, currentUser, hasRole } = useAuth();
  const { facilities } = useFacilities();
  const [staff, setStaff] = useState<StaffRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const allowed = mode === "shared" && hasRole("admin");
  const sites = facilities.filter((f) => !isDemoSite(f));

  const load = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) return;
    try {
      setStaff(await loadStaff(client));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Staff could not be loaded");
    }
  }, []);

  useEffect(() => {
    if (allowed) void load();
  }, [allowed, load]);

  if (!allowed) return null;

  const save = async (
    run: (client: NonNullable<ReturnType<typeof getSupabaseClient>>) => Promise<string | null>,
  ) => {
    const client = getSupabaseClient();
    if (!client) return;
    setSaving(true);
    const problem = await run(client);
    if (problem) toast.error(problem);
    // Read back what was really saved, including after a refusal.
    await load();
    setSaving(false);
  };

  return (
    <section aria-labelledby="staff-access" className={opsPanel}>
      <h2 id="staff-access" className="font-semibold">
        Staff access
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Invite staff and clients from the Supabase dashboard. They appear here switched off until
        you choose their role and locations. A client signs in to the User app and sees only the
        locations ticked here.
      </p>
      {error && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-destructive">{error}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void load()}>
            Try again
          </Button>
        </div>
      )}
      {!staff && !error && <p className="mt-3 text-sm">Loading staff…</p>}
      <ul className="mt-3 divide-y divide-border">
        {staff?.map((person) => {
          const self = person.id === currentUser?.id;
          return (
            <li key={person.id} className="space-y-3 py-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1 basis-48">
                  <p className="font-medium">
                    {person.fullName}
                    {self && " (you)"}
                  </p>
                  <p className="break-words text-sm text-muted-foreground">
                    {person.email} · {person.isActive ? "Switched on" : "Switched off"}
                  </p>
                </div>
                <select
                  aria-label={`Role for ${person.fullName}`}
                  className={`${opsSelect} sm:w-52`}
                  value={person.role}
                  disabled={saving || self}
                  onChange={(e) => {
                    const role = e.target.value as AppRole;
                    void save((c) => saveStaffAccess(c, person.id, { role }));
                  }}
                >
                  {(Object.keys(ROLE_DEFINITIONS) as AppRole[]).map((role) => (
                    <option key={role} value={role}>
                      {ROLE_DEFINITIONS[role].title}
                    </option>
                  ))}
                </select>
                {!self && (
                  <Button
                    type="button"
                    size="sm"
                    variant={person.isActive ? "outline" : "default"}
                    disabled={saving}
                    aria-label={`Switch ${person.isActive ? "off" : "on"} ${person.fullName}`}
                    onClick={() =>
                      void save((c) =>
                        saveStaffAccess(c, person.id, { isActive: !person.isActive }),
                      )
                    }
                  >
                    {person.isActive ? "Switch off" : "Switch on"}
                  </Button>
                )}
              </div>
              {person.role === "admin" ? (
                <p className="text-sm text-muted-foreground">Administrators see every location.</p>
              ) : (
                <fieldset disabled={saving} className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                  <legend className="sr-only">Locations for {person.fullName}</legend>
                  {sites.length === 0 && (
                    <p className="text-muted-foreground">Add a location first.</p>
                  )}
                  {sites.map((site) => (
                    <label key={site.id} className="flex items-center gap-2 py-1">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={person.locationIds.includes(site.id)}
                        onChange={(e) => {
                          const on = e.target.checked;
                          void save((c) => setStaffLocation(c, person.id, site.id, on));
                        }}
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
  );
}
