import {
  Car,
  CircleHelp,
  Clock,
  LogIn,
  ShieldOff,
  CheckCircle2,
  ChevronDown,
  Edit2,
  Filter,
  Plus,
  Search,
  ShieldAlert,
  Tag,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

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
import type { VehicleColor, VehicleType } from "@/lib/anpr/anpr-types";
import { movementTable, vehicleTable } from "@/lib/anpr/detail-table";
import { normalizeIndianPlateNumber } from "@/lib/anpr/indian-plate-normalizer";
import { useAuth } from "@/lib/anpr/auth-context";
import { useRegistry } from "@/lib/anpr/registry-context";
import type { VehicleCategory, VehicleRecord, VehicleStatus } from "@/lib/anpr/registry-types";
import {
  VEHICLE_CATEGORIES as CATEGORIES,
  VEHICLE_COLORS,
  VEHICLE_STATUSES as STATUSES,
  VEHICLE_TYPES,
  type NewVehicle,
} from "@/lib/anpr/vehicle-file";
import {
  vehicleTaggingEngine,
  type VehicleIntelligenceProfile,
} from "@/lib/anpr/vehicle-tagging-engine";
import { durationText } from "@/lib/anpr/visit-tracking";

import { BarList, ChartPanel, countNames } from "./ops-charts";
import { PageHeader, StatRow } from "./ops-ui";
import { VehicleCheck } from "./vehicle-check";
import { VehicleFileUpload } from "./vehicle-file-upload";

export function VehicleRegistryPanel({
  onSelectVehicle,
}: {
  onSelectVehicle?: ((plateNumber: string) => void) | undefined;
} = {}) {
  const {
    vehicles,
    visits,
    securityAlerts,
    addVehicle,
    addVehicles,
    updateVehicle,
    deleteVehicle,
    toggleVehicleStatus,
  } = useRegistry();
  const canManage = useAuth().hasPermission("registry:manage");

  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [selectedTag, setSelectedTag] = useState<string>("ALL");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<VehicleRecord | null>(null);

  // Manual Tag Dialog state
  const [tagVehicle, setTagVehicle] = useState<VehicleRecord | null>(null);
  const [customTags, setCustomTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState("");

  // Form state
  const [formPlate, setFormPlate] = useState("");
  const [formOwner, setFormOwner] = useState("");
  const [formContact, setFormContact] = useState("");
  const [formDept, setFormDept] = useState("");
  const [formType, setFormType] = useState<VehicleType>("Car");
  const [formColor, setFormColor] = useState<VehicleColor>("White");
  const [formCategory, setFormCategory] = useState<VehicleCategory>("Resident");
  const [formStatus, setFormStatus] = useState<VehicleStatus>("Active");
  const [formNotes, setFormNotes] = useState("");

  const profilesByPlate = useMemo(() => {
    const map = new Map<string, VehicleIntelligenceProfile>();
    for (const v of vehicles) {
      map.set(
        v.registrationNumber,
        vehicleTaggingEngine.generateProfile(v.registrationNumber, {
          vehicles,
          visits,
          alerts: securityAlerts,
        }),
      );
    }
    return map;
  }, [vehicles, visits, securityAlerts]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const p of profilesByPlate.values()) {
      p.assignedTags.forEach((t) => set.add(t));
    }
    return Array.from(set).sort();
  }, [profilesByPlate]);

  const filteredVehicles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (selectedCategory !== "ALL" && v.vehicleCategory !== selectedCategory) return false;
      if (selectedStatus !== "ALL" && v.status !== selectedStatus) return false;

      const profile = profilesByPlate.get(v.registrationNumber);
      if (selectedTag !== "ALL") {
        if (!profile || !profile.assignedTags.includes(selectedTag)) return false;
      }

      if (!q) return true;
      return [
        v.registrationNumber,
        v.ownerName,
        v.departmentOrFlat,
        v.contactNumber,
        v.vehicleType,
        v.vehicleColor,
        v.notes,
        ...(profile?.assignedTags ?? []),
      ].some((f) => f.toLowerCase().includes(q));
    });
  }, [vehicles, search, selectedCategory, selectedStatus, selectedTag, profilesByPlate]);

  function handleOpenTagModal(v: VehicleRecord) {
    const prof = profilesByPlate.get(v.registrationNumber);
    setTagVehicle(v);
    setCustomTags(prof?.manualTags ?? []);
    setNewTagInput("");
  }

  async function handleSaveTags() {
    if (!tagVehicle) return;
    await vehicleTaggingEngine.setManualTags(tagVehicle.registrationNumber, customTags, {
      userId: "security-operator",
      userName: "Security Operator",
      userRole: "SECURITY_OPERATOR",
    });
    toast.success(`Updated intelligent tags for ${tagVehicle.registrationNumber}`, {
      description: `Tags synced to Google Sheets VEHICLE_TAGS: [${customTags.join(", ")}]`,
    });
    setTagVehicle(null);
  }

  function handleAddCustomTag() {
    const t = newTagInput.trim();
    if (!t) return;
    if (!customTags.includes(t)) {
      setCustomTags([...customTags, t]);
    }
    setNewTagInput("");
  }

  function handleRemoveCustomTag(tagToRemove: string) {
    setCustomTags(customTags.filter((t) => t !== tagToRemove));
  }

  const summary = {
    total: vehicles.length,
    blacklisted: vehicles.filter(
      (v) => v.vehicleCategory === "Blacklisted" || v.status === "Blacklisted",
    ).length,
  };
  const insideNow = visits.filter((v) => !v.exitTimestamp && !v.missingEntry);
  const stays = visits.flatMap((v) => (v.durationMinutes === null ? [] : [v.durationMinutes]));
  const usualStay =
    stays.length === 0
      ? null
      : durationText((stays.reduce((a, b) => a + b, 0) / stays.length) * 60_000);

  function handleOpenAddDialog() {
    setEditingVehicle(null);
    setFormPlate("");
    setFormOwner("");
    setFormContact("");
    setFormDept("");
    setFormType("Car");
    setFormColor("White");
    setFormCategory("Resident");
    setFormStatus("Active");
    setFormNotes("");
    setIsDialogOpen(true);
  }

  function fillForm(v: NewVehicle) {
    setFormPlate(v.registrationNumber);
    setFormOwner(v.ownerName);
    setFormContact(v.contactNumber);
    setFormDept(v.departmentOrFlat);
    setFormType(v.vehicleType);
    setFormColor(v.vehicleColor);
    setFormCategory(v.vehicleCategory);
    setFormStatus(v.status);
    setFormNotes(v.notes);
  }

  function handleOpenEditDialog(v: VehicleRecord) {
    setEditingVehicle(v);
    fillForm(v);
    setIsDialogOpen(true);
  }

  async function handleSaveVehicle() {
    if (!formPlate.trim() || !formOwner.trim()) return;

    const norm = normalizeIndianPlateNumber(formPlate);
    const normalizedPlate = norm.normalizedPlate;

    if (editingVehicle) {
      await updateVehicle(editingVehicle.id, {
        registrationNumber: normalizedPlate,
        normalizedPlate,
        ownerName: formOwner.trim(),
        contactNumber: formContact.trim(),
        departmentOrFlat: formDept.trim(),
        vehicleType: formType,
        vehicleColor: formColor,
        vehicleCategory: formCategory,
        status: formStatus,
        notes: formNotes.trim(),
      });
    } else {
      await addVehicle({
        registrationNumber: normalizedPlate,
        normalizedPlate,
        ownerName: formOwner.trim(),
        contactNumber: formContact.trim(),
        departmentOrFlat: formDept.trim(),
        vehicleType: formType,
        vehicleColor: formColor,
        vehicleCategory: formCategory,
        registrationDate: new Date().toISOString().slice(0, 10),
        status: formStatus,
        notes: formNotes.trim(),
      });
    }

    setIsDialogOpen(false);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title="Vehicle Registry"
        description="Vehicles you know, with their owner and category."
        action={
          canManage && (
            <Button type="button" onClick={handleOpenAddDialog}>
              <Plus className="size-4" aria-hidden="true" />
              Register Vehicle
            </Button>
          )
        }
      />

      <StatRow
        label="Registry figures"
        stats={[
          {
            label: "Registered",
            details: () => vehicleTable(vehicles),
            value: summary.total,
            icon: Car,
            tone: "navy",
          },
          {
            label: "Inside now",
            details: () => movementTable(insideNow),
            value: insideNow.length,
            icon: LogIn,
            tone: "success",
          },
          {
            label: "Not registered",
            details: () =>
              movementTable(insideNow.filter((v) => v.vehicleCategory === "Unregistered")),
            value: insideNow.filter((v) => v.vehicleCategory === "Unregistered").length,
            note: "inside now",
            icon: CircleHelp,
            tone: "warning",
          },
          {
            label: "Usual stay",
            details: () => movementTable(visits.filter((v) => v.durationMinutes !== null)),
            value: usualStay === null ? "–" : usualStay,
            note: "average of finished visits",
            icon: Clock,
          },
          {
            label: "Blocked",
            details: () =>
              vehicleTable(
                vehicles.filter(
                  (v) => v.vehicleCategory === "Blacklisted" || v.status === "Blacklisted",
                ),
              ),
            value: summary.blacklisted,
            note: "the gate stays closed",
            icon: ShieldOff,
            alert: summary.blacklisted > 0,
          },
        ]}
      />
      <VehicleCheck />
      <div className="grid gap-5 md:grid-cols-2">
        <ChartPanel title="By category" note="Registered vehicles">
          <BarList items={countNames(vehicles.map((v) => v.vehicleCategory))} />
        </ChartPanel>
        <ChartPanel title="By type" note="Registered vehicles">
          <BarList items={countNames(vehicles.map((v) => v.vehicleType))} />
        </ChartPanel>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 rounded-lg border border-border/80 bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search
            className="absolute left-3 top-2.5 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by plate number, owner, flat, department, notes..."
            className="h-9 border-border/70 bg-ops-panel pl-9 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedCategory} onValueChange={setSelectedCategory}>
            <SelectTrigger className="h-9 w-36 border-border/70 bg-ops-panel text-xs">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Categories</SelectItem>
              {CATEGORIES.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={selectedStatus} onValueChange={setSelectedStatus}>
            <SelectTrigger className="h-9 w-32 border-border/70 bg-ops-panel text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              {STATUSES.map((st) => (
                <SelectItem key={st} value={st}>
                  {st}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={selectedTag} onValueChange={setSelectedTag}>
            <SelectTrigger className="h-9 w-36 border-border/70 bg-ops-panel text-xs">
              <SelectValue placeholder="All Tags" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Tags</SelectItem>
              {availableTags.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Vehicles Container */}
      <div className="overflow-hidden rounded-lg border border-border/80 bg-card">
        {/* Mobile Responsive Cards View */}
        <div className="block sm:hidden divide-y divide-border/60">
          {filteredVehicles.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              No vehicles found matching the filter criteria.
            </div>
          ) : (
            filteredVehicles.map((v) => {
              const profile = profilesByPlate.get(v.registrationNumber);
              const isBlacklisted =
                v.vehicleCategory === "Blacklisted" || v.status === "Blacklisted";

              return (
                <article
                  key={v.id}
                  className={`p-3.5 space-y-2.5 ${isBlacklisted ? "bg-destructive/5" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      {onSelectVehicle ? (
                        <button
                          type="button"
                          onClick={() => onSelectVehicle(v.registrationNumber)}
                          className="font-mono text-base font-bold text-primary hover:underline"
                        >
                          {v.registrationNumber}
                        </button>
                      ) : (
                        <p className="font-mono text-base font-bold text-foreground">
                          {v.registrationNumber}
                        </p>
                      )}
                      <p className="text-[11px] text-muted-foreground">
                        {v.vehicleColor} · {v.vehicleType}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge
                        variant="outline"
                        className={
                          v.vehicleCategory === "Resident"
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                            : v.vehicleCategory === "Employee"
                              ? "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400"
                              : v.vehicleCategory === "VIP"
                                ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                : v.vehicleCategory === "Blacklisted"
                                  ? "border-destructive/60 bg-destructive/15 text-destructive font-bold"
                                  : "border-border bg-ops-panel text-muted-foreground"
                        }
                      >
                        {v.vehicleCategory}
                      </Badge>
                      <Badge
                        variant="outline"
                        className="text-[10px] bg-ops-panel text-muted-foreground"
                      >
                        {v.status}
                      </Badge>
                    </div>
                  </div>

                  <div className="text-xs text-muted-foreground space-y-0.5">
                    <p className="font-medium text-foreground">
                      {v.ownerName} · {v.contactNumber}
                    </p>
                    <p className="text-[11px]">Unit: {v.departmentOrFlat}</p>
                  </div>

                  {profile && profile.assignedTags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {profile.assignedTags.slice(0, 4).map((tag) => (
                        <span
                          key={tag}
                          className="inline-flex items-center gap-0.5 rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground"
                        >
                          <Tag className="size-2.5 text-primary" />
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {canManage && (
                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-border/40">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1 text-xs"
                        onClick={() => handleOpenTagModal(v)}
                      >
                        <Tag className="size-3 text-primary" />
                        Tags
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1 text-xs"
                        onClick={() => handleOpenEditDialog(v)}
                      >
                        <Edit2 className="size-3" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 gap-1 text-xs text-destructive hover:bg-destructive/10"
                        onClick={() => {
                          if (
                            typeof window === "undefined" ||
                            window.confirm(
                              `Permanently remove vehicle ${v.registrationNumber} from registry?`,
                            )
                          ) {
                            void deleteVehicle(v.id);
                          }
                        }}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        {/* Desktop Table View */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border/70 bg-ops-panel/80 text-[10px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Registration Number</th>
                <th className="px-3 py-3">Owner & Contact</th>
                <th className="px-3 py-3">Department / Flat</th>
                <th className="px-3 py-3">Vehicle Details</th>
                <th className="px-3 py-3">Category</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Intelligent Tags</th>
                <th className="px-3 py-3">Registered Date</th>
                <th className="px-4 py-3 text-right">{canManage && "Actions"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {filteredVehicles.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-xs text-muted-foreground">
                    No vehicles found matching the filter criteria.
                  </td>
                </tr>
              ) : (
                filteredVehicles.map((v) => {
                  const profile = profilesByPlate.get(v.registrationNumber);
                  const isBlacklisted =
                    v.vehicleCategory === "Blacklisted" || v.status === "Blacklisted";
                  return (
                    <tr
                      key={v.id}
                      className={`transition-colors hover:bg-ops-panel/50 ${
                        isBlacklisted ? "bg-destructive/5" : ""
                      }`}
                    >
                      <td className="px-4 py-3 font-mono">
                        <div className="flex items-center gap-2">
                          {onSelectVehicle ? (
                            <button
                              type="button"
                              onClick={() => onSelectVehicle(v.registrationNumber)}
                              className="font-bold text-primary hover:underline"
                            >
                              {v.registrationNumber}
                            </button>
                          ) : (
                            <span className="font-bold text-foreground">
                              {v.registrationNumber}
                            </span>
                          )}
                          <span className="text-[10px] text-muted-foreground">({v.id})</span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium text-foreground">{v.ownerName}</p>
                        <p className="text-[10px] text-muted-foreground">{v.contactNumber}</p>
                      </td>
                      <td className="px-3 py-3">
                        <span className="text-foreground">{v.departmentOrFlat}</span>
                      </td>
                      <td className="px-3 py-3">
                        <span className="text-foreground">
                          {v.vehicleColor} · {v.vehicleType}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant="outline"
                          className={
                            v.vehicleCategory === "Resident"
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : v.vehicleCategory === "Employee"
                                ? "border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-400"
                                : v.vehicleCategory === "VIP"
                                  ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                  : v.vehicleCategory === "Blacklisted"
                                    ? "border-destructive/60 bg-destructive/15 text-destructive font-bold"
                                    : "border-border bg-ops-panel text-muted-foreground"
                          }
                        >
                          {v.vehicleCategory}
                        </Badge>
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant="outline"
                          className={
                            v.status === "Active"
                              ? "border-ops-positive/40 bg-ops-positive/10 text-ops-positive"
                              : v.status === "Blacklisted"
                                ? "border-destructive/60 bg-destructive/20 text-destructive font-bold"
                                : "border-border bg-ops-panel text-muted-foreground"
                          }
                        >
                          {v.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1 max-w-[170px]">
                          {profile?.assignedTags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-0.5 rounded bg-secondary px-1.5 py-0.5 text-[9px] text-muted-foreground"
                            >
                              <Tag className="size-2 text-primary" />
                              {tag}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] tabular-nums text-muted-foreground">
                        {v.registrationDate}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canManage && (
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-primary"
                              title="Manage intelligent tags"
                              onClick={() => handleOpenTagModal(v)}
                            >
                              <Tag className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-foreground"
                              title="Edit vehicle"
                              onClick={() => handleOpenEditDialog(v)}
                            >
                              <Edit2 className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-destructive"
                              title="Delete vehicle"
                              onClick={() => {
                                if (
                                  typeof window === "undefined" ||
                                  window.confirm(
                                    `Permanently remove vehicle ${v.registrationNumber} from registry?`,
                                  )
                                ) {
                                  void deleteVehicle(v.id);
                                }
                              }}
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto border-border/80 bg-card text-foreground sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              {editingVehicle ? "Edit Registered Vehicle" : "Register New Vehicle"}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Provide vehicle registration details and assign appropriate security clearance.
            </DialogDescription>
          </DialogHeader>

          {!editingVehicle && (
            <VehicleFileUpload
              registered={vehicles.map((v) => v.registrationNumber)}
              onOne={fillForm}
              onMany={(added, skipped) => {
                addVehicles(added);
                toast.success(
                  `${added.length} ${added.length === 1 ? "vehicle" : "vehicles"} registered`,
                  skipped > 0
                    ? { description: `${skipped} with a problem were not added` }
                    : undefined,
                );
                setIsDialogOpen(false);
              }}
            />
          )}

          <div className="grid gap-4 py-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Registration Plate Number (Indian Format)</Label>
              <Input
                value={formPlate}
                onChange={(e) => setFormPlate(e.target.value.toUpperCase())}
                placeholder="e.g. TN 09 CK 1482 or 22 BH 1234 AA"
                className="font-mono text-xs uppercase"
              />
              {formPlate && (
                <p className="text-[10px] text-muted-foreground">
                  Normalized:{" "}
                  <span className="font-mono font-semibold text-primary">
                    {normalizeIndianPlateNumber(formPlate).normalizedPlate}
                  </span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Owner Name</Label>
              <Input
                value={formOwner}
                onChange={(e) => setFormOwner(e.target.value)}
                placeholder="Full name of owner"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Contact Phone Number</Label>
              <Input
                value={formContact}
                onChange={(e) => setFormContact(e.target.value)}
                placeholder="+91 98765 43210"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Department / Flat / Unit Number</Label>
              <Input
                value={formDept}
                onChange={(e) => setFormDept(e.target.value)}
                placeholder="e.g. Tower A - Apt 501 or Facilities Department"
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Vehicle Type</Label>
              <Select value={formType} onValueChange={(val) => setFormType(val as VehicleType)}>
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VEHICLE_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Vehicle Color</Label>
              <Select value={formColor} onValueChange={(val) => setFormColor(val as VehicleColor)}>
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VEHICLE_COLORS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Vehicle Category</Label>
              <Select
                value={formCategory}
                onValueChange={(val) => setFormCategory(val as VehicleCategory)}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Authorization Status</Label>
              <Select
                value={formStatus}
                onValueChange={(val) => setFormStatus(val as VehicleStatus)}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Security & Operational Notes</Label>
              <Input
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="RFID tag, special gate access, parking slot number..."
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsDialogOpen(false)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSaveVehicle}
              disabled={!formPlate.trim() || !formOwner.trim()}
              className="text-xs"
            >
              {editingVehicle ? "Save Changes" : "Register Vehicle"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manual Tag Management Dialog */}
      <Dialog open={Boolean(tagVehicle)} onOpenChange={(open) => !open && setTagVehicle(null)}>
        <DialogContent className="max-w-md border-border/80 bg-card text-foreground">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">
              Manage Vehicle Tags · {tagVehicle?.registrationNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Add or remove operational, profiling, or security tags for this vehicle. Changes are
              logged to the immutable audit trail and synchronized to Google Sheets.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Auto-inferred intelligent tags */}
            {tagVehicle && (
              <div>
                <Label className="text-[11px] text-muted-foreground">Inferred Tags</Label>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {profilesByPlate.get(tagVehicle.registrationNumber)?.assignedTags.map((t) => (
                    <Badge key={t} variant="secondary" className="font-mono text-[10px]">
                      {t}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Custom Manual Tags */}
            <div>
              <Label className="text-[11px] text-muted-foreground">Operator Custom Tags</Label>
              <div className="flex flex-wrap gap-1.5 mt-1.5 min-h-[36px] p-2 rounded-md border border-border/70 bg-ops-panel">
                {customTags.length === 0 ? (
                  <span className="text-[11px] text-muted-foreground italic">
                    No custom tags assigned yet.
                  </span>
                ) : (
                  customTags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded bg-primary/15 text-primary px-2 py-0.5 text-xs font-medium"
                    >
                      {tag}
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomTag(tag)}
                        className="hover:text-destructive"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>
            </div>

            {/* Add tag input */}
            <div className="flex items-center gap-2">
              <Input
                placeholder="Enter custom tag (e.g. VIP Resident, Night Staff)..."
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCustomTag();
                  }
                }}
                className="h-8 text-xs bg-ops-panel"
              />
              <Button type="button" size="sm" onClick={handleAddCustomTag} className="h-8 text-xs">
                Add Tag
              </Button>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setTagVehicle(null)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button size="sm" onClick={handleSaveTags} className="text-xs">
              Save & Sync to Sheets
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
