import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { isDemoSite } from "./demo-sites";
import { useFacilities } from "./facility-context";
import { useRecordsDb } from "./records-db";
import { rowToRegistration, rowToVehicle, today, type Registration } from "./registration";
import { useRegistry } from "./registry-context";
import { useSiteOps } from "./site-ops-context";
import { useSharedRefresh } from "./use-shared-refresh";
import type { VisitExtra } from "./visit-extra";

interface RegistrationsContextValue {
  registrations: Registration[];
  /** True while no sheet is connected, so only samples can be shown. */
  isSample: boolean;
  /** Set when the registrations could not be read. */
  loadError: string | null;
  reload: () => Promise<void>;
  /** Each of these returns an error message, or null when saved. */
  review: (
    r: Registration,
    approve: boolean,
    note?: string,
    zones?: VisitExtra["zones"],
  ) => Promise<string | null>;
  letIn: (r: Registration) => Promise<string | null>;
  refuse: (r: Registration, reason: string) => Promise<string | null>;
}

const RegistrationsContext = createContext<RegistrationsContextValue | null>(null);
const TABLES = ["registrations"] as const;

function samples(facilityId: string): Registration[] {
  const day = (n: number) => today(Date.now() + n * 86_400_000);
  const base: Registration = {
    id: "",
    facility_id: facilityId,
    person_type: "contractor",
    status: "waiting",
    pass_number: "",
    name: "",
    phone: "9800000000",
    company: "",
    department: "",
    employee_number: "",
    host: "",
    purpose: "",
    vehicle_number: "",
    vehicle_type: "Truck",
    licence_last4: "4321",
    licence_valid_until: day(700),
    visit_at: "",
    work_from: "",
    work_until: "",
    pending: null,
    review_note: "",
    reviewed_by: "",
    visitor_type: "",
    email: "",
    leave_at: "",
    parking: "",
    id_type: "",
    created_at: new Date().toISOString(),
    version: 1,
    demo: true,
  };
  const employee: Registration = {
    ...base,
    id: "sample-2",
    person_type: "employee",
    status: "approved",
    pass_number: "GW-SMPL-2222",
    name: "Sample Employee",
    department: "Stores",
    vehicle_number: "TN00EF0000",
    vehicle_type: "Car",
  };
  return [
    {
      ...base,
      id: "sample-1",
      pass_number: "GW-SMPL-3333",
      name: "Sample Contractor",
      company: "Sample Works",
      host: "Maintenance",
      purpose: "Repair work",
      vehicle_number: "TN00CD0000",
      work_from: day(0),
      work_until: day(60),
    },
    { ...employee, pending: { ...employee, vehicle_number: "TN00GH0000", pending: null } as never },
  ];
}

/** People who registered before coming, and the vehicle list every gate shares. */
export function RegistrationsProvider({ children }: { children: ReactNode }) {
  const db = useRecordsDb();
  const gate = db?.gate;
  const { setSharedVehicles } = useRegistry();
  const { reload: reloadVisits, hasDemoData } = useSiteOps();
  const { facilities } = useFacilities();
  const demoSiteId = facilities.find(isDemoSite)?.id ?? "";
  const [loaded, setLoaded] = useState<Registration[]>([]);
  const [sampleRows, setSampleRows] = useState<Registration[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!gate) return;
    try {
      const { registrations, vehicles } = await gate.load();
      setLoaded(registrations.map(rowToRegistration));
      setSharedVehicles(vehicles.map(rowToVehicle));
      setLoadError(null);
    } catch (error) {
      setLoadError((error as Error).message);
    }
  }, [gate, setSharedVehicles]);
  useSharedRefresh(gate ? db : null, TABLES, reload);
  // After signing out, the shared list must not stay on this screen.
  useEffect(() => () => setSharedVehicles([]), [gate, setSharedVehicles]);

  const value = useMemo<RegistrationsContextValue>(() => {
    const isSample = !gate;
    const shown = isSample
      ? hasDemoData && demoSiteId
        ? (sampleRows ?? samples(demoSiteId))
        : []
      : loaded;
    const send = async (action: string, r: Registration, body: Record<string, unknown>) => {
      if (!gate) return "This is a sample. Connect Google Sheets and sign in first";
      try {
        await gate.send(action, { id: r.id, version: r.version, ...body });
        return null;
      } catch (error) {
        return (error as Error).message;
      } finally {
        await reload();
      }
    };
    const atGate = async (r: Registration, body: Record<string, unknown>) => {
      const error = await send("gateRegistration", r, body);
      if (!error) await reloadVisits();
      return error;
    };
    return {
      registrations: shown,
      isSample,
      loadError,
      reload: async () => void (await Promise.all([reload(), reloadVisits()])),
      review: async (r, approve, note, zones) => {
        if (!r.demo) {
          return send("reviewRegistration", r, { approve, note, ...(zones ? { zones } : {}) });
        }
        setSampleRows(
          shown.map((x) =>
            x.id !== r.id
              ? x
              : {
                  ...x,
                  ...(approve ? x.pending : {}),
                  ...(approve && zones ? { extra: { ...x.extra, zones } } : {}),
                  status: approve || x.pending ? "approved" : "refused",
                  pending: null,
                  review_note: note ?? "",
                },
          ),
        );
        return null;
      },
      letIn: (r) => atGate(r, { enter: true, licence_seen: true }),
      refuse: (r, reason) => atGate(r, { enter: false, reason }),
    };
  }, [gate, loaded, sampleRows, hasDemoData, demoSiteId, loadError, reload, reloadVisits]);

  return <RegistrationsContext.Provider value={value}>{children}</RegistrationsContext.Provider>;
}

export function useRegistrations() {
  const context = useContext(RegistrationsContext);
  if (!context) throw new Error("useRegistrations must be used within RegistrationsProvider");
  return context;
}

export function useOptionalRegistrations() {
  return useContext(RegistrationsContext);
}
