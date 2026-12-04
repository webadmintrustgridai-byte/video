// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: PWA Service Worker with Explicit Security Isolation
// ============================================================================

const CACHE_NAME = "gatewatch-shell-v8";

// Static App Shell assets for offline UI navigation
const STATIC_APP_SHELL = [
  "/",
  "/capture",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/trustgrid-logo.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

// Sensitive endpoints & streams that MUST NEVER be stored in client CacheStorage
const SENSITIVE_PATTERNS = [
  /\.m3u8($|\?)/i, // Live HLS playlist
  /\.ts($|\?)/i, // Video transport stream chunks
  /\/whep($|\?)/i, // WebRTC signaling
  /\/storage\/v1\/object\/public\/vehicle-snapshots/i, // Vehicle snapshot images
  /\/storage\/v1\/object\/public\/cctv-recordings/i, // CCTV recordings
  /\/rest\/v1\/(detections|visits|vehicles|blacklist|security_alerts|security_audit_logs)/i, // ANPR DB queries
  /\/api\//i,
];

function isSensitiveRequest(url) {
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(url));
}

// Installation: Pre-cache core shell
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => {
        return cache.addAll(STATIC_APP_SHELL).catch((err) => {
          console.warn("PWA Shell pre-cache warning:", err);
        });
      })
      .then(() => self.skipWaiting()),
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

// Fetch handling: Enforce zero-cache on sensitive security feeds and ANPR records
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = request.url;

  // Non-GET requests bypass cache
  if (request.method !== "GET") {
    return;
  }

  // 1. HARDENED SECURITY RULE: Do NOT cache live CCTV streams, sensitive ANPR snapshots, or database records
  if (isSensitiveRequest(url)) {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(
          JSON.stringify({
            error: "Offline",
            message:
              "Live stream and sensitive ANPR telemetry require an active network connection.",
          }),
          {
            status: 503,
            headers: { "Content-Type": "application/json" },
          },
        );
      }),
    );
    return;
  }

  // 2. Static Assets & App Shell: Network-first with cache fallback
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          (url.startsWith(self.location.origin) || url.includes("fonts.googleapis.com"))
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        const cachedResponse = await caches.match(request);
        if (cachedResponse) {
          return cachedResponse;
        }
        // Fallback for HTML navigation requests
        if (request.mode === "navigate") {
          const rootCached = await caches.match("/");
          if (rootCached) return rootCached;
        }
        return new Response("Offline · Gatewatch Security Terminal Disconnected", {
          status: 503,
          headers: { "Content-Type": "text/plain" },
        });
      }),
  );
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
