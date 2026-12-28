import { deflateRawSync } from "node:zlib";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { VehicleFileUpload } from "@/components/anpr/vehicle-file-upload";
import { readTable } from "@/lib/anpr/spreadsheet-reader";
import { readVehicleRows, SAMPLE_ROWS } from "@/lib/anpr/vehicle-file";
import { generateXlsxWorkbook } from "@/lib/anpr/xlsx-generator";

afterEach(cleanup);

/** jsdom files have no arrayBuffer(). */
function file(name: string, content: string | Uint8Array): File {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
  const made = new File([bytes as BlobPart], name);
  Object.defineProperty(made, "arrayBuffer", { value: async () => bytes.slice().buffer });
  return made;
}

/** A compressed file with shared texts and gaps between cells, as Excel saves it. */
function excelFile(): Uint8Array {
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const entries = {
    "xl/workbook.xml": `<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="My cars" sheetId="4" r:id="rId7"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Target="worksheets/sheet3.xml"/></Relationships>`,
    "xl/sharedStrings.xml": `<sst ${ns}><si><t>Vehicle Number</t></si><si><t>Owner</t></si><si><t>Mobile</t></si><si><r><t>Asha </t></r><r><t>K</t></r></si><si><t>TN 09 CK 1482</t></si></sst>`,
    "xl/worksheets/sheet3.xml": `<worksheet ${ns}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>3</v></c><c r="D2"><v>9.87654321E9</v></c></row></sheetData></worksheet>`,
  };
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(entries)) {
    const data = deflateRawSync(Buffer.from(text));
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(8, 8);
    head.writeUInt16LE(name.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt16LE(name.length, 28);
    dir.writeUInt32LE(at, 42);
    local.push(head, Buffer.from(name), data);
    central.push(dir, Buffer.from(name));
    at += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(local.length / 3, 10);
  end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...local, ...central, end]));
}

const HEAD = "Plate Number,Owner Name,Vehicle Type,Vehicle Category";

describe("vehicle file upload", () => {
  it("reads a compressed Excel file, with other headings and a phone kept as a number", async () => {
    const { ready, problems } = readVehicleRows(await readTable(file("a.xlsx", excelFile())), []);
    expect(problems).toEqual([]);
    expect(ready[0]).toMatchObject({
      registrationNumber: "TN 09 CK 1482",
      ownerName: "Asha K",
      contactNumber: "9876543210",
      vehicleType: "Other",
      vehicleCategory: "Visitor",
    });
  });

  it("reads its own sample file", async () => {
    const sample = generateXlsxWorkbook([{ name: "Vehicles", rows: SAMPLE_ROWS }]);
    const { ready } = readVehicleRows(await readTable(file("sample.xlsx", sample)), []);
    expect(ready[0]).toMatchObject({ vehicleColor: "White", vehicleCategory: "Resident" });
  });

  it("gives a reason for every row it refuses", async () => {
    const csv = `My vehicles\n${HEAD}\nTN09CK1482,A,Car,VIP\nTN 09 CK 1482,B,,\nKA05MN5544,C,,\n12,D,,\nMH12QX6077,,,\nDL01AB1234,E,Spaceship,`;
    const { ready, problems } = readVehicleRows(await readTable(file("a.csv", csv)), [
      "KA 05 MN 5544",
    ]);
    expect(ready.map((v) => v.ownerName)).toEqual(["A"]);
    expect(problems.map((p) => [p.row, p.reason])).toEqual([
      [4, "Twice in this file"],
      [5, "Already registered"],
      [6, "Check the plate number"],
      [7, "No owner name"],
      [8, 'Vehicle Type "Spaceship" is not in the list'],
    ]);
  });

  it("refuses files it cannot use, in plain words", async () => {
    await expect(readTable(file("a.pdf", "x"))).rejects.toThrow("Choose an Excel");
    await expect(readTable(file("a.xlsx", "not a zip"))).rejects.toThrow("could not be read");
    expect(() => readVehicleRows([["Hello"]], [])).toThrow("needs the headings");
  });

  it("fills the form for one vehicle and adds several together", async () => {
    const onOne = vi.fn();
    const onMany = vi.fn();
    render(<VehicleFileUpload registered={[]} onOne={onOne} onMany={onMany} />);
    const choose = (csv: string) =>
      fireEvent.change(screen.getByLabelText("Choose a vehicle file"), {
        target: { files: [file("v.csv", csv)] },
      });

    choose(`${HEAD}\nTN09CK1482,A,,`);
    await waitFor(() => expect(onOne).toHaveBeenCalledOnce());
    expect(onMany).not.toHaveBeenCalled();

    choose(`${HEAD}\nTN09CK1482,A,,\nKA05MN5544,B,,\nbad,C,,`);
    fireEvent.click(await screen.findByRole("button", { name: "Add 2 vehicles" }));
    expect(onMany.mock.calls[0]![0]).toHaveLength(2);
    expect(onMany.mock.calls[0]![1]).toBe(1);
    expect(screen.queryByRole("button", { name: "Add 2 vehicles" })).toBeNull();
  });
});
