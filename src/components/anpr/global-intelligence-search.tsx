// ============================================================================
// Enterprise Security Intelligence Platform — Phase 6
// Unified Global Intelligence Search Dialog (Ctrl/Cmd + K) — Section 24
// ============================================================================

import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { useFacilities } from "@/lib/anpr/facility-context";
import {
  runUnifiedIntelligenceSearch,
  type GlobalSearchResultItem,
} from "@/lib/anpr/intelligence-search-engine";
import { useMasterData } from "@/lib/anpr/master-data-context";
import { useOptionalRegistrations } from "@/lib/anpr/registrations-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";

const CATEGORY_LABELS: Record<GlobalSearchResultItem["category"], string> = {
  vehicle: "Vehicles",
  movement: "Gate Movements",
  visitor: "Visitors",
  pass: "Visitor Passes",
  employee: "Employees",
  company: "Companies",
  incident: "Incidents",
  location: "Locations",
  camera: "Cameras",
};

export function GlobalIntelligenceSearchDialog({
  open,
  onOpenChange,
  incidents,
  onSelectVehicle360,
  onSelectFacility,
  onOpenIncidents,
  onOpenVisitor360,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  incidents: EnterpriseIncidentRecord[];
  onSelectVehicle360: (plate: string) => void;
  onSelectFacility: (facilityId: string) => void;
  onOpenIncidents: () => void;
  onOpenVisitor360: () => void;
}) {
  const { activeRole, currentUser } = useAuth();
  const { cameras } = useCameraPlatform();
  const { facilities } = useFacilities();
  const { vehicles, visits } = useRegistry();
  const { visitors } = useSiteOps();
  const registrationsCtx = useOptionalRegistrations();
  const registrations = registrationsCtx?.registrations ?? [];
  const { employees, companies } = useMasterData();

  const [term, setTerm] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const results = useMemo(
    () =>
      runUnifiedIntelligenceSearch(
        {
          term,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          role: activeRole,
          allowedFacilityIds: activeRole === "admin" ? undefined : facilities.map((f) => f.id),
        },
        {
          vehicles,
          visits,
          visitors,
          registrations,
          employees,
          companies,
          incidents,
          facilities,
          cameras,
        },
      ),
    [
      term,
      dateFrom,
      dateTo,
      activeRole,
      vehicles,
      visits,
      visitors,
      registrations,
      employees,
      companies,
      incidents,
      facilities,
      cameras,
    ],
  );

  function handleSelect(item: GlobalSearchResultItem) {
    onOpenChange(false);
    if (item.targetPlate) {
      onSelectVehicle360(item.targetPlate);
      return;
    }
    if (item.category === "visitor" || item.category === "pass") {
      onOpenVisitor360();
      return;
    }
    if (item.category === "incident") {
      onOpenIncidents();
      return;
    }
    if (item.targetFacilityId) {
      onSelectFacility(item.targetFacilityId);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl border-border bg-card text-foreground">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Search className="size-4 text-primary" />
            Unified Intelligence Search
          </DialogTitle>
          <DialogDescription className="text-xs">
            Search across vehicle plates, visitors, employee IDs, companies, pass IDs, incidents,
            gates, locations, cameras, and dates (RBAC scoped to role: {activeRole}).
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <Input
            autoFocus
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Plate, visitor, employee ID, company, pass GW-..., incident ID, camera..."
            className="h-10 text-xs"
          />
          <Input
            type="date"
            aria-label="Date from"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-10 text-xs"
          />
          <Input
            type="date"
            aria-label="Date to"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-10 text-xs"
          />
        </div>

        <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1 text-xs">
          {results.total === 0 ? (
            <p className="py-10 text-center text-muted-foreground">
              {term.trim().length < 2 && !dateFrom && !dateTo
                ? "Type at least 2 characters or choose a date range to search authorized records."
                : "No authorized records matched your search."}
            </p>
          ) : (
            (Object.keys(results.byCategory) as Array<keyof typeof results.byCategory>)
              .filter((cat) => results.byCategory[cat].length > 0)
              .map((cat) => (
                <section key={cat} className="space-y-1.5">
                  <h3 className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    {CATEGORY_LABELS[cat]} ({results.byCategory[cat].length})
                  </h3>
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {results.byCategory[cat].map((item) => (
                      <li key={`${cat}-${item.id}`}>
                        <button
                          type="button"
                          onClick={() => handleSelect(item)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-ops-panel/60"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold">{item.title}</p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {item.subtitle}
                            </p>
                          </div>
                          <Badge variant="outline" className="shrink-0 text-[10px]">
                            {item.badge}
                          </Badge>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
