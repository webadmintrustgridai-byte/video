import { Building2, Camera, Car, LayoutGrid, Plus, TriangleAlert, UserCheck } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/anpr/auth-context";
import { useCameraPlatform } from "@/lib/anpr/camera-context";
import { tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import type { ManufacturingFacility } from "@/lib/anpr/facility-types";
import { ALL_LOCATIONS, cameraKey, facilityForCamera } from "@/lib/anpr/location-scope";
import type { LocationSummary } from "@/lib/anpr/location-summary";
import { useRegistry } from "@/lib/anpr/registry-context";
import { useSensors } from "@/lib/anpr/sensor-context";
import { newUuid } from "@/lib/anpr/uuid";
import { CITY_COORDINATES, facilityPosition } from "@/lib/anpr/india-geo";
import { LocationTable } from "./command-center-tab";
import { IndiaMap, type MapSite } from "./india-map";
import { EMPTY_FACILITY } from "./facility-monitoring-platform";
import { BarList, ChartPanel, ColumnChart } from "./ops-charts";
import {
  EmptyState,
  opsPanel as panel,
  opsSelect as selectClass,
  PageHeader,
  StatRow,
} from "./ops-ui";

export function LocationsTab({
  locations,
  mapSites,
  onOpenMasterData,
}: {
  locations: LocationSummary[];
  mapSites: MapSite[];
  onOpenMasterData: () => void;
}) {
  const {
    facilities,
    selectedFacility,
    selectFacility,
    createFacility,
    updateFacility,
    assignCameraToFacility,
  } = useFacilities();
  const { cameras } = useCameraPlatform();
  const { hasPermission } = useAuth();
  const canManage = hasPermission("cameras:manage");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const here = locations.filter((l) => !selectedFacility || l.facility.id === selectedFacility.id);
  const sum = (count: (l: LocationSummary) => number) => here.reduce((n, l) => n + count(l), 0);
  // Clients do not get visitor numbers.
  const shownSites = mapSites.filter((s) => here.some((l) => l.facility.id === s.facility.id));
  const visitorsInside = shownSites.some((s) => s.visitorsInside === null)
    ? null
    : shownSites.reduce((n, s) => n + (s.visitorsInside ?? 0), 0);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const now = new Date().toISOString();
    const created = await createFacility({
      ...EMPTY_FACILITY,
      id: newUuid(),
      facilityId: text("code").toUpperCase(),
      name: text("name"),
      companyName: text("organization"),
      city: text("city"),
      address: text("address"),
      createdAt: now,
      updatedAt: now,
    });
    if (created) setIsAddOpen(false);
  }

  const placeTable = () =>
    tableOf(here, [
      ["Location", (l) => l.facility.name],
      ["City", (l) => l.facility.city],
      ["Cameras online", (l) => `${l.cameras.online} of ${l.cameras.total}`],
      ["Vehicles inside", (l) => l.counts.inside],
      [
        "Visitors inside",
        (l) => shownSites.find((s) => s.facility.id === l.facility.id)?.visitorsInside,
      ],
      ["Open alerts", (l) => l.openAlerts],
      ["Critical", (l) => l.criticalAlerts],
    ]);

  return (
    <div className="space-y-5" aria-label="Locations">
      <PageHeader
        title="Locations"
        description="Assign cameras to a location and its vehicles, alerts and reports follow."
        action={
          canManage && (
            <Button type="button" onClick={() => setIsAddOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              Add location
            </Button>
          )
        }
      />

      {facilities.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No locations yet"
          description="Add your first site, then assign cameras to it below."
        />
      ) : (
        <>
          <StatRow
            label="Location figures"
            stats={[
              {
                label: "Locations",
                details: () => placeTable(),
                value: here.length,
                icon: Building2,
                tone: "navy",
              },
              {
                label: "Areas",
                details: () =>
                  tableOf(
                    here.flatMap((l) => l.facility.locations.map((area) => ({ l, area }))),
                    [
                      ["Area", ({ area }) => area.name],
                      ["Location", ({ l }) => l.facility.name],
                    ],
                  ),
                value: here.reduce((n, l) => n + l.facility.locations.length, 0),
                icon: LayoutGrid,
                tone: "info",
              },
              {
                label: "Cameras online",
                details: () => placeTable(),
                value: `${sum((l) => l.cameras.online)} of ${sum((l) => l.cameras.total)}`,
                icon: Camera,
                tone: "success",
              },
              {
                label: "Vehicles inside",
                details: () => placeTable(),
                value: sum((l) => l.counts.inside),
                icon: Car,
                tone: "info",
              },
              ...(visitorsInside === null
                ? []
                : [
                    {
                      label: "Visitors inside",
                      details: () => placeTable(),
                      value: visitorsInside,
                      icon: UserCheck,
                      tone: "navy" as const,
                    },
                  ]),
              {
                label: "Open alerts",
                details: () => placeTable(),
                value: sum((l) => l.openAlerts),
                note: `${sum((l) => l.criticalAlerts)} critical`,
                icon: TriangleAlert,
                alert: sum((l) => l.criticalAlerts) > 0,
                tone: "warning",
              },
            ]}
          />
          <section aria-label="Sites map" className={panel}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">
                {selectedFacility ? `${selectedFacility.name} on the map` : "Sites across India"}
              </h2>
              {selectedFacility && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => selectFacility(ALL_LOCATIONS)}
                >
                  Show all of India
                </Button>
              )}
            </div>
            <IndiaMap
              sites={mapSites}
              selectedId={selectedFacility?.id ?? null}
              onSelect={selectFacility}
            />
          </section>
          {!selectedFacility && (
            <div className="grid gap-5 lg:grid-cols-2">
              <ChartPanel title="Who is inside" note="Now, by site">
                <ColumnChart
                  labelTitle="Site"
                  data={mapSites.map((s) => ({
                    label: s.facility.name.replace(" (Demo)", ""),
                    vehicles: s.vehiclesInside,
                    visitors: s.visitorsInside ?? 0,
                  }))}
                  series={[
                    { key: "vehicles", name: "Vehicles" },
                    ...(visitorsInside === null ? [] : [{ key: "visitors", name: "Visitors" }]),
                  ]}
                />
              </ChartPanel>
              <ChartPanel title="Open alerts" note="Now, by site">
                <BarList
                  items={locations.map((l) => ({
                    name: l.facility.name,
                    count: l.openAlerts,
                    tone: l.criticalAlerts > 0 ? ("critical" as const) : ("warning" as const),
                  }))}
                />
              </ChartPanel>
            </div>
          )}
          <section aria-label="All locations" className={`${panel} overflow-x-auto`}>
            <h2 className="text-base font-semibold">Compare locations</h2>
            <LocationTable locations={locations} onSelect={selectFacility} />
          </section>
        </>
      )}

      {selectedFacility && (
        <LocationStructure
          facility={selectedFacility}
          canManage={canManage}
          onSave={updateFacility}
          onOpenMasterData={onOpenMasterData}
        />
      )}

      <section aria-label="Camera assignment" className={panel}>
        <h2 className="text-base font-semibold">Camera assignment</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          A camera belongs to one location at a time.
        </p>
        <ul className="mt-3 divide-y divide-border">
          {cameras.map((camera) => {
            const facility = facilityForCamera(facilities, camera.cameraId);
            const source = facility?.videoSources.find(
              (s) => cameraKey(s.cameraId) === cameraKey(camera.cameraId),
            );
            return (
              <li
                key={camera.id}
                className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_14rem_14rem] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{camera.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {camera.cameraId} · {camera.location}
                  </p>
                </div>
                <select
                  aria-label={`Location for ${camera.cameraId}`}
                  className={selectClass}
                  disabled={!canManage}
                  value={facility?.id ?? ""}
                  onChange={(e) => void assignCameraToFacility(camera, e.target.value || null)}
                >
                  <option value="">Not assigned</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={`Zone for ${camera.cameraId}`}
                  className={selectClass}
                  disabled={!canManage || !facility || facility.locations.length === 0}
                  value={source?.locationId ?? ""}
                  onChange={(e) =>
                    void assignCameraToFacility(camera, facility!.id, e.target.value)
                  }
                >
                  <option value="">
                    {facility && facility.locations.length === 0 ? "No zones defined" : "No zone"}
                  </option>
                  {facility?.locations.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {[zone.buildingName, zone.name].filter(Boolean).join(" / ")}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
      </section>

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add location</DialogTitle>
            <DialogDescription>
              The city puts the site on the map. Exact coordinates can be added in Master Data.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-3">
            {(
              [
                ["name", "Location name", "Madurai Plant", true],
                ["code", "Short code", "MDU-01", true],
                ["organization", "Organization", "", true],
                ["city", "City", "Madurai", false],
                ["address", "Address", "", false],
              ] as const
            ).map(([name, label, placeholder, required]) => (
              <div key={name} className="space-y-1">
                <Label htmlFor={`location-${name}`}>{label}</Label>
                <Input
                  id={`location-${name}`}
                  name={name}
                  placeholder={placeholder}
                  required={required}
                  list={name === "city" ? "location-cities" : undefined}
                />
              </div>
            ))}
            <datalist id="location-cities">
              {Object.keys(CITY_COORDINATES).map((city) => (
                <option key={city} value={city} />
              ))}
            </datalist>
            <Button type="submit" className="w-full">
              Add location
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LocationStructure({
  facility,
  canManage,
  onSave,
  onOpenMasterData,
}: {
  facility: ManufacturingFacility;
  canManage: boolean;
  onSave: (facility: ManufacturingFacility) => Promise<void>;
  onOpenMasterData: () => void;
}) {
  const { cameras } = useCameraPlatform();
  const { barrierGates } = useRegistry();
  const { sensors } = useSensors();

  const zones = [
    ...facility.locations.map((zone) => ({
      id: zone.id,
      name: zone.name,
      building: zone.buildingName,
    })),
    { id: "", name: "No zone", building: "" },
  ].map((zone) => ({
    ...zone,
    cameras: facility.videoSources
      .filter(
        (s) =>
          (facility.locations.some((l) => l.id === s.locationId) ? s.locationId : "") === zone.id,
      )
      .map((s) => cameraKey(s.cameraId)),
  }));
  const position = facilityPosition(facility);
  const localSensors = sensors.filter((s) => s.facilityId === facility.id);

  function addZone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void onSave({
      ...facility,
      updatedAt: new Date().toISOString(),
      locations: [
        ...facility.locations,
        {
          id: newUuid(),
          name: String(data.get("zone")).trim(),
          buildingName: String(data.get("building")).trim(),
          locationType: "Interior",
          floorNumber: "",
          department: "",
          area: "",
          internalReference: "",
          externalReference: "",
          status: "ACTIVE",
        },
      ],
    });
    form.reset();
  }

  return (
    <section aria-label={`Structure of ${facility.name}`} className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{facility.name}</h2>
        {canManage && (
          <Button type="button" variant="outline" size="sm" onClick={onOpenMasterData}>
            Edit details
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {[facility.companyName, facility.facilityId, facility.city].filter(Boolean).join(" · ")}
        {position && (
          <>
            {" · "}
            <a
              href={`https://www.google.com/maps?q=${position.latitude},${position.longitude}`}
              target="_blank"
              rel="noreferrer"
              className="text-primary hover:underline"
            >
              Open in Google Maps
            </a>
            {position.approximate && " (city centre)"}
          </>
        )}
      </p>
      <form
        key={`${facility.id}-${facility.visitorParking ?? 0}`}
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const places = Number(new FormData(event.currentTarget).get("places"));
          void onSave({
            ...facility,
            visitorParking: places,
            updatedAt: new Date().toISOString(),
          });
        }}
      >
        <div className="space-y-1">
          <Label htmlFor="visitor-parking">Parking places for visitors</Label>
          <Input
            id="visitor-parking"
            name="places"
            type="number"
            min={0}
            max={500}
            required
            disabled={!canManage}
            defaultValue={facility.visitorParking ?? 0}
            className="w-32"
          />
        </div>
        {canManage && (
          <Button type="submit" variant="outline">
            Save places
          </Button>
        )}
      </form>
      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {zones
          .filter((zone) => zone.id || zone.cameras.length > 0)
          .map((zone) => (
            <div key={zone.id || "none"} className="rounded-md border border-border p-3">
              <p className="text-sm font-semibold">
                {[zone.building, zone.name].filter(Boolean).join(" / ")}
              </p>
              <ul className="mt-1.5 space-y-1 text-sm text-muted-foreground">
                {cameras
                  .filter((c) => zone.cameras.includes(cameraKey(c.cameraId)))
                  .map((c) => (
                    <li key={c.id}>
                      {c.name} ({c.cameraId})
                      {barrierGates
                        .filter((g) => cameraKey(g.cameraId) === cameraKey(c.cameraId))
                        .map((g) => (
                          <span key={g.gateId} className="block pl-3 text-xs">
                            Gate: {g.name}
                          </span>
                        ))}
                    </li>
                  ))}
                {zone.cameras.length === 0 && <li>No cameras</li>}
              </ul>
            </div>
          ))}
      </div>
      {localSensors.length > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          Sensors: {localSensors.map((s) => s.name).join(", ")}
        </p>
      )}
      {canManage && (
        <form onSubmit={addZone} className="mt-3 flex flex-wrap gap-2">
          <Input name="building" aria-label="Building" placeholder="Building" className="w-40" />
          <Input
            name="zone"
            aria-label="Zone name"
            placeholder="Zone name"
            required
            className="w-40"
          />
          <Button type="submit" variant="outline">
            Add zone
          </Button>
        </form>
      )}
    </section>
  );
}
