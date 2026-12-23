import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { gateProblem, PERSON_LABEL, type Registration } from "@/lib/anpr/registration";
import { useRegistrations } from "@/lib/anpr/registrations-context";

import { opsPanel } from "./ops-ui";
import { ReasonDialog } from "./reason-dialog";

/** Contractors and employees found at the gate by vehicle or pass number. */
export function GatePassList({ found }: { found: Registration[] }) {
  const { refuse } = useRegistrations();
  const [refusing, setRefusing] = useState<Registration | null>(null);
  return (
    <>
      <ul className="space-y-3" aria-label="Contractors and employees">
        {found.map((r) => (
          <GatePass key={r.id} r={r} onRefuse={() => setRefusing(r)} />
        ))}
      </ul>
      <ReasonDialog
        title="Refuse entry"
        name={refusing?.name}
        onClose={() => setRefusing(null)}
        onSubmit={async (reason) => {
          const error = await refuse(refusing!, reason);
          if (error) toast.error(error);
          else toast.success(`${refusing!.name} refused`);
          return !error;
        }}
      />
    </>
  );
}

function GatePass({ r, onRefuse }: { r: Registration; onRefuse: () => void }) {
  const { letIn } = useRegistrations();
  const [seen, setSeen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const problem = gateProblem(r);

  async function handleCheckIn() {
    setIsSaving(true);
    const error = await letIn(r);
    setIsSaving(false);
    setSeen(false);
    if (error) toast.error(error);
    else toast.success(`${r.name} checked in`);
  }

  return (
    <li className={`${opsPanel} space-y-3`}>
      <div>
        <p className="font-semibold">
          {r.name}
          {r.demo && <span className="ml-2 text-xs font-normal text-muted-foreground">Demo</span>}
        </p>
        <p className="text-sm">
          {[
            PERSON_LABEL[r.person_type],
            r.company || r.department,
            r.vehicle_number,
            r.vehicle_type,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="text-sm text-muted-foreground">
          Licence ends in {r.licence_last4}, valid until {r.licence_valid_until}
          {r.work_until && ` · Work until ${r.work_until}`}
        </p>
        <p
          className={`mt-1 text-sm font-medium ${problem ? "text-orange-700 dark:text-orange-300" : ""}`}
        >
          {problem ?? "Approved"}
        </p>
      </div>
      {!problem && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-5 accent-primary"
            checked={seen}
            onChange={(e) => setSeen(e.target.checked)}
          />
          I have seen the driving licence and it matches
        </label>
      )}
      <div className="flex gap-2">
        {!problem && (
          <Button
            type="button"
            className="h-11"
            disabled={!seen || isSaving}
            onClick={() => void handleCheckIn()}
          >
            Check in
          </Button>
        )}
        <Button type="button" variant="outline" className="h-11" onClick={onRefuse}>
          Refuse
        </Button>
      </div>
    </li>
  );
}
