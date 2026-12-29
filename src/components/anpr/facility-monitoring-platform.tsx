import {
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Plus,
  Search,
  Trash2,
  Video,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/anpr/auth-context";
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import type {
  FacilityCategory,
  FacilityLocation,
  LocationType,
  ManufacturingFacility,
  VideoSourceConfig,
} from "@/lib/anpr/facility-types";
import { inScope, type CameraScope } from "@/lib/anpr/location-scope";
import { TAB_NEEDS } from "@/lib/anpr/menu-guide";
import { newUuid } from "@/lib/anpr/uuid";
import { IndiaMap, type MapSite } from "./india-map";
import { useVideoEvidence } from "@/lib/anpr/video-evidence-context";
import type { VideoEvidenceRecord } from "@/lib/anpr/video-evidence-types";
import { ChartHeading, DetailsDialog } from "./ops-details";
import { PageHeader } from "./ops-ui";

const SUB_TAB_HELP: Record<PlatformSubTab, string> = {
  calendar: "Videos and photos of each day of the week.",
  heatmap: "When videos and photos were taken, by day and hour.",
  facilities: "Every site with its address, areas and cameras.",
  master: "Add or change a site, its areas and its cameras.",
};

type PlatformSubTab = "calendar" | "heatmap" | "facilities" | "master";

export const EMPTY_FACILITY: ManufacturingFacility = {
  id: "",
  facilityId: "",
  name: "",
  companyName: "",
  category: "Manufacturing Facility",
  description: "",
  status: "ACTIVE",
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  country: "",
  state: "",
  city: "",
  address: "",
  latitude: null,
  longitude: null,
  locationType: "Both",
  locations: [],
  videoSources: [],
  createdAt: "",
  updatedAt: "",
};

function makeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** The day on this computer's own calendar. In UTC, midnight in India is still the day before. */
export function dayKey(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function startOfWeek(date: Date) {
  const value = new Date(date);
  const day = value.getDay();
  value.setDate(value.getDate() - (day === 0 ? 6 : day - 1));
  value.setHours(0, 0, 0, 0);
  return value;
}

const dayTitle = (day: Date) =>
  day.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

const recordingTable = (records: readonly VideoEvidenceRecord[]) =>
  tableOf(records, [
    ["Time", (r) => detailTime(r.capturedAt)],
    ["Kind", (r) => r.mediaType.toLowerCase()],
    ["Camera", (r) => r.cameraName],
    ["Gate", (r) => r.gateName],
    ["Number plate", (r) => r.vehicleNumber],
    ["Reason", (r) => r.incidentCategory],
    ["Officer", (r) => r.operatorName],
    ["Notes", (r) => r.notes],
  ]);

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function FacilityMonitoringPlatform({
  initialSubTab = "calendar",
  cameraScope = null,
  mapSites = [],
}: {
  initialSubTab?: PlatformSubTab;
  cameraScope?: CameraScope;
  mapSites?: MapSite[];
}) {
  const { hasPermission } = useAuth();
  const [subTab, setSubTab] = useState<PlatformSubTab>(initialSubTab);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [opened, setOpened] = useState<{ title: string; records: VideoEvidenceRecord[] } | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ManufacturingFacility>(EMPTY_FACILITY);
  const [editing, setEditing] = useState(false);
  const [locationDraft, setLocationDraft] = useState<FacilityLocation>({
    id: "",
    name: "",
    locationType: "Interior",
    buildingName: "",
    floorNumber: "",
    department: "",
    area: "",
    internalReference: "",
    externalReference: "",
    status: "ACTIVE",
  });
  const [sourceDraft, setSourceDraft] = useState<VideoSourceConfig>({
    id: "",
    sourceId: "",
    cameraId: "",
    category: "",
    locationId: "",
    sourceLocation: "",
    recordingStatus: "Not Configured",
    monitoringStatus: "Inactive",
  });

  const { facilities, createFacility, updateFacility, deleteFacility } = useFacilities();
  const { evidenceList: allEvidence } = useVideoEvidence();
  const evidenceList = useMemo(
    () => allEvidence.filter((e) => inScope(cameraScope, e.cameraId)),
    [allEvidence, cameraScope],
  );

  const filteredFacilities = facilities.filter((facility) =>
    `${facility.name} ${facility.companyName} ${facility.city} ${facility.facilityId}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  const selectedFacility =
    filteredFacilities.find((item) => item.id === selectedFacilityId) ??
    filteredFacilities[0] ??
    null;

  const weekDays = useMemo(
    () =>
      Array.from({ length: 7 }, (_, index) => {
        const date = new Date(weekStart);
        date.setDate(date.getDate() + index);
        return date;
      }),
    [weekStart],
  );

  const evidenceByDay = useMemo(() => {
    const map = new Map<string, typeof evidenceList>();
    evidenceList.forEach((item) => {
      const key = dayKey(new Date(item.capturedAt));
      map.set(key, [...(map.get(key) ?? []), item]);
    });
    return map;
  }, [evidenceList]);

  const openNew = () => {
    setEditing(false);
    setDraft({
      ...EMPTY_FACILITY,
      // Supabase stores this column as a UUID.
      id: newUuid(),
      facilityId: `MF-${String(facilities.length + 1).padStart(4, "0")}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const openEdit = (facility: ManufacturingFacility) => {
    setEditing(true);
    setDraft({
      ...facility,
      locations: [...facility.locations],
      videoSources: [...facility.videoSources],
    });
  };

  const saveFacility = async () => {
    if (!draft.name.trim() || !draft.companyName.trim()) return;
    const now = new Date().toISOString();
    const value = { ...draft, updatedAt: now };
    if (editing) await updateFacility(value);
    else await createFacility(value);
  };

  const addLocation = () => {
    if (!locationDraft.name.trim()) return;
    setDraft((current) => ({
      ...current,
      locations: [...current.locations, { ...locationDraft, id: makeId("LOC") }],
    }));
    setLocationDraft({
      id: "",
      name: "",
      locationType: "Interior",
      buildingName: "",
      floorNumber: "",
      department: "",
      area: "",
      internalReference: "",
      externalReference: "",
      status: "ACTIVE",
    });
  };

  const addSource = () => {
    if (!sourceDraft.sourceId.trim()) return;
    setDraft((current) => ({
      ...current,
      videoSources: [...current.videoSources, { ...sourceDraft, id: makeId("SRC") }],
    }));
  };

  const heatmapHours = useMemo(() => {
    const result: Array<{ date: string; hour: number; count: number }> = [];
    evidenceList.forEach((item) => {
      const date = new Date(item.capturedAt);
      if (date.getFullYear() !== year) return;
      const dateKey = dayKey(date);
      const hour = date.getHours();
      const existing = result.find((cell) => cell.date === dateKey && cell.hour === hour);
      if (existing) existing.count += 1;
      else result.push({ date: dateKey, hour, count: 1 });
    });
    return result;
  }, [evidenceList, year]);

  const SUB_TABS: Array<{ id: PlatformSubTab; label: string; icon: typeof CalendarDays }> = [
    { id: "calendar", label: "Calendar", icon: CalendarDays },
    { id: "heatmap", label: "Yearly Heatmap", icon: Building2 },
    { id: "facilities", label: "Facilities & Map", icon: MapPin },
    { id: "master", label: "Master Data", icon: Plus },
  ];

  return (
    <div className="space-y-5" aria-label="Facility and Video Monitoring Platform">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader
          title={SUB_TABS.find((t) => t.id === subTab)!.label}
          description={SUB_TAB_HELP[subTab]}
        />
        <nav className="flex flex-wrap gap-1 rounded-lg border border-border/80 bg-ops-panel p-1">
          {SUB_TABS.filter((tab) => {
            const needs = tab.id === "facilities" || tab.id === "master" ? TAB_NEEDS[tab.id] : null;
            return !needs || hasPermission(needs);
          }).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs ${
                  subTab === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-3.5" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {opened && (
        <DetailsDialog
          title={opened.title}
          value={opened.records.length}
          note="videos and photos"
          table={recordingTable(opened.records)}
          onClose={() => setOpened(null)}
        />
      )}

      {subTab === "calendar" && (
        <section className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-border/80 bg-card p-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setWeekStart(new Date(weekStart.getTime() - 7 * 86400000))}
            >
              <ChevronLeft className="size-4" /> Previous
            </Button>
            <div className="text-center">
              <p className="text-sm font-semibold">
                {weekDays[0]?.toLocaleDateString() ?? ""} –{" "}
                {weekDays[6]?.toLocaleDateString() ?? ""}
              </p>
              <p className="text-[10px] text-muted-foreground">
                Actual recorded evidence timestamps
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setWeekStart(new Date(weekStart.getTime() + 7 * 86400000))}
            >
              Next <ChevronRight className="size-4" />
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-7">
            {weekDays.map((day) => {
              const key = dayKey(day);
              const records = evidenceByDay.get(key) ?? [];
              return (
                <article
                  key={key}
                  className={`min-h-44 rounded-xl border p-3 transition-shadow hover:shadow-md ${
                    sameDay(day, new Date())
                      ? "border-primary bg-primary/5"
                      : "border-border/80 bg-card"
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`Open ${day.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}, ${records.length} recordings`}
                    onClick={() => setOpened({ title: dayTitle(day), records })}
                    className="block w-full text-left"
                  >
                    <span className="flex items-center justify-between">
                      <span className="text-xs font-semibold">
                        {day.toLocaleDateString(undefined, { weekday: "short" })}
                      </span>
                      <Badge variant="outline" className="font-mono text-[9px]">
                        {records.length}
                      </Badge>
                    </span>
                    <span className="mt-1 block font-mono text-lg font-bold">{day.getDate()}</span>
                  </button>
                  <div className="mt-3 space-y-2">
                    {records.slice(0, 4).map((record) => (
                      <button
                        key={record.id}
                        type="button"
                        onClick={() => setOpened({ title: dayTitle(day), records: [record] })}
                        className="block w-full rounded-md border border-border/60 bg-muted/40 px-2 py-1.5 text-left"
                      >
                        <span className="block truncate text-[10px] font-semibold">
                          {record.cameraName}
                        </span>
                        <span className="block text-[9px] text-muted-foreground">
                          {new Date(record.capturedAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </button>
                    ))}
                    {records.length === 0 && (
                      <p className="text-[10px] text-muted-foreground">No recorded activity</p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {subTab === "heatmap" && (
        <section className="space-y-4 rounded-xl border border-border/80 bg-card p-4">
          <ChartHeading
            title="Activity by day and hour"
            table={() =>
              recordingTable(
                evidenceList.filter((r) => new Date(r.capturedAt).getFullYear() === year),
              )
            }
          />
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              One row per day, 24 hourly cells. Press a cell to see its recordings
            </p>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" onClick={() => setYear((value) => value - 1)}>
                −
              </Button>
              <Badge variant="outline" className="font-mono">
                {year}
              </Badge>
              <Button variant="outline" size="sm" onClick={() => setYear((value) => value + 1)}>
                +
              </Button>
            </div>
          </div>
          {evidenceList.filter((item) => new Date(item.capturedAt).getFullYear() === year)
            .length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              No video activity records are available for {year}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[800px] space-y-1">
                {Array.from({ length: 366 }, (_, dayIndex) => {
                  const date = new Date(year, 0, dayIndex + 1);
                  if (date.getFullYear() !== year) return null;
                  const dateKey = dayKey(date);
                  const dayCells = heatmapHours.filter((cell) => cell.date === dateKey);
                  if (dayCells.length === 0) return null;
                  return (
                    <div
                      key={dateKey}
                      className="grid grid-cols-[68px_repeat(24,minmax(18px,1fr))] gap-1"
                    >
                      <span className="text-[9px] text-muted-foreground">
                        {date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                      </span>
                      {Array.from({ length: 24 }, (_, hour) => {
                        const count = dayCells.find((cell) => cell.hour === hour)?.count ?? 0;
                        const level =
                          count === 0
                            ? "bg-slate-100 dark:bg-secondary/40"
                            : count < 2
                              ? "bg-teal-200 dark:bg-teal-500/30"
                              : count < 5
                                ? "bg-teal-400"
                                : "bg-teal-700";
                        return (
                          <button
                            key={hour}
                            type="button"
                            title={`${dateKey} ${String(hour).padStart(2, "0")}:00 · ${count} sessions`}
                            aria-label={`${dateKey} ${String(hour).padStart(2, "0")}:00, ${count} recordings`}
                            onClick={() =>
                              setOpened({
                                title: `${dayTitle(date)}, ${String(hour).padStart(2, "0")}:00`,
                                records: (evidenceByDay.get(dateKey) ?? []).filter(
                                  (r) => new Date(r.capturedAt).getHours() === hour,
                                ),
                              })
                            }
                            className={`h-4 rounded-sm ${level}`}
                          />
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {subTab === "facilities" && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          <aside className="rounded-xl border border-border/80 bg-card p-3">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search facilities"
                className="pl-8"
              />
            </div>
            <div className="mt-3 space-y-2">
              {filteredFacilities.map((facility) => (
                <button
                  key={facility.id}
                  type="button"
                  onClick={() => setSelectedFacilityId(facility.id)}
                  className={`w-full rounded-lg border p-3 text-left ${
                    selectedFacility?.id === facility.id
                      ? "border-primary bg-primary/5"
                      : "border-border/70"
                  }`}
                >
                  <p className="text-xs font-semibold">{facility.name}</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    {facility.address || facility.city}
                  </p>
                </button>
              ))}
              {filteredFacilities.length === 0 && (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  No facilities configured
                </p>
              )}
            </div>
          </aside>
          <article className="min-h-[420px] overflow-hidden rounded-xl border border-border/80 bg-card">
            {selectedFacility ? (
              <>
                <div className="border-b border-border p-4">
                  <IndiaMap
                    sites={mapSites.filter((s) =>
                      filteredFacilities.some((f) => f.id === s.facility.id),
                    )}
                    selectedId={null}
                    onSelect={setSelectedFacilityId}
                  />
                </div>
                <div className="grid gap-3 p-4 sm:grid-cols-2">
                  <div>
                    <h2 className="font-semibold">{selectedFacility.name}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">{selectedFacility.address}</p>
                    <p className="mt-2 font-mono text-[10px] text-muted-foreground">
                      {selectedFacility.latitude?.toFixed(5)},{" "}
                      {selectedFacility.longitude?.toFixed(5)}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-border/70 p-2 text-center">
                      <p className="font-mono text-lg font-bold">
                        {selectedFacility.locations.length}
                      </p>
                      <p className="text-[10px] text-muted-foreground">Locations</p>
                    </div>
                    <div className="rounded-lg border border-border/70 p-2 text-center">
                      <p className="font-mono text-lg font-bold">
                        {selectedFacility.videoSources.length}
                      </p>
                      <p className="text-[10px] text-muted-foreground">Video Sources</p>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex h-full min-h-[420px] items-center justify-center text-sm text-muted-foreground">
                Configure a manufacturing facility to populate the map
              </div>
            )}
          </article>
        </section>
      )}

      {subTab === "master" && (
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-[380px_minmax(0,1fr)]">
          <aside className="space-y-3 rounded-xl border border-border/80 bg-card p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Facilities</h2>
              <Button size="sm" onClick={openNew}>
                <Plus className="size-3.5" /> New
              </Button>
            </div>
            <div className="space-y-2">
              {facilities.map((facility) => (
                <div
                  key={facility.id}
                  className="flex items-center gap-2 rounded-lg border border-border/70 p-2"
                >
                  <button
                    type="button"
                    onClick={() => openEdit(facility)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-semibold">{facility.name}</p>
                    <p className="truncate text-[10px] text-muted-foreground">
                      {facility.facilityId}
                    </p>
                  </button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      if (window.confirm(`Delete ${facility.name}?`))
                        void deleteFacility(facility.id);
                    }}
                  >
                    <Trash2 className="size-3.5 text-destructive" />
                  </Button>
                </div>
              ))}
              {facilities.length === 0 && (
                <p className="py-6 text-center text-xs text-muted-foreground">No master records</p>
              )}
            </div>
          </aside>

          <article className="rounded-xl border border-border/80 bg-card p-4">
            {!draft.id ? (
              <div className="py-16 text-center text-sm text-muted-foreground">
                Select a facility or create a new master record
              </div>
            ) : (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium">
                    Facility ID
                    <Input
                      value={draft.facilityId}
                      onChange={(event) => setDraft({ ...draft, facilityId: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-medium">
                    Facility Name
                    <Input
                      value={draft.name}
                      onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-medium">
                    Manufacturing Company
                    <Input
                      value={draft.companyName}
                      onChange={(event) => setDraft({ ...draft, companyName: event.target.value })}
                    />
                  </label>
                  <label className="text-xs font-medium">
                    Facility Type
                    <select
                      value={draft.category}
                      onChange={(event) =>
                        setDraft({ ...draft, category: event.target.value as FacilityCategory })
                      }
                      className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      {(
                        [
                          "Manufacturing Facility",
                          "Warehouse",
                          "Production Unit",
                          "Office",
                          "Other",
                        ] as const
                      ).map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-xs font-medium sm:col-span-2">
                    Description
                    <Input
                      value={draft.description}
                      onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                    />
                  </label>
                </div>

                <div className="grid gap-3 border-t border-border/70 pt-4 sm:grid-cols-2">
                  <h3 className="sm:col-span-2 text-sm font-semibold">Geography &amp; Contact</h3>
                  {(
                    [
                      "country",
                      "state",
                      "city",
                      "address",
                      "contactName",
                      "contactEmail",
                      "contactPhone",
                    ] as const
                  ).map((field) => (
                    <label key={field} className="text-xs font-medium">
                      {field
                        .replace(/([A-Z])/g, " $1")
                        .replace(/^./, (letter) => letter.toUpperCase())}
                      <Input
                        value={draft[field]}
                        onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
                      />
                    </label>
                  ))}
                  <label className="text-xs font-medium">
                    Latitude
                    <Input
                      type="number"
                      value={draft.latitude ?? ""}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          latitude: event.target.value ? Number(event.target.value) : null,
                        })
                      }
                    />
                  </label>
                  <label className="text-xs font-medium">
                    Longitude
                    <Input
                      type="number"
                      value={draft.longitude ?? ""}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          longitude: event.target.value ? Number(event.target.value) : null,
                        })
                      }
                    />
                  </label>
                  <label className="text-xs font-medium">
                    Location Type
                    <select
                      value={draft.locationType}
                      onChange={(event) =>
                        setDraft({ ...draft, locationType: event.target.value as LocationType })
                      }
                      className="mt-1 h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      {(["Interior", "Exterior", "Both"] as const).map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="border-t border-border/70 pt-4">
                  <h3 className="mb-3 text-sm font-semibold">Locations</h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      placeholder="Location name"
                      value={locationDraft.name}
                      onChange={(event) =>
                        setLocationDraft({ ...locationDraft, name: event.target.value })
                      }
                    />
                    <select
                      value={locationDraft.locationType}
                      onChange={(event) =>
                        setLocationDraft({
                          ...locationDraft,
                          locationType: event.target.value as LocationType,
                        })
                      }
                      className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                    >
                      {(["Interior", "Exterior", "Both"] as const).map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                    <Input
                      placeholder="Building / campus"
                      value={locationDraft.buildingName}
                      onChange={(event) =>
                        setLocationDraft({ ...locationDraft, buildingName: event.target.value })
                      }
                    />
                    <Input
                      placeholder="Department / area"
                      value={locationDraft.department}
                      onChange={(event) =>
                        setLocationDraft({ ...locationDraft, department: event.target.value })
                      }
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={addLocation}
                  >
                    <Plus className="size-3.5" /> Add Location
                  </Button>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {draft.locations.map((location) => (
                      <Badge key={location.id} variant="outline">
                        {location.name} · {location.locationType}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="border-t border-border/70 pt-4">
                  <h3 className="mb-3 text-sm font-semibold">Video Sources</h3>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      placeholder="Source ID"
                      value={sourceDraft.sourceId}
                      onChange={(event) =>
                        setSourceDraft({ ...sourceDraft, sourceId: event.target.value })
                      }
                    />
                    <Input
                      placeholder="Camera / device ID"
                      value={sourceDraft.cameraId}
                      onChange={(event) =>
                        setSourceDraft({ ...sourceDraft, cameraId: event.target.value })
                      }
                    />
                    <Input
                      placeholder="Category"
                      value={sourceDraft.category}
                      onChange={(event) =>
                        setSourceDraft({ ...sourceDraft, category: event.target.value })
                      }
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={addSource}
                  >
                    <Video className="size-3.5" /> Add Video Source
                  </Button>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {draft.videoSources.map((source) => (
                      <Badge key={source.id} variant="outline">
                        {source.sourceId} · {source.cameraId}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-border/70 pt-4">
                  <Button type="button" onClick={() => void saveFacility()}>
                    {editing ? "Save Changes" : "Create Facility"}
                  </Button>
                </div>
              </div>
            )}
          </article>
        </section>
      )}
    </div>
  );
}
