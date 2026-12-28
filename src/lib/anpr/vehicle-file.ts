/** Turns the rows of an uploaded file into vehicles, with a reason for every row that is refused. */
import type { VehicleColor, VehicleType } from "./anpr-types";
import { normalizeIndianPlateNumber } from "./indian-plate-normalizer";
import type { VehicleCategory, VehicleRecord, VehicleStatus } from "./registry-types";

export const VEHICLE_CATEGORIES: VehicleCategory[] = [
  "Resident",
  "Employee",
  "Visitor",
  "VIP",
  "Delivery",
  "Contractor",
  "Commercial",
  "Blacklisted",
];

export const VEHICLE_STATUSES: VehicleStatus[] = [
  "Active",
  "Suspended",
  "Expired",
  "Revoked",
  "Blacklisted",
];

export const VEHICLE_TYPES: VehicleType[] = [
  "Car",
  "SUV",
  "Truck",
  "Bus",
  "Motorcycle",
  "Van",
  "Auto Rickshaw",
  "Commercial",
  "Other",
];

export const VEHICLE_COLORS: VehicleColor[] = [
  "White",
  "Silver",
  "Black",
  "Grey",
  "Blue",
  "Red",
  "Yellow",
  "Green",
  "Brown",
  "Unknown",
];

export const MAX_VEHICLE_ROWS = 1000;

export type NewVehicle = Omit<VehicleRecord, "id" | "createdAt" | "updatedAt">;

export interface VehicleFileResult {
  ready: NewVehicle[];
  problems: Array<{ row: number; plate: string; reason: string }>;
}

/** The first name is the heading in the sample file. The others are accepted too. */
const COLUMNS = {
  plate: [
    "Plate Number",
    "Registration Plate Number",
    "Registration Number",
    "Vehicle Number",
    "Vehicle No",
    "Number Plate",
    "Reg No",
    "Plate",
  ],
  owner: ["Owner Name", "Owner", "Name", "Full Name"],
  phone: [
    "Phone Number",
    "Contact Phone Number",
    "Contact Number",
    "Mobile Number",
    "Phone",
    "Mobile",
    "Contact",
  ],
  place: [
    "Department / Flat / Unit",
    "Department / Flat / Unit Number",
    "Department or Flat",
    "Department",
    "Flat",
    "Flat Number",
    "Unit",
    "Unit Number",
  ],
  type: ["Vehicle Type", "Type"],
  color: ["Vehicle Color", "Vehicle Colour", "Color", "Colour"],
  category: ["Vehicle Category", "Category"],
  status: ["Authorization Status", "Status"],
  notes: ["Notes", "Security & Operational Notes", "Security Notes", "Remarks"],
} as const;
type Column = keyof typeof COLUMNS;

const simple = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
export const plateKey = (plate: string) => plate.toUpperCase().replace(/[^A-Z0-9]/g, "");

function findColumns(row: string[]): Partial<Record<Column, number>> {
  const found: Partial<Record<Column, number>> = {};
  const headings = row.map(simple);
  for (const [column, names] of Object.entries(COLUMNS) as Array<[Column, readonly string[]]>) {
    const at = names.map((name) => headings.indexOf(simple(name))).find((i) => i >= 0);
    if (at !== undefined) found[column] = at;
  }
  return found;
}

/** Throws with a message when the file has no usable headings. */
export function readVehicleRows(rows: string[][], registered: string[]): VehicleFileResult {
  // Some files have a title above the headings.
  const headingAt = rows.slice(0, 10).findIndex((row) => {
    const found = findColumns(row);
    return found.plate !== undefined && found.owner !== undefined;
  });
  if (headingAt < 0) {
    throw new Error('The file needs the headings "Plate Number" and "Owner Name"');
  }
  const columns = findColumns(rows[headingAt]!);
  const data = rows.slice(headingAt + 1);
  if (data.length === 0) throw new Error("There are no vehicles below the headings");
  if (data.length > MAX_VEHICLE_ROWS) {
    throw new Error(`One file can have ${MAX_VEHICLE_ROWS} vehicles at most`);
  }

  const known = new Set(registered.map(plateKey));
  const inFile = new Set<string>();
  const result: VehicleFileResult = { ready: [], problems: [] };
  for (const [i, row] of data.entries()) {
    const cell = (column: Column) => row[columns[column] ?? -1]?.trim() ?? "";
    const typed = cell("plate");
    const plate = normalizeIndianPlateNumber(typed);
    const reasons: string[] = [];
    const choose = <T extends string>(column: Column, from: readonly T[], empty: T): T => {
      const text = cell(column);
      if (!text) return empty;
      const match = from.find((option) => simple(option) === simple(text));
      if (!match) reasons.push(`${COLUMNS[column][0]} "${text}" is not in the list`);
      return match ?? empty;
    };

    const key = plateKey(plate.normalizedPlate);
    if (!typed) reasons.push("No plate number");
    else if (!plate.isValidIndianFormat) reasons.push("Check the plate number");
    else if (known.has(key)) reasons.push("Already registered");
    else if (inFile.has(key)) reasons.push("Twice in this file");
    if (!cell("owner")) reasons.push("No owner name");
    const vehicle: NewVehicle = {
      registrationNumber: plate.normalizedPlate,
      normalizedPlate: plate.normalizedPlate,
      ownerName: cell("owner"),
      contactNumber: cell("phone"),
      departmentOrFlat: cell("place"),
      vehicleType: choose("type", VEHICLE_TYPES, "Other"),
      vehicleColor: choose("color", VEHICLE_COLORS, "Unknown"),
      vehicleCategory: choose("category", VEHICLE_CATEGORIES, "Visitor"),
      registrationDate: new Date().toISOString().slice(0, 10),
      status: choose("status", VEHICLE_STATUSES, "Active"),
      notes: cell("notes"),
    };
    if (reasons.length > 0) {
      result.problems.push({
        row: headingAt + i + 2,
        plate: typed || "No plate",
        reason: reasons.join(". "),
      });
    } else {
      inFile.add(key);
      result.ready.push(vehicle);
    }
  }
  return result;
}

/** Headings and one example, for the sample file. */
export const SAMPLE_ROWS: string[][] = [
  Object.values(COLUMNS).map((names) => names[0]),
  [
    "TN 09 CK 1482",
    "Example Owner",
    "9876543210",
    "Tower A - Apt 501",
    "Car",
    "White",
    "Resident",
    "Active",
    "Replace this row with your own vehicles",
  ],
];
