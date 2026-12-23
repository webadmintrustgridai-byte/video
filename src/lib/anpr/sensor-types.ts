export type SensorType =
  | "temperature"
  | "vibration"
  | "smoke"
  | "motion"
  | "door"
  | "water_leak"
  | "gas"
  | "gate_position";

export type SensorLevel = "normal" | "warning" | "critical";

/** `manual_test` readings are typed in by an operator and are always labelled as tests. */
export type ReadingSource = "gateway" | "manual_test";

export interface SensorRecord {
  id: string;
  deviceId: string;
  name: string;
  type: SensorType;
  facilityId: string;
  /** Nearby camera to highlight when this sensor trips. */
  cameraId: string;
  warnAt: number | null;
  criticalAt: number | null;
  enabled: boolean;
  createdAt: string;
}

export interface SensorReading {
  id: string;
  sensorId: string;
  value: number;
  level: SensorLevel;
  recordedAt: string;
  source: ReadingSource;
  battery: number | null;
}

export interface SensorEvent {
  id: string;
  sensorId: string;
  level: Exclude<SensorLevel, "normal">;
  value: number;
  at: string;
  source: ReadingSource;
}

export interface SensorTypeDefinition {
  label: string;
  alert: string;
  unit: string;
  /** Binary sensors report 0 (idle) or 1 (triggered). */
  binary: boolean;
  warnAt: number | null;
  criticalAt: number | null;
}

/** Default thresholds are starting points to be tuned per site, not safety-certified limits. */
export const SENSOR_TYPES: Record<SensorType, SensorTypeDefinition> = {
  temperature: {
    label: "Temperature",
    alert: "High temperature",
    unit: "°C",
    binary: false,
    warnAt: 45,
    criticalAt: 60,
  },
  vibration: {
    label: "Vibration",
    alert: "Possible tampering",
    unit: "mm/s",
    binary: false,
    warnAt: 7,
    criticalAt: 11,
  },
  smoke: {
    label: "Smoke",
    alert: "Smoke detected",
    unit: "",
    binary: true,
    warnAt: null,
    criticalAt: 1,
  },
  motion: {
    label: "Motion",
    alert: "Unexpected movement",
    unit: "",
    binary: true,
    warnAt: 1,
    criticalAt: null,
  },
  door: {
    label: "Door",
    alert: "Unauthorized door opening",
    unit: "",
    binary: true,
    warnAt: 1,
    criticalAt: null,
  },
  water_leak: {
    label: "Water leakage",
    alert: "Water leak",
    unit: "",
    binary: true,
    warnAt: 1,
    criticalAt: null,
  },
  gas: {
    label: "Gas",
    alert: "Abnormal gas level",
    unit: "ppm",
    binary: false,
    warnAt: 50,
    criticalAt: 100,
  },
  gate_position: {
    label: "Gate position",
    alert: "Gate not in expected position",
    unit: "",
    binary: true,
    warnAt: 1,
    criticalAt: null,
  },
};
