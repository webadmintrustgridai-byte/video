import {
  Building2,
  Car,
  KeyRound,
  Network,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/anpr/auth-context";
import { ROLE_DEFINITIONS } from "@/lib/anpr/auth-types";
import {
  COMPANY_WORD,
  readCompanyVehicles,
  VEHICLE_SAMPLE,
  type CompanyVehicle,
} from "@/lib/anpr/company-vehicles";
import { tableOf } from "@/lib/anpr/detail-table";
import { useFacilities } from "@/lib/anpr/facility-context";
import { useMasterData } from "@/lib/anpr/master-data-context";
import {
  compactPlateKey,
  isAssociationCurrentlyValid,
  readEmployeeRows,
} from "@/lib/anpr/master-data-engine";
import type { EmployeeMasterRecord } from "@/lib/anpr/master-data-types";
import { useRegistry } from "@/lib/anpr/registry-context";
import { loadStaff } from "@/lib/anpr/shared-store";
import { getSupabaseClient } from "@/lib/anpr/supabase-client";
import { VEHICLE_COLORS, VEHICLE_TYPES } from "@/lib/anpr/vehicle-file";

import { Field, Problem } from "./form-field";
import {
  EmptyState,
  opsPanel,
  opsSelect,
  opsTableBox,
  opsTableHead,
  PageHeader,
  StatRow,
} from "./ops-ui";
import { ListFile } from "./setup-parts";
import { VehicleCheck } from "./vehicle-check";

const EMPLOYEE_SAMPLE = [
  ["Employee ID", "Name", "Department", "Role", "Manager ID", "Email", "Phone"],
  [
    "EMP-001",
    "Example Manager",
    "Production",
    "Plant manager",
    "",
    "manager@example.com",
    "9876543210",
  ],
  [
    "EMP-002",
    "Example Person",
    "Production",
    "Technician",
    "EMP-001",
    "person@example.com",
    "9876543211",
  ],
];
const LIST_LIMIT = 200;
const working = (e: EmployeeMasterRecord) => e.status !== "OFFBOARDED";
const sameCode = (a = "", b = "") => a.trim().toUpperCase() === b.trim().toUpperCase();

function SearchBox({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
}) {
  return (
    <div className="relative w-full sm:w-72">
      <Search
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        aria-label={label}
        placeholder={label}
        className="h-10 pl-9"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

/** One person and everybody who reports to them. */
function Branch({
  person,
  all,
  level,
}: {
  person: EmployeeMasterRecord;
  all: EmployeeMasterRecord[];
  level: number;
}) {
  const team = all.filter(
    (e) => e.id !== person.id && sameCode(e.managerCode, person.employeeCode),
  );
  const line = (
    <>
      <span className="font-medium">{person.fullName}</span>{" "}
      <span className="text-muted-foreground">
        {[person.designation, person.department, person.employeeCode].filter(Boolean).join(" · ")}
      </span>
    </>
  );
  if (team.length === 0) return <li className="break-words py-1.5 text-sm">{line}</li>;
  return (
    <li className="py-1 text-sm">
      <details open={level < 1}>
        <summary className="cursor-pointer break-words py-1">
          {line} <span className="font-semibold text-primary">({team.length})</span>
        </summary>
        <ul className="ml-2 border-l-2 border-primary/25 pl-3 sm:ml-4 sm:pl-4">
          {team.map((e) => (
            <Branch key={e.id} person={e} all={all} level={level + 1} />
          ))}
        </ul>
      </details>
    </li>
  );
}

/** Whether giving this person this manager would make them their own manager in the end. */
function isLoop(code: string, managerCode: string, all: EmployeeMasterRecord[]) {
  let next: string | undefined = managerCode;
  for (let i = 0; next && i <= all.length; i++) {
    if (sameCode(next, code)) return true;
    next = all.find((e) => sameCode(e.employeeCode, next))?.managerCode;
  }
  return false;
}

/** Everyone who works here, and who reports to whom. */
export function Employees() {
  const { employees, activeOrganization, bulkAddEmployees, addEmployee, updateEmployee } =
    useMasterData();
  const { facilities } = useFacilities();
  const [editing, setEditing] = useState<Partial<EmployeeMasterRecord> | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  const here = employees.filter(working);
  const codes = new Set(here.map((e) => e.employeeCode.toUpperCase()));
  const leads = new Set(here.map((e) => e.managerCode?.toUpperCase()).filter(Boolean));
  const managers = here.filter((e) => leads.has(e.employeeCode.toUpperCase()));
  const departments = [...new Set(here.map((e) => e.department).filter(Boolean))].sort();
  const top = here.filter((e) => !e.managerCode || !codes.has(e.managerCode.toUpperCase()));
  const lost = here.filter((e) => e.managerCode && !codes.has(e.managerCode.toUpperCase()));
  const nameOf = (code = "") =>
    employees.find((e) => sameCode(e.employeeCode, code))?.fullName ?? code;
  const table = (list: EmployeeMasterRecord[]) =>
    tableOf(list, [
      ["Employee ID", (e) => e.employeeCode],
      ["Name", (e) => e.fullName],
      ["Department", (e) => e.department],
      ["Role", (e) => e.designation],
      ["Manager", (e) => nameOf(e.managerCode)],
      ["Email", (e) => e.email],
      ["Phone", (e) => e.phone],
      ["Location", (e) => facilities.find((f) => f.id === e.locationId)?.name ?? ""],
    ]);
  const typed = search.trim().toLowerCase();
  const found = here.filter((e) =>
    [e.employeeCode, e.fullName, e.department, e.designation].some((t) =>
      t.toLowerCase().includes(typed),
    ),
  );

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const code = text("code").toUpperCase();
    const manager = text("manager").toUpperCase();
    if (employees.some((e) => e.id !== editing?.id && sameCode(e.employeeCode, code))) {
      return setError("Another employee already has this ID");
    }
    if (manager && !employees.some((e) => sameCode(e.employeeCode, manager))) {
      return setError("No employee has this manager ID. Add the manager first");
    }
    if (manager && isLoop(code, manager, employees)) {
      return setError("This person cannot be above their own manager");
    }
    const next = {
      employeeCode: code,
      fullName: text("name"),
      department: text("department"),
      designation: text("role"),
      managerCode: manager,
      email: text("email"),
      phone: text("phone"),
      locationId: text("site"),
      status: text("status") as EmployeeMasterRecord["status"],
    };
    if (editing?.id) updateEmployee(editing.id, next);
    else addEmployee({ ...next, companyId: null, canApproveVisitors: true });
    setEditing(null);
    toast.success("Employee saved");
  };
  const box = (
    name: string,
    label: string,
    value = "",
    props: React.ComponentProps<"input"> = {},
  ) => (
    <Field name={`emp-${name}`} label={label}>
      <Input
        id={`reg-emp-${name}`}
        name={name}
        className="h-11"
        maxLength={100}
        defaultValue={value}
        {...props}
      />
    </Field>
  );
  const start = (person: Partial<EmployeeMasterRecord>) => {
    setError(null);
    setEditing(person);
  };

  return (
    <>
      <PageHeader
        title="Employees & structure"
        description="Who works here, their IDs, and who reports to whom."
        action={
          <Button type="button" onClick={() => start({})}>
            <Plus className="size-4" aria-hidden="true" />
            Add an employee
          </Button>
        }
      />
      <StatRow
        label="Employees"
        stats={[
          {
            label: "Employees added",
            value: activeOrganization.headcount
              ? `${here.length} of ${activeOrganization.headcount}`
              : here.length,
            icon: Users,
            tone: "navy",
            details: () => table(here),
          },
          {
            label: "Departments",
            value: departments.length,
            icon: Building2,
            details: () =>
              tableOf(departments, [
                ["Department", (d) => d],
                ["Employees", (d) => here.filter((e) => e.department === d).length],
              ]),
          },
          {
            label: "Managers",
            value: managers.length,
            icon: Network,
            details: () => table(managers),
          },
          {
            label: "Manager ID not found",
            value: lost.length,
            icon: UserRound,
            tone: lost.length > 0 ? "warning" : "default",
            details: () => table(lost),
          },
        ]}
      />
      <ListFile
        title="Upload your employee list"
        thing="employee"
        sample={EMPLOYEE_SAMPLE}
        read={(rows) => {
          const result = readEmployeeRows(
            rows,
            employees,
            activeOrganization.id,
            facilities[0]?.id ?? "",
          );
          if (result.errors[0]?.field === "headers" || result.errors[0]?.field === "file") {
            throw new Error(
              'The file needs the headings "Employee ID" and "Name", with people below them',
            );
          }
          return {
            ready: result.validRecords,
            problems: [
              ...result.errors.map((e) => ({
                row: e.rowNumber,
                name: e.value || "empty",
                reason: e.reason,
              })),
              ...result.duplicateRows.map((d) => ({
                row: d.rowNumber,
                name: d.key,
                reason: d.reason,
              })),
            ].sort((a, b) => a.row - b.row),
          };
        }}
        onAdd={(list) => {
          bulkAddEmployees(list);
          toast.success(`${list.length} employees added`);
        }}
      />
      {here.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No employees yet"
          description="Upload your list, or add people one by one. Without it the system cannot tell an employee from a visitor."
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[1fr_1.4fr]">
          <section aria-label="Structure" className={opsPanel}>
            <h2 className="text-base font-semibold">Structure</h2>
            <p className="text-sm text-muted-foreground">Press a manager to see the team.</p>
            <ul className="mt-2 max-h-[32rem] overflow-y-auto">
              {top.slice(0, LIST_LIMIT).map((e) => (
                <Branch key={e.id} person={e} all={here} level={0} />
              ))}
            </ul>
          </section>
          <section aria-label="Employee list" className={opsPanel}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Employee list</h2>
              <SearchBox
                label="Search name, ID or department"
                value={search}
                onChange={setSearch}
              />
            </div>
            <div className={opsTableBox}>
              <table className="w-full min-w-[36rem] text-left text-sm">
                <thead className={opsTableHead}>
                  <tr>
                    {["Name", "Department", "Manager", ""].map((h) => (
                      <th key={h} scope="col" className="px-3 py-2.5 font-medium">
                        {h || <span className="sr-only">Change</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {found.slice(0, LIST_LIMIT).map((e) => (
                    <tr key={e.id}>
                      <td className="px-3 py-2.5">
                        <span className="block font-medium">{e.fullName}</span>
                        <span className="text-xs text-muted-foreground">{e.employeeCode}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        {e.department}
                        <span className="block text-xs text-muted-foreground">{e.designation}</span>
                      </td>
                      <td className="px-3 py-2.5">{nameOf(e.managerCode) || "None"}</td>
                      <td className="px-3 py-2.5 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Change ${e.fullName}`}
                          onClick={() => start(e)}
                        >
                          Change
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {found.length > LIST_LIMIT && (
              <p className="mt-2 text-sm text-muted-foreground">
                The first {LIST_LIMIT} of {found.length}. Search to find the others.
              </p>
            )}
          </section>
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(isOpen) => !isOpen && setEditing(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Change the employee" : "Add an employee"}</DialogTitle>
            <DialogDescription>Only the ID, name and department are needed.</DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {box("code", "Employee ID", editing?.employeeCode, { required: true, maxLength: 40 })}
              {box("name", "Full name", editing?.fullName, { required: true, minLength: 2 })}
              {box("department", "Department", editing?.department, {
                required: true,
                list: "emp-departments",
              })}
              {box("role", "Role", editing?.designation)}
              {box("manager", "Manager's employee ID", editing?.managerCode, {
                list: "emp-managers",
              })}
              <Field name="emp-site" label="Location">
                <select
                  id="reg-emp-site"
                  name="site"
                  className={`${opsSelect} h-11`}
                  defaultValue={editing?.locationId ?? facilities[0]?.id}
                >
                  <option value="">Every location</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </Field>
              {box("email", "Email", editing?.email, { type: "email" })}
              {box("phone", "Phone", editing?.phone, { type: "tel" })}
              <Field name="emp-status" label="Status">
                <select
                  id="reg-emp-status"
                  name="status"
                  className={`${opsSelect} h-11`}
                  defaultValue={editing?.status ?? "ACTIVE"}
                >
                  <option value="ACTIVE">Works here</option>
                  <option value="ON_LEAVE">On leave</option>
                  <option value="OFFBOARDED">Left the company</option>
                </select>
              </Field>
            </div>
            <datalist id="emp-departments">
              {departments.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
            <PeopleOptions id="emp-managers" people={here} />
            <Problem text={error} />
            <Button type="submit" className="h-11 w-full">
              Save employee
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

const PeopleOptions = ({ id, people }: { id: string; people: EmployeeMasterRecord[] }) => (
  <datalist id={id}>
    {people.slice(0, 1000).map((e) => (
      <option key={e.id} value={e.employeeCode}>
        {e.fullName}
      </option>
    ))}
  </datalist>
);

/** Vehicles of employees and of the company, so the gate knows them. */
export function CompanyVehicles() {
  const {
    employees,
    activeOrganization,
    vehicleAssociations,
    addVehicleAssociation,
    revokeVehicleAssociation,
    upsertVehicleMeta,
  } = useMasterData();
  const { vehicles, addVehicles, updateVehicle } = useRegistry();
  const me = useAuth().currentUser?.fullName ?? "Admin";
  const [isAdding, setIsAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  const linked = vehicleAssociations.filter(
    (a) =>
      (a.subjectType === "employee" || a.subjectType === "company") &&
      isAssociationCurrentlyValid(a),
  );
  const rows = linked.map((a) => {
    const person = employees.find((e) => e.id === a.subjectId);
    const vehicle = vehicles.find(
      (v) => compactPlateKey(v.normalizedPlate) === compactPlateKey(a.normalizedPlate),
    );
    return {
      link: a,
      vehicle,
      plate: vehicle?.registrationNumber ?? a.normalizedPlate,
      isCompany: a.subjectType === "company",
      who: a.subjectType === "company" ? "Company vehicle" : (person?.fullName ?? a.subjectName),
      code: person?.employeeCode ?? "",
      department: person?.department ?? "",
      type: [vehicle?.vehicleColor, vehicle?.vehicleType]
        .filter((t) => t && t !== "Unknown")
        .join(" "),
    };
  });
  type VehicleRow = (typeof rows)[number];
  const table = (list: VehicleRow[]) =>
    tableOf(list, [
      ["Number plate", (r) => r.plate],
      ["Belongs to", (r) => r.who],
      ["Employee ID", (r) => r.code],
      ["Department", (r) => r.department],
      ["Vehicle", (r) => r.type],
    ]);
  const typed = search.trim().toLowerCase();
  const found = rows.filter((r) =>
    [r.plate, compactPlateKey(r.plate), r.who, r.code, r.department].some((t) =>
      t.toLowerCase().includes(typed),
    ),
  );

  const add = (list: CompanyVehicle[]) => {
    // A vehicle that was registered before only gets its owner now.
    const known = new Set(
      vehicles.filter((v) => v.status === "Active").map((v) => compactPlateKey(v.normalizedPlate)),
    );
    const fresh = list.filter((v) => !known.has(compactPlateKey(v.vehicle.normalizedPlate)));
    if (fresh.length > 0) addVehicles(fresh.map((v) => v.vehicle));
    for (const { vehicle, employee } of list) {
      addVehicleAssociation({
        vehicleId: `VEH-${compactPlateKey(vehicle.normalizedPlate)}`,
        normalizedPlate: vehicle.normalizedPlate,
        subjectType: employee ? "employee" : "company",
        subjectId: employee?.id ?? activeOrganization.id,
        subjectName: employee?.fullName ?? activeOrganization.name,
        associationRole: employee ? "owner" : "fleet_custodian",
        source: employee ? "employee_master" : "fleet_master",
        actorName: me,
      });
      upsertVehicleMeta(vehicle.normalizedPlate, {
        vehicleClass: employee ? "Employee" : "Company-owned",
        registrationSource: employee ? "employee_master" : "fleet_master",
        vehicleType: vehicle.vehicleType,
        vehicleColor: vehicle.vehicleColor,
      });
    }
    toast.success(`${list.length} ${list.length === 1 ? "vehicle" : "vehicles"} added`);
  };
  const read = (sheet: string[][]) => {
    const result = readCompanyVehicles(
      sheet,
      linked.map((a) => a.normalizedPlate),
      employees.filter(working),
      activeOrganization.name,
    );
    return {
      ready: result.ready,
      problems: result.problems.map((p) => ({ row: p.row, name: p.plate, reason: p.reason })),
    };
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const { ready, problems } = read([
      ["Plate Number", "Employee ID", "Vehicle Type", "Vehicle Color"],
      [text("plate"), text("owner"), text("type"), text("color")],
    ]);
    if (problems[0]) return setError(problems[0].reason);
    add(ready);
    setIsAdding(false);
  };
  const remove = (row: VehicleRow) => {
    revokeVehicleAssociation(row.link.id, "Removed in Setup", me);
    if (row.vehicle) void updateVehicle(row.vehicle.id, { status: "Revoked" });
  };

  return (
    <>
      <PageHeader
        title="Employee & company vehicles"
        description="The gate uses this list to tell an employee's vehicle from a visitor's."
        action={
          <Button
            type="button"
            onClick={() => {
              setError(null);
              setIsAdding(true);
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            Add a vehicle
          </Button>
        }
      />
      <StatRow
        label="Vehicles"
        stats={[
          {
            label: "Vehicles added",
            value: rows.length,
            icon: Car,
            tone: "navy",
            details: () => table(rows),
          },
          {
            label: "Of employees",
            value: rows.filter((r) => !r.isCompany).length,
            icon: UserRound,
            details: () => table(rows.filter((r) => !r.isCompany)),
          },
          {
            label: "Of the company",
            value: rows.filter((r) => r.isCompany).length,
            icon: Building2,
            details: () => table(rows.filter((r) => r.isCompany)),
          },
        ]}
      />
      <VehicleCheck />
      <ListFile
        title="Upload your vehicle list"
        thing="vehicle"
        sample={VEHICLE_SAMPLE}
        read={read}
        onAdd={add}
      />
      {rows.length === 0 ? (
        <EmptyState
          icon={Car}
          title="No vehicles yet"
          description="Add the employees first, then their vehicles."
        />
      ) : (
        <section aria-label="Vehicle list" className={opsPanel}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Vehicle list</h2>
            <SearchBox label="Search plate, name or ID" value={search} onChange={setSearch} />
          </div>
          <div className={opsTableBox}>
            <table className="w-full min-w-[34rem] text-left text-sm">
              <thead className={opsTableHead}>
                <tr>
                  {["Number plate", "Belongs to", "Vehicle", ""].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2.5 font-medium">
                      {h || <span className="sr-only">Remove</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {found.slice(0, LIST_LIMIT).map((r) => (
                  <tr key={r.link.id}>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold">
                      {r.plate}
                    </td>
                    <td className="px-3 py-2.5">
                      {r.who}
                      <span className="block text-xs text-muted-foreground">
                        {[r.code, r.department].filter(Boolean).join(" · ")}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">{r.type}</td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Remove ${r.plate}`}
                        onClick={() => remove(r)}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <Dialog open={isAdding} onOpenChange={setIsAdding}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a vehicle</DialogTitle>
            <DialogDescription>
              For a vehicle of the company, write {COMPANY_WORD} in place of the employee ID.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="space-y-4">
            <Field name="car-plate" label="Number plate">
              <Input
                id="reg-car-plate"
                name="plate"
                required
                maxLength={20}
                className="h-11 uppercase"
                placeholder="TN 09 CK 1482"
              />
            </Field>
            <Field name="car-owner" label="Employee ID or COMPANY">
              <Input
                id="reg-car-owner"
                name="owner"
                required
                maxLength={40}
                className="h-11"
                list="car-owners"
              />
            </Field>
            <PeopleOptions id="car-owners" people={employees.filter(working)} />
            <div className="grid grid-cols-2 gap-4">
              {(
                [
                  ["type", "Type", VEHICLE_TYPES],
                  ["color", "Colour", VEHICLE_COLORS],
                ] as const
              ).map(([name, label, choices]) => (
                <Field key={name} name={`car-${name}`} label={label}>
                  <select id={`reg-car-${name}`} name={name} className={`${opsSelect} h-11`}>
                    {choices.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
            <Problem text={error} />
            <Button type="submit" className="h-11 w-full">
              Save vehicle
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

const SECURITY_ROLES = [
  "Security head",
  "Shift supervisor",
  "Control room operator",
  "Gate guard",
  "Emergency contact",
];

/** Which email addresses can sign in, and as what. Null when this cannot be known here. */
function useLogins() {
  const { mode, hasRole } = useAuth();
  const allowed = mode === "shared" && hasRole("admin");
  const [logins, setLogins] = useState<Map<string, string> | null>(null);
  useEffect(() => {
    const client = allowed ? getSupabaseClient() : null;
    if (!client) return;
    let isGone = false;
    loadStaff(client).then(
      (staff) => {
        if (isGone) return;
        setLogins(
          new Map(
            staff
              .filter((s) => s.isActive)
              .map((s) => [s.email.toLowerCase(), ROLE_DEFINITIONS[s.role].title]),
          ),
        );
      },
      () => setLogins(null),
    );
    return () => {
      isGone = true;
    };
  }, [allowed]);
  return logins;
}

/** The people who run security. Their logins are given on the next page. */
export function SecurityTeam({ onLogins }: { onLogins: () => void }) {
  const { activeOrganization, updateOrganization, employees } = useMasterData();
  const { facilities } = useFacilities();
  const logins = useLogins();
  const [isAdding, setIsAdding] = useState(false);
  const [code, setCode] = useState("");
  const [main, ...team] = activeOrganization.securityContacts;
  const person = employees.find((e) => sameCode(e.employeeCode, code));
  const saveTeam = (next: typeof team) =>
    updateOrganization(activeOrganization.id, {
      // The main contact belongs to the Company page.
      securityContacts: [main ?? { name: "", role: "Main contact", phone: "", email: "" }, ...next],
    });

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    saveTeam([
      ...team,
      {
        name: text("name"),
        role: text("role"),
        phone: text("phone"),
        email: text("email"),
        ...(text("site") ? { facilityId: text("site") } : {}),
      },
    ]);
    setIsAdding(false);
    setCode("");
    toast.success("Added to the security team");
  };

  return (
    <>
      <PageHeader
        title="Security team"
        description="The key people who handle security. Only people with a login can open the apps."
        action={
          <>
            <Button type="button" variant="outline" onClick={onLogins}>
              <KeyRound className="size-4" aria-hidden="true" />
              Give logins
            </Button>
            <Button type="button" onClick={() => setIsAdding(true)}>
              <Plus className="size-4" aria-hidden="true" />
              Add a person
            </Button>
          </>
        }
      />
      {team.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="Nobody in the security team yet"
          description="Add the security head first. They are told about major alerts."
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {team.map((p, i) => {
            const login = logins?.get(p.email.toLowerCase());
            return (
              <li
                key={`${p.name}-${p.email}-${i}`}
                className={`${opsPanel} flex items-start gap-3`}
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <ShieldCheck className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5 text-sm">
                  <h2 className="break-words text-base font-semibold">{p.name}</h2>
                  <p className="font-medium text-primary">{p.role}</p>
                  <p className="text-muted-foreground">
                    {facilities.find((f) => f.id === p.facilityId)?.name ?? "Every location"}
                  </p>
                  <p className="break-all text-muted-foreground">
                    {[p.phone, p.email].filter(Boolean).join(" · ")}
                  </p>
                  {logins && (
                    <p
                      className={
                        login
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-amber-800 dark:text-amber-300"
                      }
                    >
                      {login ? `Can sign in as ${login}` : "No login yet"}
                    </p>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => saveTeam(team.filter((_, n) => n !== i))}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={isAdding} onOpenChange={setIsAdding}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add a person</DialogTitle>
            <DialogDescription>Write an employee ID to fill in the rest.</DialogDescription>
          </DialogHeader>
          {/* A found employee fills the boxes again. */}
          <form key={person?.id ?? "new"} onSubmit={save} className="space-y-4">
            <Field name="sec-code" label="Employee ID (optional)">
              <Input
                id="reg-sec-code"
                className="h-11"
                list="sec-people"
                autoFocus={Boolean(person)}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
            <PeopleOptions id="sec-people" people={employees.filter(working)} />
            <Field name="sec-name" label="Name">
              <Input
                id="reg-sec-name"
                name="name"
                required
                maxLength={80}
                className="h-11"
                defaultValue={person?.fullName}
              />
            </Field>
            <Field name="sec-role" label="What they do">
              <select id="reg-sec-role" name="role" className={`${opsSelect} h-11`}>
                {SECURITY_ROLES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </Field>
            <Field name="sec-site" label="Location">
              <select id="reg-sec-site" name="site" className={`${opsSelect} h-11`}>
                <option value="">Every location</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field name="sec-phone" label="Phone">
              <Input
                id="reg-sec-phone"
                name="phone"
                type="tel"
                required
                maxLength={20}
                className="h-11"
                defaultValue={person?.phone}
              />
            </Field>
            <Field name="sec-email" label="Email">
              <Input
                id="reg-sec-email"
                name="email"
                type="email"
                required
                maxLength={100}
                className="h-11"
                defaultValue={person?.email}
              />
            </Field>
            <Button type="submit" className="h-11 w-full">
              Add to the team
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
