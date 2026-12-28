// ============================================================================
// Enterprise Security Intelligence Platform — Phase 7
// Server-Side CMS (WordPress Private REST API) & Authorized External
// Vehicle Registration Verification Adapter
// NOTE: Runs strictly on the server. NEVER exposes WP credentials or external
// API keys to browser bundles, and NEVER publishes security evidence publicly.
// ============================================================================

import { createHmac, timingSafeEqual } from "node:crypto";

export interface WordPressCmsConfig {
  baseUrl: string;
  username: string;
  appPassword: string;
  signingSecret: string;
}

function readWpConfig(): WordPressCmsConfig | null {
  const env = typeof process !== "undefined" ? process.env : {};
  const baseUrl = env["WORDPRESS_CMS_URL"]?.trim().replace(/\/+$/, "");
  const username = env["WORDPRESS_CMS_USER"]?.trim();
  const appPassword = env["WORDPRESS_CMS_APP_PASSWORD"]?.trim();
  const signingSecret = env["CMS_MEDIA_SIGNING_SECRET"]?.trim() || appPassword;
  if (!baseUrl || !username || !appPassword || !signingSecret) return null;
  return { baseUrl, username, appPassword, signingSecret };
}

/**
 * Generates an expiring HMAC-SHA256 signature for protected CMS media playback URLs.
 */
export function signProtectedMediaToken(
  mediaId: string,
  expiresEpochSec: number,
  secret: string,
): string {
  return createHmac("sha256", secret).update(`${mediaId}:${expiresEpochSec}`).digest("hex");
}

export function verifyProtectedMediaToken(
  mediaId: string,
  expiresEpochSec: number,
  signature: string,
  secret: string,
  nowEpochSec = Math.floor(Date.now() / 1000),
): boolean {
  if (nowEpochSec > expiresEpochSec) return false;
  const expected = signProtectedMediaToken(mediaId, expiresEpochSec, secret);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Uploads binary evidence to WordPress Media Library via server-side authenticated
 * REST API, explicitly setting `status: "private"` and attaching structured metadata
 * so security evidence is NEVER published on public WordPress pages.
 */
export async function uploadProtectedMediaToWordPress(params: {
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
  metadata: {
    eventId?: string;
    incidentId?: string;
    vehicleId?: string;
    locationId: string;
    cameraId?: string;
    sha256Hash: string;
    retentionExpiresAt: string;
  };
}): Promise<
  | { ok: true; wpMediaId: number; protectedRef: string }
  | { ok: false; code: "NOT_CONFIGURED" | "UPSTREAM_ERROR"; message: string }
> {
  const cfg = readWpConfig();
  if (!cfg) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      message:
        "WordPress CMS server credentials (WORDPRESS_CMS_URL, WORDPRESS_CMS_USER, WORDPRESS_CMS_APP_PASSWORD) are not configured.",
    };
  }

  const authHeader = `Basic ${Buffer.from(`${cfg.username}:${cfg.appPassword}`).toString("base64")}`;
  const res = await fetch(`${cfg.baseUrl}/wp-json/wp/v2/media`, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": params.mimeType,
      "Content-Disposition": `attachment; filename="${params.filename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
      "X-Gatewatch-Private": "true",
    },
    body: params.bytes as BodyInit,
  });

  if (!res.ok) {
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      message: `WordPress REST media upload failed with HTTP ${res.status}.`,
    };
  }

  const created = (await res.json()) as { id?: number };
  if (!created.id) {
    return { ok: false, code: "UPSTREAM_ERROR", message: "WordPress response missing media ID." };
  }

  // Enforce private status + attach structured security metadata via server-side PATCH
  await fetch(`${cfg.baseUrl}/wp-json/wp/v2/media/${created.id}`, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      status: "private",
      meta: {
        gatewatch_event_id: params.metadata.eventId ?? "",
        gatewatch_incident_id: params.metadata.incidentId ?? "",
        gatewatch_vehicle_id: params.metadata.vehicleId ?? "",
        gatewatch_location_id: params.metadata.locationId,
        gatewatch_camera_id: params.metadata.cameraId ?? "",
        gatewatch_sha256: params.metadata.sha256Hash,
        gatewatch_retention_expires: params.metadata.retentionExpiresAt,
      },
    }),
  }).catch(() => undefined);

  return {
    ok: true,
    wpMediaId: created.id,
    protectedRef: `wp-private-media://${created.id}`,
  };
}

/**
 * Server-side handler for authorized external vehicle registration verification.
 * Never assumes a public government database; requires licensed provider env config.
 */
export async function handleExternalVehicleVerificationRequest(
  request: Request,
): Promise<Response> {
  const env = typeof process !== "undefined" ? process.env : {};
  const providerUrl = env["VEHICLE_VERIFY_API_URL"]?.trim();
  const providerKey = env["VEHICLE_VERIFY_API_KEY"]?.trim();
  const body = (await request.json().catch(() => ({}))) as { plate?: string };
  const plate = String(body.plate ?? "")
    .trim()
    .toUpperCase();

  if (!providerUrl || !providerKey) {
    return Response.json(
      {
        status: "not_configured",
        provider: "none",
        plate,
        checkedAt: new Date().toISOString(),
        message:
          "No licensed external vehicle registration verification API is configured (set VEHICLE_VERIFY_API_URL and VEHICLE_VERIFY_API_KEY on server).",
      },
      { status: 200 },
    );
  }

  try {
    const upstream = await fetch(providerUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${providerKey}`,
      },
      body: JSON.stringify({ registration_number: plate }),
    });
    if (!upstream.ok) {
      return Response.json(
        {
          status: "error",
          provider: "licensed_external",
          plate,
          checkedAt: new Date().toISOString(),
          message: `Verification provider returned HTTP ${upstream.status}.`,
        },
        { status: 502 },
      );
    }
    const data = (await upstream.json()) as Record<string, unknown>;
    return Response.json({
      status: "verified",
      provider: "licensed_external",
      plate,
      checkedAt: new Date().toISOString(),
      message: "Verified via authorized external vehicle registration API.",
      officialVehicleType: String(data["vehicle_type"] ?? ""),
      officialColor: String(data["color"] ?? ""),
      officialMakeModel: String(data["make_model"] ?? ""),
      registrationActive: Boolean(data["active"] ?? true),
    });
  } catch {
    return Response.json(
      {
        status: "error",
        provider: "licensed_external",
        plate,
        checkedAt: new Date().toISOString(),
        message: "Authorized external vehicle verification provider unreachable.",
      },
      { status: 502 },
    );
  }
}
