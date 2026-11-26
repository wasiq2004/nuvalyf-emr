import { describe, expect, it } from "vitest";
import { blankRow, isBlankRow, rowOfLine, rowsFromCsv, rowsFromPhoto, rowsToCsv } from "@/features/pharmacy/medicine-upload-rules";
import { mapStockHeaders, parseCsv } from "@/features/pharmacy/stock-import-rules";

describe("rowsFromCsv", () => {
  it("reads a spreadsheet export by its headers, whatever their order and spelling", () => {
    const { rows, problem } = rowsFromCsv("Batch No,Item Name,MRP,Expiry,Qty,Pack Size\nB-0012,Dolo 650,32.50,05/27,20,15\n");
    expect(problem).toBeNull();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Dolo 650", batchNo: "B-0012", packPrice: "32.50", expiryDate: "05/27", quantity: "20", packSize: "15" });
  });

  it("refuses a file without a name column and skips empty lines", () => {
    expect(rowsFromCsv("batch,qty\nB1,2\n").problem).toMatch(/name/);
    expect(rowsFromCsv("name\n\nParacetamol\n,\n").rows).toHaveLength(1);
    expect(rowsFromCsv("").problem).toMatch(/empty/);
  });
});

describe("rowsToCsv", () => {
  it("writes headers the stock import maps back to the same fields", () => {
    const [header] = parseCsv(rowsToCsv([blankRow()]));
    const { map, missing } = mapStockHeaders(header);
    expect(missing).toEqual([]);
    for (const key of ["name", "genericName", "packSize", "packPrice", "packCost", "gstRate", "batchNo", "expiryDate", "quantity", "unitCost", "otherNames", "itemType"]) {
      expect(map[key], key).toBeTypeOf("number");
    }
  });

  it("round-trips values with commas, quotes and leading zeros", () => {
    const row = { ...blankRow(), name: 'Syrup "Kids", 100ml', batchNo: "00123", genericName: "Paracetamol, Chlorphenamine" };
    const { rows } = rowsFromCsv(rowsToCsv([row]));
    expect(rows[0]).toMatchObject({ name: 'Syrup "Kids", 100ml', batchNo: "00123", genericName: "Paracetamol, Chlorphenamine" });
  });
});

describe("rowOfLine", () => {
  it("maps an import problem's line to its review row; the header and the file map to none", () => {
    expect(rowOfLine(2, 5)).toBe(0);
    expect(rowOfLine(6, 5)).toBe(4);
    expect(rowOfLine(1, 5)).toBeNull();
    expect(rowOfLine(0, 5)).toBeNull();
    expect(rowOfLine(7, 5)).toBeNull();
  });
});

describe("rowsFromPhoto", () => {
  it("keeps only text from the AI's answer, cleans it and drops rows without a name", () => {
    const rows = rowsFromPhoto({
      rows: [
        { name: "  AMOXYCLAV 625  ", units_per_pack: "10's", mrp_per_pack: 201.5, gst_percent: "12%", batch_no: "AX0091", expiry: "11/27", quantity: "5" },
        { name: "", batch_no: "X" },
        { name: "PAN 40", units_per_pack: "1x15", cost_per_pack: null, hsn: { nested: "object" } },
        "not a row",
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ name: "AMOXYCLAV 625", packSize: "10", packPrice: "201.5", gstRate: "12", batchNo: "AX0091", expiryDate: "11/27", quantity: "5" });
    expect(rows[1]).toMatchObject({ name: "PAN 40", packSize: "15", packCost: "", hsn: "" });
  });

  it("returns nothing for a malformed answer, and bounds long values", () => {
    expect(rowsFromPhoto(null)).toEqual([]);
    expect(rowsFromPhoto({ rows: "x" })).toEqual([]);
    expect(rowsFromPhoto({ rows: [{ name: "A".repeat(1000) }] })[0].name).toHaveLength(200);
  });

  it("treats a row with only spaces as blank", () => {
    expect(isBlankRow({ ...blankRow(), name: "  " })).toBe(true);
    expect(isBlankRow({ ...blankRow(), quantity: "1" })).toBe(false);
  });
});
