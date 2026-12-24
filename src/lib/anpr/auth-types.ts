// ============================================================================
// Gatewatch ANPR & Video Intelligence Platform
// Phase 6: Role-Based Access Control & User Authentication Types
// ============================================================================

export type AppRole = "admin" | "security_supervisor" | "security_operator" | "client";

/** People who work in the Admin app. Clients have their own User app. */
export const STAFF_ROLES = ["admin", "security_supervisor", "security_operator"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export type AppPermission =
  | "cameras:view"
  | "cameras:manage"
  | "cameras:health"
  | "stream:view"
  | "detections:view"
  | "detections:verify"
  | "registry:view"
  | "registry:manage"
  | "blacklist:view"
  | "blacklist:manage"
  | "visitors:view"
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
  | "settings:manage";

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
    title: "Admin",
    description:
      "Full administrative authority for cameras, the operator profile, system settings, vehicle registry, blacklists, operational reports, and gate controls.",
    badgeColor: "border-primary/50 bg-primary/10 text-primary",
    permissions: [
      "cameras:view",
      "cameras:manage",
      "cameras:health",
      "stream:view",
      "detections:view",
      "detections:verify",
      "registry:view",
      "registry:manage",
      "blacklist:view",
      "blacklist:manage",
      "visitors:view",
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
    ],
  },
  security_supervisor: {
    title: "Supervisor",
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
      "visitors:view",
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
    title: "Gate guard",
    description:
      "Frontline security control. Live CCTV monitoring, vehicle registry search, detection verification, manual entry approval, and preliminary alert acknowledgement.",
    badgeColor: "border-amber-500/50 bg-amber-500/10 text-amber-400",
    permissions: [
      "cameras:view",
      "stream:view",
      "detections:view",
      "detections:verify",
      "registry:view",
      "visitors:view",
      "alerts:acknowledge",
      "playback:view",
      "analytics:view",
    ],
  },
  client: {
    title: "Client",
    description:
      "Uses the User app only. Sees cameras, vehicles, crowd, sensors, alerts and reports for its own locations. Never sees visitors.",
    badgeColor: "border-violet-500/50 bg-violet-500/10 text-violet-700 dark:text-violet-300",
    permissions: [
      "cameras:view",
      "cameras:health",
      "stream:view",
      "detections:view",
      "alerts:acknowledge",
      "alerts:resolve",
      "reports:view",
      "reports:export",
      "playback:view",
      "analytics:view",
    ],
  },
};

/** For trying each role before real staff sign-in is on. The admin is the user below. */
export const DEMO_STAFF: Record<Exclude<AppRole, "admin">, AppUser> = {
  security_supervisor: {
    id: "demo-supervisor",
    email: "supervisor@gatewatch.demo",
    fullName: "Demo Supervisor",
    role: "security_supervisor",
    badgeNumber: "DEMO-2",
    department: "Security",
    isActive: true,
    lastLoginAt: null,
    createdAt: "2026-01-01T00:00:00Z",
  },
  client: {
    id: "demo-client",
    email: "client@gatewatch.demo",
    fullName: "Demo Client",
    role: "client",
    badgeNumber: "DEMO-4",
    department: "Demo Client A",
    isActive: true,
    lastLoginAt: null,
    createdAt: "2026-01-01T00:00:00Z",
  },
  security_operator: {
    id: "demo-guard",
    email: "guard@gatewatch.demo",
    fullName: "Demo Guard",
    role: "security_operator",
    badgeNumber: "DEMO-3",
    department: "Security",
    isActive: true,
    lastLoginAt: null,
    createdAt: "2026-01-01T00:00:00Z",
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
];
