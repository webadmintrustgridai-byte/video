// ============================================================================
// Enterprise Security Intelligence Platform — Phase 5
// Vehicle Attribute Mismatch Verification (Side-by-Side Comparison) &
// Configurable Anomaly Rules UI (Sections 17, 18, 28)
// ============================================================================

import { AlertTriangle, CheckCircle2, Eye, ShieldAlert, Sliders, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useANPR } from "@/lib/anpr/anpr-context";
import { useAuth } from "@/lib/anpr/auth-context";
import { useFacilities } from "@/lib/anpr/facility-context";
import { compactPlateKey } from "@/lib/anpr/master-data-engine";
import {
  DEFAULT_ANOMALY_RULES,
  evaluateAttributeMismatches,
  markAlertAsFalsePositive,
  mergeDeduplicatedAlert,
  type AnomalyRuleConfig,
  type EnterpriseAlertRecord,
  type FalsePositiveCategory,
  type SiteCoordinates,
} from "@/lib/anpr/mismatch-anomaly-engine";
import { useRegistry } from "@/lib/anpr/registry-context";
import { BY_ID, useKept } from "@/lib/anpr/use-shared-list";
import { opsPanel, opsSelect, PageHeader } from "./ops-ui";

const RULES_KEY = "gatewatch_ent_anomaly_rules_v1";
const ALERTS_KEY = "gatewatch_ent_mismatch_alerts_v1";

export function MismatchVerificationPanel({
  onSelectVehicle,
}: {
  onSelectVehicle?: ((plate: string) => void) | undefined;
}) {
  const { currentUser } = useAuth();
  const { detections } = useANPR();
  const { vehicles } = useRegistry();
  const { facilities } = useFacilities();

  const [rules, setRules] = useKept<AnomalyRuleConfig>(
    "anomaly_rules",
    RULES_KEY,
    () => DEFAULT_ANOMALY_RULES,
    { ...BY_ID, defaults: DEFAULT_ANOMALY_RULES },
  );
  const [alerts, setAlerts] = useKept<EnterpriseAlertRecord>(
    "mismatch_alerts",
    ALERTS_KEY,
    () => [],
    // Two screens that find the same mismatch must save one record.
    { idOf: (a) => a.dedupKey.slice(0, 120) },
  );

  const [fpReason, setFpReason] = useState<FalsePositiveCategory>("lighting_glare");
  const [showRules, setShowRules] = useState(false);

  // Evaluate live detections against current rules & vehicle baselines
  const evaluatedAlerts = useMemo(() => {
    const siteByCam = new Map<string, SiteCoordinates>();
    for (const f of facilities) {
      for (const vs of f.videoSources) {
        siteByCam.set(vs.cameraId, {
          locationId: f.id,
          locationName: f.name,
          latitude: f.latitude,
          longitude: f.longitude,
        });
      }
    }

    let merged = [...alerts];
    for (const det of detections) {
      const reg =
        vehicles.find(
          (v) =>
            compactPlateKey(v.normalizedPlate || v.registrationNumber) ===
            compactPlateKey(det.plateNumber),
        ) ?? null;
      const site = siteByCam.get(det.cameraId);
      const found = evaluateAttributeMismatches({
        detection: det,
        registeredVehicle: reg,
        historicalDetections: detections,
        rules,
        ...(site ? { currentSite: site } : {}),
        previousSiteByCameraId: siteByCam,
      });
      for (const f of found) {
        merged = mergeDeduplicatedAlert(merged, f);
      }
    }
    return merged;
  }, [alerts, detections, vehicles, facilities, rules]);

  const actor = currentUser?.fullName ?? "Security Supervisor";

  function handleMarkFalsePositive(alert: EnterpriseAlertRecord) {
    setAlerts((prev) => {
      const exists = prev.some((a) => a.dedupKey === alert.dedupKey);
      const base = exists ? prev : [alert, ...prev];
      return markAlertAsFalsePositive(
        base,
        exists ? prev.find((a) => a.dedupKey === alert.dedupKey)!.id : alert.id,
        fpReason,
        `Marked false positive (${fpReason})`,
        actor,
      );
    });
    toast.info(
      `Marked ${alert.plateNumber} discrepancy as False Positive (${fpReason.replace(/_/g, " ")}).`,
    );
  }

  function handleAcknowledge(alert: EnterpriseAlertRecord) {
    const now = new Date().toISOString();
    setAlerts((prev) => {
      const exists = prev.some((a) => a.dedupKey === alert.dedupKey);
      const base = exists ? prev : [alert, ...prev];
      return base.map((a) =>
        a.dedupKey === alert.dedupKey
          ? { ...a, status: "acknowledged", acknowledgedBy: actor, acknowledgedAt: now }
          : a,
      );
    });
    toast.success(`Acknowledged verification alert for ${alert.plateNumber}.`);
  }

  function toggleRule(id: string) {
    setRules((prev) => prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)));
  }

  return (
    <div className="space-y-5" aria-label="Vehicle Mismatch and Anomaly Verification">
      <PageHeader
        title="Mismatch checks"
        description="Side-by-side comparison of baseline vs observed vehicle attributes, cloned-plate impossible travel checks, and lighting-tolerant rules."
        action={
          <Button
            type="button"
            size="sm"
            variant={showRules ? "default" : "outline"}
            onClick={() => setShowRules((v) => !v)}
            className="gap-1.5"
          >
            <Sliders className="size-4" />
            {showRules
              ? "Hide Anomaly Rules"
              : `Configure Rules (${rules.filter((r) => r.enabled).length}/${rules.length})`}
          </Button>
        }
      />

      {showRules && (
        <section className={`${opsPanel} space-y-3`}>
          <h2 className="text-sm font-semibold">Configurable Detection &amp; Anomaly Rules</h2>
          <ul className="divide-y divide-border text-xs">
            {rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-semibold">
                    {r.name}{" "}
                    <Badge variant="outline" className="ml-1 text-[10px]">
                      {r.severity}
                    </Badge>
                  </p>
                  <p className="text-muted-foreground">
                    Min ANPR: {r.minAnprConfidence}% · Min Attribute Conf:{" "}
                    {r.minAttributeConfidence}%
                    {r.maxPlausibleSpeedKmh
                      ? ` · Max Travel Speed: ${r.maxPlausibleSpeedKmh} km/h`
                      : ""}
                    {r.suppressLowLuxColorMismatch ? " · Low-Lux Lighting Tolerance ON" : ""}
                  </p>
                </div>
                <Switch
                  checked={r.enabled}
                  onCheckedChange={() => toggleRule(r.id)}
                  aria-label={`Toggle ${r.name}`}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-3 text-xs">
        <p className="text-muted-foreground">
          All mismatch alerts are treated strictly as{" "}
          <strong>potential discrepancies requiring verification</strong>, never proof of criminal
          activity.
        </p>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">False-Positive Category:</span>
          <select
            aria-label="False positive reason"
            className={`${opsSelect} h-8 w-44 text-xs`}
            value={fpReason}
            onChange={(e) => setFpReason(e.target.value as FalsePositiveCategory)}
          >
            <option value="lighting_glare">Lighting / Glare</option>
            <option value="ocr_misread">OCR Misread</option>
            <option value="authorized_repaint">Legitimate Repaint</option>
            <option value="camera_angle">Camera Angle</option>
            <option value="vehicle_classifier_error">Classifier Error</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>

      {evaluatedAlerts.length === 0 ? (
        <div
          className={`${opsPanel} flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground`}
        >
          <CheckCircle2 className="size-4 text-emerald-600" />
          <span>
            Zero active vehicle attribute mismatches or cloned-plate discrepancies detected.
          </span>
        </div>
      ) : (
        <div className="space-y-4">
          {evaluatedAlerts.map((alert) => (
            <article key={alert.id} className={`${opsPanel} space-y-3`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShieldAlert className="size-4 text-destructive" />
                    <h3 className="text-sm font-bold">{alert.title}</h3>
                    <Badge variant={alert.severity === "Critical" ? "destructive" : "outline"}>
                      {alert.severity}
                    </Badge>
                    <Badge variant="secondary">{alert.status.replace(/_/g, " ")}</Badge>
                    {alert.occurrenceCount > 1 && (
                      <Badge variant="outline" className="font-mono text-[10px]">
                        x{alert.occurrenceCount} deduped
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{alert.description}</p>
                </div>

                {onSelectVehicle && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onSelectVehicle(alert.plateNumber)}
                    className="gap-1 text-xs"
                  >
                    <Eye className="size-3.5" /> Open Vehicle 360°
                  </Button>
                )}
              </div>

              {/* Side-by-Side Previous vs Current Visual Evidence Comparison */}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-border bg-ops-panel/60 p-2.5 text-xs">
                  <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                    Expected / Baseline Verification Record
                  </p>
                  {alert.previousImageUrl ? (
                    <img
                      src={alert.previousImageUrl}
                      alt={`Previous capture ${alert.plateNumber}`}
                      className="aspect-video w-full rounded border border-border object-cover"
                    />
                  ) : (
                    <div className="flex aspect-video items-center justify-center rounded border border-dashed border-border text-muted-foreground">
                      Baseline derived from verified registry metadata
                    </div>
                  )}
                  <p className="mt-1.5 font-mono text-[11px]">
                    Expected: {JSON.stringify(alert.expectedAttributes)}
                  </p>
                </div>

                <div className="rounded-lg border border-border bg-ops-panel/60 p-2.5 text-xs">
                  <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase text-muted-foreground">
                    Current Gate Observation ({alert.cameraName} · {alert.confidence}% Conf)
                  </p>
                  {alert.currentImageUrl ? (
                    <img
                      src={alert.currentImageUrl}
                      alt={`Current capture ${alert.plateNumber}`}
                      className="aspect-video w-full rounded border border-border object-cover"
                    />
                  ) : (
                    <div className="flex aspect-video items-center justify-center rounded border border-dashed border-border text-muted-foreground">
                      No image snapshot attached
                    </div>
                  )}
                  <p className="mt-1.5 font-mono text-[11px]">
                    Observed: {JSON.stringify(alert.observedAttributes)}
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-muted-foreground">
                <AlertTriangle className="mr-1 inline size-3 text-amber-600" />
                <strong>Recommended Action:</strong> {alert.recommendedAction} —{" "}
                <em>{alert.verificationNotice}</em>
              </p>

              {alert.status !== "false_positive" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="button" size="sm" onClick={() => handleAcknowledge(alert)}>
                    Acknowledge &amp; Verify
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleMarkFalsePositive(alert)}
                    className="gap-1"
                  >
                    <XCircle className="size-3.5" /> Mark False Positive (
                    {fpReason.replace(/_/g, " ")})
                  </Button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
