import { useState } from "react";

import { Input } from "@/components/ui/input";
import { useWhoseVehicle } from "@/lib/anpr/use-whose-vehicle";

import { opsPanel } from "./ops-ui";
import { VehicleKindPill } from "./vehicle-kind-pill";

/** Type a number plate and see whose vehicle it is. */
export function VehicleCheck() {
  const ask = useWhoseVehicle();
  const [plate, setPlate] = useState("");
  const answer = plate.trim().length > 3 ? ask(plate) : null;
  return (
    <section aria-label="Whose vehicle is this" className={`${opsPanel} space-y-3`}>
      <div>
        <h2 className="text-base font-semibold">Whose vehicle is this?</h2>
        <p className="text-sm text-muted-foreground">
          Employee, company, expected visitor, watchlist or unknown.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          aria-label="Number plate to check"
          className="h-11 w-full font-mono uppercase sm:w-60"
          maxLength={20}
          placeholder="TN 09 CK 1482"
          value={plate}
          onChange={(e) => setPlate(e.target.value)}
        />
        {answer && (
          <p role="status" className="flex flex-wrap items-center gap-2 text-sm">
            <VehicleKindPill answer={answer} />
            {answer.who}
          </p>
        )}
      </div>
    </section>
  );
}
