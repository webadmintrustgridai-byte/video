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

import { DemoDataBar } from "./demo-data-bar";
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
      <h1 className="text-xl font-semibold">Your locations today</h1>
      <DemoDataBar onlyWhenOn />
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
