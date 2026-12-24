import { useMemo, type ReactNode } from "react";

import { normalizePlateKey } from "./analytics-engine";
import { ANPRContext, useANPR } from "./anpr-context";
import { CameraPlatformContext, useCameraPlatform } from "./camera-context";
import { useFacilities } from "./facility-context";
import { cameraKey, inScope, scopePlatformData } from "./location-scope";
import { RegistryContext, useRegistry } from "./registry-context";
import { SensorContext, useSensors } from "./sensor-context";
import { useVideoEvidence, VideoEvidenceContext } from "./video-evidence-context";

/**
 * Everything below this sees only the client's own locations, whichever screen reads it.
 * This keeps the screens right; for shared records the database refuses the rest by itself.
 */
export function ClientScope({ children }: { children: ReactNode }) {
  const { facilities } = useFacilities();
  const platform = useCameraPlatform();
  const anpr = useANPR();
  const registry = useRegistry();
  const evidence = useVideoEvidence();
  const sensors = useSensors();

  const scope = useMemo(
    () => new Set(facilities.flatMap((f) => f.videoSources.map((s) => cameraKey(s.cameraId)))),
    [facilities],
  );
  const data = useMemo(
    () =>
      scopePlatformData(
        {
          cameras: platform.cameras,
          cameraAlerts: platform.alerts,
          detections: anpr.detections,
          visits: registry.visits,
          securityAlerts: registry.securityAlerts,
          barrierGates: registry.barrierGates,
          auditLogs: [],
          evidenceList: evidence.evidenceList,
        },
        scope,
      ),
    [
      scope,
      platform.cameras,
      platform.alerts,
      anpr.detections,
      registry.visits,
      registry.securityAlerts,
      registry.barrierGates,
      evidence.evidenceList,
    ],
  );

  const platformValue = useMemo(
    () => ({
      ...platform,
      cameras: data.cameras,
      alerts: data.cameraAlerts,
      unreadAlertCount: data.cameraAlerts.filter((a) => !a.acknowledged).length,
      snapshots: platform.snapshots.filter((s) => data.cameras.some((c) => c.id === s.cameraId)),
      acknowledgeAllAlerts: () =>
        data.cameraAlerts.forEach((a) => !a.acknowledged && platform.acknowledgeAlert(a.id)),
    }),
    [platform, data],
  );
  const anprValue = useMemo(
    () => ({
      ...anpr,
      detections: data.detections,
      failureLogs: anpr.failureLogs.filter((f) => inScope(scope, f.cameraId)),
    }),
    [anpr, data, scope],
  );
  const registryValue = useMemo(() => {
    // The vehicle list and watchlist cover every site, so keep only plates seen at these ones.
    const seen = new Set(
      [
        ...data.visits.map((v) => v.plateNumber),
        ...data.detections.map((d) => d.plateNumber),
        ...data.securityAlerts.map((a) => a.vehicleNumber),
      ].map(normalizePlateKey),
    );
    const activeVisits = data.visits.filter((v) =>
      registry.activeVisits.some((a) => a.id === v.id),
    );
    return {
      ...registry,
      vehicles: registry.vehicles.filter((v) => seen.has(normalizePlateKey(v.registrationNumber))),
      blacklist: registry.blacklist.filter((b) => seen.has(normalizePlateKey(b.vehicleNumber))),
      visits: data.visits,
      activeVisits,
      completedVisits: data.visits.filter((v) => !activeVisits.includes(v)),
      securityAlerts: data.securityAlerts,
      barrierGates: data.barrierGates,
      auditLogs: [],
      // The full-screen alarm is for guards. Clients see the same alert under Alerts.
      activeFullScreenAlert: null,
      operateGate: () => false,
    };
  }, [registry, data]);
  const evidenceValue = useMemo(() => {
    const own = new Set(data.evidenceList.map((e) => e.id));
    const only = (find: (key: string) => typeof data.evidenceList) => (key: string) =>
      find(key).filter((e) => own.has(e.id));
    return {
      ...evidence,
      evidenceList: data.evidenceList,
      getVideosForVehicle: only(evidence.getVideosForVehicle),
      getMediaForVehicle: only(evidence.getMediaForVehicle),
      getMediaForGate: only(evidence.getMediaForGate),
      getMediaForIncident: only(evidence.getMediaForIncident),
    };
  }, [evidence, data]);
  const sensorValue = useMemo(() => {
    const own = sensors.sensors.filter((s) => facilities.some((f) => f.id === s.facilityId));
    const ids = new Set(own.map((s) => s.id));
    return {
      ...sensors,
      sensors: own,
      readings: sensors.readings.filter((r) => ids.has(r.sensorId)),
      events: sensors.events.filter((e) => ids.has(e.sensorId)),
    };
  }, [sensors, facilities]);

  return (
    <CameraPlatformContext.Provider value={platformValue}>
      <ANPRContext.Provider value={anprValue}>
        <RegistryContext.Provider value={registryValue}>
          <VideoEvidenceContext.Provider value={evidenceValue}>
            <SensorContext.Provider value={sensorValue}>{children}</SensorContext.Provider>
          </VideoEvidenceContext.Provider>
        </RegistryContext.Provider>
      </ANPRContext.Provider>
    </CameraPlatformContext.Provider>
  );
}
