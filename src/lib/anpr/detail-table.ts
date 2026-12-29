import type { AccessEvent, EquipmentItem, Permit } from "./visit-extra";
import type { AmbulanceTrip, RollCall, SecurityCheck } from "./site-safety";
import { CHECK_RESULT, tripState } from "./site-safety";
import type { BlacklistRecord, VehicleMovementRecord, VehicleRecord } from "./registry-types";
import type { EnterpriseIncidentRecord } from "./soc-engine";
import type { CameraHealthMetrics, CameraRecord } from "./types";
import type { VisitorRecord } from "./visitor-engine";

/** The records behind a figure or a chart. Shown when it is pressed, and what a download holds. */
export interface DetailTable {
  columns: string[];
  rows: Array<Array<string | number>>;
}

export type DetailColumn<T> = readonly [
  name: string,
  value: (item: T) => string | number | null | undefined,
];

export function tableOf<T>(items: readonly T[], columns: ReadonlyArray<DetailColumn<T>>) {
  const table: DetailTable = {
    columns: columns.map(([name]) => name),
    rows: items.map((item) => columns.map(([, value]) => value(item) ?? "")),
  };
  return table;
}

/** The numbers of a chart whose columns have no names of their own. */
export function tableFromData(
  data: ReadonlyArray<object>,
  names: Record<string, string> = {},
): DetailTable {
  const first = (data[0] ?? {}) as Record<string, unknown>;
  const keys = Object.keys(first).filter((key) => {
    if (/colou?r|fill|^id$|key$/i.test(key)) return false;
    return ["string", "number"].includes(typeof first[key]);
  });
  const words = (key: string) => {
    const text = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ");
    return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
  };
  return {
    columns: keys.map((key) => names[key] ?? words(key)),
    rows: data.map((row) =>
      keys.map((key) => ((row as Record<string, unknown>)[key] ?? "") as string | number),
    ),
  };
}

export const detailTime = (iso: string | null | undefined) =>
  iso && !Number.isNaN(Date.parse(iso))
    ? new Date(iso).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "";

type SiteName = (id: string) => string;
const STATUS: Record<VisitorRecord["status"], string> = {
  expected: "Expected",
  inside: "Inside",
  left: "Left",
  denied: "Not let in",
};

/** Phone numbers are left out on purpose: a list that is downloaded can be passed on. */
export const visitorTable = (visitors: readonly VisitorRecord[], siteName: SiteName) =>
  tableOf(visitors, [
    ["Name", (v) => v.name],
    ["Company", (v) => v.company],
    ["Meeting", (v) => v.host],
    ["Site", (v) => siteName(v.facilityId)],
    ["Status", (v) => STATUS[v.status]],
    ["Expected", (v) => detailTime(v.expectedAt)],
    ["Checked in", (v) => detailTime(v.checkInAt)],
    ["Checked out", (v) => detailTime(v.checkOutAt)],
    ["Vehicle", (v) => v.vehicleNumber],
  ]);

export const movementTable = (visits: readonly VehicleMovementRecord[]) =>
  tableOf(visits, [
    ["Number plate", (v) => v.plateNumber],
    ["Type", (v) => v.vehicleType],
    ["Category", (v) => v.vehicleCategory],
    ["Came in", (v) => (v.missingEntry ? "Not seen" : detailTime(v.entryTimestamp))],
    ["Entry gate", (v) => (v.missingEntry ? "" : v.entryCameraName)],
    ["Went out", (v) => (v.exitTimestamp ? detailTime(v.exitTimestamp) : "Still inside")],
    ["Exit gate", (v) => v.exitCameraName],
    ["Time inside", (v) => v.durationFormatted],
  ]);

export const cameraTable = (
  cameras: readonly CameraRecord[],
  healthById: Record<string, CameraHealthMetrics> = {},
) =>
  tableOf(cameras, [
    ["Camera", (c) => c.cameraId],
    ["Name", (c) => c.name],
    ["Zone", (c) => c.zone],
    ["Place", (c) => c.location],
    ["Status", (c) => (c.enabled ? (healthById[c.id]?.status ?? c.status) : "Switched off")],
    ["Uptime %", (c) => healthById[c.id]?.uptimePercent],
    ["Delay ms", (c) => healthById[c.id]?.latencyMs],
    ["Last seen", (c) => detailTime(healthById[c.id]?.lastHeartbeat ?? c.lastHeartbeat)],
  ]);

export const incidentTable = (incidents: readonly EnterpriseIncidentRecord[]) =>
  tableOf(incidents, [
    ["Incident", (i) => i.title],
    ["Kind", (i) => i.category],
    ["Severity", (i) => i.severity],
    ["Status", (i) => i.status],
    ["Vehicle", (i) => i.vehicleNumber],
    ["Place", (i) => i.location || i.gateName],
    ["Time", (i) => detailTime(i.timestamp)],
    ["Given to", (i) => i.assignedUser],
  ]);

export const vehicleTable = (vehicles: readonly VehicleRecord[]) =>
  tableOf(vehicles, [
    ["Number plate", (v) => v.registrationNumber],
    ["Owner", (v) => v.ownerName],
    ["Department", (v) => v.departmentOrFlat],
    ["Type", (v) => v.vehicleType],
    ["Colour", (v) => v.vehicleColor],
    ["Category", (v) => v.vehicleCategory],
    ["Status", (v) => v.status],
    ["Registered", (v) => v.registrationDate],
  ]);

export const blacklistTable = (entries: readonly BlacklistRecord[]) =>
  tableOf(entries, [
    ["Number plate", (b) => b.vehicleNumber],
    ["Level", (b) => b.threatLevel],
    ["Reason", (b) => b.reason],
    ["Added by", (b) => b.addedBy],
    ["Added", (b) => detailTime(b.addedDate)],
    ["Status", (b) => b.status],
  ]);

export const permitTable = (permits: readonly Permit[], siteName: SiteName) =>
  tableOf(permits, [
    ["Name", (p) => p.name],
    ["Permit", (p) => p.kind],
    ["Number", (p) => p.number],
    ["Site", (p) => siteName(p.facilityId)],
    ["Issued by", (p) => p.issuedBy],
    ["From", (p) => p.validFrom],
    ["Until", (p) => p.validUntil],
  ]);

export const areaEventTable = (events: readonly AccessEvent[], siteName: SiteName) =>
  tableOf(events, [
    ["Name", (e) => e.visitorName],
    ["Area", (e) => e.zoneName],
    ["Site", (e) => siteName(e.facilityId)],
    ["What", (e) => ({ in: "Went in", out: "Came out", refused: "Refused" })[e.kind]],
    ["Reason", (e) => e.reason],
    ["Time", (e) => detailTime(e.at)],
  ]);

export const equipmentTable = (
  lines: ReadonlyArray<{ v: VisitorRecord; e: EquipmentItem }>,
  siteName: SiteName,
) =>
  tableOf(lines, [
    ["Name", ({ v }) => v.name],
    ["Company", ({ v }) => v.company],
    ["Site", ({ v }) => siteName(v.facilityId)],
    ["Item", ({ e }) => [e.kind, e.detail].filter(Boolean).join(", ")],
    ["Serial number", ({ e }) => e.serial],
    ["How many", ({ e }) => e.quantity],
    ["Status", ({ e }) => e.status],
    ["In", ({ e }) => detailTime(e.inAt)],
    ["Out", ({ e }) => detailTime(e.outAt)],
  ]);

export const tripTable = (trips: readonly AmbulanceTrip[], siteName: SiteName) =>
  tableOf(trips, [
    ["Vehicle", (t) => t.kind],
    ["Number", (t) => t.vehicleNumber],
    ["From", (t) => t.provider],
    ["Site", (t) => siteName(t.facilityId)],
    ["Needed at", (t) => t.place],
    ["Status", (t) => tripState(t)],
    ["Called", (t) => detailTime(t.calledAt)],
    ["Arrived", (t) => detailTime(t.arrivedAt)],
    ["Left", (t) => detailTime(t.leftAt)],
  ]);

export const rollCallTable = (calls: readonly RollCall[], siteName: SiteName) =>
  tableOf(calls, [
    ["Site", (c) => siteName(c.facilityId)],
    ["Reason", (c) => c.reason],
    ["Drill", (c) => (c.isDrill ? "Yes" : "No")],
    ["Started", (c) => detailTime(c.startedAt)],
    ["Started by", (c) => c.startedBy],
    ["People", (c) => c.people.length],
    ["Safe", (c) => c.people.filter((p) => p.safeAt).length],
    ["Closed", (c) => detailTime(c.closedAt)],
  ]);

export const checkTable = (checks: readonly SecurityCheck[], siteName: SiteName) =>
  tableOf(checks, [
    ["Name", (c) => c.visitorName],
    ["Check", (c) => c.kind],
    ["Site", (c) => siteName(c.facilityId)],
    ["Result", (c) => CHECK_RESULT[c.result]],
    ["Asked by", (c) => c.askedBy],
    ["Asked", (c) => detailTime(c.askedAt)],
    ["Answered", (c) => detailTime(c.answeredAt)],
    ["Reference", (c) => c.reference],
  ]);
