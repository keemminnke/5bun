import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { inventorySnapshots, stockMovements } from "@/db/schema";
import type { ConnectorStatus, InventorySource } from "@/db/schema";
import { expireStaleHolds, RESERVING_HOLD_STATUSES } from "@/lib/holds/expiry";
import { computeConfidence, type ConfidenceResult } from "@/lib/inventory/confidence";
import { newId } from "@/lib/ids";
import { nowIso } from "@/lib/time";

/**
 * The single read path for "how many of X are actually at store Y right now".
 *
 * on-hand  — units the latest snapshot says are physically in the store
 * reserved — units held back by live holds (REQUESTED/PENDING/CONFIRMED/READY)
 * available — what a new shopper may still be promised (on-hand − reserved)
 *
 * Every function here is synchronous: better-sqlite3 transactions cannot span an
 * await, and these run inside hold transactions.
 */

export type AvailabilityView = {
  storeId: string;
  productId: string;
  snapshotId: string | null;
  hasData: boolean;
  onHand: number;
  reserved: number;
  available: number;
  source: InventorySource;
  observedAt: string;
  connectorStatus: ConnectorStatus;
  confidence: ConfidenceResult;
  /** P(available) for one unit. Zero when nothing is free. */
  pAvailable: number;
};

type SnapshotRow = {
  id: string;
  store_id: string;
  product_id: string;
  quantity: number;
  source: InventorySource;
  observed_at: string;
  confidence: number;
  connector_status: ConnectorStatus;
};

/** Latest snapshot per (store, product) — one row each, newest observation wins. */
const LATEST_SNAPSHOT_SQL = sql`
  SELECT id, store_id, product_id, quantity, source, observed_at, confidence, connector_status
  FROM (
    SELECT i.*,
           ROW_NUMBER() OVER (
             PARTITION BY i.store_id, i.product_id
             ORDER BY i.observed_at DESC, i.created_at DESC, i.id DESC
           ) AS rn
    FROM inventory_snapshots i
  )
  WHERE rn = 1
`;

export function getLatestSnapshotRows(storeId?: string): SnapshotRow[] {
  const rows = db.all<SnapshotRow>(
    storeId
      ? sql`${LATEST_SNAPSHOT_SQL} AND store_id = ${storeId}`
      : LATEST_SNAPSHOT_SQL,
  );
  return rows;
}

export function getLatestSnapshotRow(storeId: string, productId: string): SnapshotRow | null {
  const rows = db.all<SnapshotRow>(
    sql`${LATEST_SNAPSHOT_SQL} AND store_id = ${storeId} AND product_id = ${productId}`,
  );
  return rows[0] ?? null;
}

/** Reserved units per (store, product) from every live hold. */
export function getReservedMap(excludeHoldId?: string): Map<string, number> {
  const statuses = sql.join(
    RESERVING_HOLD_STATUSES.map((s) => sql`${s}`),
    sql`, `,
  );
  const rows = db.all<{ store_id: string; product_id: string; reserved: number }>(sql`
    SELECT store_id, product_id, COALESCE(SUM(quantity), 0) AS reserved
    FROM holds
    WHERE status IN (${statuses})
      ${excludeHoldId ? sql`AND id <> ${excludeHoldId}` : sql``}
    GROUP BY store_id, product_id
  `);
  const map = new Map<string, number>();
  for (const row of rows) map.set(key(row.store_id, row.product_id), row.reserved);
  return map;
}

export function getReservedQuantity(
  storeId: string,
  productId: string,
  excludeHoldId?: string,
): number {
  const statuses = sql.join(
    RESERVING_HOLD_STATUSES.map((s) => sql`${s}`),
    sql`, `,
  );
  const row = db.get<{ reserved: number }>(sql`
    SELECT COALESCE(SUM(quantity), 0) AS reserved
    FROM holds
    WHERE status IN (${statuses})
      AND store_id = ${storeId}
      AND product_id = ${productId}
      ${excludeHoldId ? sql`AND id <> ${excludeHoldId}` : sql``}
  `);
  return row?.reserved ?? 0;
}

export function key(storeId: string, productId: string): string {
  return `${storeId}::${productId}`;
}

function viewFrom(
  storeId: string,
  productId: string,
  snapshot: SnapshotRow | null,
  reserved: number,
  now: string,
): AvailabilityView {
  const onHand = snapshot?.quantity ?? 0;
  const available = Math.max(0, onHand - reserved);
  const source: InventorySource = snapshot?.source ?? "MANUAL";
  const observedAt = snapshot?.observed_at ?? now;
  const connectorStatus: ConnectorStatus = snapshot?.connector_status ?? "NONE";
  const confidence = computeConfidence({
    source,
    observedAt,
    // Confidence is about the *number we hold*, so judge it on what is still free.
    quantity: available,
    connectorStatus,
    now,
  });
  return {
    storeId,
    productId,
    snapshotId: snapshot?.id ?? null,
    hasData: Boolean(snapshot),
    onHand,
    reserved,
    available,
    source,
    observedAt,
    connectorStatus,
    confidence,
    pAvailable: available > 0 ? confidence.score : 0,
  };
}

/**
 * @param skipExpiry pass true when already inside a transaction that has read state
 *   (the hold path expires first, then reads under the same write lock).
 */
export function getAvailability(
  storeId: string,
  productId: string,
  opts: { now?: string; excludeHoldId?: string; skipExpiry?: boolean } = {},
): AvailabilityView {
  const now = opts.now ?? nowIso();
  if (!opts.skipExpiry) expireStaleHolds(now);
  const snapshot = getLatestSnapshotRow(storeId, productId);
  const reserved = getReservedQuantity(storeId, productId, opts.excludeHoldId);
  return viewFrom(storeId, productId, snapshot, reserved, now);
}

/** Batched version for lists — one query for snapshots, one for reservations. */
export function getAvailabilityMap(
  opts: { storeId?: string; now?: string; skipExpiry?: boolean } = {},
): Map<string, AvailabilityView> {
  const now = opts.now ?? nowIso();
  if (!opts.skipExpiry) expireStaleHolds(now);
  const snapshots = getLatestSnapshotRows(opts.storeId);
  const reserved = getReservedMap();
  const map = new Map<string, AvailabilityView>();
  for (const snapshot of snapshots) {
    const k = key(snapshot.store_id, snapshot.product_id);
    map.set(
      k,
      viewFrom(snapshot.store_id, snapshot.product_id, snapshot, reserved.get(k) ?? 0, now),
    );
  }
  return map;
}

export type RecordSnapshotInput = {
  storeId: string;
  productId: string;
  quantity: number;
  source: InventorySource;
  connectorStatus?: ConnectorStatus;
  observedAt?: string;
  note?: string | null;
};

/**
 * Write a new observation. Confidence is always recomputed by the rule engine here —
 * no caller (and certainly no model) may supply it.
 */
export function recordSnapshot(input: RecordSnapshotInput): string {
  const observedAt = input.observedAt ?? nowIso();
  const connectorStatus = input.connectorStatus ?? snapshotConnector(input.storeId);
  const confidence = computeConfidence({
    source: input.source,
    observedAt,
    quantity: input.quantity,
    connectorStatus,
    now: observedAt,
  });
  const id = newId("snap");
  db.insert(inventorySnapshots)
    .values({
      id,
      storeId: input.storeId,
      productId: input.productId,
      quantity: Math.max(0, input.quantity),
      source: input.source,
      observedAt,
      confidence: confidence.score,
      connectorStatus,
      note: input.note ?? null,
      createdAt: nowIso(),
    })
    .run();
  return id;
}

function snapshotConnector(storeId: string): ConnectorStatus {
  const row = db.get<{ connector_status: ConnectorStatus }>(
    sql`SELECT connector_status FROM stores WHERE id = ${storeId}`,
  );
  return row?.connector_status ?? "NONE";
}

export type MovementInput = {
  storeId: string;
  productId: string;
  type: "SALE" | "RECEIVING" | "ADJUSTMENT" | "SHRINK" | "RETURN";
  quantityDelta: number;
  source: "POS" | "MERCHANT_USER" | "MERCHANT_AGENT" | "PURCHASE_ORDER" | "SEED";
  referenceId?: string | null;
  note?: string | null;
  /** Source recorded on the resulting snapshot. */
  snapshotSource: InventorySource;
  occurredAt?: string;
};

/**
 * Apply a physical stock change: append the movement *and* the resulting snapshot,
 * so on-hand and `observed_at` move together. Returns the new on-hand count.
 */
export function applyMovement(input: MovementInput): { onHand: number; snapshotId: string } {
  const occurredAt = input.occurredAt ?? nowIso();
  const current = getLatestSnapshotRow(input.storeId, input.productId);
  const onHand = Math.max(0, (current?.quantity ?? 0) + input.quantityDelta);

  db.insert(stockMovements)
    .values({
      id: newId("mv"),
      storeId: input.storeId,
      productId: input.productId,
      type: input.type,
      quantityDelta: input.quantityDelta,
      source: input.source,
      referenceId: input.referenceId ?? null,
      occurredAt,
      note: input.note ?? null,
    })
    .run();

  const snapshotId = recordSnapshot({
    storeId: input.storeId,
    productId: input.productId,
    quantity: onHand,
    source: input.snapshotSource,
    observedAt: occurredAt,
    note: input.note ?? null,
  });

  return { onHand, snapshotId };
}

/** Units sold per day over a trailing window, from stock_movements. */
export function getSalesVelocity(
  storeId: string,
  productId: string,
  windowDays = 14,
  now: string = nowIso(),
): { perDay: number; unitsSold: number; windowDays: number } {
  const since = new Date(new Date(now).getTime() - windowDays * 86_400_000).toISOString();
  const row = db.get<{ units: number }>(sql`
    SELECT COALESCE(SUM(-quantity_delta), 0) AS units
    FROM stock_movements
    WHERE store_id = ${storeId}
      AND product_id = ${productId}
      AND type = 'SALE'
      AND occurred_at >= ${since}
  `);
  const unitsSold = row?.units ?? 0;
  return {
    unitsSold,
    windowDays,
    perDay: Math.round((unitsSold / windowDays) * 100) / 100,
  };
}

/** Convenience for merchant screens: manual stock edit by a store user. */
export function setOnHandQuantity(
  storeId: string,
  productId: string,
  quantity: number,
  note = "점주 직접 확인",
): string {
  const current = getLatestSnapshotRow(storeId, productId);
  const delta = quantity - (current?.quantity ?? 0);
  if (delta !== 0) {
    db.insert(stockMovements)
      .values({
        id: newId("mv"),
        storeId,
        productId,
        type: "ADJUSTMENT",
        quantityDelta: delta,
        source: "MERCHANT_USER",
        referenceId: null,
        occurredAt: nowIso(),
        note,
      })
      .run();
  }
  return recordSnapshot({
    storeId,
    productId,
    quantity,
    source: "MERCHANT_CONFIRMED",
    note,
  });
}

export function countProductsInStore(storeId: string): number {
  const row = db.get<{ c: number }>(
    sql`SELECT COUNT(*) AS c FROM (${LATEST_SNAPSHOT_SQL} AND store_id = ${storeId})`,
  );
  return row?.c ?? 0;
}

export { eq, and, inventorySnapshots };
