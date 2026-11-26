"use client";

// Add rows -> review -> check -> import. Rows come from a CSV file, or from a
// photo or pasted screenshot that AI reads into a draft. Either way they land
// in one table the person checks and corrects cell by cell. Check runs the
// stock import's own validation and pins each problem to its row; the import
// button appears only for a clean set, and the server checks again and
// imports all rows or none. Nothing is saved before Import.
//
// Nothing is assumed about the quantity column: the person says whether it
// counts single units or packs, and sees a few lines worked out in words.
// "Compare" sets the old software's closing stock against what is here, line
// by line, and changes nothing.
import { Fragment, useCallback, useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, CheckCircle2, FileSpreadsheet, GitCompare, Loader2, Plus, RotateCcw, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import { buttonClass } from "@/components/app/buttons";
import { inputClass } from "@/components/app/form";
import { checkStockImportAction, compareStockAction, readMedicinePhotoAction, runStockImportAction } from "@/features/pharmacy/pharmacy.actions";
import type { StockComparison, StockImportReport } from "@/features/pharmacy/stock-import.service";
import type { QuantityBasis } from "@/features/pharmacy/stock-import-rules";
import { MAX_IMPORT_BYTES } from "@/features/import/import-rules";
import { REVIEW_COLUMNS, blankRow, isBlankRow, rowOfLine, rowsFromCsv, rowsToCsv, type ReviewKey, type ReviewRow } from "@/features/pharmacy/medicine-upload-rules";
import { PROVIDER_NAME, type AiProvider as PhotoProvider } from "@/features/ai/ai-rules";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

const FIELD_LABEL: Record<string, string> = Object.fromEntries(REVIEW_COLUMNS.map((c) => [c.key, c.label.toLowerCase()]));

const BASES: { value: QuantityBasis; label: string; hint: string }[] = [
  { value: "units", label: "Single units", hint: "300 means 300 tablets" },
  { value: "packs", label: "Packs or strips", hint: "20 means 20 strips; 20:5 means 20 strips and 5 loose" },
];

type Problem = StockImportReport["problems"][number];

const PROVIDER_KEY = "nuvalyf.photoProvider";

function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readSavedProvider(): string | null {
  try {
    return localStorage.getItem(PROVIDER_KEY);
  } catch {
    return null; // storage blocked (private window): the default is used
  }
}
type Source = { name: string; kind: "csv" | "photo" };

/** Longest side 2000 px as JPEG: sharp enough to read a bill, small enough to send quickly. */
async function shrinkPhoto(file: Blob): Promise<{ mime: "image/jpeg"; base64: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No image"))), "image/jpeg", 0.85));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { mime: "image/jpeg", base64: btoa(binary) };
}

function FileProblems({ problems }: { problems: Problem[] }) {
  return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
      <ul className="space-y-1">
        {problems.map((p, i) => (
          <li key={i} className="flex items-start gap-2">
            <TriangleAlert className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />
            {p.message}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Totals({ report, currency }: { report: StockImportReport; currency: string }) {
  const money = (v: string) => formatMoney(v, currency);
  return (
    <div role="status" className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
      <p className="flex items-center gap-2 font-semibold">
        <CheckCircle2 className="h-5 w-5 flex-shrink-0" /> All {report.rows} rows are valid. Set these totals beside the bill or the old software&apos;s closing stock before importing.
      </p>
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {[
          ["New items", report.newItems],
          ["Already in your list", report.existingItems],
          ["Batches", report.batches],
          ["Single units", report.units],
          ["Value at cost", money(report.costValue)],
          ["Value at MRP", money(report.mrpValue)],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt>{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {report.examples.length > 0 && (
        <div>
          <p className="font-medium">Is this how the quantities read?</p>
          <ul className="mt-1 list-disc pl-5">
            {report.examples.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {report.expiredBatches > 0 && (
        <p>
          {report.expiredBatches} expired {report.expiredBatches === 1 ? "batch" : "batches"} ({report.expiredUnits} units) will be recorded so they can go back to the supplier or be written off. They cannot be sold.
        </p>
      )}
      {(report.missingCost > 0 || report.missingMrp > 0) && (
        <p>
          {report.missingCost > 0 ? `${report.missingCost} ${report.missingCost === 1 ? "batch has" : "batches have"} no cost` : ""}
          {report.missingCost > 0 && report.missingMrp > 0 ? " and " : ""}
          {report.missingMrp > 0 ? `${report.missingMrp} no MRP` : ""}, and {report.missingCost + report.missingMrp === 1 ? "is" : "are"} left out of the values above. A batch with no MRP sells at the item&apos;s price.
        </p>
      )}
    </div>
  );
}

function Comparison({ result, currency }: { result: StockComparison; currency: string }) {
  const money = (v: string) => formatMoney(v, currency);
  const clean = result.different.length + result.missing.length + result.extra.length === 0;
  const row = (l: { name: string; batchNo: string; expiryDate: string }, detail: string, i: number) => (
    <li key={i} className="flex flex-wrap justify-between gap-x-4">
      <span>
        {l.name} <span className="font-mono text-xs">{l.batchNo}</span> <span className="text-xs">exp {l.expiryDate.slice(0, 7)}</span>
      </span>
      <span className="font-medium tabular-nums">{detail}</span>
    </li>
  );
  return (
    <div
      className={
        clean
          ? "rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
          : "rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
      }
      role="status"
    >
      <p className="font-semibold">{clean ? `Every batch matches: ${result.matched} batches.` : `${result.matched} batches match. ${result.different.length + result.missing.length + result.extra.length} do not.`}</p>
      <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {[
          ["Units in the file", result.fileUnits],
          ["Units here", result.systemUnits],
          ["At cost in the file", money(result.fileCost)],
          ["At cost here", money(result.systemCost)],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt>{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {result.different.length > 0 && (
        <div className="mt-3">
          <p className="font-medium">Different quantity</p>
          <ul className="mt-1 max-h-60 space-y-1 overflow-y-auto">{result.different.map((l, i) => row(l, `file ${l.file}, here ${l.system}`, i))}</ul>
        </div>
      )}
      {result.missing.length > 0 && (
        <div className="mt-3">
          <p className="font-medium">In the file, not here</p>
          <ul className="mt-1 max-h-60 space-y-1 overflow-y-auto">{result.missing.map((l, i) => row(l, `${l.file} units`, i))}</ul>
        </div>
      )}
      {result.extra.length > 0 && (
        <div className="mt-3">
          <p className="font-medium">Here, not in the file</p>
          <ul className="mt-1 max-h-60 space-y-1 overflow-y-auto">{result.extra.map((l, i) => row(l, `${l.system} units`, i))}</ul>
        </div>
      )}
    </div>
  );
}

export function StockImportFlow({ currency, photoProviders }: { currency: string; photoProviders: PhotoProvider[] }) {
  const photoEnabled = photoProviders.length > 0;
  // The person's preferred AI, remembered in this browser; the server's default first.
  const saved = useSyncExternalStore(subscribeStorage, readSavedProvider, () => null);
  const [picked, setPicked] = useState<PhotoProvider | null>(null);
  const provider: PhotoProvider | undefined =
    picked ?? (saved && photoProviders.includes(saved as PhotoProvider) ? (saved as PhotoProvider) : photoProviders[0]);
  const chooseProvider = (p: PhotoProvider) => {
    setPicked(p);
    try {
      localStorage.setItem(PROVIDER_KEY, p);
    } catch {
      // Not remembered, still used for this page.
    }
  };
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [source, setSource] = useState<Source | null>(null);
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [allColumns, setAllColumns] = useState(false);
  const [basis, setBasis] = useState<QuantityBasis | null>(null);
  const [report, setReport] = useState<StockImportReport | null>(null);
  const [comparison, setComparison] = useState<StockComparison | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState<"read" | "check" | "import" | "compare" | null>(null);

  const clear = () => {
    setReport(null);
    setComparison(null);
  };

  const startAgain = () => {
    setSource(null);
    setRows([]);
    setNotes([]);
    setBasis(null);
    clear();
    setKey(crypto.randomUUID());
  };

  async function chooseCsv(selected: File | undefined) {
    if (!selected) return;
    if (selected.size > MAX_IMPORT_BYTES) return toast.error("The file is larger than 2 MB. Split it into smaller files.");
    const { rows: read, problem } = rowsFromCsv(await selected.text());
    if (problem && read.length === 0) return toast.error(problem);
    if (problem) toast.warning(problem);
    clear();
    setRows(read);
    setNotes([]);
    setSource({ name: selected.name, kind: "csv" });
    setKey(crypto.randomUUID());
    toast.success(`${read.length} rows read from ${selected.name}. Check them below.`);
  }

  const readPhoto = useCallback(
    async (photo: Blob, name: string) => {
      if (!photoEnabled) return;
      if (!["image/png", "image/jpeg", "image/webp"].includes(photo.type)) return toast.error("Use a PNG, JPEG or WebP image.");
      setBusy("read");
      try {
        const image = await shrinkPhoto(photo);
        const result = await readMedicinePhotoAction({ fileName: name, ...image, provider });
        if (!result.ok) return void toast.error(result.error);
        const { rows: read, notes: note, provider: usedProvider, fellBackFrom } = result.data;
        const by = PROVIDER_NAME[usedProvider];
        if (read.length === 0) return void toast.error(note || "No medicine lines were found in that image.");
        // Photos add up: one photo per page of a long bill.
        setRows((prev) => [...prev.filter((r) => !isBlankRow(r)), ...read]);
        const fallback = fellBackFrom ? `${PROVIDER_NAME[fellBackFrom]} was unavailable, so ${by} read this photo.` : null;
        const added = [fallback, note].filter((n): n is string => Boolean(n));
        if (added.length) setNotes((prev) => [...prev, ...added]);
        setSource((prev) => (prev?.kind === "photo" ? prev : { name: `photo-${new Date().toISOString().slice(0, 10)}.csv`, kind: "photo" }));
        setReport(null);
        setComparison(null);
        setKey(crypto.randomUUID());
        toast.success(`${read.length} rows read by ${by}. Check every value against the photo before importing.`);
      } catch {
        toast.error("That image could not be opened. Try another photo.");
      } finally {
        setBusy(null);
      }
    },
    [photoEnabled, provider],
  );

  // A screenshot can be pasted straight in (Ctrl+V), without saving it first.
  useEffect(() => {
    if (!photoEnabled) return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const image = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
      if (!image) return;
      event.preventDefault();
      void readPhoto(image, "pasted screenshot");
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [photoEnabled, readPhoto]);

  const edit = (index: number, column: ReviewKey, value: string) => {
    clear();
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, [column]: value } : r)));
  };
  const removeRow = (index: number) => {
    clear();
    setRows((prev) => prev.filter((_, i) => i !== index));
  };
  const addRow = () => {
    clear();
    setRows((prev) => [...prev, blankRow()]);
    setSource((prev) => prev ?? { name: `typed-${new Date().toISOString().slice(0, 10)}.csv`, kind: "csv" });
  };

  /** Blank rows are dropped first, so the import's line numbers match the table. */
  function usableCsv() {
    const usable = rows.filter((r) => !isBlankRow(r));
    if (usable.length !== rows.length) setRows(usable);
    return { usable, csv: rowsToCsv(usable) };
  }

  async function check() {
    if (!source || !basis) return;
    clear();
    const { usable, csv } = usableCsv();
    if (usable.length === 0) return toast.error("Add at least one row.");
    setBusy("check");
    const result = await checkStockImportAction({ fileName: source.name, csv, basis });
    setBusy(null);
    if (!result.ok) return toast.error(result.error);
    setReport(result.data);
    if (result.data.problems.length) toast.error(`${result.data.problems.length} ${result.data.problems.length === 1 ? "problem" : "problems"} to fix, shown on the rows below.`);
  }

  async function compare() {
    if (!source || !basis) return;
    clear();
    const { csv } = usableCsv();
    setBusy("compare");
    const result = await compareStockAction({ fileName: source.name, csv, basis });
    setBusy(null);
    if (!result.ok) return toast.error(result.error);
    setComparison(result.data);
  }

  async function runImport() {
    if (!source || !basis) return;
    const { csv } = usableCsv();
    setBusy("import");
    const result = await runStockImportAction({ fileName: source.name, csv, basis, idempotencyKey: key });
    setBusy(null);
    if (!result.ok) return toast.error(result.error);
    if (result.data.status === "rejected") {
      setReport(result.data.report);
      return toast.error("Nothing was imported. Fix the problems shown on the rows and try again.");
    }
    toast.success(`Imported: ${result.data.newItems} new items, ${result.data.batches} batches, ${result.data.units} units`);
    startAgain();
    startTransition(() => router.refresh());
  }

  const problems = report?.problems ?? [];
  const byRow = new Map<number, Problem[]>();
  const fileProblems: Problem[] = [];
  for (const p of problems) {
    const index = rowOfLine(p.line, rows.length);
    if (index === null) fileProblems.push(p);
    else byRow.set(index, [...(byRow.get(index) ?? []), p]);
  }
  const columns = REVIEW_COLUMNS.filter((c) => allColumns || c.primary || rows.some((r) => r[c.key].trim()));
  const ready = report && problems.length === 0 && report.rows > 0;
  const hasRows = rows.length > 0;

  return (
    <div className="space-y-6">
      {/* 1. Add rows */}
      <div className={cn("grid gap-3", photoEnabled ? "sm:grid-cols-2" : "")}>
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-zinc-200 px-6 py-8 text-center transition-colors hover:border-(--accent-soft-border) hover:bg-(--accent-soft) dark:border-zinc-800">
          <FileSpreadsheet className="h-8 w-8 text-(--accent-text)" aria-hidden />
          <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{source?.kind === "csv" ? source.name : "Choose a CSV file"}</span>
          <span className="text-xs text-zinc-500">Up to 3,000 rows and 2 MB. From Excel: Save As → CSV.</span>
          <input type="file" accept=".csv,text/csv" aria-label="CSV file" className="sr-only" disabled={busy !== null} onChange={(e) => (chooseCsv(e.target.files?.[0]), (e.target.value = ""))} />
        </label>
        {photoEnabled && (
          <label
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-zinc-200 px-6 py-8 text-center transition-colors hover:border-(--accent-soft-border) hover:bg-(--accent-soft) dark:border-zinc-800",
              busy === "read" && "pointer-events-none opacity-70",
            )}
          >
            {busy === "read" ? <Loader2 className="h-8 w-8 animate-spin text-(--accent-text)" aria-hidden /> : <Camera className="h-8 w-8 text-(--accent-text)" aria-hidden />}
            <span className="flex items-center gap-1.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">
              <Sparkles className="h-4 w-4 text-(--accent-text)" aria-hidden />
              {busy === "read" ? "Reading the photo..." : "Photo or screenshot of a bill or stock list"}
            </span>
            <span className="text-xs text-zinc-500">Take a photo, choose an image, or paste a screenshot (Ctrl+V). Each photo adds its rows. No patient details, please.</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              capture="environment"
              aria-label="Photo or screenshot"
              className="sr-only"
              disabled={busy !== null}
              onChange={(e) => {
                const photo = e.target.files?.[0];
                e.target.value = "";
                if (photo) void readPhoto(photo, photo.name);
              }}
            />
          </label>
        )}
      </div>

      {photoProviders.length > 1 && (
        <fieldset className="flex flex-wrap items-center gap-2 text-sm">
          <legend className="sr-only">AI that reads photos</legend>
          <span className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
            <Sparkles className="h-4 w-4 text-(--accent-text)" aria-hidden /> Read photos with
          </span>
          {photoProviders.map((p) => (
            <label key={p} className="cursor-pointer rounded-full border border-zinc-200 px-3 py-1 font-medium has-[:checked]:border-(--accent-soft-border) has-[:checked]:bg-(--accent-soft) has-[:checked]:text-(--accent-text) dark:border-zinc-800">
              <input type="radio" name="photo-provider" value={p} checked={provider === p} onChange={() => chooseProvider(p)} className="sr-only" />
              {PROVIDER_NAME[p]}
            </label>
          ))}
          <span className="text-xs text-zinc-500">If it is unavailable, the other one reads the photo.</span>
        </fieldset>
      )}

      {/* 2. Review */}
      {hasRows && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Check every row: {rows.length}</h3>
              <p className="text-xs text-zinc-500">
                {source?.kind === "photo" ? "Read by AI from your photo. Compare each value with the photo and correct anything wrong." : "As read from the file. Correct anything here."} Nothing is saved until you import.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setAllColumns((v) => !v)} className={buttonClass("ghost", "sm")}>
                {allColumns ? "Fewer columns" : "All columns"}
              </button>
              <button type="button" onClick={addRow} className={buttonClass("secondary", "sm")}>
                <Plus className="h-4 w-4" /> Add row
              </button>
              <button type="button" onClick={startAgain} className={buttonClass("ghost", "sm")}>
                <RotateCcw className="h-4 w-4" /> Start again
              </button>
            </div>
          </div>

          {notes.length > 0 && (
            <div role="note" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-medium">Notes from reading the photo</p>
              <ul className="mt-1 list-disc pl-5">
                {notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="max-h-[32rem] overflow-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
            <table className="min-w-full border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-900">
                <tr>
                  <th scope="col" className="w-10 px-2 py-2 text-left text-xs font-semibold text-zinc-500">
                    #
                  </th>
                  {columns.map((c) => (
                    <th key={c.key} scope="col" className="px-1 py-2 text-left text-xs font-semibold whitespace-nowrap text-zinc-500">
                      {c.label}
                    </th>
                  ))}
                  <th scope="col" className="w-10">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const rowProblems = byRow.get(index);
                  const fields = new Set(rowProblems?.map((p) => p.field));
                  return (
                    <Fragment key={index}>
                      <tr className={cn("border-t border-zinc-100 dark:border-zinc-800", rowProblems && "bg-red-50/60 dark:bg-red-950/20")}>
                        <td className="px-2 py-1 text-xs tabular-nums text-zinc-500">{index + 1}</td>
                        {columns.map((c) => (
                          <td key={c.key} className="px-1 py-1">
                            <input
                              aria-label={`${c.label}, row ${index + 1}`}
                              value={row[c.key]}
                              onChange={(e) => edit(index, c.key, e.target.value)}
                              className={cn(inputClass, "h-9 px-2 text-sm", c.width, (fields.has(c.key) || (c.key === "name" && fields.has("row"))) && "border-red-400 dark:border-red-700")}
                            />
                          </td>
                        ))}
                        <td className="px-1 py-1">
                          <button type="button" onClick={() => removeRow(index)} aria-label={`Remove row ${index + 1}`} className={buttonClass("ghost", "sm", "px-2")}>
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                      {rowProblems && (
                        <tr className="bg-red-50/60 dark:bg-red-950/20">
                          <td />
                          <td colSpan={columns.length + 1} className="px-1 pb-2 text-xs font-medium text-red-700 dark:text-red-400">
                            {rowProblems.map((p) => `${FIELD_LABEL[p.field] ? `${FIELD_LABEL[p.field]}: ` : ""}${p.message}`).join(" · ")}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Check and import */}
      {hasRows && (
        <>
          <fieldset>
            <legend className="text-sm font-medium text-zinc-700 dark:text-zinc-300">What does the quantity column count?</legend>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {BASES.map((b) => (
                <label key={b.value} className="flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 px-4 py-3 has-[:checked]:border-(--accent-soft-border) has-[:checked]:bg-(--accent-soft) dark:border-zinc-800">
                  <input
                    type="radio"
                    name="basis"
                    checked={basis === b.value}
                    onChange={() => {
                      setBasis(b.value);
                      clear();
                    }}
                    className="mt-0.5 h-4 w-4 accent-(--accent)"
                  />
                  <span>
                    <span className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">{b.label}</span>
                    <span className="block text-xs text-zinc-500">{b.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={compare} disabled={!basis || busy !== null} className={buttonClass("ghost", "md")}>
              {busy === "compare" ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitCompare className="h-4 w-4" />}
              Compare with stock here
            </button>
            <button type="button" onClick={check} disabled={!basis || busy !== null} className={buttonClass("secondary", "md")}>
              {busy === "check" && <Loader2 className="h-4 w-4 animate-spin" />}
              Check rows
            </button>
            {ready && (
              <button type="button" onClick={runImport} disabled={busy !== null} className={buttonClass("primary", "md")}>
                {busy === "import" && <Loader2 className="h-4 w-4 animate-spin" />}
                Import {report.rows} rows
              </button>
            )}
          </div>
          {!basis && <p className="text-right text-xs text-zinc-500">Say what the quantity column counts to check the rows.</p>}

          {fileProblems.length > 0 && <FileProblems problems={fileProblems} />}
          {report && problems.length === 0 && <Totals report={report} currency={currency} />}
          {comparison && (comparison.problems.length > 0 ? <FileProblems problems={comparison.problems} /> : <Comparison result={comparison} currency={currency} />)}
        </>
      )}
    </div>
  );
}
