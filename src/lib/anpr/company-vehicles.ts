import { normalizeIndianPlateNumber } from "./indian-plate-normalizer";
import type { EmployeeMasterRecord } from "./master-data-types";
import { plateKey, readVehicleRows, type NewVehicle, type VehicleFileResult } from "./vehicle-file";

export interface CompanyVehicle {
  vehicle: NewVehicle;
  /** Null for a vehicle of the company itself. */
  employee: EmployeeMasterRecord | null;
}

const simple = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
const ID_HEADINGS = ["employeeid", "employeecode", "empid", "employeenumber", "belongsto"];
/** Written instead of an employee ID for a vehicle the company owns. */
export const COMPANY_WORD = "COMPANY";

export const VEHICLE_SAMPLE: string[][] = [
  ["Plate Number", "Employee ID", "Vehicle Type", "Vehicle Color", "Notes"],
  ["TN 09 CK 1482", "EMP-001", "Car", "White", "Replace these rows with your own"],
  ["TN 09 CK 1483", COMPANY_WORD, "Van", "Silver", "A vehicle of the company"],
];

/** Reads a file of vehicles that belong to employees or to the company. */
export function readCompanyVehicles(
  rows: string[][],
  registered: string[],
  employees: readonly EmployeeMasterRecord[],
  companyName: string,
): { ready: CompanyVehicle[]; problems: VehicleFileResult["problems"] } {
  const idAt = (rows[0] ?? []).findIndex((h) => ID_HEADINGS.includes(simple(h)));
  if (idAt < 0) throw new Error('The file needs the headings "Plate Number" and "Employee ID"');
  const byCode = new Map(employees.map((e) => [simple(e.employeeCode), e]));
  const keep = (rows[0] ?? []).map(
    (h, i) =>
      i !== idAt &&
      ![
        "ownername",
        "owner",
        "name",
        "department",
        "phonenumber",
        "vehiclecategory",
        "category",
      ].includes(simple(h)),
  );
  const kept = (row: string[]) => row.filter((_, i) => keep[i]);
  const people = new Map<string, EmployeeMasterRecord | null>();
  const unknown: VehicleFileResult["problems"] = [];
  const good: string[][] = [];
  const plateAt = (rows[0] ?? []).findIndex((h) => /plate|vehicle ?n|registration/i.test(h));
  const rowNumbers: number[] = [];
  rows.slice(1).forEach((row, i) => {
    if (row.every((cell) => !cell.trim())) return;
    const id = (row[idAt] ?? "").trim();
    const plate = (row[plateAt] ?? "").trim();
    const isCompany = simple(id) === simple(COMPANY_WORD);
    const employee = byCode.get(simple(id)) ?? null;
    if (!isCompany && !employee) {
      unknown.push({
        row: i + 2,
        plate: plate || "No plate",
        reason: id ? `No employee has the ID ${id}` : "No employee ID",
      });
      return;
    }
    people.set(plateKey(normalizeIndianPlateNumber(plate).normalizedPlate), employee);
    rowNumbers.push(i + 2);
    good.push([
      ...kept(row),
      employee?.fullName ?? companyName,
      employee?.department ?? "Company vehicle",
      employee?.phone ?? "",
      "Employee",
    ]);
  });
  if (good.length === 0) return { ready: [], problems: unknown };
  const read = readVehicleRows(
    [[...kept(rows[0]!), "Owner Name", "Department", "Phone Number", "Vehicle Category"], ...good],
    registered,
  );
  return {
    ready: read.ready.map((vehicle) => ({
      vehicle,
      employee: people.get(plateKey(vehicle.normalizedPlate)) ?? null,
    })),
    problems: [
      ...unknown,
      ...read.problems.map((p) => ({ ...p, row: rowNumbers[p.row - 2] ?? p.row })),
    ].sort((a, b) => a.row - b.row),
  };
}
