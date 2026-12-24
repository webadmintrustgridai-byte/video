import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

export const KEY = "a-long-enough-test-key";
const source = fs.readFileSync(path.resolve(process.cwd(), "apps-script/Code.gs"), "utf8");

/** Runs the real Code.gs on a small stand-in for a spreadsheet. */
export function sheetServer() {
  const tabs = new Map<string, ReturnType<typeof makeTab>>();
  function makeTab(name: string) {
    const rows: string[][] = [];
    let maxRows = 3;
    let maxColumns = 26;
    return {
      name,
      get rows() {
        return rows;
      },
      getName: () => name,
      getLastRow: () => rows.length,
      getLastColumn: () => rows[0]?.length ?? 0,
      getMaxRows: () => maxRows,
      insertRowsAfter: (_after: number, count: number) => {
        maxRows += count;
      },
      getMaxColumns: () => maxColumns,
      insertColumnsAfter: (_after: number, count: number) => {
        maxColumns += count;
      },
      setFrozenRows: () => {},
      appendRow: (row: string[]) => {
        maxColumns = Math.max(maxColumns, row.length);
        rows.push([...row]);
      },
      deleteRow: (n: number) => rows.splice(n - 1, 1),
      deleteRows: (n: number, count: number) => rows.splice(n - 1, count),
      getRange: (row: number, col: number, count = 1, width = 1) => {
        if (row + count - 1 > maxRows && row > rows.length) throw new Error("outside the sheet");
        if (col + width - 1 > maxColumns) throw new Error("outside the columns");
        let plainText = false;
        const range = {
          setBackground: () => range,
          setFontColor: () => range,
          setFontWeight: () => range,
          setFontFamily: () => range,
          setNumberFormat: (format: string) => {
            plainText = format === "@";
            return range;
          },
          getValues: () =>
            Array.from({ length: count }, (_, r) =>
              Array.from({ length: width }, (_, c) => rows[row - 1 + r]?.[col - 1 + c] ?? ""),
            ),
          setValues: (values: string[][]) => {
            if (!plainText) throw new Error("Sheets would change phone numbers and IDs");
            values.forEach((line, r) => {
              const cells = line.map((cell) => {
                if (cell.startsWith("=")) throw new Error("typed text became a formula");
                return cell.replace(/^'/, "");
              });
              if (col === 1) rows[row - 1 + r] = cells;
              else rows[row - 1 + r]!.splice(col - 1, cells.length, ...cells);
            });
          },
        };
        return range;
      },
    };
  }
  const book = {
    getSheets: () => [...tabs.values()],
    getSheetByName: (name: string) => tabs.get(name) ?? null,
    insertSheet: (name: string) => {
      tabs.set(name, makeTab(name));
      return tabs.get(name);
    },
    deleteSheet: (tab: { name: string }) => tabs.delete(tab.name),
    setActiveSheet: () => {},
    moveActiveSheet: () => {},
    getId: () => "test",
    getName: () => "test",
  };
  const props = new Map([["API_KEY", KEY]]);
  const logs: string[] = [];
  const cache = new Map<string, string>();
  const mails: Array<{ to: string; subject: string; body: string }> = [];
  const sandbox: Record<string, unknown> = {
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => cache.get(k) ?? null,
        put: (k: string, v: string) => void cache.set(k, v),
      }),
    },
    MailApp: { sendEmail: (mail: (typeof mails)[number]) => void mails.push(mail) },
    SpreadsheetApp: { getActiveSpreadsheet: () => book, flush: () => {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props.get(k) ?? null,
        setProperty: (k: string, v: string) => props.set(k, v),
        deleteProperty: (k: string) => props.delete(k),
        getProperties: () => Object.fromEntries(props),
      }),
    },
    console: { log: (text: string) => void logs.push(text), error: () => {} },
    Utilities: {
      DigestAlgorithm: { SHA_256: "sha256" },
      Charset: { UTF_8: "utf8" },
      getUuid: () => crypto.randomUUID(),
      formatDate: (date: Date) => date.toISOString(),
      base64Encode: (bytes: Buffer) => Buffer.from(bytes).toString("base64"),
      computeDigest: (_kind: string, text: string) =>
        crypto.createHash("sha256").update(text).digest(),
      computeHmacSha256Signature: (text: string, secret: string) =>
        crypto.createHmac("sha256", secret).update(text).digest(),
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text: string) => ({ setMimeType: () => text }),
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  const post = sandbox["doPost"] as (e: unknown) => string;
  const urls: string[] = [];
  const fetchFn = (async (url: string, init: { body: string }) => {
    urls.push(url);
    return new Response(post({ postData: { contents: init.body } }));
  }) as unknown as typeof fetch;
  return { logs, mails, book, tabs, props, cache, urls, fetchFn, sandbox };
}
