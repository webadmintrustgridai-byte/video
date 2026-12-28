import {
  Ambulance,
  Camera,
  Car,
  DoorOpen,
  IdCard,
  Siren,
  UserCheck,
  Video,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useOpenAlerts, type OpenAlert } from "@/lib/anpr/use-open-alerts";

export interface HomeTile {
  title: string;
  text: string;
  icon: LucideIcon;
  onOpen: () => void;
}

export function HomeTiles({ tiles }: { tiles: HomeTile[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
      {tiles.map(({ title, text, icon: Icon, onOpen }) => (
        <button
          key={title}
          type="button"
          onClick={onOpen}
          className="group flex min-h-32 flex-col items-start justify-between gap-3 rounded-xl border border-border/80 bg-card p-4 text-left shadow-xs transition-all hover:border-primary/60 hover:shadow-sm active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
            <Icon className="size-5" aria-hidden="true" />
          </span>
          <span className="space-y-0.5">
            <span className="block font-semibold text-foreground">{title}</span>
            <span className="block text-xs leading-snug text-muted-foreground sm:text-sm">
              {text}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

export function AlertList({ alerts }: { alerts: OpenAlert[] }) {
  if (alerts.length === 0) {
    return <p className="rounded-lg border border-border bg-card p-4 text-sm">Nothing new.</p>;
  }
  return (
    <ul className="space-y-3">
      {alerts.map((a) => (
        <li
          key={a.id}
          className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-1">
            <p className="font-semibold">{a.title}</p>
            <p className="text-sm">{a.text}</p>
            <p className="text-sm text-muted-foreground">
              {a.place} · {new Date(a.at).toLocaleString("en-IN")}
            </p>
          </div>
          <Button type="button" variant="outline" className="h-11 shrink-0" onClick={a.markSeen}>
            Mark as seen
          </Button>
        </li>
      ))}
    </ul>
  );
}

export type GuardScreen =
  "visitors" | "ids" | "areas" | "ambulances" | "emergency" | "plates" | "cameras" | "capture";

/** The first screen for a guard: only the jobs done at a gate. */
export function GuardHome({ onOpen }: { onOpen: (screen: GuardScreen) => void }) {
  const { visitors } = useSiteOps();
  const { activeVisits } = useRegistry();
  const { selectedFacility } = useFacilities();
  const alerts = useOpenAlerts();
  const here = visitors.filter((v) => !selectedFacility || v.facilityId === selectedFacility.id);
  const count = (status: string) => here.filter((v) => v.status === status).length;

  const jobs: [GuardScreen, string, string, LucideIcon][] = [
    ["visitors", "Visitors", `${count("inside")} inside, ${count("expected")} expected`, UserCheck],
    ["ids", "Check an ID", "Record that you saw it", IdCard],
    ["areas", "Areas", "Who goes in and out", DoorOpen],
    ["ambulances", "Ambulance", "Coming, inside or gone", Ambulance],
    ["emergency", "Emergency", "Count everyone inside", Siren],
    ["plates", "Check a vehicle", `${activeVisits.length} inside, all sites`, Car],
    ["cameras", "Live cameras", "Watch the gates", Video],
    ["capture", "Photo or video", "Record something at the gate", Camera],
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">What do you need to do?</h1>
      <HomeTiles
        tiles={jobs.map(([id, title, text, icon]) => ({
          title,
          text,
          icon,
          onOpen: () => onOpen(id),
        }))}
      />
      <section aria-labelledby="guard-alerts" className="space-y-3">
        <h2 id="guard-alerts" className="text-lg font-semibold">
          Alerts to look at{alerts.length > 0 && ` (${alerts.length})`}
        </h2>
        <AlertList alerts={alerts} />
      </section>
    </div>
  );
}
