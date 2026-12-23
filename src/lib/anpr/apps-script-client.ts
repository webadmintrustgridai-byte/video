import type {
  AppsScriptConfig,
  CameraAlert,
  CameraFormInput,
  CameraRecord,
  CameraStatus,
} from "./types";

import { noteSheetRefusal, readSheetSession } from "./sheet-session";

export interface AppsScriptEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: string;
  deleted?: boolean;
  recorded?: number;
  updated?: boolean;
  cleared?: number;
  service?: string;
  version?: string;
  timestamp?: string;
  cameraCount?: number;
  alertCount?: number;
}

export interface HeartbeatPayload {
  id: string;
  cameraId: string;
  status: CameraStatus;
  fps: number;
  latencyMs: number;
  uptimePercent: number;
  connectionFailures: number;
  reconnectionCount: number;
  lastHeartbeat: string;
  recordedAt: string;
}

export interface AppsScriptHealthResponse {
  ok: boolean;
  service?: string;
  version?: string;
  timestamp?: string;
  cameraCount: number;
  alertCount: number;
  latencyMs: number;
  error?: string;
}

export const DEFAULT_APPS_SCRIPT_URL = "";

export function getEnvAppsScriptConfig(): AppsScriptConfig {
  // Named one by one: reading the whole object copies every setting in .env into the public build.
  const isTestEnvironment = import.meta.env.MODE === "test";
  return {
    webAppUrl: isTestEnvironment
      ? ""
      : (import.meta.env.VITE_APPS_SCRIPT_URL ?? DEFAULT_APPS_SCRIPT_URL).trim(),
    apiKey: isTestEnvironment ? "" : (import.meta.env.VITE_APPS_SCRIPT_API_KEY ?? "").trim(),
  };
}

export const APPS_SCRIPT_STORAGE_KEY = "gatewatch_p2_apps_script_v1";
/** Sent when the saved address changes, so sign-in can be checked for the new sheet. */
export const APPS_SCRIPT_CHANGED = "gatewatch-apps-script-changed";

export function readSavedAppsScriptConfig(): { webAppUrl: string; apiKey: string } {
  const envCfg = getEnvAppsScriptConfig();
  if (typeof window === "undefined") return envCfg;
  try {
    const raw = window.localStorage.getItem(APPS_SCRIPT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { webAppUrl?: string; apiKey?: string };
      return {
        webAppUrl: (parsed.webAppUrl || envCfg.webAppUrl).trim(),
        apiKey: (parsed.apiKey ?? envCfg.apiKey).trim(),
      };
    }
  } catch {
    // Ignore storage read failure
  }
  return envCfg;
}

export function isValidAppsScriptUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export class AppsScriptClient {
  private readonly config: AppsScriptConfig;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(
    config: AppsScriptConfig,
    fetchFn: typeof fetch = (...args) => globalThis.fetch(...args),
    timeoutMs: number = 12000,
  ) {
    this.config = config;
    this.fetchFn = fetchFn;
    this.timeoutMs = timeoutMs;
  }

  get isConfigured(): boolean {
    return isValidAppsScriptUrl(this.config.webAppUrl);
  }

  private async requestGet<T>(
    action: string,
    params: Record<string, string | number | undefined> = {},
  ): Promise<AppsScriptEnvelope<T>> {
    if (!this.isConfigured) {
      throw new Error("Google Apps Script Web App URL is not configured.");
    }

    // A session must never appear in an address, so signed-in reads are sent as POST.
    if (readSheetSession(this.config.webAppUrl)) return this.requestPost<T>(action, params);

    const url = new URL(this.config.webAppUrl);
    url.searchParams.set("action", action);
    if (this.config.apiKey) {
      url.searchParams.set("apiKey", this.config.apiKey);
    }
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== "") {
        url.searchParams.set(key, String(value));
      }
    }

    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(url.toString(), {
        method: "GET",
        redirect: "follow",
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Apps Script HTTP ${response.status}`);
      }

      const payload = (await response.json()) as AppsScriptEnvelope<T>;
      if (!payload.ok) {
        throw new Error(payload.error || `Apps Script action '${action}' failed`);
      }
      return payload;
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  private async requestPost<T>(
    action: string,
    body: Record<string, unknown> = {},
  ): Promise<AppsScriptEnvelope<T>> {
    if (!this.isConfigured) {
      throw new Error("Google Apps Script Web App URL is not configured.");
    }

    const session = readSheetSession(this.config.webAppUrl)?.session;
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      // text/plain avoids CORS preflight OPTIONS errors on Google Apps Script Web Apps
      const response = await this.fetchFn(this.config.webAppUrl, {
        method: "POST",
        redirect: "follow",
        headers: {
          "Content-Type": "text/plain;charset=utf-8",
        },
        body: JSON.stringify({
          action,
          ...(this.config.apiKey ? { apiKey: this.config.apiKey } : {}),
          ...(session ? { session } : {}),
          ...body,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Apps Script HTTP ${response.status}`);
      }

      const payload = (await response.json()) as AppsScriptEnvelope<T>;
      if (!payload.ok) {
        noteSheetRefusal(payload.error);
        throw new Error(payload.error || `Apps Script action '${action}' failed`);
      }
      return payload;
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  /** Shared locations, crowd counts and visitors. Always sent as POST, so nothing is in the URL. */
  records<T>(action: string, body: Record<string, unknown>): Promise<AppsScriptEnvelope<T>> {
    return this.requestPost<T>(action, body);
  }

  async checkHealth(): Promise<AppsScriptHealthResponse> {
    const start = performance.now();
    try {
      const res = await this.requestGet<never>("health");
      return {
        ok: true,
        ...(res.service !== undefined ? { service: res.service } : {}),
        ...(res.version !== undefined ? { version: res.version } : {}),
        ...(res.timestamp !== undefined ? { timestamp: res.timestamp } : {}),
        cameraCount: res.cameraCount ?? 0,
        alertCount: res.alertCount ?? 0,
        latencyMs: Math.max(1, Math.round(performance.now() - start)),
      };
    } catch (err) {
      return {
        ok: false,
        cameraCount: 0,
        alertCount: 0,
        latencyMs: Math.max(1, Math.round(performance.now() - start)),
        error: err instanceof Error ? err.message : "Apps Script connection failed",
      };
    }
  }

  async listCameras(): Promise<CameraRecord[]> {
    const res = await this.requestGet<CameraRecord[]>("listCameras");
    return res.data ?? [];
  }

  async createCamera(data: CameraFormInput & { id?: string }): Promise<CameraRecord> {
    const res = await this.requestPost<CameraRecord>("createCamera", { data });
    if (!res.data) throw new Error("Apps Script returned no camera record on create");
    return res.data;
  }

  async updateCamera(id: string, data: Partial<CameraRecord>): Promise<CameraRecord> {
    const res = await this.requestPost<CameraRecord>("updateCamera", { id, data });
    if (!res.data) throw new Error("Apps Script returned no camera record on update");
    return res.data;
  }

  async deleteCamera(id: string): Promise<boolean> {
    const res = await this.requestPost<never>("deleteCamera", { id });
    return Boolean(res.deleted);
  }

  async toggleCamera(id: string, enabled: boolean): Promise<CameraRecord> {
    const res = await this.requestPost<CameraRecord>("toggleCamera", { id, enabled });
    if (!res.data) throw new Error("Apps Script returned no camera record on toggle");
    return res.data;
  }

  async assignZone(id: string, location: string, zone: string): Promise<CameraRecord> {
    const res = await this.requestPost<CameraRecord>("assignZone", { id, location, zone });
    if (!res.data) throw new Error("Apps Script returned no camera record on assignZone");
    return res.data;
  }

  async seedDefaults(cameras: CameraRecord[]): Promise<CameraRecord[]> {
    const res = await this.requestPost<CameraRecord[]>("seedDefaults", { cameras });
    return res.data ?? [];
  }

  async recordHeartbeats(entries: HeartbeatPayload[]): Promise<number> {
    const res = await this.requestPost<never>("recordHeartbeat", { data: entries });
    return res.recorded ?? 0;
  }

  async recordAlert(alert: CameraAlert): Promise<CameraAlert> {
    const res = await this.requestPost<CameraAlert>("recordAlert", { data: alert });
    return res.data ?? alert;
  }

  async listAlerts(limit = 50): Promise<CameraAlert[]> {
    const res = await this.requestGet<CameraAlert[]>("listAlerts", { limit });
    return res.data ?? [];
  }

  async acknowledgeAlert(id: string): Promise<boolean> {
    const res = await this.requestPost<never>("acknowledgeAlert", { id });
    return Boolean(res.updated);
  }
}
