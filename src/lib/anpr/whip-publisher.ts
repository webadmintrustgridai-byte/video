import { stripTrailingSlash } from "./gateway";

export type PublishState = "connecting" | "live" | "interrupted" | "failed" | "closed";

export interface WhipSession {
  close: () => Promise<void>;
}

const PHONE_PATH_PREFIX = "mobile";

const slug = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** Gateway path for one phone, e.g. `mobile/mdu-01/phone-a1b2`. The dashboard parses it back. */
export function buildPhonePath(siteCode: string, deviceId: string): string {
  return `${PHONE_PATH_PREFIX}/${slug(siteCode) || "unassigned"}/${slug(deviceId)}`;
}

export function parsePhonePath(path: string): { siteSlug: string; deviceId: string } | null {
  const [prefix, siteSlug, deviceId, ...rest] = path.split("/");
  if (prefix !== PHONE_PATH_PREFIX || !siteSlug || !deviceId || rest.length > 0) return null;
  return { siteSlug, deviceId };
}

export const siteSlug = (siteCode: string) => slug(siteCode) || "unassigned";
export const whipUrl = (base: string, path: string) => `${stripTrailingSlash(base)}/${path}/whip`;
export const whepUrl = (base: string, path: string) => `${stripTrailingSlash(base)}/${path}/whep`;

function waitForIce(pc: RTCPeerConnection, timeoutMs = 2500): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      globalThis.clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", check);
      resolve();
    };
    const check = () => pc.iceGatheringState === "complete" && finish();
    const timer = globalThis.setTimeout(finish, timeoutMs);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

/**
 * Publishes a camera stream to a media gateway over WHIP (RFC 9725), which is what lets another
 * device watch it. "live" is reported only once the peer connection is actually established.
 * The caller owns the MediaStream: closing the session does not stop its tracks.
 */
export async function publishWhip(
  url: string,
  stream: MediaStream,
  stunServers: string[],
  onState: (state: PublishState) => void,
  fetchFn: typeof fetch = (...args) => globalThis.fetch(...args),
): Promise<WhipSession> {
  if (typeof RTCPeerConnection === "undefined") {
    throw new Error("This browser does not support WebRTC.");
  }
  onState("connecting");
  const pc = new RTCPeerConnection({
    iceServers: stunServers.length > 0 ? [{ urls: stunServers }] : [],
  });
  let resourceUrl: string | null = null;
  let closed = false;

  const close = async () => {
    if (closed) return;
    closed = true;
    pc.close();
    if (resourceUrl) await fetchFn(resourceUrl, { method: "DELETE" }).catch(() => undefined);
  };

  pc.onconnectionstatechange = () => {
    if (closed) return;
    if (pc.connectionState === "connected") onState("live");
    else if (pc.connectionState === "disconnected") onState("interrupted");
    else if (pc.connectionState === "failed") onState("failed");
  };

  try {
    for (const track of stream.getTracks()) {
      pc.addTransceiver(track, { direction: "sendonly", streams: [stream] });
    }
    await pc.setLocalDescription(await pc.createOffer());
    await waitForIce(pc);

    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 8000);
    let response: Response;
    try {
      response = await fetchFn(url, {
        method: "POST",
        headers: { "Content-Type": "application/sdp" },
        body: pc.localDescription?.sdp ?? "",
        signal: controller.signal,
      });
    } catch {
      throw new Error("The video gateway could not be reached.");
    } finally {
      globalThis.clearTimeout(timer);
    }
    if (!response.ok)
      throw new Error(`The video gateway refused the stream (HTTP ${response.status}).`);

    const location = response.headers.get("Location");
    if (location) resourceUrl = new URL(location, url).toString();
    await pc.setRemoteDescription({ type: "answer", sdp: await response.text() });
  } catch (error) {
    await close();
    throw error;
  }
  return { close };
}
