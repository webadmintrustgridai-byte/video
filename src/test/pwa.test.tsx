import fs from "node:fs";
import vm from "node:vm";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OfflineBar } from "@/components/anpr/pwa-bar";
import { AuthProvider } from "@/lib/anpr/auth-context";
import { TOOLS } from "@/lib/anpr/menu-guide";
import { GoogleSheetsSyncService } from "@/lib/anpr/google-sheets-sync-service";
import { registerServiceWorker } from "@/lib/anpr/pwa-service";
import { SOC_PRIMARY_TABS } from "@/lib/anpr/soc-engine";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const site: Record<string, string> = {
  "/": '<script src="/assets/index-a1.js"></script>',
  "/capture": '<script src="/assets/index-a1.js"></script>',
  "/assets/index-a1.js": 'import("assets/screen-b2.js"); import("./assets/index-a1.js")',
  "/assets/screen-b2.js": '"assets/photo-c3.jpg"',
  "/assets/photo-c3.jpg": "photo",
};

/** Runs the real public/sw.js with a small stand-in for the browser's saved files. */
function worker() {
  const saved = new Map<string, Response>();
  const handlers: Record<string, (e: unknown) => void> = {};
  let online = true;
  const key = (r: string | { url: string }) =>
    typeof r === "string" ? r : r.url.replace("https://app.test", "");
  const cache = {
    match: async (r: string | { url: string }) => saved.get(key(r))?.clone(),
    put: async (r: string | { url: string }, res: Response) => void saved.set(key(r), res),
    addAll: async (files: string[]) => files.forEach((f) => saved.set(f, new Response(f))),
  };
  const context = {
    URL,
    Response,
    console,
    fetch: async (r: string | { url: string }) => {
      if (!online) throw new Error("offline");
      const body = site[key(r).split("?")[0]!];
      return new Response(body ?? "missing", { status: body === undefined ? 404 : 200 });
    },
    caches: { open: async () => cache, match: cache.match, keys: async () => [], delete: vi.fn() },
    self: {
      location: { origin: "https://app.test" },
      skipWaiting: async () => undefined,
      clients: { claim: async () => undefined },
      addEventListener: (name: string, fn: (e: unknown) => void) => (handlers[name] = fn),
    },
  };
  vm.runInNewContext(fs.readFileSync("public/sw.js", "utf8"), context);

  const run = async (name: string, event: Record<string, unknown> = {}) => {
    let answer: Promise<Response> | undefined;
    const waits: Promise<unknown>[] = [];
    handlers[name]!({
      ...event,
      waitUntil: (p: Promise<unknown>) => waits.push(p),
      respondWith: (p: Promise<Response>) => (answer = p),
    });
    const response = await answer;
    await Promise.all(waits);
    return response;
  };
  const get = (url: string, mode = "cors") =>
    run("fetch", {
      request: { method: "GET", mode, url: url.startsWith("/") ? "https://app.test" + url : url },
    });
  return { saved, run, get, goOffline: () => (online = false) };
}

describe("installed app", () => {
  it("saves both screens with every file they load, then opens them without internet", async () => {
    const sw = worker();
    await sw.run("install");
    Object.keys(site).forEach((path) => expect(sw.saved.has(path), path).toBe(true));
    sw.goOffline();
    expect(await (await sw.get("/?section=camera-wall", "navigate"))?.text()).toBe(site["/"]);
    expect((await sw.get("/assets/screen-b2.js"))?.status).toBe(200);
  });

  it("never saves Google Sheets, camera video or records", async () => {
    const sw = worker();
    await sw.run("install");
    const before = sw.saved.size;
    for (const url of [
      "https://script.google.com/macros/s/x/exec?action=listCameras&apiKey=k",
      "https://cams.test/live/index.m3u8",
      "/live/index.m3u8",
      "/api/visitors",
    ]) {
      expect(await sw.get(url), url).toBeUndefined();
    }
    expect(sw.saved.size).toBe(before);
  });

  it("registers even when the page has already finished loading", async () => {
    const register = vi.fn(async () => ({}));
    vi.stubGlobal("navigator", { onLine: true, serviceWorker: { register } });
    registerServiceWorker();
    expect(register).toHaveBeenCalledWith("/sw.js");
  });

  it("has home screen shortcuts that open a real screen", () => {
    const manifest = JSON.parse(fs.readFileSync("public/manifest.webmanifest", "utf8")) as {
      shortcuts: { url: string }[];
    };
    const known = new Set<string>([...SOC_PRIMARY_TABS.map((t) => t.id), ...Object.keys(TOOLS)]);
    manifest.shortcuts.forEach(({ url }) => {
      const section = new URL(url, "https://app.test").searchParams.get("section");
      expect(url === "/capture" || known.has(section ?? ""), url).toBe(true);
    });
  });

  it("says so when the internet goes", () => {
    render(<OfflineBar />, { wrapper: AuthProvider });
    expect(screen.queryByRole("status")).toBeNull();
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(screen.getByRole("status")).toHaveTextContent("No internet");
    online.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps records waiting offline instead of dropping them", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    const service = new GoogleSheetsSyncService();
    service.configure("https://script.google.com/macros/s/test/exec");
    for (let i = 0; i < 8; i++) {
      service.syncVehicleTags({ vehicleNumber: `TN ${i}` } as never);
      await service.processQueue();
    }
    expect(service.getPendingQueue()).toHaveLength(8);
    expect(send).not.toHaveBeenCalled();
  });
});
