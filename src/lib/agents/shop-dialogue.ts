import { eq } from "drizzle-orm";
import { db } from "@/db";
import { products, stores } from "@/db/schema";
import type { InventorySource, Store } from "@/db/schema";
import { getStorePolicy } from "@/lib/customer/policies";
import { getEnv } from "@/lib/env";
import { DEFAULT_ORIGIN, haversineKm, walkingMinutes } from "@/lib/geo";
import { getAvailability, type AvailabilityView } from "@/lib/inventory/availability";
import { SOURCE_LABELS, type ConfidenceBucket } from "@/lib/inventory/confidence";
import {
  formatAgeKo,
  formatClockKo,
  formatDateTimeKo,
  hhmmLte,
  isoMinusMinutes,
  minutesBetween,
  nowIso,
  seoulDateKey,
  seoulHhMm,
} from "@/lib/time";
import type {
  AgentDialogueTurn,
  AvailabilityQueryMessage,
  AvailabilityResponseMessage,
  HoldRequestMessage,
  HoldResponseMessage,
} from "@/lib/types";

/**
 * Shop AI Agent 재고 문의 프로토콜 (시나리오 2).
 *
 * Before anything is reserved, the consumer agent asks the shop agent three things —
 * how many are there, when was that last checked, and what may be held automatically.
 * The shop agent answers from the snapshot table and from the store's own approved
 * `HOLD_WINDOW` policy, never from a model: quantities, prices, the multiplication in
 * `total_price` and the auto-approval decision are all computed here. The dialogue
 * builders only put those server values into a sentence.
 */

type Language = "ko" | "en";

/** Used when a store has no approved HOLD_WINDOW row of its own. */
const DEFAULT_AUTO_APPROVE_MINUTES = 45;
const DEFAULT_MAX_UNITS_PER_HOLD = 3;

/** A hold reminder fires this many minutes before it expires. */
const REMINDER_LEAD_MINUTES = 15;

/**
 * Same freshness rule the merchant agent applies in `requestHold`: promising
 * auto-approval on a snapshot that would come back `PENDING_MERCHANT` would make the
 * shop agent a liar one turn later.
 */
const DEGRADED_MAX_SNAPSHOT_AGE_MINUTES = 30;

const BUCKET_KO: Record<ConfidenceBucket, string> = {
  HIGH: "높음",
  MEDIUM: "보통",
  LOW: "낮음",
};

const BUCKET_EN: Record<ConfidenceBucket, string> = {
  HIGH: "high",
  MEDIUM: "medium",
  LOW: "low",
};

/** "POS에서 6분 전 3개 확인됐고" — the particle differs per source. */
const SOURCE_PHRASE_KO: Record<InventorySource, string> = {
  POS: "POS에서",
  MERCHANT_CONFIRMED: "점주 확인으로",
  CSV_UPLOAD: "CSV 업로드로",
  MANUAL: "수기 입력으로",
  AGENT_RECEIVING: "입고 처리로",
};

const SOURCE_PHRASE_EN: Record<InventorySource, string> = {
  POS: "Our POS",
  MERCHANT_CONFIRMED: "A staff count",
  CSV_UPLOAD: "The CSV upload",
  MANUAL: "A manual entry",
  AGENT_RECEIVING: "The receiving update",
};

type HoldWindowRules = {
  policyId: string | null;
  autoApproveMinutes: number;
  maxUnitsPerHold: number;
  approvedText: string | null;
};

/* ─────────────────────────────── availability query ─────────────────────────── */

/**
 * The shop agent's answer to "현재 수량, 마지막 확인시각, 예약 가능 정책".
 *
 * An unknown store/product is answered rather than thrown, exactly like `requestHold`
 * does with `UNKNOWN_ITEM` — an agent protocol always replies.
 */
export function queryAvailability(
  msg: AvailabilityQueryMessage,
  opts: { now?: string } = {},
): AvailabilityResponseMessage {
  const now = opts.now ?? nowIso();
  const requested = normaliseQuantity(msg.quantity);

  const store = db.select().from(stores).where(eq(stores.id, msg.store_id)).get();
  const product = db.select().from(products).where(eq(products.id, msg.product_id)).get();
  if (!store || !product) return unknownItemResponse(msg, requested, now);

  const availability = getAvailability(msg.store_id, msg.product_id, { now });
  const policy = holdWindowFor(msg.store_id);
  const pickup = getStorePolicy(msg.store_id, "PICKUP");
  const neededBy = parseIso(msg.needed_by);

  const quantityOk = availability.available >= requested;
  const withinUnitLimit = requested <= policy.maxUnitsPerHold;
  const withinWindow = deadlineWithinWindow(neededBy, policy.autoApproveMinutes, now);
  const snapshotFresh = isSnapshotFresh(availability);

  const response: AvailabilityResponseMessage = {
    request_id: msg.request_id,
    type: "AVAILABILITY_RESPONSE",
    store_id: store.id,
    product_id: product.id,
    sku: product.sku,
    on_hand: availability.onHand,
    reserved: availability.reserved,
    available: availability.available,
    requested_quantity: requested,
    quantity_ok: quantityOk,
    // Never promise more than the shelf *and* the store's own policy both allow.
    max_holdable_quantity: Math.min(availability.available, policy.maxUnitsPerHold),
    observed_at: availability.observedAt,
    source: availability.source,
    source_label: availability.confidence.sourceLabel,
    freshness_label: availability.confidence.freshnessLabel,
    confidence: availability.confidence.score,
    confidence_bucket: availability.confidence.bucket,
    hold_policy: {
      policy_id: policy.policyId,
      auto_approve_minutes: policy.autoApproveMinutes,
      max_units_per_hold: policy.maxUnitsPerHold,
      approved_text: policy.approvedText,
    },
    // The hold itself is auto-approvable on stock and quantity alone; a pickup deadline
    // beyond the window only limits how long the promise runs, and is reported separately.
    can_auto_approve: quantityOk && withinUnitLimit && snapshotFresh,
    review_reason: null,
    unit_price: product.price,
    // The multiplication happens here. A model is never asked what two of these cost.
    total_price: product.price * requested,
    // Merchant-approved copy, quoted verbatim — the agent never rewrites a policy.
    pickup_guide: pickup?.approvedText ?? null,
    walking_minutes: walkingMinutesFrom(store),
    is_open_now: isOpenNow(store, now),
    checked_at: now,
  };

  if (response.can_auto_approve) {
    return withinWindow
      ? response
      : {
          ...response,
          review_reason: windowNoteKo(
            Math.max(0, Math.round(minutesBetween(now, neededBy ?? now))),
            policy.autoApproveMinutes,
          ).trim(),
        };
  }
  return { ...response, review_reason: reviewClause(msg, response, "ko") };
}

/** 만료 15분 전 알림 시각. */
export function reminderAt(expiresAt: string): string {
  const at = new Date(expiresAt).getTime();
  if (!Number.isFinite(at)) return expiresAt;
  return isoMinusMinutes(REMINDER_LEAD_MINUTES, expiresAt);
}

/* ──────────────────────────────── dialogue turns ────────────────────────────── */

/** 시나리오 2의 앞 두 턴: 문의와 답변. */
export function buildInquiryDialogue(input: {
  query: AvailabilityQueryMessage;
  response: AvailabilityResponseMessage;
  language?: Language;
}): AgentDialogueTurn[] {
  const language = input.language ?? "ko";
  const { query, response } = input;
  return [
    {
      from: "CONSUMER_AGENT",
      label: agentLabel("CONSUMER_AGENT", language),
      text: inquiryText(query, response, language),
      payload: query,
      at: response.checked_at,
    },
    {
      from: "SHOP_AGENT",
      label: agentLabel("SHOP_AGENT", language),
      text: availabilityAnswerText(query, response, language),
      payload: response,
      at: response.checked_at,
    },
  ];
}

/** 시나리오 2의 뒤 두 턴: hold 요청과 확정 통보. */
export function buildHoldDialogue(input: {
  request: HoldRequestMessage;
  response: HoldResponseMessage;
  availability?: AvailabilityResponseMessage | null;
  language?: Language;
}): AgentDialogueTurn[] {
  const language = input.language ?? "ko";
  const { request, response } = input;
  const availability = input.availability ?? null;
  return [
    {
      from: "CONSUMER_AGENT",
      label: agentLabel("CONSUMER_AGENT", language),
      text: holdRequestText(request, language),
      payload: request,
      at: response.checked_at,
    },
    {
      from: "SHOP_AGENT",
      label: agentLabel("SHOP_AGENT", language),
      text: holdAnswerText(request, response, availability, language),
      payload: response,
      at: response.checked_at,
    },
  ];
}

/* ─────────────────────────────── sentence builders ──────────────────────────── */

function inquiryText(
  query: AvailabilityQueryMessage,
  response: AvailabilityResponseMessage,
  language: Language,
): string {
  const sku = response.sku || query.product_id;
  const count = response.requested_quantity;
  const deadline = parseIso(query.needed_by);

  if (language === "en") {
    const when = deadline
      ? `before ${deadlinePhrase(deadline, response.checked_at, "en")}`
      : "right now";
    return `Can ${countEn(count)} of ${sku} be picked up ${when}? Please share the current quantity, when it was last checked, and your hold policy.`;
  }
  const ask = deadline
    ? `${countKo(count)}가 ${deadlinePhrase(deadline, response.checked_at, "ko")} 이전 픽업 가능한가요?`
    : `${countKo(count)}를 지금 픽업할 수 있나요?`;
  return `상품 ${sku} ${ask} 현재 수량, 마지막 확인시각, 예약 가능 정책을 알려주세요.`;
}

function availabilityAnswerText(
  query: AvailabilityQueryMessage,
  response: AvailabilityResponseMessage,
  language: Language,
): string {
  const policy = response.hold_policy;
  const requested = response.requested_quantity;

  if (language === "en") {
    const stock =
      `${SOURCE_PHRASE_EN[response.source]} showed ${unitsEn(response.on_hand)} ${ageEn(response.observed_at, response.checked_at)}, ` +
      (response.reserved > 0
        ? `and ${unitsEn(response.reserved)} ${response.reserved === 1 ? "is" : "are"} already on hold, so ${unitsEn(response.available)} ${response.available === 1 ? "is" : "are"} available.`
        : `and nothing is on hold, so ${unitsEn(response.available)} ${response.available === 1 ? "is" : "are"} available.`);
    const confidence = `Stock confidence is ${BUCKET_EN[response.confidence_bucket]}.`;
    const wanted = parseIso(query.needed_by);
    const minutesWanted = wanted
      ? Math.max(0, Math.round(minutesBetween(response.checked_at, wanted)))
      : 0;
    const closing = response.can_auto_approve
      ? `A ${policy.auto_approve_minutes}-minute hold is inside this store's auto-approval window, so ${countEn(requested)} can be reserved${requested > 1 ? " together" : ""}.` +
        (minutesWanted > policy.auto_approve_minutes
          ? windowNoteEn(minutesWanted, policy.auto_approve_minutes)
          : "")
      : reviewClause(query, response, "en");
    return `${stock} ${confidence} ${closing}`;
  }

  const stock =
    `${SOURCE_PHRASE_KO[response.source]} ${formatAgeKo(response.observed_at, response.checked_at)} ${response.on_hand}개 확인됐고, ` +
    (response.reserved > 0
      ? `기존 hold ${response.reserved}개가 있어 가용재고는 ${response.available}개입니다.`
      : `예약된 수량이 없어 가용재고는 ${response.available}개입니다.`);
  const confidence = `재고 신뢰도는 ${BUCKET_KO[response.confidence_bucket]}입니다.`;
  const closing = response.can_auto_approve
    ? `${policy.auto_approve_minutes}분 hold는 자동 승인 범위이며 ${countKo(requested)}를 ${requested > 1 ? "함께 " : ""}예약할 수 있습니다.` +
      (response.review_reason ? ` ${response.review_reason}` : "")
    : reviewClause(query, response, "ko");
  return `${stock} ${confidence} ${closing}`;
}

function holdRequestText(request: HoldRequestMessage, language: Language): string {
  const count = normaliseQuantity(request.quantity);
  const until = seoulHhMm(request.requested_until);
  if (language === "en") {
    return `Please hold ${countEn(count)} until ${until}. Return the total price and the pickup location to share with the customer.`;
  }
  return `${countKo(count)}를 ${until}까지 hold 요청합니다. 고객에게 공유할 총액과 픽업 위치를 반환해주세요.`;
}

function holdAnswerText(
  request: HoldRequestMessage,
  response: HoldResponseMessage,
  availability: AvailabilityResponseMessage | null,
  language: Language,
): string {
  const count = normaliseQuantity(request.quantity);
  // Priced here from the unit price the shop agent already quoted — never re-derived
  // from the earlier `total_price`, which was computed for its own quantity.
  const total = availability ? availability.unit_price * count : null;
  // Merchant-approved copy ends in its own full stop; drop it so the sentence it gets
  // spliced into does not read "…말씀해 주세요., pickup code".
  const guide = availability?.pickup_guide?.trim().replace(/[.。]$/, "") ?? null;
  const reminder = response.expires_at ? reminderAt(response.expires_at) : null;

  if (language === "en") {
    if (response.status === "REJECTED" || !response.hold_id) {
      return `I couldn't confirm a hold for ${countEn(count)}. ${unitsEn(response.available_quantity)} ${response.available_quantity === 1 ? "is" : "are"} available right now.`;
    }
    const head =
      response.status === "CONFIRMED"
        ? `Hold ${response.hold_id} confirmed.`
        : `Hold ${response.hold_id} received; the shop owner will confirm it shortly.`;
    const facts = [
      total === null ? null : `total ${moneyEn(total)}`,
      response.pickup_code ? `pickup code ${response.pickup_code}` : null,
    ].filter((part): part is string => part !== null);
    const factLine = facts.length > 0 ? ` ${capitalise(facts.join(", "))}.` : "";
    // The pickup note is merchant-approved Korean copy — quoted, never translated.
    const guideLine = guide ? ` Pickup: ${guide}` : "";
    const reminderLine = reminder
      ? ` I'll send an expiry reminder at ${clockEn(reminder)}.`
      : "";
    return `${head}${factLine}${guideLine}${reminderLine}`;
  }

  if (response.status === "REJECTED" || !response.hold_id) {
    return `${countKo(count)} 예약은 확정하지 못했습니다. 지금 예약 가능한 수량은 ${response.available_quantity}개입니다.`;
  }
  const head =
    response.status === "CONFIRMED"
      ? `hold ${response.hold_id} 확정.`
      : `hold ${response.hold_id} 접수, 점주 확인 후 확정됩니다.`;
  const facts = [
    total === null ? null : `총액 ${moneyKo(total)}`,
    response.pickup_code ? `픽업 코드 ${response.pickup_code}` : null,
  ].filter((part): part is string => part !== null);
  const factLine = facts.length > 0 ? ` ${facts.join(", ")}.` : "";
  const guideLine = guide ? ` ${guide}` : "";
  const reminderLine = reminder
    ? ` ${formatClockKo(reminder)}에 만료 알림을 보내겠습니다.`
    : "";
  return `${head}${factLine}${guideLine}${reminderLine}`;
}

/**
 * Why the shop agent cannot auto-approve, as one sentence.
 *
 * The branches are tested in the same order `queryAvailability` ANDs the conditions,
 * so the first failing one is named; staleness is the residual case (it is the only
 * condition that cannot be re-derived from the response alone).
 */
function reviewClause(
  query: AvailabilityQueryMessage,
  response: AvailabilityResponseMessage,
  language: Language,
): string {
  const requested = response.requested_quantity;
  const policy = response.hold_policy;
  const neededBy = parseIso(query.needed_by);
  const minutesLeft = neededBy
    ? Math.round(minutesBetween(response.checked_at, neededBy))
    : 0;

  if (language === "en") {
    if (!response.quantity_ok) {
      return `Only ${unitsEn(response.available)} ${response.available === 1 ? "is" : "are"} free right now, so ${countEn(requested)} cannot be held.`;
    }
    if (requested > policy.max_units_per_hold) {
      return `A single hold covers up to ${policy.max_units_per_hold} units at this store, so ${countEn(requested)} needs staff confirmation.`;
    }
    if (neededBy && minutesLeft > policy.auto_approve_minutes) {
      return `Pickup is ${minutesLeft} minutes away, beyond the ${policy.auto_approve_minutes}-minute auto-approval window, so staff need to confirm.`;
    }
    return `The last stock check was ${ageEn(response.observed_at, response.checked_at)}, so staff need to confirm before holding.`;
  }

  if (!response.quantity_ok) {
    return `현재 가용 재고가 ${response.available}개라 ${countKo(requested)} 예약은 어렵습니다.`;
  }
  if (requested > policy.max_units_per_hold) {
    return `1회 최대 ${policy.max_units_per_hold}개까지 자동 승인되어 ${countKo(requested)} 예약은 점주 확인이 필요합니다.`;
  }
  if (neededBy && minutesLeft > policy.auto_approve_minutes) {
    return `픽업 희망 시각까지 ${minutesLeft}분 남아 자동 승인 범위(${policy.auto_approve_minutes}분)를 넘어 점주 확인이 필요합니다.`;
  }
  return `마지막 재고 확인이 ${formatAgeKo(response.observed_at, response.checked_at)} 기준이라 예약 전에 점주 확인이 필요합니다.`;
}

/* ──────────────────────────────── policy + stock ────────────────────────────── */

function holdWindowFor(storeId: string): HoldWindowRules {
  const policy = getStorePolicy(storeId, "HOLD_WINDOW");
  const rules = parseRules(policy?.structuredRules ?? null);
  return {
    policyId: policy?.id ?? null,
    autoApproveMinutes: positiveInt(rules.autoApproveMinutes, DEFAULT_AUTO_APPROVE_MINUTES),
    maxUnitsPerHold: positiveInt(rules.maxUnitsPerHold, DEFAULT_MAX_UNITS_PER_HOLD),
    approvedText: policy?.approvedText ?? null,
  };
}

function isSnapshotFresh(availability: AvailabilityView): boolean {
  if (!availability.hasData) return false;
  const age = availability.confidence.ageMinutes;
  const connectorWeak =
    availability.connectorStatus === "NONE" || availability.connectorStatus === "DEGRADED";
  if (age > getEnv().holdMaxSnapshotAgeMinutes) return false;
  return !(connectorWeak && age > DEGRADED_MAX_SNAPSHOT_AGE_MINUTES);
}

/**
 * A deadline already past tells us nothing (`computeRequestedUntil` ignores it too),
 * and no deadline at all means the hold simply runs for the store's own window.
 */
function deadlineWithinWindow(
  neededBy: string | null,
  autoApproveMinutes: number,
  now: string,
): boolean {
  if (!neededBy) return true;
  const minutesLeft = minutesBetween(now, neededBy);
  if (minutesLeft <= 0) return true;
  return minutesLeft <= autoApproveMinutes;
}

/**
 * The window bounds how long the shop will *hold* stock unaided, not when the customer
 * may turn up. A shopper who says "I fly tonight" still gets an auto-approved 45-minute
 * hold — they simply have to collect within it. Only the promise beyond the window needs
 * a person, and the sentence below says so rather than refusing outright.
 */
function windowNoteEn(minutesLeft: number, autoApproveMinutes: number): string {
  return ` You wanted it held for ${minutesLeft} minutes; anything past ${autoApproveMinutes} minutes would need staff confirmation.`;
}

function windowNoteKo(minutesLeft: number, autoApproveMinutes: number): string {
  return ` 다만 ${minutesLeft}분 뒤까지 잡아두는 것은 자동 승인 범위(${autoApproveMinutes}분) 밖이라, 그 이상은 점주 확인이 필요합니다.`;
}

function unknownItemResponse(
  msg: AvailabilityQueryMessage,
  requested: number,
  now: string,
): AvailabilityResponseMessage {
  return {
    request_id: msg.request_id,
    type: "AVAILABILITY_RESPONSE",
    store_id: msg.store_id,
    product_id: msg.product_id,
    sku: "",
    on_hand: 0,
    reserved: 0,
    available: 0,
    requested_quantity: requested,
    quantity_ok: false,
    max_holdable_quantity: 0,
    observed_at: now,
    source: "MANUAL",
    source_label: SOURCE_LABELS.MANUAL,
    freshness_label: "재고 정보 없음",
    confidence: 0,
    confidence_bucket: "LOW",
    hold_policy: {
      policy_id: null,
      auto_approve_minutes: DEFAULT_AUTO_APPROVE_MINUTES,
      max_units_per_hold: DEFAULT_MAX_UNITS_PER_HOLD,
      approved_text: null,
    },
    can_auto_approve: false,
    review_reason: "요청하신 매장 또는 상품 정보를 찾을 수 없습니다.",
    unit_price: 0,
    total_price: 0,
    pickup_guide: null,
    walking_minutes: 0,
    is_open_now: false,
    checked_at: now,
  };
}

function walkingMinutesFrom(store: Store): number {
  return walkingMinutes(
    haversineKm(DEFAULT_ORIGIN, { latitude: store.latitude, longitude: store.longitude }),
  );
}

function isOpenNow(store: Store, now: string): boolean {
  const clock = seoulHhMm(now);
  // Stores that close after midnight ("18:00"–"02:00") wrap around the day boundary.
  if (hhmmLte(store.openTime, store.closeTime)) {
    return hhmmLte(store.openTime, clock) && hhmmLte(clock, store.closeTime);
  }
  return hhmmLte(store.openTime, clock) || hhmmLte(clock, store.closeTime);
}

/* ───────────────────────────────── formatting ───────────────────────────────── */

function agentLabel(from: AgentDialogueTurn["from"], language: Language): string {
  if (language === "en") return from === "CONSUMER_AGENT" ? "Consumer Agent" : "Shop Agent";
  return from === "CONSUMER_AGENT" ? "소비자 에이전트" : "상점 에이전트";
}

/** "오늘 17:30", or the date too when the deadline is not today in Seoul. */
function deadlinePhrase(deadline: string, now: string, language: Language): string {
  const sameDay = seoulDateKey(deadline) === seoulDateKey(now);
  if (language === "en") {
    return sameDay ? `${seoulHhMm(deadline)} today` : clockEn(deadline);
  }
  return sameDay ? `오늘 ${seoulHhMm(deadline)}` : formatDateTimeKo(deadline);
}

const KO_COUNTS = ["", "한 개", "두 개", "세 개", "네 개", "다섯 개"];

function countKo(quantity: number): string {
  return KO_COUNTS[quantity] ?? `${quantity}개`;
}

const EN_COUNTS = ["", "one unit", "two units", "three units", "four units", "five units"];

function countEn(quantity: number): string {
  return EN_COUNTS[quantity] ?? `${quantity} units`;
}

function unitsEn(quantity: number): string {
  return `${quantity} ${quantity === 1 ? "unit" : "units"}`;
}

function moneyKo(amount: number): string {
  return `${amount.toLocaleString("ko-KR")}원`;
}

function moneyEn(amount: number): string {
  return `₩${amount.toLocaleString("en-US")}`;
}

/** "4:25 PM" in Seoul — the store's clock, whatever language the customer writes in. */
function clockEn(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Seoul",
  }).format(new Date(iso));
}

/** "just now", "6 minutes ago", "2 hours ago", "3 days ago". */
function ageEn(observedAt: string, now: string): string {
  const minutes = Math.floor(Math.max(0, minutesBetween(observedAt, now)));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

function capitalise(text: string): string {
  return text.length === 0 ? text : `${text[0].toUpperCase()}${text.slice(1)}`;
}

/* ───────────────────────────────── small helpers ────────────────────────────── */

function normaliseQuantity(quantity: number): number {
  return Math.max(1, Math.round(Number(quantity) || 1));
}

function parseIso(value?: string | null): string | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function parseRules(json: string | null): Record<string, unknown> {
  if (!json) return {};
  try {
    const parsed: unknown = JSON.parse(json);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function positiveInt(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : fallback;
}
