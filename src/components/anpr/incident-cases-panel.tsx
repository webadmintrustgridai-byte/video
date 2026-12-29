import { useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/anpr/auth-context";
import {
  addVideoBookmark,
  CMS_STORAGE_KEY,
  registerCmsMediaEvidence,
  type CmsMediaRecord,
  type CmsMediaType,
} from "@/lib/anpr/cms-media-service";
import { detailTime, tableOf } from "@/lib/anpr/detail-table";
import { isUnchanged, isWaiting, openEvidence, uploadEvidence } from "@/lib/anpr/evidence-files";
import { useFacilities } from "@/lib/anpr/facility-context";
import {
  createManagedIncident,
  evaluateIncidentSla,
  INCIDENT_WORKFLOW_ORDER,
  updateManagedIncidentWithLock,
  type IncidentWorkflowStage,
  type ManagedIncidentRecord,
} from "@/lib/anpr/incident-workflow-engine";
import type { AlertSeverityLevel } from "@/lib/anpr/mismatch-anomaly-engine";
import { saveOfflineMediaBlob } from "@/lib/anpr/offline-media-store";
import type { EnterpriseIncidentRecord } from "@/lib/anpr/soc-engine";
import { BY_ID, isShared, useKept } from "@/lib/anpr/use-shared-list";
import { newUuid } from "@/lib/anpr/uuid";
import { opsPanel, opsSelect, opsTime, PageHeader, StatRow } from "./ops-ui";

const CASES_KEY = "gatewatch_ent_incident_cases_v1";
const MAX_FILE_MB = 50;
const SEVERITIES: AlertSeverityLevel[] = ["Critical", "High", "Medium", "Low", "Informational"];

const STAGE_LABEL: Record<IncidentWorkflowStage, string> = {
  alert_generated: "Alert",
  verification: "Checked",
  created: "Opened",
  assigned: "Assigned",
  investigating: "Investigating",
  action_taken: "Action taken",
  resolved: "Resolved",
  closed: "Closed",
};

const fileType = (mime: string): CmsMediaType =>
  mime.startsWith("video/")
    ? "cctv_clip"
    : mime.startsWith("image/")
      ? "incident_evidence"
      : "supporting_doc";

const size = (bytes: number) =>
  bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1000))} KB`;

/** Works an incident from opening to approved closure, with its evidence files. */
export function IncidentCasesPanel({ incidents }: { incidents: EnterpriseIncidentRecord[] }) {
  const { currentUser, activeRole } = useAuth();
  const { facilities, selectedFacility } = useFacilities();
  const [cases, setCases] = useKept<ManagedIncidentRecord>(
    "incident_cases",
    CASES_KEY,
    () => [],
    BY_ID,
  );
  const [evidence, setEvidence] = useKept<CmsMediaRecord>("evidence", CMS_STORAGE_KEY, () => [], {
    ...BY_ID,
    prepare: uploadEvidence,
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const actor = currentUser?.fullName ?? "Security";

  const shown = cases.filter((c) => !selectedFacility || c.locationId === selectedFacility.id);
  const open = shown.find((c) => c.id === openId) ?? null;
  const active = shown.filter((c) => c.stage !== "closed");
  const late = active.filter((c) => evaluateIncidentSla(c).resolveBreached);

  function change(
    item: ManagedIncidentRecord,
    patch: Omit<Parameters<typeof updateManagedIncidentWithLock>[2], "actorName" | "actorRole">,
  ): boolean {
    const result = updateManagedIncidentWithLock(item, item.version, {
      ...patch,
      actorName: actor,
      actorRole: activeRole,
    });
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    setCases((prev) => prev.map((c) => (c.id === item.id ? result.incident : c)));
    return true;
  }

  const caseTable = (list: ManagedIncidentRecord[]) =>
    tableOf(list, [
      ["Case", (c) => c.incidentCode],
      ["What", (c) => c.title],
      ["Kind", (c) => c.category],
      ["Site", (c) => c.locationName],
      ["Severity", (c) => c.severity],
      ["Stage", (c) => c.stage.replace(/_/g, " ")],
      ["Officer", (c) => c.assignedOfficer],
      ["Opened", (c) => detailTime(c.createdAt)],
      ["Solve before", (c) => detailTime(c.slaResolveDueAt)],
    ]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Cases & evidence"
        description="Follow an incident until it is closed, and keep its files together."
        action={
          <Button type="button" onClick={() => setAdding((v) => !v)}>
            {adding ? "Cancel" : "Open a case"}
          </Button>
        }
      />
      <StatRow
        label="Cases"
        stats={[
          { label: "Open", details: () => caseTable(active), value: active.length },
          {
            label: "Past the time limit",
            details: () => caseTable(late),
            value: late.length,
            alert: late.length > 0,
          },
          {
            label: "Waiting for closure",
            details: () => caseTable(shown.filter((c) => c.stage === "resolved")),
            value: shown.filter((c) => c.stage === "resolved").length,
          },
          {
            label: "Closed",
            details: () => caseTable(shown.filter((c) => !active.includes(c))),
            value: shown.length - active.length,
          },
        ]}
      />
      {adding && (
        <NewCase
          incidents={incidents.filter((i) => !cases.some((c) => c.sourceAlertId === i.id))}
          places={facilities.map((f) => ({ id: f.id, name: f.name }))}
          defaultPlace={selectedFacility?.id ?? facilities[0]?.id ?? ""}
          onCreate={(input) => {
            const created = createManagedIncident({
              ...input,
              locationName:
                facilities.find((f) => f.id === input.locationId)?.name ?? "No location",
              actorName: actor,
            });
            // Unique across computers, unlike the clock.
            const id = `inc-${newUuid()}`;
            setCases((prev) => [{ ...created, id }, ...prev]);
            setOpenId(id);
            setAdding(false);
            toast.success(`Case ${created.incidentCode} opened`);
          }}
        />
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <ul className="space-y-2" aria-label="Cases">
          {shown.length === 0 && (
            <li className={`${opsPanel} text-sm text-muted-foreground`}>
              No cases yet. Open one to assign it and collect evidence.
            </li>
          )}
          {shown.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={c.id === openId}
                onClick={() => setOpenId(c.id)}
                className={`${opsPanel} w-full text-left hover:border-primary/60 ${c.id === openId ? "border-primary" : ""}`}
              >
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{c.title}</span>
                  <Badge variant={c.severity === "Critical" ? "destructive" : "outline"}>
                    {c.severity}
                  </Badge>
                </span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {c.incidentCode} · {c.locationName} · {STAGE_LABEL[c.stage]}
                  {c.assignedOfficer ? ` · ${c.assignedOfficer}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {open && (
          <CaseDetail
            key={open.id}
            item={open}
            files={evidence.filter((e) => open.evidenceMediaIds.includes(e.id))}
            onChange={(patch) => change(open, patch)}
            onAddFile={(file) =>
              setEvidence((prev) => [file, ...prev.filter((e) => e.id !== file.id)])
            }
            onBookmark={(id, seconds, label) =>
              setEvidence((prev) => addVideoBookmark(prev, id, seconds, label, actor))
            }
          />
        )}
      </div>
    </div>
  );
}

function NewCase({
  incidents,
  places,
  defaultPlace,
  onCreate,
}: {
  incidents: EnterpriseIncidentRecord[];
  places: Array<{ id: string; name: string }>;
  defaultPlace: string;
  onCreate: (input: {
    category: string;
    title: string;
    description: string;
    severity: AlertSeverityLevel;
    locationId: string;
    vehiclePlate: string | null;
    sourceAlertId: string | null;
  }) => void;
}) {
  const [source, setSource] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<AlertSeverityLevel>("Medium");
  const [place, setPlace] = useState(defaultPlace);
  const [plate, setPlate] = useState("");
  const from = incidents.find((i) => i.id === source);

  function choose(id: string) {
    setSource(id);
    const incident = incidents.find((i) => i.id === id);
    if (!incident) return;
    setTitle(incident.title);
    setDescription(incident.description);
    setSeverity(SEVERITIES.find((s) => s === incident.severity) ?? "Medium");
    setPlate(/\d/.test(incident.vehicleNumber) ? incident.vehicleNumber : "");
    if (incident.facilityId) setPlace(incident.facilityId);
  }

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!title.trim()) return void toast.error("Write what happened");
    onCreate({
      category: from?.category ?? "Reported by staff",
      title: title.trim(),
      description: description.trim(),
      severity,
      locationId: place,
      vehiclePlate: plate.trim().toUpperCase() || null,
      sourceAlertId: from?.id ?? null,
    });
  }

  return (
    <form onSubmit={submit} className={`${opsPanel} grid gap-3 sm:grid-cols-2`}>
      <div className="sm:col-span-2">
        <Label htmlFor="case-source">Start from an incident (optional)</Label>
        <select
          id="case-source"
          className={opsSelect}
          value={source}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">New case</option>
          {incidents.slice(0, 50).map((i) => (
            <option key={i.id} value={i.id}>
              {i.title}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor="case-title">What happened</Label>
        <Input id="case-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="case-plate">Vehicle number (optional)</Label>
        <Input id="case-plate" value={plate} onChange={(e) => setPlate(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="case-severity">How serious</Label>
        <select
          id="case-severity"
          className={opsSelect}
          value={severity}
          onChange={(e) => setSeverity(e.target.value as AlertSeverityLevel)}
        >
          {SEVERITIES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor="case-place">Location</Label>
        <select
          id="case-place"
          className={opsSelect}
          value={place}
          onChange={(e) => setPlace(e.target.value)}
        >
          {places.length === 0 && <option value="">No location</option>}
          {places.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="case-details">Details</Label>
        <Input
          id="case-details"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="sm:col-span-2">
        <Button type="submit">Open case</Button>
      </div>
    </form>
  );
}

function CaseDetail({
  item,
  files,
  onChange,
  onAddFile,
  onBookmark,
}: {
  item: ManagedIncidentRecord;
  files: CmsMediaRecord[];
  onChange: (
    patch: Omit<Parameters<typeof updateManagedIncidentWithLock>[2], "actorName" | "actorRole">,
  ) => boolean;
  onAddFile: (file: CmsMediaRecord) => void;
  onBookmark: (id: string, seconds: number, label: string) => void;
}) {
  const { currentUser } = useAuth();
  const [officer, setOfficer] = useState(item.assignedOfficer ?? "");
  const [action, setAction] = useState("");
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const sla = evaluateIncidentSla(item);
  const next = INCIDENT_WORKFLOW_ORDER[INCIDENT_WORKFLOW_ORDER.indexOf(item.stage) + 1] ?? null;
  const closed = item.stage === "closed";
  const steps = useMemo(() => INCIDENT_WORKFLOW_ORDER.slice(2), []);

  function assign(): void {
    if (!officer.trim()) return void toast.error("Write who will handle this");
    const isFirst = item.stage === "created";
    if (
      onChange({
        assignedOfficer: officer.trim(),
        ...(isFirst ? { nextStage: "assigned" as const } : {}),
        actionTaken: `Assigned to ${officer.trim()}`,
      })
    )
      toast.success(`Assigned to ${officer.trim()}`);
  }

  function advance(): void {
    if (!next) return;
    if (next === "assigned") return assign();
    if ((next === "action_taken" || next === "resolved") && !action.trim())
      return void toast.error("Write what was done first");
    if (onChange({ nextStage: next, ...(action.trim() ? { actionTaken: action.trim() } : {}) }))
      setAction("");
  }

  async function addFile(file: File | undefined): Promise<void> {
    if (!file) return;
    if (file.size > MAX_FILE_MB * 1_000_000)
      return void toast.error(`Choose a file smaller than ${MAX_FILE_MB} MB`);
    setBusy(true);
    try {
      const key = newUuid();
      if (!(await saveOfflineMediaBlob(key, file))) {
        toast.error("This browser could not keep the file. Free some space and try again");
        return;
      }
      const media = await registerCmsMediaEvidence({
        organizationId: "00000000-0000-4000-8000-000000000001",
        locationId: item.locationId,
        incidentId: item.id,
        plateNumber: item.vehiclePlate,
        mediaType: fileType(file.type),
        storageProvider: "supabase_private",
        storageRef: `offline:${key}`,
        mimeType: file.type || "application/octet-stream",
        fileSizeBytes: file.size,
        contentForHash: new Uint8Array(await file.arrayBuffer()),
        createdBy: currentUser?.fullName ?? "Security",
      });
      onAddFile(media);
      onChange({ attachEvidenceId: media.id, actionTaken: `Added file ${file.name}` });
      toast.success(isShared() ? "File added. It is being sent" : "File added on this computer");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <section className={`${opsPanel} space-y-4`} aria-label={`Case ${item.incidentCode}`}>
      <div>
        <h2 className="text-lg font-semibold">{item.title}</h2>
        <p className="text-sm text-muted-foreground">
          {item.incidentCode} · {item.locationName}
          {item.vehiclePlate ? ` · ${item.vehiclePlate}` : ""}
        </p>
        {item.description && <p className="mt-2 text-sm">{item.description}</p>}
      </div>

      <ol className="flex flex-wrap gap-1.5 text-xs" aria-label="Progress">
        {steps.map((s) => {
          const done =
            INCIDENT_WORKFLOW_ORDER.indexOf(s) <= INCIDENT_WORKFLOW_ORDER.indexOf(item.stage);
          return (
            <li
              key={s}
              aria-current={s === item.stage ? "step" : undefined}
              className={`rounded-full border px-2.5 py-1 ${done ? "border-primary bg-primary/10 font-medium" : "border-border text-muted-foreground"}`}
            >
              {STAGE_LABEL[s]}
            </li>
          );
        })}
      </ol>
      <p
        className={`text-sm ${sla.resolveBreached || sla.ackBreached ? "font-medium text-orange-700 dark:text-orange-300" : "text-muted-foreground"}`}
      >
        {closed
          ? `Closed by ${item.closureApprovedBy} on ${opsTime(item.closureApprovedAt!)}`
          : item.stage === "resolved"
            ? `Resolved by ${item.resolvedBy}. A supervisor closes serious cases.`
            : sla.resolveBreached
              ? `Late. It should have been resolved by ${opsTime(item.slaResolveDueAt)}`
              : sla.ackBreached
                ? `Late. Someone should have taken it by ${opsTime(item.slaAckDueAt)}`
                : `Resolve by ${opsTime(item.slaResolveDueAt)}`}
      </p>

      {!closed && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-48">
              <Label htmlFor="case-officer">Who handles it</Label>
              <Input
                id="case-officer"
                value={officer}
                onChange={(e) => setOfficer(e.target.value)}
              />
            </div>
            <Button type="button" variant="outline" onClick={assign}>
              Assign
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-48">
              <Label htmlFor="case-action">What was done</Label>
              <Input id="case-action" value={action} onChange={(e) => setAction(e.target.value)} />
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={!action.trim()}
              onClick={() => onChange({ actionTaken: action.trim() }) && setAction("")}
            >
              Add note
            </Button>
          </div>
          {next && (
            <Button type="button" onClick={advance}>
              {next === "closed"
                ? "Approve and close"
                : `Mark as ${STAGE_LABEL[next].toLowerCase()}`}
            </Button>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">Evidence ({files.length})</h3>
          {!closed && (
            <>
              <input
                ref={fileInput}
                type="file"
                className="sr-only"
                aria-label="Choose an evidence file"
                accept="image/*,video/*,application/pdf"
                onChange={(e) => void addFile(e.target.files?.[0])}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
              >
                {busy ? "Adding…" : "Add file"}
              </Button>
            </>
          )}
        </div>
        {files.map((f) => (
          <EvidenceFile key={f.id} media={f} onBookmark={onBookmark} />
        ))}
        {files.length === 0 && (
          <p className="text-sm text-muted-foreground">Add photos, videos or PDF files.</p>
        )}
      </div>

      <details>
        <summary className="cursor-pointer text-sm font-medium">
          History ({item.auditTrail.length})
        </summary>
        <ul className="mt-2 space-y-1.5 text-sm">
          {item.auditTrail.map((a, i) => (
            <li key={`${a.timestamp}-${i}`}>
              <span className="text-muted-foreground">{opsTime(a.timestamp)}</span> {a.actor}:{" "}
              {a.action.startsWith("Stage -> ") ? `Marked as ${STAGE_LABEL[a.toStage]}` : a.action}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function EvidenceFile({
  media,
  onBookmark,
}: {
  media: CmsMediaRecord;
  onBookmark: (id: string, seconds: number, label: string) => void;
}) {
  const { currentUser } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const video = useRef<HTMLVideoElement>(null);

  async function getUrl() {
    const result = await openEvidence(media, currentUser);
    if ("problem" in result) {
      toast.error(result.problem);
      return null;
    }
    return result.url;
  }

  async function check() {
    const link = url ?? (await getUrl());
    if (!link) return;
    try {
      if (await isUnchanged(media, link)) toast.success("The file has not been changed");
      else toast.error("The file is different from the one that was added");
    } catch {
      toast.error("The file could not be read. Try again");
    }
  }

  return (
    <div className="space-y-2 rounded-md border border-border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">
            {media.mimeType.split("/")[0]} · {size(media.fileSizeBytes)}
          </p>
          <p className="text-xs text-muted-foreground">
            {opsTime(media.createdAt)} · {media.createdBy}
            {media.legalHold ? " · Protected from deletion" : ""}
            {isShared() && isWaiting(media) ? " · Waiting to be sent" : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => (url ? setUrl(null) : void getUrl().then(setUrl))}
          >
            {url ? "Hide" : "View"}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => void check()}>
            Check file
          </Button>
        </div>
      </div>
      {url && media.mimeType.startsWith("video/") && (
        <>
          <video ref={video} src={url} controls className="max-h-80 w-full rounded bg-black" />
          <div className="flex flex-wrap gap-2">
            <Input
              aria-label="Bookmark name"
              placeholder="What happens here"
              className="min-w-0 flex-1 basis-40"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onBookmark(media.id, video.current?.currentTime ?? 0, label);
                setLabel("");
              }}
            >
              Bookmark this moment
            </Button>
          </div>
        </>
      )}
      {url && media.mimeType.startsWith("image/") && (
        <img src={url} alt="Evidence" className="max-h-80 rounded" />
      )}
      {url && !/^(video|image)\//.test(media.mimeType) && (
        <a href={url} target="_blank" rel="noreferrer" className="underline">
          Open the file
        </a>
      )}
      {media.bookmarks.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {media.bookmarks.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                className="rounded border border-border px-2 py-0.5 text-xs hover:border-primary/60"
                onClick={() => {
                  if (video.current) video.current.currentTime = b.offsetSeconds;
                }}
              >
                {Math.floor(b.offsetSeconds / 60)}:{String(b.offsetSeconds % 60).padStart(2, "0")}{" "}
                {b.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
