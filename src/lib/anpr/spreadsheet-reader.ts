/** Reads the first sheet of an Excel (.xlsx) or CSV file as rows of text, without a library. */
import { parseCsvText } from "./master-data-engine";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** A small file can unpack into a huge one, so reading stops here. */
const MAX_UNPACKED_BYTES = 40 * 1024 * 1024;
const UNREADABLE = "This file could not be read. Save it again as Excel (.xlsx) or CSV";

async function unpack(data: Uint8Array): Promise<Uint8Array> {
  const unzip = new DecompressionStream("deflate-raw");
  const writer = unzip.writable.getWriter();
  // A damaged file is reported by the reader below.
  writer.write(data as BufferSource).catch(() => {});
  writer.close().catch(() => {});
  const reader = unzip.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_UNPACKED_BYTES) {
      await reader.cancel();
      throw new Error("This file is too large. Split it into smaller files");
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

/** An .xlsx file is a zip of XML files. Returns a function that reads one of them. */
function openZip(bytes: Uint8Array): (name: string) => Promise<Document | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error(UNREADABLE);

  const files = new Map<string, { method: number; size: number; at: number }>();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error(UNREADABLE);
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    files.set(name, {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      at: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }

  return async (name) => {
    const file = files.get(name);
    if (!file) return null;
    const start =
      file.at + 30 + view.getUint16(file.at + 26, true) + view.getUint16(file.at + 28, true);
    const packed = bytes.subarray(start, start + file.size);
    const data = file.method === 0 ? packed : await unpack(packed);
    return new DOMParser().parseFromString(new TextDecoder().decode(data), "application/xml");
  };
}

const all = (from: Document | Element, tag: string) => [...from.getElementsByTagNameNS("*", tag)];

/** The text of a cell. Reading aids for Japanese and Chinese (rPh) are not part of it. */
const textOf = (from: Element) =>
  all(from, "t")
    .filter((t) => t.parentElement?.localName !== "rPh")
    .map((t) => t.textContent ?? "")
    .join("");

/** `C5` is column 2. */
function columnOf(cell: string): number {
  let column = 0;
  for (const letter of cell.replace(/\d+$/, "")) column = column * 26 + letter.charCodeAt(0) - 64;
  return column - 1;
}

async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const read = openZip(bytes);
  const [workbook, links, shared] = await Promise.all([
    read("xl/workbook.xml"),
    read("xl/_rels/workbook.xml.rels"),
    read("xl/sharedStrings.xml"),
  ]);
  const first = workbook && all(workbook, "sheet")[0];
  const linkId = [...(first?.attributes ?? [])].find((a) => a.localName === "id")?.value;
  const target = links && all(links, "Relationship").find((r) => r.getAttribute("Id") === linkId);
  const path = target?.getAttribute("Target") ?? "worksheets/sheet1.xml";
  const sheet = await read(path.startsWith("/") ? path.slice(1) : `xl/${path}`);
  if (!sheet) throw new Error(UNREADABLE);

  const texts = shared ? all(shared, "si").map(textOf) : [];
  return all(sheet, "row").map((row) => {
    const cells: string[] = [];
    for (const [i, cell] of all(row, "c").entries()) {
      const type = cell.getAttribute("t");
      const value = all(cell, "v")[0]?.textContent ?? "";
      const column = cell.getAttribute("r") ? columnOf(cell.getAttribute("r")!) : i;
      if (column < 0 || column > 200) continue;
      let text = value;
      if (type === "s") text = texts[Number(value)] ?? "";
      else if (type === "inlineStr") text = textOf(cell);
      // A phone number may be stored as 9.87654321E9.
      else if (type !== "str" && value && Number.isFinite(Number(value)))
        text = String(Number(value));
      cells[column] = text.trim();
    }
    return Array.from(cells, (text) => text ?? "");
  });
}

/** Throws with a message for the person when the file cannot be used. */
export async function readTable(file: File): Promise<string[][]> {
  if (file.size > MAX_FILE_BYTES) throw new Error("This file is too large. The limit is 5 MB");
  const name = file.name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let rows: string[][];
  if (name.endsWith(".xlsx")) {
    try {
      rows = await readXlsx(bytes);
    } catch (error) {
      throw error instanceof Error && /too large/.test(error.message)
        ? error
        : new Error(UNREADABLE);
    }
  } else if (name.endsWith(".csv")) {
    const text = new TextDecoder().decode(bytes);
    // Excel uses semicolons in some countries.
    const firstLine = text.split("\n", 1)[0] ?? "";
    const isSemicolon = !firstLine.includes(",") && firstLine.includes(";");
    rows = parseCsvText(text, isSemicolon ? ";" : ",");
  } else {
    throw new Error("Choose an Excel (.xlsx) or CSV file");
  }
  return rows.filter((row) => row.some((cell) => cell !== ""));
}
