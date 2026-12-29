import {
  Ambulance,
  BellRing,
  CircleCheck,
  ClipboardCheck,
  Clock,
  HardHat,
  Package,
  PackageX,
  ShieldAlert,
  Siren,
  TriangleAlert,
  UserCheck,
  Utensils,
  type LucideIcon,
} from "lucide-react";

import type { LocationSummary } from "@/lib/anpr/location-summary";
import { tableOf } from "@/lib/anpr/detail-table";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { siteSummary, type SiteSummary } from "@/lib/anpr/site-safety";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import type { SocPrimaryTab } from "@/lib/anpr/soc-engine";
import { useSiteScope } from "@/lib/anpr/use-site-scope";

import { BarList, ChartPanel, ColumnChart } from "./ops-charts";
import { opsPanel, opsTableBox, opsTableHead, PageHeader, StatRow, type StatTone } from "./ops-ui";

type Count = Exclude<keyof SiteSummary, "facility" | "maxInside" | "emergency">;
/** Each number, and the screen that explains it. `alert` means above zero needs someone. */
const COLUMNS: Array<{
  key: Count;
  label: string;
  tab: SocPrimaryTab;
  icon: LucideIcon;
  tone?: StatTone;
  alert?: boolean;
}> = [
  { key: "inside", label: "Inside", tab: "safety", icon: UserCheck, tone: "navy" },
  { key: "contractors", label: "Contractors", tab: "safety", icon: HardHat, tone: "info" },
  {
    key: "approvals",
    label: "Need approval",
    tab: "visitors",
    icon: ClipboardCheck,
    tone: "warning",
  },
  { key: "overstaying", label: "Overstaying", tab: "safety", icon: Clock, alert: true },
  { key: "alerts", label: "Alerts to answer", tab: "safety", icon: BellRing, alert: true },
  { key: "problems", label: "Rule problems", tab: "compliance", icon: ShieldAlert, alert: true },
  { key: "equipment", label: "Items inside", tab: "equipment", icon: Package, tone: "info" },
  { key: "missing", label: "Items missing", tab: "equipment", icon: PackageX, alert: true },
  { key: "ambulances", label: "Ambulances", tab: "ambulances", icon: Ambulance },
  { key: "meals", label: "Meals today", tab: "canteen", icon: Utensils },
];
const shortName = (name: string) => name.replace(" (Demo)", "");

function SiteState({ site }: { site: SiteSummary }) {
  const [Icon, text, color] = site.emergency
    ? [Siren, "Emergency", "text-red-700 dark:text-red-300"]
    : site.overstaying + site.alerts + site.problems + site.missing > 0
      ? [TriangleAlert, "Needs attention", "text-amber-700 dark:text-amber-300"]
      : [CircleCheck, "In order", "text-emerald-700 dark:text-emerald-300"];
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ${color}`}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {text}
    </span>
  );
}

/** One line for each site, for people who look after all of them. */
export function AllSitesTab({
  locations,
  canOpen,
  onOpen,
}: {
  /** Cameras of each site. */
  locations: LocationSummary[];
  canOpen: (tab: SocPrimaryTab) => boolean;
  /** Opens a screen, for one site or for all that are chosen now. */
  onOpen: (tab: SocPrimaryTab, facilityId?: string) => void;
}) {
  const { visitors } = useSiteOps();
  const safety = useSiteSafety();
  const { facilities, now } = useSiteScope();
  const data = { ...safety, visitors };
  const sites = facilities.map((f) => siteSummary(f, data, now));
  const total = (key: Count) => sites.reduce((sum, s) => sum + s[key], 0);
  const camerasOf = (id: string) => {
    const cameras = locations.find((l) => l.facility.id === id)?.cameras;
    return cameras?.total ? `${cameras.online} of ${cameras.total}` : "None";
  };
  const color = (value: number, alert?: boolean) =>
    alert && value > 0 ? "text-orange-700 dark:text-orange-300" : "";

  return (
    <div className="space-y-5" aria-label="All Sites">
      <PageHeader
        title="All Sites"
        description="Today at every site. Press a number to see the details."
      />
      {sites
        .filter((s) => s.emergency)
        .map((s) => (
          <button
            key={s.facility.id}
            type="button"
            className="block w-full rounded-lg border-2 border-destructive bg-card p-4 text-left font-semibold"
            onClick={() => onOpen("emergency", s.facility.id)}
          >
            Roll call is open at {s.facility.name}
          </button>
        ))}
      <StatRow
        label="Totals"
        stats={COLUMNS.map(({ key, label, tab, icon, tone, alert }) => ({
          label,
          value: total(key),
          details: () =>
            tableOf(sites, [
              ["Site", (s) => s.facility.name],
              ["City", (s) => s.facility.city],
              [label, (s) => s[key]],
            ]),
          icon,
          ...(tone && { tone }),
          alert: Boolean(alert) && total(key) > 0,
          ...(canOpen(tab) && { onClick: () => onOpen(tab) }),
        }))}
      />
      {sites.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-2">
          <ChartPanel title="People inside" note="Against the limit of each site, where one is set">
            <BarList
              items={sites.map((s) => ({
                name: s.facility.name,
                count: s.inside,
                limit: s.maxInside,
              }))}
            />
          </ChartPanel>
          <ChartPanel title="What needs attention" note="Open now, by site">
            <ColumnChart
              labelTitle="Site"
              data={sites.map((s) => ({
                label: shortName(s.facility.name),
                overstaying: s.overstaying,
                problems: s.problems,
                approvals: s.approvals,
              }))}
              series={[
                { key: "overstaying", name: "Overstaying" },
                { key: "problems", name: "Rule problems" },
                { key: "approvals", name: "Need approval" },
              ]}
            />
          </ChartPanel>
        </div>
      )}
      <section aria-label="Each site" className={opsPanel}>
        <h2 className="text-base font-semibold">Each site</h2>
        {sites.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Add a location first.</p>
        ) : (
          <div className={opsTableBox} role="region" aria-label="Sites" tabIndex={0}>
            <table className="w-full text-left text-sm">
              <thead className={opsTableHead}>
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Site
                  </th>
                  {COLUMNS.map((c) => (
                    <th key={c.key} scope="col" className="px-3 py-2 font-medium">
                      {c.label}
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2 font-medium">
                    Cameras online
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sites.map((s) => (
                  <tr key={s.facility.id} className="hover:bg-muted/40">
                    <th scope="row" className="min-w-40 px-3 py-2 font-medium">
                      <button
                        type="button"
                        className="text-left text-primary hover:underline"
                        onClick={() => onOpen("safety", s.facility.id)}
                      >
                        {s.facility.name}
                      </button>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {s.facility.companyName}
                      </span>
                    </th>
                    {COLUMNS.map((c) => (
                      <td
                        key={c.key}
                        className={`px-3 py-2 tabular-nums ${color(s[c.key], c.alert)}`}
                      >
                        {s[c.key]}
                        {c.key === "inside" && s.maxInside !== null && (
                          <span className="text-muted-foreground"> of {s.maxInside}</span>
                        )}
                      </td>
                    ))}
                    <td className="px-3 py-2 tabular-nums">{camerasOf(s.facility.id)}</td>
                    <td className="px-3 py-2">
                      <SiteState site={s} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
