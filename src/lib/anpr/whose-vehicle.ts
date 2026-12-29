import { compactPlateKey, isAssociationCurrentlyValid } from "./master-data-engine";
import type { EmployeeMasterRecord, VehicleAssociationRecord } from "./master-data-types";
import type { BlacklistRecord, VehicleRecord } from "./registry-types";
import type { VisitorRecord } from "./visitor-engine";

export type VehicleKind =
  "watchlist" | "employee" | "company" | "visitor" | "registered" | "unknown";

export interface VehicleAnswer {
  kind: VehicleKind;
  /** For example: Employee. */
  label: string;
  /** Who it belongs to. */
  who: string;
}

export interface VehicleLists {
  blacklist: readonly BlacklistRecord[];
  vehicles: readonly VehicleRecord[];
  associations: readonly VehicleAssociationRecord[];
  employees: readonly EmployeeMasterRecord[];
  visitors: readonly VisitorRecord[];
}

/**
 * Whose vehicle is this? The lists from Setup answer it, and today's expected visitors. A number
 * plate nobody entered stays unknown: it is never guessed to be a visitor.
 */
export function whoseVehicle(plate: string, lists: VehicleLists, now = Date.now()): VehicleAnswer {
  const key = compactPlateKey(plate);
  const is = (other: string) => key !== "" && compactPlateKey(other) === key;

  const listed = lists.blacklist.find((b) => b.status === "ACTIVE" && is(b.vehicleNumber));
  if (listed) return { kind: "watchlist", label: "Watchlist", who: listed.reason };

  const link = lists.associations.find(
    (a) => is(a.normalizedPlate) && isAssociationCurrentlyValid(a, new Date(now).toISOString()),
  );
  if (link?.subjectType === "company") {
    return { kind: "company", label: "Company vehicle", who: link.subjectName };
  }
  if (link?.subjectType === "employee") {
    const person = lists.employees.find((e) => e.id === link.subjectId);
    if (person?.status === "OFFBOARDED") {
      return {
        kind: "unknown",
        label: "Left the company",
        who: `${person.fullName} does not work here now`,
      };
    }
    if (link) {
      return {
        kind: "employee",
        label: "Employee",
        who: person
          ? [person.fullName, person.employeeCode, person.department].filter(Boolean).join(", ")
          : link.subjectName,
      };
    }
  }

  const visit = lists.visitors.find(
    (v) =>
      is(v.vehicleNumber) &&
      (v.status === "inside" ||
        (v.status === "expected" && Math.abs(Date.parse(v.expectedAt) - now) < 24 * 3_600_000)),
  );
  if (visit) {
    return {
      kind: "visitor",
      label: visit.status === "inside" ? "Visitor, inside" : "Visitor, expected",
      who: visit.host ? `${visit.name}, to meet ${visit.host}` : visit.name,
    };
  }

  const vehicle = lists.vehicles.find((v) => v.status === "Active" && is(v.normalizedPlate));
  if (vehicle) {
    return {
      kind: vehicle.vehicleCategory === "Employee" ? "employee" : "registered",
      label: vehicle.vehicleCategory,
      who: [vehicle.ownerName, vehicle.departmentOrFlat].filter(Boolean).join(", "),
    };
  }
  return { kind: "unknown", label: "Unknown", who: "Not in any list. Ask the driver" };
}
