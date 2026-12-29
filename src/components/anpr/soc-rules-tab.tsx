import { Plus, ScrollText, Shield, ShieldCheck, ToggleLeft, ToggleRight } from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import type { GovernancePolicyRule, IncidentSeverity, PolicySection } from "@/lib/anpr/soc-engine";

import { PageHeader, StatRow } from "./ops-ui";

const SUB_CATEGORY_MAP: Record<PolicySection, string[]> = {
  "Security Rules": ["Entry Rules", "Exit Rules", "Access Validation Rules"],
  "Incident Rules": ["Escalation Rules", "Resolution Rules"],
  "Operational Policies": ["Queue Threshold Policies", "Waiting Time Policies"],
  "Compliance Policies": ["Permit Validation", "Insurance Validation", "License Validation"],
};

const SECTIONS: Array<PolicySection | "All"> = [
  "All",
  "Security Rules",
  "Incident Rules",
  "Operational Policies",
  "Compliance Policies",
];

const PRIORITY_BADGE: Record<IncidentSeverity, string> = {
  Critical: "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300",
  High: "border-orange-500/40 bg-orange-500/12 text-orange-700 dark:text-orange-300",
  Medium: "border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300",
  Low: "border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-300",
};

const ruleTable = (rules: GovernancePolicyRule[]) =>
  tableOf(rules, [
    ["Rule", (p) => p.name],
    ["Section", (p) => p.section],
    ["What it says", (p) => p.description],
    ["Priority", (p) => p.priority],
    ["Owner", (p) => p.owner],
    ["Status", (p) => p.status],
    ["Changed", (p) => detailTime(p.lastUpdated)],
  ]);

export function SocRulesTab({
  policies,
  onTogglePolicy,
  onAddPolicy,
}: {
  policies: GovernancePolicyRule[];
  onTogglePolicy: (id: string) => void;
  onAddPolicy: (rule: Omit<GovernancePolicyRule, "id" | "lastUpdated">) => void;
}) {
  const [sectionFilter, setSectionFilter] = useState<PolicySection | "All">("All");
  const [isAddOpen, setIsAddOpen] = useState(false);

  const [section, setSection] = useState<PolicySection>("Security Rules");
  const [subCategory, setSubCategory] = useState("Entry Rules");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<IncidentSeverity>("High");
  const [owner, setOwner] = useState("Chief Commander Davis");

  const visiblePolicies = useMemo(
    () => policies.filter((p) => sectionFilter === "All" || p.section === sectionFilter),
    [policies, sectionFilter],
  );

  return (
    <div className="space-y-5" aria-label="Rules and Policies Tab">
      <PageHeader
        title="Rules & Policies"
        description="Rules for entry, escalation, waiting times and papers."
        action={
          <Button type="button" size="sm" onClick={() => setIsAddOpen(true)}>
            <Plus className="size-4" aria-hidden="true" />
            Add Rule
          </Button>
        }
      />
      <StatRow
        label="Rule figures"
        stats={[
          {
            label: "Rules",
            details: () => ruleTable(policies),
            value: policies.length,
            icon: ScrollText,
            tone: "navy",
          },
          {
            label: "Active",
            details: () => ruleTable(policies.filter((p) => p.status === "Active")),
            value: policies.filter((p) => p.status === "Active").length,
            icon: ToggleRight,
            tone: "success",
          },
          {
            label: "Not active",
            details: () => ruleTable(policies.filter((p) => p.status !== "Active")),
            value: policies.filter((p) => p.status !== "Active").length,
            icon: ToggleLeft,
          },
          {
            label: "Critical",
            details: () => ruleTable(policies.filter((p) => p.priority === "Critical")),
            value: policies.filter((p) => p.priority === "Critical").length,
            note: "highest priority",
            icon: Shield,
            tone: "warning",
          },
        ]}
      />
      <section className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {SECTIONS.map((sec) => {
            const active = sectionFilter === sec;
            return (
              <button
                key={sec}
                type="button"
                aria-pressed={active}
                onClick={() => setSectionFilter(sec)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border/80 bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {sec}
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-border/80 bg-card shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border/70 bg-ops-panel/70 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-3">Name &amp; Category</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Last Updated</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {visiblePolicies.map((rule) => (
                <tr key={rule.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3.5 align-top">
                    <p className="font-semibold text-foreground">{rule.name}</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px]">
                        {rule.section}
                      </Badge>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {rule.subCategory}
                      </span>
                    </div>
                  </td>
                  <td className="max-w-md px-4 py-3.5 align-top text-muted-foreground">
                    {rule.description}
                  </td>
                  <td className="px-4 py-3.5 align-top">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${PRIORITY_BADGE[rule.priority]}`}
                    >
                      {rule.priority}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 align-top font-medium text-foreground">
                    {rule.owner}
                  </td>
                  <td className="px-4 py-3.5 align-top font-mono text-[11px] text-muted-foreground">
                    {rule.lastUpdated}
                  </td>
                  <td className="px-4 py-3.5 align-top text-right">
                    <div className="inline-flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold ${
                          rule.status === "Active"
                            ? "text-emerald-700 dark:text-emerald-400"
                            : rule.status === "Review Required"
                              ? "text-amber-700 dark:text-amber-400"
                              : "text-muted-foreground"
                        }`}
                      >
                        <ShieldCheck className="size-3.5" aria-hidden="true" />
                        {rule.status}
                      </span>
                      <Switch
                        aria-label={`Toggle ${rule.name}`}
                        checked={rule.status === "Active"}
                        onCheckedChange={() => onTogglePolicy(rule.id)}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">Add Governance Rule or Policy</DialogTitle>
            <DialogDescription className="text-xs">
              Write a new rule for your sites.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px]">Section</Label>
                <select
                  value={section}
                  onChange={(e) => {
                    const nextSec = e.target.value as PolicySection;
                    setSection(nextSec);
                    setSubCategory(SUB_CATEGORY_MAP[nextSec][0] ?? "General");
                  }}
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                >
                  <option value="Security Rules">Security Rules</option>
                  <option value="Incident Rules">Incident Rules</option>
                  <option value="Operational Policies">Operational Policies</option>
                  <option value="Compliance Policies">Compliance Policies</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Sub-Category</Label>
                <select
                  value={subCategory}
                  onChange={(e) => setSubCategory(e.target.value)}
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                >
                  {(SUB_CATEGORY_MAP[section] ?? ["General"]).map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Rule Name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Weekend Heavy Truck Gate Restriction"
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Description</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain condition and action..."
                className="h-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px]">Priority</Label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as IncidentSeverity)}
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px]">Owner</Label>
                <Input
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              size="sm"
              disabled={!name.trim()}
              onClick={() => {
                onAddPolicy({
                  section,
                  subCategory: subCategory.trim() || "General",
                  name: name.trim(),
                  description: description.trim() || "Standard enforcement rule.",
                  priority,
                  owner: owner.trim() || "Security Admin",
                  status: "Active",
                });
                setName("");
                setDescription("");
                setIsAddOpen(false);
              }}
            >
              Save Policy
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
