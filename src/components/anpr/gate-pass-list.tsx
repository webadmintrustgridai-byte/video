import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { gateProblem, PERSON_LABEL, type Registration } from "@/lib/anpr/registration";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useRegistrations } from "@/lib/anpr/registrations-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import { gateBlocks } from "@/lib/anpr/visit-extra";
import { EMPTY_KYC, type VisitorRecord } from "@/lib/anpr/visitor-engine";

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
  const { visitors } = useSiteOps();
  const { facilities } = useFacilities();
  const { permits } = useSiteSafety();
  const insideCount = visitors.filter(
    (v) => v.facilityId === r.facility_id && v.status === "inside",
  ).length;
  const visit: VisitorRecord = {
    id: r.id,
    name: r.name,
    phone: r.phone,
    company: r.company,
    purpose: r.purpose,
    host: r.host,
    vehicleNumber: r.vehicle_number,
    facilityId: r.facility_id,
    status: "expected",
    expectedAt: new Date().toISOString(),
    checkInAt: null,
    checkOutAt: null,
    deniedReason: "",
    kyc: EMPTY_KYC,
    createdAt: r.created_at,
    extra: { ...r.extra, ...(r.person_type === "contractor" ? { category: "contractor" } : {}) },
  };
  const facility = facilities.find((f) => f.id === r.facility_id);
  const problem = gateProblem(r) ?? gateBlocks(visit, { facility, insideCount, permits })[0];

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
          {[
            r.licence_last4 &&
              `Licence ends in ${r.licence_last4}, valid until ${r.licence_valid_until}`,
            r.work_until && `Work until ${r.work_until}`,
            r.extra?.zones?.length && `Areas: ${r.extra.zones.map((z) => z.name).join(", ")}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {r.extra?.equipment?.length ? (
          <p className="text-sm text-muted-foreground">
            Brings {r.extra.equipment.map((e) => `${e.quantity} × ${e.kind}`).join(", ")}
          </p>
        ) : null}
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
          {r.licence_last4
            ? "I have seen the driving licence and it matches"
            : "I have seen their ID and it matches"}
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
