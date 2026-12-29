import { useCallback } from "react";

import { useMasterData } from "./master-data-context";
import { useRegistry } from "./registry-context";
import { useSiteOps } from "./site-ops-context";
import { whoseVehicle } from "./whose-vehicle";

/** Answers whose vehicle a number plate is, from every list. */
export function useWhoseVehicle() {
  const { vehicles, blacklist } = useRegistry();
  const { vehicleAssociations: associations, employees } = useMasterData();
  const { visitors } = useSiteOps();
  return useCallback(
    (plate: string) =>
      whoseVehicle(plate, { vehicles, blacklist, associations, employees, visitors }),
    [vehicles, blacklist, associations, employees, visitors],
  );
}
