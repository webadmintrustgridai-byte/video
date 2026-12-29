import { ClipboardCheck, Package, PackageSearch, PackageX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/anpr/auth-context";
import { equipmentTable } from "@/lib/anpr/detail-table";
import { downloadCsvFile } from "@/lib/anpr/export-service";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import { toCsv } from "@/lib/anpr/simple-csv";
import { useSiteScope } from "@/lib/anpr/use-site-scope";
import { changeEquipment, type EquipmentItem } from "@/lib/anpr/visit-extra";
import type { VisitorRecord } from "@/lib/anpr/visitor-engine";

import { BarList, ChartPanel, countNames, ShareBar } from "./ops-charts";
import { opsPanel, opsTime, PageHeader, StatRow } from "./ops-ui";
import { itemText } from "./visit-details-dialog";

const LISTS = {
  approval: "Needs approval",
  inside: "Inside",
  missing: "Missing",
  undeclared: "Not declared",
  all: "All",
} as const;
type List = keyof typeof LISTS;
interface Line {
  v: VisitorRecord;
  e: EquipmentItem;
}
const isIn = ({ v, e }: Line, list: List) =>
  list === "all" ||
  (list === "approval"
    ? e.clearance === "waiting" && (v.status === "expected" || v.status === "inside")
    : list === "undeclared"
      ? e.undeclared === true
      : e.status === list);

/** Laptops, tools and other things visitors bring in and must take out again. */
export function EquipmentTab() {
  const { visitors, changeVisitor } = useSiteOps();
  const { log } = useSiteSafety();
  const { isHere, siteName } = useSiteScope();
  const isSupervisor = useAuth().hasRole(["admin", "security_supervisor"]);
  const [list, setList] = useState<List>("inside");
  const lines: Line[] = visitors
    .filter(isHere)
    .flatMap((v) => (v.extra?.equipment ?? []).map((e) => ({ v, e })))
    .sort((a, b) => (b.e.inAt ?? b.v.expectedAt).localeCompare(a.e.inAt ?? a.v.expectedAt));
  const count = (l: List) => lines.filter((x) => isIn(x, l)).length;
  const rows = lines.filter((x) => isIn(x, list));

  const save = async ({ v, e }: Line, change: Partial<EquipmentItem>, what: string) => {
    const error = await changeVisitor(v.id, (x) => changeEquipment(x, e.id, change));
    if (error) return void toast.error(error);
    toast.success("Saved");
    log("EQUIPMENT_CHANGE", "VISIT", v.id, `${v.name}: ${itemText(e)} ${what}`);
  };

  return (
    <div className="space-y-5" aria-label="Equipment">
      <PageHeader
        title="Equipment"
        description="What visitors and contractors brought in, and what is still inside."
        action={
          rows.length > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                downloadCsvFile(
                  "equipment",
                  toCsv([
                    ["Name", "Company", "Site", "Item", "Status", "In", "Out"],
                    ...rows.map(({ v, e }) => [
                      v.name,
                      v.company,
                      siteName(v.facilityId),
                      itemText(e),
                      e.status,
                      e.inAt ?? "",
                      e.outAt ?? "",
                    ]),
                  ]),
                )
              }
            >
              Download list
            </Button>
          )
        }
      />
      <StatRow
        label="Equipment figures"
        stats={[
          {
            label: "Inside",
            details: () =>
              equipmentTable(
                lines.filter((l) => isIn(l, "inside")),
                siteName,
              ),
            value: count("inside"),
            note: "kinds of item",
            icon: Package,
            tone: "navy",
          },
          {
            label: "Needs approval",
            details: () =>
              equipmentTable(
                lines.filter((l) => isIn(l, "approval")),
                siteName,
              ),
            value: count("approval"),
            icon: ClipboardCheck,
            tone: "warning",
          },
          {
            label: "Missing",
            details: () =>
              equipmentTable(
                lines.filter((l) => isIn(l, "missing")),
                siteName,
              ),
            value: count("missing"),
            alert: count("missing") > 0,
            icon: PackageX,
          },
          {
            label: "Not declared",
            details: () =>
              equipmentTable(
                lines.filter((l) => isIn(l, "undeclared")),
                siteName,
              ),
            value: count("undeclared"),
            note: "found at the gate",
            icon: PackageSearch,
            tone: "info",
          },
        ]}
      />
      {lines.length > 0 && (
        <div className="grid gap-5 md:grid-cols-2">
          <ChartPanel title="Where items are now" note="Everything that was brought in">
            <ShareBar
              empty="No items were brought in yet."
              parts={[
                { label: "Inside", count: count("inside"), tone: "info" },
                {
                  label: "Taken out",
                  count: lines.filter((x) => x.e.status === "returned").length,
                  tone: "success",
                },
                { label: "Missing", count: count("missing"), tone: "critical" },
              ]}
            />
          </ChartPanel>
          <ChartPanel title="Items inside by site">
            <BarList
              empty="No items are inside."
              items={countNames(
                lines.filter((x) => isIn(x, "inside")).map((x) => siteName(x.v.facilityId)),
              )}
            />
          </ChartPanel>
        </div>
      )}
      <section aria-label="Equipment list" className={opsPanel}>
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
          {(Object.keys(LISTS) as List[]).map((id) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={id === list ? "default" : "outline"}
              aria-pressed={id === list}
              onClick={() => setList(id)}
            >
              {LISTS[id]} ({count(id)})
            </Button>
          ))}
        </div>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border text-sm">
            {rows.slice(0, 100).map((line) => {
              const { v, e } = line;
              const isLate = e.status === "inside" && v.status === "left";
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  {e.photo && (
                    <img
                      src={e.photo}
                      alt={`Photo of the ${e.kind.toLowerCase()} of ${v.name}`}
                      className="h-14 w-20 shrink-0 rounded-md border border-border bg-white object-contain"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {itemText(e)}
                      {v.demo && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">Demo</span>
                      )}
                    </p>
                    <p className="text-muted-foreground">
                      {[
                        v.name,
                        v.company,
                        siteName(v.facilityId),
                        e.inAt && `in ${opsTime(e.inAt)}`,
                        e.outAt && `out ${opsTime(e.outAt)}`,
                        e.undeclared && "not declared before",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {isLate && (
                      <p className="font-medium text-orange-700 dark:text-orange-300">
                        The person left, but this item was not checked out
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    {isIn(line, "approval") && isSupervisor && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void save(line, { clearance: "approved" }, "allowed")}
                        >
                          Allow
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void save(line, { clearance: "refused" }, "not allowed")}
                        >
                          Do not allow
                        </Button>
                      </>
                    )}
                    {(e.status === "missing" || e.status === "inside") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          void save(
                            line,
                            { status: "returned", outAt: new Date().toISOString() },
                            "taken out",
                          )
                        }
                      >
                        {e.status === "missing" ? "Found and taken out" : "Taken out"}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
