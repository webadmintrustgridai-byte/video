// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: Immutable Security Audit Trail & Tamper-Evident Types
// ============================================================================

import type { AppRole } from "./auth-types";

export type AuditActionCategory =
  | "AUTH"
  | "CAMERA"
  | "VEHICLE"
  | "DETECTION"
  | "BLACKLIST"
  | "ALERT"
  | "GATE"
  | "USER"
  | "SETTINGS"
  | "SECURITY";

export type ImmutableAuditAction =
  | "LOGIN"
  | "LOGOUT"
  | "CAMERA_CREATE"
  | "CAMERA_UPDATE"
  | "CAMERA_DELETE"
  | "CAMERA_TOGGLE"
  | "VEHICLE_CREATE"
  | "VEHICLE_UPDATE"
  | "VEHICLE_DELETE"
  | "PLATE_CORRECTION"
  | "BLACKLIST_ADD"
  | "BLACKLIST_REMOVE"
  | "ALERT_ACKNOWLEDGE"
  | "ALERT_RESOLVE"
  | "GATE_OVERRIDE"
  | "USER_CREATE"
  | "USER_UPDATE"
  | "USER_PERMISSION_CHANGE"
  | "USER_STATUS_CHANGE"
  | "SETTINGS_UPDATE"
  | "REPORT_EXPORT"
  | "DATA_EXPORT"
  | "SHIFT_HANDOVER"
  | "EMERGENCY_ESCALATION"
  | "VISIT_APPROVAL"
  | "AREA_ACCESS"
  | "PERMIT_CHANGE"
  | "EQUIPMENT_CHANGE"
  | "SECURITY_CHECK";

export interface ImmutableAuditRecord {
  id: string; // e.g. "AUD-20261130-9481"
  timestamp: string; // ISO 8601
  userId: string;
  userName: string;
  userRole: AppRole;
  action: ImmutableAuditAction;
  category: AuditActionCategory;
  entity: string;
  entityId: string;
  previousValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  ipAddress: string;
  userAgent: string;
  summary: string;
  immutable: true;
  checksum?: string;
}

export interface AuditFilterOptions {
  search?: string;
  category?: string;
  action?: string;
  userRole?: string;
  userId?: string;
  startDate?: string;
  endDate?: string;
}
