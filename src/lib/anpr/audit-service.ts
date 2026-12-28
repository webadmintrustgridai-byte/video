// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: Immutable Security Audit Trail Service
// ============================================================================

import { writeAudit } from "./audit-db";
import { getSupabaseClient } from "./supabase-client";
import type { AuditFilterOptions, ImmutableAuditAction, ImmutableAuditRecord } from "./audit-types";
import type { AppRole } from "./auth-types";

const AUDIT_STORAGE_KEY = "gatewatch_immutable_audit_v6";

type AuditChecksumFields = Pick<
  ImmutableAuditRecord,
  "id" | "timestamp" | "userId" | "action" | "entityId" | "summary"
> & { previousHash?: string | undefined };

/**
 * Computes a real SHA-256 hex digest using Web Crypto API (or pure-JS SHA-256
 * fallback when running in restricted environments without crypto.subtle).
 */
async function computeSha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  if (typeof globalThis.crypto?.subtle?.digest === "function") {
    const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  // Pure-JS FIPS 180-4 SHA-256 fallback (no fake 32-bit hash)
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const w15 = W[i - 15] ?? 0;
      const w2 = W[i - 2] ?? 0;
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      W[i] = ((W[i - 16] ?? 0) + s0 + (W[i - 7] ?? 0) + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + (K[i] ?? 0) + (W[i] ?? 0)) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    H[0] = ((H[0] ?? 0) + a) >>> 0;
    H[1] = ((H[1] ?? 0) + b) >>> 0;
    H[2] = ((H[2] ?? 0) + c) >>> 0;
    H[3] = ((H[3] ?? 0) + d) >>> 0;
    H[4] = ((H[4] ?? 0) + e) >>> 0;
    H[5] = ((H[5] ?? 0) + f) >>> 0;
    H[6] = ((H[6] ?? 0) + g) >>> 0;
    H[7] = ((H[7] ?? 0) + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, "0")).join("");
}

async function computeChecksum(record: AuditChecksumFields): Promise<string> {
  const canonical = JSON.stringify({
    previousHash: record.previousHash ?? "GENESIS",
    id: record.id,
    timestamp: record.timestamp,
    userId: record.userId,
    action: record.action,
    entityId: record.entityId,
    summary: record.summary,
  });
  const hex = await computeSha256Hex(canonical);
  return `sha256-${hex}`;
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
    // The shared log is read by the registry; nothing is made up here.
    if (getSupabaseClient()) return [];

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

    const current = this.getLogs();
    const previousHash = current[0]?.checksum ?? "GENESIS";

    const partialRecord: AuditChecksumFields = {
      id: recordId,
      timestamp,
      userId: params.userId,
      action: params.action,
      entityId: params.entityId,
      summary: params.summary,
      previousHash,
    };
    const checksum = await computeChecksum(partialRecord);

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

    if (getSupabaseClient()) {
      await writeAudit({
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
        },
      });
      return fullRecord;
    }

    const updated = [fullRecord, ...current];
    this.inMemoryCache = updated;

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(updated));
      } catch (e) {
        console.warn("Failed to persist audit log", e);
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
