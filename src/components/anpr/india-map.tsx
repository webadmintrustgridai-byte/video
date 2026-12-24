import { useMemo, useState, type KeyboardEvent } from "react";

import { facilityPosition, INDIA_VIEW, projectIndia, stateAt } from "@/lib/anpr/india-geo";
import { INDIA_STATES } from "@/lib/anpr/india-map-data";
import type { ManufacturingFacility } from "@/lib/anpr/facility-types";

export interface MapSite {
  facility: ManufacturingFacility;
  openAlerts: number;
  criticalAlerts: number;
  vehiclesInside: number;
  people: number;
  /** Null where visitors are not shown. */
  visitorsInside: number | null;
}

const METRICS = [
  { id: "openAlerts", label: "Open alerts" },
  { id: "vehiclesInside", label: "Vehicles inside" },
  { id: "people", label: "People" },
  { id: "visitorsInside", label: "Visitors" },
] as const;
type Metric = (typeof METRICS)[number]["id"];

const pinStatus = (site: MapSite) =>
  site.criticalAlerts > 0
    ? { label: "Critical alert", className: "fill-rose-500" }
    : site.openAlerts > 0
      ? { label: "Open alert", className: "fill-orange-500" }
      : { label: "No alerts", className: "fill-emerald-500" };

export function IndiaMap({
  sites,
  selectedId,
  onSelect,
}: {
  sites: MapSite[];
  selectedId: string | null;
  onSelect: (facilityId: string) => void;
}) {
  const [metric, setMetric] = useState<Metric>("openAlerts");
  const shown = METRICS.filter((m) => sites.some((s) => s[m.id] !== null));
  const metricLabel = METRICS.find((m) => m.id === metric)!.label;

  const placed = useMemo(() => {
    const used = new Map<string, number>();
    return sites.flatMap((site) => {
      const position = facilityPosition(site.facility);
      if (!position) return [];
      const point = projectIndia(position.latitude, position.longitude);
      const state = stateAt(point.x, point.y);
      // Sites in one city would hide each other, so later ones step aside.
      const key = `${Math.round(point.x / 6)}:${Math.round(point.y / 6)}`;
      const n = used.get(key) ?? 0;
      used.set(key, n + 1);
      return [{ site, state, x: point.x + n * 12, y: point.y, approximate: position.approximate }];
    });
  }, [sites]);

  const byState = new Map<string, number>();
  for (const p of placed) {
    if (p.state) byState.set(p.state, (byState.get(p.state) ?? 0) + (p.site[metric] ?? 0));
  }
  const stateMax = Math.max(1, ...byState.values());
  const siteMax = Math.max(1, ...sites.map((s) => s[metric] ?? 0));
  const unplaced = sites.filter((s) => !placed.some((p) => p.site === s));

  const selected = placed.find((p) => p.site.facility.id === selectedId);
  const zoom = 230;
  const viewBox = selected
    ? `${Math.max(0, Math.min(INDIA_VIEW.width - zoom, selected.x - zoom / 2))} ${Math.max(
        0,
        Math.min(INDIA_VIEW.height - zoom, selected.y - zoom / 2),
      )} ${zoom} ${zoom}`
    : `0 0 ${INDIA_VIEW.width} ${INDIA_VIEW.height}`;
  const scale = selected ? zoom / INDIA_VIEW.width : 1;

  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Shade the map by">
        {shown.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={metric === m.id}
            onClick={() => setMetric(m.id)}
            className={`min-h-8 rounded-md border px-2.5 text-xs font-medium ${
              metric === m.id
                ? "border-primary bg-primary/15 text-foreground"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <svg
          viewBox={viewBox}
          role="group"
          aria-label={`Map of India with ${placed.length} sites, shaded by ${metricLabel.toLowerCase()}`}
          className="mx-auto max-h-[520px] w-full"
        >
          {INDIA_STATES.map((state) => {
            const value = byState.get(state.name) ?? 0;
            const share = value === 0 ? 0 : 20 + (value / stateMax) * 60;
            return (
              <path
                key={state.name}
                d={state.path}
                fillRule="evenodd"
                stroke="var(--muted-foreground)"
                strokeOpacity={0.55}
                strokeWidth={0.7 * scale}
                style={{
                  fill: `color-mix(in oklab, var(--series-in) ${share}%, var(--secondary))`,
                }}
              >
                <title>
                  {byState.has(state.name)
                    ? `${state.name}: ${metricLabel.toLowerCase()} ${value}`
                    : state.name}
                </title>
              </path>
            );
          })}
          {placed.map(({ site, x, y, approximate }) => {
            const status = pinStatus(site);
            const radius =
              (6 + Math.sqrt((site[metric] ?? 0) / siteMax) * 9) * Math.max(scale, 0.5);
            const isSelected = site.facility.id === selectedId;
            const choose = () => onSelect(site.facility.id);
            return (
              <g
                key={site.facility.id}
                role="button"
                tabIndex={0}
                aria-label={`${site.facility.name}: ${metricLabel.toLowerCase()} ${site[metric]}, ${status.label.toLowerCase()}`}
                className="cursor-pointer outline-none [&:focus-visible>circle]:stroke-[var(--ring)]"
                onClick={choose}
                onKeyDown={(event: KeyboardEvent) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    choose();
                  }
                }}
              >
                <title>
                  {`${site.facility.name}\n${metricLabel}: ${site[metric]}\n${status.label}${approximate ? "\nShown at the city centre" : ""}`}
                </title>
                <circle
                  cx={x}
                  cy={y}
                  r={radius}
                  className={status.className}
                  stroke="var(--card)"
                  strokeWidth={(isSelected ? 4 : 2) * scale}
                />
              </g>
            );
          })}
        </svg>
        <div className="min-w-0">
          <ul className="divide-y divide-border">
            {[...placed]
              .sort((a, b) => (b.site[metric] ?? 0) - (a.site[metric] ?? 0))
              .map(({ site }) => {
                const status = pinStatus(site);
                return (
                  <li key={site.facility.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(site.facility.id)}
                      aria-pressed={site.facility.id === selectedId}
                      className="flex min-h-11 w-full items-center gap-2.5 rounded-sm px-1 py-1.5 text-left hover:bg-muted/60 aria-pressed:bg-muted"
                    >
                      <svg viewBox="0 0 10 10" className="size-2.5 shrink-0" aria-hidden="true">
                        <circle cx="5" cy="5" r="5" className={status.className} />
                      </svg>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {site.facility.name}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {site.facility.city} · {status.label}
                        </span>
                      </span>
                      <span className="text-sm font-semibold tabular-nums">{site[metric]}</span>
                    </button>
                  </li>
                );
              })}
          </ul>
          {unplaced.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              Not on the map (add a city or coordinates):{" "}
              {unplaced.map((s) => s.facility.name).join(", ")}
            </p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Stronger colour and larger pins mean more. Boundaries:{" "}
            <a
              href="https://github.com/datameet/maps"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              DataMeet
            </a>
            , CC BY 4.0, simplified.
          </p>
        </div>
      </div>
    </div>
  );
}
