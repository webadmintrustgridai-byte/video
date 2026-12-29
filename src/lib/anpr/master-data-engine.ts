// ============================================================================
// Enterprise Security Intelligence Platform — Phase 2
// Centralized Master Data Engine: Unified Identity, N:M Vehicle Associations,
// 11-Class Normalization, Bulk CSV Import Validation & External Verify Adapter
// ============================================================================

import { normalizeVehicleType, type VehicleColor, type VehicleType } from "./anpr-types";
import { normalizeIndianPlateNumber } from "./indian-plate-normalizer";
import type {
  AssociationRole,
  BulkImportResult,
  BulkImportRowError,
  EmployeeMasterRecord,
  EnterpriseVehicleClass,
  ExternalVehicleVerificationResponse,
  RegistrationSource,
  SubjectType,
  VehicleAccessPermission,
  VehicleAssociationRecord,
} from "./master-data-types";
import type { VehicleCategory, VehicleRecord } from "./registry-types";
import { newUuid } from "./uuid";

export const DEFAULT_ORG_ID = "00000000-0000-4000-8000-000000000001";

/**
 * Compact uppercase plate key (no spaces/punctuation) for lossless cross-module joins.
 */
export function compactPlateKey(raw: string | null | undefined): string {
  return (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Maps legacy VehicleCategory (or custom string) cleanly onto the 11-class enterprise taxonomy.
 */
export function toEnterpriseVehicleClass(
  category: VehicleCategory | EnterpriseVehicleClass | "Unregistered" | string,
  isBlacklisted = false,
): EnterpriseVehicleClass {
  if (isBlacklisted) return "Watchlisted";
  const c = category.trim().toLowerCase();
  if (c === "employee" || c === "resident" || c === "vip") return "Employee";
  if (c === "company-owned" || c === "company_owned" || c === "fleet") return "Company-owned";
  if (c === "visitor") return "Visitor";
  if (c === "contractor") return "Contractor";
  if (c === "vendor") return "Vendor";
  if (c === "delivery") return "Delivery";
  if (c === "commercial") return "Commercial";
  if (c === "emergency") return "Emergency";
  if (c === "temporary") return "Temporary";
  if (c === "watchlisted" || c === "blacklisted") return "Watchlisted";
  return "Unregistered";
}

/**
 * Reverse map from 11-class taxonomy to legacy VehicleCategory for backward compatibility.
 */
export function toLegacyVehicleCategory(cls: EnterpriseVehicleClass): VehicleCategory {
  switch (cls) {
    case "Employee":
    case "Company-owned":
      return "Employee";
    case "Contractor":
      return "Contractor";
    case "Vendor":
    case "Delivery":
      return "Delivery";
    case "Commercial":
      return "Commercial";
    case "Emergency":
      return "VIP";
    case "Watchlisted":
      return "Blacklisted";
    case "Visitor":
    case "Temporary":
    case "Unregistered":
    default:
      return "Visitor";
  }
}

/**
 * Checks whether a person↔vehicle association is currently valid at a given timestamp.
 */
export function isAssociationCurrentlyValid(
  assoc: VehicleAssociationRecord,
  atIso: string = new Date().toISOString(),
): boolean {
  if (!assoc.isActive || assoc.revokedAt) return false;
  const t = new Date(atIso).getTime();
  if (Number.isNaN(t)) return false;
  if (assoc.validFrom && t < new Date(assoc.validFrom).getTime()) return false;
  if (assoc.validUntil && t > new Date(assoc.validUntil).getTime()) return false;
  return true;
}

/**
 * Evaluates whether a vehicle has active authorization for a specific location, gate, and timestamp.
 */
export function evaluateVehicleAccessPermission(params: {
  plate: string;
  locationId: string;
  gateId?: string | null;
  atIso?: string;
  permissions: VehicleAccessPermission[];
}): {
  authorized: boolean;
  reason:
    | "AUTHORIZED"
    | "NO_PERMISSION_RECORD"
    | "EXPIRED"
    | "SUSPENDED_OR_REVOKED"
    | "UNAUTHORIZED_LOCATION"
    | "UNAUTHORIZED_GATE"
    | "OUTSIDE_ALLOWED_HOURS";
  matchedPermission: VehicleAccessPermission | null;
} {
  const plateKey = compactPlateKey(params.plate);
  const atIso = params.atIso ?? new Date().toISOString();
  const atDate = new Date(atIso);
  const atMs = atDate.getTime();

  const forPlate = params.permissions.filter(
    (p) => compactPlateKey(p.normalizedPlate) === plateKey,
  );
  if (forPlate.length === 0) {
    return { authorized: false, reason: "NO_PERMISSION_RECORD", matchedPermission: null };
  }

  const atLocation = forPlate.filter((p) => p.locationId === params.locationId);
  if (atLocation.length === 0) {
    return { authorized: false, reason: "UNAUTHORIZED_LOCATION", matchedPermission: null };
  }

  for (const perm of atLocation) {
    if (perm.status === "SUSPENDED" || perm.status === "REVOKED") {
      return { authorized: false, reason: "SUSPENDED_OR_REVOKED", matchedPermission: perm };
    }
    if (
      perm.status === "EXPIRED" ||
      (perm.validUntil && atMs > new Date(perm.validUntil).getTime()) ||
      (perm.validFrom && atMs < new Date(perm.validFrom).getTime())
    ) {
      return { authorized: false, reason: "EXPIRED", matchedPermission: perm };
    }
    if (
      params.gateId &&
      perm.allowedGateIds.length > 0 &&
      !perm.allowedGateIds.includes(params.gateId)
    ) {
      return { authorized: false, reason: "UNAUTHORIZED_GATE", matchedPermission: perm };
    }
    // Check allowed day of week (1=Mon..7=Sun) and time window
    const jsDay = atDate.getDay(); // 0=Sun..6=Sat
    const isoDay = jsDay === 0 ? 7 : jsDay;
    if (perm.allowedDays.length > 0 && !perm.allowedDays.includes(isoDay)) {
      return { authorized: false, reason: "OUTSIDE_ALLOWED_HOURS", matchedPermission: perm };
    }
    if (perm.allowedStartTime && perm.allowedEndTime) {
      const hhmm = `${String(atDate.getHours()).padStart(2, "0")}:${String(atDate.getMinutes()).padStart(2, "0")}`;
      if (hhmm < perm.allowedStartTime || hhmm > perm.allowedEndTime) {
        return { authorized: false, reason: "OUTSIDE_ALLOWED_HOURS", matchedPermission: perm };
      }
    }
    return { authorized: true, reason: "AUTHORIZED", matchedPermission: perm };
  }

  return { authorized: false, reason: "NO_PERMISSION_RECORD", matchedPermission: null };
}

/**
 * Adds or transfers a vehicle association while preserving full immutable history.
 * When `replaceExistingForRole` is true, prior active records for that role are
 * archived (`isActive = false`, `revokedAt = now`) rather than deleted.
 */
export function recordVehicleAssociationChange(
  existing: VehicleAssociationRecord[],
  input: {
    organizationId: string;
    vehicleId: string;
    normalizedPlate: string;
    subjectType: SubjectType;
    subjectId: string;
    subjectName: string;
    associationRole: AssociationRole;
    validFrom?: string;
    validUntil?: string | null;
    changeReason?: string;
    source?: RegistrationSource;
    actorName?: string;
    replaceExistingForRole?: boolean;
  },
): { next: VehicleAssociationRecord[]; created: VehicleAssociationRecord } {
  const now = new Date().toISOString();
  const plateKey = compactPlateKey(input.normalizedPlate);

  const updated = existing.map((assoc) => {
    if (
      input.replaceExistingForRole &&
      assoc.isActive &&
      compactPlateKey(assoc.normalizedPlate) === plateKey &&
      assoc.associationRole === input.associationRole
    ) {
      return {
        ...assoc,
        isActive: false,
        revokedAt: now,
        revokedBy: input.actorName ?? "Administrator",
        validUntil: assoc.validUntil ?? now,
        changeReason:
          input.changeReason || `Superseded by ${input.subjectName} (${input.associationRole})`,
      };
    }
    return assoc;
  });

  const created: VehicleAssociationRecord = {
    // Long enough for a whole file of vehicles added at once.
    id: `VASSOC-${newUuid()}`,
    organizationId: input.organizationId,
    vehicleId: input.vehicleId,
    normalizedPlate: plateKey,
    subjectType: input.subjectType,
    subjectId: input.subjectId,
    subjectName: input.subjectName.trim(),
    associationRole: input.associationRole,
    validFrom: input.validFrom ?? now,
    validUntil: input.validUntil ?? null,
    isActive: true,
    revokedAt: null,
    revokedBy: null,
    changeReason: input.changeReason ?? "Initial association",
    source: input.source ?? "employee_master",
    createdAt: now,
  };

  return { next: [created, ...updated], created };
}

/**
 * Simple RFC-4180 compliant CSV line splitter supporting quoted fields.
 */
export function parseCsvText(csvText: string, separator = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const text = csvText.replace(/^\uFEFF/, "");

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === separator) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" || (ch === "\r" && next === "\n")) {
      if (ch === "\r") i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);
  return rows;
}

/**
 * Bulk Employee CSV Import with validation, duplicate detection, and row-level error report.
 * Expected headers (case-insensitive): employee_code, full_name, department, designation, email, phone
 */
export function parseBulkEmployeeImport(
  csvText: string,
  existingEmployees: EmployeeMasterRecord[],
  organizationId: string,
  defaultLocationId: string,
): BulkImportResult<EmployeeMasterRecord> {
  return readEmployeeRows(
    parseCsvText(csvText),
    existingEmployees,
    organizationId,
    defaultLocationId,
  );
}

/** Other headings people use in their own files. */
const EMPLOYEE_HEADINGS: Record<string, string> = {
  employee_id: "employee_code",
  emp_id: "employee_code",
  employee_no: "employee_code",
  employee_number: "employee_code",
  id: "employee_code",
  name: "full_name",
  employee_name: "full_name",
  role: "designation",
  job_title: "designation",
  mobile: "phone",
  mobile_number: "phone",
  phone_number: "phone",
  manager: "manager_code",
  manager_id: "manager_code",
  manager_employee_id: "manager_code",
  reports_to: "manager_code",
};

/** The same for the rows of an Excel or CSV file. */
export function readEmployeeRows(
  matrix: string[][],
  existingEmployees: EmployeeMasterRecord[],
  organizationId: string,
  defaultLocationId: string,
): BulkImportResult<EmployeeMasterRecord> {
  if (matrix.length < 2) {
    return {
      totalRows: 0,
      validRecords: [],
      duplicateRows: [],
      errors: [
        {
          rowNumber: 1,
          field: "file",
          value: "",
          reason: "CSV requires header + at least 1 data row",
        },
      ],
    };
  }

  const headers = (matrix[0] ?? [])
    .map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"))
    .map((h) => EMPLOYEE_HEADINGS[h] ?? h);
  const col = (name: string) => headers.indexOf(name);
  const idxCode = col("employee_code");
  const idxManager = col("manager_code");
  const idxName = col("full_name");
  const idxDept = col("department");
  const idxDesig = col("designation");
  const idxEmail = col("email");
  const idxPhone = col("phone");

  if (idxCode < 0 || idxName < 0) {
    return {
      totalRows: matrix.length - 1,
      validRecords: [],
      duplicateRows: [],
      errors: [
        {
          rowNumber: 1,
          field: "headers",
          value: headers.join(","),
          reason: "Required headers missing: employee_code, full_name (or Employee ID, Name)",
        },
      ],
    };
  }

  const existingCodes = new Set(existingEmployees.map((e) => e.employeeCode.trim().toUpperCase()));
  const seenInBatch = new Set<string>();
  const validRecords: EmployeeMasterRecord[] = [];
  const duplicateRows: Array<{ rowNumber: number; key: string; reason: string }> = [];
  const errors: BulkImportRowError[] = [];
  const now = new Date().toISOString();

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i] ?? [];
    const rowNum = i + 1;
    const code = (row[idxCode] ?? "").trim().toUpperCase();
    const fullName = (row[idxName] ?? "").trim();
    const department = idxDept >= 0 ? (row[idxDept] ?? "").trim() : "";
    const designation = idxDesig >= 0 ? (row[idxDesig] ?? "").trim() : "";
    const email = idxEmail >= 0 ? (row[idxEmail] ?? "").trim() : "";
    const phone = idxPhone >= 0 ? (row[idxPhone] ?? "").replace(/[^\d+]/g, "") : "";

    if (!code) {
      errors.push({
        rowNumber: rowNum,
        field: "employee_code",
        value: code,
        reason: "Employee code is required",
      });
      continue;
    }
    if (fullName.length < 2) {
      errors.push({
        rowNumber: rowNum,
        field: "full_name",
        value: fullName,
        reason: "Full name must be at least 2 characters",
      });
      continue;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({
        rowNumber: rowNum,
        field: "email",
        value: email,
        reason: "Invalid email format",
      });
      continue;
    }
    if (existingCodes.has(code) || seenInBatch.has(code)) {
      duplicateRows.push({
        rowNumber: rowNum,
        key: code,
        reason: existingCodes.has(code)
          ? "Already exists in employee master"
          : "Duplicate row in CSV",
      });
      continue;
    }

    seenInBatch.add(code);
    validRecords.push({
      id: `EMP-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      organizationId,
      locationId: defaultLocationId,
      companyId: null,
      employeeCode: code,
      fullName,
      department: department || "Operations",
      designation,
      ...(row[idxManager]?.trim() ? { managerCode: row[idxManager].trim().toUpperCase() } : {}),
      email,
      phone,
      canApproveVisitors: true,
      status: "ACTIVE",
      createdAt: now,
      updatedAt: now,
    });
  }

  return { totalRows: matrix.length - 1, validRecords, duplicateRows, errors };
}

export interface BulkVehicleImportItem {
  registrationNumber: string;
  normalizedPlate: string;
  vehicleClass: EnterpriseVehicleClass;
  vehicleType: VehicleType;
  vehicleColor: VehicleColor;
  make: string;
  model: string;
  ownerName: string;
  contactNumber: string;
  departmentOrFlat: string;
  registrationSource: RegistrationSource;
}

const VALID_COLORS: ReadonlySet<string> = new Set([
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
]);

/**
 * Bulk Vehicle CSV Import with Indian plate normalization, 11-class validation,
 * duplicate detection, and row-level error report.
 * Expected headers: plate_number, vehicle_class, vehicle_type, vehicle_color, make, model, owner_name, contact, department
 */
export function parseBulkVehicleImport(
  csvText: string,
  existingVehicles: VehicleRecord[],
): BulkImportResult<BulkVehicleImportItem> {
  const matrix = parseCsvText(csvText);
  if (matrix.length < 2) {
    return {
      totalRows: 0,
      validRecords: [],
      duplicateRows: [],
      errors: [
        {
          rowNumber: 1,
          field: "file",
          value: "",
          reason: "CSV requires header + at least 1 data row",
        },
      ],
    };
  }

  const headers = (matrix[0] ?? []).map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const col = (name: string) => headers.indexOf(name);
  const idxPlate = col("plate_number") >= 0 ? col("plate_number") : col("registration_number");
  const idxClass = col("vehicle_class") >= 0 ? col("vehicle_class") : col("category");
  const idxType = col("vehicle_type");
  const idxColor = col("vehicle_color");
  const idxMake = col("make");
  const idxModel = col("model");
  const idxOwner = col("owner_name");
  const idxContact = col("contact") >= 0 ? col("contact") : col("phone");
  const idxDept = col("department");

  if (idxPlate < 0 || idxOwner < 0) {
    return {
      totalRows: matrix.length - 1,
      validRecords: [],
      duplicateRows: [],
      errors: [
        {
          rowNumber: 1,
          field: "headers",
          value: headers.join(","),
          reason: "Required headers missing: plate_number, owner_name",
        },
      ],
    };
  }

  const existingPlates = new Set(
    existingVehicles.map((v) => compactPlateKey(v.normalizedPlate || v.registrationNumber)),
  );
  const seenInBatch = new Set<string>();
  const validRecords: BulkVehicleImportItem[] = [];
  const duplicateRows: Array<{ rowNumber: number; key: string; reason: string }> = [];
  const errors: BulkImportRowError[] = [];

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i] ?? [];
    const rowNum = i + 1;
    const rawPlate = (row[idxPlate] ?? "").trim();
    const ownerName = (row[idxOwner] ?? "").trim();
    if (!rawPlate) {
      errors.push({
        rowNumber: rowNum,
        field: "plate_number",
        value: rawPlate,
        reason: "Plate number is required",
      });
      continue;
    }
    const norm = normalizeIndianPlateNumber(rawPlate);
    const key = compactPlateKey(norm.normalizedPlate);
    if (key.length < 6) {
      errors.push({
        rowNumber: rowNum,
        field: "plate_number",
        value: rawPlate,
        reason: "Plate number format is invalid",
      });
      continue;
    }
    if (ownerName.length < 2) {
      errors.push({
        rowNumber: rowNum,
        field: "owner_name",
        value: ownerName,
        reason: "Owner/company name is required",
      });
      continue;
    }
    if (existingPlates.has(key) || seenInBatch.has(key)) {
      duplicateRows.push({
        rowNumber: rowNum,
        key: norm.normalizedPlate,
        reason: existingPlates.has(key)
          ? "Vehicle already registered"
          : "Duplicate plate inside CSV",
      });
      continue;
    }

    const rawColor = idxColor >= 0 ? (row[idxColor] ?? "").trim() : "Unknown";
    const colorCap = rawColor
      ? rawColor.charAt(0).toUpperCase() + rawColor.slice(1).toLowerCase()
      : "Unknown";
    const vehicleColor = (VALID_COLORS.has(colorCap) ? colorCap : "Unknown") as VehicleColor;
    const vehicleType = normalizeVehicleType(idxType >= 0 ? row[idxType] : "Car");
    const vehicleClass = toEnterpriseVehicleClass(
      idxClass >= 0 ? (row[idxClass] ?? "Employee") : "Employee",
    );

    seenInBatch.add(key);
    validRecords.push({
      registrationNumber: norm.normalizedPlate,
      normalizedPlate: norm.normalizedPlate,
      vehicleClass,
      vehicleType,
      vehicleColor,
      make: idxMake >= 0 ? (row[idxMake] ?? "").trim() : "",
      model: idxModel >= 0 ? (row[idxModel] ?? "").trim() : "",
      ownerName,
      contactNumber: idxContact >= 0 ? (row[idxContact] ?? "").trim() : "",
      departmentOrFlat: idxDept >= 0 ? (row[idxDept] ?? "").trim() : "General",
      registrationSource: "company_master",
    });
  }

  return { totalRows: matrix.length - 1, validRecords, duplicateRows, errors };
}

/**
 * Generates downloadable CSV error report for failed bulk imports.
 */
export function buildBulkImportErrorCsv(result: BulkImportResult<unknown>): string {
  const lines = ["Row,Type,Field/Key,Reason"];
  for (const d of result.duplicateRows) {
    lines.push(
      `${d.rowNumber},DUPLICATE,"${d.key.replace(/"/g, '""')}","${d.reason.replace(/"/g, '""')}"`,
    );
  }
  for (const e of result.errors) {
    lines.push(
      `${e.rowNumber},ERROR,"${e.field}: ${e.value.replace(/"/g, '""')}","${e.reason.replace(/"/g, '""')}"`,
    );
  }
  return lines.join("\n");
}

/**
 * Authorized External Vehicle Registration Verification Adapter.
 * Calls the server-side `/api/verify-vehicle` endpoint only — NEVER assumes
 * a public government database or embeds provider keys in the browser.
 */
export async function requestExternalVehicleVerification(
  plateNumber: string,
): Promise<ExternalVehicleVerificationResponse> {
  const normalized = normalizeIndianPlateNumber(plateNumber).normalizedPlate;
  try {
    const res = await fetch("/api/verify-vehicle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plate: normalized }),
    });
    if (!res.ok) {
      return {
        status: "not_configured",
        provider: "none",
        plate: normalized,
        checkedAt: new Date().toISOString(),
        message:
          "No licensed external vehicle registration verification API is configured on the server. Manual document verification remains active.",
      };
    }
    return (await res.json()) as ExternalVehicleVerificationResponse;
  } catch {
    return {
      status: "not_configured",
      provider: "none",
      plate: normalized,
      checkedAt: new Date().toISOString(),
      message:
        "External vehicle verification endpoint unreachable or not configured. Do not assume public government DB availability.",
    };
  }
}
