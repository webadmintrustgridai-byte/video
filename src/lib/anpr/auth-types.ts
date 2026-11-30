// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: Role-Based Access Control & User Authentication Types
// ============================================================================

export type AppRole = "admin" | "security_supervisor" | "security_operator";

export type AppPermission =
  | "cameras:view"
  | "cameras:manage"
  | "stream:view"
  | "detections:view"
  | "detections:verify"
  | "registry:view"
  | "registry:manage"
  | "blacklist:view"
  | "blacklist:manage"
  | "alerts:acknowledge"
  | "alerts:resolve"
  | "gates:control"
  | "gates:override"
  | "reports:view"
  | "reports:export"
  | "playback:view"
  | "analytics:view"
  | "audit:view"
  | "settings:view"
  | "settings:manage"
  | "users:manage";

export interface AppUser {
  id: string;
  email: string;
  fullName: string;
  role: AppRole;
  badgeNumber: string;
  department: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export const ROLE_DEFINITIONS: Record<
  AppRole,
  {
    title: string;
    description: string;
    badgeColor: string;
    permissions: AppPermission[];
  }
> = {
  admin: {
    title: "System Administrator",
    description:
      "Full administrative authority. Manages cameras, users, system settings, vehicle registry, blacklists, operational reports, and gate controls.",
    badgeColor: "border-primary/50 bg-primary/10 text-primary",
    permissions: [
      "cameras:view",
      "cameras:manage",
      "stream:view",
      "detections:view",
      "detections:verify",
      "registry:view",
      "registry:manage",
      "blacklist:view",
      "blacklist:manage",
      "alerts:acknowledge",
      "alerts:resolve",
      "gates:control",
      "gates:override",
      "reports:view",
      "reports:export",
      "playback:view",
      "analytics:view",
      "audit:view",
      "settings:view",
      "settings:manage",
      "users:manage",
    ],
  },
  security_supervisor: {
    title: "Security Supervisor",
    description:
      "Operational leadership. Live camera monitoring, vehicle registry, blacklist governance, incident management, alert resolution, audit review, and authorized gate overrides.",
    badgeColor: "border-sky-500/50 bg-sky-500/10 text-sky-400",
    permissions: [
      "cameras:view",
      "stream:view",
      "detections:view",
      "detections:verify",
      "registry:view",
      "registry:manage",
      "blacklist:view",
      "blacklist:manage",
      "alerts:acknowledge",
      "alerts:resolve",
      "gates:control",
      "gates:override",
      "reports:view",
      "reports:export",
      "playback:view",
      "analytics:view",
      "audit:view",
      "settings:view",
    ],
  },
  security_operator: {
    title: "Security Operator",
    description:
      "Frontline security control. Live CCTV monitoring, vehicle registry search, detection verification, manual entry approval, and preliminary alert acknowledgement.",
    badgeColor: "border-amber-500/50 bg-amber-500/10 text-amber-400",
    permissions: [
      "cameras:view",
      "stream:view",
      "detections:view",
      "detections:verify",
      "registry:view",
      "alerts:acknowledge",
      "playback:view",
      "analytics:view",
    ],
  },
};

export const INITIAL_PRECONFIGURED_USERS: AppUser[] = [
  {
    id: "usr-admin-01",
    email: "admin@gatewatch.internal",
    fullName: "Chief Commander Davis",
    role: "admin",
    badgeNumber: "ADM-9001",
    department: "Security Directorate",
    isActive: true,
    lastLoginAt: new Date().toISOString(),
    createdAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "usr-supervisor-01",
    email: "supervisor@gatewatch.internal",
    fullName: "Supervisor Sarah Jenkins",
    role: "security_supervisor",
    badgeNumber: "SUP-4012",
    department: "Physical Security & Access",
    isActive: true,
    lastLoginAt: new Date(Date.now() - 3600000).toISOString(),
    createdAt: "2026-01-15T00:00:00Z",
  },
  {
    id: "usr-operator-01",
    email: "operator@gatewatch.internal",
    fullName: "Officer Rajiv Sharma",
    role: "security_operator",
    badgeNumber: "OPS-1088",
    department: "Main Gate Operations",
    isActive: true,
    lastLoginAt: new Date(Date.now() - 7200000).toISOString(),
    createdAt: "2026-02-01T00:00:00Z",
  },
];
