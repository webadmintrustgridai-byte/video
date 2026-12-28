import { FlaskConical, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { useAuth } from "@/lib/anpr/auth-context";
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

/** Whether samples are showing, and the switch for them. */
export function useDemoData() {
  const { facilities, addDemoSites, removeDemoSites } = useFacilities();
  const { hasDemoData, loadDemoData, clearDemoData } = useSiteOps();
  const isOn = hasDemoData || facilities.some(isDemoSite);
  const toggle = () => {
    if (isOn) {
      clearDemoData();
      removeDemoSites();
      remember("off");
      toast.info("Demo data removed");
    } else {
      loadDemoData(addDemoSites());
      remember(today());
      toast.success("Demo data loaded");
    }
  };
  return { isOn, toggle };
}

/** Sample data is always labelled. Staff see this small label at the top of every page. */
export function DemoChip() {
  const { isOn, toggle } = useDemoData();
  if (!isOn) return null;
  return (
    <span
      role="note"
      className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-amber-500/50 bg-amber-500/10 pl-2 text-[11px] font-medium text-amber-800 dark:text-amber-200"
    >
      <FlaskConical className="size-3" aria-hidden="true" />
      Demo data is on
      <button
        type="button"
        aria-label="Remove demo data"
        title="Remove demo data"
        className="flex size-6 items-center justify-center rounded-full hover:bg-amber-500/20"
        onClick={toggle}
      >
        <X className="size-3" aria-hidden="true" />
      </button>
    </span>
  );
}

/** Clients read it in full, and cannot remove it. */
export function SampleClientNote() {
  if (!useDemoData().isOn) return null;
  return (
    <p
      role="note"
      className="flex items-center gap-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
    >
      <FlaskConical className="size-4 shrink-0" aria-hidden="true" />
      This is sample data for a sample client. No real camera, sensor or site is connected yet.
    </p>
  );
}
