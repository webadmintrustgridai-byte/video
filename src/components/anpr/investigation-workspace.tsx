// ============================================================================
// Enterprise Security Intelligence Platform — Phase 6
// Authorized Investigation & Relationship Correlation Workspace (Section 25)
// Connects: Person -> Company -> Visitor Appointment -> Vehicle -> Gate Event
//           -> Location -> Camera Evidence -> Alert -> Incident
// ============================================================================

import { ArrowRight, GitBranch, Search, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { buildRelationshipCorrelationGraph } from "@/lib/anpr/intelligence-search-engine";
import { useMasterData } from "@/lib/anpr/master-data-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSiteOps } from "@/lib/anpr/site-ops-context";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";
import { opsPanel, PageHeader } from "./ops-ui";

export function InvestigationWorkspace({
  incidents,
  onSelectVehicle360,
}: {
  incidents: EnterpriseIncidentRecord[];
  onSelectVehicle360?: ((plate: string) => void) | undefined;
}) {
  const { cameras } = useCameraPlatform();
  const { vehicles, visits, securityAlerts } = useRegistry();
  const { visitors } = useSiteOps();
  const { vehicleAssociations } = useMasterData();
  const { evidenceList } = useVideoEvidence();

  const [anchorInput, setAnchorInput] = useState(() => vehicles[0]?.registrationNumber ?? "");
  const [activeAnchor, setActiveAnchor] = useState(() => vehicles[0]?.registrationNumber ?? "");

  const graph = useMemo(
    () =>
      buildRelationshipCorrelationGraph(activeAnchor, {
        vehicles,
        visits,
        visitors,
        associations: vehicleAssociations,
        alerts: securityAlerts,
        incidents,
        evidence: evidenceList,
        cameras,
      }),
    [
      activeAnchor,
      vehicles,
      visits,
      visitors,
      vehicleAssociations,
      securityAlerts,
      incidents,
      evidenceList,
      cameras,
    ],
  );

  const nodeById = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);

  return (
    <div className="space-y-5" aria-label="Investigation and Relationship Correlation Workspace">
      <PageHeader
        title="Investigation & Event Correlation Workspace"
        description="Reconstruct verified event timelines and entity links (Person → Company → Visitor Appointment → Vehicle → Gate Event → Location → Evidence → Alert → Incident)."
        action={
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setActiveAnchor(anchorInput.trim());
            }}
            className="flex gap-2"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                value={anchorInput}
                onChange={(e) => setAnchorInput(e.target.value)}
                placeholder="Enter plate, visitor, or incident ID..."
                className="h-9 w-64 pl-8 text-xs"
              />
            </div>
            <Button type="submit" size="sm" className="h-9">
              Correlate
            </Button>
          </form>
        }
      />

      <div className="flex items-center gap-2 rounded-lg border border-border bg-ops-panel/60 px-3 py-2 text-xs text-muted-foreground">
        <ShieldCheck className="size-4 shrink-0 text-primary" />
        <span>{graph.nonInferenceDisclaimer}</span>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={`${opsPanel} space-y-3`}>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <GitBranch className="size-4 text-primary" />
            Verified Entity Nodes ({graph.nodes.length}) &amp; Relationships ({graph.edges.length})
          </h2>
          {graph.nodes.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              Enter a plate number, visitor name, or incident ID above to inspect correlated
              records.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid gap-2 sm:grid-cols-2">
                {graph.nodes.map((node) => (
                  <div
                    key={node.id}
                    className="rounded-lg border border-border/80 bg-ops-panel/50 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <Badge variant="outline" className="text-[9px] uppercase">
                        {node.kind}
                      </Badge>
                      <Badge
                        variant={node.verificationStatus === "Verified" ? "default" : "secondary"}
                        className="text-[9px]"
                      >
                        {node.verificationStatus}
                      </Badge>
                    </div>
                    {node.kind === "Vehicle" && onSelectVehicle360 ? (
                      <button
                        type="button"
                        onClick={() => onSelectVehicle360(node.label)}
                        className="mt-1 block font-mono font-bold text-primary hover:underline"
                      >
                        {node.label}
                      </button>
                    ) : (
                      <p className="mt-1 font-semibold">{node.label}</p>
                    )}
                    <p className="text-[11px] text-muted-foreground">{node.detail}</p>
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                      Source: {node.source}
                    </p>
                  </div>
                ))}
              </div>

              {graph.edges.length > 0 && (
                <div className="border-t border-border pt-3">
                  <p className="mb-1.5 font-mono text-[10px] uppercase text-muted-foreground">
                    Verified Link Chain
                  </p>
                  <ul className="space-y-1.5">
                    {graph.edges.map((e, i) => (
                      <li
                        key={`${e.fromId}-${e.toId}-${i}`}
                        className="flex flex-wrap items-center gap-1.5 rounded border border-border/60 bg-background/60 px-2.5 py-1.5 text-[11px]"
                      >
                        <span className="font-semibold">
                          {nodeById.get(e.fromId)?.label ?? e.fromId}
                        </span>
                        <ArrowRight className="size-3 text-muted-foreground" />
                        <Badge variant="outline" className="text-[9px]">
                          {e.relationship}
                        </Badge>
                        <ArrowRight className="size-3 text-muted-foreground" />
                        <span className="font-semibold">
                          {nodeById.get(e.toId)?.label ?? e.toId}
                        </span>
                        <span className="ml-auto font-mono text-[10px] text-muted-foreground">
                          {e.source} · {e.verificationStatus}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        <section className={`${opsPanel} space-y-3`}>
          <h2 className="text-sm font-semibold">
            Correlated Chronological Event Timeline ({graph.chronologicalTimeline.length})
          </h2>
          {graph.chronologicalTimeline.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No timestamped events found for this anchor yet.
            </p>
          ) : (
            <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto text-xs">
              {graph.chronologicalTimeline.map((item, idx) => (
                <li key={`${item.timestamp}-${idx}`} className="flex justify-between gap-3 py-2.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[9px]">
                        {item.kind}
                      </Badge>
                      <span className="font-semibold">{item.label}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">{item.detail}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                      {item.source} · {item.verificationStatus}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                    {new Date(item.timestamp).toLocaleString("en-IN", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
