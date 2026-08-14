import { desc, eq, inArray, sql } from "drizzle-orm";
import { db, inWriteTransaction } from "@/db";
import { holdEvents, holds, products, stores } from "@/db/schema";
import type { Hold, HoldEvent, HoldStatus, Product, Store } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { DEFAULT_ORIGIN, haversineKm, walkingMinutes } from "@/lib/geo";
import { expireStaleHolds } from "@/lib/holds/expiry";
import { newId, newPickupCode } from "@/lib/ids";
import { applyMovement, getAvailability } from "@/lib/inventory/availability";
import { verifyStock } from "@/lib/inventory/verification";
import { findSubstitutes } from "@/lib/search/service";
import { freshnessLabel } from "@/lib/i18n-merchant";
import {
  holdGrantedSentence,
  holdPendingSentence,
  shortStockSentence,
} from "@/lib/merchant/prose";
import {
  formatAge,
  formatClock,
  formatClockKo,
  isPast,
  isoPlusMinutes,
  minutesBetween,
  nowIso,
  seoulTodayAt,
} from "@/lib/time";
import type {
  HoldDecision,
  Locale,
  HoldRequestMessage,
  HoldResponseMessage,
  HoldView,
  OfferProduct,
  OfferStore,
  SubstituteOffer,
} from "@/lib/types";

/**
 * The hold protocol: consumer agent asks, merchant agent answers, stock moves once.
 *
 * Two rules make this module safety-critical, and both are enforced here rather than
 * anywhere upstream:
 *   1. the decision *and* the insert happen inside one `inWriteTransaction`, so two
 *      shoppers racing for the last unit cannot both be told "확정";
 *   2. `PICKED_UP` is the only transition that touches physical stock.
 * Every quantity, deadline and status in the response is computed here — a model may
 * later phrase these values, never produce them.
 */

export type HoldActor =
  | "MERCHANT_USER"
  | "MERCHANT_AGENT"
  | "CONSUMER_AGENT"
  | "CUSTOMER_SERVICE_AGENT"
  | "SYSTEM";

export const HOLD_STATUS_LABELS: Record<HoldStatus, string> = {
  REQUESTED: "요청 접수",
  PENDING_MERCHANT: "점주 확인 대기",
  CONFIRMED: "예약 확정",
  READY: "픽업 준비 완료",
  PICKED_UP: "픽업 완료",
  REJECTED: "예약 거절",
  CANCELLED: "예약 취소",
  EXPIRED: "예약 만료",
};

/** The whole status machine, in one place. Anything not listed here is refused. */
export const ALLOWED_TRANSITIONS: Record<HoldStatus, readonly HoldStatus[]> = {
  REQUESTED: ["PENDING_MERCHANT", "CONFIRMED", "REJECTED", "CANCELLED"],
  PENDING_MERCHANT: ["CONFIRMED", "REJECTED", "CANCELLED", "EXPIRED"],
  CONFIRMED: ["READY", "PICKED_UP", "CANCELLED", "EXPIRED"],
  READY: ["PICKED_UP", "CANCELLED", "EXPIRED"],
  PICKED_UP: [],
  REJECTED: [],
  CANCELLED: [],
  EXPIRED: [],
};

const TERMINAL_STATUSES: readonly HoldStatus[] = ["PICKED_UP", "REJECTED", "CANCELLED", "EXPIRED"];

/** Statuses a customer may still extend. */
const EXTENDABLE_STATUSES: readonly HoldStatus[] = ["CONFIRMED", "READY"];

/**
 * A store without a healthy live connector is trusted for 30분 only; after that the
 * merchant has to confirm by hand even though the units stay reserved.
 */
const DEGRADED_MAX_SNAPSHOT_AGE_MINUTES = 30;

const DEFAULT_TRANSITION_NOTES: Record<HoldStatus, string> = {
  REQUESTED: "예약 요청이 접수되었습니다.",
  PENDING_MERCHANT: "점주 확인이 필요한 예약입니다.",
  CONFIRMED: "예약이 확정되었습니다.",
  READY: "상품을 픽업대에 준비했습니다.",
  PICKED_UP: "고객이 상품을 수령했습니다. 실물 재고에서 차감되었습니다.",
  REJECTED: "예약이 거절되었습니다.",
  CANCELLED: "예약이 취소되었습니다.",
  EXPIRED: "예약 시간이 지나 만료되었습니다.",
};

/* ────────────────────────────────── requestHold ─────────────────────────────── */

/**
 * Deterministic key so a double-clicked "예약하기" cannot book twice even when the
 * client forgets to send one. `HoldRequestMessage` has no key field — the caller may
 * pass an explicit one through `opts`.
 */
export function holdIdempotencyKey(input: {
  sessionId: string;
  storeId: string;
  productId: string;
  requestedUntil: string;
}): string {
  return `hold:${input.sessionId}:${input.storeId}:${input.productId}:${input.requestedUntil}`;
}

export function requestHold(
  msg: HoldRequestMessage,
  opts: { idempotencyKey?: string | null; now?: string } = {},
): HoldResponseMessage {
  const now = opts.now ?? nowIso();
  const quantity = Math.max(1, Math.round(Number(msg.quantity) || 1));

  return inWriteTransaction(() => {
    // BEGIN IMMEDIATE is already held: from here on nobody else can reserve a unit.
    expireStaleHolds(now);

    const store = db.select().from(stores).where(eq(stores.id, msg.store_id)).get();
    const product = db.select().from(products).where(eq(products.id, msg.product_id)).get();
    if (!store || !product) {
      return rejection(msg, now, 0, "UNKNOWN_ITEM", "요청하신 매장 또는 상품 정보를 찾을 수 없습니다.", []);
    }

    const requestedUntil = computeRequestedUntil(msg.store_id, msg.requested_until, now);
    const idempotencyKey =
      opts.idempotencyKey?.trim() ||
      holdIdempotencyKey({
        sessionId: msg.session_id,
        storeId: msg.store_id,
        productId: msg.product_id,
        requestedUntil,
      });

    const existing = db.select().from(holds).where(eq(holds.idempotencyKey, idempotencyKey)).get();
    if (existing) return replayResponse(msg.request_id, existing, now);

    const language: Locale = msg.language ?? "ko";
    const availability = getAvailability(msg.store_id, msg.product_id, { now, skipExpiry: true });
    const age = availability.confidence.ageMinutes;
    const maxAge = getEnv().holdMaxSnapshotAgeMinutes;
    const connectorWeak =
      availability.connectorStatus === "NONE" || availability.connectorStatus === "DEGRADED";
    const snapshotStale = age > maxAge || (connectorWeak && age > DEGRADED_MAX_SNAPSHOT_AGE_MINUTES);

    if (availability.available < quantity) {
      const detail = shortStockSentence(
        language,
        freshnessLabel(language, availability.source, availability.confidence.ageMinutes),
        availability.available,
        quantity,
      );
      return rejection(
        msg,
        now,
        availability.available,
        "OUT_OF_STOCK",
        detail,
        substitutesFor(msg.product_id, msg.store_id, now, msg.max_price ?? null),
      );
    }

    const status: HoldStatus = snapshotStale ? "PENDING_MERCHANT" : "CONFIRMED";
    const reason = snapshotStale ? "SNAPSHOT_STALE" : "STOCK_AVAILABLE";
    const reasonDetail = snapshotStale
      ? holdPendingSentence(language, formatAge(language, availability.observedAt, now), quantity)
      : holdGrantedSentence(
          language,
          freshnessLabel(language, availability.source, availability.confidence.ageMinutes),
          availability.available,
          quantity,
          formatClock(language, requestedUntil),
        );

    const holdId = newId("hold");
    const pickupCode = newPickupCode();

    db.insert(holds)
      .values({
        id: holdId,
        sessionId: msg.session_id,
        customerName: msg.customer_name ?? null,
        storeId: msg.store_id,
        productId: msg.product_id,
        quantity,
        status,
        requestedUntil,
        expiresAt: requestedUntil,
        pickupCode,
        inventoryObservedAt: msg.inventory_observed_at ?? availability.observedAt,
        reason,
        reasonDetail,
        customerNote: msg.customer_note ?? null,
        idempotencyKey,
        extensionCount: 0,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    db.insert(holdEvents)
      .values({
        id: newId("hev"),
        holdId,
        actor: "MERCHANT_AGENT",
        fromStatus: "REQUESTED",
        toStatus: status,
        note: reasonDetail,
        createdAt: now,
      })
      .run();

    return {
      request_id: msg.request_id,
      type: "HOLD_RESPONSE",
      status: status === "CONFIRMED" ? "CONFIRMED" : "PENDING_MERCHANT",
      hold_id: holdId,
      expires_at: requestedUntil,
      pickup_code: pickupCode,
      reason,
      reason_detail: reasonDetail,
      available_quantity: availability.available,
      checked_at: now,
    };
  });
}

/** A rejection reserves nothing, so it writes no row — a later retry may still succeed. */
function rejection(
  msg: HoldRequestMessage,
  now: string,
  availableQuantity: number,
  reason: string,
  reasonDetail: string,
  substitutes: SubstituteOffer[],
): HoldResponseMessage {
  return {
    request_id: msg.request_id,
    type: "HOLD_RESPONSE",
    status: "REJECTED",
    hold_id: null,
    expires_at: null,
    pickup_code: null,
    reason,
    reason_detail: reasonDetail,
    available_quantity: availableQuantity,
    checked_at: now,
    substitutes,
  };
}

/** A broken substitute search must never turn a clean rejection into a 500. */
function substitutesFor(
  productId: string,
  storeId: string,
  now: string,
  maxPrice: number | null,
): SubstituteOffer[] {
  try {
    const substitutes = findSubstitutes({
      productId,
      storeId,
      // Carry the customer's stated budget so the fallback respects it too.
      intent: maxPrice ? { maxPrice } : undefined,
      excludeOfferIds: [`${storeId}:${productId}`],
      limit: 3,
      now,
    });
    // An alternative is only worth offering if someone can confirm it is really there.
    return substitutes.map((substitute) => ({
      ...substitute,
      verification: verifyStock(substitute.store.id, substitute.product.id, { now }),
    }));
  } catch {
    return [];
  }
}

function decisionFor(status: HoldStatus): HoldDecision {
  if (status === "CONFIRMED" || status === "READY" || status === "PICKED_UP") return "CONFIRMED";
  if (status === "REQUESTED" || status === "PENDING_MERCHANT") return "PENDING_MERCHANT";
  return "REJECTED";
}

/** Same idempotency key ⇒ same answer, rebuilt from the stored hold. */
function replayResponse(requestId: string, hold: Hold, now: string): HoldResponseMessage {
  const availability = getAvailability(hold.storeId, hold.productId, { now, skipExpiry: true });
  const status = decisionFor(hold.status);
  const reason =
    hold.status === "CANCELLED"
      ? "HOLD_CANCELLED"
      : hold.status === "EXPIRED"
        ? "HOLD_EXPIRED"
        : (hold.reason ?? "EXISTING_HOLD");
  const detail =
    hold.status === "CANCELLED" || hold.status === "EXPIRED"
      ? `${HOLD_STATUS_LABELS[hold.status]} 상태인 예약입니다. 새로 예약해 주세요.`
      : (hold.reasonDetail ?? `이미 접수된 예약입니다. 현재 상태는 '${HOLD_STATUS_LABELS[hold.status]}'입니다.`);

  return {
    request_id: requestId,
    type: "HOLD_RESPONSE",
    status,
    hold_id: hold.id,
    expires_at: hold.expiresAt,
    pickup_code: hold.pickupCode,
    reason,
    reason_detail: detail,
    available_quantity: availability.available,
    checked_at: now,
    ...(status === "REJECTED"
      ? { substitutes: substitutesFor(hold.productId, hold.storeId, now, null) }
      : {}),
  };
}

/* ─────────────────────────────────── deadlines ──────────────────────────────── */

/** Today's closing time in Seoul; after hours it rolls to the next day. */
function nextClosing(store: Store, now: string): string {
  const closing = seoulTodayAt(store.closeTime, now);
  return isPast(closing, now) ? isoPlusMinutes(24 * 60, closing) : closing;
}

export function computeRequestedUntil(
  storeId: string,
  neededBy?: string | null,
  now: string = nowIso(),
): string {
  const fallback = isoPlusMinutes(getEnv().holdDefaultMinutes, now);
  const store = db.select().from(stores).where(eq(stores.id, storeId)).get();
  const wanted = parseIso(neededBy);
  // A deadline already in the past tells us nothing — use the default window instead.
  const candidate = wanted && !isPast(wanted, now) ? wanted : fallback;
  if (!store) return candidate;

  const limits = [nextClosing(store, now)];
  // A store that publishes an auto-approval window means it: asking to hold something
  // for eight hours is not a hold the shop agent can grant on its own, so we ask for
  // what it *can* grant and tell the customer that time instead.
  const autoApproveMinutes = autoApproveWindowMinutes(storeId);
  if (autoApproveMinutes !== null) limits.push(isoPlusMinutes(autoApproveMinutes, now));

  const cap = limits.reduce((earliest, value) =>
    new Date(value).getTime() < new Date(earliest).getTime() ? value : earliest,
  );
  return new Date(candidate).getTime() <= new Date(cap).getTime() ? candidate : cap;
}

/** Minutes a store's approved HOLD_WINDOW policy lets the agent hold stock unaided. */
function autoApproveWindowMinutes(storeId: string): number | null {
  const row = db.get<{ structured_rules: string }>(
    sql`SELECT structured_rules FROM store_policies
        WHERE store_id = ${storeId} AND policy_type = 'HOLD_WINDOW'
        ORDER BY version DESC LIMIT 1`,
  );
  if (!row) return null;
  try {
    const rules = JSON.parse(row.structured_rules) as { autoApproveMinutes?: number };
    const minutes = Number(rules.autoApproveMinutes);
    return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
  } catch {
    return null;
  }
}

function parseIso(value?: string | null): string | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/* ──────────────────────────────────── views ─────────────────────────────────── */

function toOfferStore(store: Store): OfferStore {
  return {
    id: store.id,
    name: store.name,
    address: store.address,
    openTime: store.openTime,
    closeTime: store.closeTime,
    phone: store.phone,
    connectorStatus: store.connectorStatus,
    connectorKind: store.connectorKind,
  };
}

function toOfferProduct(product: Product): OfferProduct {
  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    category: product.category,
    color: product.color,
    size: product.size,
    gender: product.gender,
    price: product.price,
    sku: product.sku,
    description: product.description,
  };
}

function buildHoldViews(rows: Hold[], now: string): HoldView[] {
  if (rows.length === 0) return [];
  const storeRows = db
    .select()
    .from(stores)
    .where(inArray(stores.id, [...new Set(rows.map((r) => r.storeId))]))
    .all();
  const productRows = db
    .select()
    .from(products)
    .where(inArray(products.id, [...new Set(rows.map((r) => r.productId))]))
    .all();
  const eventRows = db
    .select()
    .from(holdEvents)
    .where(inArray(holdEvents.holdId, rows.map((r) => r.id)))
    // rowid keeps two events written in the same millisecond in insertion order.
    .orderBy(sql`created_at ASC, rowid ASC`)
    .all();

  const storeById = new Map(storeRows.map((s) => [s.id, s]));
  const productById = new Map(productRows.map((p) => [p.id, p]));
  const eventsByHold = new Map<string, HoldEvent[]>();
  for (const event of eventRows) {
    const list = eventsByHold.get(event.holdId) ?? [];
    list.push(event);
    eventsByHold.set(event.holdId, list);
  }

  const views: HoldView[] = [];
  for (const hold of rows) {
    const store = storeById.get(hold.storeId);
    const product = productById.get(hold.productId);
    if (!store || !product) continue;

    const distanceKm =
      Math.round(
        haversineKm(DEFAULT_ORIGIN, { latitude: store.latitude, longitude: store.longitude }) * 100,
      ) / 100;
    const terminal = TERMINAL_STATUSES.includes(hold.status);
    const isExpired = hold.status === "EXPIRED" || (!terminal && isPast(hold.expiresAt, now));
    const minutesLeft =
      terminal || isExpired ? 0 : Math.max(0, Math.round(minutesBetween(now, hold.expiresAt)));

    views.push({
      id: hold.id,
      status: hold.status,
      statusLabel: HOLD_STATUS_LABELS[hold.status],
      quantity: hold.quantity,
      pickupCode: hold.pickupCode,
      requestedUntil: hold.requestedUntil,
      expiresAt: hold.expiresAt,
      createdAt: hold.createdAt,
      updatedAt: hold.updatedAt,
      reason: hold.reason,
      reasonDetail: hold.reasonDetail,
      customerNote: hold.customerNote,
      extensionCount: hold.extensionCount,
      sessionId: hold.sessionId,
      customerName: hold.customerName,
      store: toOfferStore(store),
      product: toOfferProduct(product),
      walkingMinutes: walkingMinutes(distanceKm),
      distanceKm,
      events: (eventsByHold.get(hold.id) ?? []).map((event) => ({
        id: event.id,
        actor: event.actor,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        note: event.note,
        createdAt: event.createdAt,
      })),
      isExpired,
      minutesLeft,
    });
  }
  return views;
}

export function getHoldView(
  holdId: string,
  opts: { now?: string; skipExpiry?: boolean } = {},
): HoldView | null {
  const now = opts.now ?? nowIso();
  if (!opts.skipExpiry) expireStaleHolds(now);
  const hold = db.select().from(holds).where(eq(holds.id, holdId)).get();
  if (!hold) return null;
  return buildHoldViews([hold], now)[0] ?? null;
}

export function listHoldsForSession(sessionId: string, opts: { now?: string } = {}): HoldView[] {
  const now = opts.now ?? nowIso();
  expireStaleHolds(now);
  const rows = db
    .select()
    .from(holds)
    .where(eq(holds.sessionId, sessionId))
    .orderBy(desc(holds.createdAt))
    .all();
  return buildHoldViews(rows, now);
}

export function listHoldsForStore(
  storeId: string,
  opts: { statuses?: HoldStatus[]; now?: string } = {},
): HoldView[] {
  const now = opts.now ?? nowIso();
  expireStaleHolds(now);
  const statuses = opts.statuses?.length ? opts.statuses : null;
  const rows = db
    .select()
    .from(holds)
    .where(
      statuses
        ? sql`${holds.storeId} = ${storeId} AND ${holds.status} IN (${sql.join(
            statuses.map((s) => sql`${s}`),
            sql`, `,
          )})`
        : eq(holds.storeId, storeId),
    )
    .orderBy(desc(holds.createdAt))
    .all();
  return buildHoldViews(rows, now);
}

/* ───────────────────────────────── transitions ──────────────────────────────── */

export function transitionHold(input: {
  holdId: string;
  to: HoldStatus;
  actor: HoldActor;
  actorUserId?: string | null;
  note?: string | null;
  now?: string;
}): { ok: boolean; hold: HoldView | null; error?: string } {
  const now = input.now ?? nowIso();

  return inWriteTransaction(() => {
    expireStaleHolds(now);

    const hold = db.select().from(holds).where(eq(holds.id, input.holdId)).get();
    if (!hold) return { ok: false, hold: null, error: "예약을 찾을 수 없습니다." };

    const from = hold.status;
    if (from === input.to) {
      return {
        ok: false,
        hold: buildHoldViews([hold], now)[0] ?? null,
        error: `이미 '${HOLD_STATUS_LABELS[from]}' 상태입니다.`,
      };
    }
    if (!ALLOWED_TRANSITIONS[from].includes(input.to)) {
      return {
        ok: false,
        hold: buildHoldViews([hold], now)[0] ?? null,
        error: TERMINAL_STATUSES.includes(from)
          ? `'${HOLD_STATUS_LABELS[from]}' 상태의 예약은 더 이상 변경할 수 없습니다.`
          : `'${HOLD_STATUS_LABELS[from]}' 상태에서는 '${HOLD_STATUS_LABELS[input.to]}'(으)로 변경할 수 없습니다.`,
      };
    }

    // The single place where a hold turns into a physical stock movement.
    if (input.to === "PICKED_UP") {
      applyPickupMovement(hold, now);
    }

    db.update(holds).set({ status: input.to, updatedAt: now }).where(eq(holds.id, hold.id)).run();

    writeEvent({
      holdId: hold.id,
      actor: input.actor,
      actorUserId: input.actorUserId ?? null,
      fromStatus: from,
      toStatus: input.to,
      note: input.note ?? DEFAULT_TRANSITION_NOTES[input.to],
      now,
    });

    return { ok: true, hold: getHoldView(hold.id, { now, skipExpiry: true }) };
  });
}

/** Appends the SALE movement *and* the resulting snapshot, so `observed_at` moves too. */
function applyPickupMovement(hold: Hold, now: string): void {
  applyMovement({
    storeId: hold.storeId,
    productId: hold.productId,
    type: "SALE",
    quantityDelta: -hold.quantity,
    source: "POS",
    snapshotSource: "POS",
    referenceId: hold.id,
    note: "예약 픽업 완료",
    occurredAt: now,
  });
}

/** `hold_events` has no actor_user_id column, so the user id rides along in the note. */
function writeEvent(input: {
  holdId: string;
  actor: HoldActor;
  actorUserId: string | null;
  fromStatus: string | null;
  toStatus: string;
  note: string | null;
  now: string;
}): void {
  const note = [input.note, input.actorUserId ? `담당자: ${input.actorUserId}` : null]
    .filter(Boolean)
    .join(" · ");
  db.insert(holdEvents)
    .values({
      id: newId("hev"),
      holdId: input.holdId,
      actor: input.actor,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      note: note || null,
      createdAt: input.now,
    })
    .run();
}

/* ────────────────────────────────── extension ───────────────────────────────── */

export function extendHold(input: {
  holdId: string;
  requestedUntil: string;
  actor: "CUSTOMER_SERVICE_AGENT" | "MERCHANT_USER";
  note?: string | null;
  now?: string;
}): { ok: boolean; hold: HoldView | null; reason: string } {
  const now = input.now ?? nowIso();

  return inWriteTransaction(() => {
    expireStaleHolds(now);

    const hold = db.select().from(holds).where(eq(holds.id, input.holdId)).get();
    if (!hold) return { ok: false, hold: null, reason: "예약을 찾을 수 없습니다." };

    const view = () => buildHoldViews([hold], now)[0] ?? null;

    if (!EXTENDABLE_STATUSES.includes(hold.status)) {
      return {
        ok: false,
        hold: view(),
        reason: `'${HOLD_STATUS_LABELS[hold.status]}' 상태의 예약은 연장할 수 없습니다.`,
      };
    }

    const target = parseIso(input.requestedUntil);
    if (!target) return { ok: false, hold: view(), reason: "연장 요청 시각을 이해하지 못했습니다." };
    if (isPast(target, now)) {
      return { ok: false, hold: view(), reason: "이미 지난 시각으로는 연장할 수 없습니다." };
    }
    if (new Date(target).getTime() <= new Date(hold.requestedUntil).getTime()) {
      return {
        ok: false,
        hold: view(),
        reason: `현재 예약 마감(${formatClockKo(hold.requestedUntil)}) 이후 시각만 연장할 수 있습니다.`,
      };
    }

    const store = db.select().from(stores).where(eq(stores.id, hold.storeId)).get();
    if (!store) return { ok: false, hold: view(), reason: "매장 정보를 찾을 수 없습니다." };
    const closing = nextClosing(store, now);
    if (new Date(target).getTime() > new Date(closing).getTime()) {
      return {
        ok: false,
        hold: view(),
        reason: `영업 종료 시각(${formatClockKo(closing)}) 이후로는 연장할 수 없습니다.`,
      };
    }

    // The units must still physically exist — an oversold shelf cannot be extended.
    const availability = getAvailability(hold.storeId, hold.productId, { now, skipExpiry: true });
    if (availability.onHand < hold.quantity) {
      return {
        ok: false,
        hold: view(),
        reason: `현재 실물 재고가 ${availability.onHand}개뿐이라 ${hold.quantity}개 예약을 연장할 수 없습니다.`,
      };
    }

    db.update(holds)
      .set({
        requestedUntil: target,
        expiresAt: target,
        extensionCount: hold.extensionCount + 1,
        updatedAt: now,
      })
      .where(eq(holds.id, hold.id))
      .run();

    const reason = `예약 시간을 ${formatClockKo(target)}까지 연장했습니다.`;
    writeEvent({
      holdId: hold.id,
      actor: input.actor,
      actorUserId: null,
      fromStatus: hold.status,
      toStatus: hold.status,
      note: input.note ? `${reason} (${input.note})` : reason,
      now,
    });

    return { ok: true, hold: getHoldView(hold.id, { now, skipExpiry: true }), reason };
  });
}

/* ─────────────────────────────────── cancel ─────────────────────────────────── */

export function cancelHold(input: {
  holdId: string;
  reason: string;
  actor: "CONSUMER_AGENT" | "MERCHANT_USER" | "CUSTOMER_SERVICE_AGENT";
  now?: string;
}): { ok: boolean; hold: HoldView | null; reason: string } {
  const result = transitionHold({
    holdId: input.holdId,
    to: "CANCELLED",
    actor: input.actor,
    note: input.reason || DEFAULT_TRANSITION_NOTES.CANCELLED,
    now: input.now,
  });
  return {
    ok: result.ok,
    hold: result.hold,
    reason: result.ok
      ? "예약이 취소되었습니다. 예약했던 수량은 다시 판매 가능 상태가 됩니다."
      : (result.error ?? "예약을 취소할 수 없습니다."),
  };
}
