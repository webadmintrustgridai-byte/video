import { Copy, QrCode } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/lib/anpr/auth-context";
import { isDemoSite } from "@/lib/anpr/demo-sites";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useRecordsDb } from "@/lib/anpr/records-db";
import {
  PERSON_LABEL,
  hostLink,
  registrationLink,
  visitorAppUrl,
  type Registration,
  type RegistrationDetails,
} from "@/lib/anpr/registration";
import { useRegistrations } from "@/lib/anpr/registrations-context";

import { HostsPanel } from "./hosts-panel";
import { opsPanel, opsTime, PageHeader } from "./ops-ui";
import { QrImage } from "./qr-image";
import { ReasonDialog } from "./reason-dialog";

type Filter = "waiting" | "approved" | "refused";
const FILTERS: Record<Filter, string> = {
  waiting: "Waiting",
  approved: "Approved",
  refused: "Not approved",
};
const inFilter = (r: Registration, filter: Filter) =>
  filter === "waiting" ? r.status === "waiting" || r.pending !== null : r.status === filter;

/** Visitors only when someone must agree, and not once the day of the visit has passed. */
const needsAnswer = (r: Registration) =>
  r.person_type !== "visitor" ||
  (r.status !== "registered" &&
    (r.status !== "waiting" || Date.parse(r.visit_at) > Date.now() - 86_400_000));

/** Approving people before they come, the hosts, and the link each location shares. */
export function RegistrationsTab() {
  const { registrations, isSample, loadError, review, reload } = useRegistrations();
  const { facilities, selectedFacility } = useFacilities();
  const [filter, setFilter] = useState<Filter>("waiting");
  const [refusing, setRefusing] = useState<Registration | null>(null);
  const gate = useRecordsDb()?.gate;
  const here = registrations.filter(
    (r) => needsAnswer(r) && (!selectedFacility || r.facility_id === selectedFacility.id),
  );
  const rows = here.filter((r) => inFilter(r, filter));

  const decide = async (r: Registration, approve: boolean, note?: string) => {
    const error = await review(r, approve, note);
    if (error) toast.error(error);
    else toast.success(approve ? `${r.name} approved` : `${r.name} not approved`);
    return !error;
  };

  /** A new link each time, because only its hash is kept. The one before stops working. */
  const copyHostLink = async (r: Registration) => {
    try {
      const made = (await gate!.send("hostLink", { id: r.id, version: r.version })) as {
        code: string;
      };
      const link = hostLink(made.code);
      await navigator.clipboard.writeText(link).then(
        () => toast.success(`Link copied. Send it to ${r.host}`),
        // Some phones refuse to copy after waiting for an answer.
        () => window.prompt(`Copy this link and send it to ${r.host}`, link),
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
    await reload();
  };

  return (
    <div className="space-y-5" aria-label="Pre-registrations">
      <PageHeader
        title="Pre-registrations"
        description="People who registered before coming and need approval."
      />
      {isSample && (
        <p role="note" className={`${opsPanel} text-sm`}>
          These are samples. To receive real registrations, connect Google Sheets and sign in.{" "}
          <a href={visitorAppUrl("web")} className="font-medium text-primary underline">
            Open the sample form
          </a>
        </p>
      )}
      {loadError && (
        <p role="alert" className={`${opsPanel} text-sm`}>
          {loadError}
        </p>
      )}
      <Links />
      <HostsPanel />
      <section aria-label="Registrations" className={opsPanel}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
          {(Object.keys(FILTERS) as Filter[]).map((f) => (
            <Button
              key={f}
              type="button"
              size="sm"
              variant={f === filter ? "default" : "outline"}
              aria-pressed={f === filter}
              onClick={() => setFilter(f)}
            >
              {FILTERS[f]} ({here.filter((r) => inFilter(r, f)).length})
            </Button>
          ))}
        </div>
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Nobody here.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex flex-col gap-3 py-4 text-sm md:flex-row md:items-center md:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold">
                    {r.name}
                    {r.demo && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">Demo</span>
                    )}
                  </p>
                  <p className="text-muted-foreground">
                    {[
                      r.visitor_type || PERSON_LABEL[r.person_type],
                      r.phone,
                      facilities.find((f) => f.id === r.facility_id)?.name,
                      `pass ${r.pass_number}`,
                      `sent ${opsTime(r.created_at)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {r.person_type === "visitor" ? <VisitDetails r={r} /> : <Details d={r} />}
                  {r.pending && filter === "waiting" && (
                    <div className="rounded-md border border-border p-2">
                      <p className="font-medium">Wants to change to</p>
                      <Details d={r.pending} />
                    </div>
                  )}
                  {r.review_note && <p>Reason given: {r.review_note}</p>}
                </div>
                {filter === "waiting" && (
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {gate?.emailsHosts === false && r.person_type === "visitor" && (
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11"
                        onClick={() => void copyHostLink(r)}
                      >
                        <Copy className="size-4" aria-hidden="true" />
                        Copy link for host
                      </Button>
                    )}
                    <Button type="button" className="h-11" onClick={() => void decide(r, true)}>
                      Approve
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      onClick={() => setRefusing(r)}
                    >
                      Do not approve
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <ReasonDialog
        title="Do not approve"
        name={refusing?.name}
        onClose={() => setRefusing(null)}
        onSubmit={(reason) => decide(refusing!, false, reason)}
      />
    </div>
  );
}

function VisitDetails({ r }: { r: Registration }) {
  return (
    <>
      <p>
        <span className="font-medium">Meeting {r.host}</span> · {r.purpose}
        {r.company && ` · ${r.company}`}
        {r.vehicle_number && ` · ${r.vehicle_number}`}
      </p>
      <p className="text-muted-foreground">
        Coming {opsTime(r.visit_at)}
        {r.status !== "waiting"
          ? r.reviewed_by && ` · answered by ${r.reviewed_by}`
          : r.host_emailed === "yes"
            ? " · host emailed, no answer yet"
            : r.host_emailed === "link"
              ? " · link made for the host, no answer yet"
              : " · host not asked yet, so ask them and answer here"}
      </p>
    </>
  );
}

function Details({ d }: { d: RegistrationDetails }) {
  return (
    <>
      <p>
        <span className="font-medium">{d.vehicle_number}</span> · {d.vehicle_type} ·{" "}
        {d.company || d.department}
        {d.employee_number && ` · No. ${d.employee_number}`}
      </p>
      <p className="text-muted-foreground">
        Licence ends in {d.licence_last4}, valid until {d.licence_valid_until}
        {d.work_from && ` · Work ${d.work_from} to ${d.work_until}`}
        {d.host && ` · ${d.purpose}, meeting ${d.host}`}
      </p>
    </>
  );
}

function Links() {
  const gate = useRecordsDb()?.gate;
  const { facilities } = useFacilities();
  const isAdmin = useAuth().hasPermission("settings:manage");
  const [links, setLinks] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<{ name: string; link: string } | null>(null);

  const ask = useCallback(
    async (action: string, body: Record<string, unknown> = {}) => {
      if (!gate) return;
      try {
        setLinks((await gate.send(action, body)) as Record<string, string>);
        setError(null);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [gate],
  );
  useEffect(() => void ask("registrationLinks"), [ask]);

  if (!gate) return null;
  const sites = facilities.filter((f) => !isDemoSite(f));
  return (
    <section aria-label="Links to share" className={opsPanel}>
      <h2 className="text-base font-semibold">Links to share</h2>
      <p className="text-sm text-muted-foreground">
        Send the link before the visit, or let people scan the QR code with their phone. Anyone who
        has it can register for that location.
      </p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {sites.length === 0 && <p className="mt-3 text-sm">Add a location first.</p>}
      <ul className="mt-2 divide-y divide-border">
        {sites.map((f) => {
          const code = links[f.id];
          const linkFor = (view: "web" | "mobile") =>
            code && registrationLink(visitorAppUrl(view), gate.linkAddress, code);
          const link = linkFor("web");
          const phoneLink = linkFor("mobile");
          return (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="font-medium">{f.name}</span>
              <span className="flex flex-wrap gap-2">
                {link && phoneLink && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        navigator.clipboard.writeText(link).then(
                          () => toast.success("Link copied"),
                          () => toast.error("Could not copy. Use the QR code"),
                        )
                      }
                    >
                      <Copy className="size-4" aria-hidden="true" />
                      Copy link
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setQr({ name: f.name, link: phoneLink })}
                    >
                      <QrCode className="size-4" aria-hidden="true" />
                      QR code
                    </Button>
                  </>
                )}
                {isAdmin ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant={code ? "ghost" : "default"}
                      onClick={() =>
                        void ask("setRegistrationLink", { facility_id: f.id, on: true })
                      }
                    >
                      {code ? "Replace link" : "Create link"}
                    </Button>
                    {code && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          void ask("setRegistrationLink", { facility_id: f.id, on: false })
                        }
                      >
                        Switch off
                      </Button>
                    )}
                  </>
                ) : (
                  !code && (
                    <span className="text-sm text-muted-foreground">No link yet. Ask an admin</span>
                  )
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <Dialog open={qr !== null} onOpenChange={(open) => !open && setQr(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{qr?.name}</DialogTitle>
            <DialogDescription>Scan to register before you arrive.</DialogDescription>
          </DialogHeader>
          {qr && (
            <QrImage
              text={qr.link}
              alt="QR code for the registration link"
              className="w-full max-w-72"
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
