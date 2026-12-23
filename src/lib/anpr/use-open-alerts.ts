import { useCameraPlatform } from "./camera-context";
import { useRegistry } from "./registry-context";

/** Watchlist and camera alerts nobody has looked at yet, newest first. */
export function useOpenAlerts() {
  const { securityAlerts, acknowledgeAlert: seenSecurity } = useRegistry();
  const { alerts, acknowledgeAlert: seenCamera } = useCameraPlatform();
  return [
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
