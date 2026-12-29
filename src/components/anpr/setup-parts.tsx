import { Download, LocateFixed, MapPin, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFacilities } from "@/lib/anpr/facility-context";
import { positionText, type Position } from "@/lib/anpr/site-gates";
import { readTable } from "@/lib/anpr/spreadsheet-reader";
import { generateXlsxWorkbook } from "@/lib/anpr/xlsx-generator";

import { Field, Problem } from "./form-field";
import { EmptyState, opsPanel, opsSelect } from "./ops-ui";

/** Which location the page is about. */
export function useSite() {
  const { facilities, selectedFacility, selectFacility } = useFacilities();
  return {
    facilities,
    site: selectedFacility ?? facilities[0] ?? null,
    choose: selectFacility,
  };
}

export function SitePicker() {
  const { facilities, site, choose } = useSite();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">Location</span>
      <select
        className={`${opsSelect} h-10 sm:w-60`}
        value={site?.id ?? ""}
        onChange={(e) => choose(e.target.value)}
      >
        {facilities.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function NoSite({ onAdd }: { onAdd: () => void }) {
  return (
    <EmptyState
      icon={MapPin}
      title="Add a location first"
      action={
        <Button type="button" onClick={onAdd}>
          Add a location
        </Button>
      }
    />
  );
}

/** A place on the map: typed, pasted from a map, or where this phone is now. */
export function PositionField({
  name,
  label,
  value,
  onChange,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [isLooking, setIsLooking] = useState(false);
  const findMe = () => {
    if (!navigator.geolocation) {
      toast.error("This device cannot tell where it is");
      return;
    }
    setIsLooking(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setIsLooking(false);
        onChange(positionText([coords.latitude, coords.longitude] satisfies Position));
        toast.success(`Found, correct to about ${Math.round(coords.accuracy)} metres`);
      },
      () => {
        setIsLooking(false);
        toast.error("Could not find the place. Allow location for this app, or type the numbers");
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };
  return (
    <Field name={name} label={label}>
      <div className="flex gap-2">
        <Input
          id={`reg-${name}`}
          className="h-11 min-w-0"
          maxLength={400}
          placeholder="12.971600, 80.220900"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          className="h-11 shrink-0"
          disabled={isLooking}
          onClick={findMe}
        >
          <LocateFixed className="size-4" aria-hidden="true" />
          {isLooking ? "Looking…" : "I am here"}
        </Button>
      </div>
    </Field>
  );
}

export interface FileResult<T> {
  ready: T[];
  problems: Array<{ row: number; name: string; reason: string }>;
}

/** Reads a list from an Excel or CSV file, shows what was found, and adds it after a yes. */
export function ListFile<T>({
  title,
  thing,
  sample,
  read,
  onAdd,
}: {
  title: string;
  /** For example: employee. */
  thing: string;
  sample: string[][];
  read: (rows: string[][]) => FileResult<T>;
  onAdd: (items: T[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<FileResult<T> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = async (file: File) => {
    setResult(null);
    setError(null);
    try {
      setResult(read(await readTable(file)));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "This file could not be read");
    }
  };
  const downloadSample = () => {
    const book = generateXlsxWorkbook([{ name: title.slice(0, 30), rows: sample }]);
    const url = URL.createObjectURL(
      new Blob([book as BlobPart], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${thing}s-sample.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const count = result?.ready.length ?? 0;

  return (
    <section aria-label={title} className={`${opsPanel} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">
            Excel (.xlsx) or CSV, one {thing} in each row.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-10" onClick={downloadSample}>
            <Download className="size-4" aria-hidden="true" />
            Sample file
          </Button>
          <Button type="button" className="h-10" onClick={() => input.current?.click()}>
            <Upload className="size-4" aria-hidden="true" />
            Upload file
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.csv"
          aria-label={`Choose a file of ${thing}s`}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // So the same file can be chosen again after it was corrected.
            e.target.value = "";
            if (file) void open(file);
          }}
        />
      </div>
      <Problem text={error} />
      {result && (
        <div className="space-y-3 border-t border-border pt-3">
          <p role="status" className="text-sm font-medium">
            {count} ready to add
            {result.problems.length > 0 && `, ${result.problems.length} with a problem`}
          </p>
          {result.problems.length > 0 && (
            <ul className="max-h-40 space-y-1 overflow-y-auto text-sm">
              {result.problems.map((p) => (
                <li key={`${p.row}-${p.reason}`}>
                  <span className="font-medium">
                    Row {p.row}, {p.name}:
                  </span>{" "}
                  {p.reason}
                </li>
              ))}
            </ul>
          )}
          {count > 0 && (
            <Button
              type="button"
              className="h-10"
              onClick={() => {
                // Cleared at once, so the same list cannot be added twice.
                setResult(null);
                onAdd(result.ready);
              }}
            >
              Add {count} {count === 1 ? thing : `${thing}s`}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
