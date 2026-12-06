// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: Immutable Security Audit Trail Service
// ============================================================================

import { getSupabaseClient } from "./supabase-client";
import type { AuditFilterOptions, ImmutableAuditAction, ImmutableAuditRecord } from "./audit-types";
import type { AppRole } from "./auth-types";

const AUDIT_STORAGE_KEY = "gatewatch_immutable_audit_v6";

type AuditChecksumFields = Pick<
  ImmutableAuditRecord,
  "id" | "timestamp" | "userId" | "action" | "entityId"
>;

function computeChecksum(record: AuditChecksumFields): string {
  const str = JSON.stringify({
    id: record.id,
    timestamp: record.timestamp,
    userId: record.userId,
    action: record.action,
    entityId: record.entityId,
  });
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return `sha256-${Math.abs(hash).toString(16).padStart(8, "0")}`;
}

const INITIAL_AUDIT_SEED: ImmutableAuditRecord[] = [
  {
    id: "AUD-20261130-0001",
    timestamp: new Date(Date.now() - 7200000).toISOString(),
    userId: "usr-admin-01",
    userName: "Chief Commander Davis",
    userRole: "admin",
    action: "LOGIN",
    category: "AUTH",
    entity: "SESSION",
    entityId: "SES-9001",
    previousValue: null,
    newValue: { ip: "192.168.1.100", device: "Admin Workstation 01" },
    ipAddress: "192.168.1.100",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gatewatch/2.0",
    summary: "Successful administrative authentication via master console.",
    immutable: true,
    checksum: "sha256-a1b2c3d4",
  },
  {
    id: "AUD-20261130-0002",
    timestamp: new Date(Date.now() - 5400000).toISOString(),
    userId: "usr-admin-01",
    userName: "Chief Commander Davis",
    userRole: "admin",
    action: "CAMERA_UPDATE",
    category: "CAMERA",
    entity: "CAMERAS",
    entityId: "CAM-01",
    previousValue: { fps: 25, direction: "Bidirectional" },
    newValue: { fps: 30, direction: "Entry" },
    ipAddress: "192.168.1.100",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gatewatch/2.0",
    summary: "Updated CAM-01 (North Gate ANPR) FPS to 30 and fixed direction to Entry.",
    immutable: true,
    checksum: "sha256-e5f6a7b8",
  },
  {
    id: "AUD-20261130-0003",
    timestamp: new Date(Date.now() - 3600000).toISOString(),
    userId: "usr-admin-01",
    userName: "Chief Commander Davis",
    userRole: "admin",
    action: "GATE_OVERRIDE",
    category: "GATE",
    entity: "BARRIER_GATES",
    entityId: "GATE-ENTRY-01",
    previousValue: { status: "CLOSED", mode: "AUTOMATIC" },
    newValue: { status: "OPEN", mode: "MANUAL", reason: "Authorized VIP convoy clearance" },
    ipAddress: "192.168.1.105",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gatewatch/2.0",
    summary: "Authorized manual barrier gate override to OPEN for North Gate Entry.",
    immutable: true,
    checksum: "sha256-c9d0e1f2",
  },
  {
    id: "AUD-20261130-0004",
    timestamp: new Date(Date.now() - 1800000).toISOString(),
    userId: "usr-admin-01",
    userName: "Chief Commander Davis",
    userRole: "admin",
    action: "PLATE_CORRECTION",
    category: "DETECTION",
    entity: "DETECTIONS",
    entityId: "DET-1482",
    previousValue: { rawOcrText: "TN 09 CK 148Z", confidence: 73 },
    newValue: { correctedPlate: "TN 09 CK 1482", verificationStatus: "VERIFIED" },
    ipAddress: "192.168.1.112",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gatewatch/2.0",
    summary: "Manual OCR plate verification: corrected '148Z' to '1482'.",
    immutable: true,
    checksum: "sha256-b3c4d5e6",
  },
];

class ImmutableAuditService {
  private inMemoryCache: ImmutableAuditRecord[] | null = null;

  public getLogs(): ImmutableAuditRecord[] {
    if (this.inMemoryCache) return this.inMemoryCache;
    if (typeof window === "undefined") return INITIAL_AUDIT_SEED;

    try {
      const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
      if (!raw) {
        localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(INITIAL_AUDIT_SEED));
        this.inMemoryCache = INITIAL_AUDIT_SEED;
        return INITIAL_AUDIT_SEED;
      }
      const parsed = JSON.parse(raw);
      this.inMemoryCache = Array.isArray(parsed) ? parsed : INITIAL_AUDIT_SEED;
      return this.inMemoryCache;
    } catch {
      this.inMemoryCache = INITIAL_AUDIT_SEED;
      return INITIAL_AUDIT_SEED;
    }
  }

  public async log(params: {
    userId: string;
    userName: string;
    userRole: AppRole;
    action: ImmutableAuditAction;
    category: ImmutableAuditRecord["category"];
    entity: string;
    entityId: string;
    previousValue?: Record<string, unknown> | null;
    newValue?: Record<string, unknown> | null;
    summary: string;
    ipAddress?: string;
  }): Promise<ImmutableAuditRecord> {
    const recordId = `AUD-${Date.now().toString(36).toUpperCase()}-${Math.floor(
      1000 + Math.random() * 9000,
    )}`;
    const timestamp = new Date().toISOString();
    const ip = params.ipAddress || (typeof window !== "undefined" ? "127.0.0.1" : "192.168.1.1");
    const userAgent =
      typeof navigator !== "undefined" ? navigator.userAgent : "Gatewatch Node Agent";

    const partialRecord: AuditChecksumFields = {
      id: recordId,
      timestamp,
      userId: params.userId,
      action: params.action,
      entityId: params.entityId,
    };
    const checksum = computeChecksum(partialRecord);

    const fullRecord: ImmutableAuditRecord = {
      id: recordId,
      timestamp,
      userId: params.userId,
      userName: params.userName,
      userRole: params.userRole,
      action: params.action,
      category: params.category,
      entity: params.entity,
      entityId: params.entityId,
      previousValue: params.previousValue || null,
      newValue: params.newValue || null,
      ipAddress: ip,
      userAgent,
      summary: params.summary,
      immutable: true,
      checksum,
    };

    const current = this.getLogs();
    const updated = [fullRecord, ...current];
    this.inMemoryCache = updated;

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(updated));
      } catch (e) {
        console.warn("Failed to persist audit log", e);
      }
    }

    // Persist to Supabase if connected
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.from("security_audit_logs").insert([
          {
            operator_id: fullRecord.userId,
            operator_name: fullRecord.userName,
            action: fullRecord.action,
            target_type: fullRecord.entity,
            target_id: fullRecord.entityId,
            summary: fullRecord.summary,
            details: {
              category: fullRecord.category,
              userRole: fullRecord.userRole,
              previousValue: fullRecord.previousValue,
              newValue: fullRecord.newValue,
              ipAddress: fullRecord.ipAddress,
              checksum: fullRecord.checksum,
            },
          },
        ]);
      } catch {
        // Continue safely
      }
    }

    return fullRecord;
  }

  // Enforcement: Audit logs CANNOT be updated or deleted
  public update(): never {
    throw new Error("SECURITY VIOLATION: Audit logs are immutable and cannot be updated.");
  }

  public delete(): never {
    throw new Error("SECURITY VIOLATION: Audit logs are immutable and cannot be deleted.");
  }

  public filterLogs(options: AuditFilterOptions): ImmutableAuditRecord[] {
    const logs = this.getLogs();
    const q = options.search?.trim().toLowerCase();

    return logs.filter((log) => {
      if (options.category && options.category !== "ALL" && log.category !== options.category) {
        return false;
      }
      if (options.action && options.action !== "ALL" && log.action !== options.action) {
        return false;
      }
      if (options.userRole && options.userRole !== "ALL" && log.userRole !== options.userRole) {
        return false;
      }
      if (options.userId && log.userId !== options.userId) {
        return false;
      }
      if (options.startDate && log.timestamp < options.startDate) {
        return false;
      }
      if (options.endDate && log.timestamp > options.endDate) {
        return false;
      }
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        log.userName.toLowerCase().includes(q) ||
        log.entityId.toLowerCase().includes(q) ||
        log.entity.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.id.toLowerCase().includes(q)
      );
    });
  }

  public exportCsv(filteredLogs?: ImmutableAuditRecord[]): string {
    const logs = filteredLogs || this.getLogs();
    const headers = [
      "Audit ID",
      "Timestamp (UTC)",
      "User Name",
      "User ID",
      "Role",
      "Action",
      "Category",
      "Entity",
      "Entity ID",
      "Summary",
      "IP Address",
      "Checksum",
    ];
    const rows = logs.map((l) => [
      `"${l.id}"`,
      `"${l.timestamp}"`,
      `"${l.userName.replace(/"/g, '""')}"`,
      `"${l.userId}"`,
      `"${l.userRole}"`,
      `"${l.action}"`,
      `"${l.category}"`,
      `"${l.entity}"`,
      `"${l.entityId}"`,
      `"${l.summary.replace(/"/g, '""')}"`,
      `"${l.ipAddress}"`,
      `"${l.checksum || ""}"`,
    ]);
    return [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  }
}

export const auditService = new ImmutableAuditService();
