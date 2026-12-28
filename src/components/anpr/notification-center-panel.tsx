import {
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Eye,
  Globe,
  Info,
  Mail,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  Webhook,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  NotificationCategory,
  NotificationChannel,
  NotificationItem,
} from "@/lib/anpr/analytics-types";
import { useNotifications } from "@/lib/anpr/notification-context";

export function NotificationCenterPanel() {
  const {
    notifications,
    unreadCount,
    criticalCount,
    webhookEndpoints,
    webhookLogs,
    emailSettings,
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
  } = useNotifications();

  const [activeTab, setActiveTab] = useState<string>("feed");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [channelFilter, setChannelFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Resolve Modal State
  const [resolvingItem, setResolvingItem] = useState<NotificationItem | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState<string>("");

  // Add Webhook Modal State
  const [isAddWebhookOpen, setIsAddWebhookOpen] = useState<boolean>(false);
  const [newHookName, setNewHookName] = useState<string>("");
  const [newHookUrl, setNewHookUrl] = useState<string>("");
  const [newHookSecret, setNewHookSecret] = useState<string>(
    "gw_token_" + Math.random().toString(36).slice(2, 10),
  );

  // Email form state
  const [emailInput, setEmailInput] = useState<string>(emailSettings.recipientEmail);
  const [sendOnCritical, setSendOnCritical] = useState<boolean>(emailSettings.sendOnCritical);
  const [sendOnWarning, setSendOnWarning] = useState<boolean>(emailSettings.sendOnWarning);

  // Filtered notifications
  const filteredNotifications = notifications.filter((item) => {
    if (categoryFilter !== "ALL" && item.category !== categoryFilter) return false;
    if (channelFilter !== "ALL" && item.channel !== channelFilter) return false;
    if (statusFilter === "UNACKNOWLEDGED" && item.status !== "UNACKNOWLEDGED") return false;
    if (statusFilter === "RESOLVED" && item.status !== "RESOLVED") return false;
    if (statusFilter === "UNREAD" && item.isRead) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        item.title.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        item.metadata?.plateNumber?.toLowerCase().includes(q);
      if (!match) return false;
    }

    return true;
  });

  function handleSaveEmail() {
    updateEmailSettings({
      recipientEmail: emailInput.trim(),
      sendOnCritical,
      sendOnWarning,
    });
  }

  function handleCreateWebhook() {
    if (!newHookName.trim() || !newHookUrl.trim()) {
      toast.error("Please provide both name and endpoint URL");
      return;
    }

    addWebhookEndpoint({
      name: newHookName.trim(),
      url: newHookUrl.trim(),
      secretToken: newHookSecret.trim(),
      subscribedEvents: ["blacklist_alert", "gate_emergency", "overstay"],
      enabled: true,
    });

    setNewHookName("");
    setNewHookUrl("");
    setIsAddWebhookOpen(false);
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground sm:text-3xl">
              Notification Center & Integrations
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-primary/35 bg-primary/10 px-2 py-1 font-mono text-[9px] font-semibold uppercase text-primary">
              <span className="size-1.5 rounded-full bg-primary" />
              Live Gateway Relay
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            Centralized notification hub, SIEM webhook dispatchers, email alerts, and incident
            resolution audit trails
          </p>
        </div>

        {/* Global Quick Action */}
        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={markAllAsRead}
              className="gap-1.5 text-xs"
            >
              <CheckCheck className="size-3.5 text-ops-positive" />
              Mark All Read
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            onClick={() => setIsAddWebhookOpen(true)}
            className="gap-1.5 text-xs"
          >
            <Plus className="size-3.5" />
            Add Webhook
          </Button>
        </div>
      </div>

      {/* KPI Tiles Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border/80 bg-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Total Notifications</p>
            <Bell className="size-4 text-primary" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
            {notifications.length}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">All logged system events</p>
        </div>

        <div className="rounded-lg border border-border/80 bg-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Unread Alerts</p>
            <BellRing className="size-4 text-ops-warning" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-ops-warning">
            {unreadCount}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Awaiting operator review</p>
        </div>

        <div className="rounded-lg border border-border/80 bg-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Critical Incidents</p>
            <ShieldAlert className="size-4 text-destructive" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-destructive">
            {criticalCount}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">
            Active unacknowledged BOLO/threats
          </p>
        </div>

        <div className="rounded-lg border border-border/80 bg-card p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">Active Webhooks</p>
            <Webhook className="size-4 text-primary" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-foreground">
            {webhookEndpoints.filter((w) => w.enabled).length} / {webhookEndpoints.length}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Relay endpoints connected</p>
        </div>
      </div>

      {/* Main Tabs Container */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="bg-card border border-border/80">
          <TabsTrigger value="feed" className="gap-1.5 text-xs">
            <Bell className="size-3.5" />
            Alerts Feed ({notifications.length})
          </TabsTrigger>
          <TabsTrigger value="webhooks" className="gap-1.5 text-xs">
            <Webhook className="size-3.5" />
            Webhook Integrations ({webhookEndpoints.length})
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-1.5 text-xs">
            <Globe className="size-3.5" />
            Webhook Dispatch Logs ({webhookLogs.length})
          </TabsTrigger>
          <TabsTrigger value="email" className="gap-1.5 text-xs">
            <Mail className="size-3.5" />
            Email Alert Settings
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Alerts Feed */}
        <TabsContent value="feed" className="space-y-4">
          {/* Filters Bar */}
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border/80 bg-card p-3 text-xs">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search notifications or plate…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 pl-8 text-xs bg-ops-panel"
              />
            </div>

            {/* Category Filter */}
            <select
              aria-label="Filter by notification severity"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-8 rounded-md border border-input bg-ops-panel px-2 text-xs text-foreground focus:outline-none"
            >
              <option value="ALL">All Severities</option>
              <option value="Critical">Critical</option>
              <option value="Warning">Warning</option>
              <option value="Informational">Informational</option>
            </select>

            {/* Channel Filter */}
            <select
              aria-label="Filter by notification channel"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="h-8 rounded-md border border-input bg-ops-panel px-2 text-xs text-foreground focus:outline-none"
            >
              <option value="ALL">All Channels</option>
              <option value="in_app">In-App</option>
              <option value="email">Email</option>
              <option value="webhook">Webhook</option>
            </select>

            {/* Status Filter */}
            <select
              aria-label="Filter by notification status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-md border border-input bg-ops-panel px-2 text-xs text-foreground focus:outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="UNREAD">Unread Only</option>
              <option value="UNACKNOWLEDGED">Unacknowledged</option>
              <option value="RESOLVED">Resolved</option>
            </select>
          </div>

          {/* Notifications List */}
          <div className="space-y-2.5">
            {filteredNotifications.length === 0 ? (
              <div className="rounded-lg border border-border/80 bg-card p-12 text-center text-xs text-muted-foreground">
                <Bell className="mx-auto size-8 opacity-40 mb-2" />
                <p>No notifications match the active filter criteria.</p>
              </div>
            ) : (
              filteredNotifications.map((item) => (
                <div
                  key={item.id}
                  onClick={() => markAsRead(item.id)}
                  className={`relative rounded-lg border p-4 transition-colors ${
                    item.category === "Critical"
                      ? "border-destructive/40 bg-destructive/5"
                      : item.category === "Warning"
                        ? "border-ops-warning/40 bg-ops-warning/5"
                        : "border-border/80 bg-card"
                  } ${!item.isRead ? "ring-1 ring-primary/40" : "opacity-90"}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div
                        className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md ${
                          item.category === "Critical"
                            ? "bg-destructive/15 text-destructive"
                            : item.category === "Warning"
                              ? "bg-ops-warning/15 text-ops-warning"
                              : "bg-primary/15 text-primary"
                        }`}
                      >
                        {item.category === "Critical" ? (
                          <AlertTriangle className="size-4" />
                        ) : item.category === "Warning" ? (
                          <Clock className="size-4" />
                        ) : (
                          <Info className="size-4" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                          {!item.isRead && (
                            <span className="size-2 rounded-full bg-primary" title="Unread" />
                          )}
                          <Badge
                            variant="outline"
                            className={`font-mono text-[9px] uppercase ${
                              item.category === "Critical"
                                ? "border-destructive text-destructive"
                                : item.category === "Warning"
                                  ? "border-ops-warning text-ops-warning"
                                  : "border-primary text-primary"
                            }`}
                          >
                            {item.category}
                          </Badge>
                          <Badge variant="secondary" className="font-mono text-[9px] uppercase">
                            {item.channel}
                          </Badge>
                        </div>

                        <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                          {item.message}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center gap-4 text-[10px] font-mono text-muted-foreground">
                          <span>{new Date(item.createdAt).toLocaleString("en-IN")}</span>
                          {item.metadata?.location && (
                            <span>· Location: {item.metadata.location}</span>
                          )}
                          {item.status === "RESOLVED" ? (
                            <span className="text-ops-positive font-semibold">
                              ✓ Resolved by {item.resolvedBy || "Supervisor"} (
                              {item.resolutionNotes || "No notes"})
                            </span>
                          ) : item.status === "ACKNOWLEDGED" ? (
                            <span className="text-primary font-semibold">
                              ✓ Acknowledged by {item.acknowledgedBy || "Operator"}
                            </span>
                          ) : (
                            <span className="text-ops-warning">Pending Action</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.status === "UNACKNOWLEDGED" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            acknowledgeNotification(item.id);
                          }}
                          className="h-7 px-2 text-[10px] gap-1"
                        >
                          <Check className="size-3" />
                          Ack
                        </Button>
                      )}

                      {item.status !== "RESOLVED" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setResolvingItem(item);
                            setResolutionNotes("");
                          }}
                          className="h-7 px-2 text-[10px] gap-1 text-ops-positive border-ops-positive/40 hover:bg-ops-positive/10"
                        >
                          <CheckCircle2 className="size-3" />
                          Resolve
                        </Button>
                      )}

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNotification(item.id);
                        }}
                        className="size-7 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </TabsContent>

        {/* Tab 2: Webhooks Management */}
        <TabsContent value="webhooks" className="space-y-4">
          <div className="flex items-center justify-between border-b border-border/70 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Registered Webhook Relays</h2>
              <p className="text-xs text-muted-foreground">
                Addresses of other systems to tell about events. Sending is not connected yet, so
                nothing leaves this app.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => setIsAddWebhookOpen(true)}
              className="gap-1.5 text-xs"
            >
              <Plus className="size-3.5" />
              Add Webhook
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {webhookEndpoints.map((hook) => (
              <div
                key={hook.id}
                className="rounded-lg border border-border/80 bg-card p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">{hook.name}</h3>
                    <p className="font-mono text-[11px] text-muted-foreground break-all mt-0.5">
                      {hook.url}
                    </p>
                  </div>
                  <Switch
                    checked={hook.enabled}
                    onCheckedChange={(checked) =>
                      updateWebhookEndpoint(hook.id, { enabled: checked })
                    }
                  />
                </div>

                <div className="flex flex-wrap gap-1">
                  {hook.subscribedEvents.map((evt) => (
                    <span
                      key={evt}
                      className="rounded bg-secondary/80 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground"
                    >
                      {evt}
                    </span>
                  ))}
                </div>

                <div className="flex items-center justify-between border-t border-border/70 pt-2.5 text-[10px] text-muted-foreground font-mono">
                  <span>Status: Not connected</span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => testPingWebhook(hook.id)}
                      className="h-6 px-2 text-[9px] gap-1"
                    >
                      <Send className="size-2.5" />
                      Test Ping
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteWebhookEndpoint(hook.id)}
                      className="size-6 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* Tab 3: Webhook Delivery Logs */}
        <TabsContent value="logs" className="space-y-4">
          <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
            <div className="p-3 border-b border-border/70 font-semibold text-xs text-foreground">
              Recent Webhook Dispatch Audit History
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/70 bg-secondary/40 font-mono text-[10px] uppercase text-muted-foreground">
                    <th className="p-3">Time</th>
                    <th className="p-3">Webhook Endpoint</th>
                    <th className="p-3">Event Type</th>
                    <th className="p-3">HTTP Status</th>
                    <th className="p-3">Payload Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {webhookLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-xs text-muted-foreground">
                        No webhook dispatches recorded yet.
                      </td>
                    </tr>
                  ) : (
                    webhookLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-ops-panel/60">
                        <td className="p-3 font-mono text-[10px] text-muted-foreground whitespace-nowrap">
                          {new Date(log.sentAt).toLocaleTimeString("en-IN")}
                        </td>
                        <td className="p-3 font-medium text-foreground">{log.webhookName}</td>
                        <td className="p-3">
                          <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[9px] text-primary">
                            {log.event}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-[10px]">
                          <span className="font-bold">
                            {log.status === "SUCCESS" ? `${log.responseCode} OK` : "Not sent"}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-[10px] text-muted-foreground truncate max-w-xs">
                          {JSON.stringify(log.payload)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        {/* Tab 4: Email Alert Preferences */}
        <TabsContent value="email" className="space-y-4">
          <div className="rounded-lg border border-border/80 bg-card p-6 max-w-xl space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Email Alert Configuration</h2>
              <p className="text-xs text-muted-foreground">
                Choose who should get emails. Email sending is not connected yet, so no email is
                sent.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="input-email-recipient"
                className="font-mono text-xs uppercase text-muted-foreground"
              >
                Recipient Email Address
              </label>
              <Input
                id="input-email-recipient"
                type="email"
                placeholder="name@company.com"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="bg-ops-panel"
              />
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Dispatch on Critical Blacklist BOLO
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Send instantaneous email alert when stolen or FIR-flagged vehicle is identified
                  </p>
                </div>
                <Switch checked={sendOnCritical} onCheckedChange={setSendOnCritical} />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Dispatch on Overstay Warnings
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    Send digest email when visitors exceed maximum allowable parking duration
                  </p>
                </div>
                <Switch checked={sendOnWarning} onCheckedChange={setSendOnWarning} />
              </div>
            </div>

            <div className="pt-4 border-t border-border/70 flex justify-end">
              <Button type="button" onClick={handleSaveEmail} className="gap-1.5 text-xs">
                Save Email Preferences
              </Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Resolve Incident Dialog */}
      {resolvingItem && (
        <Dialog open={Boolean(resolvingItem)} onOpenChange={() => setResolvingItem(null)}>
          <DialogContent className="max-w-md bg-card">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">
                Resolve Security Notification
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <p className="text-xs text-muted-foreground">{resolvingItem.title}</p>
              <div className="space-y-1">
                <label
                  htmlFor="incident-resolution-notes"
                  className="font-mono text-[10px] uppercase text-muted-foreground"
                >
                  Resolution Notes & Disposition *
                </label>
                <textarea
                  id="incident-resolution-notes"
                  rows={3}
                  placeholder="e.g. Local police patrol notified, barrier locked down, vehicle driver escorted to campus security office."
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  className="w-full rounded-md border border-input bg-ops-panel p-2.5 text-xs text-foreground focus:outline-none"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setResolvingItem(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!resolutionNotes.trim()}
                onClick={() => {
                  resolveNotification(resolvingItem.id, resolutionNotes.trim());
                  setResolvingItem(null);
                }}
              >
                Mark Resolved
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Add Webhook Dialog */}
      {isAddWebhookOpen && (
        <Dialog open={isAddWebhookOpen} onOpenChange={setIsAddWebhookOpen}>
          <DialogContent className="max-w-md bg-card">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">
                Add Webhook Relay Endpoint
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="space-y-1">
                <label
                  htmlFor="webhook-name-input"
                  className="font-mono text-[10px] uppercase text-muted-foreground"
                >
                  Webhook Name
                </label>
                <Input
                  id="webhook-name-input"
                  placeholder="e.g. Central SIEM Dispatch"
                  value={newHookName}
                  onChange={(e) => setNewHookName(e.target.value)}
                  className="bg-ops-panel text-xs"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="webhook-url-input"
                  className="font-mono text-[10px] uppercase text-muted-foreground"
                >
                  Target Endpoint URL (HTTPS)
                </label>
                <Input
                  id="webhook-url-input"
                  placeholder="https://siem.campus-security.local/v1/events"
                  value={newHookUrl}
                  onChange={(e) => setNewHookUrl(e.target.value)}
                  className="bg-ops-panel font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="webhook-secret-input"
                  className="font-mono text-[10px] uppercase text-muted-foreground"
                >
                  Secret HMAC Token
                </label>
                <Input
                  id="webhook-secret-input"
                  value={newHookSecret}
                  onChange={(e) => setNewHookSecret(e.target.value)}
                  className="bg-ops-panel font-mono text-xs"
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsAddWebhookOpen(false)}
              >
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={handleCreateWebhook}>
                Save Webhook
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
