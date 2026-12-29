import { Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/lib/anpr/auth-context";
import { useFacilities } from "@/lib/anpr/facility-context";
import type { FacilityLocation, ManufacturingFacility } from "@/lib/anpr/facility-types";
import { useSiteSafety } from "@/lib/anpr/site-safety-context";
import {
  APPROVAL_LABEL,
  EQUIPMENT_KINDS,
  indiaClock,
  PERMIT_KINDS,
  rulesOf,
  ZONE_PRESETS,
  zoneAccess,
  type ApprovalStep,
  type EscalationStep,
  type SiteRules,
} from "@/lib/anpr/site-rules";
import { newUuid } from "@/lib/anpr/uuid";

import { Field } from "./form-field";
import { opsPanel, opsSelect, PageHeader } from "./ops-ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TIMES = { from: "09:00", to: "18:00" };
/** "20" is a number, an empty box means no limit. */
const wholeOrNone = (text: string) =>
  text.trim() === "" ? null : Math.max(0, Math.round(Number(text)));
const lines = (text: string) => [
  ...new Set(
    text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
  ),
];

function Part({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={`${opsPanel} space-y-3 text-sm`}>
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {help && <p className="text-muted-foreground">{help}</p>}
      </div>
      {children}
    </section>
  );
}

function Tick({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-9 items-center gap-2.5">
      <input
        type="checkbox"
        className="size-5 shrink-0 accent-primary"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

function Ticks<T extends string>({
  all,
  value,
  onChange,
}: {
  all: readonly T[];
  value: readonly T[];
  onChange: (value: T[]) => void;
}) {
  return (
    <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-4">
      {all.map((item) => (
        <Tick
          key={item}
          label={item}
          checked={value.includes(item)}
          onChange={(on) => onChange(all.filter((x) => (x === item ? on : value.includes(x))))}
        />
      ))}
    </div>
  );
}

function FromTo({
  name,
  value,
  onChange,
}: {
  name: string;
  value: { from: string; to: string };
  onChange: (value: { from: string; to: string }) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        type="time"
        required
        aria-label={`${name} from`}
        className="w-32"
        value={value.from}
        onChange={(e) => onChange({ from: e.target.value, to: value.to })}
      />
      to
      <Input
        type="time"
        required
        aria-label={`${name} to`}
        className="w-32"
        value={value.to}
        onChange={(e) => onChange({ from: value.from, to: e.target.value })}
      />
    </div>
  );
}

/** What one site asks, allows and does when someone stays too long. */
export function SiteRulesTab() {
  const { facilities, selectedFacility } = useFacilities();
  const [chosen, setChosen] = useState("");
  const facility = selectedFacility ?? facilities.find((f) => f.id === chosen) ?? facilities[0];
  return (
    <div className="space-y-5" aria-label="Site Rules">
      <PageHeader
        title="Site Rules"
        description="Each site has its own form, hours, approvals, areas and alerts."
      />
      {!facility ? (
        <p className={opsPanel}>Add a location first, under Facilities &amp; Map.</p>
      ) : (
        <>
          {!selectedFacility && facilities.length > 1 && (
            <Field name="rules-site" label="Site">
              <select
                id="reg-rules-site"
                className={`${opsSelect} block h-11 w-full max-w-md`}
                value={facility.id}
                onChange={(e) => setChosen(e.target.value)}
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <RulesForm key={facility.id} facility={facility} />
        </>
      )}
    </div>
  );
}

function RulesForm({ facility }: { facility: ManufacturingFacility }) {
  const { updateFacility } = useFacilities();
  const { log } = useSiteSafety();
  const me = useAuth().currentUser?.fullName ?? "";
  const [rules, setRules] = useState<SiteRules>(() => rulesOf(facility));
  const [zones, setZones] = useState<FacilityLocation[]>(facility.locations);
  const [departments, setDepartments] = useState(() => rules.departments.join("\n"));
  const [ppe, setPpe] = useState(() => rules.compliance.ppe.join("\n"));
  const [isSaving, setIsSaving] = useState(false);

  const set = (change: Partial<SiteRules>) => setRules((r) => ({ ...r, ...change }));
  const setForm = (change: Partial<SiteRules["form"]>) =>
    set({ form: { ...rules.form, ...change } });
  /** A changed legal rule must be confirmed again before it is enforced. */
  const setLaw = (change: Partial<SiteRules["compliance"]>) =>
    set({ compliance: { ...rules.compliance, confirmedBy: "", confirmedOn: "", ...change } });
  const setStep = (id: string, change: Partial<EscalationStep>) =>
    set({ escalation: rules.escalation.map((s) => (s.id === id ? { ...s, ...change } : s)) });
  const setZone = (id: string, change: Partial<FacilityLocation>) =>
    setZones(zones.map((z) => (z.id === id ? { ...z, ...change } : z)));
  const unusedPresets = Object.keys(ZONE_PRESETS).filter((n) => !zones.some((z) => z.name === n));
  const addZone = (name: string) =>
    setZones([
      ...zones,
      {
        id: newUuid(),
        name,
        locationType: "Interior",
        buildingName: "",
        floorNumber: "",
        department: "",
        area: "",
        internalReference: "",
        externalReference: "",
        status: "ACTIVE",
        access: ZONE_PRESETS[name] ?? { open: false, permits: [], limit: null },
      },
    ]);
  const { compliance: law } = rules;

  async function handleSave() {
    if (zones.some((z) => !z.name.trim())) return void toast.error("Every area needs a name");
    for (const range of [rules.hours, law.contractorHours]) {
      if (range && !(range.from < range.to)) {
        return void toast.error("The closing time must be after the opening time");
      }
    }
    if (rules.hours && rules.hours.days.length === 0) {
      return void toast.error("Choose at least one day for visits");
    }
    const next: SiteRules = {
      ...rules,
      departments: lines(departments),
      hosts: rules.hosts.filter((h) => h.name.trim()),
      compliance: { ...law, ppe: lines(ppe) },
    };
    setIsSaving(true);
    await updateFacility({
      ...facility,
      rules: next,
      locations: zones,
      updatedAt: new Date().toISOString(),
    });
    setIsSaving(false);
    log("SETTINGS_UPDATE", "SITE", facility.id, `Site rules of ${facility.name} saved`);
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void handleSave();
      }}
    >
      <Part
        title="Registration form"
        help="Name, mobile number, company, purpose and ID are always asked."
      >
        <div className="grid gap-x-4 sm:grid-cols-2">
          {(
            [
              ["email", "Email is needed"],
              ["photo", "Photo is needed"],
              ["emergencyContact", "Ask for an emergency contact"],
              ["gender", "Ask for gender (only for headcounts, never to refuse someone)"],
              ["birthDate", "Ask for the date of birth"],
              ["tea", "Offer tea and snacks to every visitor"],
              ["meals", "Visitors may ask for breakfast, lunch or dinner"],
              ["listed", "Other sites' forms may offer this site"],
            ] as const
          ).map(([key, label]) => (
            <Tick
              key={key}
              label={label}
              checked={rules.form[key]}
              onChange={(on) => setForm({ [key]: on })}
            />
          ))}
        </div>
        <Field
          name="safetyText"
          label="Safety rules the person agrees to (empty: nothing to agree)"
        >
          <Textarea
            id="reg-safetyText"
            maxLength={1000}
            value={rules.form.safetyText}
            onChange={(e) => setForm({ safetyText: e.target.value })}
          />
        </Field>
      </Part>

      <Part title="Visiting hours" help="Emergency visits are always possible.">
        <Tick
          label="Visits only at fixed hours"
          checked={rules.hours !== null}
          onChange={(on) =>
            set({ hours: on ? { ...TIMES, days: [1, 2, 3, 4, 5, 6], slotMinutes: 30 } : null })
          }
        />
        {rules.hours && (
          <>
            <FromTo
              name="Visits"
              value={rules.hours}
              onChange={(v) => set({ hours: { ...rules.hours!, ...v } })}
            />
            <div className="flex flex-wrap gap-x-4">
              {DAYS.map((name, i) => (
                <Tick
                  key={name}
                  label={name}
                  checked={rules.hours!.days.includes(i + 1)}
                  onChange={(on) =>
                    set({
                      hours: {
                        ...rules.hours!,
                        days: [1, 2, 3, 4, 5, 6, 7].filter((d) =>
                          d === i + 1 ? on : rules.hours!.days.includes(d),
                        ),
                      },
                    })
                  }
                />
              ))}
            </div>
            <Field name="slot" label="A visit can start every">
              <select
                id="reg-slot"
                className={`${opsSelect} block w-full max-w-40`}
                value={rules.hours.slotMinutes}
                onChange={(e) =>
                  set({ hours: { ...rules.hours!, slotMinutes: Number(e.target.value) } })
                }
              >
                {[15, 30, 60].map((m) => (
                  <option key={m} value={m}>
                    {m} minutes
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        <Field
          name="maxInside"
          label="Most visitors and contractors inside at once (empty: no limit)"
        >
          <Input
            id="reg-maxInside"
            type="number"
            min={1}
            className="max-w-40"
            value={rules.maxInside ?? ""}
            onChange={(e) => set({ maxInside: wholeOrNone(e.target.value) })}
          />
        </Field>
      </Part>

      <Part
        title="Approval of visitors"
        help="Without a tick, visitors need no approval. Contractors always need it."
      >
        <div className="flex flex-wrap gap-x-6">
          {(Object.keys(APPROVAL_LABEL) as ApprovalStep[]).map((id) => (
            <Tick
              key={id}
              label={APPROVAL_LABEL[id]}
              checked={rules.approvals.includes(id)}
              onChange={(on) =>
                set({
                  approvals: (Object.keys(APPROVAL_LABEL) as ApprovalStep[]).filter((s) =>
                    s === id ? on : rules.approvals.includes(s),
                  ),
                })
              }
            />
          ))}
        </div>
        <p className="font-medium">Equipment a supervisor must allow first</p>
        <Ticks
          all={EQUIPMENT_KINDS}
          value={rules.equipmentApproval}
          onChange={(equipmentApproval) => set({ equipmentApproval })}
        />
      </Part>

      <Part title="Departments and people to meet">
        <Field name="departments" label="Departments, one on each line">
          <Textarea
            id="reg-departments"
            rows={5}
            value={departments}
            onChange={(e) => setDepartments(e.target.value)}
          />
        </Field>
        <p className="font-medium">People visitors meet</p>
        <p className="text-muted-foreground">
          Names and departments are shown on the form. Phone numbers are not.
        </p>
        {rules.hosts.map((h, i) => {
          const change = (patch: Partial<typeof h>) =>
            set({ hosts: rules.hosts.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
          return (
            <div key={i} className="flex flex-wrap gap-2">
              <Input
                aria-label={`Name of person ${i + 1}`}
                placeholder="Name"
                maxLength={80}
                className="min-w-36 flex-1"
                value={h.name}
                onChange={(e) => change({ name: e.target.value })}
              />
              <select
                aria-label={`Department of person ${i + 1}`}
                className={`${opsSelect} max-w-48`}
                value={h.department}
                onChange={(e) => change({ department: e.target.value })}
              >
                <option value="">Any department</option>
                {[...new Set([...lines(departments), ...(h.department ? [h.department] : [])])].map(
                  (d) => (
                    <option key={d}>{d}</option>
                  ),
                )}
              </select>
              <Input
                aria-label={`Mobile number of person ${i + 1}`}
                placeholder="Mobile number"
                type="tel"
                maxLength={16}
                className="max-w-40"
                value={h.phone}
                onChange={(e) => change({ phone: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove person ${i + 1}`}
                onClick={() => set({ hosts: rules.hosts.filter((_, n) => n !== i) })}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </div>
          );
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => set({ hosts: [...rules.hosts, { name: "", department: "", phone: "" }] })}
        >
          <Plus className="size-4" aria-hidden="true" />
          Add a person
        </Button>
      </Part>

      <Part
        title="Areas"
        help="An open area is for every visitor. For the others, it must be on the pass."
      >
        {zones.map((z) => {
          const access = zoneAccess(z);
          const setAccess = (patch: Partial<typeof access>) =>
            setZone(z.id, { access: { ...access, ...patch } });
          return (
            <details key={z.id} className="rounded-md border border-border p-3">
              <summary className="cursor-pointer font-medium">
                {z.name || "New area"}
                <span className="ml-2 font-normal text-muted-foreground">
                  {access.open ? "Open" : "On the pass only"}
                  {access.permits.length > 0 && `, needs ${access.permits.join(", ")}`}
                </span>
              </summary>
              <div className="mt-3 space-y-3">
                <Input
                  aria-label="Name of the area"
                  maxLength={80}
                  value={z.name}
                  onChange={(e) => setZone(z.id, { name: e.target.value })}
                />
                <div className="flex flex-wrap gap-x-6">
                  <Tick
                    label="Open to every visitor"
                    checked={access.open}
                    onChange={(open) => setAccess({ open })}
                  />
                  <Tick
                    label="Closed for now"
                    checked={z.status !== "ACTIVE"}
                    onChange={(closed) => setZone(z.id, { status: closed ? "INACTIVE" : "ACTIVE" })}
                  />
                </div>
                <p className="font-medium">Permits needed</p>
                <Ticks
                  all={PERMIT_KINDS}
                  value={access.permits}
                  onChange={(permits) => setAccess({ permits })}
                />
                <label className="block space-y-1.5">
                  <span className="font-medium">Most people at once (empty: no limit)</span>
                  <Input
                    type="number"
                    min={1}
                    className="max-w-40"
                    value={access.limit ?? ""}
                    onChange={(e) => setAccess({ limit: wholeOrNone(e.target.value) })}
                  />
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setZones(zones.filter((x) => x.id !== z.id))}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  Remove this area
                </Button>
              </div>
            </details>
          );
        })}
        <div className="flex flex-wrap gap-2">
          {unusedPresets.map((name) => (
            <Button
              key={name}
              type="button"
              size="sm"
              variant="outline"
              onClick={() => addZone(name)}
            >
              <Plus className="size-4" aria-hidden="true" />
              {name}
            </Button>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => addZone("")}>
            <Plus className="size-4" aria-hidden="true" />
            Another area
          </Button>
        </div>
      </Part>

      <Part
        title="Legal and safety rules"
        help="Ask your legal team what is right in this state. Nothing here is enforced until it is confirmed below."
      >
        <Field name="minAge" label="Minimum age (empty: no rule). Tick the date of birth above too">
          <Input
            id="reg-minAge"
            type="number"
            min={1}
            max={100}
            className="max-w-40"
            value={law.minAge ?? ""}
            onChange={(e) => setLaw({ minAge: wholeOrNone(e.target.value) })}
          />
        </Field>
        <Tick
          label="Students and apprentices must name their school, college or training body"
          checked={law.needsInstitution}
          onChange={(needsInstitution) => setLaw({ needsInstitution })}
        />
        <p className="font-medium">Contractors need these permits to come in</p>
        <Ticks
          all={PERMIT_KINDS}
          value={law.contractorPermits}
          onChange={(contractorPermits) => setLaw({ contractorPermits })}
        />
        <Tick
          label="Contractors may work only at fixed hours"
          checked={law.contractorHours !== null}
          onChange={(on) => setLaw({ contractorHours: on ? TIMES : null })}
        />
        {law.contractorHours && (
          <FromTo
            name="Contractors"
            value={law.contractorHours}
            onChange={(contractorHours) => setLaw({ contractorHours })}
          />
        )}
        <Field name="ppe" label="Safety equipment to wear, one on each line">
          <Textarea
            id="reg-ppe"
            rows={3}
            value={ppe}
            onChange={(e) => {
              setPpe(e.target.value);
              setLaw({});
            }}
          />
        </Field>
        <div className="rounded-md border border-border p-3">
          <Tick
            label="Confirmed: these rules are right by law for this site"
            checked={law.confirmedBy !== ""}
            onChange={(on) =>
              setLaw(on ? { confirmedBy: me, confirmedOn: indiaClock(Date.now()).day } : {})
            }
          />
          <p className="text-muted-foreground">
            {law.confirmedBy
              ? `${law.confirmedBy}, ${law.confirmedOn}`
              : "Not confirmed, so not enforced"}
          </p>
        </div>
      </Part>

      <Part
        title="When someone stays too long"
        help="Who is told, and when. The app shows the alert and prepares the message. A person sends it."
      >
        <ul className="space-y-3">
          {rules.escalation.map((s) => (
            <li key={s.id} className="space-y-2 rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label="Who is told"
                  placeholder="Who is told"
                  maxLength={80}
                  className="min-w-36 flex-1"
                  value={s.who}
                  onChange={(e) => setStep(s.id, { who: e.target.value })}
                />
                {s.when === "clock" ? (
                  <Input
                    type="time"
                    required
                    aria-label={`Time for ${s.who}`}
                    className="w-32"
                    value={s.at}
                    onChange={(e) => setStep(s.id, { at: e.target.value })}
                  />
                ) : (
                  <Input
                    type="number"
                    min={0}
                    max={10080}
                    aria-label={`Minutes for ${s.who}`}
                    className="w-24"
                    value={s.minutes}
                    onChange={(e) => setStep(s.id, { minutes: wholeOrNone(e.target.value) ?? 0 })}
                  />
                )}
                <select
                  aria-label={`When to tell ${s.who}`}
                  className={`${opsSelect} min-w-0 max-w-60`}
                  value={s.when}
                  onChange={(e) => {
                    const when = e.target.value as EscalationStep["when"];
                    setStep(s.id, { when, at: when === "clock" ? s.at || "18:00" : "" });
                  }}
                >
                  <option value="before">minutes before the end</option>
                  <option value="over">minutes after the end</option>
                  <option value="clock">o&apos;clock, if still inside</option>
                  <option value="unanswered">minutes, if not answered</option>
                </select>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${s.who}`}
                  onClick={() => set({ escalation: rules.escalation.filter((x) => x.id !== s.id) })}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
              {s.when !== "before" && (
                <div className="grid gap-2 sm:grid-cols-3">
                  {(["name", "phone", "email"] as const).map((key) => (
                    <Input
                      key={key}
                      aria-label={`${key} of ${s.who}`}
                      placeholder={{ name: "Name", phone: "Mobile number", email: "Email" }[key]}
                      type={{ name: "text", phone: "tel", email: "email" }[key]}
                      maxLength={120}
                      value={s[key]}
                      onChange={(e) => setStep(s.id, { [key]: e.target.value })}
                    />
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            set({
              escalation: [
                ...rules.escalation,
                {
                  id: newUuid(),
                  who: "",
                  when: "over",
                  minutes: 60,
                  at: "",
                  name: "",
                  phone: "",
                  email: "",
                },
              ],
            })
          }
        >
          <Plus className="size-4" aria-hidden="true" />
          Add a step
        </Button>
      </Part>

      <Part title="Canteen and assembly point">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field name="kitchen-name" label="Kitchen contact">
            <Input
              id="reg-kitchen-name"
              maxLength={80}
              value={rules.canteen.name}
              onChange={(e) => set({ canteen: { ...rules.canteen, name: e.target.value } })}
            />
          </Field>
          <Field name="kitchen-phone" label="Kitchen mobile number">
            <Input
              id="reg-kitchen-phone"
              type="tel"
              maxLength={16}
              value={rules.canteen.phone}
              onChange={(e) => set({ canteen: { ...rules.canteen, phone: e.target.value } })}
            />
          </Field>
          <Field name="kitchen-email" label="Kitchen email">
            <Input
              id="reg-kitchen-email"
              type="email"
              maxLength={120}
              value={rules.canteen.email}
              onChange={(e) => set({ canteen: { ...rules.canteen, email: e.target.value } })}
            />
          </Field>
          <Field name="assembly-point" label="Assembly point">
            <Input
              id="reg-assembly-point"
              maxLength={120}
              value={rules.assembly.point}
              onChange={(e) => set({ assembly: { ...rules.assembly, point: e.target.value } })}
            />
          </Field>
          <Field name="assembly-name" label="Person in charge">
            <Input
              id="reg-assembly-name"
              maxLength={80}
              value={rules.assembly.name}
              onChange={(e) => set({ assembly: { ...rules.assembly, name: e.target.value } })}
            />
          </Field>
          <Field name="assembly-phone" label="Their mobile number">
            <Input
              id="reg-assembly-phone"
              type="tel"
              maxLength={16}
              value={rules.assembly.phone}
              onChange={(e) => set({ assembly: { ...rules.assembly, phone: e.target.value } })}
            />
          </Field>
        </div>
      </Part>

      <div className="sticky bottom-20 z-10 rounded-lg border border-border bg-card p-3 shadow-sm lg:bottom-4">
        <Button type="submit" className="h-11 w-full" disabled={isSaving}>
          {isSaving ? "Saving…" : `Save rules of ${facility.name}`}
        </Button>
      </div>
    </form>
  );
}
