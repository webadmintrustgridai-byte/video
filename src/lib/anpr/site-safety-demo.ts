import { mealPlanId, type AmbulanceTrip, type MealPlan } from "./site-safety";
import { indiaClock } from "./site-rules";
import type { AccessEvent, Permit } from "./visit-extra";
import { addDays } from "./visit-tracking";
import type { VisitorRecord } from "./visitor-engine";

/** Sample records for the sample visitors. All of them are marked as samples. */
export function demoSafety(stamp: string, visitors: VisitorRecord[], now = Date.now()) {
  const events: AccessEvent[] = [];
  const permits: Permit[] = [];
  const trips: AmbulanceTrip[] = [];
  const plans: MealPlan[] = [];
  if (!stamp) return { events, permits, trips, plans };

  const hour = 3_600_000;
  const { day } = indiaClock(now);
  const at = (hoursAgo: number) => new Date(now - hoursAgo * hour).toISOString();
  const sites = [...new Set(visitors.map((v) => v.facilityId))];
  sites.forEach((facilityId, f) => {
    const base = { facilityId, demo: true as const };
    const id = (n: string) => `demo-${stamp}-${f}-${n}`;
    const here = visitors.filter((v) => v.facilityId === facilityId);
    here
      .filter((v) => v.status === "inside" && v.extra?.zones?.[0])
      .forEach((v, i) => {
        const zone = v.extra!.zones![0]!;
        events.push({
          ...base,
          id: id(`event-${i}`),
          visitorId: v.id,
          visitorName: v.name,
          zoneId: zone.id,
          zoneName: zone.name,
          kind: "in",
          at: new Date(Date.parse(v.checkInAt!) + 10 * 60_000).toISOString(),
          by: "Demo officer",
          reason: "",
        });
      });
    const contractor = here.find((v) => v.extra?.category === "contractor");
    permits.push({
      ...base,
      id: id("permit"),
      phone: contractor?.phone ?? "",
      name: contractor?.name ?? "Sample Visitor C",
      kind: "Safety induction",
      number: `SAMPLE-${f + 1}`,
      issuedBy: "Sample safety officer",
      validFrom: addDays(day, -20),
      // The first site's permit has run out, to show what that looks like.
      validUntil: addDays(day, f === 0 ? -1 : 160),
    });
    for (let i = 0; i < 9; i++) {
      const start = i === 0 ? 0.4 : i * 41 + f * 5;
      trips.push({
        ...base,
        id: id(`trip-${i}`),
        kind: i % 4 === 3 ? "Fire vehicle" : "Ambulance",
        vehicleNumber: `TN00AM000${i}`,
        provider: "Sample hospital",
        place: i % 2 ? "Production Area" : "Administration",
        calledAt: at(start + 0.3),
        arrivedAt: at(start),
        leftAt: i === 0 ? null : at(start - 0.3 - (i % 3) * 0.2),
        cancelledAt: null,
        by: "Demo officer",
        source: "guard",
      });
    }
    plans.push({
      ...base,
      id: mealPlanId(facilityId, day),
      day,
      employees: { breakfast: 40, lunch: 120, dinner: 25, refreshments: 120 },
      sentAt: null,
      sentBy: "",
    });
  });
  return { events, permits, trips, plans };
}
