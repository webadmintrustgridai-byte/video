import {
  Activity,
  AlertTriangle,
  Car,
  FileText,
  Gauge,
  MapPin,
  Users,
  Video,
  type LucideIcon,
} from "lucide-react";

import { useAuth } from "@/lib/anpr/auth-context";
import { HomeTiles } from "./guard-home";

export type ClientScreen =
  "camera-wall" | "locations" | "vehicles" | "crowd" | "sensors" | "camera-health" | "reports";

/** The first screen of the User app on a phone: one large button for each job. */
export function ClientHome({
  locations,
  vehiclesInside,
  people,
  devices,
  openAlerts,
  onOpen,
}: {
  locations: number;
  vehiclesInside: number;
  people: number | null;
  devices: { online: number; total: number };
  openAlerts: number;
  onOpen: (screen: ClientScreen | "incidents") => void;
}) {
  const { provider } = useAuth();
  const tiles: [ClientScreen | "incidents", string, string, LucideIcon][] = [
    [
      "incidents",
      "Alerts",
      openAlerts === 0 ? "Nothing open" : `${openAlerts} open`,
      AlertTriangle,
    ],
    ["camera-wall", "Live cameras", "Watch your sites", Video],
    ["locations", "Locations", `${locations} ${locations === 1 ? "site" : "sites"}`, MapPin],
    ["vehicles", "Vehicles", `${vehiclesInside} inside now`, Car],
    ["crowd", "Crowd", people === null ? "No counts yet" : `${people} people now`, Users],
    ["sensors", "Sensors", "Gate, fire, smoke, motion", Activity],
    ["camera-health", "Device health", `${devices.online} of ${devices.total} online`, Gauge],
    ["reports", "Reports", "Daily, weekly, monthly", FileText],
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Your locations today</h1>
        {provider === "supabase" && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            Live Sync
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-border/80 bg-card p-3 text-center shadow-xs">
          <p className="text-xs text-muted-foreground">Sites</p>
          <p className="mt-0.5 text-2xl font-bold tabular-nums">{locations}</p>
        </div>
        <div className="rounded-xl border border-border/80 bg-card p-3 text-center shadow-xs">
          <p className="text-xs text-muted-foreground">Vehicles</p>
          <p className="mt-0.5 text-2xl font-bold tabular-nums">{vehiclesInside}</p>
        </div>
        <div className="rounded-xl border border-border/80 bg-card p-3 text-center shadow-xs">
          <p className="text-xs text-muted-foreground">Open alerts</p>
          <p
            className={`mt-0.5 text-2xl font-bold tabular-nums ${
              openAlerts > 0 ? "text-orange-700 dark:text-orange-300" : ""
            }`}
          >
            {openAlerts}
          </p>
        </div>
      </div>
      <HomeTiles
        tiles={tiles.map(([id, title, text, icon]) => ({
          title,
          text,
          icon,
          onOpen: () => onOpen(id),
        }))}
      />
    </div>
  );
}
