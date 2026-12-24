import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";

import { appendReading, ingestReading } from "./sensor-engine";
import {
  SENSOR_TYPES,
  type ReadingSource,
  type SensorEvent,
  type SensorReading,
  type SensorRecord,
} from "./sensor-types";
import { getSupabaseClient } from "./supabase-client";
import { newUuid } from "./uuid";

const KEYS = {
  sensors: "gatewatch_iot_sensors_v1",
  readings: "gatewatch_iot_readings_v1",
  events: "gatewatch_iot_events_v1",
} as const;
const MAX_EVENTS = 200;

interface SensorStore {
  sensors: SensorRecord[];
  readings: SensorReading[];
  events: SensorEvent[];
}

interface SensorContextValue extends SensorStore {
  /** Returns an error message, or null when saved. */
  addSensor: (input: Omit<SensorRecord, "id" | "createdAt">) => string | null;
  updateSensor: (id: string, patch: Partial<SensorRecord>) => void;
  removeSensor: (id: string) => void;
  /** Returns an error message, or null when accepted. */
  submitReading: (payload: unknown, source: ReadingSource) => string | null;
}

export const SensorContext = createContext<SensorContextValue | null>(null);

function read<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(window.localStorage.getItem(key) || "[]") as T[];
  } catch {
    return [];
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage is full; the in-memory copy keeps working for this session.
  }
}

export function SensorProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<SensorStore>(() => ({
    sensors: read(KEYS.sensors),
    readings: read(KEYS.readings),
    events: read(KEYS.events),
  }));
  // Readings can arrive faster than React renders, so each one must see the previous result.
  const storeRef = useRef(store);
  const commit = useCallback((next: SensorStore) => {
    storeRef.current = next;
    setStore(next);
  }, []);

  useEffect(() => write(KEYS.sensors, store.sensors), [store.sensors]);
  useEffect(() => write(KEYS.readings, store.readings), [store.readings]);
  useEffect(() => write(KEYS.events, store.events), [store.events]);

  const submitReading = useCallback(
    (payload: unknown, source: ReadingSource) => {
      const current = storeRef.current;
      const result = ingestReading(payload, current.sensors, current.readings, source);
      if (!result.ok) return result.error;
      commit({
        ...current,
        readings: appendReading(current.readings, result.reading),
        events: result.event
          ? [result.event, ...current.events].slice(0, MAX_EVENTS)
          : current.events,
      });
      if (result.event) {
        const sensor = current.sensors.find((s) => s.id === result.event!.sensorId)!;
        const notify = result.event.level === "critical" ? toast.error : toast.warning;
        notify(
          `${source === "manual_test" ? "[TEST] " : ""}${SENSOR_TYPES[sensor.type].alert}: ${sensor.name}`,
        );
      }
      return null;
    },
    [commit],
  );

  // Live path: gateway -> `sensor_readings` table -> Supabase Realtime -> here.
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;
    const channel = client
      .channel("public:sensor-readings-live")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "sensor_readings" },
        ({ new: row }) => {
          submitReading(
            {
              deviceId: row["device_id"],
              value: row["value"],
              recordedAt: row["recorded_at"],
              battery: row["battery"],
            },
            "gateway",
          );
        },
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [submitReading]);

  const value = useMemo<SensorContextValue>(
    () => ({
      ...store,
      submitReading,
      addSensor: (input) => {
        const current = storeRef.current;
        const deviceId = input.deviceId.trim();
        if (current.sensors.some((s) => s.deviceId.toLowerCase() === deviceId.toLowerCase())) {
          return `Device ID ${deviceId} is already registered`;
        }
        const sensor: SensorRecord = {
          ...input,
          deviceId,
          id: newUuid(),
          createdAt: new Date().toISOString(),
        };
        commit({ ...current, sensors: [...current.sensors, sensor] });
        return null;
      },
      updateSensor: (id, patch) => {
        const current = storeRef.current;
        commit({
          ...current,
          sensors: current.sensors.map((s) => (s.id === id ? { ...s, ...patch } : s)),
        });
      },
      removeSensor: (id) => {
        const current = storeRef.current;
        commit({
          sensors: current.sensors.filter((s) => s.id !== id),
          readings: current.readings.filter((r) => r.sensorId !== id),
          events: current.events.filter((e) => e.sensorId !== id),
        });
      },
    }),
    [store, submitReading, commit],
  );

  return <SensorContext.Provider value={value}>{children}</SensorContext.Provider>;
}

export function useSensors() {
  const context = useContext(SensorContext);
  if (!context) throw new Error("useSensors must be used within SensorProvider");
  return context;
}
