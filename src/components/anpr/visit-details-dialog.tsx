import {
  AlertTriangle,
  Building2,
  Car,
  Clock,
  History,
  IdCard,
  MapPin,
  Phone,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAuth } from "@/lib/anpr/auth-context";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useRecordsDb } from "@/lib/anpr/records-db";
import { useRegistrations } from "@/lib/anpr/registrations-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import {
  APPROVAL_LABEL,
  EQUIPMENT_KINDS,
  indiaClock,
  rulesOf,
  zoneAccess,
  type EquipmentKind,
} from "@/lib/anpr/site-rules";
import { newUuid } from "@/lib/anpr/uuid";
import {
  changeEquipment,
  decideVisit,
  gateBlocks,
  isValidPermit,
  MEAL_LABEL,
  MEALS,
  whereInside,
  type EquipmentItem,
  type VisitApproval,
  type VisitExtra,
} from "@/lib/anpr/visit-extra";
import {
  durationText,
  parkingText,
  STATE_LABEL,
  visitMs,
  visitState,
} from "@/lib/anpr/visit-tracking";
import {
  isOverstaying,
  KYC_LABEL,
  stayEnds,
  type VisitorRecord,
  type VisitorResult,
} from "@/lib/anpr/visitor-engine";

import { opsSelect, opsTime } from "./ops-ui";

const ANSWER = { waiting: "Waiting", approved: "Approved", refused: "Not approved" } as const;
const CLEARANCE: Record<EquipmentItem["clearance"], string> = {
  not_needed: "",
  waiting: "Needs approval",
  approved: "Approved",
  refused: "Not allowed in",
};
const ITEM_STATUS: Record<EquipmentItem["status"], string> = {
  declared: "Declared",
  inside: "Inside",
  returned: "Taken out",
  missing: "Missing",
};
export const itemText = (e: EquipmentItem) =>
  [`${e.quantity} × ${e.kind}`, e.detail, e.serial && `No. ${e.serial}`].filter(Boolean).join(", ");

const initialsOf = (name: string) => {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0]![0] ?? ""}${parts[1]!.slice(0, 2)}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
};

const STATE_BADGE_CLASS: Record<string, string> = {
  inside: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  overstaying: "bg-red-500/12 text-red-700 dark:text-red-300 border-red-500/40",
  expected: "bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/30",
  waiting: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35",
  left: "bg-muted text-muted-foreground border-border",
  missed: "bg-muted text-muted-foreground border-border",
  denied: "bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/35",
};

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2.5 border-t border-border/80 pt-3.5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Which areas this person may enter, besides the open ones. */
export function AreaChoice({
  facilityId,
  value,
  disabled = false,
  onChange,
}: {
  facilityId: string;
  value: NonNullable<VisitExtra["zones"]>;
  disabled?: boolean;
  onChange: (zones: NonNullable<VisitExtra["zones"]>) => void;
}) {
  const { facilities } = useFacilities();
  const areas = facilities.find((f) => f.id === facilityId)?.locations ?? [];
  if (areas.length === 0)
    return <p className="text-muted-foreground">This site has no areas yet.</p>;
  return (
    <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
      {areas.map((zone) => {
        const { open, permits } = zoneAccess(zone);
        return (
          <label key={zone.id} className="flex min-h-9 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary"
              checked={open || value.some((z) => z.id === zone.id)}
              disabled={open || disabled}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...value, { id: zone.id, name: zone.name }]
                    : value.filter((z) => z.id !== zone.id),
                )
              }
            />
            <span>
              {zone.name}
              <span className="block text-[11px] text-muted-foreground">
                {open
                  ? "Open to all visitors"
                  : permits.length > 0 && `Needs ${permits.join(", ")}`}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** Visitor 360° slide-over side drawer: photo, safety alerts, timeline, history, areas, equipment & permits. */
export function VisitDetailsDialog({
  visitorId,
  onClose,
}: {
  visitorId: string | null;
  onClose: () => void;
}) {
  const visitor = useSiteOps().visitors.find((v) => v.id === visitorId);
  return (
    <Sheet open={visitor !== undefined} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto p-5 text-sm sm:max-w-xl [scrollbar-width:thin]"
      >
        {visitor && <VisitDetails key={visitor.id} v={visitor} />}
      </SheetContent>
    </Sheet>
  );
}

function VisitDetails({ v }: { v: VisitorRecord }) {
  const { visitors, changeVisitor } = useSiteOps();
  const { facilities } = useFacilities();
  const { registrations } = useRegistrations();
  const { events, permits, log } = useSiteSafety();
  const { currentUser, hasRole, hasPermission } = useAuth();
  const gate = useRecordsDb()?.gate;
  const isSupervisor = hasRole(["admin", "security_supervisor"]);
  const canSeeContact = hasPermission("registry:manage");
  const me = currentUser?.fullName ?? "Staff";
  const facility = facilities.find((f) => f.id === v.facilityId);
  const rules = rulesOf(facility);
  const { extra = {} } = v;
  const [zones, setZones] = useState(extra.zones ?? []);
  const [photo, setPhoto] = useState<string | null>(null);

  useEffect(() => {
    if (!extra.hasPhoto || !v.registeredOnline || !gate) return;
    let isOpen = true;
    gate.send("registrationPhoto", { id: v.id }).then(
      (data) => isOpen && setPhoto((data as { photo: string | null }).photo),
      () => undefined,
    );
    return () => void (isOpen = false);
  }, [gate, v.id, v.registeredOnline, extra.hasPhoto]);

  const save = async (
    change: (x: VisitorRecord) => VisitorResult,
    done: string,
    note: [Parameters<typeof log>[0], string],
  ) => {
    const error = await changeVisitor(v.id, change);
    if (error) toast.error(error);
    else {
      toast.success(done);
      log(note[0], "VISIT", v.id, `${v.name}: ${note[1]}`);
    }
    return !error;
  };

  const insideCount = visitors.filter(
    (x) => x.facilityId === v.facilityId && x.status === "inside",
  ).length;
  const blocks = v.status === "expected" ? gateBlocks(v, { facility, insideCount, permits }) : [];
  const mine = permits.filter((p) => p.phone === v.phone && p.facilityId === v.facilityId);
  const { day } = indiaClock(Date.now());
  const isOpen = v.status === "expected" || v.status === "inside";
  const zonesChanged =
    JSON.stringify(zones.map((z) => z.id)) !== JSON.stringify((extra.zones ?? []).map((z) => z.id));
  const { ppe } = rules.compliance;
  const currentArea = whereInside([v], events).get(v.id)?.zoneName;
  const nowMs = Date.now();
  const state = visitState(v, nowMs);
  const overstay = isOverstaying(v, nowMs);
  const overdueMs = overstay ? nowMs - stayEnds(v) : 0;
  const duration = visitMs(v, nowMs);
  const online = registrations.find((r) => r.id === v.id);
  const parking = parkingText(v);

  const history = visitors
    .filter((x) => x.phone === v.phone)
    .sort((a, b) => (b.checkInAt ?? b.expectedAt).localeCompare(a.checkInAt ?? a.expectedAt));

  const timeline: Array<{ label: string; time: string }> = [
    { label: "Planned arrival", time: opsTime(v.expectedAt) },
    ...(v.arrivedAt ? [{ label: "Reached gate", time: opsTime(v.arrivedAt) }] : []),
    ...(v.checkInAt ? [{ label: "Checked in", time: opsTime(v.checkInAt) }] : []),
    ...(currentArea ? [{ label: `Entered ${currentArea}`, time: "Active" }] : []),
    ...(v.leaveAt
      ? [
          {
            label: "Approved exit",
            time: opsTime(new Date(v.checkInAt ? stayEnds(v) : v.leaveAt).toISOString()),
          },
        ]
      : []),
    ...(v.checkOutAt ? [{ label: "Checked out", time: opsTime(v.checkOutAt) }] : []),
  ];

  return (
    <div className="space-y-4">
      <SheetHeader className="pr-8 text-left">
        <div className="flex items-start gap-3.5">
          {photo ? (
            <img
              src={photo}
              alt={`Photo of ${v.name}`}
              className="size-16 shrink-0 rounded-xl border border-border object-cover shadow-xs"
            />
          ) : (
            <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-base font-bold text-primary">
              {initialsOf(v.name)}
            </span>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle className="text-xl font-bold leading-tight">{v.name}</SheetTitle>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  STATE_BADGE_CLASS[state] ?? STATE_BADGE_CLASS["left"]
                }`}
              >
                {STATE_LABEL[state]}
              </span>
            </div>
            <SheetDescription className="text-xs">
              {[
                online?.pass_number,
                extra.category === "contractor" ? "Contractor" : v.visitorType || "Visitor",
                extra.gender,
                facility?.name,
              ]
                .filter(Boolean)
                .join(" · ")}
            </SheetDescription>
          </div>
        </div>
      </SheetHeader>

      {overstay && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border-2 border-red-500/60 bg-red-500/10 p-3.5 text-red-950 dark:text-red-100"
        >
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400"
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">
              Overstay Alert — {durationText(overdueMs)} past check-out time
            </p>
            <p className="text-xs">
              Scheduled exit was {opsTime(new Date(stayEnds(v)).toISOString())}
              {currentArea ? ` · Tracked in ${currentArea}` : ""}. Contact {v.host} or assist{" "}
              {v.name} to check out at the gate.
            </p>
          </div>
        </div>
      )}

      {blocks.length > 0 && (
        <div role="note" className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3">
          <p className="font-semibold text-amber-900 dark:text-amber-200">Cannot check in yet</p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {blocks.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Structured 360° Fact Grid */}
      <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border/80 bg-ops-panel/70 p-3.5 text-xs">
        <div className="flex items-start gap-2">
          <Building2
            className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-muted-foreground">Company &amp; Dept</p>
            <p className="font-medium text-foreground">
              {[v.company || "Self", extra.department].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <UserRound
            className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-muted-foreground">Host &amp; Purpose</p>
            <p className="font-medium text-foreground">
              {v.host} · {v.purpose}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-muted-foreground">Site &amp; Current Area</p>
            <p className="font-medium text-foreground">
              {facility?.name ?? "—"}
              {currentArea ? ` · ${currentArea}` : ""}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Clock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-muted-foreground">Visit Duration</p>
            <p className="font-medium tabular-nums text-foreground">
              {duration !== null ? durationText(duration) : "Not checked in"}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <Car className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-muted-foreground">Vehicle &amp; Parking</p>
            <p className="font-medium text-foreground">
              {[v.vehicleNumber || "On foot", parking].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <IdCard className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-muted-foreground">KYC / ID Status</p>
            <p className="font-medium text-foreground">
              {KYC_LABEL[v.kyc.status]}
              {v.kyc.idType ? ` (${v.kyc.idType} ••${v.kyc.idLast4})` : ""}
            </p>
          </div>
        </div>
        {canSeeContact && (
          <div className="col-span-2 flex items-start gap-2 border-t border-border/60 pt-2">
            <Phone className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-muted-foreground">Contact</p>
              <p className="font-medium text-foreground">
                {[v.phone, online?.email, extra.institution].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Check-in / Check-out Timeline */}
      <Part title="Visit timeline">
        <ol className="flex flex-wrap gap-2">
          {timeline.map((step) => (
            <li
              key={step.label}
              className="rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs"
            >
              <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">
                {step.label}
              </span>
              <span className="font-medium tabular-nums text-foreground">{step.time}</span>
            </li>
          ))}
        </ol>
      </Part>

      {extra.approvals && (
        <Part title="Approval">
          <ul className="space-y-3">
            {extra.approvals.map((a) => (
              <ApprovalRow
                key={a.step}
                a={a}
                canDecide={v.status === "expected" && (a.step === "host" || isSupervisor)}
                onDecide={(approve, note) =>
                  save(
                    (x) =>
                      decideVisit(
                        x,
                        a.step,
                        approve,
                        { name: me, isSupervisor },
                        { note, ...(isSupervisor && zonesChanged ? { zones } : {}) },
                      ),
                    approve ? "Approved" : "Not approved",
                    [
                      "VISIT_APPROVAL",
                      `${APPROVAL_LABEL[a.step]} ${approve ? "approved" : `did not approve: ${note}`}`,
                    ],
                  )
                }
              />
            ))}
          </ul>
        </Part>
      )}

      <Part title="Areas on the pass">
        <AreaChoice
          facilityId={v.facilityId}
          value={zones}
          disabled={!isSupervisor || !isOpen}
          onChange={setZones}
        />
        {isSupervisor && isOpen && zonesChanged && (
          <Button
            type="button"
            className="h-9"
            onClick={() =>
              void save(
                (x) => ({ ok: true, visitor: { ...x, extra: { ...x.extra, zones } } }),
                "Areas saved",
                [
                  "AREA_ACCESS",
                  `may enter ${zones.map((z) => z.name).join(", ") || "open areas only"}`,
                ],
              )
            }
          >
            Save areas
          </Button>
        )}
      </Part>

      <Part title="Equipment">
        {!extra.equipment?.length && (
          <p className="text-xs text-muted-foreground">Nothing declared.</p>
        )}
        <ul className="space-y-2">
          {extra.equipment?.map((e) => (
            <li
              key={e.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-card px-3 py-2"
            >
              <div className="min-w-0">
                <p className="font-medium">{itemText(e)}</p>
                <p className="text-xs text-muted-foreground">
                  {[
                    ITEM_STATUS[e.status],
                    CLEARANCE[e.clearance],
                    e.undeclared && "Not declared before",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {e.clearance === "waiting" && isSupervisor && (
                <div className="flex gap-2">
                  {(["approved", "refused"] as const).map((clearance) => (
                    <Button
                      key={clearance}
                      type="button"
                      size="sm"
                      variant={clearance === "approved" ? "default" : "outline"}
                      onClick={() =>
                        void save((x) => changeEquipment(x, e.id, { clearance }), "Saved", [
                          "EQUIPMENT_CHANGE",
                          `${itemText(e)} ${clearance}`,
                        ])
                      }
                    >
                      {clearance === "approved" ? "Allow" : "Do not allow"}
                    </Button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
        {isOpen && (
          <FoundItem
            onAdd={(kind, detail) => {
              const isInside = v.status === "inside";
              const item: EquipmentItem = {
                id: newUuid(),
                kind,
                detail,
                serial: "",
                quantity: 1,
                reason: "",
                undeclared: true,
                clearance: rules.equipmentApproval.includes(kind) ? "waiting" : "not_needed",
                status: isInside ? "inside" : "declared",
                inAt: isInside ? new Date().toISOString() : null,
                outAt: null,
              };
              return save(
                (x) => ({
                  ok: true,
                  visitor: {
                    ...x,
                    extra: { ...x.extra, equipment: [...(x.extra?.equipment ?? []), item] },
                  },
                }),
                "Item added",
                ["EQUIPMENT_CHANGE", `undeclared item found: ${itemText(item)}`],
              );
            }}
          />
        )}
      </Part>

      {ppe.length > 0 && isOpen && (
        <Part title="Safety equipment">
          {extra.ppeSeenBy ? (
            <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="size-4" aria-hidden="true" />
              {ppe.join(", ")}: seen by {extra.ppeSeenBy}
            </p>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-9 whitespace-normal text-xs"
              onClick={() =>
                void save(
                  (x) => ({ ok: true, visitor: { ...x, extra: { ...x.extra, ppeSeenBy: me } } }),
                  "Saved",
                  ["AREA_ACCESS", `seen wearing ${ppe.join(", ")}`],
                )
              }
            >
              I saw them wearing: {ppe.join(", ")}
            </Button>
          )}
        </Part>
      )}

      {mine.length > 0 && (
        <Part title="Permits">
          <ul className="space-y-1 text-xs">
            {mine.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-border/70 px-2.5 py-1.5"
              >
                <span className="font-medium">{p.kind}</span>
                <span className="text-muted-foreground">
                  {isValidPermit(p, day)
                    ? `valid until ${p.validUntil}`
                    : p.revoked
                      ? "withdrawn"
                      : "not valid today"}
                </span>
              </li>
            ))}
          </ul>
        </Part>
      )}

      {(extra.meals || extra.emergencyName) && (
        <Part title="Other details">
          {extra.meals && (
            <p className="text-xs">
              <span className="text-muted-foreground">Meals:</span>{" "}
              {MEALS.filter((m) => extra.meals?.[m])
                .map((m) => `${MEAL_LABEL[m]} ${extra.meals![m]}`)
                .join(", ")}
              {extra.mealAt && ` at ${extra.mealAt}`}
            </p>
          )}
          {extra.emergencyName && (
            <p className="text-xs">
              <span className="text-muted-foreground">Emergency contact:</span>{" "}
              {extra.emergencyName}{" "}
              <a
                className="font-medium text-primary underline"
                href={`tel:+91${extra.emergencyPhone}`}
              >
                {extra.emergencyPhone}
              </a>
            </p>
          )}
        </Part>
      )}

      {/* Visit History for this visitor */}
      <Part title={`Visit history (${history.length})`}>
        <ul className="space-y-1.5 text-xs">
          {history.slice(0, 6).map((h) => {
            const hState = visitState(h, nowMs);
            return (
              <li
                key={h.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-card px-2.5 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    <History
                      className="mr-1 inline size-3 text-muted-foreground"
                      aria-hidden="true"
                    />
                    {facilities.find((f) => f.id === h.facilityId)?.name ?? "Site"} · {h.purpose}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {opsTime(h.checkInAt ?? h.expectedAt)} · Host: {h.host}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    STATE_BADGE_CLASS[hState] ?? STATE_BADGE_CLASS["left"]
                  }`}
                >
                  {STATE_LABEL[hState]}
                </span>
              </li>
            );
          })}
        </ul>
      </Part>
    </div>
  );
}

function ApprovalRow({
  a,
  canDecide,
  onDecide,
}: {
  a: VisitApproval;
  canDecide: boolean;
  onDecide: (approve: boolean, note: string) => Promise<boolean>;
}) {
  const [isRefusing, setIsRefusing] = useState(false);
  return (
    <li className="space-y-2 rounded-lg border border-border/70 bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">{APPROVAL_LABEL[a.step]}</p>
          <p className="text-xs text-muted-foreground">
            {ANSWER[a.status]}
            {a.at && ` by ${a.by}, ${opsTime(a.at)}`}
            {a.note && `. ${a.note}`}
          </p>
        </div>
        {a.status === "waiting" && canDecide && !isRefusing && (
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              aria-label={`Approve for ${APPROVAL_LABEL[a.step]}`}
              onClick={() => void onDecide(true, "")}
            >
              Approve
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={`Do not approve for ${APPROVAL_LABEL[a.step]}`}
              onClick={() => setIsRefusing(true)}
            >
              Do not approve
            </Button>
          </div>
        )}
        {a.status === "waiting" && !canDecide && (
          <p className="text-xs text-muted-foreground">A supervisor answers this</p>
        )}
      </div>
      {isRefusing && a.status === "waiting" && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const reason = String(new FormData(event.currentTarget).get("reason"));
            void onDecide(false, reason).then((saved) => saved && setIsRefusing(false));
          }}
        >
          <Input name="reason" aria-label="Reason" placeholder="Reason" required maxLength={200} />
          <Button type="submit" variant="destructive">
            Save
          </Button>
        </form>
      )}
    </li>
  );
}

function FoundItem({
  onAdd,
}: {
  onAdd: (kind: EquipmentKind, detail: string) => Promise<boolean>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  if (!isOpen) {
    return (
      <Button type="button" size="sm" variant="outline" onClick={() => setIsOpen(true)}>
        Add an item that was not declared
      </Button>
    );
  }
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void onAdd(String(form.get("kind")) as EquipmentKind, String(form.get("detail"))).then(
          (saved) => saved && setIsOpen(false),
        );
      }}
    >
      <select name="kind" aria-label="What is it?" required className={`${opsSelect} max-w-48`}>
        <option value="">What is it?</option>
        {EQUIPMENT_KINDS.map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      <Input
        name="detail"
        aria-label="Make and model"
        placeholder="Make and model"
        maxLength={120}
        className="min-w-40 flex-1"
      />
      <Button type="submit">Add</Button>
    </form>
  );
}
