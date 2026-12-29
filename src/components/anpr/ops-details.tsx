import { ArrowRight, FileDown, FileSpreadsheet, Search } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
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
import { auditService } from "@/lib/anpr/audit-service";
import { AuthContext } from "@/lib/anpr/auth-context";
import type { DetailTable } from "@/lib/anpr/detail-table";
import { downloadCsvFile, downloadPdfFile } from "@/lib/anpr/export-service";
import { generateReportPdfBytes } from "@/lib/anpr/pdf-generator";
import { toCsv } from "@/lib/anpr/simple-csv";

const SHOWN_AT_ONCE = 200;

const fileName = (title: string) =>
  `${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}-${new Date().toLocaleDateString("en-CA")}`;

/** A table as a PDF, in the same form as the reports. */
export function detailPdf(title: string, note: string, table: DetailTable, by: string) {
  const now = new Date().toISOString();
  return generateReportPdfBytes(
    {
      reportType: "daily_movement",
      title,
      description: note,
      generatedAt: now,
      generatedBy: by,
      filters: {
        reportType: "daily_movement",
        startDate: now.slice(0, 10),
        endDate: now.slice(0, 10),
      },
      summaryMetrics: [{ label: "Records", value: table.rows.length }],
      columns: table.columns.map((label, i) => ({ key: `c${i}`, label })),
      records: table.rows.map((row) => Object.fromEntries(row.map((cell, i) => [`c${i}`, cell]))),
      totalRecords: table.rows.length,
    },
    { note: note || "Live records" },
  );
}

/** The records behind a figure or a chart, with a search and the two downloads. */
export function DetailsDialog({
  title,
  value,
  note = "",
  table,
  onClose,
  onOpenPage,
}: {
  title: string;
  value?: string | number;
  note?: string | undefined;
  table: DetailTable;
  onClose: () => void;
  /** Goes to the page or the list that belongs to it. */
  onOpenPage?: (() => void) | undefined;
}) {
  const auth = useContext(AuthContext);
  const [find, setFind] = useState("");
  const canExport = !auth || auth.hasPermission("reports:export");
  const needle = find.trim().toLowerCase();
  const rows = needle
    ? table.rows.filter((row) => row.some((cell) => String(cell).toLowerCase().includes(needle)))
    : table.rows;
  const by = auth?.currentUser?.fullName ?? "Staff";

  function download(format: "CSV" | "PDF") {
    const found = { ...table, rows };
    const about = needle ? `${note ? `${note}, ` : ""}search: ${find.trim()}` : note;
    if (format === "CSV") downloadCsvFile(fileName(title), toCsv([table.columns, ...rows]));
    else downloadPdfFile(fileName(title), detailPdf(title, about, found, by));
    void auditService.log({
      userId: auth?.currentUser?.id ?? "system",
      userName: by,
      userRole: auth?.currentUser?.role ?? "security_operator",
      action: "REPORT_EXPORT",
      category: "SECURITY",
      entity: "REPORT",
      entityId: title,
      summary: `Downloaded ${title} (${format}, ${rows.length} rows)`,
    });
    toast.success(`${format} downloaded`);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="flex max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-5xl flex-col gap-4 rounded-2xl p-4 sm:p-6"
        // A press inside must not reach the card that opened this.
        onClick={(e) => e.stopPropagation()}
      >
        <DialogHeader className="pr-10 text-left">
          <DialogTitle className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xl font-bold">
            {title}
            {value !== undefined && (
              <span className="text-2xl tabular-nums text-primary">{value}</span>
            )}
          </DialogTitle>
          <DialogDescription>
            {[note, `${rows.length} ${rows.length === 1 ? "record" : "records"}`]
              .filter(Boolean)
              .join(" · ")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-44 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Search these records"
              placeholder="Search these records"
              className="h-10 pl-9"
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          </div>
          {canExport && (
            <>
              <Button
                type="button"
                variant="outline"
                className="h-10"
                disabled={rows.length === 0}
                onClick={() => download("CSV")}
              >
                <FileSpreadsheet className="size-4" aria-hidden="true" />
                Download CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-10"
                disabled={rows.length === 0}
                onClick={() => download("PDF")}
              >
                <FileDown className="size-4" aria-hidden="true" />
                Download PDF
              </Button>
            </>
          )}
          {onOpenPage && (
            <Button
              type="button"
              className="h-10"
              onClick={() => {
                onClose();
                onOpenPage();
              }}
            >
              Go to the list
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border/80">
          {rows.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-muted-foreground">
              {needle ? "Nothing matches your search." : "No records behind this figure now."}
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-ops-panel text-xs text-muted-foreground shadow-[0_1px_0_var(--border)]">
                <tr>
                  {table.columns.map((name) => (
                    <th
                      key={name}
                      scope="col"
                      className="whitespace-nowrap px-3 py-2.5 font-medium"
                    >
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, SHOWN_AT_ONCE).map((row, i) => (
                  <tr key={i} className="border-t border-border/60 hover:bg-muted/40">
                    {row.map((cell, n) => (
                      <td
                        key={n}
                        className={`px-3 py-2.5 align-top tabular-nums ${n === 0 ? "font-medium" : ""} ${
                          String(cell).length < 26 ? "whitespace-nowrap" : "min-w-52"
                        }`}
                      >
                        {cell === "" ? "–" : cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {rows.length > SHOWN_AT_ONCE && (
          <p className="text-xs text-muted-foreground">
            The first {SHOWN_AT_ONCE} are shown. A download holds all {rows.length}.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

type GiveTable = (table: (() => DetailTable) | null) => void;
/** Pressing one of these does its own work. */
const NOT_THE_CHART = "button, a, summary, table, select, input, [role=dialog]";

function DetailsButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="-mr-1.5 -mt-1 h-8 shrink-0 px-2 text-xs text-primary"
      aria-label={`Details of ${title}`}
      onClick={onClick}
    >
      Details
    </Button>
  );
}

const ChartTableContext = createContext<GiveTable | null>(null);

/** A chart calls this so that the card around it can show and download its numbers. */
export function useChartTable(table: () => DetailTable) {
  const give = useContext(ChartTableContext);
  const latest = useRef(table);
  latest.current = table;
  useEffect(() => {
    give?.(() => latest.current());
    return () => give?.(null);
  }, [give]);
}

/** The body of a chart card. Pressing the chart, or its button, opens the numbers behind it. */
export function useChartDetails(title: string, note?: string, own?: () => DetailTable) {
  const [given, setGiven] = useState<{ table: () => DetailTable } | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const give = useRef<GiveTable>((table) => setGiven(table && { table })).current;
  const table = own ?? given?.table;
  const press = (event: MouseEvent) => {
    if (table && !(event.target as Element).closest(NOT_THE_CHART)) setIsOpen(true);
  };
  return {
    button: table ? <DetailsButton title={title} onClick={() => setIsOpen(true)} /> : null,
    body: (children: ReactNode, className = "") => (
      <ChartTableContext.Provider value={give}>
        <div className={`${className} ${table ? "cursor-pointer" : ""}`} onClick={press}>
          {children}
        </div>
        {isOpen && table && (
          <DetailsDialog
            title={title}
            note={note}
            table={table()}
            onClose={() => setIsOpen(false)}
          />
        )}
      </ChartTableContext.Provider>
    ),
  };
}

/** The heading of a chart that is drawn by hand. It makes the whole card around it open the numbers. */
export function ChartHeading({
  children,
  title,
  table,
  className = "text-sm text-foreground",
}: {
  children?: ReactNode;
  title: string;
  table: () => DetailTable;
  className?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const heading = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = heading.current?.parentElement;
    const press = (event: Event) => {
      if (!(event.target as Element).closest(NOT_THE_CHART)) setIsOpen(true);
    };
    card?.addEventListener("click", press);
    card?.classList.add("cursor-pointer");
    return () => card?.removeEventListener("click", press);
  }, []);
  return (
    <div ref={heading} className="mb-3 flex items-start justify-between gap-2">
      <h2 className={`font-semibold ${className}`}>{children ?? title}</h2>
      <DetailsButton title={title} onClick={() => setIsOpen(true)} />
      {isOpen && <DetailsDialog title={title} table={table()} onClose={() => setIsOpen(false)} />}
    </div>
  );
}
