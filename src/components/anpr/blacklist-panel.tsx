import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Edit2,
  FileText,
  Info,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { normalizeIndianPlateNumber } from "@/lib/anpr/indian-plate-normalizer";
import { useRegistry } from "@/lib/anpr/registry-context";
import type { BlacklistRecord, ThreatLevel } from "@/lib/anpr/registry-types";

export function BlacklistPanel() {
  const {
    blacklist,
    addToBlacklist,
    updateBlacklist,
    resolveBlacklist,
    deleteFromBlacklist,
  } = useRegistry();

  const [search, setSearch] = useState("");
  const [threatFilter, setThreatFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<BlacklistRecord | null>(null);
  const [resolveTarget, setResolveTarget] = useState<BlacklistRecord | null>(null);
  const [resolveNotes, setResolveNotes] = useState("");

  // Form state
  const [formPlate, setFormPlate] = useState("");
  const [formReason, setFormReason] = useState("");
  const [formThreat, setFormThreat] = useState<ThreatLevel>("Warning");
  const [formAddedBy, setFormAddedBy] = useState("Chief Security Officer");
  const [formEvidence, setFormEvidence] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return blacklist.filter((b) => {
      if (threatFilter !== "ALL" && b.threatLevel !== threatFilter) return false;
      if (statusFilter !== "ALL" && b.status !== statusFilter) return false;
      if (!q) return true;
      return [
        b.vehicleNumber,
        b.reason,
        b.threatLevel,
        b.addedBy,
        b.supportingEvidence,
      ].some((f) => f.toLowerCase().includes(q));
    });
  }, [blacklist, search, threatFilter, statusFilter]);

  const stats = useMemo(() => {
    const total = blacklist.length;
    const critical = blacklist.filter((b) => b.threatLevel === "Critical" && b.status === "ACTIVE").length;
    const warning = blacklist.filter((b) => b.threatLevel === "Warning" && b.status === "ACTIVE").length;
    const informational = blacklist.filter((b) => b.threatLevel === "Informational" && b.status === "ACTIVE").length;
    return { total, critical, warning, informational };
  }, [blacklist]);

  function handleOpenAdd() {
    setEditingEntry(null);
    setFormPlate("");
    setFormReason("");
    setFormThreat("Warning");
    setFormAddedBy("Security Operations Command");
    setFormEvidence("");
    setIsAddOpen(true);
  }

  function handleOpenEdit(entry: BlacklistRecord) {
    setEditingEntry(entry);
    setFormPlate(entry.vehicleNumber);
    setFormReason(entry.reason);
    setFormThreat(entry.threatLevel);
    setFormAddedBy(entry.addedBy);
    setFormEvidence(entry.supportingEvidence);
    setIsAddOpen(true);
  }

  async function handleSaveBlacklist() {
    if (!formPlate.trim() || !formReason.trim()) return;

    const norm = normalizeIndianPlateNumber(formPlate);
    const normalizedPlate = norm.normalizedPlate;

    if (editingEntry) {
      await updateBlacklist(editingEntry.id, {
        vehicleNumber: normalizedPlate,
        normalizedPlate,
        reason: formReason.trim(),
        threatLevel: formThreat,
        addedBy: formAddedBy.trim(),
        supportingEvidence: formEvidence.trim(),
      });
    } else {
      await addToBlacklist({
        vehicleNumber: normalizedPlate,
        normalizedPlate,
        reason: formReason.trim(),
        threatLevel: formThreat,
        addedBy: formAddedBy.trim(),
        addedDate: new Date().toISOString(),
        status: "ACTIVE",
        supportingEvidence: formEvidence.trim(),
      });
    }

    setIsAddOpen(false);
  }

  async function handleConfirmResolve() {
    if (!resolveTarget) return;
    await resolveBlacklist(resolveTarget.id, resolveNotes || "Cleared by security supervisor");
    setResolveTarget(null);
    setResolveNotes("");
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            Blacklist & Threat Management
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Banned vehicles registry · Automatic gate lockdown, instant full-screen alert & audio siren
          </p>
        </div>
        <Button
          type="button"
          onClick={handleOpenAdd}
          variant="destructive"
          className="gap-2"
        >
          <Plus className="size-4" aria-hidden="true" />
          Add to Blacklist
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <article className="rounded-lg border border-border/80 bg-card p-3.5">
          <p className="text-[11px] text-muted-foreground">Total Listed</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-foreground">
            {stats.total}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Blacklist records</p>
        </article>

        <article className="rounded-lg border border-destructive/50 bg-destructive/10 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-destructive">Critical Threats</p>
            <AlertOctagon className="size-4 text-destructive" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-destructive">
            {stats.critical}
          </p>
          <p className="mt-1 text-[10px] text-destructive">Instant lockdown triggered</p>
        </article>

        <article className="rounded-lg border border-ops-warning/50 bg-ops-warning/10 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-ops-warning">Warnings</p>
            <AlertTriangle className="size-4 text-ops-warning" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-ops-warning">
            {stats.warning}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Manual check required</p>
        </article>

        <article className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-sky-700 dark:text-sky-400">Informational</p>
            <Info className="size-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-sky-700 dark:text-sky-400">
            {stats.informational}
          </p>
          <p className="mt-1 text-[10px] text-muted-foreground">Logged & monitored</p>
        </article>
      </div>

      {/* Filter / Search Bar */}
      <div className="flex flex-col gap-3 rounded-lg border border-border/80 bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search blacklist by plate, reason, authority, evidence..."
            className="h-9 border-border/70 bg-ops-panel pl-9 text-xs"
          />
        </div>

        <div className="flex items-center gap-2">
          <Select value={threatFilter} onValueChange={setThreatFilter}>
            <SelectTrigger className="h-9 w-36 border-border/70 bg-ops-panel text-xs">
              <SelectValue placeholder="Threat Level" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Threat Levels</SelectItem>
              <SelectItem value="Critical">Critical</SelectItem>
              <SelectItem value="Warning">Warning</SelectItem>
              <SelectItem value="Informational">Informational</SelectItem>
            </SelectContent>
          </Select>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 w-32 border-border/70 bg-ops-panel text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              <SelectItem value="ACTIVE">Active Only</SelectItem>
              <SelectItem value="RESOLVED">Resolved</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Blacklist Table */}
      <div className="overflow-hidden rounded-lg border border-border/80 bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border/70 bg-ops-panel/80 text-[10px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Vehicle Number</th>
                <th className="px-3 py-3">Threat Level</th>
                <th className="px-4 py-3">Reason / Incident Description</th>
                <th className="px-3 py-3">Added By</th>
                <th className="px-3 py-3">Date Added</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-xs text-muted-foreground">
                    No blacklisted vehicles match that query.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const isCritical = item.threatLevel === "Critical";
                  const isWarning = item.threatLevel === "Warning";

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors hover:bg-ops-panel/50 ${
                        item.status === "ACTIVE" && isCritical
                          ? "bg-destructive/10"
                          : item.status === "ACTIVE" && isWarning
                            ? "bg-ops-warning/5"
                            : ""
                      }`}
                    >
                      <td className="px-4 py-3 font-mono font-bold text-foreground">
                        {item.vehicleNumber}
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant="outline"
                          className={
                            isCritical
                              ? "border-destructive/80 bg-destructive/20 text-destructive font-bold animate-pulse"
                              : isWarning
                                ? "border-ops-warning/60 bg-ops-warning/15 text-ops-warning font-semibold"
                                : "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400"
                          }
                        >
                          {item.threatLevel}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 max-w-sm">
                        <p className="font-medium text-foreground">{item.reason}</p>
                        {item.supportingEvidence && (
                          <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                            Ref: {item.supportingEvidence}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-foreground">{item.addedBy}</td>
                      <td className="px-3 py-3 font-mono text-[11px] tabular-nums text-muted-foreground">
                        {new Date(item.addedDate).toLocaleDateString("en-IN")}
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant="outline"
                          className={
                            item.status === "ACTIVE"
                              ? "border-destructive/40 bg-destructive/10 text-destructive"
                              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                          }
                        >
                          {item.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {item.status === "ACTIVE" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-6 px-2 text-[10px] border-emerald-500/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
                              onClick={() => {
                                setResolveTarget(item);
                                setResolveNotes("");
                              }}
                            >
                              Resolve
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7 text-muted-foreground hover:text-foreground"
                            title="Edit blacklist entry"
                            onClick={() => handleOpenEdit(item)}
                          >
                            <Edit2 className="size-3.5" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-7 text-muted-foreground hover:text-destructive"
                            title="Delete blacklist record"
                            onClick={() => deleteFromBlacklist(item.id)}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Blacklist Dialog */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-md border-border/80 bg-card text-foreground">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {editingEntry ? "Edit Blacklist Record" : "Add Vehicle to Blacklist"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Blacklisted vehicles trigger an immediate full-screen emergency alert and hold the gate barrier closed.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label className="text-xs">Vehicle Plate Number (Indian Format)</Label>
              <Input
                value={formPlate}
                onChange={(e) => setFormPlate(e.target.value.toUpperCase())}
                placeholder="e.g. MH 12 QX 6077"
                className="font-mono text-xs uppercase"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Threat Severity Level</Label>
              <Select value={formThreat} onValueChange={(val) => setFormThreat(val as ThreatLevel)}>
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Critical">Critical (Immediate Lockdown)</SelectItem>
                  <SelectItem value="Warning">Warning (Operator Verification)</SelectItem>
                  <SelectItem value="Informational">Informational (Movement Logging)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Violation / Blacklist Reason</Label>
              <Input
                value={formReason}
                onChange={(e) => setFormReason(e.target.value)}
                placeholder="e.g. Stolen vehicle bulletin FIR #402/2026 or tailgating attempt"
                className="text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Reporting Officer / Authority</Label>
              <Input
                value={formAddedBy}
                onChange={(e) => setFormAddedBy(e.target.value)}
                placeholder="e.g. Chief Security Officer / Police Dept"
                className="text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Supporting Evidence / Reference Links</Label>
              <Input
                value={formEvidence}
                onChange={(e) => setFormEvidence(e.target.value)}
                placeholder="FIR number, CCTV incident reference, police bulletin link..."
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsAddOpen(false)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleSaveBlacklist}
              disabled={!formPlate.trim() || !formReason.trim()}
              className="text-xs"
            >
              {editingEntry ? "Update Blacklist" : "Blacklist Vehicle"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resolve Dialog */}
      <Dialog
        open={Boolean(resolveTarget)}
        onOpenChange={(open) => {
          if (!open) setResolveTarget(null);
        }}
      >
        <DialogContent className="max-w-md border-border/80 bg-card text-foreground">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Resolve Blacklist Status</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Clear security flag for {resolveTarget?.vehicleNumber}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2 text-xs">
            <Label className="text-xs">Resolution Notes & Authority</Label>
            <Input
              value={resolveNotes}
              onChange={(e) => setResolveNotes(e.target.value)}
              placeholder="e.g. Case closed by police / legitimate sale verified / fine paid"
              className="text-xs"
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setResolveTarget(null)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={handleConfirmResolve} className="text-xs">
              Confirm Resolution
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
