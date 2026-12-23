import { MapPin } from "lucide-react";

import { useFacilities } from "@/lib/anpr/facility-context";
import { ALL_LOCATIONS } from "@/lib/anpr/location-scope";

/** Global filter: every dashboard, camera view and report follows this choice. */
export function LocationSelector() {
  const { facilities, selectedFacility, selectFacility } = useFacilities();
  return (
    <label className="flex h-9 min-w-0 items-center gap-2 rounded-md border border-border bg-background pl-2.5 text-sm focus-within:ring-2 focus-within:ring-ring">
      <MapPin className="size-4 shrink-0 text-primary" aria-hidden="true" />
      <span className="sr-only">Location</span>
      <select
        value={selectedFacility?.id ?? ALL_LOCATIONS}
        onChange={(event) => selectFacility(event.target.value)}
        className="h-full min-w-0 flex-1 cursor-pointer rounded-md bg-background pr-2 font-medium text-foreground outline-none sm:w-52"
      >
        <option value={ALL_LOCATIONS}>All locations</option>
        {facilities.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    </label>
  );
}
