import { useAuth } from "./auth-context";
import { useCameraPlatform } from "./camera-context";
import { useFacilities } from "./facility-context";
import { useRegistry } from "./registry-context";
import { useSiteOps } from "./site-ops-context";
import { openOverstayAlerts, useOptionalSiteSafety } from "./site-safety-context";

/** Watchlist, camera and overstay alerts nobody has looked at yet, newest first. */
export function useOpenAlerts() {
  const { securityAlerts, acknowledgeAlert: seenSecurity } = useRegistry();
  const { alerts, acknowledgeAlert: seenCamera } = useCameraPlatform();
  const { visitors } = useSiteOps();
  const { facilities } = useFacilities();
  const safety = useOptionalSiteSafety();
  const me = useAuth().currentUser?.fullName ?? "Staff";
  const overstays = safety ? openOverstayAlerts(visitors, facilities, safety.answers) : [];
  return [
    ...overstays.map((a) => ({
      id: a.id,
      title: `Overstay: ${a.visitor.name}`,
      text: `Tell ${a.step.who}`,
      place: facilities.find((f) => f.id === a.visitor.facilityId)?.name ?? "",
      at: a.dueAt,
      markSeen: () =>
        safety!.answerAlert(
          a,
          { acknowledgedBy: me, acknowledgedAt: new Date().toISOString() },
          "seen",
        ),
    })),
    ...securityAlerts
      .filter((a) => a.status === "UNACKNOWLEDGED")
      .map((a) => ({
        id: a.id,
        title: `Watchlist vehicle ${a.vehicleNumber}`,
        text: a.reason,
        place: a.cameraName || a.location,
        at: a.detectionTimestamp,
        markSeen: () => seenSecurity(a.id),
      })),
    ...alerts
      .filter((a) => !a.acknowledged)
      .map((a) => ({
        id: a.id,
        title: `Camera ${a.eventType}`,
        text: a.message,
        place: a.cameraName,
        at: a.createdAt,
        markSeen: () => seenCamera(a.id),
      })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

export type OpenAlert = ReturnType<typeof useOpenAlerts>[number];
