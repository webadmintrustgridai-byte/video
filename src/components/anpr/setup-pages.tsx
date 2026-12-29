import {
  Building2,
  Camera,
  Car,
  ClipboardCheck,
  Cpu,
  DoorOpen,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  ListChecks,
  MapPin,
  MonitorPlay,
  Plus,
  SquareDashed,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useRef, useState, type FormEvent, type MouseEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import type {
  FacilityCategory,
  FacilityLocation,
  LocationType,
  ManufacturingFacility,
} from "@/lib/anpr/facility-types";
import { cameraKey, facilityForCamera } from "@/lib/anpr/location-scope";
import { useMasterData } from "@/lib/anpr/master-data-context";
import type { PlanMark, SitePlan } from "@/lib/anpr/master-data-types";
import { planPicture } from "@/lib/anpr/plan-picture";
import type { CameraRecord } from "@/lib/anpr/types";
import { newUuid } from "@/lib/anpr/uuid";

import { StepList, type AppPage } from "./app-shell";
import { EMPTY_FACILITY } from "./facility-monitoring-platform";
import { Field, Problem } from "./form-field";
import { EmptyState, opsPanel, opsSelect, PageHeader, StatRow } from "./ops-ui";
import { RegistrationLinks } from "./registration-links";
import { SheetStaffPanel } from "./sheet-staff-panel";
import { SiteRulesTab } from "./site-rules-tab";
import { StaffAccessPanel } from "./staff-access-panel";

export type SetupPageId =
  "start" | "company" | "sites" | "areas" | "plans" | "places" | "rules" | "people";
type Open = (page: SetupPageId | "overview" | "control") => void;

const inSetup = { section: "Setup", needs: "settings:manage" } as const;
export const SETUP_PAGES: AppPage<SetupPageId>[] = [
  { id: "start", label: "Start", icon: ListChecks, ...inSetup },
  { id: "company", label: "Company", icon: Building2, ...inSetup },
  { id: "sites", label: "Locations", icon: MapPin, ...inSetup },
  { id: "areas", label: "Floors & areas", icon: Layers, ...inSetup },
  { id: "plans", label: "Floor plans", icon: ImageIcon, ...inSetup },
  { id: "places", label: "Device places", icon: Camera, ...inSetup },
  { id: "rules", label: "Visitor rules", icon: ClipboardCheck, ...inSetup },
  { id: "people", label: "Staff & links", icon: Users, ...inSetup },
];

const INDUSTRIES = [
  "Manufacturing",
  "Warehouse and logistics",
  "Office and business park",
  "Hospital",
  "School or college",
  "Housing community",
  "Hotel",
  "Government",
  "Other",
];
const CATEGORIES: FacilityCategory[] = [
  "Manufacturing Facility",
  "Warehouse",
  "Production Unit",
  "Office",
  "Other",
];

/** Prepares a company before it is used: its sites, floors, plans, rules and staff. */
export function SetupPage({
  page,
  open,
  hasDevices,
}: {
  page: SetupPageId;
  open: Open;
  /** At least one real device is connected. */
  hasDevices: boolean;
}) {
  return (
    <>
      {page === "start" && <Start open={open} hasDevices={hasDevices} />}
      {page === "company" && <Company />}
      {page === "sites" && <Sites />}
      {page === "areas" && <Areas onAddSite={() => open("sites")} />}
      {page === "plans" && <Plans onAddSite={() => open("sites")} />}
      {page === "places" && <DevicePlaces onAddSite={() => open("sites")} />}
      {page === "rules" && <SiteRulesTab />}
      {page === "people" && <People />}
    </>
  );
}

function siteTable(sites: ManufacturingFacility[]) {
  return tableOf(sites, [
    ["Location", (f) => f.name],
    ["ID", (f) => f.facilityId],
    ["Company", (f) => f.companyName],
    ["City", (f) => f.city],
    ["State", (f) => f.state],
    ["Areas", (f) => f.locations.length],
    ["Cameras", (f) => f.videoSources.length],
    ["Visitor parking", (f) => f.visitorParking ?? 0],
    ["Status", (f) => (f.status === "ACTIVE" ? "Open" : "Closed")],
  ]);
}

function Start({ open, hasDevices }: { open: Open; hasDevices: boolean }) {
  const { hasPermission } = useAuth();
  const { facilities } = useFacilities();
  const { cameras } = useCameraPlatform();
  const { activeOrganization } = useMasterData();
  const plans = activeOrganization.plans ?? [];
  const areas = facilities.flatMap((f) => f.locations.map((l) => ({ ...l, site: f.name })));
  const placed = cameras.filter((c) => facilityForCamera(facilities, c.cameraId));
  const parking = facilities.reduce((sum, f) => sum + (f.visitorParking ?? 0), 0);
  const siteName = (id: string) => facilities.find((f) => f.id === id)?.name ?? "";

  return (
    <>
      <PageHeader
        title={`Set up ${activeOrganization.name}`}
        description="Follow the steps from top to bottom. You do this once."
        action={
          hasPermission("stream:view") && (
            <Button type="button" onClick={() => open("control")}>
              <MonitorPlay className="size-4" aria-hidden="true" />
              Open Control Room
            </Button>
          )
        }
      />
      <StatRow
        label="What is set up"
        stats={[
          {
            label: "Locations",
            value: facilities.length,
            icon: MapPin,
            tone: "navy",
            details: () => siteTable(facilities),
            onClick: () => open("sites"),
          },
          {
            label: "Areas",
            value: areas.length,
            icon: Layers,
            details: () =>
              tableOf(areas, [
                ["Area", (a) => a.name],
                ["Location", (a) => a.site],
                ["Building", (a) => a.buildingName],
                ["Floor", (a) => a.floorNumber],
              ]),
            onClick: () => open("areas"),
          },
          {
            label: "Floor plans",
            value: plans.length,
            icon: ImageIcon,
            details: () =>
              tableOf(plans, [
                ["Plan", (p) => p.name],
                ["Location", (p) => siteName(p.facilityId)],
                ["Building", (p) => p.building],
                ["Floor", (p) => p.floor],
                ["Marks", (p) => p.marks.length],
              ]),
            onClick: () => open("plans"),
          },
          {
            label: "Cameras with a place",
            value: `${placed.length} of ${cameras.length}`,
            icon: Camera,
            details: () =>
              tableOf(cameras, [
                ["Camera", (c) => c.cameraId],
                ["Name", (c) => c.name],
                ["Location", (c) => facilityForCamera(facilities, c.cameraId)?.name ?? "Not set"],
              ]),
            onClick: () => open("places"),
          },
          {
            label: "Visitor parking places",
            value: parking,
            icon: Car,
            details: () =>
              tableOf(facilities, [
                ["Location", (f) => f.name],
                ["Places", (f) => f.visitorParking ?? 0],
              ]),
          },
        ]}
      />
      <StepList
        label="Setup steps"
        steps={[
          {
            title: "Company details",
            text: "Name, company ID, industry and contact.",
            isDone: Boolean(activeOrganization.industry),
            onOpen: () => open("company"),
          },
          {
            title: "Locations",
            text: "Every branch, with its address and parking places.",
            isDone: facilities.length > 0,
            onOpen: () => open("sites"),
          },
          {
            title: "Buildings, floors and areas",
            text: "Gates, reception, offices and closed areas.",
            isDone: areas.length > 0,
            onOpen: () => open("areas"),
          },
          {
            title: "Floor plans",
            text: "Upload the layout and mark gates, areas and cameras on it.",
            isDone: plans.length > 0,
            onOpen: () => open("plans"),
          },
          {
            title: "Where each camera is",
            text: "Give every camera its location and area.",
            isDone: cameras.length > 0 && placed.length === cameras.length,
            onOpen: () => open("places"),
          },
          {
            title: "Visitor rules",
            text: "What the visitor form asks, visiting hours and approval.",
            isDone: facilities.some((f) => Object.keys(f.rules ?? {}).length > 0),
            onOpen: () => open("rules"),
          },
          ...(hasPermission("cameras:manage")
            ? [
                {
                  title: "Connect your devices",
                  text: "Cameras, sensors and other systems, in the Integration part.",
                  isDone: hasDevices,
                  onOpen: () => open("overview"),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}

function Company() {
  const {
    organizations,
    activeOrganization,
    setActiveOrganizationId,
    addOrganization,
    updateOrganization,
  } = useMasterData();
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const company = activeOrganization;
  const contact = isNew ? undefined : company.securityContacts[0];

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const slug = text("slug");
    const others = organizations.filter((o) => isNew || o.id !== company.id);
    if (others.some((o) => o.slug.toLowerCase() === slug.toLowerCase())) {
      return setError("Another company already has this ID");
    }
    const patch = {
      name: text("name"),
      slug,
      industry: text("industry"),
      timezone: text("timezone"),
      securityContacts: [
        {
          name: text("contactName"),
          role: "Main contact",
          phone: text("contactPhone"),
          email: text("contactEmail"),
        },
        ...(isNew ? [] : company.securityContacts.slice(1)),
      ],
    };
    setError(null);
    if (isNew) {
      const { id: _id, createdAt: _made, updatedAt: _changed, plans: _plans, ...base } = company;
      setActiveOrganizationId(addOrganization({ ...base, ...patch }).id);
      setIsNew(false);
    } else {
      updateOrganization(company.id, patch);
    }
    toast.success("Company saved");
  };

  const box = (
    name: string,
    label: string,
    value: string,
    props: React.ComponentProps<"input"> = {},
  ) => (
    <Field name={name} label={label}>
      <Input
        id={`reg-${name}`}
        name={name}
        className="h-11"
        maxLength={100}
        defaultValue={value}
        {...props}
      />
    </Field>
  );

  return (
    <>
      <PageHeader
        title="Company"
        description="One company or several. Each has its own ID and floor plans."
        action={
          <Button type="button" variant="outline" onClick={() => setIsNew(!isNew)}>
            {isNew ? (
              "Cancel"
            ) : (
              <>
                <Plus className="size-4" aria-hidden="true" />
                Add another company
              </>
            )}
          </Button>
        }
      />
      {organizations.length > 1 && !isNew && (
        <div role="group" aria-label="Companies" className="flex flex-wrap gap-2">
          {organizations.map((o) => (
            <Button
              key={o.id}
              type="button"
              variant={o.id === company.id ? "default" : "outline"}
              aria-pressed={o.id === company.id}
              onClick={() => setActiveOrganizationId(o.id)}
            >
              {o.name}
            </Button>
          ))}
        </div>
      )}
      <form key={isNew ? "new" : company.id} onSubmit={save} className={`${opsPanel} space-y-4`}>
        <h2 className="text-base font-semibold">{isNew ? "New company" : "Company details"}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {box("name", "Company name", isNew ? "" : company.name, { required: true })}
          {box("slug", "Company ID", isNew ? "" : company.slug, { required: true, maxLength: 40 })}
          <Field name="industry" label="Industry">
            <select
              id="reg-industry"
              name="industry"
              required
              className={`${opsSelect} h-11`}
              defaultValue={isNew ? "" : (company.industry ?? "")}
            >
              <option value="">Choose</option>
              {INDUSTRIES.map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </Field>
          {box("contactName", "Main contact", contact?.name ?? "")}
          {box("contactPhone", "Contact phone", contact?.phone ?? "", { type: "tel" })}
          {box("contactEmail", "Contact email", contact?.email ?? "", { type: "email" })}
          <Field name="timezone" label="Time zone">
            <select
              id="reg-timezone"
              name="timezone"
              className={`${opsSelect} h-11`}
              defaultValue={company.timezone}
            >
              {[
                ...new Set([
                  company.timezone,
                  "Asia/Kolkata",
                  "Asia/Dubai",
                  "Asia/Singapore",
                  "Europe/London",
                  "America/New_York",
                ]),
              ].map((z) => (
                <option key={z}>{z}</option>
              ))}
            </select>
          </Field>
        </div>
        <Problem text={error} />
        <Button type="submit" className="h-11">
          Save company
        </Button>
      </form>
    </>
  );
}

function Sites() {
  const { facilities, createFacility, updateFacility } = useFacilities();
  const { activeOrganization } = useMasterData();
  const [editing, setEditing] = useState<ManufacturingFacility | null>(null);
  const isNew = editing !== null && !facilities.some((f) => f.id === editing.id);

  const start = () =>
    setEditing({
      ...EMPTY_FACILITY,
      id: newUuid(),
      facilityId: `MF-${String(facilities.length + 1).padStart(4, "0")}`,
      companyName: activeOrganization.name,
      country: "India",
    });

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing) return;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const now = new Date().toISOString();
    const next: ManufacturingFacility = {
      ...editing,
      name: text("name"),
      facilityId: text("facilityId"),
      companyName: text("companyName"),
      category: text("category") as FacilityCategory,
      address: text("address"),
      city: text("city"),
      state: text("state"),
      country: text("country"),
      contactName: text("contactName"),
      contactPhone: text("contactPhone"),
      contactEmail: text("contactEmail"),
      visitorParking: Number(text("visitorParking") || 0),
      status: text("status") as ManufacturingFacility["status"],
      createdAt: editing.createdAt || now,
      updatedAt: now,
    };
    if (isNew) {
      if (await createFacility(next)) setEditing(null);
    } else {
      await updateFacility(next);
      setEditing(null);
    }
  };

  const box = (
    name: keyof ManufacturingFacility,
    label: string,
    props: React.ComponentProps<"input"> = {},
  ) => (
    <Field name={name} label={label}>
      <Input
        id={`reg-${name}`}
        name={name}
        className="h-11"
        maxLength={120}
        defaultValue={String(editing?.[name] ?? "")}
        {...props}
      />
    </Field>
  );
  const pick = (name: "category" | "status", label: string, choices: [string, string][]) => (
    <Field name={name} label={label}>
      <select
        id={`reg-${name}`}
        name={name}
        className={`${opsSelect} h-11`}
        defaultValue={editing?.[name]}
      >
        {choices.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <>
      <PageHeader
        title="Locations"
        description={`${facilities.length} added. Every branch is one location.`}
        action={
          <Button type="button" onClick={start}>
            <Plus className="size-4" aria-hidden="true" />
            Add a location
          </Button>
        }
      />
      {facilities.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title="No locations yet"
          description="Add your first branch to begin."
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {facilities.map((f) => (
            <li key={f.id} className={`${opsPanel} flex flex-col gap-3`}>
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Building2 className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="break-words font-semibold">{f.name}</h2>
                  <p className="text-sm text-muted-foreground">
                    {[f.facilityId, f.city, f.state].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center">
                {(
                  [
                    ["Areas", f.locations.length],
                    ["Cameras", f.videoSources.length],
                    ["Parking", f.visitorParking ?? 0],
                  ] as const
                ).map(([name, value]) => (
                  <div key={name} className="rounded-lg bg-muted/60 py-2">
                    <dd className="text-lg font-bold tabular-nums">{value}</dd>
                    <dt className="text-xs text-muted-foreground">{name}</dt>
                  </div>
                ))}
              </dl>
              <Button
                type="button"
                variant="outline"
                className="mt-auto h-10"
                aria-label={`Change ${f.name}`}
                onClick={() => setEditing(f)}
              >
                Change
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(isOpen) => !isOpen && setEditing(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{isNew ? "Add a location" : "Change the location"}</DialogTitle>
            <DialogDescription>Only the name and ID are needed to start.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void save(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {box("name", "Location name", { required: true })}
              {box("facilityId", "Location ID", { required: true, maxLength: 40 })}
              {box("companyName", "Company")}
              {pick(
                "category",
                "Type",
                CATEGORIES.map((c) => [c, c]),
              )}
              {box("address", "Address")}
              {box("city", "City")}
              {box("state", "State")}
              {box("country", "Country")}
              {box("contactName", "Contact name")}
              {box("contactPhone", "Contact phone", { type: "tel" })}
              {box("contactEmail", "Contact email", { type: "email" })}
              {box("visitorParking", "Visitor parking places", {
                type: "number",
                inputMode: "numeric",
                min: 0,
                max: 9999,
              })}
              {pick("status", "Status", [
                ["ACTIVE", "Open"],
                ["INACTIVE", "Closed"],
              ])}
            </div>
            <Button type="submit" className="h-11 w-full">
              Save location
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Which location the page is about. */
function useSite() {
  const { facilities, selectedFacility, selectFacility } = useFacilities();
  return {
    facilities,
    site: selectedFacility ?? facilities[0] ?? null,
    choose: selectFacility,
  };
}

function SitePicker() {
  const { facilities, site, choose } = useSite();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Location</span>
      <select
        className={`${opsSelect} h-10 sm:w-60`}
        value={site?.id ?? ""}
        onChange={(e) => choose(e.target.value)}
      >
        {facilities.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function NoSite({ onAdd }: { onAdd: () => void }) {
  return (
    <EmptyState
      icon={MapPin}
      title="Add a location first"
      action={
        <Button type="button" onClick={onAdd}>
          Add a location
        </Button>
      }
    />
  );
}

function Areas({ onAddSite }: { onAddSite: () => void }) {
  const { site } = useSite();
  const { updateFacility } = useFacilities();
  if (!site) return <NoSite onAdd={onAddSite} />;

  const saveAreas = (locations: FacilityLocation[]) =>
    updateFacility({ ...site, locations, updatedAt: new Date().toISOString() });

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const name = text("area-name");
    if (site.locations.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      toast.error("This location already has an area with that name");
      return;
    }
    await saveAreas([
      ...site.locations,
      {
        id: `LOC-${newUuid()}`,
        name,
        buildingName: text("area-building"),
        floorNumber: text("area-floor"),
        locationType: text("area-type") as LocationType,
        department: "",
        area: "",
        internalReference: "",
        externalReference: "",
        status: "ACTIVE",
      },
    ]);
    const nameBox = element.elements.namedItem("area-name") as HTMLInputElement;
    nameBox.value = "";
    nameBox.focus();
  };

  const groups = new Map<string, FacilityLocation[]>();
  for (const l of site.locations) {
    const key = [l.buildingName, l.floorNumber && `Floor ${l.floorNumber}`]
      .filter(Boolean)
      .join(", ");
    groups.set(key || "Whole site", [...(groups.get(key || "Whole site") ?? []), l]);
  }
  const inUse = new Set(site.videoSources.map((s) => s.locationId));

  return (
    <>
      <PageHeader
        title="Floors & areas"
        description="Buildings, floors, gates and rooms of one location."
        action={<SitePicker />}
      />
      <form onSubmit={(e) => void add(e)} className={`${opsPanel} space-y-4`}>
        <h2 className="text-base font-semibold">Add an area</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field name="area-name" label="Name">
            <Input
              id="reg-area-name"
              name="area-name"
              required
              maxLength={80}
              className="h-11"
              placeholder="Main gate, Reception…"
            />
          </Field>
          <Field name="area-building" label="Building (optional)">
            <Input
              id="reg-area-building"
              name="area-building"
              maxLength={60}
              className="h-11"
              placeholder="Block A"
            />
          </Field>
          <Field name="area-floor" label="Floor (optional)">
            <Input
              id="reg-area-floor"
              name="area-floor"
              maxLength={20}
              className="h-11"
              placeholder="1"
            />
          </Field>
          <Field name="area-type" label="Inside or outside">
            <select id="reg-area-type" name="area-type" className={`${opsSelect} h-11`}>
              <option value="Interior">Inside</option>
              <option value="Exterior">Outside</option>
              <option value="Both">Both</option>
            </select>
          </Field>
        </div>
        <Button type="submit" className="h-11">
          <Plus className="size-4" aria-hidden="true" />
          Add area
        </Button>
      </form>
      {groups.size === 0 ? (
        <EmptyState icon={Layers} title={`${site.name} has no areas yet`} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[...groups].map(([name, areas]) => (
            <section key={name} aria-label={name} className={opsPanel}>
              <h2 className="text-base font-semibold">{name}</h2>
              <ul className="mt-2 divide-y divide-border/70">
                {areas.map((l) => (
                  <li key={l.id} className="flex items-center gap-2 py-2 text-sm">
                    <DoorOpen className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="min-w-0 flex-1 break-words font-medium">{l.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9"
                      disabled={inUse.has(l.id)}
                      title={inUse.has(l.id) ? "A camera is in this area" : undefined}
                      aria-label={`Remove ${l.name}`}
                      onClick={() => void saveAreas(site.locations.filter((x) => x.id !== l.id))}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

const MARKS: Record<PlanMark["kind"], { label: string; icon: LucideIcon; look: string }> = {
  gate: { label: "Gate", icon: DoorOpen, look: "bg-emerald-700" },
  area: { label: "Area", icon: SquareDashed, look: "bg-[#00008c]" },
  camera: { label: "Camera", icon: Camera, look: "bg-rose-700" },
  parking: { label: "Parking", icon: Car, look: "bg-amber-700" },
  device: { label: "Other device", icon: Cpu, look: "bg-slate-700" },
};

/** The plan with its marks. Pressing the picture adds a mark when that is allowed. */
export function PlanPicture({
  plan,
  onPlace,
}: {
  plan: SitePlan;
  onPlace?: (x: number, y: number) => void;
}) {
  const press = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (at: number, from: number, size: number) =>
      Math.round(((at - from) / size) * 1000) / 10;
    onPlace?.(share(event.clientX, box.left, box.width), share(event.clientY, box.top, box.height));
  };
  return (
    <div
      className={`relative mx-auto w-fit max-w-full ${onPlace ? "cursor-crosshair" : ""}`}
      onClick={onPlace ? press : undefined}
    >
      <img
        src={plan.picture}
        alt={`Floor plan: ${plan.name}`}
        className="block max-h-[70vh] w-auto max-w-full rounded-lg border border-border bg-white"
      />
      {plan.marks.map((m) => {
        const { icon: Icon, look, label } = MARKS[m.kind];
        return (
          <span
            key={m.id}
            title={`${label}: ${m.name}`}
            className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
            style={{ left: `${m.x}%`, top: `${m.y}%` }}
          >
            <span
              className={`flex size-7 items-center justify-center rounded-full border-2 border-white text-white shadow-md ${look}`}
            >
              <Icon className="size-3.5" aria-hidden="true" />
            </span>
            <span className="mt-0.5 max-w-28 truncate rounded bg-white/95 px-1.5 text-[11px] font-semibold text-slate-900 shadow">
              {m.name}
            </span>
          </span>
        );
      })}
    </div>
  );
}

function Plans({ onAddSite }: { onAddSite: () => void }) {
  const { site } = useSite();
  const { cameras } = useCameraPlatform();
  const { activeOrganization: company, updateOrganization } = useMasterData();
  const [openId, setOpenId] = useState("");
  const [picture, setPicture] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<PlanMark["kind"]>("gate");
  const [markName, setMarkName] = useState("");
  const [removing, setRemoving] = useState<SitePlan | null>(null);
  const file = useRef<HTMLInputElement>(null);
  if (!site) return <NoSite onAdd={onAddSite} />;

  const all = company.plans ?? [];
  const plans = all.filter((p) => p.facilityId === site.id);
  const plan = plans.find((p) => p.id === openId) ?? plans[0];
  const save = (next: SitePlan[]) => updateOrganization(company.id, { plans: next });
  const change = (id: string, marks: PlanMark[]) =>
    save(all.map((p) => (p.id === id ? { ...p, marks } : p)));

  const choose = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      setPicture(await planPicture(chosen));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const next: SitePlan = {
      id: newUuid(),
      facilityId: site.id,
      name: text("plan-name"),
      building: text("plan-building"),
      floor: text("plan-floor"),
      picture,
      marks: [],
      addedAt: new Date().toISOString(),
    };
    save([...all, next]);
    setOpenId(next.id);
    setPicture("");
    toast.success("Floor plan added. Now mark the gates and cameras on it");
  };

  const suggestions =
    kind === "camera"
      ? cameras
          .filter((c) =>
            site.videoSources.some((s) => cameraKey(s.cameraId) === cameraKey(c.cameraId)),
          )
          .map((c) => c.name)
      : site.locations.map((l) => l.name);

  return (
    <>
      <PageHeader
        title="Floor plans"
        description="Upload the layout of a building or site, then mark where things are."
        action={<SitePicker />}
      />
      <section aria-label="Add a floor plan" className={`${opsPanel} space-y-4`}>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" className="h-11" onClick={() => file.current?.click()}>
            <ImagePlus className="size-4" aria-hidden="true" />
            Upload a floor plan
          </Button>
          <p className="text-sm text-muted-foreground">
            A picture (PNG or JPG). Save a PDF page as a picture first.
          </p>
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="Floor plan picture"
            className="hidden"
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        <Problem text={error} />
        {picture && (
          <form onSubmit={add} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <img
              src={picture}
              alt="The chosen floor plan"
              className="h-24 w-full rounded-lg border border-border bg-white object-contain"
            />
            <Field name="plan-name" label="Name of the plan">
              <Input
                id="reg-plan-name"
                name="plan-name"
                required
                maxLength={60}
                className="h-11"
                placeholder="Ground floor"
              />
            </Field>
            <Field name="plan-building" label="Building (optional)">
              <Input id="reg-plan-building" name="plan-building" maxLength={60} className="h-11" />
            </Field>
            <Field name="plan-floor" label="Floor (optional)">
              <Input id="reg-plan-floor" name="plan-floor" maxLength={20} className="h-11" />
            </Field>
            <Button type="submit" className="h-11">
              Save plan
            </Button>
          </form>
        )}
      </section>
      {!plan ? (
        <EmptyState icon={ImageIcon} title={`${site.name} has no floor plan yet`} />
      ) : (
        <section aria-label="Floor plan" className={`${opsPanel} space-y-4`}>
          <div className="flex flex-wrap items-center gap-2">
            {plans.map((p) => (
              <Button
                key={p.id}
                type="button"
                variant={p.id === plan.id ? "default" : "outline"}
                aria-pressed={p.id === plan.id}
                onClick={() => setOpenId(p.id)}
              >
                {p.name}
              </Button>
            ))}
            <Button
              type="button"
              variant="ghost"
              className="ml-auto"
              onClick={() => setRemoving(plan)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Remove plan
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
            <Field name="mark-kind" label="Mark a">
              <select
                id="reg-mark-kind"
                className={`${opsSelect} h-11`}
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as PlanMark["kind"]);
                  setMarkName("");
                }}
              >
                {Object.entries(MARKS).map(([id, m]) => (
                  <option key={id} value={id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field name="mark-name" label="Name, then press its place on the plan">
              <Input
                id="reg-mark-name"
                list="plan-names"
                maxLength={60}
                className="h-11"
                placeholder={suggestions[0] ?? MARKS[kind].label}
                value={markName}
                onChange={(e) => setMarkName(e.target.value)}
              />
            </Field>
            <datalist id="plan-names">
              {suggestions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          <PlanPicture
            plan={plan}
            onPlace={(x, y) => {
              const name = markName.trim();
              if (!name) return void toast.info("Write the name first, then press the plan");
              change(plan.id, [...plan.marks, { id: newUuid(), kind, name, x, y }]);
              setMarkName("");
            }}
          />
          {plan.marks.length > 0 && (
            <ul aria-label="Marks" className="flex flex-wrap gap-2">
              {plan.marks.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center gap-1 rounded-full border border-border bg-background pl-3 text-sm"
                >
                  {MARKS[m.kind].label}: {m.name}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 rounded-full"
                    aria-label={`Remove the mark ${m.name}`}
                    onClick={() =>
                      change(
                        plan.id,
                        plan.marks.filter((x) => x.id !== m.id),
                      )
                    }
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <Dialog open={removing !== null} onOpenChange={(isOpen) => !isOpen && setRemoving(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove {removing?.name}?</DialogTitle>
            <DialogDescription>The plan and its marks are removed for everyone.</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                save(all.filter((p) => p.id !== removing?.id));
                setRemoving(null);
              }}
            >
              Remove
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function DevicePlaces({ onAddSite }: { onAddSite: () => void }) {
  const { facilities, assignCameraToFacility } = useFacilities();
  const { cameras } = useCameraPlatform();
  if (facilities.length === 0) return <NoSite onAdd={onAddSite} />;

  const place = (camera: CameraRecord, siteId: string, zoneId = "") =>
    void assignCameraToFacility(camera, siteId || null, zoneId);

  return (
    <>
      <PageHeader
        title="Device places"
        description="Choose the location and area of every camera. Other devices get theirs under Integration."
      />
      {cameras.length === 0 ? (
        <EmptyState
          icon={Camera}
          title="No cameras yet"
          description="Add them under Integration, Cameras."
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {cameras.map((c) => {
            const site = facilityForCamera(facilities, c.cameraId);
            const zone =
              site?.videoSources.find((s) => cameraKey(s.cameraId) === cameraKey(c.cameraId))
                ?.locationId ?? "";
            return (
              <li key={c.id} className={`${opsPanel} space-y-3`}>
                <div className="flex items-center gap-3">
                  <Camera className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <div className="min-w-0">
                    <h2 className="break-words font-semibold">{c.name}</h2>
                    <p className="text-sm text-muted-foreground">{c.cameraId}</p>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    aria-label={`Location of ${c.name}`}
                    className={`${opsSelect} h-11`}
                    value={site?.id ?? ""}
                    onChange={(e) => place(c, e.target.value)}
                  >
                    <option value="">No location</option>
                    {facilities.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label={`Area of ${c.name}`}
                    className={`${opsSelect} h-11`}
                    disabled={!site}
                    value={zone}
                    onChange={(e) => place(c, site!.id, e.target.value)}
                  >
                    <option value="">Whole location</option>
                    {site?.locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function People() {
  const { provider } = useAuth();
  return (
    <>
      <PageHeader
        title="Staff & links"
        description="Who may sign in, and the link visitors use to register."
      />
      {provider === "supabase" ? <StaffAccessPanel /> : <SheetStaffPanel />}
      <RegistrationLinks />
    </>
  );
}
