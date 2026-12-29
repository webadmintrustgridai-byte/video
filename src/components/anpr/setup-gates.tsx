import { Car, DoorOpen, ExternalLink, MapPin, Plus, Trash2, UserCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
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
import { useFacilities } from "@/lib/anpr/facility-context";
import type { ManufacturingFacility } from "@/lib/anpr/facility-types";
import {
  areaOf,
  gatesOf,
  inMetres,
  mapLink,
  positionText,
  readPosition,
  type Position,
  type SiteGate,
} from "@/lib/anpr/site-gates";
import { rulesOf } from "@/lib/anpr/site-rules";
import { newUuid } from "@/lib/anpr/uuid";

import { Field, Problem } from "./form-field";
import { EmptyState, opsPanel, PageHeader } from "./ops-ui";
import { NoSite, PositionField, SitePicker, useSite } from "./setup-parts";

const NEW_GATE = { name: "", visitors: true, vehicles: true, directions: "", position: "" };

/** The gates of one location, which of them visitors may use, and the boundary around it. */
export function Gates({ onAddSite }: { onAddSite: () => void }) {
  const { site } = useSite();
  const { updateFacility } = useFacilities();
  const [editing, setEditing] = useState<(typeof NEW_GATE & { id?: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!site) return <NoSite onAdd={onAddSite} />;
  const gates = gatesOf(site);
  const forVisitors = gates.filter((g) => g.visitors);

  const keep = (patch: Partial<ManufacturingFacility["rules"]>) =>
    updateFacility({
      ...site,
      rules: { ...rulesOf(site), ...patch },
      updatedAt: new Date().toISOString(),
    });
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const name = editing.name.trim();
    if (gates.some((g) => g.id !== editing.id && g.name.toLowerCase() === name.toLowerCase())) {
      return setError("This location already has a gate with that name");
    }
    const position = readPosition(editing.position);
    if (editing.position.trim() && !position) {
      return setError("Write the map position like this: 12.971600, 80.220900");
    }
    const gate: SiteGate = {
      id: editing.id ?? `GATE-${newUuid()}`,
      name,
      visitors: editing.visitors,
      vehicles: editing.vehicles,
      directions: editing.directions.trim(),
      ...(position ? { position } : {}),
    };
    await keep({
      gates: editing.id ? gates.map((g) => (g.id === gate.id ? gate : g)) : [...gates, gate],
    });
    setEditing(null);
  };
  const start = (gate?: SiteGate) => {
    setError(null);
    setEditing(gate ? { ...gate, position: positionText(gate.position) } : NEW_GATE);
  };

  return (
    <>
      <PageHeader
        title="Gates"
        description="Every gate of the location, and which ones visitors may use."
        action={
          <>
            <SitePicker />
            <Button type="button" onClick={() => start()}>
              <Plus className="size-4" aria-hidden="true" />
              Add a gate
            </Button>
          </>
        }
      />
      {gates.length > 0 && (
        <p
          role="status"
          className={`${opsPanel} text-sm ${forVisitors.length === 0 ? "text-amber-800 dark:text-amber-300" : ""}`}
        >
          {forVisitors.length === 0 ? (
            "No gate is open to visitors, so their pass cannot say where to come in."
          ) : (
            <>
              Visitors of {site.name} see on their form and pass:{" "}
              <strong>Enter by {forVisitors.map((g) => g.name).join(" or ")}</strong>
            </>
          )}
        </p>
      )}
      {gates.length === 0 ? (
        <EmptyState
          icon={DoorOpen}
          title={`${site.name} has no gates yet`}
          description="Add the main gate first. Visitors are told which gate to use."
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {gates.map((g) => (
            <li key={g.id} className={`${opsPanel} flex flex-col gap-3`}>
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <DoorOpen className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="break-words font-semibold">{g.name}</h2>
                  {g.directions && (
                    <p className="break-words text-sm text-muted-foreground">{g.directions}</p>
                  )}
                </div>
              </div>
              <ul className="space-y-1 text-sm">
                <li className="flex items-center gap-2">
                  <UserCheck className="size-4 text-muted-foreground" aria-hidden="true" />
                  {g.visitors ? "Visitors may use it" : "Not for visitors"}
                </li>
                <li className="flex items-center gap-2">
                  <Car className="size-4 text-muted-foreground" aria-hidden="true" />
                  {g.vehicles ? "People and vehicles" : "On foot only"}
                </li>
                {g.position && (
                  <li className="flex items-center gap-2">
                    <MapPin className="size-4 text-muted-foreground" aria-hidden="true" />
                    <MapA position={g.position} label={`${g.name} on the map`} />
                  </li>
                )}
              </ul>
              <div className="mt-auto flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9"
                  aria-label={`Change ${g.name}`}
                  onClick={() => start(g)}
                >
                  Change
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-9"
                  aria-label={`Remove ${g.name}`}
                  onClick={() => void keep({ gates: gates.filter((x) => x.id !== g.id) })}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Boundary key={site.id} site={site} onSave={(perimeter) => void keep({ perimeter })} />
      <Dialog open={editing !== null} onOpenChange={(isOpen) => !isOpen && setEditing(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Change the gate" : "Add a gate"}</DialogTitle>
            <DialogDescription>Visitors only hear about gates they may use.</DialogDescription>
          </DialogHeader>
          {editing && (
            <form onSubmit={(e) => void save(e)} className="space-y-4">
              <Field name="gate-name" label="Gate name">
                <Input
                  id="reg-gate-name"
                  required
                  maxLength={60}
                  className="h-11"
                  placeholder="Main gate"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                />
              </Field>
              {(
                [
                  ["visitors", "Visitors may use this gate"],
                  ["vehicles", "Vehicles can enter here"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex min-h-11 items-center gap-3 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="size-5 accent-primary"
                    checked={editing[key]}
                    onChange={(e) => setEditing({ ...editing, [key]: e.target.checked })}
                  />
                  {label}
                </label>
              ))}
              <Field name="gate-directions" label="How to find it (optional)">
                <Input
                  id="reg-gate-directions"
                  maxLength={160}
                  className="h-11"
                  placeholder="Opposite the bus stop"
                  value={editing.directions}
                  onChange={(e) => setEditing({ ...editing, directions: e.target.value })}
                />
              </Field>
              <PositionField
                name="gate-position"
                label="Map position (optional)"
                value={editing.position}
                onChange={(position) => setEditing({ ...editing, position })}
              />
              <Problem text={error} />
              <Button type="submit" className="h-11 w-full">
                Save gate
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export const MapA = ({ position, label }: { position: Position; label: string }) => (
  <a
    href={mapLink(position)}
    target="_blank"
    rel="noreferrer"
    className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
  >
    {label}
    <ExternalLink className="size-3.5" aria-hidden="true" />
  </a>
);

/** Walk around the site and add each corner, or type the corners. */
function Boundary({
  site,
  onSave,
}: {
  site: ManufacturingFacility;
  onSave: (corners: Position[]) => void;
}) {
  const corners = site.rules?.perimeter ?? [];
  const [typed, setTyped] = useState("");
  const gates = gatesOf(site).filter((g) => g.position);
  const add = () => {
    const next = readPosition(typed);
    if (!next) {
      toast.error("Write the corner like this: 12.971600, 80.220900");
      return;
    }
    onSave([...corners, next]);
    setTyped("");
  };
  const size = areaOf(corners);

  return (
    <section aria-label="Boundary" className={`${opsPanel} space-y-3`}>
      <div>
        <h2 className="text-base font-semibold">Boundary of the site</h2>
        <p className="text-sm text-muted-foreground">
          For a big campus. Walk to each corner in order, press I am here, then Add corner.
        </p>
      </div>
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,28rem)_auto] sm:justify-start">
        <PositionField name="corner" label="Next corner" value={typed} onChange={setTyped} />
        <Button type="button" className="h-11" disabled={!typed.trim()} onClick={add}>
          <Plus className="size-4" aria-hidden="true" />
          Add corner
        </Button>
      </div>
      {corners.length > 0 && (
        <div className="flex flex-wrap items-center gap-4">
          <BoundaryPicture corners={corners} gates={gates} />
          <div className="space-y-2 text-sm">
            <p>
              <strong>{corners.length}</strong> corners
              {corners.length > 2 && (
                <>
                  {" "}
                  · about <strong>{Math.round(size).toLocaleString("en-IN")}</strong> square metres
                  ({(size / 4046.86).toFixed(1)} acres)
                </>
              )}
            </p>
            {corners.length < 3 && <p className="text-muted-foreground">Add at least 3 corners.</p>}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9"
                onClick={() => onSave(corners.slice(0, -1))}
              >
                Remove last corner
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-9"
                onClick={() => onSave([])}
              >
                Start again
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function BoundaryPicture({ corners, gates }: { corners: Position[]; gates: SiteGate[] }) {
  const points = inMetres(corners);
  const marks = inMetres(
    gates.map((g) => g.position!),
    corners[0],
  );
  const all = [...points, ...marks];
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.max(...ys);
  const size = Math.max(Math.max(...xs) - left, top - Math.min(...ys), 1);
  const at = ([x, y]: [number, number]) =>
    [10 + ((x - left) / size) * 180, 10 + ((top - y) / size) * 180] as const;
  return (
    <svg
      role="img"
      aria-label={`Boundary with ${corners.length} corners and ${gates.length} gates`}
      viewBox="0 0 200 200"
      className="size-52 shrink-0 rounded-lg border border-border bg-muted/40 text-primary"
    >
      <polygon
        points={points.map((p) => at(p).join(",")).join(" ")}
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={2}
      />
      {marks.map((p, i) => {
        const [x, y] = at(p);
        return (
          <circle key={gates[i]!.id} cx={x} cy={y} r={5} className="fill-amber-500">
            <title>{gates[i]!.name}</title>
          </circle>
        );
      })}
    </svg>
  );
}
