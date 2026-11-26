import "server-only";

// Stock: batches per medicine and the movement ledger. Quantities only ever
// change by inserting a movement (the database applies it and refuses
// anything that would take a batch below zero).
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db";
import { drugs, stockBatches, stockMovements, users } from "@/lib/db/schema";
import { AppError, pgError } from "@/lib/errors";
import { staffName } from "@/features/clinical/encounters.service";
import { isExpired, stockFlags, type StockFlag } from "./stock-rules";

export type MovementReason = "opening" | "receipt" | "sale" | "dispense" | "adjustment" | "expired" | "damaged" | "return" | "supplier_return";

/** Inserts a ledger row; maps "would go below zero" to a clear message. */
export async function moveStock(
  tx: Tx,
  clinicId: string,
  input: { drugId: string; batchId: string; change: number; reason: MovementReason; sourceType?: string; sourceId?: string; note?: string },
  actorId: string,
) {
  try {
    await tx.insert(stockMovements).values({
      clinicId,
      drugId: input.drugId,
      batchId: input.batchId,
      change: input.change,
      reason: input.reason,
      sourceType: input.sourceType ?? null,
      sourceId: input.sourceId ?? null,
      note: input.note ?? null,
      actorId,
    });
  } catch (error) {
    if (pgError(error)?.code === "23514") throw new AppError("Not enough stock in that batch.");
    throw error;
  }
}

export type StockRow = {
  drugId: string;
  name: string;
  itemType: string;
  manufacturer: string | null;
  genericName: string;
  form: string;
  strength: string | null;
  price: string | null;
  packPrice: string | null;
  packSize: number;
  reorderLevel: number;
  rack: string | null;
  barcode: string | null;
  isActive: boolean;
  onHand: number;
  nearestExpiry: string | null;
  flags: StockFlag[];
};

export async function listStock(tx: Tx, today: string, now = new Date()): Promise<StockRow[]> {
  const drugRows = await tx.select().from(drugs).orderBy(asc(drugs.name));
  const batches = await tx.select().from(stockBatches);
  const moved = await tx
    .select({
      drugId: stockMovements.drugId,
      lastOut: sql<Date | null>`max(${stockMovements.createdAt}) filter (where ${stockMovements.change} < 0)`,
      firstIn: sql<Date | null>`min(${stockMovements.createdAt}) filter (where ${stockMovements.change} > 0)`,
    })
    .from(stockMovements)
    .groupBy(stockMovements.drugId);
  const movedBy = new Map(moved.map((m) => [m.drugId, m]));

  return drugRows
    .map((d) => {
      const own = batches.filter((b) => b.drugId === d.id);
      const onHand = own.reduce((sum, b) => sum + b.quantity, 0);
      const held = own.filter((b) => b.quantity > 0 && !isExpired(b.expiryDate, today)).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
      const m = movedBy.get(d.id);
      const last = m?.lastOut ?? m?.firstIn ?? null;
      return {
        drugId: d.id,
        name: d.name,
        itemType: d.itemType,
        manufacturer: d.manufacturer,
        genericName: d.genericName,
        form: d.form,
        strength: d.strength,
        price: d.price,
        packPrice: d.packPrice,
        packSize: d.packSize,
        reorderLevel: d.reorderLevel,
        rack: d.rack,
        barcode: d.barcode,
        isActive: d.isActive,
        onHand,
        nearestExpiry: held[0]?.expiryDate ?? null,
        flags: stockFlags({ onHand, reorderLevel: d.reorderLevel, batches: own, lastMovedAt: last ? new Date(last) : null, today, now }),
      };
    })
    // Inactive medicines only matter while stock remains.
    .filter((row) => row.isActive || row.onHand > 0);
}

export async function getDrugStock(tx: Tx, drugId: string) {
  const [drug] = await tx.select().from(drugs).where(eq(drugs.id, drugId)).limit(1);
  if (!drug) return null;
  const batches = await tx.select().from(stockBatches).where(eq(stockBatches.drugId, drugId)).orderBy(asc(stockBatches.expiryDate));
  const movements = await tx
    .select({ m: stockMovements, batchNo: stockBatches.batchNo, title: users.title, firstName: users.firstName, lastName: users.lastName })
    .from(stockMovements)
    .innerJoin(stockBatches, eq(stockBatches.id, stockMovements.batchId))
    .innerJoin(users, eq(users.id, stockMovements.actorId))
    .where(eq(stockMovements.drugId, drugId))
    .orderBy(desc(stockMovements.createdAt))
    .limit(100);
  return { drug, batches, movements: movements.map((r) => ({ ...r.m, batchNo: r.batchNo, actorName: staffName(r) })) };
}

/** Usable batches for these medicines, earliest expiry first. */
export async function batchesFor(tx: Tx, drugIds: string[]) {
  if (drugIds.length === 0) return [];
  return tx
    .select()
    .from(stockBatches)
    .where(and(inArray(stockBatches.drugId, drugIds), sql`${stockBatches.quantity} > 0`))
    .orderBy(asc(stockBatches.expiryDate));
}

/** What is printed on and paid for a batch, when known. */
export type BatchFacts = { unitCost?: string; mrp?: string; packSize?: number; packCost?: string };

/**
 * The batch for this item, number and expiry, created empty the first time.
 * A later bill can supply an MRP the batch did not have, or correct one.
 */
export async function ensureBatch(tx: Tx, clinicId: string, input: { drugId: string; batchNo: string; expiryDate: string } & BatchFacts) {
  const batchNo = input.batchNo.trim().toUpperCase();
  await tx
    .insert(stockBatches)
    .values({ clinicId, drugId: input.drugId, batchNo, expiryDate: input.expiryDate, unitCost: input.unitCost ?? null, mrp: input.mrp ?? null, packSize: input.packSize ?? null, packCost: input.packCost ?? null })
    .onConflictDoNothing();
  const [batch] = await tx
    .select()
    .from(stockBatches)
    .where(and(eq(stockBatches.drugId, input.drugId), eq(stockBatches.batchNo, batchNo), eq(stockBatches.expiryDate, input.expiryDate)))
    .limit(1);
  if (input.mrp && (batch.mrp === null || Number(batch.mrp) !== Number(input.mrp) || batch.packSize !== (input.packSize ?? null))) {
    await tx.update(stockBatches).set({ mrp: input.mrp, packSize: input.packSize ?? batch.packSize }).where(eq(stockBatches.id, batch.id));
    return { ...batch, mrp: input.mrp, packSize: input.packSize ?? batch.packSize };
  }
  return batch;
}

/**
 * Weighted-average cost after a paid receipt of `units`. An empty cost (a
 * batch first seen in a stock count or a return) takes the new rate, so it
 * is valued and debited correctly later; a second purchase of the same batch
 * at a new rate blends with what is on the shelf. One statement, so it uses
 * the batch's current quantity, before this receipt is added.
 */
async function blendBatchCost(tx: Tx, batchId: string, units: number, cost: Pick<BatchFacts, "unitCost" | "packCost">) {
  const blend = (column: typeof stockBatches.unitCost | typeof stockBatches.packCost, value: string) =>
    sql`case when ${column} is null or ${stockBatches.quantity} <= 0 then ${value}::numeric
             else round((${stockBatches.quantity} * ${column} + ${units} * ${value}::numeric) / (${stockBatches.quantity} + ${units}), 2) end`;
  await tx
    .update(stockBatches)
    .set({
      ...(cost.unitCost ? { unitCost: blend(stockBatches.unitCost, cost.unitCost) } : {}),
      ...(cost.packCost ? { packCost: blend(stockBatches.packCost, cost.packCost) } : {}),
    })
    .where(eq(stockBatches.id, batchId));
}

/** The billed cost replaces an estimate (a purchase order's rate) for stock already received. */
export async function setBatchCost(tx: Tx, batchId: string, unitCost: string, packCost?: string) {
  await tx
    .update(stockBatches)
    .set({ unitCost, ...(packCost ? { packCost } : {}) })
    .where(eq(stockBatches.id, batchId));
}

/** Correct a batch's printed MRP. Its stock does not change. */
export async function setBatchMrp(tx: Tx, batchId: string, mrp: string, packSize: number) {
  const [row] = await tx.update(stockBatches).set({ mrp, packSize }).where(eq(stockBatches.id, batchId)).returning({ id: stockBatches.id, batchNo: stockBatches.batchNo, drugId: stockBatches.drugId });
  if (!row) throw new AppError("Batch not found.");
  return row;
}

export type ReceiveInput = BatchFacts & {
  drugId: string;
  batchNo: string;
  expiryDate: string;
  quantity: number;
  reason: "opening" | "receipt" | "return";
  sourceType?: string;
  sourceId?: string;
  note?: string;
};

/**
 * Adds stock to a batch (creating the batch the first time it is seen). Only
 * opening stock may be expired: it is on the shelf, it has to be counted and
 * sent back to the supplier, and an expired batch can never be sold.
 */
export async function receiveStock(tx: Tx, clinicId: string, input: ReceiveInput, actorId: string, today: string) {
  const [drug] = await tx.select().from(drugs).where(eq(drugs.id, input.drugId)).limit(1);
  if (!drug) throw new AppError("Medicine not found.");
  if (input.reason !== "opening" && isExpired(input.expiryDate, today)) throw new AppError(`Batch ${input.batchNo} has already expired.`);

  const batch = await ensureBatch(tx, clinicId, input);
  if (input.unitCost || input.packCost) await blendBatchCost(tx, batch.id, input.quantity, input);
  await moveStock(
    tx,
    clinicId,
    { drugId: input.drugId, batchId: batch.id, change: input.quantity, reason: input.reason, sourceType: input.sourceType, sourceId: input.sourceId, note: input.note },
    actorId,
  );
  return { batchId: batch.id, drugName: drug.name, batchNo: batch.batchNo };
}

/** A counted correction, or stock written off as expired / damaged. */
export async function adjustStock(
  tx: Tx,
  clinicId: string,
  input: { batchId: string; change: number; reason: "adjustment" | "expired" | "damaged"; note: string },
  actorId: string,
) {
  const [batch] = await tx.select().from(stockBatches).where(eq(stockBatches.id, input.batchId)).for("update").limit(1);
  if (!batch) throw new AppError("Batch not found.");
  if (input.reason !== "adjustment" && input.change > 0) throw new AppError("Write-offs remove stock.");
  if (batch.quantity + input.change < 0) throw new AppError(`Batch ${batch.batchNo} only has ${batch.quantity}.`);
  await moveStock(tx, clinicId, { drugId: batch.drugId, batchId: batch.id, change: input.change, reason: input.reason, note: input.note }, actorId);
  return { drugId: batch.drugId, batchNo: batch.batchNo };
}

export async function setReorderLevel(tx: Tx, drugId: string, level: number) {
  const [row] = await tx.update(drugs).set({ reorderLevel: level, updatedAt: new Date() }).where(eq(drugs.id, drugId)).returning({ id: drugs.id, name: drugs.name });
  if (!row) throw new AppError("Medicine not found.");
  return row;
}
