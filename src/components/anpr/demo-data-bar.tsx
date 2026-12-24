import { FlaskConical } from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { useAuth, useWhichApp } from "@/lib/anpr/auth-context";
import { isDemoSite } from "@/lib/anpr/demo-sites";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";

/** "off" once someone removes the samples, else the day they were made. */
const DEMO_KEY = "gatewatch_demo_data";
const remember = (value: string) => window.localStorage.setItem(DEMO_KEY, value);
const today = () => new Date().toDateString();

/** Shows sample data from the first visit, and makes new samples each day so charts stay full. */
export function DemoDataByDefault() {
  const { provider } = useAuth();
  const { facilities, addDemoSites } = useFacilities();
  const { hasDemoData, loadDemoData } = useSiteOps();
  const started = useRef(false);

  useEffect(() => {
    if (started.current || provider === "supabase") return;
    started.current = true;
    const saved = window.localStorage.getItem(DEMO_KEY);
    if (saved === "off" || (hasDemoData && saved === today())) return;
    const sites = facilities.filter(isDemoSite).map((f) => f.id);
    loadDemoData(sites.length > 0 ? sites : addDemoSites());
    remember(today());
  }, [provider, facilities, addDemoSites, hasDemoData, loadDemoData]);

  return null;
}

/** Sample data is always labelled, and removed in one click. */
export function DemoDataBar({ onlyWhenOn = false }: { onlyWhenOn?: boolean }) {
  const { facilities, addDemoSites, removeDemoSites } = useFacilities();
  const { hasDemoData, loadDemoData, clearDemoData } = useSiteOps();
  const active = hasDemoData || facilities.some(isDemoSite);
  const isUserApp = useWhichApp() === "user";

  if (onlyWhenOn && !active) return null;
  return (
    <div
      role="note"
      className={`flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm ${
        active ? "border-amber-500/50 bg-amber-500/10" : "border-border bg-card"
      }`}
    >
      <FlaskConical className="size-4 shrink-0" aria-hidden="true" />
      <p className="min-w-60 flex-1">
        {active
          ? isUserApp
            ? "This is sample data for a sample client. No real camera, sensor or site is connected yet."
            : "Demo data is on: sites, crowd counts and visitors marked Demo are samples. You can add your own records alongside them."
          : "See this with sample sites, crowd counts and visitors. Your own records are not changed."}
      </p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className={isUserApp ? "hidden" : ""}
        onClick={() => {
          if (active) {
            clearDemoData();
            removeDemoSites();
            remember("off");
          } else {
            loadDemoData(addDemoSites());
            remember(today());
          }
        }}
      >
        {active ? "Remove demo data" : "Load demo data"}
      </Button>
    </div>
  );
}
