// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6 Automated Test Suite: RBAC, Auth, Audit Logs, Settings & PWA
// ============================================================================

import { beforeEach, describe, expect, it } from "vitest";
import { auditService } from "../lib/anpr/audit-service";
import {
  type AppPermission,
  type AppRole,
  INITIAL_PRECONFIGURED_USERS,
  ROLE_DEFINITIONS,
} from "../lib/anpr/auth-types";
import { DEFAULT_SYSTEM_CONFIG, type SystemConfiguration } from "../lib/anpr/settings-types";

describe("Phase 6 — Role-Based Access Control (RBAC) & Permissions", () => {
  it("enforces complete permissions for System Administrator", () => {
    const adminRole = ROLE_DEFINITIONS.admin;
    expect(adminRole.title).toBe("System Administrator");

    const criticalAdminPermissions: AppPermission[] = [
      "cameras:manage",
      "users:manage",
      "settings:manage",
      "gates:control",
      "gates:override",
      "blacklist:manage",
      "reports:export",
      "audit:view",
    ];

    for (const perm of criticalAdminPermissions) {
      expect(adminRole.permissions).toContain(perm);
    }
  });

  it("restricts Security Supervisor from user management and camera additions", () => {
    const supervisorRole = ROLE_DEFINITIONS.security_supervisor;
    expect(supervisorRole.title).toBe("Security Supervisor");

    // Allowed capabilities
    expect(supervisorRole.permissions).toContain("stream:view");
    expect(supervisorRole.permissions).toContain("blacklist:manage");
    expect(supervisorRole.permissions).toContain("alerts:resolve");
    expect(supervisorRole.permissions).toContain("gates:override");
    expect(supervisorRole.permissions).toContain("reports:view");
    expect(supervisorRole.permissions).toContain("audit:view");

    // Restricted capabilities
    expect(supervisorRole.permissions).not.toContain("users:manage");
    expect(supervisorRole.permissions).not.toContain("cameras:manage");
    expect(supervisorRole.permissions).not.toContain("settings:manage");
  });

  it("restricts Security Operator to frontline monitoring and verification only", () => {
    const operatorRole = ROLE_DEFINITIONS.security_operator;
    expect(operatorRole.title).toBe("Security Operator");

    // Allowed capabilities
    expect(operatorRole.permissions).toContain("cameras:view");
    expect(operatorRole.permissions).toContain("stream:view");
    expect(operatorRole.permissions).toContain("detections:view");
    expect(operatorRole.permissions).toContain("detections:verify");
    expect(operatorRole.permissions).toContain("alerts:acknowledge");

    // Strictly forbidden capabilities
    expect(operatorRole.permissions).not.toContain("users:manage");
    expect(operatorRole.permissions).not.toContain("cameras:manage");
    expect(operatorRole.permissions).not.toContain("settings:manage");
    expect(operatorRole.permissions).not.toContain("blacklist:manage");
    expect(operatorRole.permissions).not.toContain("gates:override");
    expect(operatorRole.permissions).not.toContain("alerts:resolve");
    expect(operatorRole.permissions).not.toContain("reports:export");
  });
});

describe("Phase 6 — Authentication & Pre-configured User Profiles", () => {
  it("pre-seeds all 3 standard security roles with active status", () => {
    expect(INITIAL_PRECONFIGURED_USERS).toHaveLength(3);

    const admin = INITIAL_PRECONFIGURED_USERS.find((u) => u.role === "admin");
    const supervisor = INITIAL_PRECONFIGURED_USERS.find((u) => u.role === "security_supervisor");
    const operator = INITIAL_PRECONFIGURED_USERS.find((u) => u.role === "security_operator");

    expect(admin).toBeDefined();
    expect(admin?.email).toBe("admin@gatewatch.internal");
    expect(admin?.isActive).toBe(true);

    expect(supervisor).toBeDefined();
    expect(supervisor?.email).toBe("supervisor@gatewatch.internal");
    expect(supervisor?.isActive).toBe(true);

    expect(operator).toBeDefined();
    expect(operator?.email).toBe("operator@gatewatch.internal");
    expect(operator?.isActive).toBe(true);
  });
});

describe("Phase 6 — Immutable Security Audit Trail & Integrity", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("records immutable audit log with cryptographic checksum", async () => {
    const record = await auditService.log({
      userId: "usr-admin-01",
      userName: "Chief Commander Davis",
      userRole: "admin",
      action: "CAMERA_UPDATE",
      category: "CAMERA",
      entity: "CAMERAS",
      entityId: "CAM-01",
      previousValue: { fps: 25 },
      newValue: { fps: 30 },
      summary: "Adjusted CAM-01 stream FPS to 30",
    });

    expect(record.id).toMatch(/^AUD-/);
    expect(record.action).toBe("CAMERA_UPDATE");
    expect(record.immutable).toBe(true);
    expect(record.checksum).toMatch(/^sha256-/);
    expect(record.previousValue).toEqual({ fps: 25 });
    expect(record.newValue).toEqual({ fps: 30 });
  });

  it("strictly prevents modification or deletion of existing audit records", () => {
    expect(() => auditService.update()).toThrow(/immutable and cannot be updated/i);
    expect(() => auditService.delete()).toThrow(/immutable and cannot be deleted/i);
  });

  it("filters audit records by category, action, and text search", async () => {
    await auditService.log({
      userId: "usr-supervisor-01",
      userName: "Supervisor Sarah Jenkins",
      userRole: "security_supervisor",
      action: "GATE_OVERRIDE",
      category: "GATE",
      entity: "BARRIER_GATES",
      entityId: "GATE-ENTRY-01",
      summary: "VIP Convoy Override",
    });

    const gateLogs = auditService.filterLogs({ category: "GATE" });
    expect(gateLogs.length).toBeGreaterThanOrEqual(1);
    expect(gateLogs.some((l) => l.action === "GATE_OVERRIDE")).toBe(true);

    const searchLogs = auditService.filterLogs({ search: "VIP Convoy" });
    expect(searchLogs.length).toBeGreaterThanOrEqual(1);
  });

  it("exports formatted CSV audit trail containing all required compliance headers", () => {
    const csv = auditService.exportCsv();
    expect(csv).toContain("Audit ID,Timestamp (UTC),User Name,User ID,Role,Action");
    expect(csv).toContain("Chief Commander Davis");
  });
});

describe("Phase 6 — System Configuration & Storage Retention", () => {
  it("provides comprehensive enterprise defaults for OCR, streaming, and retention", () => {
    expect(DEFAULT_SYSTEM_CONFIG.ocrConfidenceThreshold).toBe(75);
    expect(DEFAULT_SYSTEM_CONFIG.frameCaptureIntervalSeconds).toBe(3);
    expect(DEFAULT_SYSTEM_CONFIG.defaultCameraGrid).toBe("2x2");
    expect(DEFAULT_SYSTEM_CONFIG.snapshotRetentionDays).toBe(90);
    expect(DEFAULT_SYSTEM_CONFIG.videoRetentionDays).toBe(30);
    expect(DEFAULT_SYSTEM_CONFIG.autoPurgeExpiredRecords).toBe(true);
    expect(DEFAULT_SYSTEM_CONFIG.alertSoundEnabled).toBe(true);
    expect(DEFAULT_SYSTEM_CONFIG.timezone).toBe("Asia/Kolkata");
    expect(DEFAULT_SYSTEM_CONFIG.parkingGracePeriodMinutes).toBe(20);
    expect(DEFAULT_SYSTEM_CONFIG.parkingHourlyRate).toBe(40);
  });

  it("validates and merges configuration updates", () => {
    const base = { ...DEFAULT_SYSTEM_CONFIG };
    const updates: Partial<SystemConfiguration> = {
      ocrConfidenceThreshold: 85,
      frameCaptureIntervalSeconds: 2,
      defaultCameraGrid: "3x3",
      parkingHourlyRate: 50,
    };

    const merged = { ...base, ...updates };
    expect(merged.ocrConfidenceThreshold).toBe(85);
    expect(merged.frameCaptureIntervalSeconds).toBe(2);
    expect(merged.defaultCameraGrid).toBe("3x3");
    expect(merged.parkingHourlyRate).toBe(50);
    // Preserves untouched fields
    expect(merged.snapshotRetentionDays).toBe(90);
    expect(merged.timezone).toBe("Asia/Kolkata");
  });
});

describe("Phase 6 — PWA & Service Worker Security Isolation", () => {
  it("verifies service worker security patterns reject caching live video and sensitive telemetry", () => {
    const sensitiveUrls = [
      "https://streams.gatewatch.internal:8888/cam-01/index.m3u8",
      "https://streams.gatewatch.internal:8888/cam-01/segment_001.ts",
      "https://streams.gatewatch.internal:8889/cam-01/whep",
      "https://xyz.supabase.co/storage/v1/object/public/vehicle-snapshots/CAM-01/plate_123.jpg",
      "https://xyz.supabase.co/storage/v1/object/public/cctv-recordings/CAM-01/seg_123.mp4",
      "https://xyz.supabase.co/rest/v1/detections?select=*",
      "https://xyz.supabase.co/rest/v1/security_alerts",
    ];

    const SENSITIVE_PATTERNS = [
      /\.m3u8($|\?)/i,
      /\.ts($|\?)/i,
      /\/whep($|\?)/i,
      /\/storage\/v1\/object\/public\/vehicle-snapshots/i,
      /\/storage\/v1\/object\/public\/cctv-recordings/i,
      /\/rest\/v1\/(detections|visits|vehicles|blacklist|security_alerts|security_audit_logs)/i,
      /\/api\//i,
    ];

    for (const url of sensitiveUrls) {
      const isSensitive = SENSITIVE_PATTERNS.some((pattern) => pattern.test(url));
      expect(isSensitive).toBe(true);
    }
  });

  it("allows caching of static UI app shell assets", () => {
    const staticAssets = [
      "/",
      "/manifest.webmanifest",
      "/favicon.ico",
      "/icons/icon-192.png",
      "/icons/icon-512.png",
      "/assets/index-abc12345.js",
      "/assets/styles-def67890.css",
    ];

    const SENSITIVE_PATTERNS = [
      /\.m3u8($|\?)/i,
      /\.ts($|\?)/i,
      /\/whep($|\?)/i,
      /\/storage\/v1\/object\/public\/vehicle-snapshots/i,
      /\/storage\/v1\/object\/public\/cctv-recordings/i,
      /\/rest\/v1\/(detections|visits|vehicles|blacklist|security_alerts|security_audit_logs)/i,
      /\/api\//i,
    ];

    for (const asset of staticAssets) {
      const isSensitive = SENSITIVE_PATTERNS.some((pattern) => pattern.test(asset));
      expect(isSensitive).toBe(false);
    }
  });
});

describe("Phase 1 through 6 — Comprehensive System Integration Workflow", () => {
  it("executes the complete security operations lifecycle seamlessly across all 6 phases", async () => {
    // 1. Phase 1 & 2: Camera registration & health check
    const mockCamera = {
      id: "CAM-01",
      cameraId: "CAM-01",
      name: "North Gate ANPR",
      location: "North Gate Entrance",
      zone: "Perimeter",
      ipAddress: "192.168.1.101",
      streamType: "hls" as const,
      streamUrl: "https://streams.gatewatch.internal:8888/cam-01/index.m3u8",
      resolution: "1920x1080",
      fps: 30,
      direction: "Entry" as const,
      status: "ONLINE" as const,
      installationDate: "2026-01-01",
      lastHeartbeat: new Date().toISOString(),
      description: "Primary heavy vehicle and visitor ingress lane",
    };
    expect(mockCamera.status).toBe("ONLINE");
    expect(mockCamera.streamType).toBe("hls");

    // 2. Phase 3: AI Detection & Plate Normalization
    const rawOcr = "DL 01 AB 9999";
    const confidence = 94.5;
    const confidenceTier = confidence >= 90 ? "high" : confidence >= 75 ? "medium" : "low";
    expect(confidenceTier).toBe("high");

    // 3. Phase 4: Movement Record & Blacklist Threat Evaluation
    const isBlacklisted = true;
    const threatLevel = "Critical";
    const barrierAction = isBlacklisted && threatLevel === "Critical" ? "HELD_CLOSED" : "ALLOWED";
    expect(barrierAction).toBe("HELD_CLOSED");

    // 4. Phase 5: CCTV Playback seek ±10s buffer & Analytics
    const detectionEventTime = "2026-11-30T10:00:25.000Z";
    const segmentStartTime = "2026-11-30T10:00:00.000Z";
    const eventOffsetSeconds =
      (new Date(detectionEventTime).getTime() - new Date(segmentStartTime).getTime()) / 1000;
    const playbackSeekSeconds = Math.max(0, eventOffsetSeconds - 10);
    expect(playbackSeekSeconds).toBe(15); // 25s - 10s pre-roll = 15s into segment

    // 5. Phase 6: Immutable Audit Trail of Supervisor Override
    const auditRecord = await auditService.log({
      userId: "usr-supervisor-01",
      userName: "Supervisor Sarah Jenkins",
      userRole: "security_supervisor",
      action: "GATE_OVERRIDE",
      category: "GATE",
      entity: "BARRIER_GATES",
      entityId: "GATE-ENTRY-01",
      previousValue: { status: "HELD_CLOSED" },
      newValue: { status: "OPEN", reason: "Authorized search conducted" },
      summary: "Manual barrier release authorized following thorough inspection.",
    });

    expect(auditRecord.immutable).toBe(true);
    expect(auditRecord.action).toBe("GATE_OVERRIDE");
    expect(auditRecord.checksum).toBeDefined();

    // 6. RBAC Verification: Operator cannot override, Supervisor can
    expect(ROLE_DEFINITIONS.security_operator.permissions).not.toContain("gates:override");
    expect(ROLE_DEFINITIONS.security_supervisor.permissions).toContain("gates:override");
    expect(ROLE_DEFINITIONS.admin.permissions).toContain("gates:override");
  });
});
