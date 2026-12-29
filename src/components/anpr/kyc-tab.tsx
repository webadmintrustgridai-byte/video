import { BadgeCheck, CircleDashed, Clock, Eye, ShieldX, type LucideIcon } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/anpr/auth-context";
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import {
  ID_TYPES,
  KYC_LABEL,
  reviewKyc,
  startKyc,
  type IdType,
  type KycStatus,
  type VisitorRecord,
} from "@/lib/anpr/visitor-engine";
import { BarList, ChartPanel, countNames, ShareBar } from "./ops-charts";
import {
  opsPanel,
  opsSelect,
  opsTime,
  PageHeader,
  StatRow,
  TONE_BAR,
  type StatTone,
} from "./ops-ui";

const ORDER: KycStatus[] = ["not_started", "pending", "id_seen", "verified", "rejected"];
const LOOK: Record<KycStatus, { tone: StatTone; icon: LucideIcon }> = {
  not_started: { tone: "default", icon: CircleDashed },
  pending: { tone: "warning", icon: Clock },
  id_seen: { tone: "info", icon: Eye },
  verified: { tone: "success", icon: BadgeCheck },
  rejected: { tone: "critical", icon: ShieldX },
};

export function KycTab() {
  const { visitors: all, changeVisitor } = useSiteOps();
  const { facilities, selectedFacility } = useFacilities();
  const { currentUser } = useAuth();
  const officer = currentUser?.fullName ?? "Duty operator";
  const [showAll, setShowAll] = useState(false);
  const [entering, setEntering] = useState<VisitorRecord | null>(null);
  const [rejecting, setRejecting] = useState<VisitorRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visitors = useMemo(
    () => (selectedFacility ? all.filter((v) => v.facilityId === selectedFacility.id) : all),
    [all, selectedFacility],
  );
  // Only visitors who are here or on the way can still be checked.
  const open = visitors.filter((v) => v.status === "expected" || v.status === "inside");
  const listed = (showAll ? visitors : open)
    .slice()
    .sort((a, b) => ORDER.indexOf(a.kyc.status) - ORDER.indexOf(b.kyc.status))
    .slice(0, 60);
  const count = (status: KycStatus) => open.filter((v) => v.kyc.status === status).length;

  async function handleDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const problem = await changeVisitor(entering!.id, (v) =>
      startKyc(v, {
        idType: String(form.get("idType")) as IdType,
        idLast4: String(form.get("idLast4") ?? "").trim(),
        consent: form.get("consent") === "on",
      }),
    );
    setError(problem);
    if (!problem) setEntering(null);
  }

  return (
    <div className="space-y-5" aria-label="KYC Verification">
      <PageHeader
        title="KYC Verification"
        description="ID checks for visitors who are expected or inside."
      />
      <p className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
        No verification provider is connected, so nobody can be marked “Verified by provider”. An
        officer can record that they saw the ID, which is not the same as KYC.
      </p>
      <StatRow
        label="KYC figures"
        stats={ORDER.map((status) => ({
          label: KYC_LABEL[status],
          value: count(status),
          details: () =>
            tableOf(
              open.filter((v) => v.kyc.status === status),
              [
                ["Name", (v) => v.name],
                ["Company", (v) => v.company],
                ["Meeting", (v) => v.host],
                ["Expected", (v) => detailTime(v.expectedAt)],
                ["ID check", (v) => KYC_LABEL[v.kyc.status]],
              ],
            ),
          ...LOOK[status],
          alert: status === "rejected" && count(status) > 0,
        }))}
      />

      {open.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-2">
          <ChartPanel title="Where checks stand" note="Visitors who are expected or inside">
            <ShareBar
              parts={ORDER.map((s) => ({
                label: KYC_LABEL[s],
                count: count(s),
                tone: LOOK[s].tone,
              }))}
            />
          </ChartPanel>
          <ChartPanel title="Still to check" note="By site: not started, pending or rejected">
            <BarList
              empty="Every ID is checked."
              items={countNames(
                open
                  .filter((v) => ["not_started", "pending", "rejected"].includes(v.kyc.status))
                  .map((v) => facilities.find((f) => f.id === v.facilityId)?.name ?? "No location"),
              )}
            />
          </ChartPanel>
        </div>
      )}

      <section aria-label="ID checks" className={opsPanel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">ID checks</h2>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(e) => setShowAll(e.target.checked)}
            />
            Include past visitors
          </label>
        </div>
        {listed.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nobody to check. Visitors appear here once registered in Visitor Tracking.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {listed.map((v) => {
              const isOpen = v.status === "expected" || v.status === "inside";
              const { kyc } = v;
              return (
                <li
                  key={v.id}
                  className="grid gap-2 py-3 text-sm md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_13rem] md:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {v.name}
                      {v.demo && <span className="ml-2 text-xs text-muted-foreground">Demo</span>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {v.status === "inside"
                        ? "Inside"
                        : v.status === "expected"
                          ? "Expected"
                          : v.status === "left"
                            ? "Left"
                            : "Denied"}
                      {" · "}
                      {facilities.find((f) => f.id === v.facilityId)?.name ?? "No location"}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 font-medium">
                      <span
                        className={`size-2.5 rounded-sm ${TONE_BAR[LOOK[kyc.status].tone]}`}
                        aria-hidden="true"
                      />
                      {KYC_LABEL[kyc.status]}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {kyc.idType
                        ? [
                            `${kyc.idType} ending ${kyc.idLast4}`,
                            kyc.consentAt && `consent ${opsTime(kyc.consentAt)}`,
                            kyc.reviewedBy && `by ${kyc.reviewedBy}`,
                            kyc.note,
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : "No ID details entered"}
                    </p>
                  </div>
                  {isOpen && (
                    <div className="flex flex-wrap gap-2 md:justify-end">
                      {(kyc.status === "not_started" || kyc.status === "rejected") && (
                        <Button type="button" size="sm" onClick={() => setEntering(v)}>
                          {kyc.status === "rejected" ? "Check again" : "Enter ID details"}
                        </Button>
                      )}
                      {kyc.status === "pending" && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={async () => {
                            const problem = await changeVisitor(v.id, (x) =>
                              reviewKyc(x, "id_seen", officer, ""),
                            );
                            if (problem) toast.error(problem);
                          }}
                        >
                          ID seen
                        </Button>
                      )}
                      {(kyc.status === "pending" || kyc.status === "id_seen") && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setRejecting(v)}
                        >
                          Reject
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Dialog
        open={Boolean(entering)}
        onOpenChange={(next) => {
          if (!next) {
            setEntering(null);
            setError(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Enter ID details</DialogTitle>
            <DialogDescription>
              {entering?.name}. Never type or photograph the full ID number.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleDetails(e)} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="kyc-type">ID type</Label>
              <select id="kyc-type" name="idType" className={opsSelect}>
                {ID_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="kyc-last4">Last 4 characters</Label>
              <Input
                id="kyc-last4"
                name="idLast4"
                required
                maxLength={4}
                autoComplete="off"
                className="w-28"
              />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="consent" className="mt-1" />
              The visitor agreed to this check and to these details being stored.
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full">
              Save as pending
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(rejecting)} onOpenChange={(next) => !next && setRejecting(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reject ID</DialogTitle>
            <DialogDescription>
              {rejecting?.name}. They cannot check in until the ID is checked again.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const note = String(new FormData(event.currentTarget).get("note") ?? "");
              const problem = await changeVisitor(rejecting!.id, (v) =>
                reviewKyc(v, "rejected", officer, note),
              );
              if (problem) toast.error(problem);
              else setRejecting(null);
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="kyc-note">Reason</Label>
              <Input id="kyc-note" name="note" required />
            </div>
            <Button type="submit" variant="destructive" className="w-full">
              Reject ID
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
