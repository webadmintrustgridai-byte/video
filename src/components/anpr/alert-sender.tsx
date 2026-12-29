import { useEffect, useRef } from "react";

import { useAuth } from "@/lib/anpr/auth-context";
import { askConnect, useConnectStatus, useSentAlerts } from "@/lib/anpr/connect-client";
import type { ManagedIncidentRecord } from "@/lib/anpr/incident-workflow-engine";
import { isSampleRecord } from "@/lib/anpr/sample-records";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import { useOpenAlerts } from "@/lib/anpr/use-open-alerts";
import { BY_ID, isShared, useKept } from "@/lib/anpr/use-shared-list";
import type { AlertToSend } from "@/lib/connect-server";

/** Older alerts are left alone, so connecting Jira does not send everything from the past. */
const NEWEST_MS = 24 * 3_600_000;
const NONE = () => [];

export function majorAlerts(
  alerts: ReturnType<typeof useOpenAlerts>,
  incidents: readonly ManagedIncidentRecord[],
  /** Made with "New Incident" in the Command Center. */
  logged: readonly EnterpriseIncidentRecord[] = [],
  now = Date.now(),
): AlertToSend[] {
  const found = [
    ...alerts
      .filter((a) => a.isMajor)
      .map((a) => ({
        id: a.ticketId,
        kind: a.kind,
        title: a.publicTitle,
        text: a.text,
        place: a.place,
        facilityId: a.facilityId,
        at: a.at,
      })),
    ...incidents
      .filter(
        (i) =>
          (i.severity === "Critical" || i.severity === "High") &&
          i.stage !== "closed" &&
          i.stage !== "resolved",
      )
      .map((i) => ({
        id: i.id,
        kind: "incident",
        title: `${i.severity} incident ${i.incidentCode}`,
        text: i.title,
        place: i.locationName,
        facilityId: i.locationId,
        at: i.createdAt,
      })),
    ...logged
      .filter(
        (i) => (i.severity === "Critical" || i.severity === "High") && i.status !== "Resolved",
      )
      .map((i) => ({
        id: i.id,
        kind: "incident",
        title: `${i.severity} incident: ${i.category}`,
        text: i.description,
        place: i.gateName,
        facilityId: i.facilityId ?? "",
        at: i.timestamp,
      })),
  ];
  const recent = found.filter(
    (a) => now - Date.parse(a.at) < NEWEST_MS && !isSampleRecord(a.id, a.facilityId),
  );
  return recent.filter((a, i) => recent.findIndex((b) => b.id === a.id) === i);
}

/** While a staff app is open, sends each new major alert once to Jira and by email. */
export function AlertSender() {
  const { currentUser } = useAuth();
  return isShared() && currentUser ? <Sender /> : null;
}

function Sender() {
  const { status } = useConnectStatus();
  // Nothing more is loaded until something is connected.
  return status?.jira || status?.email ? <Watcher /> : null;
}

function Watcher() {
  const alerts = useOpenAlerts();
  const [incidents] = useKept<ManagedIncidentRecord>(
    "incident_cases",
    "gatewatch_ent_incident_cases_v1",
    NONE,
    BY_ID,
  );
  const [logged] = useKept<EnterpriseIncidentRecord>(
    "incidents",
    "gatewatch_soc_custom_incidents_v1",
    NONE,
    BY_ID,
  );
  const { sent, loaded } = useSentAlerts();
  const tried = useRef(new Set<string>());
  const isBusy = useRef(false);
  const known = new Set(sent.map((s) => s.id));
  const waiting = majorAlerts(alerts, incidents, logged).filter((a) => !known.has(a.id));
  const latest = useRef(waiting);
  latest.current = waiting;
  const ids = waiting.map((a) => a.id).join("|");

  useEffect(() => {
    if (!loaded || isBusy.current) return;
    isBusy.current = true;
    void (async () => {
      // One after the other, and each only once from this screen.
      for (;;) {
        const next = latest.current.find((a) => !tried.current.has(a.id));
        if (!next) break;
        tried.current.add(next.id);
        await askConnect({ action: "alert", alert: next }).catch(() => null);
      }
      isBusy.current = false;
    })();
  }, [loaded, ids]);
  return null;
}
