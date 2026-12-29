import { CalendarClock, CircleCheck, CircleX, ClipboardCheck, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { detailTime, tableOf, visitorTable } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import {
  PERSON_LABEL,
  visitorAppUrl,
  type Registration,
  type RegistrationDetails,
} from "@/lib/anpr/registration";
import { useRegistrations } from "@/lib/anpr/registrations-context";
import { useSettings } from "@/lib/anpr/settings-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import type { VisitExtra } from "@/lib/anpr/visit-extra";

import { BarList, ChartPanel, countNames } from "./ops-charts";
import { EmptyState, opsPanel, opsTime, PageHeader, StatRow, SubTabs } from "./ops-ui";
import { ReasonDialog } from "./reason-dialog";
import { RegistrationLinks } from "./registration-links";
import { VisitCalendar } from "./visit-calendar";
import { AreaChoice, itemText, VisitDetailsDialog } from "./visit-details-dialog";

type Filter = "waiting" | "approved" | "refused";
const FILTERS: Record<Filter, string> = {
  waiting: "Waiting",
  approved: "Approved",
  refused: "Not approved",
};
const inFilter = (r: Registration, filter: Filter) =>
  filter === "waiting" ? r.status === "waiting" || r.pending !== null : r.status === filter;

/** Approving contractors and employees before they come, and the link each location shares. */
export function RegistrationsTab() {
  const { registrations, isSample, loadError, review } = useRegistrations();
  const { facilities, selectedFacility } = useFacilities();
  const [filter, setFilter] = useState<Filter>("waiting");
  const [refusing, setRefusing] = useState<Registration | null>(null);
  /** Areas ticked before pressing Approve. */
  const [zones, setZones] = useState<Record<string, NonNullable<VisitExtra["zones"]>>>({});
  const here = registrations.filter(
    (r) =>
      r.person_type !== "visitor" && (!selectedFacility || r.facility_id === selectedFacility.id),
  );
  const rows = here.filter((r) => inFilter(r, filter));
  const count = (f: Filter) => here.filter((r) => inFilter(r, f)).length;

  const [view, setView] = useState<"list" | "calendar">("list");
  const [openVisit, setOpenVisit] = useState<string | null>(null);
  const { config } = useSettings();
  const [now] = useState(() => Date.now());
  const siteName = (id: string) => facilities.find((f) => f.id === id)?.name ?? "No location";
  const planned = useSiteOps().visitors.filter(
    (v) => v.status === "expected" && (!selectedFacility || v.facilityId === selectedFacility.id),
  );
  const nextWeek = planned.filter((v) => {
    const at = Date.parse(v.expectedAt);
    return at >= now && at <= now + 7 * 86_400_000;
  });

  const decide = async (r: Registration, approve: boolean, note?: string) => {
    const error = await review(r, approve, note, approve ? zones[r.id] : undefined);
    if (error) toast.error(error);
    else toast.success(approve ? `${r.name} approved` : `${r.name} not approved`);
    return !error;
  };

  const peopleTable = (f: Filter) =>
    tableOf(
      here.filter((r) => inFilter(r, f)),
      [
        ["Name", (r) => r.name],
        ["Company", (r) => r.company],
        ["Pass", (r) => r.pass_number],
        ["Site", (r) => siteName(r.facility_id)],
        ["Kind", (r) => r.person_type],
        ["Status", (r) => r.status],
        ["Sent", (r) => detailTime(r.created_at)],
        ["Answered by", (r) => r.reviewed_by],
      ],
    );

  return (
    <div className="space-y-5" aria-label="Pre-registrations">
      <PageHeader
        title="Pre-registrations"
        description="Contractors who need approval. Visitors are in Visitor Tracking, also when a site approves them first."
      />
      {isSample && (
        <p role="note" className={`${opsPanel} text-sm`}>
          These are samples.{" "}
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
      <StatRow
        label="Registration figures"
        stats={[
          {
            label: "Waiting",
            details: () => peopleTable("waiting"),
            value: count("waiting"),
            note: "need your answer",
            icon: ClipboardCheck,
            tone: "warning",
            onClick: () => setFilter("waiting"),
          },
          {
            label: "Approved",
            details: () => peopleTable("approved"),
            value: count("approved"),
            icon: CircleCheck,
            tone: "success",
            onClick: () => setFilter("approved"),
          },
          {
            label: "Not approved",
            details: () => peopleTable("refused"),
            value: count("refused"),
            icon: CircleX,
            onClick: () => setFilter("refused"),
          },
          {
            label: "Visits planned",
            details: () => visitorTable(nextWeek, siteName),
            value: nextWeek.length,
            note: "next 7 days",
            icon: CalendarClock,
            tone: "info",
            onClick: () => setView("calendar"),
          },
        ]}
      />
      <RegistrationLinks />
      <SubTabs
        label="Show as"
        tabs={[
          ["list", "Approvals"],
          ["calendar", "Calendar"],
        ]}
        value={view}
        onChange={setView}
      />
      {view === "calendar" && (
        <section aria-label="Planned visits" className={opsPanel}>
          <h2 className="text-base font-semibold">Planned visits</h2>
          <VisitCalendar
            visitors={planned}
            timeZone={config.timezone || "Asia/Kolkata"}
            now={now}
            onOpen={(v) => setOpenVisit(v.id)}
          />
        </section>
      )}
      <VisitDetailsDialog visitorId={openVisit} onClose={() => setOpenVisit(null)} />
      {view === "list" && here.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2">
          <ChartPanel title="Waiting by site">
            <BarList
              empty="Nobody is waiting."
              items={countNames(
                here.filter((r) => inFilter(r, "waiting")).map((r) => siteName(r.facility_id)),
              )}
            />
          </ChartPanel>
          <ChartPanel title="Coming in the next 7 days" note="Planned visits, by site">
            <BarList
              empty="No visits planned."
              items={countNames(nextWeek.map((v) => siteName(v.facilityId)))}
            />
          </ChartPanel>
        </div>
      )}
      <section aria-label="Registrations" className={opsPanel} hidden={view !== "list"}>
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
              {FILTERS[f]} ({count(f)})
            </Button>
          ))}
        </div>
        {rows.length === 0 ? (
          <div className="mt-3">
            <EmptyState icon={UserRound} title="Nobody here." />
          </div>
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
                      PERSON_LABEL[r.person_type],
                      r.phone,
                      facilities.find((f) => f.id === r.facility_id)?.name,
                      `pass ${r.pass_number}`,
                      `sent ${opsTime(r.created_at)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <Details d={r} />
                  {r.pending && filter === "waiting" && (
                    <div className="rounded-md border border-border p-2">
                      <p className="font-medium">Wants to change to</p>
                      <Details d={r.pending} />
                    </div>
                  )}
                  {r.review_note && <p>Reason given: {r.review_note}</p>}
                  {filter === "waiting" &&
                    r.person_type === "contractor" &&
                    facilities.some((f) => f.id === r.facility_id && f.locations.length > 0) && (
                      <details>
                        <summary className="min-h-8 cursor-pointer font-medium">
                          Areas they may enter
                        </summary>
                        <AreaChoice
                          facilityId={r.facility_id}
                          value={zones[r.id] ?? r.extra?.zones ?? []}
                          onChange={(next) => setZones({ ...zones, [r.id]: next })}
                        />
                      </details>
                    )}
                </div>
                {filter === "waiting" && (
                  <div className="flex shrink-0 flex-wrap gap-2">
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

function Details({ d }: { d: RegistrationDetails }) {
  return (
    <>
      <p>
        <span className="font-medium">{d.vehicle_number || "No vehicle"}</span>
        {[
          d.vehicle_type,
          d.company || d.department,
          d.extra?.department && `for ${d.extra.department}`,
          d.employee_number && `No. ${d.employee_number}`,
        ]
          .filter(Boolean)
          .map((t) => ` · ${t}`)}
      </p>
      <p className="text-muted-foreground">
        {[
          d.licence_last4 &&
            `Licence ends in ${d.licence_last4}, valid until ${d.licence_valid_until}`,
          d.work_from && `Work ${d.work_from} to ${d.work_until}`,
          d.host && `${d.purpose}, meeting ${d.host}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {d.extra?.equipment?.length ? (
        <p className="text-muted-foreground">Brings {d.extra.equipment.map(itemText).join("; ")}</p>
      ) : null}
    </>
  );
}
