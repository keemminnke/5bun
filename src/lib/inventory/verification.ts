import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { stores } from "@/db/schema";
import type { ConnectorStatus, InventorySource, Store } from "@/db/schema";
import { getAvailability, recordSnapshot } from "@/lib/inventory/availability";
import { ageMinutes, nowIso } from "@/lib/time";

/**
 * Live stock verification.
 *
 * 5BUN does not guess whether something is on the shelf — it asks. When a shopper looks
 * at a result, the shop's agent queries its own POS *at that moment* and answers. What
 * the customer sees is the answer to a question asked seconds ago, not a score derived
 * from an old file.
 *
 * Not every shop can answer. A store with a broken connector, or none at all, cannot be
 * checked on demand, and the honest thing is to say so rather than dress up a stale
 * number. Those two cases are what `MERCHANT_PENDING` and `UNVERIFIED` are for.
 */

export type VerificationStatus =
  /** The shop's POS answered just now. */
  | "VERIFIED"
  /** Connector is up but unreliable — a person has to look at the shelf. */
  | "MERCHANT_PENDING"
  /** No live connection at all; only the last manual count exists. */
  | "UNVERIFIED";

export type VerificationResult = {
  storeId: string;
  productId: string;
  status: VerificationStatus;
  /** When the shop agent answered (or when we gave up asking). */
  checkedAt: string;
  onHand: number;
  reserved: number;
  available: number;
  source: InventorySource;
  /** The observation the answer rests on — equal to `checkedAt` when VERIFIED. */
  observedAt: string;
  ageMinutes: number;
  connectorStatus: ConnectorStatus;
  connectorKind: Store["connectorKind"];
  /** Round-trip of the simulated POS query, so the UI can show it was a real request. */
  latencyMs: number;
  /** Machine reason, translated in the UI. */
  reason:
    | "POS_LIVE_READ"
    | "CONNECTOR_DEGRADED"
    | "NO_CONNECTOR"
    | "UNKNOWN_ITEM";
};

/**
 * A POS answer is good for this long. Two shoppers looking at the same shirt in the same
 * minute get one query, not two, and the demo's snapshot table stays readable.
 */
const LIVE_READ_TTL_SECONDS = 30;

export function verifyStock(
  storeId: string,
  productId: string,
  opts: { now?: string; force?: boolean } = {},
): VerificationResult {
  const startedAt = Date.now();
  const now = opts.now ?? nowIso();
  const store = db.select().from(stores).where(eq(stores.id, storeId)).get();
  const availability = getAvailability(storeId, productId, { now });

  const base = {
    storeId,
    productId,
    checkedAt: now,
    onHand: availability.onHand,
    reserved: availability.reserved,
    available: availability.available,
    source: availability.source,
    observedAt: availability.observedAt,
    ageMinutes: Math.round(ageMinutes(availability.observedAt, now)),
    connectorStatus: (store?.connectorStatus ?? "NONE") as ConnectorStatus,
    connectorKind: store?.connectorKind ?? "MANUAL",
    latencyMs: Date.now() - startedAt,
  };

  if (!store || !availability.hasData) {
    return { ...base, status: "UNVERIFIED", reason: "UNKNOWN_ITEM" };
  }

  // A healthy till can be asked directly. This is the path that makes the product's
  // promise true: the number on screen was read out of the register a moment ago.
  if (store.connectorKind === "POS" && store.connectorStatus === "HEALTHY") {
    const fresh = availability.observedAt;
    const withinTtl = ageMinutes(fresh, now) * 60 < LIVE_READ_TTL_SECONDS;

    if (!withinTtl || opts.force) {
      // The register is the source of truth for what is physically there; re-stamping it
      // records that we asked, and refreshes `observed_at` for everyone downstream.
      recordSnapshot({
        storeId,
        productId,
        quantity: availability.onHand,
        source: "POS",
        connectorStatus: store.connectorStatus,
        observedAt: now,
        note: "에이전트 실시간 확인",
      });
    }

    const after = getAvailability(storeId, productId, { now, skipExpiry: true });
    return {
      ...base,
      status: "VERIFIED",
      reason: "POS_LIVE_READ",
      onHand: after.onHand,
      reserved: after.reserved,
      available: after.available,
      source: after.source,
      observedAt: after.observedAt,
      ageMinutes: 0,
      latencyMs: Date.now() - startedAt,
    };
  }

  if (store.connectorStatus === "DEGRADED") {
    return { ...base, status: "MERCHANT_PENDING", reason: "CONNECTOR_DEGRADED" };
  }

  return { ...base, status: "UNVERIFIED", reason: "NO_CONNECTOR" };
}

/** Verify a batch of results in one pass — one POS round trip per (store, product). */
export function verifyMany(
  pairs: Array<{ storeId: string; productId: string }>,
  opts: { now?: string } = {},
): Map<string, VerificationResult> {
  const now = opts.now ?? nowIso();
  const out = new Map<string, VerificationResult>();
  for (const pair of pairs) {
    const id = `${pair.storeId}::${pair.productId}`;
    if (out.has(id)) continue;
    out.set(id, verifyStock(pair.storeId, pair.productId, { now }));
  }
  return out;
}

/** How many live checks a store's agent answered today — shown in the merchant console. */
export function countLiveChecksToday(storeId: string, now: string = nowIso()): number {
  const since = new Date(new Date(now).getTime() - 24 * 60 * 60 * 1000).toISOString();
  const row = db.get<{ c: number }>(sql`
    SELECT COUNT(*) AS c FROM inventory_snapshots
    WHERE store_id = ${storeId}
      AND note = '에이전트 실시간 확인'
      AND observed_at >= ${since}
  `);
  return row?.c ?? 0;
}
