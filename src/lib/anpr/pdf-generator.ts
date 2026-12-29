/**
 * Lightweight zero-dependency PDF 1.4 report generator.
 * Produces a valid multi-page A4 landscape PDF file with report header,
 * metadata/filters, summary statistics, and structured tabular rows.
 */

import type { GeneratedReport } from "./analytics-types";

function pdfEscapeText(input: string): string {
  // Replace non-ASCII characters cleanly (e.g. ₹ -> INR, – -> -) for standard Type1 Helvetica
  const ascii = input
    .replace(/₹/g, "INR ")
    .replace(/[–—]/g, "-")
    .replace(/·/g, "|")
    .replace(/[^\x20-\x7E]/g, " ");
  return ascii.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 3))}...`;
}

/** With `note` the page says that instead of the date range and the filters of a report. */
export function generateReportPdfBytes(
  report: GeneratedReport,
  { note }: { note?: string } = {},
): Uint8Array {
  // A4 Landscape: 842 x 595 pt
  const pageWidth = 842;
  const pageHeight = 595;
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;

  const pages: string[] = [];
  let cmds: string[] = [];
  let y = pageHeight - 36;

  const pushText = (
    x: number,
    yPos: number,
    text: string,
    size = 9,
    bold = false,
    rgb = "0.1 0.14 0.2",
  ) => {
    cmds.push(
      `BT /${bold ? "F2" : "F1"} ${size} Tf ${rgb} rg ${x.toFixed(1)} ${yPos.toFixed(1)} Td (${pdfEscapeText(text)}) Tj ET`,
    );
  };

  const pushRect = (x: number, yPos: number, w: number, h: number, fillRgb: string) => {
    cmds.push(
      `${fillRgb} rg ${x.toFixed(1)} ${yPos.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`,
    );
  };

  const pushLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    strokeRgb = "0.82 0.85 0.9",
  ) => {
    cmds.push(
      `${strokeRgb} RG 0.6 w ${x1.toFixed(1)} ${y1.toFixed(1)} m ${x2.toFixed(1)} ${y2.toFixed(1)} l S`,
    );
  };

  const startNewPage = (isContinuation: boolean) => {
    if (cmds.length > 0) {
      pages.push(cmds.join("\n"));
    }
    cmds = [];
    // Dark Navy Header Banner
    pushRect(0, pageHeight - 54, pageWidth, 54, "0.06 0.1 0.17");
    pushText(
      marginX,
      pageHeight - 24,
      `TRUSTGRID.AI - ${report.title.toUpperCase()}`,
      12,
      true,
      "0.95 0.98 1",
    );
    pushText(
      marginX,
      pageHeight - 40,
      `Generated: ${new Date(report.generatedAt).toLocaleString("en-IN")} | Operator: ${report.generatedBy} | ${note ?? `Date Range: ${report.filters.startDate} to ${report.filters.endDate}`}${isContinuation ? " (Continued)" : ""}`,
      8,
      false,
      "0.68 0.78 0.88",
    );
    y = pageHeight - 72;
  };

  // Page 1 Header + Filters + Summary KPIs
  startNewPage(false);

  // Active Filters Strip
  const filterParts = [
    `Date: ${report.filters.startDate} to ${report.filters.endDate}`,
    report.filters.cameraId && report.filters.cameraId !== "ALL"
      ? `Camera: ${report.filters.cameraId}`
      : "Camera: ALL",
    report.filters.vehicleType && report.filters.vehicleType !== "ALL"
      ? `Type: ${report.filters.vehicleType}`
      : "Type: ALL",
    report.filters.inOutStatus && report.filters.inOutStatus !== "ALL"
      ? `Status: ${report.filters.inOutStatus}`
      : "Status: ALL",
    report.filters.vehicleColor && report.filters.vehicleColor !== "ALL"
      ? `Color: ${report.filters.vehicleColor}`
      : null,
    report.filters.registrationNumber ? `Plate: ${report.filters.registrationNumber}` : null,
  ].filter(Boolean);

  if (note === undefined) {
    pushRect(marginX, y - 16, contentWidth, 22, "0.94 0.96 0.98");
    pushText(
      marginX + 8,
      y - 9,
      `Applied Filters: ${filterParts.join(" | ")}`,
      8,
      false,
      "0.22 0.28 0.36",
    );
    y -= 30;
  }

  // Summary Metrics Cards Row
  const kpiCount = Math.min(6, Math.max(1, report.summaryMetrics.length));
  const cardGap = 8;
  const cardWidth = (contentWidth - cardGap * (kpiCount - 1)) / kpiCount;
  report.summaryMetrics.slice(0, 6).forEach((kpi, idx) => {
    const cx = marginX + idx * (cardWidth + cardGap);
    pushRect(cx, y - 34, cardWidth, 38, "0.96 0.97 0.99");
    pushText(cx + 6, y - 8, truncateText(kpi.label.toUpperCase(), 22), 7, true, "0.35 0.42 0.5");
    pushText(cx + 6, y - 24, truncateText(String(kpi.value), 18), 11, true, "0.05 0.35 0.38");
  });
  y -= 50;

  // Table Headers Helper
  const visibleColumns = report.columns.slice(0, 9);
  // Each column gets room for its own text, so long names are not cut while short ones have space.
  const need = visibleColumns.map((col) => {
    const longest = report.records
      .slice(0, 200)
      .reduce((most, row) => Math.max(most, String(row[col.key] ?? "").length), 0);
    return Math.min(38, Math.max(9, longest + 2, col.label.length + 4));
  });
  const allNeed = need.reduce((sum, n) => sum + n, 0) || 1;
  const widths = need.map((n) => (n / allNeed) * contentWidth);
  const lefts = widths.map((_, i) => marginX + widths.slice(0, i).reduce((sum, w) => sum + w, 0));
  const maxChars = widths.map((w) => Math.max(6, Math.floor(w / 4.2)));

  const drawTableHeader = () => {
    pushRect(marginX, y - 14, contentWidth, 18, "0.12 0.18 0.28");
    visibleColumns.forEach((col, i) => {
      pushText(
        lefts[i]! + 4,
        y - 9,
        truncateText(col.label.toUpperCase(), maxChars[i]!),
        7.5,
        true,
        "1 1 1",
      );
    });
    y -= 20;
  };

  drawTableHeader();

  if (report.records.length === 0) {
    pushText(
      marginX + 6,
      y - 12,
      "No records matched the selected filter criteria for this report.",
      9,
      false,
      "0.4 0.45 0.52",
    );
  } else {
    report.records.forEach((row, rowIdx) => {
      if (y < 48) {
        startNewPage(true);
        drawTableHeader();
      }
      if (rowIdx % 2 === 1) {
        pushRect(marginX, y - 12, contentWidth, 15, "0.97 0.98 0.99");
      }
      visibleColumns.forEach((col, i) => {
        const rawVal = row[col.key];
        const txt =
          rawVal !== null && rawVal !== undefined && rawVal !== "" ? String(rawVal) : "--";
        pushText(
          lefts[i]! + 4,
          y - 8,
          truncateText(txt, maxChars[i]!),
          7.5,
          i === 0,
          "0.12 0.16 0.22",
        );
      });
      pushLine(marginX, y - 12, marginX + contentWidth, y - 12);
      y -= 15;
    });
  }

  // Footer note on last page
  pushText(
    marginX,
    20,
    `Total Records: ${report.totalRecords} | TRUSTGRID.AI`,
    7.5,
    false,
    "0.45 0.5 0.58",
  );
  pages.push(cmds.join("\n"));

  // Assemble valid PDF 1.4 object tree
  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const catalogObjId = addObj(""); // placeholder 1
  const pagesObjId = addObj(""); // placeholder 2
  const fontRegularId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const fontBoldId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

  const pageObjIds: number[] = [];
  for (const streamContent of pages) {
    const streamLen = new TextEncoder().encode(streamContent).length;
    const contentId = addObj(`<< /Length ${streamLen} >>\nstream\n${streamContent}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageObjIds.push(pageId);
  }

  objects[catalogObjId - 1] = `<< /Type /Catalog /Pages ${pagesObjId} 0 R >>`;
  objects[pagesObjId - 1] =
    `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjIds.length} >>`;

  const encoder = new TextEncoder();
  const chunks: string[] = ["%PDF-1.4\n"];
  const offsets: number[] = [0];
  let byteCursor = encoder.encode(chunks[0]!).length;

  objects.forEach((body, idx) => {
    offsets.push(byteCursor);
    const objStr = `${idx + 1} 0 obj\n${body}\nendobj\n`;
    chunks.push(objStr);
    byteCursor += encoder.encode(objStr).length;
  });

  const xrefOffset = byteCursor;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]!).padStart(10, "0")} 00000 n \n`);
  }
  xrefLines.push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogObjId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );
  chunks.push(xrefLines.join(""));

  return encoder.encode(chunks.join(""));
}
