import { Plus, QrCode, RefreshCw, UserRound } from "lucide-react";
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
import { normalizePlateKey } from "@/lib/anpr/analytics-engine";
import { isDemoSite } from "@/lib/anpr/demo-sites";
import { useRecordsDb } from "@/lib/anpr/records-db";
import { WEEKDAYS } from "@/lib/anpr/crowd-engine";
import { useAuth } from "@/lib/anpr/auth-context";
import { useFacilities } from "@/lib/anpr/facility-context";
import type { BadgeDetails } from "@/lib/anpr/badge";
import {
  matchesGateSearch,
  plateKey,
  VISITOR_TYPES,
  type VisitorType,
} from "@/lib/anpr/registration";
import { useRegistrations } from "@/lib/anpr/registrations-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSettings } from "@/lib/anpr/settings-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import {
  checkInVisitor,
  checkOutVisitor,
  denyVisitor,
  isOverstaying,
  stayEnds,
  KYC_LABEL,
  visitorCounts,
  visitorWeekMatrix,
  type VisitorRecord,
  type VisitorStatus,
} from "@/lib/anpr/visitor-engine";
import { BadgeDialog } from "./badge-dialog";
import { BadgeScanner } from "./badge-scanner";
import { DemoDataBar } from "./demo-data-bar";
import { GatePassList } from "./gate-pass-list";
import { HeatmapGrid } from "./heatmap-grid";
import { opsPanel, opsSelect, opsTime, PageHeader, StatRow } from "./ops-ui";
import { ReasonDialog } from "./reason-dialog";

const STATUS_LABEL: Record<VisitorStatus, string> = {
  expected: "Expected",
  inside: "Inside",
  left: "Left",
  denied: "Denied",
};
const FILTERS: Array<VisitorStatus | "all"> = ["all", "expected", "inside", "left", "denied"];
const PAGE = 25;

export function VisitorsTab({
  searchTerm,
  onOpenKyc,
}: {
  searchTerm: string;
  onOpenKyc: () => void;
}) {
  const { visitors: all, changeVisitor } = useSiteOps();
  const { facilities, selectedFacility } = useFacilities();
  const { blacklist, visits } = useRegistry();
  const { config } = useSettings();
  const canSeeContact = useAuth().hasPermission("registry:manage");
  const timeZone = config.timezone || "Asia/Kolkata";
  const [filter, setFilter] = useState<VisitorStatus | "all">("all");
  const [limit, setLimit] = useState(PAGE);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [denying, setDenying] = useState<VisitorRecord | null>(null);
  const [badge, setBadge] = useState<BadgeDetails | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  const visitors = useMemo(
    () => (selectedFacility ? all.filter((v) => v.facilityId === selectedFacility.id) : all),
    [all, selectedFacility],
  );
  const counts = visitorCounts(visitors, timeZone);
  const week = useMemo(() => visitorWeekMatrix(visitors, timeZone), [visitors, timeZone]);
  const { registrations, isSample, reload } = useRegistrations();
  const [find, setFind] = useState("");
  const needle = (find || searchTerm).trim().toLowerCase();
  const matches = registrations.filter(
    (r) =>
      matchesGateSearch(r, needle) && (!selectedFacility || r.facility_id === selectedFacility.id),
  );
  const matchedVisits = new Set(matches.map((r) => r.id));
  const matchedPhones = new Set(matches.map((r) => r.phone));
  const insidePhones = new Set(all.filter((v) => v.status === "inside").map((v) => v.phone));
  // Someone already inside is in the visitor list, with the Check out button.
  const passes = matches.filter((r) => r.person_type !== "visitor" && !insidePhones.has(r.phone));
  const rows = visitors
    .filter((v) => filter === "all" || v.status === filter)
    .filter(
      (v) =>
        matchedVisits.has(v.id) ||
        v.id.toLowerCase() === needle || // Scanned from a badge
        (v.status === "inside" && matchedPhones.has(v.phone)) ||
        [v.name, v.phone, v.company, v.host, v.vehicleNumber].some((t) =>
          t.toLowerCase().includes(needle),
        ) ||
        (plateKey(needle).length >= 3 && plateKey(v.vehicleNumber).includes(plateKey(needle))),
    )
    .sort((a, b) => (b.checkInAt ?? b.expectedAt).localeCompare(a.checkInAt ?? a.expectedAt));

  const report = async (saving: Promise<string | null>, done: string) => {
    const error = await saving;
    if (error) toast.error(error);
    else toast.success(done);
    return !error;
  };

  const showBadge = (v: VisitorRecord) =>
    setBadge({
      type: v.visitorType ?? "Visitor",
      name: v.name,
      pass: registrations.find((r) => r.id === v.id)?.pass_number ?? "",
      lines: [
        v.company,
        `Meeting ${v.host}`,
        facilities.find((f) => f.id === v.facilityId)?.name ?? "",
        v.vehicleNumber,
        `Valid ${opsTime(v.checkInAt ?? v.expectedAt).split(",")[0]}`,
        v.demo ? "SAMPLE" : "",
      ].filter(Boolean),
      code: v.id,
    });

  /** Where the gate cameras last saw this visitor's vehicle. */
  function vehicleSeen(v: VisitorRecord): string | null {
    const plate = normalizePlateKey(v.vehicleNumber);
    if (!plate) return null;
    const visit = visits.find((x) => normalizePlateKey(x.plateNumber) === plate);
    return visit
      ? `vehicle at ${visit.exitCameraName ?? visit.entryCameraName}, ${opsTime(visit.exitTimestamp ?? visit.entryTimestamp)}`
      : "vehicle not seen by a camera";
  }

  return (
    <div className="space-y-5" aria-label="Visitor Tracking">
      <PageHeader
        title="Visitor Tracking"
        description="Who is expected, who is inside and who has left."
        action={
          <Button
            type="button"
            disabled={facilities.length === 0}
            onClick={() => setIsAddOpen(true)}
          >
            <Plus className="size-4" aria-hidden="true" />
            Register visitor
          </Button>
        }
      />
      <DemoDataBar />

      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="gate-find">Vehicle or pass number</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="gate-find"
              type="search"
              className="h-11 min-w-48 max-w-md flex-1"
              placeholder="TN 01 AB 1234"
              autoComplete="off"
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => setIsScanning(true)}
            >
              <QrCode className="size-4" aria-hidden="true" />
              Scan badge
            </Button>
            {!isSample && (
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => void reload()}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                Refresh
              </Button>
            )}
          </div>
        </div>
        {passes.length > 0 && <GatePassList found={passes} />}
      </div>

      <StatRow
        label="Visitor figures"
        stats={[
          { label: "Expected", value: counts.expected },
          { label: "Inside now", value: counts.inside },
          { label: "Checked in", value: counts.checkedInToday, note: "today" },
          { label: "Checked out", value: counts.checkedOutToday, note: "today" },
          { label: "Denied", value: counts.denied, note: "today" },
          {
            label: "Overstaying",
            value: counts.overstaying,
            note: "past their time",
            alert: counts.overstaying > 0,
          },
        ]}
      />

      <section aria-label="Visitor list" className={opsPanel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Visitors</h2>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`min-h-8 rounded-md border px-2.5 text-xs font-medium ${
                  filter === f
                    ? "border-primary bg-primary/15 text-foreground"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {f === "all" ? "All" : STATUS_LABEL[f]}
              </button>
            ))}
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="py-10 text-center">
            <UserRound className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
            <p className="mt-2 text-sm text-muted-foreground">
              {visitors.length > 0
                ? "No visitor matches this filter."
                : facilities.length === 0
                  ? "Add a location first, then register visitors."
                  : "No visitors registered yet."}
            </p>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {rows.slice(0, limit).map((v) => {
              const seen = vehicleSeen(v);
              const online = registrations.find((r) => r.id === v.id);
              return (
                <li
                  key={v.id}
                  className="grid gap-2 py-3 text-sm md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_minmax(0,1fr)_16rem] md:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {v.name}
                      {v.demo && <span className="ml-2 text-xs text-muted-foreground">Demo</span>}
                      {v.registeredOnline && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          Registered online
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[v.visitorType, v.company, `••••••${v.phone.slice(-4)}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="truncate">
                      {v.purpose}, meeting {v.host}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        !selectedFacility && facilities.find((f) => f.id === v.facilityId)?.name,
                        v.vehicleNumber,
                        seen,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {(v.needsParking || online?.id_type) && (
                      <p className="break-words text-xs text-muted-foreground">
                        {[
                          v.needsParking && "Needs parking",
                          online?.id_type && `Bringing ${online.id_type}`,
                          canSeeContact && online?.email,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <div>
                    <p
                      className={
                        isOverstaying(v) || v.status === "denied"
                          ? "font-medium text-orange-700 dark:text-orange-300"
                          : "font-medium"
                      }
                    >
                      {isOverstaying(v) ? "Overstaying" : STATUS_LABEL[v.status]}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {v.status === "denied"
                        ? v.deniedReason
                        : v.checkInAt
                          ? `in ${opsTime(v.checkInAt)}${v.checkOutAt ? `, out ${opsTime(v.checkOutAt)}` : ""}`
                          : `due ${opsTime(v.expectedAt)}`}
                    </p>
                    {v.leaveAt && (v.status === "expected" || v.status === "inside") && (
                      <p className="text-xs text-muted-foreground">
                        leaves by{" "}
                        {opsTime(new Date(v.checkInAt ? stayEnds(v) : v.leaveAt).toISOString())}
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground">ID: {KYC_LABEL[v.kyc.status]}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 md:justify-end">
                    {v.status === "expected" && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            void report(
                              changeVisitor(v.id, (x) => checkInVisitor(x, blacklist)),
                              `${v.name} checked in`,
                            )
                          }
                        >
                          Check in
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setDenying(v)}
                        >
                          Deny
                        </Button>
                      </>
                    )}
                    {v.status === "inside" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void report(
                            changeVisitor(v.id, (x) => checkOutVisitor(x)),
                            `${v.name} checked out`,
                          )
                        }
                      >
                        Check out
                      </Button>
                    )}
                    {(v.status === "inside" || v.status === "expected") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Badge for ${v.name}`}
                        onClick={() => showBadge(v)}
                      >
                        Badge
                      </Button>
                    )}
                    {(v.status === "expected" || v.status === "inside") &&
                      v.kyc.status !== "id_seen" && (
                        <Button type="button" size="sm" variant="ghost" onClick={onOpenKyc}>
                          Check ID
                        </Button>
                      )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {rows.length > limit && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setLimit(limit + PAGE)}>
            Show more ({rows.length - limit})
          </Button>
        )}
      </section>

      {week.some((row) => row.some((n) => n > 0)) && (
        <section aria-label="Arrival heatmap" className={opsPanel}>
          <h2 className="text-base font-semibold">When visitors arrive</h2>
          <p className="mb-3 text-sm text-muted-foreground">Check-ins by day and hour.</p>
          <HeatmapGrid
            label="Visitor check-ins by weekday and hour"
            unit="check-ins"
            rows={WEEKDAYS.map((name, i) => ({ name, values: week[i]! }))}
          />
        </section>
      )}

      <BadgeDialog badge={badge} onClose={() => setBadge(null)} />
      {isScanning && (
        <BadgeScanner
          onClose={() => setIsScanning(false)}
          onFound={(code) => {
            setIsScanning(false);
            setFilter("all");
            setFind(code);
          }}
        />
      )}
      <AddVisitorDialog open={isAddOpen} onOpenChange={setIsAddOpen} />
      <ReasonDialog
        title="Deny entry"
        name={denying?.name}
        onClose={() => setDenying(null)}
        onSubmit={(reason) =>
          report(
            changeVisitor(denying!.id, (x) => denyVisitor(x, reason)),
            `${denying!.name} denied`,
          )
        }
      />
    </div>
  );
}

function AddVisitorDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { addVisitor } = useSiteOps();
  const db = useRecordsDb();
  const { facilities, selectedFacility } = useFacilities();
  const [chosenSite, setChosenSite] = useState("");
  // A real location comes first, so a real visitor is not filed under a sample.
  const siteId =
    chosenSite ||
    (selectedFacility ?? facilities.find((f) => !isDemoSite(f)) ?? facilities[0])?.id ||
    "";
  const isSample = isDemoSite({ id: siteId });
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    const when = text("expectedAt");
    const problem = await addVisitor({
      name: text("name"),
      phone: text("phone"),
      company: text("company"),
      purpose: text("purpose"),
      host: text("host"),
      vehicleNumber: text("vehicleNumber"),
      facilityId: text("facilityId"),
      visitorType: text("visitorType") as VisitorType,
      expectedAt: (when ? new Date(when) : new Date()).toISOString(),
    });
    setError(problem);
    if (!problem) onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setError(null);
        setChosenSite("");
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Register visitor</DialogTitle>
          <DialogDescription>
            {isSample
              ? "Sample location: this visitor stays in this browser and is removed with the demo data."
              : db
                ? `These details are saved in ${db.name}.`
                : "Details are saved in this browser only, until Google Sheets is connected."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["name", "Visitor name", "text", true],
                ["phone", "Mobile number", "tel", true],
                ["company", "Company", "text", false],
                ["host", "Meeting", "text", true],
                ["purpose", "Purpose", "text", true],
                ["vehicleNumber", "Vehicle number", "text", false],
              ] as const
            ).map(([name, label, type, required]) => (
              <div key={name} className="space-y-1">
                <Label htmlFor={`visitor-${name}`}>
                  {label}
                  {!required && (
                    <span className="font-normal text-muted-foreground"> (optional)</span>
                  )}
                </Label>
                <Input id={`visitor-${name}`} name={name} type={type} required={required} />
              </div>
            ))}
            <div className="space-y-1">
              <Label htmlFor="visitor-type">Type of visitor</Label>
              <select id="visitor-type" name="visitorType" className={opsSelect}>
                {VISITOR_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="visitor-site">Location</Label>
              <select
                id="visitor-site"
                name="facilityId"
                className={opsSelect}
                value={siteId}
                onChange={(e) => setChosenSite(e.target.value)}
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="visitor-when">
                Expected at
                <span className="font-normal text-muted-foreground"> (empty means now)</span>
              </Label>
              <Input id="visitor-when" name="expectedAt" type="datetime-local" />
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full">
            Register visitor
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
