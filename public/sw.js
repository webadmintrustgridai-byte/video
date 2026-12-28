// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: PWA Service Worker with Explicit Security Isolation
// ============================================================================

const CACHE_NAME = "gatewatch-shell-v10";

// Screens that open without internet
const SCREENS = ["/", "/capture"];

const STATIC_FILES = [
  "/manifest.webmanifest",
  "/favicon.ico",
  "/trustgrid-logo.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

// Sensitive endpoints & streams that MUST NEVER be stored in client CacheStorage
// (DPDP & Mobile PWA Privacy Rule: never cache visitor PII, ID docs, signed URLs, or video)
const SENSITIVE_PATTERNS = [
  /\.m3u8($|\?)/i, // Live HLS playlist
  /\.ts($|\?)/i, // Video transport stream chunks
  /\.(mp4|webm|mkv)($|\?)/i, // Recorded security video clips
  /\/(whep|whip)($|\?)/i, // WebRTC signaling
  /\/storage\/v1\//i, // All private/public Supabase storage media & snapshots
  /\/rest\/v1\//i, // All Supabase REST queries (visitors, registrations, profiles, detections, visits, alerts, audit)
  /\/auth\/v1\//i, // Auth sessions & MFA tokens
  /\/api\//i, // All server API routes & signed CMS media proxy
  /[?&]token=/i, // Expiring signed media URLs
];

function isSensitiveRequest(url) {
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(url));
}

/**
 * Saves a screen together with every built file it can load, then the screen itself.
 * The screen goes last, so a saved screen never points at files that are missing.
 */
async function saveScreen(path, response) {
  const cache = await caches.open(CACHE_NAME);
  const found = new Set();
  const collect = (text) => {
    const names = text.match(/assets\/[\w.-]+\.(?:js|css|jpg|png|svg|woff2)/g) || [];
    return names.map((name) => "/" + name).filter((file) => !found.has(file));
  };

  let next = collect(await response.clone().text());
  while (next.length > 0) {
    next.forEach((file) => found.add(file));
    const texts = await Promise.all(
      [...new Set(next)].map(async (file) => {
        let saved = await cache.match(file);
        if (!saved) {
          saved = await fetch(file);
          if (!saved.ok) throw new Error(`Could not save ${file}`);
          await cache.put(file, saved.clone());
        }
        return file.endsWith(".js") ? saved.text() : "";
      }),
    );
    next = [...new Set(texts.flatMap(collect))];
  }
  await cache.put(path, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(STATIC_FILES);
      for (const path of SCREENS) {
        const response = await fetch(path, { cache: "no-store" });
        if (!response.ok) throw new Error(`Could not save ${path}`);
        await saveScreen(path, response);
      }
      await self.skipWaiting();
    })(),
  );
});

// Activation: Clean up older cache versions
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)),
        );
      })
      .then(() => self.clients.claim()),
  );
});

function offlineAnswer(message) {
  return new Response(JSON.stringify({ error: "Offline", message }), {
    status: 503,
    headers: { "Content-Type": "application/json" },
  });
}

/** Newest version when online, saved version when not. */
async function openScreen(event, path) {
  try {
    const response = await fetch(event.request);
    if (response.ok && SCREENS.includes(path)) {
      event.waitUntil(saveScreen(path, response.clone()).catch(() => undefined));
    }
    return response;
  } catch {
    return (
      (await caches.match(path)) ||
      (await caches.match("/")) ||
      offlineAnswer("Open Gatewatch once with internet first.")
    );
  }
}

/** Built files never change under the same name, so the saved copy is used first. */
async function openFile(request) {
  const saved = await caches.match(request);
  if (saved) return saved;
  try {
    const response = await fetch(request);
    if (response.ok || response.type === "opaque") {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return offlineAnswer("This file needs a network connection.");
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Google Sheets, camera streams and every other site go straight to the network, never saved
  if (url.origin !== self.location.origin) {
    if (FONT_HOSTS.includes(url.hostname)) event.respondWith(openFile(request));
    return;
  }

  // Camera video, snapshots and records are never saved, even from this address
  if (isSensitiveRequest(request.url)) return;

  if (request.mode === "navigate") {
    event.respondWith(openScreen(event, url.pathname));
  } else if (url.pathname.startsWith("/assets/") || STATIC_FILES.includes(url.pathname)) {
    event.respondWith(openFile(request));
  }
});

// Push notification listener
self.addEventListener("push", (event) => {
  let data = { title: "Gatewatch Security Alert", body: "New security notification." };
  try {
    if (event.data) {
      data = event.data.json();
    }
  } catch {
    if (event.data) {
      data.body = event.data.text();
    }
  }

  const options = {
    body: data.body,
    icon: "/icons/icon-192.png",
    badge: "/favicon.ico",
    vibrate: [200, 100, 200],
    data: data.url || "/",
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

// Push notification click
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data || "/";
  event.waitUntil(
    clients.matchAll({ type: "window" }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url === targetUrl && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    }),
  );
});
