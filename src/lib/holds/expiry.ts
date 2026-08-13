import { and, inArray, lt } from "drizzle-orm";
import { db, inWriteTransaction } from "@/db";
import { holdEvents, holds } from "@/db/schema";
import { newId } from "@/lib/ids";
import { nowIso } from "@/lib/time";

/** Statuses that still hold physical stock back from other shoppers. */
export const RESERVING_HOLD_STATUSES = [
  "REQUESTED",
  "PENDING_MERCHANT",
  "CONFIRMED",
  "READY",
] as const;

/**
 * Flip every reserving hold whose deadline has passed to EXPIRED, returning the
 * reserved units to the pool. Called before any availability read so a stale hold
 * can never keep an item invisible.
 *
 * Synchronous on purpose: better-sqlite3 transactions cannot span an await.
 */
export function expireStaleHolds(now: string = nowIso()): number {
  return inWriteTransaction(() => {
    const expired = db
      .select({ id: holds.id, status: holds.status })
      .from(holds)
      .where(
        and(
          inArray(holds.status, [...RESERVING_HOLD_STATUSES]),
          lt(holds.expiresAt, now),
        ),
      )
      .all();

    for (const hold of expired) {
      db.update(holds)
        .set({ status: "EXPIRED", updatedAt: now })
        .where(and(inArray(holds.id, [hold.id])))
        .run();

      db.insert(holdEvents)
        .values({
          id: newId("hev"),
          holdId: hold.id,
          actor: "SYSTEM",
          fromStatus: hold.status,
          toStatus: "EXPIRED",
          note: "예약 시간이 지나 자동 만료되었습니다. 예약 수량이 반환되었습니다.",
          createdAt: now,
        })
        .run();
    }

    return expired.length;
  });
}
