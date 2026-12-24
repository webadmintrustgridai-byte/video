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
import { registrationLink, visitorAppUrl } from "@/lib/anpr/registration";

import { opsPanel, opsSelect } from "./ops-ui";
import { QrImage } from "./qr-image";

function useLinks() {
  const gate = useRecordsDb()?.gate;
  const [links, setLinks] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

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
  return { gate, links, error, ask };
}

function QrDialog({
  qr,
  onClose,
}: {
  qr: { name: string; link: string } | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={qr !== null} onOpenChange={(open) => !open && onClose()}>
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
  );
}

/** For someone who comes without registering: they scan this at the gate and fill in the form. */
export function VisitorQrButton() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setIsOpen(true)}>
        <QrCode className="size-4" aria-hidden="true" />
        Visitor QR code
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Visitor QR code</DialogTitle>
            <DialogDescription>
              The visitor scans this with their phone, fills in the form and gets a pass.
            </DialogDescription>
          </DialogHeader>
          {isOpen && <GateQr />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function GateQr() {
  const { gate, links, error, ask } = useLinks();
  const { facilities, selectedFacility } = useFacilities();
  const sites = facilities.filter((f) => !isDemoSite(f));
  const [chosen, setChosen] = useState(selectedFacility?.id ?? "");
  const site = sites.find((f) => f.id === chosen) ?? sites[0];
  const [isLoaded, setIsLoaded] = useState(false);
  useEffect(() => void ask("registrationLinks").then(() => setIsLoaded(true)), [ask]);

  if (!gate) {
    return (
      <p className="text-sm">
        This needs the shared database. Until it is connected, you can only{" "}
        <a href={visitorAppUrl("web")} className="font-medium text-primary underline">
          open the sample form
        </a>
        .
      </p>
    );
  }
  const code = site && links[site.id];
  const link = code && registrationLink(visitorAppUrl("mobile"), gate.linkAddress, code);
  return (
    <div className="space-y-3">
      {sites.length > 1 && (
        <select
          aria-label="Location of the QR code"
          className={`${opsSelect} h-11`}
          value={site?.id}
          onChange={(e) => setChosen(e.target.value)}
        >
          {sites.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : link ? (
        <>
          <QrImage
            text={link}
            alt="QR code for the registration link"
            className="w-full max-w-72"
          />
          <p className="text-center font-medium">{site.name}</p>
        </>
      ) : (
        <p role="status" className="text-sm">
          {isLoaded
            ? "This location has no link yet. An admin can create it under Pre-registrations."
            : "Loading…"}
        </p>
      )}
    </div>
  );
}

/** The link of each location, for sharing before a visit. Only an admin may make a new one. */
export function RegistrationLinks() {
  const { gate, links, error, ask } = useLinks();
  const { facilities } = useFacilities();
  const isAdmin = useAuth().hasPermission("settings:manage");
  const [qr, setQr] = useState<{ name: string; link: string } | null>(null);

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
      <QrDialog qr={qr} onClose={() => setQr(null)} />
    </section>
  );
}
