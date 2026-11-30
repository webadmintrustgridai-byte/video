// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: PWA Client Service & Offline Network Detector
// ============================================================================

export interface PwaStatus {
  isInstalled: boolean;
  canInstall: boolean;
  isOnline: boolean;
  serviceWorkerRegistered: boolean;
  notificationPermission: NotificationPermission | "unsupported";
}

let deferredInstallPrompt: any = null;
const listeners = new Set<(status: PwaStatus) => void>();

function getPwaState(): PwaStatus {
  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
  const isStandalone =
    typeof window !== "undefined" &&
    (window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true);
  const notificationPermission =
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported";

  return {
    isInstalled: isStandalone,
    canInstall: Boolean(deferredInstallPrompt),
    isOnline,
    serviceWorkerRegistered: false,
    notificationPermission,
  };
}

let currentStatus: PwaStatus = getPwaState();

function notifyListeners() {
  currentStatus = getPwaState();
  listeners.forEach((fn) => fn(currentStatus));
}

export function subscribeToPwaStatus(callback: (status: PwaStatus) => void): () => void {
  listeners.add(callback);
  callback(currentStatus);
  return () => {
    listeners.delete(callback);
  };
}

export function registerServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }

  window.addEventListener("online", notifyListeners);
  window.addEventListener("offline", notifyListeners);

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    notifyListeners();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    notifyListeners();
  });

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        currentStatus.serviceWorkerRegistered = true;
        notifyListeners();
      })
      .catch((err) => {
        console.warn("ServiceWorker registration failed:", err);
      });
  });
}

export async function promptPwaInstall(): Promise<boolean> {
  if (!deferredInstallPrompt) return false;
  try {
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    notifyListeners();
    return outcome === "accepted";
  } catch {
    return false;
  }
}

export async function requestPushNotificationPermission(): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return false;
  }
  try {
    const result = await Notification.requestPermission();
    notifyListeners();
    return result === "granted";
  } catch {
    return false;
  }
}
