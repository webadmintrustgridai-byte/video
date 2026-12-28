import { useEffect, useState } from "react";

import { useFacilities } from "./facility-context";

/** The sites chosen at the top of the screen, and a clock that keeps "how long" up to date. */
export function useSiteScope() {
  const { facilities: all, selectedFacility } = useFacilities();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const facilities = selectedFacility ? [selectedFacility] : all;
  return {
    all,
    facilities,
    selectedFacility,
    now,
    isHere: (item: { facilityId: string }) =>
      !selectedFacility || item.facilityId === selectedFacility.id,
    siteOf: (id: string) => all.find((f) => f.id === id),
    siteName: (id: string) => all.find((f) => f.id === id)?.name ?? "Unknown site",
  };
}
