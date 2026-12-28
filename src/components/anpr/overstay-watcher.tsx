import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { useSiteOps } from "@/lib/anpr/site-ops-context";
import { openOverstayAlerts, useSiteSafety } from "@/lib/anpr/site-safety-context";
import { useSiteScope } from "@/lib/anpr/use-site-scope";

/** Shows a message on this screen when an overstay alert starts. It works while the app is open. */
export function OverstayWatcher() {
  const { visitors } = useSiteOps();
  const { answers } = useSiteSafety();
  const { all, now } = useSiteScope();
  const shown = useRef<Set<string> | null>(null);
  useEffect(() => {
    const alerts = openOverstayAlerts(visitors, all, answers, now);
    // Alerts that were there when the page opened are in the list, without a message each.
    const before = shown.current ?? new Set(visitors.length > 0 ? alerts.map((a) => a.id) : []);
    for (const alert of alerts) {
      if (before.has(alert.id)) continue;
      toast.warning(`${alert.visitor.name}: tell ${alert.step.who}`, {
        id: alert.id,
        description: "See Safety & Overstay",
        duration: 15_000,
      });
    }
    if (visitors.length > 0) shown.current = new Set([...before, ...alerts.map((a) => a.id)]);
  }, [visitors, all, answers, now]);
  return null;
}
