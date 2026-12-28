import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import type {
  NotificationCategory,
  NotificationChannel,
  NotificationItem,
  WebhookDeliveryLog,
  WebhookEndpoint,
} from "./analytics-types";
import { alertAudio } from "./sound-effects";
import { newUuid } from "./uuid";
import { getSupabaseClient } from "./supabase-client";

interface NotificationContextValue {
  notifications: NotificationItem[];
  unreadCount: number;
  criticalCount: number;
  webhookEndpoints: WebhookEndpoint[];
  webhookLogs: WebhookDeliveryLog[];
  emailSettings: {
    enabled: boolean;
    recipientEmail: string;
    sendOnCritical: boolean;
    sendOnWarning: boolean;
  };

  emitNotification: (
    input: Omit<NotificationItem, "id" | "isRead" | "status" | "createdAt">,
  ) => NotificationItem;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  acknowledgeNotification: (id: string, operatorName?: string) => void;
  resolveNotification: (id: string, notes: string, operatorName?: string) => void;
  deleteNotification: (id: string) => void;

  addWebhookEndpoint: (
    input: Omit<WebhookEndpoint, "id" | "createdAt" | "lastPingAt" | "lastStatus">,
  ) => WebhookEndpoint;
  updateWebhookEndpoint: (id: string, patch: Partial<WebhookEndpoint>) => void;
  deleteWebhookEndpoint: (id: string) => void;
  testPingWebhook: (
    id: string,
  ) => Promise<{ success: boolean; statusCode: number; message: string }>;
  updateEmailSettings: (
    patch: Partial<{
      enabled: boolean;
      recipientEmail: string;
      sendOnCritical: boolean;
      sendOnWarning: boolean;
    }>,
  ) => void;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

const STORAGE_KEYS = {
  NOTIFICATIONS: "gatewatch_p5_notifications_v1",
  WEBHOOKS: "gatewatch_p5_webhooks_v1",
  WEBHOOK_LOGS: "gatewatch_p5_webhook_logs_v1",
  EMAIL_SETTINGS: "gatewatch_p5_email_settings_v1",
};

function safeReadJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

function createSeedNotifications(): NotificationItem[] {
  const now = new Date().toISOString();
  const tMinusMinutes = (m: number) => new Date(Date.now() - m * 60000).toISOString();

  return [
    {
      id: "NOTIF-001",
      title: "SECURITY ALERT: Critical Blacklist BOLO Match",
      message:
        "Target plate MH 12 QX 6077 detected at West Gate Lane. Police FIR #402/2026 active. Barrier held closed.",
      category: "Critical",
      channel: "in_app",
      isRead: false,
      status: "UNACKNOWLEDGED",
      createdAt: tMinusMinutes(12),
      metadata: {
        plateNumber: "MH 12 QX 6077",
        cameraId: "CAM-03",
        location: "West Gate · Residential entry",
        threatLevel: "Critical",
      },
    },
    {
      id: "NOTIF-002",
      title: "PARKING ALERT: Visitor Vehicle Overstay (> 4 Hours)",
      message:
        "Vehicle HR 26 DA 3322 parked in East Wing Deck for 4h 15m. Dwell threshold exceeded.",
      category: "Warning",
      channel: "in_app",
      isRead: false,
      status: "UNACKNOWLEDGED",
      createdAt: tMinusMinutes(35),
      metadata: {
        plateNumber: "HR 26 DA 3322",
        location: "East Wing · Ramp",
        overstayDuration: "4h 15m",
      },
    },
    {
      id: "NOTIF-004",
      title: "SYSTEM: Camera Health & ANPR Sweep Completed",
      message:
        "All 4 primary gate cameras checked: 100% online, stream latency 42ms, average frame rate 29.8 fps.",
      category: "Informational",
      channel: "in_app",
      isRead: true,
      status: "ACKNOWLEDGED",
      createdAt: tMinusMinutes(120),
    },
  ];
}

/** Sending to other systems needs a server, which this app does not have. */
const NOT_SENT = "Sending is not connected yet, so nothing was sent";

// Older versions stored sample endpoints and marked every message as delivered.
const isSampleHook = (id: string) => /^(WH-00[12]|LOG-WH-0[12]|NOTIF-003)$/.test(id);

const savedList = <T extends { id: string }>(key: string): T[] =>
  (safeReadJson<T[]>(key) ?? []).filter((item) => !isSampleHook(item.id));

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    safeReadJson(STORAGE_KEYS.NOTIFICATIONS) || getSupabaseClient()
      ? savedList<NotificationItem>(STORAGE_KEYS.NOTIFICATIONS)
      : createSeedNotifications(),
  );

  const [webhookEndpoints, setWebhookEndpoints] = useState<WebhookEndpoint[]>(() =>
    savedList<WebhookEndpoint>(STORAGE_KEYS.WEBHOOKS).map((hook) => ({
      ...hook,
      lastPingAt: null,
      lastStatus: null,
    })),
  );

  const [webhookLogs, setWebhookLogs] = useState<WebhookDeliveryLog[]>(() =>
    savedList<WebhookDeliveryLog>(STORAGE_KEYS.WEBHOOK_LOGS).map((log) => ({
      ...log,
      status: "NOT_SENT",
      responseCode: null,
    })),
  );

  const [emailSettings, setEmailSettings] = useState({
    enabled: false,
    recipientEmail: "",
    sendOnCritical: true,
    sendOnWarning: false,
  });

  // Sync notifications with Supabase `public.notifications` when connected
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    let cancelled = false;
    const mapRow = (r: Record<string, unknown>): NotificationItem => ({
      id: String(r["id"]),
      title: String(r["title"] ?? ""),
      message: String(r["message"] ?? ""),
      category: (r["category"] as NotificationCategory) || "Informational",
      channel: (r["channel"] as NotificationChannel) || "in_app",
      isRead: Boolean(r["is_read"]),
      status: (r["status"] as NotificationItem["status"]) || "UNACKNOWLEDGED",
      acknowledgedBy: r["acknowledged_by"] ? String(r["acknowledged_by"]) : undefined,
      acknowledgedAt: r["acknowledged_at"] ? String(r["acknowledged_at"]) : undefined,
      resolvedBy: r["resolved_by"] ? String(r["resolved_by"]) : undefined,
      resolvedAt: r["resolved_at"] ? String(r["resolved_at"]) : undefined,
      resolutionNotes: r["resolution_notes"] ? String(r["resolution_notes"]) : undefined,
      metadata: (r["metadata"] as Record<string, unknown>) ?? undefined,
      createdAt: String(r["created_at"] ?? new Date().toISOString()),
    });
    const loadRemote = async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (!cancelled && !error && data) {
        setNotifications(data.map((r) => mapRow(r as Record<string, unknown>)));
      }
    };
    void loadRemote();
    const channel = supabase
      .channel(`notifications-${newUuid()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => {
        void loadRemote();
      })
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, []);

  // Sync to localStorage
  useEffect(() => {
    if (!getSupabaseClient()) safeWriteJson(STORAGE_KEYS.NOTIFICATIONS, notifications);
  }, [notifications]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.WEBHOOKS, webhookEndpoints);
  }, [webhookEndpoints]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.WEBHOOK_LOGS, webhookLogs);
  }, [webhookLogs]);

  useEffect(() => {
    safeWriteJson(STORAGE_KEYS.EMAIL_SETTINGS, emailSettings);
  }, [emailSettings]);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.isRead).length, [notifications]);
  const criticalCount = useMemo(
    () =>
      notifications.filter((n) => n.category === "Critical" && n.status === "UNACKNOWLEDGED")
        .length,
    [notifications],
  );

  function emitNotification(
    input: Omit<NotificationItem, "id" | "isRead" | "status" | "createdAt">,
  ): NotificationItem {
    const now = new Date().toISOString();
    const supabase = getSupabaseClient();
    const item: NotificationItem = {
      ...input,
      id: supabase ? newUuid() : `NOTIF-${Date.now().toString().slice(-6)}`,
      isRead: false,
      status: "UNACKNOWLEDGED",
      createdAt: now,
    };

    setNotifications((prev) => [item, ...prev]);

    if (supabase) {
      void supabase.from("notifications").insert({
        id: item.id,
        title: item.title,
        message: item.message,
        category: item.category,
        channel: item.channel,
        is_read: false,
        status: "UNACKNOWLEDGED",
        metadata: item.metadata ?? {},
        created_at: now,
      });
    }

    // Audio cue
    alertAudio.playAlertSound(item.category);

    // Toast alert
    if (item.category === "Critical") {
      toast.error(item.title, { description: item.message, duration: 8000 });
    } else if (item.category === "Warning") {
      toast.warning(item.title, { description: item.message, duration: 5000 });
    } else {
      toast.info(item.title, { description: item.message });
    }

    // Trigger active webhooks subscribed to event
    const activeHooks = webhookEndpoints.filter((w) => w.enabled);
    activeHooks.forEach((hook) => {
      const deliveryLog: WebhookDeliveryLog = {
        id: `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        webhookId: hook.id,
        webhookName: hook.name,
        event: item.category === "Critical" ? "blacklist_alert" : "overstay",
        payload: {
          notificationId: item.id,
          title: item.title,
          category: item.category,
          metadata: item.metadata,
          timestamp: now,
        },
        status: "NOT_SENT",
        responseCode: null,
        sentAt: now,
        errorDetails: NOT_SENT,
      };
      setWebhookLogs((prev) => [deliveryLog, ...prev].slice(0, 100));
    });

    return item;
  }

  function markAsRead(id: string) {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    const supabase = getSupabaseClient();
    if (supabase) void supabase.from("notifications").update({ is_read: true }).eq("id", id);
  }

  function markAllAsRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    const supabase = getSupabaseClient();
    if (supabase)
      void supabase.from("notifications").update({ is_read: true }).eq("is_read", false);
    toast.success("All notifications marked as read");
  }

  function acknowledgeNotification(id: string, operatorName = "Security Operator") {
    const now = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === id
          ? {
              ...n,
              isRead: true,
              status: "ACKNOWLEDGED",
              acknowledgedBy: operatorName,
              acknowledgedAt: now,
            }
          : n,
      ),
    );
    const supabase = getSupabaseClient();
    if (supabase) {
      void supabase
        .from("notifications")
        .update({
          is_read: true,
          status: "ACKNOWLEDGED",
          acknowledged_by: operatorName,
          acknowledged_at: now,
        })
        .eq("id", id);
    }
    toast.info(`Notification ${id} acknowledged`);
  }

  function resolveNotification(id: string, notes: string, operatorName = "Shift Supervisor") {
    const now = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === id
          ? {
              ...n,
              isRead: true,
              status: "RESOLVED",
              resolvedBy: operatorName,
              resolvedAt: now,
              resolutionNotes: notes,
            }
          : n,
      ),
    );
    const supabase = getSupabaseClient();
    if (supabase) {
      void supabase
        .from("notifications")
        .update({
          is_read: true,
          status: "RESOLVED",
          resolved_by: operatorName,
          resolved_at: now,
          resolution_notes: notes,
        })
        .eq("id", id);
    }
    toast.success(`Notification ${id} marked resolved`);
  }

  function deleteNotification(id: string) {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    const supabase = getSupabaseClient();
    if (supabase) void supabase.from("notifications").delete().eq("id", id);
  }

  function addWebhookEndpoint(
    input: Omit<WebhookEndpoint, "id" | "createdAt" | "lastPingAt" | "lastStatus">,
  ): WebhookEndpoint {
    const newHook: WebhookEndpoint = {
      ...input,
      id: `WH-${Date.now().toString().slice(-4)}`,
      createdAt: new Date().toISOString(),
      lastPingAt: null,
      lastStatus: null,
    };
    setWebhookEndpoints((prev) => [newHook, ...prev]);
    toast.success(`Webhook endpoint '${newHook.name}' configured`);
    return newHook;
  }

  function updateWebhookEndpoint(id: string, patch: Partial<WebhookEndpoint>) {
    setWebhookEndpoints((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
    toast.success("Webhook endpoint updated");
  }

  function deleteWebhookEndpoint(id: string) {
    setWebhookEndpoints((prev) => prev.filter((w) => w.id !== id));
    toast.info("Webhook endpoint removed");
  }

  async function testPingWebhook(
    id: string,
  ): Promise<{ success: boolean; statusCode: number; message: string }> {
    const hook = webhookEndpoints.find((w) => w.id === id);
    if (!hook) return { success: false, statusCode: 404, message: "Webhook not found" };

    const now = new Date().toISOString();
    const testLog: WebhookDeliveryLog = {
      id: `PING-${Date.now()}`,
      webhookId: hook.id,
      webhookName: hook.name,
      event: "test_ping",
      payload: {
        test: true,
        source: "Gatewatch Platform",
        timestamp: now,
      },
      status: "NOT_SENT",
      responseCode: null,
      sentAt: now,
      errorDetails: NOT_SENT,
    };

    setWebhookLogs((prev) => [testLog, ...prev]);

    toast.error(NOT_SENT);
    return { success: false, statusCode: 0, message: NOT_SENT };
  }

  function updateEmailSettings(
    patch: Partial<{
      enabled: boolean;
      recipientEmail: string;
      sendOnCritical: boolean;
      sendOnWarning: boolean;
    }>,
  ) {
    setEmailSettings((prev) => ({ ...prev, ...patch }));
    toast.success("Saved on this device. Email sending is not connected yet");
  }

  const value: NotificationContextValue = {
    notifications,
    unreadCount,
    criticalCount,
    webhookEndpoints,
    webhookLogs,
    emailSettings,
    emitNotification,
    markAsRead,
    markAllAsRead,
    acknowledgeNotification,
    resolveNotification,
    deleteNotification,
    addWebhookEndpoint,
    updateWebhookEndpoint,
    deleteWebhookEndpoint,
    testPingWebhook,
    updateEmailSettings,
  };

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export function useNotifications(): NotificationContextValue {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotifications must be used within a <NotificationProvider />");
  }
  return context;
}
