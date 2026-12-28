import { Download, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { readTable } from "@/lib/anpr/spreadsheet-reader";
import {
  readVehicleRows,
  SAMPLE_ROWS,
  type NewVehicle,
  type VehicleFileResult,
} from "@/lib/anpr/vehicle-file";
import { generateXlsxWorkbook } from "@/lib/anpr/xlsx-generator";

function downloadSample() {
  const book = generateXlsxWorkbook([{ name: "Vehicles", rows: SAMPLE_ROWS }]);
  const url = URL.createObjectURL(
    new Blob([book as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "vehicles-sample.xlsx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** One vehicle in the file fills the form. Several are listed first, then added together. */
export function VehicleFileUpload({
  registered,
  onOne,
  onMany,
}: {
  registered: string[];
  onOne: (vehicle: NewVehicle) => void;
  onMany: (vehicles: NewVehicle[], skipped: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<VehicleFileResult | null>(null);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  async function read(file: File) {
    setResult(null);
    setMessage(null);
    try {
      const found = readVehicleRows(await readTable(file), registered);
      const only = found.ready[0];
      if (only && found.ready.length === 1 && found.problems.length === 0) {
        onOne(only);
        setMessage({
          text: "The form is filled in. Check it, then register the vehicle.",
          isError: false,
        });
      } else {
        setResult(found);
      }
    } catch (error) {
      setMessage({
        text: error instanceof Error ? error.message : "This file could not be read",
        isError: true,
      });
    }
  }

  const count = result?.ready.length ?? 0;
  const skipped = result?.problems.length ?? 0;
  return (
    <section aria-label="Upload a file" className="space-y-3 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Have the details in a file?</p>
          <p className="text-xs text-muted-foreground">
            Excel (.xlsx) or CSV, one vehicle in each row.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={downloadSample}>
            <Download className="size-4" aria-hidden="true" />
            Sample file
          </Button>
          <Button type="button" size="sm" onClick={() => input.current?.click()}>
            <Upload className="size-4" aria-hidden="true" />
            Upload file
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.csv"
          aria-label="Choose a vehicle file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // So the same file can be chosen again after it was corrected.
            e.target.value = "";
            if (file) void read(file);
          }}
        />
      </div>

      {message && (
        <p
          role={message.isError ? "alert" : "status"}
          className={`text-sm ${message.isError ? "text-destructive" : "text-foreground"}`}
        >
          {message.text}
        </p>
      )}

      {result && (
        <div className="space-y-3 border-t border-border pt-3">
          <p role="status" className="text-sm font-medium">
            {count} ready to add{skipped > 0 && `, ${skipped} with a problem`}
          </p>
          {skipped > 0 && (
            <ul className="max-h-36 space-y-1 overflow-y-auto text-xs">
              {result.problems.map((p) => (
                <li key={p.row}>
                  <span className="font-medium">
                    Row {p.row}, {p.plate}:
                  </span>{" "}
                  {p.reason}
                </li>
              ))}
            </ul>
          )}
          {count > 0 && (
            <Button
              type="button"
              onClick={() => {
                // Cleared at once, so the same vehicles cannot be added twice.
                setResult(null);
                onMany(result.ready, skipped);
              }}
            >
              Add {count} {count === 1 ? "vehicle" : "vehicles"}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
