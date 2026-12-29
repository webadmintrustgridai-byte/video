// ============================================================================
// Enterprise Security Intelligence Platform — Phase 2
// Centralized Master Data, Unified Identity & Vehicle Association Types
// ============================================================================

import type { VehicleColor, VehicleType } from "./anpr-types";

/**
 * Full 11-class enterprise vehicle taxonomy (Section 5).
 */
export type EnterpriseVehicleClass =
  | "Employee"
  | "Company-owned"
  | "Visitor"
  | "Contractor"
  | "Vendor"
  | "Delivery"
  | "Commercial"
  | "Emergency"
  | "Temporary"
  | "Unregistered"
  | "Watchlisted";

export const ALL_ENTERPRISE_VEHICLE_CLASSES: readonly EnterpriseVehicleClass[] = [
  "Employee",
  "Company-owned",
  "Visitor",
  "Contractor",
  "Vendor",
  "Delivery",
  "Commercial",
  "Emergency",
  "Temporary",
  "Unregistered",
  "Watchlisted",
] as const;

export type RegistrationSource =
  | "company_master"
  | "employee_master"
  | "visitor_app"
  | "contractor_master"
  | "tenant_master"
  | "fleet_master"
  | "temporary_reg"
  | "external_integration"
  | "manual_gate"
  | "anpr_auto";

export type VehicleVerificationStatus =
  "unverified" | "pending" | "verified_internal" | "verified_external" | "mismatch_flagged";

export type SubjectType = "employee" | "visitor" | "contractor" | "company" | "tenant";

export type AssociationRole =
  "owner" | "primary_driver" | "authorized_driver" | "fleet_custodian" | "temporary_user";

/** Something marked on a floor plan. Its place is a percentage, so it fits any screen. */
export interface PlanMark {
  id: string;
  kind: "gate" | "area" | "camera" | "parking" | "device";
  name: string;
  x: number;
  y: number;
}

/** A floor plan or site map someone uploaded. */
export interface SitePlan {
  id: string;
  facilityId: string;
  name: string;
  building: string;
  floor: string;
  picture: string;
  marks: PlanMark[];
  addedAt: string;
}

export interface OrganizationRecord {
  id: string;
  slug: string;
  name: string;
  /** Set in the Setup part of the Integration app. */
  industry?: string;
  plans?: SitePlan[];
  /** How many people work here, as the company says. */
  headcount?: number;
  status: "ACTIVE" | "SUSPENDED" | "ARCHIVED";
  timezone: string;
  retentionDaysDetections: number;
  retentionDaysVisitors: number;
  retentionDaysAudit: number;
  operatingHours: {
    weekdayStart: string; // e.g. "06:00"
    weekdayEnd: string; // e.g. "22:00"
    weekendStart: string;
    weekendEnd: string;
    allow24x7?: boolean;
  };
  holidayCalendar: Array<{ date: string; name: string }>;
  /** The first is the main contact. The others handle security. */
  securityContacts: Array<{
    name: string;
    role: string;
    phone: string;
    email: string;
    /** The location they look after. Empty: every location. */
    facilityId?: string;
  }>;
  emergencyContacts: Array<{ name: string; service: string; phone: string }>;
  escalationMatrix: Array<{
    level: number;
    role: string;
    contactName: string;
    phone: string;
    email: string;
    escalateAfterMinutes: number;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyMasterRecord {
  id: string;
  organizationId: string;
  name: string;
  companyType:
    "client" | "tenant" | "contractor" | "vendor" | "delivery_partner" | "emergency_service";
  registrationCode: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  authorizedLocationIds: string[];
  status: "ACTIVE" | "SUSPENDED" | "INACTIVE";
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeMasterRecord {
  id: string;
  organizationId: string;
  locationId: string;
  companyId: string | null;
  employeeCode: string;
  fullName: string;
  department: string;
  designation: string;
  /** The employee ID of their manager. */
  managerCode?: string;
  email: string;
  phone: string;
  canApproveVisitors: boolean;
  status: "ACTIVE" | "ON_LEAVE" | "OFFBOARDED";
  createdAt: string;
  updatedAt: string;
}

export interface ContractorVendorRecord {
  id: string;
  organizationId: string;
  locationId: string;
  companyId: string | null;
  companyName: string;
  contractorType: "contractor" | "vendor" | "delivery" | "tenant_staff";
  fullName: string;
  phone: string;
  email: string;
  licenceLast4: string;
  licenceValidUntil: string;
  validFrom: string;
  validUntil: string;
  status: "PENDING" | "ACTIVE" | "EXPIRED" | "REVOKED";
  createdAt: string;
  updatedAt: string;
}

/**
 * Many-to-many association between a vehicle and an authorized person/company
 * with validity dates and preserved historical changes (never overwritten).
 */
export interface VehicleAssociationRecord {
  id: string;
  organizationId: string;
  vehicleId: string;
  normalizedPlate: string;
  subjectType: SubjectType;
  subjectId: string;
  subjectName: string;
  associationRole: AssociationRole;
  validFrom: string;
  validUntil: string | null;
  isActive: boolean;
  revokedAt: string | null;
  revokedBy: string | null;
  changeReason: string;
  source: RegistrationSource;
  createdAt: string;
}

/**
 * Location/gate/schedule-level access permission for a vehicle.
 */
export interface VehicleAccessPermission {
  id: string;
  organizationId: string;
  vehicleId: string;
  normalizedPlate: string;
  locationId: string;
  allowedGateIds: string[]; // Empty array = all gates at location
  allowedDays: number[]; // 1=Mon..7=Sun
  allowedStartTime: string | null; // "06:00"
  allowedEndTime: string | null; // "22:00"
  expectedScheduleDays?: number[]; // Approved expected presence days (1=Mon..7=Sun)
  validFrom: string;
  validUntil: string | null;
  status: "ACTIVE" | "SUSPENDED" | "EXPIRED" | "REVOKED";
  createdAt: string;
  updatedAt: string;
}

export interface EnterpriseVehicleMeta {
  vehicleId: string;
  normalizedPlate: string;
  organizationId: string;
  vehicleClass: EnterpriseVehicleClass;
  make: string;
  model: string;
  registrationSource: RegistrationSource;
  verificationStatus: VehicleVerificationStatus;
  externalVerificationRef: string | null;
  externalVerifiedAt: string | null;
  authorizedLocationIds: string[];
  accessValidFrom: string | null;
  accessValidUntil: string | null;
  vehicleType: VehicleType;
  vehicleColor: VehicleColor;
}

export interface BulkImportRowError {
  rowNumber: number;
  field: string;
  value: string;
  reason: string;
}

export interface BulkImportResult<T> {
  totalRows: number;
  validRecords: T[];
  duplicateRows: Array<{ rowNumber: number; key: string; reason: string }>;
  errors: BulkImportRowError[];
}

export interface ExternalVehicleVerificationResponse {
  status: "verified" | "mismatch" | "not_found" | "not_configured" | "error";
  provider: string;
  plate: string;
  checkedAt: string;
  message: string;
  officialVehicleType?: string;
  officialColor?: string;
  officialMakeModel?: string;
  registrationActive?: boolean;
}
