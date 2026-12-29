import { Coffee, Cookie, Moon, Soup, Utensils, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/anpr/auth-context";
import { tableOf } from "@/lib/anpr/detail-table";
import { downloadCsvFile } from "@/lib/anpr/export-service";
import type { ManufacturingFacility } from "@/lib/anpr/facility-types";
import { canteenTotals, mealPlanId } from "@/lib/anpr/site-safety";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { indiaClock, rulesOf } from "@/lib/anpr/site-rules";
import { toCsv } from "@/lib/anpr/simple-csv";
import { useSiteScope } from "@/lib/anpr/use-site-scope";
import { MEAL_LABEL, mealText, messageLinks } from "@/lib/anpr/visit-extra";

import { Field } from "./form-field";
import { BarList, ChartPanel, ColumnChart } from "./ops-charts";
import { opsPanel, opsTime, PageHeader, StatRow } from "./ops-ui";

const MEAL_ICON: Record<keyof typeof MEAL_LABEL, LucideIcon> = {
  breakfast: Coffee,
  lunch: Soup,
  refreshments: Cookie,
  dinner: Moon,
};

/** How many meals each kitchen must make on one day. */
export function CanteenTab() {
  const { visitors } = useSiteOps();
  const { plans } = useSiteSafety();
  const { facilities, isHere, now } = useSiteScope();
  const [day, setDay] = useState(() => indiaClock(now).day);
  const sum = canteenTotals(visitors.filter(isHere), plans.filter(isHere), day);
  return (
    <div className="space-y-5" aria-label="Canteen">
      <PageHeader
        title="Canteen"
        description="Tea and snacks are ready for every visitor, unless they said no. Meals are only for those who asked. Only approved visits are counted."
        action={
          <Field name="meal-day" label="Day">
            <Input
              id="reg-meal-day"
              type="date"
              value={day}
              onChange={(e) => e.target.value && setDay(e.target.value)}
            />
          </Field>
        }
      />
      <StatRow
        label="Food and drinks"
        stats={[
          {
            label: "All meals",
            details: () =>
              tableOf(
                sum.rows.filter((r) => r.meal !== "refreshments"),
                [
                  ["Meal", (r) => MEAL_LABEL[r.meal]],
                  ["Employees", (r) => r.employees],
                  ["Visitors", (r) => r.visitors],
                  ["Contractors", (r) => r.contractors],
                  ["Total", (r) => r.total],
                ],
              ),
            value: sum.total,
            note: "Breakfast, lunch and dinner",
            icon: Utensils,
            tone: "navy",
          },
          ...sum.rows.map((r) => ({
            label: MEAL_LABEL[r.meal],

            details: () => ({
              columns: ["For", "Meals"],
              rows: [
                ["Employees", r.employees],
                ["Visitors", r.visitors],
                ["Contractors", r.contractors],
              ],
            }),
            value: r.total,
            icon: MEAL_ICON[r.meal],
            note: `${r.visitors + r.contractors} for visitors and contractors`,
          })),
        ]}
      />
      <div className="grid gap-5 lg:grid-cols-2">
        <ChartPanel title="Who eats when" note="All kitchens chosen above">
          <ColumnChart
            stacked
            labelTitle="Meal"
            data={sum.rows.map((r) => ({
              label: MEAL_LABEL[r.meal],
              employees: r.employees,
              visitors: r.visitors,
              contractors: r.contractors,
            }))}
            series={[
              { key: "employees", name: "Employees" },
              { key: "visitors", name: "Visitors" },
              { key: "contractors", name: "Contractors" },
            ]}
          />
        </ChartPanel>
        <ChartPanel title="Meals by site" note="Breakfast, lunch and dinner">
          <BarList
            items={facilities.map((f) => ({
              name: f.name,
              count: canteenTotals(
                visitors.filter((v) => v.facilityId === f.id),
                plans.filter((p) => p.facilityId === f.id),
                day,
              ).total,
            }))}
          />
        </ChartPanel>
      </div>
      {facilities.map((f) => (
        <Kitchen key={`${f.id}-${day}`} facility={f} day={day} />
      ))}
    </div>
  );
}

function Kitchen({ facility, day }: { facility: ManufacturingFacility; day: string }) {
  const { visitors } = useSiteOps();
  const { plans, saveMeals } = useSiteSafety();
  const me = useAuth().currentUser?.fullName ?? "Staff";
  const plan = plans.find((p) => p.id === mealPlanId(facility.id, day));
  const { rows, people } = canteenTotals(
    visitors.filter((v) => v.facilityId === facility.id),
    plan ? [plan] : [],
    day,
  );
  const { canteen } = rulesOf(facility);
  const text = [
    `Meals for ${facility.name} on ${day}`,
    ...rows.map(
      (r) =>
        `${MEAL_LABEL[r.meal]}: ${r.total} (employees ${r.employees}, visitors ${r.visitors}, contractors ${r.contractors})`,
    ),
  ].join("\n");
  const links = Object.entries(messageLinks(canteen, text, `Meals on ${day}`)).filter(
    ([, href]) => href,
  );

  return (
    <section aria-label={facility.name} className={opsPanel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{facility.name}</h2>
        <div className="flex flex-wrap gap-2">
          {links.map(([channel, href]) => (
            <Button key={channel} asChild size="sm" variant="outline">
              <a
                href={href!}
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  saveMeals(facility.id, day, { sentAt: new Date().toISOString(), sentBy: me })
                }
              >
                Send by {channel}
              </a>
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              downloadCsvFile(
                `meals-${day}`,
                toCsv([
                  ["Meal", "Employees", "Visitors", "Contractors", "Total"],
                  ...rows.map((r) => [
                    MEAL_LABEL[r.meal],
                    r.employees,
                    r.visitors,
                    r.contractors,
                    r.total,
                  ]),
                ]),
              )
            }
          >
            Download
          </Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        {plan?.sentAt
          ? `Opened for the kitchen by ${plan.sentBy}, ${opsTime(plan.sentAt)}`
          : links.length === 0
            ? "Add the kitchen's phone or email under Site Rules to send this."
            : "Not sent to the kitchen yet"}
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              {["Meal", "Employees", "Visitors", "Contractors", "Total"].map((h) => (
                <th key={h} scope="col" className="px-2 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.meal}>
                <th scope="row" className="px-2 py-1.5 font-medium">
                  {MEAL_LABEL[r.meal]}
                </th>
                <td className="px-2 py-1.5">
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={99999}
                    aria-label={`Employees, ${MEAL_LABEL[r.meal]}`}
                    className="h-9 w-24"
                    defaultValue={r.employees}
                    onBlur={(e) => {
                      const count = Math.max(0, Math.round(Number(e.target.value) || 0));
                      if (count !== r.employees) {
                        saveMeals(facility.id, day, {
                          employees: { ...plan?.employees, [r.meal]: count },
                        });
                      }
                    }}
                  />
                </td>
                <td className="px-2 py-1.5 tabular-nums">{r.visitors}</td>
                <td className="px-2 py-1.5 tabular-nums">{r.contractors}</td>
                <td className="px-2 py-1.5 font-semibold tabular-nums">{r.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {people.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="min-h-8 cursor-pointer font-medium">
            What each visitor and contractor gets ({people.length})
          </summary>
          <ul className="mt-1 space-y-1">
            {people.map((v) => (
              <li key={v.id}>
                <span className="font-medium">{v.name}</span>
                <span className="text-muted-foreground"> {mealText(v.extra ?? {})}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
