// Pure rules behind "Add medicines from a file or a photo" (unit tested).
// A CSV file and a photo read by AI both become the same review rows, which
// the person checks and corrects on screen. The rows then go to the stock
// import as a CSV, so the import's own checks and its all-or-nothing commit
// apply to both, and nothing reaches the database before the person says so.
import { mapStockHeaders, parseCsv } from "./stock-import-rules";

/** The columns of the review table, in the stock import's own names. */
export const REVIEW_COLUMNS = [
  { key: "name", label: "Name", primary: true, width: "w-48" },
  { key: "genericName", label: "Generic / composition", primary: true, width: "w-48" },
  { key: "strength", label: "Strength", primary: true, width: "w-24" },
  { key: "form", label: "Form", primary: true, width: "w-24" },
  { key: "manufacturer", label: "Manufacturer", primary: true, width: "w-36" },
  { key: "packSize", label: "Units / pack", primary: true, width: "w-20" },
  { key: "packPrice", label: "MRP / pack", primary: true, width: "w-24" },
  { key: "packCost", label: "Cost / pack", primary: true, width: "w-24" },
  { key: "gstRate", label: "GST %", primary: true, width: "w-16" },
  { key: "batchNo", label: "Batch", primary: true, width: "w-28" },
  { key: "expiryDate", label: "Expiry", primary: true, width: "w-24" },
  { key: "quantity", label: "Quantity", primary: true, width: "w-20" },
  { key: "hsn", label: "HSN", primary: false, width: "w-24" },
  { key: "schedule", label: "Schedule", primary: false, width: "w-20" },
  { key: "itemType", label: "Type", primary: false, width: "w-28" },
  { key: "category", label: "Category", primary: false, width: "w-28" },
  { key: "price", label: "Price / unit", primary: false, width: "w-24" },
  { key: "unitCost", label: "Cost / unit", primary: false, width: "w-24" },
  { key: "reorderLevel", label: "Reorder at", primary: false, width: "w-20" },
  { key: "rack", label: "Rack", primary: false, width: "w-20" },
  { key: "barcode", label: "Barcode", primary: false, width: "w-32" },
  { key: "otherNames", label: "Other names", primary: false, width: "w-40" },
] as const;

export type ReviewKey = (typeof REVIEW_COLUMNS)[number]["key"];
export type ReviewRow = Record<ReviewKey, string>;

export const MAX_REVIEW_ROWS = 3000;
const MAX_CELL = 200;

export function blankRow(): ReviewRow {
  return Object.fromEntries(REVIEW_COLUMNS.map((c) => [c.key, ""])) as ReviewRow;
}

const clean = (value: unknown) =>
  (typeof value === "string" || typeof value === "number" ? String(value) : "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_CELL);

export function isBlankRow(row: ReviewRow): boolean {
  return REVIEW_COLUMNS.every((c) => !row[c.key].trim());
}

/** A spreadsheet export: every column the stock import knows, by header. */
export function rowsFromCsv(text: string): { rows: ReviewRow[]; problem: string | null } {
  const table = parseCsv(text).filter((r) => r.some((cell) => cell.trim()));
  if (table.length === 0) return { rows: [], problem: "The file is empty." };
  const { map, missing } = mapStockHeaders(table[0]);
  if (missing.length) return { rows: [], problem: "The first row must be the column names, with one called name (or item, medicine, product)." };
  const rows = table.slice(1, MAX_REVIEW_ROWS + 1).map((cells) => {
    const row = blankRow();
    for (const column of REVIEW_COLUMNS) {
      const index = map[column.key];
      if (index !== undefined) row[column.key] = clean(cells[index]);
    }
    return row;
  });
  const extra = table.length - 1 - rows.length;
  return { rows, problem: extra > 0 ? `Only the first ${MAX_REVIEW_ROWS} rows were read; ${extra} more were left out.` : null };
}

const csvCell = (value: string) => (/[",\r\n]/.test(value) || /^\s|\s$/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
const header = (key: string) => key.replace(/([A-Z])/g, "_$1").toLowerCase();

/**
 * The reviewed rows as the CSV the stock import reads. Line N of it is review
 * row N - 1 (line 1 is the header), so the import's problems point back at rows.
 */
export function rowsToCsv(rows: ReviewRow[]): string {
  const lines = [REVIEW_COLUMNS.map((c) => header(c.key)).join(",")];
  for (const row of rows) lines.push(REVIEW_COLUMNS.map((c) => csvCell(row[c.key].trim())).join(","));
  return lines.join("\n") + "\n";
}

/** The review row a stock import problem is about, or null for the whole file. */
export function rowOfLine(line: number, rowCount: number): number | null {
  const index = line - 2;
  return index >= 0 && index < rowCount ? index : null;
}

/** Fields the AI is asked for, in the shape it returns them. */
export const PHOTO_FIELDS = {
  name: "name",
  generic_name: "genericName",
  strength: "strength",
  form: "form",
  manufacturer: "manufacturer",
  units_per_pack: "packSize",
  mrp_per_pack: "packPrice",
  cost_per_pack: "packCost",
  gst_percent: "gstRate",
  hsn: "hsn",
  batch_no: "batchNo",
  expiry: "expiryDate",
  quantity: "quantity",
} as const satisfies Record<string, ReviewKey>;

/** What the AI returned, made safe: strings only, trimmed, bounded, empty rows dropped. */
export function rowsFromPhoto(raw: unknown): ReviewRow[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { rows?: unknown }).rows) ? (raw as { rows: unknown[] }).rows : [];
  return list
    .slice(0, 500)
    .map((item) => {
      const row = blankRow();
      if (item && typeof item === "object") {
        for (const [field, key] of Object.entries(PHOTO_FIELDS)) row[key] = clean((item as Record<string, unknown>)[field]);
      }
      // "10's", "10 x 10", "1x15": units per pack is the last number.
      const pack = /(\d{1,4})\s*(?:'?s|tabs?|caps?|tablets?|capsules?)?\s*$/i.exec(row.packSize);
      if (row.packSize && pack) row.packSize = pack[1];
      row.gstRate = row.gstRate.replace(/\s*%$/, "");
      return row;
    })
    .filter((row) => row.name);
}
