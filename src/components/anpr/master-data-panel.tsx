// ============================================================================
// Enterprise Security Intelligence Platform — Phase 2
// Centralized Master Data Administration UI (Module A)
// Organizations, Companies/Tenants, Employees, Contractors/Vendors,
// 11-Class Vehicles, N:M Vehicle Associations, Permissions & Bulk CSV Import
// ============================================================================

import {
  Building2,
  Car,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  HardHat,
  History,
  KeyRound,
  Link2,
  Plus,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/anpr/auth-context";
import { detailTime, tableOf, vehicleTable } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useMasterData } from "@/lib/anpr/master-data-context";
import {
  buildBulkImportErrorCsv,
  compactPlateKey,
  parseBulkEmployeeImport,
  parseBulkVehicleImport,
  requestExternalVehicleVerification,
  toLegacyVehicleCategory,
} from "@/lib/anpr/master-data-engine";
import {
  ALL_ENTERPRISE_VEHICLE_CLASSES,
  type AssociationRole,
  type BulkImportResult,
  type EnterpriseVehicleClass,
  type ExternalVehicleVerificationResponse,
  type SubjectType,
} from "@/lib/anpr/master-data-types";
import { useRegistry } from "@/lib/anpr/registry-context";
import { opsPanel, opsSelect, PageHeader, StatRow } from "./ops-ui";

type MasterTab = "companies" | "employees" | "contractors" | "associations" | "bulk" | "org";

export function MasterDataPanel({
  onSelectVehicle,
}: {
  onSelectVehicle?: ((plate: string) => void) | undefined;
}) {
  const { currentUser } = useAuth();
  const { facilities, selectedFacility } = useFacilities();
  const { vehicles, addVehicle } = useRegistry();
  const {
    activeOrganization,
    updateOrganization,
    companies,
    addCompany,
    employees,
    addEmployee,
    bulkAddEmployees,
    contractors,
    addContractor,
    vehicleAssociations,
    addVehicleAssociation,
    revokeVehicleAssociation,
    vehiclePermissions,
    upsertVehiclePermission,
    vehicleMetaByPlate,
    upsertVehicleMeta,
    registerBulkVehicleMeta,
  } = useMasterData();

  const [tab, setTab] = useState<MasterTab>("associations");

  // Company form
  const [compName, setCompName] = useState("");
  const [compType, setCompType] = useState<"client" | "tenant" | "contractor" | "vendor">("client");
  const [compContact, setCompContact] = useState("");
  const [compPhone, setCompPhone] = useState("");

  // Employee form
  const [empCode, setEmpCode] = useState("");
  const [empName, setEmpName] = useState("");
  const [empDept, setEmpDept] = useState("");
  const [empEmail, setEmpEmail] = useState("");
  const [empPhone, setEmpPhone] = useState("");

  // Contractor form
  const [contName, setContName] = useState("");
  const [contCompany, setContCompany] = useState("");
  const [contPhone, setContPhone] = useState("");
  const [contLic4, setContLic4] = useState("");
  const [contValidUntil, setContValidUntil] = useState("");

  // Association & Permission form
  const [assocPlate, setAssocPlate] = useState("");
  const [assocClass, setAssocClass] = useState<EnterpriseVehicleClass>("Employee");
  const [assocMake, setAssocMake] = useState("");
  const [assocModel, setAssocModel] = useState("");
  const [assocSubjectType, setAssocSubjectType] = useState<SubjectType>("employee");
  const [assocSubjectName, setAssocSubjectName] = useState("");
  const [assocRole, setAssocRole] = useState<AssociationRole>("authorized_driver");
  const [assocValidUntil, setAssocValidUntil] = useState("");
  const [assocReplaceRole, setAssocReplaceRole] = useState(false);

  // External verification test
  const [verifyResult, setVerifyResult] = useState<ExternalVehicleVerificationResponse | null>(
    null,
  );
  const [isVerifying, setIsVerifying] = useState(false);

  // Bulk import state
  const [bulkKind, setBulkKind] = useState<"employees" | "vehicles">("employees");
  const [bulkCsv, setBulkCsv] = useState("");
  const [bulkPreview, setBulkPreview] = useState<BulkImportResult<unknown> | null>(null);

  const defaultLocId = selectedFacility?.id ?? facilities[0]?.id ?? "default-site";

  function handleAddCompany(e: React.FormEvent) {
    e.preventDefault();
    if (compName.trim().length < 2) {
      toast.error("Enter a valid company name (min 2 characters).");
      return;
    }
    addCompany({
      name: compName.trim(),
      companyType: compType,
      registrationCode: `REG-${Date.now().toString(36).toUpperCase()}`,
      contactName: compContact.trim(),
      contactEmail: "",
      contactPhone: compPhone.trim(),
      authorizedLocationIds: selectedFacility ? [selectedFacility.id] : [],
      status: "ACTIVE",
    });
    setCompName("");
    setCompContact("");
    setCompPhone("");
    toast.success("Company master record saved.");
  }

  function handleAddEmployee(e: React.FormEvent) {
    e.preventDefault();
    if (!empCode.trim() || empName.trim().length < 2) {
      toast.error("Employee code and full name are required.");
      return;
    }
    if (employees.some((x) => x.employeeCode.toUpperCase() === empCode.trim().toUpperCase())) {
      toast.error(`Duplicate employee code: ${empCode.trim().toUpperCase()}`);
      return;
    }
    addEmployee({
      locationId: defaultLocId,
      companyId: companies[0]?.id ?? null,
      employeeCode: empCode.trim().toUpperCase(),
      fullName: empName.trim(),
      department: empDept.trim() || "Operations",
      designation: "",
      email: empEmail.trim(),
      phone: empPhone.trim(),
      canApproveVisitors: true,
      status: "ACTIVE",
    });
    setEmpCode("");
    setEmpName("");
    setEmpDept("");
    setEmpEmail("");
    setEmpPhone("");
    toast.success("Employee added to master directory.");
  }

  function handleAddContractor(e: React.FormEvent) {
    e.preventDefault();
    if (contName.trim().length < 2 || !contPhone.trim()) {
      toast.error("Contractor name and contact number are required.");
      return;
    }
    addContractor({
      locationId: defaultLocId,
      companyId: null,
      companyName: contCompany.trim() || "Independent Vendor",
      contractorType: "contractor",
      fullName: contName.trim(),
      phone: contPhone.trim(),
      email: "",
      licenceLast4: contLic4.trim().toUpperCase().slice(0, 4),
      licenceValidUntil: contValidUntil || "",
      validFrom: new Date().toISOString().slice(0, 10),
      validUntil: contValidUntil || "",
      status: "ACTIVE",
    });
    setContName("");
    setContCompany("");
    setContPhone("");
    setContLic4("");
    setContValidUntil("");
    toast.success("Contractor / Vendor record added.");
  }

  function handleSaveAssociation(e: React.FormEvent) {
    e.preventDefault();
    const plateKey = compactPlateKey(assocPlate);
    if (plateKey.length < 6 || assocSubjectName.trim().length < 2) {
      toast.error("Valid vehicle registration number and person/company name are required.");
      return;
    }

    const existingVeh = vehicles.find(
      (v) => compactPlateKey(v.normalizedPlate || v.registrationNumber) === plateKey,
    );
    const vehicleId = existingVeh?.id ?? `VEH-${plateKey}`;

    if (!existingVeh) {
      addVehicle({
        registrationNumber: assocPlate.trim().toUpperCase(),
        normalizedPlate: plateKey,
        ownerName: assocSubjectName.trim(),
        contactNumber: "",
        departmentOrFlat: assocSubjectType.toUpperCase(),
        vehicleType: "Car",
        vehicleColor: "White",
        vehicleCategory: toLegacyVehicleCategory(assocClass),
        registrationDate: new Date().toISOString().slice(0, 10),
        status: assocClass === "Watchlisted" ? "Blacklisted" : "Active",
        notes: `Registered via Master Data (${assocClass})`,
      });
    }

    upsertVehicleMeta(assocPlate, {
      vehicleId,
      vehicleClass: assocClass,
      make: assocMake.trim(),
      model: assocModel.trim(),
      registrationSource:
        assocSubjectType === "employee"
          ? "employee_master"
          : assocSubjectType === "contractor"
            ? "contractor_master"
            : assocSubjectType === "company"
              ? "company_master"
              : "visitor_app",
      verificationStatus: "verified_internal",
      accessValidUntil: assocValidUntil ? new Date(assocValidUntil).toISOString() : null,
    });

    addVehicleAssociation({
      vehicleId,
      normalizedPlate: plateKey,
      subjectType: assocSubjectType,
      subjectId: `SUBJ-${assocSubjectName.trim().toLowerCase().replace(/\s+/g, "-")}`,
      subjectName: assocSubjectName.trim(),
      associationRole: assocRole,
      validUntil: assocValidUntil ? new Date(assocValidUntil).toISOString() : null,
      changeReason: assocReplaceRole ? "Ownership/Driver transfer" : "Added authorized driver",
      actorName: currentUser?.fullName ?? "Administrator",
      replaceExistingForRole: assocReplaceRole,
    });

    if (selectedFacility) {
      upsertVehiclePermission({
        vehicleId,
        normalizedPlate: plateKey,
        locationId: selectedFacility.id,
        allowedGateIds: [],
        allowedDays: [1, 2, 3, 4, 5, 6, 7],
        allowedStartTime: activeOrganization.operatingHours.weekdayStart,
        allowedEndTime: activeOrganization.operatingHours.weekdayEnd,
        validFrom: new Date().toISOString(),
        validUntil: assocValidUntil ? new Date(assocValidUntil).toISOString() : null,
        status: "ACTIVE",
      });
    }

    toast.success(
      `Linked ${assocPlate.trim().toUpperCase()} (${assocClass}) to ${assocSubjectName.trim()}.`,
    );
    setAssocSubjectName("");
  }

  async function handleExternalVerify() {
    if (!assocPlate.trim()) {
      toast.error("Enter a vehicle registration number to verify.");
      return;
    }
    setIsVerifying(true);
    const res = await requestExternalVehicleVerification(assocPlate);
    setVerifyResult(res);
    setIsVerifying(false);
  }

  function handleValidateBulk() {
    if (!bulkCsv.trim()) {
      toast.error("Paste CSV data first.");
      return;
    }
    if (bulkKind === "employees") {
      const res = parseBulkEmployeeImport(bulkCsv, employees, activeOrganization.id, defaultLocId);
      setBulkPreview(res);
      toast.info(
        `Validated ${res.totalRows} rows: ${res.validRecords.length} valid, ${res.duplicateRows.length} duplicates, ${res.errors.length} errors.`,
      );
    } else {
      const res = parseBulkVehicleImport(bulkCsv, vehicles);
      setBulkPreview(res);
      toast.info(
        `Validated ${res.totalRows} rows: ${res.validRecords.length} valid, ${res.duplicateRows.length} duplicates, ${res.errors.length} errors.`,
      );
    }
  }

  function handleCommitBulk() {
    if (!bulkCsv.trim()) return;
    if (bulkKind === "employees") {
      const res = parseBulkEmployeeImport(bulkCsv, employees, activeOrganization.id, defaultLocId);
      if (res.validRecords.length === 0) {
        toast.error("No valid rows to import.");
        return;
      }
      bulkAddEmployees(res.validRecords);
      setBulkPreview(res);
      toast.success(`Imported ${res.validRecords.length} employees into master directory.`);
    } else {
      const res = parseBulkVehicleImport(bulkCsv, vehicles);
      if (res.validRecords.length === 0) {
        toast.error("No valid vehicle rows to import.");
        return;
      }
      for (const item of res.validRecords) {
        addVehicle({
          registrationNumber: item.registrationNumber,
          normalizedPlate: item.normalizedPlate,
          ownerName: item.ownerName,
          contactNumber: item.contactNumber,
          departmentOrFlat: item.departmentOrFlat,
          vehicleType: item.vehicleType,
          vehicleColor: item.vehicleColor,
          vehicleCategory: toLegacyVehicleCategory(item.vehicleClass),
          registrationDate: new Date().toISOString().slice(0, 10),
          status: item.vehicleClass === "Watchlisted" ? "Blacklisted" : "Active",
          notes: `${item.make} ${item.model}`.trim() || `Bulk imported (${item.vehicleClass})`,
        });
      }
      registerBulkVehicleMeta(res.validRecords);
      setBulkPreview(res);
      toast.success(`Imported ${res.validRecords.length} vehicles across 11-class taxonomy.`);
    }
  }

  function downloadErrorReport() {
    if (!bulkPreview) return;
    const csv = buildBulkImportErrorCsv(bulkPreview);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bulk-import-errors-${bulkKind}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5" aria-label="Centralized Master Data Management">
      <PageHeader
        title="Master Data"
        description="Companies, employees, contractors and their vehicles."
      />

      <StatRow
        label="Master data overview"
        stats={[
          {
            label: "Companies",
            details: () =>
              tableOf(companies, [
                ["Company", (c) => c.name],
                ["Kind", (c) => c.companyType.replace(/_/g, " ")],
                ["Code", (c) => c.registrationCode],
                ["Contact", (c) => c.contactName],
                ["Status", (c) => c.status],
              ]),
            value: companies.length,
            icon: Building2,
            tone: "navy",
          },
          {
            label: "Employees",
            details: () =>
              tableOf(employees, [
                ["Name", (e) => e.fullName],
                ["Code", (e) => e.employeeCode],
                ["Department", (e) => e.department],
                ["Job", (e) => e.designation],
                ["Approves visitors", (e) => (e.canApproveVisitors ? "Yes" : "No")],
                ["Status", (e) => e.status],
              ]),
            value: employees.length,
            icon: Users,
            tone: "info",
          },
          {
            label: "Contractors",
            details: () =>
              tableOf(contractors, [
                ["Name", (c) => c.fullName],
                ["Company", (c) => c.companyName],
                ["Kind", (c) => c.contractorType.replace(/_/g, " ")],
                ["From", (c) => detailTime(c.validFrom)],
                ["Until", (c) => detailTime(c.validUntil)],
              ]),
            value: contractors.length,
            icon: HardHat,
            tone: "info",
          },
          {
            label: "Vehicles",
            details: () => vehicleTable(vehicles),
            value: vehicles.length,
            icon: Car,
            tone: "navy",
          },
          {
            label: "Linked vehicles",
            details: () =>
              tableOf(vehicleAssociations, [
                ["Number plate", (a) => a.normalizedPlate],
                ["Linked to", (a) => a.subjectName],
                ["As", (a) => a.associationRole.replace(/_/g, " ").toLowerCase()],
                ["From", (a) => detailTime(a.validFrom)],
                ["Until", (a) => detailTime(a.validUntil)],
                ["Now", (a) => (a.isActive ? "Yes" : "No")],
              ]),
            icon: Link2,
            tone: "success",
            value: vehicleAssociations.filter((a) => a.isActive).length,
            note: `${vehicleAssociations.length} with past ones`,
          },
          {
            label: "Permissions",
            details: () =>
              tableOf(vehiclePermissions, [
                ["Number plate", (p) => p.normalizedPlate],
                ["Status", (p) => p.status],
                ["From", (p) => detailTime(p.validFrom)],
                ["Until", (p) => detailTime(p.validUntil)],
              ]),
            value: vehiclePermissions.length,
            note: "vehicles at a site",
            icon: KeyRound,
          },
        ]}
      />

      <nav
        role="tablist"
        aria-label="Master Data Sections"
        className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-card p-1.5"
      >
        {(
          [
            ["associations", "Vehicles", Link2],
            ["employees", "Employees", Users],
            ["companies", "Companies & Tenants", Building2],
            ["contractors", "Contractors & Vendors", UserCheck],
            ["bulk", "Bulk CSV Import", FileSpreadsheet],
            ["org", "Org Hours & Escalation", ShieldCheck],
          ] as const
        ).map(([id, label, Icon]) => (
          <Button
            key={id}
            type="button"
            size="sm"
            variant={tab === id ? "default" : "ghost"}
            onClick={() => setTab(id)}
            className="gap-1.5 text-xs"
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </Button>
        ))}
      </nav>

      {/* 1. VEHICLES & N:M ASSOCIATIONS */}
      {tab === "associations" && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <form onSubmit={handleSaveAssociation} className={`${opsPanel} space-y-3`}>
            <h2 className="text-base font-semibold">Link Vehicle ↔ Person / Company (N:M)</h2>
            <p className="text-xs text-muted-foreground">
              One person can hold multiple vehicles and one vehicle can have multiple authorized
              drivers. Transfers preserve historical ownership records.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="assoc-plate">Registration Number</Label>
                <Input
                  id="assoc-plate"
                  value={assocPlate}
                  onChange={(e) => setAssocPlate(e.target.value)}
                  placeholder="TN 09 CK 1482"
                  className="mt-1 font-mono uppercase"
                  required
                />
              </div>
              <div>
                <Label htmlFor="assoc-class">Vehicle Classification (11 Classes)</Label>
                <select
                  id="assoc-class"
                  className={`${opsSelect} mt-1`}
                  value={assocClass}
                  onChange={(e) => setAssocClass(e.target.value as EnterpriseVehicleClass)}
                >
                  {ALL_ENTERPRISE_VEHICLE_CLASSES.map((cls) => (
                    <option key={cls} value={cls}>
                      {cls}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="assoc-make">Make (Optional)</Label>
                <Input
                  id="assoc-make"
                  value={assocMake}
                  onChange={(e) => setAssocMake(e.target.value)}
                  placeholder="Toyota / Tata / Maruti"
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="assoc-model">Model (Optional)</Label>
                <Input
                  id="assoc-model"
                  value={assocModel}
                  onChange={(e) => setAssocModel(e.target.value)}
                  placeholder="Innova / Ace / Swift"
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="assoc-subj-type">Associated Entity Type</Label>
                <select
                  id="assoc-subj-type"
                  className={`${opsSelect} mt-1`}
                  value={assocSubjectType}
                  onChange={(e) => setAssocSubjectType(e.target.value as SubjectType)}
                >
                  <option value="employee">Employee</option>
                  <option value="company">Company / Fleet</option>
                  <option value="visitor">Visitor</option>
                  <option value="contractor">Contractor / Vendor</option>
                  <option value="tenant">Tenant</option>
                </select>
              </div>
              <div>
                <Label htmlFor="assoc-subj-name">Person or Company Name</Label>
                <Input
                  id="assoc-subj-name"
                  value={assocSubjectName}
                  onChange={(e) => setAssocSubjectName(e.target.value)}
                  placeholder="Dr. Rajesh Sharma"
                  className="mt-1"
                  required
                />
              </div>
              <div>
                <Label htmlFor="assoc-role">Association Role</Label>
                <select
                  id="assoc-role"
                  className={`${opsSelect} mt-1`}
                  value={assocRole}
                  onChange={(e) => setAssocRole(e.target.value as AssociationRole)}
                >
                  <option value="owner">Owner</option>
                  <option value="primary_driver">Primary Driver</option>
                  <option value="authorized_driver">Authorized Driver</option>
                  <option value="fleet_custodian">Fleet Custodian</option>
                  <option value="temporary_user">Temporary Assignee</option>
                </select>
              </div>
              <div>
                <Label htmlFor="assoc-valid-until">Access Valid Until (Optional)</Label>
                <Input
                  id="assoc-valid-until"
                  type="date"
                  value={assocValidUntil}
                  onChange={(e) => setAssocValidUntil(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={assocReplaceRole}
                onChange={(e) => setAssocReplaceRole(e.target.checked)}
              />
              Transfer / archive existing active record for this role (preserves history)
            </label>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="gap-1.5">
                <Plus className="size-4" />
                Save Association
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleExternalVerify()}
                disabled={isVerifying}
              >
                <ShieldCheck className="size-4" />
                {isVerifying ? "Checking API…" : "Verify Registration API"}
              </Button>
            </div>

            {verifyResult && (
              <div className="rounded-lg border border-border bg-ops-panel/70 p-3 text-xs">
                <p className="font-semibold">
                  External Verification ({verifyResult.provider}):{" "}
                  <span className="uppercase">{verifyResult.status}</span>
                </p>
                <p className="mt-1 text-muted-foreground">{verifyResult.message}</p>
              </div>
            )}
          </form>

          <section className={`${opsPanel} space-y-3`}>
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-base font-semibold">
                <History className="size-4 text-primary" />
                Vehicle Associations &amp; Ownership History ({vehicleAssociations.length})
              </h2>
            </div>
            {vehicleAssociations.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No N:M vehicle associations added yet. Link drivers or companies on the left.
              </p>
            ) : (
              <ul className="max-h-96 divide-y divide-border overflow-y-auto text-xs">
                {vehicleAssociations.map((a) => {
                  const meta = vehicleMetaByPlate[compactPlateKey(a.normalizedPlate)];
                  return (
                    <li key={a.id} className="flex items-start justify-between gap-3 py-2.5">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {onSelectVehicle ? (
                            <button
                              type="button"
                              onClick={() => onSelectVehicle(a.normalizedPlate)}
                              className="font-mono font-bold text-primary hover:underline"
                            >
                              {a.normalizedPlate}
                            </button>
                          ) : (
                            <span className="font-mono font-bold">{a.normalizedPlate}</span>
                          )}
                          {meta && (
                            <Badge variant="outline" className="text-[10px]">
                              {meta.vehicleClass}
                            </Badge>
                          )}
                          <Badge
                            variant={a.isActive ? "default" : "secondary"}
                            className="text-[10px]"
                          >
                            {a.isActive ? "Active" : "Historical / Revoked"}
                          </Badge>
                        </div>
                        <p className="font-medium">
                          {a.subjectName} ({a.subjectType} · {a.associationRole.replace(/_/g, " ")})
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Valid {a.validFrom.slice(0, 10)}
                          {a.validUntil ? ` → ${a.validUntil.slice(0, 10)}` : " (Open)"} ·{" "}
                          {a.changeReason}
                        </p>
                      </div>
                      {a.isActive && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            revokeVehicleAssociation(
                              a.id,
                              "Revoked by administrator",
                              currentUser?.fullName ?? "Administrator",
                            );
                            toast.success("Association revoked and preserved in history.");
                          }}
                        >
                          Revoke
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* 2. EMPLOYEES */}
      {tab === "employees" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form onSubmit={handleAddEmployee} className={`${opsPanel} space-y-3`}>
            <h2 className="text-base font-semibold">Add Employee Master Record</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="emp-code">Employee ID</Label>
                <Input
                  id="emp-code"
                  value={empCode}
                  onChange={(e) => setEmpCode(e.target.value)}
                  placeholder="EMP-204"
                  className="mt-1 font-mono"
                  required
                />
              </div>
              <div>
                <Label htmlFor="emp-name">Full Name</Label>
                <Input
                  id="emp-name"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder="Priya Nair"
                  className="mt-1"
                  required
                />
              </div>
              <div>
                <Label htmlFor="emp-dept">Department</Label>
                <Input
                  id="emp-dept"
                  value={empDept}
                  onChange={(e) => setEmpDept(e.target.value)}
                  placeholder="Engineering / Security"
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="emp-email">Work Email</Label>
                <Input
                  id="emp-email"
                  type="email"
                  value={empEmail}
                  onChange={(e) => setEmpEmail(e.target.value)}
                  placeholder="priya@company.com"
                  className="mt-1"
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="emp-phone">Contact Phone</Label>
                <Input
                  id="emp-phone"
                  value={empPhone}
                  onChange={(e) => setEmpPhone(e.target.value)}
                  placeholder="9840123456"
                  className="mt-1"
                />
              </div>
            </div>
            <Button type="submit" className="gap-1.5">
              <Plus className="size-4" /> Save Employee
            </Button>
          </form>

          <section className={`${opsPanel} space-y-3`}>
            <h2 className="text-base font-semibold">Employee Directory ({employees.length})</h2>
            {employees.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No employees added yet. Add individually or use Bulk CSV Import.
              </p>
            ) : (
              <ul className="max-h-80 divide-y divide-border overflow-y-auto text-xs">
                {employees.map((e) => (
                  <li key={e.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-semibold">
                        <span className="font-mono text-primary">{e.employeeCode}</span> ·{" "}
                        {e.fullName}
                      </p>
                      <p className="text-muted-foreground">
                        {e.department} {e.email ? `· ${e.email}` : ""}
                      </p>
                    </div>
                    <Badge variant="outline">{e.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* 3. COMPANIES */}
      {tab === "companies" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form onSubmit={handleAddCompany} className={`${opsPanel} space-y-3`}>
            <h2 className="text-base font-semibold">Add Company / Tenant / Vendor Organization</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="comp-name">Company Name</Label>
                <Input
                  id="comp-name"
                  value={compName}
                  onChange={(e) => setCompName(e.target.value)}
                  placeholder="Acme Logistics Pvt Ltd"
                  className="mt-1"
                  required
                />
              </div>
              <div>
                <Label htmlFor="comp-type">Category</Label>
                <select
                  id="comp-type"
                  className={`${opsSelect} mt-1`}
                  value={compType}
                  onChange={(e) =>
                    setCompType(e.target.value as "client" | "tenant" | "contractor" | "vendor")
                  }
                >
                  <option value="client">Client</option>
                  <option value="tenant">Tenant</option>
                  <option value="contractor">Contractor Firm</option>
                  <option value="vendor">Vendor / Supplier</option>
                </select>
              </div>
              <div>
                <Label htmlFor="comp-contact">Primary Contact</Label>
                <Input
                  id="comp-contact"
                  value={compContact}
                  onChange={(e) => setCompContact(e.target.value)}
                  placeholder="Contact Person"
                  className="mt-1"
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="comp-phone">Contact Phone</Label>
                <Input
                  id="comp-phone"
                  value={compPhone}
                  onChange={(e) => setCompPhone(e.target.value)}
                  placeholder="+91 98400 11223"
                  className="mt-1"
                />
              </div>
            </div>
            <Button type="submit" className="gap-1.5">
              <Plus className="size-4" /> Save Company
            </Button>
          </form>

          <section className={`${opsPanel} space-y-3`}>
            <h2 className="text-base font-semibold">Registered Companies ({companies.length})</h2>
            {companies.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No companies or tenants registered yet.
              </p>
            ) : (
              <ul className="max-h-80 divide-y divide-border overflow-y-auto text-xs">
                {companies.map((c) => (
                  <li key={c.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-semibold">{c.name}</p>
                      <p className="text-muted-foreground">
                        {c.companyType} {c.contactName ? `· ${c.contactName}` : ""}
                      </p>
                    </div>
                    <Badge variant="outline">{c.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* 4. CONTRACTORS */}
      {tab === "contractors" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form onSubmit={handleAddContractor} className={`${opsPanel} space-y-3`}>
            <h2 className="text-base font-semibold">Add Contractor / Vendor Personnel</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="cont-name">Full Name</Label>
                <Input
                  id="cont-name"
                  value={contName}
                  onChange={(e) => setContName(e.target.value)}
                  className="mt-1"
                  required
                />
              </div>
              <div>
                <Label htmlFor="cont-company">Contractor / Vendor Firm</Label>
                <Input
                  id="cont-company"
                  value={contCompany}
                  onChange={(e) => setContCompany(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="cont-phone">Mobile Number</Label>
                <Input
                  id="cont-phone"
                  value={contPhone}
                  onChange={(e) => setContPhone(e.target.value)}
                  className="mt-1"
                  required
                />
              </div>
              <div>
                <Label htmlFor="cont-lic">Licence Last 4 Only</Label>
                <Input
                  id="cont-lic"
                  maxLength={4}
                  value={contLic4}
                  onChange={(e) => setContLic4(e.target.value)}
                  placeholder="92AB"
                  className="mt-1 font-mono uppercase"
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="cont-until">Work / Permit Valid Until</Label>
                <Input
                  id="cont-until"
                  type="date"
                  value={contValidUntil}
                  onChange={(e) => setContValidUntil(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>
            <Button type="submit" className="gap-1.5">
              <Plus className="size-4" /> Save Contractor
            </Button>
          </form>

          <section className={`${opsPanel} space-y-3`}>
            <h2 className="text-base font-semibold">
              Contractors &amp; Vendors ({contractors.length})
            </h2>
            {contractors.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                No contractor master records yet.
              </p>
            ) : (
              <ul className="max-h-80 divide-y divide-border overflow-y-auto text-xs">
                {contractors.map((c) => (
                  <li key={c.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-semibold">
                        {c.fullName} · {c.companyName}
                      </p>
                      <p className="text-muted-foreground">
                        Valid until {c.validUntil || "Open"} · Licence ••••{c.licenceLast4 || "N/A"}
                      </p>
                    </div>
                    <Badge variant="outline">{c.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* 5. BULK CSV IMPORT */}
      {tab === "bulk" && (
        <section className={`${opsPanel} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">
                Bulk Employee &amp; Vehicle Import (Validation + Deduplication)
              </h2>
              <p className="text-xs text-muted-foreground">
                {bulkKind === "employees"
                  ? "Columns: employee_code, full_name, department, designation, email, phone"
                  : "Columns: plate_number, vehicle_class, vehicle_type, vehicle_color, make, model, owner_name, contact, department"}
              </p>
            </div>
            <div className="flex gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={bulkKind === "employees" ? "default" : "outline"}
                onClick={() => {
                  setBulkKind("employees");
                  setBulkPreview(null);
                }}
              >
                <Users className="size-3.5" /> Employees CSV
              </Button>
              <Button
                type="button"
                size="sm"
                variant={bulkKind === "vehicles" ? "default" : "outline"}
                onClick={() => {
                  setBulkKind("vehicles");
                  setBulkPreview(null);
                }}
              >
                <Car className="size-3.5" /> Vehicles CSV
              </Button>
            </div>
          </div>

          <textarea
            aria-label="Bulk CSV Input"
            rows={7}
            value={bulkCsv}
            onChange={(e) => setBulkCsv(e.target.value)}
            placeholder={
              bulkKind === "employees"
                ? "employee_code,full_name,department,designation,email,phone\nEMP-101,Arjun Mehta,Operations,Manager,arjun@corp.in,9840111222"
                : "plate_number,vehicle_class,vehicle_type,vehicle_color,make,model,owner_name,contact,department\nTN 09 CK 4455,Employee,SUV,White,Toyota,Innova,Arjun Mehta,9840111222,Operations"
            }
            className="w-full rounded-lg border border-border bg-background p-3 font-mono text-xs"
          />

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleValidateBulk}
              className="gap-1.5"
            >
              <CheckCircle2 className="size-4" /> Validate Dry-Run
            </Button>
            <Button type="button" onClick={handleCommitBulk} className="gap-1.5">
              <Upload className="size-4" /> Commit Valid Rows
            </Button>
            {bulkPreview &&
              (bulkPreview.errors.length > 0 || bulkPreview.duplicateRows.length > 0) && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={downloadErrorReport}
                  className="gap-1.5"
                >
                  <Download className="size-4" /> Download Error Report CSV
                </Button>
              )}
          </div>

          {bulkPreview && (
            <div className="space-y-2 rounded-lg border border-border bg-ops-panel/60 p-3 text-xs">
              <p className="font-semibold">
                Total Rows: {bulkPreview.totalRows} · Valid: {bulkPreview.validRecords.length} ·
                Duplicates: {bulkPreview.duplicateRows.length} · Errors: {bulkPreview.errors.length}
              </p>
              {bulkPreview.duplicateRows.slice(0, 5).map((d) => (
                <p key={`dup-${d.rowNumber}`} className="text-amber-600 dark:text-amber-300">
                  Row {d.rowNumber} Duplicate ({d.key}): {d.reason}
                </p>
              ))}
              {bulkPreview.errors.slice(0, 5).map((err) => (
                <p key={`err-${err.rowNumber}-${err.field}`} className="text-destructive">
                  Row {err.rowNumber} [{err.field}]: {err.reason}
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 6. ORGANIZATION OPERATING HOURS, HOLIDAYS & ESCALATION */}
      {tab === "org" && (
        <section className={`${opsPanel} space-y-4`}>
          <h2 className="text-base font-semibold">
            Organization Policy Profile: {activeOrganization.name}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label htmlFor="org-wk-start">Weekday Operating Start</Label>
              <Input
                id="org-wk-start"
                type="time"
                value={activeOrganization.operatingHours.weekdayStart}
                onChange={(e) =>
                  updateOrganization(activeOrganization.id, {
                    operatingHours: {
                      ...activeOrganization.operatingHours,
                      weekdayStart: e.target.value,
                    },
                  })
                }
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="org-wk-end">Weekday Operating End</Label>
              <Input
                id="org-wk-end"
                type="time"
                value={activeOrganization.operatingHours.weekdayEnd}
                onChange={(e) =>
                  updateOrganization(activeOrganization.id, {
                    operatingHours: {
                      ...activeOrganization.operatingHours,
                      weekdayEnd: e.target.value,
                    },
                  })
                }
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="org-ret-vis">Visitor Retention (Days, DPDP)</Label>
              <Input
                id="org-ret-vis"
                type="number"
                min={7}
                max={3650}
                value={activeOrganization.retentionDaysVisitors}
                onChange={(e) =>
                  updateOrganization(activeOrganization.id, {
                    retentionDaysVisitors: Math.max(7, Number(e.target.value) || 90),
                  })
                }
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="org-ret-det">Detection Media Retention (Days)</Label>
              <Input
                id="org-ret-det"
                type="number"
                min={7}
                max={3650}
                value={activeOrganization.retentionDaysDetections}
                onChange={(e) =>
                  updateOrganization(activeOrganization.id, {
                    retentionDaysDetections: Math.max(7, Number(e.target.value) || 30),
                  })
                }
                className="mt-1"
              />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-border p-3 text-xs">
              <h3 className="font-semibold">Escalation Matrix</h3>
              <ul className="mt-2 space-y-1.5">
                {activeOrganization.escalationMatrix.map((esc) => (
                  <li key={esc.level} className="flex justify-between">
                    <span>
                      L{esc.level}: {esc.role} ({esc.contactName})
                    </span>
                    <span className="font-mono text-muted-foreground">
                      +{esc.escalateAfterMinutes}m · {esc.phone}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-border p-3 text-xs">
              <h3 className="font-semibold">
                Holiday Calendar ({activeOrganization.holidayCalendar.length})
              </h3>
              <ul className="mt-2 space-y-1">
                {activeOrganization.holidayCalendar.map((h) => (
                  <li key={h.date} className="flex justify-between">
                    <span>{h.name}</span>
                    <span className="font-mono text-muted-foreground">{h.date}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
