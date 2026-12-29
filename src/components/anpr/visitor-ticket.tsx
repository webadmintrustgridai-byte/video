import { Check, Copy, Download, Mail, Share2 } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { drawTicket, type TicketDetails } from "@/lib/anpr/badge";

import { BRAND } from "./app-brand";
import { Problem } from "./form-field";
import { QrImage } from "./qr-image";

/** The pass on the screen. It looks like the picture that is saved, shared or printed. */
export function VisitorTicket({
  ticket,
  tone,
  problem,
  note,
}: {
  ticket: TicketDetails;
  /** Colours of the status. */
  tone: string;
  /** Shown in place of the QR code. */
  problem: string | null;
  note?: string | undefined;
}) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(ticket.pass).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <section
      aria-label="Pass"
      className="overflow-hidden rounded-2xl border-2 border-[#00008c] bg-white text-slate-900 shadow-md"
    >
      <div className="flex items-center gap-3 bg-[#00008c] px-4 py-3 text-white">
        <span className="rounded-lg bg-white px-2 py-1.5">
          <img src="/trustgrid-logo.svg" alt="" className="h-6 w-auto" />
        </span>
        <div className="min-w-0 leading-tight">
          <p className="font-bold tracking-wide">{BRAND}</p>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-white/85">
            {ticket.title}
          </h2>
        </div>
      </div>
      <div className="space-y-4 p-4">
        <div className="flex items-center gap-4">
          {ticket.photo && (
            <img
              src={ticket.photo}
              alt={`Photo of ${ticket.name}`}
              className="size-20 shrink-0 rounded-xl object-cover"
            />
          )}
          <div className="min-w-0 space-y-1">
            <p className="break-words text-2xl font-bold leading-tight">{ticket.name}</p>
            {ticket.company && <p className="break-words text-slate-600">{ticket.company}</p>}
            <p className={`inline-block rounded-full px-3 py-0.5 text-sm font-semibold ${tone}`}>
              {ticket.status}
            </p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {ticket.rows.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="break-words text-sm font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="relative border-t-2 border-dashed border-slate-300 p-4 text-center">
        <span
          aria-hidden="true"
          className="absolute -left-3 -top-3 size-6 rounded-full border-2 border-[#00008c] bg-background"
        />
        <span
          aria-hidden="true"
          className="absolute -right-3 -top-3 size-6 rounded-full border-2 border-[#00008c] bg-background"
        />
        {problem ? (
          <p role="status" className="px-4 py-6 text-sm font-medium">
            {problem}
          </p>
        ) : (
          <QrImage text={ticket.pass} alt="QR code of your pass number" className="w-48" />
        )}
        <p className="mt-1 text-xs text-slate-500">Pass number</p>
        <div className="flex items-center justify-center gap-1">
          <p className="text-2xl font-bold tracking-wide text-[#00008c]">{ticket.pass}</p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 shrink-0 text-slate-700"
            aria-label="Copy pass number"
            onClick={copy}
          >
            {copied ? (
              <Check className="size-4 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="size-4" aria-hidden="true" />
            )}
          </Button>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          {note ?? "Show this QR code and your ID at reception"}
        </p>
      </div>
    </section>
  );
}

/** Save, share and email. The phone's own share list is used, so nothing passes through us. */
export function TicketActions({
  ticket,
  email,
  isOff,
}: {
  ticket: TicketDetails;
  email: string;
  isOff: boolean;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  const name = `trustgrid-ai-pass-${ticket.pass}.png`;

  const make = async () => {
    const picture = await drawTicket(ticket);
    if (!picture) setProblem("This device cannot make the picture. Take a screenshot instead");
    return picture;
  };
  const save = async () => {
    const picture = await make();
    if (!picture) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(picture);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };
  const share = async () => {
    const picture = await make();
    if (!picture) return;
    const files = [new File([picture], name, { type: "image/png" })];
    const what = { title: `${BRAND} visitor pass`, text: `Pass number ${ticket.pass}` };
    try {
      await navigator.share(navigator.canShare?.({ files }) ? { ...what, files } : what);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setProblem("Sharing did not work. Save it instead");
    }
  };
  const letter = [
    `${ticket.title}: ${ticket.name}`,
    `Pass number: ${ticket.pass}`,
    ...ticket.rows.map(([label, value]) => `${label}: ${value}`),
    "",
    "Show the QR code of this pass and your ID at reception.",
  ].join("\n");

  return (
    <div className="space-y-2">
      <Button
        type="button"
        className="h-12 w-full text-base"
        disabled={isOff}
        onClick={() => void save()}
      >
        <Download className="size-4" aria-hidden="true" />
        Save as picture
      </Button>
      <div className="grid grid-cols-2 gap-2">
        {canShare && (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={isOff}
            onClick={() => void share()}
          >
            <Share2 className="size-4" aria-hidden="true" />
            Share pass
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          className={`h-11 ${canShare ? "" : "col-span-2"}`}
          disabled={isOff}
          onClick={() => {
            const to = `${encodeURIComponent(email)}?subject=${encodeURIComponent(`${BRAND} visitor pass ${ticket.pass}`)}`;
            window.location.href = `mailto:${to}&body=${encodeURIComponent(letter)}`;
          }}
        >
          <Mail className="size-4" aria-hidden="true" />
          Email to me
        </Button>
      </div>
      <Problem text={problem} />
    </div>
  );
}
