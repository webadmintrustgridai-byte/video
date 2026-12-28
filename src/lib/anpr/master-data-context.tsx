// ============================================================================
// Enterprise Security Intelligence Platform — Phase 2
// Centralized Master Data Context (Organizations, Companies, Employees,
// Contractors/Vendors, N:M Vehicle Associations, Vehicle Access Permissions,
// and 11-Class Enterprise Vehicle Metadata)
// ============================================================================

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  compactPlateKey,
  DEFAULT_ORG_ID,
  recordVehicleAssociationChange,
  toEnterpriseVehicleClass,
  type BulkVehicleImportItem,
} from "./master-data-engine";
import { BY_ID, useKept, useKeptMap } from "./use-shared-list";
import type {
  AssociationRole,
  CompanyMasterRecord,
  ContractorVendorRecord,
  EmployeeMasterRecord,
  EnterpriseVehicleClass,
  EnterpriseVehicleMeta,
  OrganizationRecord,
  RegistrationSource,
  SubjectType,
  VehicleAccessPermission,
  VehicleAssociationRecord,
  VehicleVerificationStatus,
} from "./master-data-types";
import { getSupabaseClient } from "./supabase-client";

const STORAGE_KEYS = {
  orgs: "gatewatch_ent_orgs_v1",
  companies: "gatewatch_ent_companies_v1",
  employees: "gatewatch_ent_employees_v1",
  contractors: "gatewatch_ent_contractors_v1",
  associations: "gatewatch_ent_vehicle_associations_v1",
  permissions: "gatewatch_ent_vehicle_permissions_v1",
  vehicleMeta: "gatewatch_ent_vehicle_meta_v1",
} as const;

const DEFAULT_ORG: OrganizationRecord = {
  id: DEFAULT_ORG_ID,
  slug: "default-enterprise",
  name: "TrustGrid Enterprise Operations",
  status: "ACTIVE",
  timezone: "Asia/Kolkata",
  retentionDaysDetections: 30,
  retentionDaysVisitors: 90,
  retentionDaysAudit: 365,
  operatingHours: {
    weekdayStart: "06:00",
    weekdayEnd: "22:00",
    weekendStart: "07:00",
    weekendEnd: "18:00",
    allow24x7: false,
  },
  holidayCalendar: [
    { date: "2026-01-26", name: "Republic Day" },
    { date: "2026-08-15", name: "Independence Day" },
    { date: "2026-10-02", name: "Gandhi Jayanti" },
  ],
  securityContacts: [
    {
      name: "SOC Duty Desk",
      role: "Command & Control",
      phone: "+91 44 2200 1000",
      email: "soc@trustgrid.internal",
    },
  ],
  emergencyContacts: [
    { name: "Emergency Response", service: "Fire / Medical / Police", phone: "112" },
  ],
  escalationMatrix: [
    {
      level: 1,
      role: "Site Security Supervisor",
      contactName: "Shift Supervisor",
      phone: "+91 98400 00101",
      email: "supervisor@trustgrid.internal",
      escalateAfterMinutes: 10,
    },
    {
      level: 2,
      role: "SOC Commander",
      contactName: "Central SOC Lead",
      phone: "+91 98400 00102",
      email: "commander@trustgrid.internal",
      escalateAfterMinutes: 30,
    },
  ],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

export interface MasterDataContextValue {
  organizations: OrganizationRecord[];
  activeOrganization: OrganizationRecord;
  setActiveOrganizationId: (id: string) => void;
  addOrganization: (
    org: Omit<OrganizationRecord, "id" | "createdAt" | "updatedAt">,
  ) => OrganizationRecord;
  updateOrganization: (id: string, patch: Partial<OrganizationRecord>) => void;

  companies: CompanyMasterRecord[];
  addCompany: (
    input: Omit<CompanyMasterRecord, "id" | "organizationId" | "createdAt" | "updatedAt">,
  ) => CompanyMasterRecord;
  updateCompany: (id: string, patch: Partial<CompanyMasterRecord>) => void;

  employees: EmployeeMasterRecord[];
  addEmployee: (
    input: Omit<EmployeeMasterRecord, "id" | "organizationId" | "createdAt" | "updatedAt">,
  ) => EmployeeMasterRecord;
  bulkAddEmployees: (records: EmployeeMasterRecord[]) => number;
  updateEmployee: (id: string, patch: Partial<EmployeeMasterRecord>) => void;

  contractors: ContractorVendorRecord[];
  addContractor: (
    input: Omit<ContractorVendorRecord, "id" | "organizationId" | "createdAt" | "updatedAt">,
  ) => ContractorVendorRecord;
  updateContractor: (id: string, patch: Partial<ContractorVendorRecord>) => void;

  vehicleAssociations: VehicleAssociationRecord[];
  addVehicleAssociation: (input: {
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
  }) => VehicleAssociationRecord;
  revokeVehicleAssociation: (id: string, reason: string, actorName: string) => void;
  getAssociationsForPlate: (plate: string) => VehicleAssociationRecord[];
  getVehiclesForSubject: (
    subjectType: SubjectType,
    subjectId: string,
  ) => VehicleAssociationRecord[];

  vehiclePermissions: VehicleAccessPermission[];
  upsertVehiclePermission: (
    input: Omit<VehicleAccessPermission, "id" | "organizationId" | "createdAt" | "updatedAt"> & {
      id?: string;
    },
  ) => VehicleAccessPermission;

  vehicleMetaByPlate: Record<string, EnterpriseVehicleMeta>;
  upsertVehicleMeta: (
    plate: string,
    patch: Partial<EnterpriseVehicleMeta> & { vehicleId?: string },
  ) => EnterpriseVehicleMeta;
  registerBulkVehicleMeta: (items: BulkVehicleImportItem[]) => void;
  getVehicleClassForPlate: (
    plate: string,
    fallbackCategory?: string,
    blacklisted?: boolean,
  ) => EnterpriseVehicleClass;
}

const MasterDataContext = createContext<MasterDataContextValue | null>(null);

export function MasterDataProvider({ children }: { children: ReactNode }) {
  const [organizations, setOrganizations] = useKept<OrganizationRecord>(
    "organizations",
    STORAGE_KEYS.orgs,
    () => [DEFAULT_ORG],
    { ...BY_ID, defaults: [DEFAULT_ORG] },
  );
  const [activeOrgId, setActiveOrgId] = useState<string>(DEFAULT_ORG_ID);
  const [companies, setCompanies] = useKept<CompanyMasterRecord>(
    "companies",
    STORAGE_KEYS.companies,
    () => [],
    BY_ID,
  );
  const [employees, setEmployees] = useKept<EmployeeMasterRecord>(
    "employees",
    STORAGE_KEYS.employees,
    () => [],
    { ...BY_ID, limit: 20_000 },
  );
  const [contractors, setContractors] = useKept<ContractorVendorRecord>(
    "contractors",
    STORAGE_KEYS.contractors,
    () => [],
    BY_ID,
  );
  const [vehicleAssociations, setVehicleAssociations] = useKept<VehicleAssociationRecord>(
    "vehicle_associations",
    STORAGE_KEYS.associations,
    () => [],
    { ...BY_ID, limit: 20_000 },
  );
  const [vehiclePermissions, setVehiclePermissions] = useKept<VehicleAccessPermission>(
    "vehicle_permissions",
    STORAGE_KEYS.permissions,
    () => [],
    BY_ID,
  );
  const [vehicleMetaByPlate, setVehicleMetaByPlate] = useKeptMap<EnterpriseVehicleMeta>(
    "vehicle_meta",
    STORAGE_KEYS.vehicleMeta,
  );

  const activeOrganization = useMemo(
    () => organizations.find((o) => o.id === activeOrgId) ?? organizations[0] ?? DEFAULT_ORG,
    [organizations, activeOrgId],
  );

  const addOrganization = useCallback(
    (input: Omit<OrganizationRecord, "id" | "createdAt" | "updatedAt">) => {
      const now = new Date().toISOString();
      const created: OrganizationRecord = {
        ...input,
        id: `ORG-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        updatedAt: now,
      };
      setOrganizations((prev) => [...prev, created]);
      return created;
    },
    [],
  );

  const updateOrganization = useCallback((id: string, patch: Partial<OrganizationRecord>) => {
    setOrganizations((prev) =>
      prev.map((o) => (o.id === id ? { ...o, ...patch, updatedAt: new Date().toISOString() } : o)),
    );
  }, []);

  const addCompany = useCallback(
    (input: Omit<CompanyMasterRecord, "id" | "organizationId" | "createdAt" | "updatedAt">) => {
      const now = new Date().toISOString();
      const created: CompanyMasterRecord = {
        ...input,
        id: `COMP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        organizationId: activeOrganization.id,
        createdAt: now,
        updatedAt: now,
      };
      setCompanies((prev) => [created, ...prev]);
      return created;
    },
    [activeOrganization.id],
  );

  const updateCompany = useCallback((id: string, patch: Partial<CompanyMasterRecord>) => {
    setCompanies((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c)),
    );
  }, []);

  const addEmployee = useCallback(
    (input: Omit<EmployeeMasterRecord, "id" | "organizationId" | "createdAt" | "updatedAt">) => {
      const now = new Date().toISOString();
      const created: EmployeeMasterRecord = {
        ...input,
        id: `EMP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        organizationId: activeOrganization.id,
        createdAt: now,
        updatedAt: now,
      };
      setEmployees((prev) => [created, ...prev]);
      return created;
    },
    [activeOrganization.id],
  );

  const bulkAddEmployees = useCallback((records: EmployeeMasterRecord[]) => {
    if (records.length === 0) return 0;
    setEmployees((prev) => [...records, ...prev]);
    return records.length;
  }, []);

  const updateEmployee = useCallback((id: string, patch: Partial<EmployeeMasterRecord>) => {
    setEmployees((prev) =>
      prev.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: new Date().toISOString() } : e)),
    );
  }, []);

  const addContractor = useCallback(
    (input: Omit<ContractorVendorRecord, "id" | "organizationId" | "createdAt" | "updatedAt">) => {
      const now = new Date().toISOString();
      const created: ContractorVendorRecord = {
        ...input,
        id: `CONT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        organizationId: activeOrganization.id,
        createdAt: now,
        updatedAt: now,
      };
      setContractors((prev) => [created, ...prev]);
      return created;
    },
    [activeOrganization.id],
  );

  const updateContractor = useCallback((id: string, patch: Partial<ContractorVendorRecord>) => {
    setContractors((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c)),
    );
  }, []);

  const addVehicleAssociation = useCallback(
    (input: {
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
    }) => {
      let createdRecord!: VehicleAssociationRecord;
      setVehicleAssociations((prev) => {
        const res = recordVehicleAssociationChange(prev, {
          ...input,
          organizationId: activeOrganization.id,
        });
        createdRecord = res.created;
        return res.next;
      });
      return createdRecord;
    },
    [activeOrganization.id],
  );

  const revokeVehicleAssociation = useCallback((id: string, reason: string, actorName: string) => {
    const now = new Date().toISOString();
    setVehicleAssociations((prev) =>
      prev.map((a) =>
        a.id === id
          ? {
              ...a,
              isActive: false,
              revokedAt: now,
              revokedBy: actorName,
              validUntil: a.validUntil ?? now,
              changeReason: reason || "Association revoked",
            }
          : a,
      ),
    );
  }, []);

  const getAssociationsForPlate = useCallback(
    (plate: string) => {
      const key = compactPlateKey(plate);
      return vehicleAssociations.filter((a) => compactPlateKey(a.normalizedPlate) === key);
    },
    [vehicleAssociations],
  );

  const getVehiclesForSubject = useCallback(
    (subjectType: SubjectType, subjectId: string) =>
      vehicleAssociations.filter((a) => a.subjectType === subjectType && a.subjectId === subjectId),
    [vehicleAssociations],
  );

  const upsertVehiclePermission = useCallback(
    (
      input: Omit<VehicleAccessPermission, "id" | "organizationId" | "createdAt" | "updatedAt"> & {
        id?: string;
      },
    ) => {
      const now = new Date().toISOString();
      const plateKey = compactPlateKey(input.normalizedPlate);
      const record: VehicleAccessPermission = {
        ...input,
        id: input.id ?? `VPERM-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        organizationId: activeOrganization.id,
        normalizedPlate: plateKey,
        createdAt: now,
        updatedAt: now,
      };
      setVehiclePermissions((prev) => {
        const exists = prev.some((p) => p.id === record.id);
        return exists ? prev.map((p) => (p.id === record.id ? record : p)) : [record, ...prev];
      });
      return record;
    },
    [activeOrganization.id],
  );

  const upsertVehicleMeta = useCallback(
    (plate: string, patch: Partial<EnterpriseVehicleMeta> & { vehicleId?: string }) => {
      const key = compactPlateKey(plate);
      let nextRecord!: EnterpriseVehicleMeta;
      setVehicleMetaByPlate((prev) => {
        const current = prev[key];
        nextRecord = {
          vehicleId: patch.vehicleId ?? current?.vehicleId ?? `VEH-${key}`,
          normalizedPlate: key,
          organizationId: patch.organizationId ?? current?.organizationId ?? activeOrganization.id,
          vehicleClass: patch.vehicleClass ?? current?.vehicleClass ?? "Visitor",
          make: patch.make ?? current?.make ?? "",
          model: patch.model ?? current?.model ?? "",
          registrationSource:
            patch.registrationSource ?? current?.registrationSource ?? "manual_gate",
          verificationStatus:
            (patch.verificationStatus as VehicleVerificationStatus | undefined) ??
            current?.verificationStatus ??
            "unverified",
          externalVerificationRef:
            patch.externalVerificationRef !== undefined
              ? patch.externalVerificationRef
              : (current?.externalVerificationRef ?? null),
          externalVerifiedAt:
            patch.externalVerifiedAt !== undefined
              ? patch.externalVerifiedAt
              : (current?.externalVerifiedAt ?? null),
          authorizedLocationIds:
            patch.authorizedLocationIds ?? current?.authorizedLocationIds ?? [],
          accessValidFrom:
            patch.accessValidFrom !== undefined
              ? patch.accessValidFrom
              : (current?.accessValidFrom ?? null),
          accessValidUntil:
            patch.accessValidUntil !== undefined
              ? patch.accessValidUntil
              : (current?.accessValidUntil ?? null),
          vehicleType: patch.vehicleType ?? current?.vehicleType ?? "Car",
          vehicleColor: patch.vehicleColor ?? current?.vehicleColor ?? "Unknown",
        };
        return { ...prev, [key]: nextRecord };
      });
      return nextRecord;
    },
    [activeOrganization.id],
  );

  const registerBulkVehicleMeta = useCallback(
    (items: BulkVehicleImportItem[]) => {
      setVehicleMetaByPlate((prev) => {
        const next = { ...prev };
        for (const item of items) {
          const key = compactPlateKey(item.normalizedPlate);
          next[key] = {
            vehicleId: `VEH-${key}`,
            normalizedPlate: key,
            organizationId: activeOrganization.id,
            vehicleClass: item.vehicleClass,
            make: item.make,
            model: item.model,
            registrationSource: item.registrationSource,
            verificationStatus: "verified_internal",
            externalVerificationRef: null,
            externalVerifiedAt: null,
            authorizedLocationIds: [],
            accessValidFrom: new Date().toISOString(),
            accessValidUntil: null,
            vehicleType: item.vehicleType,
            vehicleColor: item.vehicleColor,
          };
        }
        return next;
      });
    },
    [activeOrganization.id],
  );

  const getVehicleClassForPlate = useCallback(
    (plate: string, fallbackCategory?: string, blacklisted = false): EnterpriseVehicleClass => {
      if (blacklisted) return "Watchlisted";
      const key = compactPlateKey(plate);
      const meta = vehicleMetaByPlate[key];
      if (meta) return meta.vehicleClass;
      return toEnterpriseVehicleClass(fallbackCategory ?? "Unregistered", blacklisted);
    },
    [vehicleMetaByPlate],
  );

  const value = useMemo<MasterDataContextValue>(
    () => ({
      organizations,
      activeOrganization,
      setActiveOrganizationId: setActiveOrgId,
      addOrganization,
      updateOrganization,
      companies,
      addCompany,
      updateCompany,
      employees,
      addEmployee,
      bulkAddEmployees,
      updateEmployee,
      contractors,
      addContractor,
      updateContractor,
      vehicleAssociations,
      addVehicleAssociation,
      revokeVehicleAssociation,
      getAssociationsForPlate,
      getVehiclesForSubject,
      vehiclePermissions,
      upsertVehiclePermission,
      vehicleMetaByPlate,
      upsertVehicleMeta,
      registerBulkVehicleMeta,
      getVehicleClassForPlate,
    }),
    [
      organizations,
      activeOrganization,
      addOrganization,
      updateOrganization,
      companies,
      addCompany,
      updateCompany,
      employees,
      addEmployee,
      bulkAddEmployees,
      updateEmployee,
      contractors,
      addContractor,
      updateContractor,
      vehicleAssociations,
      addVehicleAssociation,
      revokeVehicleAssociation,
      getAssociationsForPlate,
      getVehiclesForSubject,
      vehiclePermissions,
      upsertVehiclePermission,
      vehicleMetaByPlate,
      upsertVehicleMeta,
      registerBulkVehicleMeta,
      getVehicleClassForPlate,
    ],
  );

  return <MasterDataContext.Provider value={value}>{children}</MasterDataContext.Provider>;
}

export function useMasterData(): MasterDataContextValue {
  const ctx = useContext(MasterDataContext);
  if (!ctx) throw new Error("useMasterData must be used inside MasterDataProvider");
  return ctx;
}
