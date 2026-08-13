import { and, desc, eq, sql } from "drizzle-orm";
import { db, inWriteTransaction } from "@/db";
import {
  agentActions,
  customerConversations,
  customerMessages,
  customerServiceCases,
  stores,
} from "@/db/schema";
import type { CustomerConversation } from "@/db/schema";
import { callAgent } from "@/lib/agents/provider";
import {
  evaluateCancellation,
  evaluateHoldExtension,
  getStorePolicy,
  listStorePolicies,
} from "@/lib/customer/policies";
import { cancelHold, extendHold, getHoldView } from "@/lib/holds/service";
import { newId } from "@/lib/ids";
import { getAvailability, type AvailabilityView } from "@/lib/inventory/availability";
import { formatProbability } from "@/lib/inventory/confidence";
import { findSubstitutes, searchOffers } from "@/lib/search/service";
import { parseIntentDeterministic } from "@/lib/agents/consumer";
import {
  formatClockKo,
  formatDateTimeKo,
  isoPlusMinutes,
  minutesBetween,
  nowIso,
  seoulDateKey,
  seoulTodayAt,
} from "@/lib/time";
import type {
  AgentProvider,
  AgentUsage,
  CaseView,
  CustomerServiceReply,
  HoldView,
  PolicyDecision,
  SubstituteOffer,
} from "@/lib/types";

/**
 * The Customer Service Agent.
 *
 * It answers nothing from memory. Every reply is assembled from tool results gathered
 * during *this* request — hold row, live availability, merchant-approved policy — and
 * every one of those facts is echoed back in `reply.grounding` with its `observedAt`.
 * The model is allowed to phrase those facts and nothing else; the deterministic
 * template below is always a complete answer on its own.
 */

export type CustomerIntentCategory =
  | "PRE_PURCHASE"
  | "HOLD_STATUS"
  | "PICKUP"
  | "EXTENSION"
  | "CANCELLATION"
  | "REFUND"
  | "COMPLAINT"
  | "POLICY"
  | "OTHER";

export type CustomerIntent = {
  category: CustomerIntentCategory;
  /** Raw time span found in the message ("8시 30분") — the ISO below is computed in code. */
  requestedUntilText: string | null;
  requestedUntil: string | null;
  wantsHuman: boolean;
  confidence: number;
};

export type CaseSummary = {
  id: string;
  conversationId: string;
  storeId: string;
  category: string;
  priority: CaseView["priority"];
  resolutionStatus: CaseView["resolutionStatus"];
  assignedTo: string | null;
  summary: string;
  handoffReason: string | null;
  firstResponseSeconds: number | null;
  createdAt: string;
  resolvedAt: string | null;
  customerName: string | null;
  customerSessionId: string;
  channel: string;
  relatedHoldId: string | null;
  messageCount: number;
  lastMessage: string | null;
  lastMessageAt: string | null;
};

export type ConversationSummary = {
  id: string;
  storeId: string;
  customerName: string | null;
  customerSessionId: string;
  relatedHoldId: string | null;
  status: CustomerConversation["status"];
  channel: string;
  subject: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastMessage: string | null;
  lastMessageAt: string | null;
  caseId: string | null;
  category: string | null;
};

/** Below this the agent does not act — it hands the conversation to a human. */
const HANDOFF_CONFIDENCE_THRESHOLD = 0.55;

/** Statuses that still make a hold worth talking about. */
const ACTIVE_HOLD_STATUSES = ["REQUESTED", "PENDING_MERCHANT", "CONFIRMED", "READY"];

const CATEGORY_LABELS: Record<CustomerIntentCategory, string> = {
  PRE_PURCHASE: "구매 전 재고 문의",
  HOLD_STATUS: "예약 상태 확인",
  PICKUP: "픽업 안내",
  EXTENSION: "예약 연장 요청",
  CANCELLATION: "예약 취소 요청",
  REFUND: "환불 요청",
  COMPLAINT: "불만 접수",
  POLICY: "매장 정책 문의",
  OTHER: "기타 문의",
};

const POLICY_TYPE_FOR_CATEGORY: Partial<Record<CustomerIntentCategory, string>> = {
  EXTENSION: "HOLD_EXTENSION",
  CANCELLATION: "CANCELLATION",
  REFUND: "REFUND",
  PICKUP: "PICKUP",
};

/* ─────────────────────────────────── privacy ─────────────────────────────────── */

const CARD_RE = /\b(\d{4})[- ]?\d{4}[- ]?\d{4}[- ]?(\d{4})\b/g;
const MOBILE_RE = /\b(01[016789])[-. ]?(\d{3,4})[-. ]?(\d{4})\b/g;
const LANDLINE_RE = /\b(0\d{1,2})[-. ](\d{3,4})[-. ](\d{4})\b/g;
const EMAIL_RE = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const RRN_RE = /\b(\d{6})[- ](\d)\d{6}\b/g;

/**
 * Anything that leaves the server for a model provider goes through here first.
 * Masking is lossy on purpose — the agent never needs the digits, only the shape.
 */
export function maskPii(text: string): string {
  return text
    .replace(CARD_RE, "$1-****-****-$2")
    .replace(RRN_RE, "$1-$2******")
    .replace(MOBILE_RE, "$1-****-$3")
    .replace(LANDLINE_RE, "$1-***-$3")
    .replace(EMAIL_RE, "$1***@$2");
}

/* ────────────────────────────────── classifier ───────────────────────────────── */

const HUMAN_RE =
  /사람(과|이랑|하고)?\s*(통화|얘기|이야기|대화|상담)|상담원|직원.*(연결|바꿔)|점주.*(통화|연결|바꿔)|전화.*(주세요|하고\s*싶|연결)|담당자/;
const REFUND_RE = /환불|반품|결제\s*취소|교환\s*(하|해|가능|되)/;
const COMPLAINT_RE = /불만|항의|클레임|컴플레인|최악|화가\s*나|짜증|실망|사과\s*(하|해)|엉망|기분\s*나쁘/;
const EXTENSION_STRONG_RE = /연장|미뤄|미루|늘려|시간.*(변경|바꿔)/;
const EXTENSION_WEAK_RE = /늦어|늦을|늦게|조금\s*있다|이따/;
const CANCELLATION_RE = /취소|캔슬|안\s*갈|못\s*갈|안\s*갈게|필요\s*없어졌/;
const PICKUP_RE = /픽업|수령|찾으러|가지러|받으러|픽업\s*코드|예약\s*코드|어디로\s*가|어디서\s*받/;
const HOLD_STATUS_RE = /예약.*(상태|확인|됐|되었|되나|맞나|유효|잡혔)|내\s*예약|주문.*(상태|확인)|홀드/;
const PRE_PURCHASE_RE = /재고|남아|남았|있나요|있어요|있을까|사이즈|색상|컬러|가격|얼마|구매\s*가능/;
const POLICY_RE = /정책|규정|영업\s*시간|몇\s*시까지|언제까지|영업\s*종료|문\s*닫/;

/** Deterministic classifier — the fallback, and complete on its own. */
export function classifyCustomerIntentSync(
  message: string,
  opts: { now?: string; currentUntil?: string | null } = {},
): CustomerIntent {
  const now = opts.now ?? nowIso();
  const text = message.trim();
  const wantsHuman = HUMAN_RE.test(text);

  const time = parseRequestedTime(text, { now, currentUntil: opts.currentUntil ?? null });
  const base = { requestedUntilText: time?.text ?? null, requestedUntil: time?.iso ?? null };

  if (REFUND_RE.test(text)) return { ...base, category: "REFUND", wantsHuman, confidence: 0.9 };
  if (COMPLAINT_RE.test(text)) {
    return { ...base, category: "COMPLAINT", wantsHuman, confidence: 0.85 };
  }
  if (EXTENSION_STRONG_RE.test(text)) {
    return { ...base, category: "EXTENSION", wantsHuman, confidence: 0.9 };
  }
  if (CANCELLATION_RE.test(text)) {
    return { ...base, category: "CANCELLATION", wantsHuman, confidence: 0.85 };
  }
  if (EXTENSION_WEAK_RE.test(text) && opts.currentUntil) {
    return { ...base, category: "EXTENSION", wantsHuman, confidence: 0.7 };
  }
  if (PICKUP_RE.test(text)) return { ...base, category: "PICKUP", wantsHuman, confidence: 0.75 };
  if (HOLD_STATUS_RE.test(text)) {
    return { ...base, category: "HOLD_STATUS", wantsHuman, confidence: 0.75 };
  }
  if (PRE_PURCHASE_RE.test(text)) {
    return { ...base, category: "PRE_PURCHASE", wantsHuman, confidence: 0.7 };
  }
  if (POLICY_RE.test(text)) return { ...base, category: "POLICY", wantsHuman, confidence: 0.7 };
  return { ...base, category: "OTHER", wantsHuman, confidence: wantsHuman ? 0.8 : 0.35 };
}

const INTENT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["category", "requested_until_text", "wants_human", "confidence"],
  properties: {
    category: {
      type: "string",
      enum: [
        "PRE_PURCHASE",
        "HOLD_STATUS",
        "PICKUP",
        "EXTENSION",
        "CANCELLATION",
        "REFUND",
        "COMPLAINT",
        "POLICY",
        "OTHER",
      ],
    },
    requested_until_text: {
      type: ["string", "null"],
      description: "메시지에 등장한 시각 표현 원문만. 계산하지 말 것.",
    },
    wants_human: { type: "boolean" },
    confidence: { type: "number" },
  },
} as const;

type IntentPayload = {
  category: string;
  requested_until_text: string | null;
  wants_human: boolean;
  confidence: number;
};

/**
 * The model may only label the message and copy out the time *span it saw*; the ISO
 * timestamp, and every decision made from it, is computed here.
 */
export async function classifyCustomerIntent(
  message: string,
  opts: { now?: string; currentUntil?: string | null } = {},
): Promise<{ intent: CustomerIntent; usage: AgentUsage }> {
  const now = opts.now ?? nowIso();
  const fallbackIntent = classifyCustomerIntentSync(message, { now, currentUntil: opts.currentUntil });

  const { data, usage } = await safeCall<IntentPayload>({
    agent: "CUSTOMER_SERVICE_AGENT",
    requestKind: "classify_customer_intent",
    system: [
      "너는 한국 오프라인 의류 매장의 고객 상담 분류기다.",
      "너는 사실을 만들지 않는다. 재고·가격·정책 판단은 절대 하지 않는다.",
      "고객 메시지를 하나의 카테고리로 분류하고, 시각 표현이 있으면 원문 그대로만 옮겨라.",
      "시각을 ISO나 24시간제로 변환하지 마라. 변환은 서버가 한다.",
      "확신이 낮으면 confidence를 낮게 주고 OTHER를 선택해라.",
    ].join("\n"),
    user: maskPii(
      JSON.stringify({
        message,
        current_hold_deadline_label: opts.currentUntil ? formatClockKo(opts.currentUntil) : null,
      }),
    ),
    schema: { name: "customer_intent", schema: INTENT_SCHEMA as unknown as Record<string, unknown> },
    maxOutputTokens: 200,
    fallback: (): IntentPayload => ({
      category: fallbackIntent.category,
      requested_until_text: fallbackIntent.requestedUntilText,
      wants_human: fallbackIntent.wantsHuman,
      confidence: fallbackIntent.confidence,
    }),
  });

  const category = CATEGORY_LABELS[data?.category as CustomerIntentCategory]
    ? (data.category as CustomerIntentCategory)
    : fallbackIntent.category;
  const spanText =
    typeof data?.requested_until_text === "string" && data.requested_until_text.trim()
      ? data.requested_until_text
      : null;
  // Re-parse whatever span we got with the same server-side parser.
  const parsed =
    (spanText ? parseRequestedTime(spanText, { now, currentUntil: opts.currentUntil ?? null }) : null) ??
    (fallbackIntent.requestedUntil
      ? { text: fallbackIntent.requestedUntilText ?? spanText ?? "", iso: fallbackIntent.requestedUntil }
      : null);

  const confidence =
    typeof data?.confidence === "number" && Number.isFinite(data.confidence)
      ? Math.min(1, Math.max(0, data.confidence))
      : fallbackIntent.confidence;

  return {
    intent: {
      category,
      requestedUntilText: parsed?.text ?? spanText ?? fallbackIntent.requestedUntilText,
      requestedUntil: parsed?.iso ?? null,
      wantsHuman: typeof data?.wants_human === "boolean" ? data.wants_human : fallbackIntent.wantsHuman,
      confidence,
    },
    usage,
  };
}

/* ─────────────────────────────── time expressions ────────────────────────────── */

type TimeHint = { text: string; iso: string };

const CLOCK_RE = /(오전|오후|저녁|밤|아침|낮)?\s*(\d{1,2})\s*:\s*(\d{2})/;
const KO_CLOCK_RE = /(오전|오후|저녁|밤|아침|낮)?\s*(\d{1,2})\s*시(?!간)\s*(?:(\d{1,2})\s*분|(반))?/;
const RELATIVE_MIN_RE = /(\d{1,3})\s*분/;
const RELATIVE_HOUR_RE = /(\d{1,2})\s*시간/;
const RELATIVE_HINT_RE = /연장|더|늦|미뤄|미루|뒤로/;
/**
 * Day-scale asks ("하루만 더", "내일", "이틀"). These are always far outside any store's
 * extension policy — resolving them to a real time is what lets the policy engine reject
 * them and hand off, instead of the agent asking "몇 시까지요?" and looping the customer.
 */
const RELATIVE_DAY_WORDS: Array<[RegExp, number]> = [
  [/모레|이틀|2\s*일/, 2],
  [/하루|내일|1\s*일/, 1],
  [/(\d{1,2})\s*일/, 0], // digit captured below
];

/**
 * "8시 30분", "20:30", "오후 8시 반", "30분 더" → an ISO deadline.
 * Ambiguous 12-hour clocks resolve to the first candidate later than the anchor
 * (the current hold deadline, else now) — nobody asks to extend into the past.
 */
export function parseRequestedTime(
  text: string,
  opts: { now?: string; currentUntil?: string | null } = {},
): TimeHint | null {
  const now = opts.now ?? nowIso();
  const anchor = opts.currentUntil ?? now;

  const absolute = absoluteTime(text, { now, anchor });
  const relative = relativeTime(text, anchor);

  // "8시 30분에 갈 것 같아요. 예약을 30분 연장할 수 있나요?" carries both a wall-clock
  // time and a delta. They usually agree — but if the hold has already rolled past that
  // hour, the clock reading lands a day out while the delta is still the small change
  // the customer actually asked for. Take whichever moves the deadline least.
  if (absolute && relative) {
    const absDelta = Math.abs(minutesBetween(anchor, absolute.iso));
    const relDelta = Math.abs(minutesBetween(anchor, relative.iso));
    return relDelta < absDelta ? relative : absolute;
  }
  return absolute ?? relative;
}

function absoluteTime(
  text: string,
  opts: { now: string; anchor: string },
): TimeHint | null {
  const digital = CLOCK_RE.exec(text);
  if (digital) {
    const hour = Number(digital[2]);
    const minute = Number(digital[3]);
    if (hour <= 23 && minute <= 59) {
      return { text: digital[0].trim(), iso: resolveClock(hour, minute, digital[1], opts) };
    }
  }

  const korean = KO_CLOCK_RE.exec(text);
  if (korean) {
    const hour = Number(korean[2]);
    const minute = korean[4] ? 30 : Number(korean[3] ?? 0);
    if (hour <= 23 && minute <= 59) {
      return { text: korean[0].trim(), iso: resolveClock(hour, minute, korean[1], opts) };
    }
  }
  return null;
}

function relativeTime(text: string, anchor: string): TimeHint | null {
  if (!RELATIVE_HINT_RE.test(text)) return null;

  const hours = RELATIVE_HOUR_RE.exec(text);
  if (hours) {
    const delta = Number(hours[1]) * 60;
    if (delta > 0) return { text: hours[0].trim(), iso: isoPlusMinutes(delta, anchor) };
  }
  const minutes = RELATIVE_MIN_RE.exec(text);
  if (minutes) {
    const delta = Number(minutes[1]);
    if (delta > 0) return { text: minutes[0].trim(), iso: isoPlusMinutes(delta, anchor) };
  }
  for (const [pattern, fixedDays] of RELATIVE_DAY_WORDS) {
    const found = pattern.exec(text);
    if (!found) continue;
    const days = fixedDays > 0 ? fixedDays : Number(found[1]);
    if (Number.isFinite(days) && days > 0 && days <= 30) {
      return { text: found[0].trim(), iso: isoPlusMinutes(days * 24 * 60, anchor) };
    }
  }
  return null;
}

function resolveClock(
  hour: number,
  minute: number,
  meridiem: string | undefined,
  opts: { now: string; anchor: string },
): string {
  const pm = meridiem === "오후" || meridiem === "저녁" || meridiem === "밤";
  const am = meridiem === "오전" || meridiem === "아침";
  if (pm) return atSeoul(hour < 12 ? hour + 12 : hour, minute, opts.anchor);
  if (am) return atSeoul(hour === 12 ? 0 : hour, minute, opts.anchor);
  if (hour >= 13) return atSeoul(hour, minute, opts.anchor);

  const candidates = hour === 12 ? [12, 0] : [hour, hour + 12];
  const anchorMs = new Date(opts.anchor).getTime();
  for (const candidate of candidates) {
    const iso = atSeoul(candidate, minute, opts.anchor);
    if (new Date(iso).getTime() > anchorMs) return iso;
  }
  // Everything is behind the anchor — the customer means the same clock time tomorrow.
  return isoPlusMinutes(24 * 60, atSeoul(candidates[candidates.length - 1], minute, opts.anchor));
}

function atSeoul(hour: number, minute: number, ref: string): string {
  const hh = String(((hour % 24) + 24) % 24).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return seoulTodayAt(`${hh}:${mm}`, ref);
}

/* ──────────────────────────────── main pipeline ──────────────────────────────── */

type Grounding = CustomerServiceReply["grounding"][number];

type ToolRun = {
  toolName: string;
  actionType: string;
  status: "EXECUTED" | "BLOCKED" | "PENDING_APPROVAL" | "FAILED";
  summary: string;
  input: unknown;
  output: unknown;
  policyIds: string[];
  approvalRequired: boolean;
  holdId: string | null;
};

export async function handleCustomerMessage(input: {
  storeId: string;
  sessionId: string;
  message: string;
  conversationId?: string | null;
  holdId?: string | null;
  customerName?: string | null;
}): Promise<CustomerServiceReply> {
  const now = nowIso();
  const message = input.message.trim();
  if (!message) throw new Error("고객 메시지가 비어 있습니다.");

  const store = db.select().from(stores).where(eq(stores.id, input.storeId)).get();
  if (!store) throw new Error("매장을 찾을 수 없습니다.");

  const relatedHoldId = input.holdId ?? findRelevantHoldId(input.sessionId, input.storeId);

  // 1 — conversation + inbound message land first, so nothing is lost if the rest fails.
  const conversation = inWriteTransaction(() =>
    openConversation({
      storeId: input.storeId,
      sessionId: input.sessionId,
      conversationId: input.conversationId ?? null,
      customerName: input.customerName ?? null,
      relatedHoldId,
      message,
      now,
    }),
  );
  inWriteTransaction(() => {
    db.insert(customerMessages)
      .values({
        id: newId("msg"),
        conversationId: conversation.id,
        senderType: "CUSTOMER",
        content: message,
        metaJson: null,
        createdAt: now,
      })
      .run();
  });

  const toolRuns: ToolRun[] = [];
  const grounding: Grounding[] = [];

  // 2 — context is a tool result too: which hold, which store, which hours.
  const holdBefore = relatedHoldId ? getHoldView(relatedHoldId, { now }) : null;
  toolRuns.push({
    toolName: "get_customer_context",
    actionType: "READ_CONTEXT",
    status: "EXECUTED",
    summary: `세션 ${input.sessionId} · 연결된 예약 ${holdBefore?.id ?? "없음"}`,
    input: { store_id: input.storeId, session_id: input.sessionId, conversation_id: conversation.id },
    output: { related_hold_id: holdBefore?.id ?? null, store_hours: `${store.openTime}–${store.closeTime}` },
    policyIds: [],
    approvalRequired: false,
    holdId: holdBefore?.id ?? null,
  });
  grounding.push({
    kind: "STORE",
    label: "매장 정보",
    detail: `${store.name} · ${store.address} · 영업 ${store.openTime}–${store.closeTime}`,
    observedAt: null,
    id: store.id,
  });

  const { intent, usage: classifyUsage } = await classifyCustomerIntent(message, {
    now,
    currentUntil: holdBefore?.expiresAt ?? null,
  });

  // 3 — grounding: hold, live stock, merchant-approved policy. Never memory.
  if (holdBefore) {
    toolRuns.push({
      toolName: "get_hold_or_order_status",
      actionType: "READ_HOLD",
      status: "EXECUTED",
      summary: `${holdBefore.product.name} ${holdBefore.quantity}개 · ${holdBefore.statusLabel}`,
      input: { hold_id: holdBefore.id },
      output: {
        status: holdBefore.status,
        expires_at: holdBefore.expiresAt,
        extension_count: holdBefore.extensionCount,
        pickup_code: holdBefore.pickupCode,
      },
      policyIds: [],
      approvalRequired: false,
      holdId: holdBefore.id,
    });
    grounding.push({
      kind: "HOLD",
      label: "예약 상태",
      detail: describeHold(holdBefore),
      observedAt: holdBefore.updatedAt,
      id: holdBefore.id,
    });
  }

  let availability: AvailabilityView | null = null;
  if (holdBefore) {
    availability = getAvailability(holdBefore.store.id, holdBefore.product.id, { now });
    toolRuns.push({
      toolName: "get_inventory_availability",
      actionType: "READ_INVENTORY",
      status: "EXECUTED",
      summary: describeInventory(availability, holdBefore.product.name),
      input: { store_id: holdBefore.store.id, product_id: holdBefore.product.id },
      output: {
        on_hand: availability.onHand,
        reserved: availability.reserved,
        available: availability.available,
        observed_at: availability.observedAt,
        p_available: availability.pAvailable,
      },
      policyIds: [],
      approvalRequired: false,
      holdId: holdBefore.id,
    });
    grounding.push({
      kind: "INVENTORY",
      label: "재고 확인",
      detail: describeInventory(availability, holdBefore.product.name),
      observedAt: availability.observedAt,
      id: availability.snapshotId,
    });
  }

  const policyType = POLICY_TYPE_FOR_CATEGORY[intent.category] ?? null;
  const quotedPolicies = policyType
    ? [getStorePolicy(input.storeId, policyType)].filter((p) => p !== null)
    : intent.category === "POLICY"
      ? listStorePolicies(input.storeId)
      : [];
  if (policyType || intent.category === "POLICY") {
    toolRuns.push({
      toolName: "get_store_policy",
      actionType: "READ_POLICY",
      status: "EXECUTED",
      summary: quotedPolicies.length
        ? quotedPolicies.map((p) => p.policyType).join(", ")
        : `${policyType ?? "ALL"} 정책 없음`,
      input: { store_id: input.storeId, policy_type: policyType ?? "ALL" },
      output: quotedPolicies.map((p) => ({ id: p.id, type: p.policyType, version: p.version })),
      policyIds: quotedPolicies.map((p) => p.id),
      approvalRequired: false,
      holdId: null,
    });
    for (const policy of quotedPolicies) {
      grounding.push({
        kind: "POLICY",
        label: `매장 정책 · ${policy.policyType}`,
        detail: policy.approvedText,
        observedAt: policy.effectiveAt,
        id: policy.id,
      });
    }
  }

  // 4 — decide. Escalation checks come before anything that could change state.
  let outcome: CustomerServiceReply["outcome"] = "INFO_ONLY";
  let handoffReason: string | null = null;
  let holdAfter = holdBefore;
  let substitutes: SubstituteOffer[] | undefined;
  let decision: PolicyDecision | null = null;
  let bodyLines: string[] = [];

  const escalation = escalationReason(intent);
  if (escalation) {
    outcome = "NEEDS_HUMAN";
    handoffReason = escalation;
    bodyLines = handoffLines(intent, quotedPolicies.map((p) => p.approvedText));
  } else if (intent.category === "EXTENSION") {
    if (!holdBefore) {
      outcome = "NEEDS_HUMAN";
      handoffReason = "연장할 예약을 찾지 못했습니다.";
      bodyLines = ["연장할 예약을 찾지 못했어요. 점주님께 확인을 요청했습니다."];
    } else if (!intent.requestedUntil) {
      outcome = "INFO_ONLY";
      bodyLines = [
        `현재 예약은 ${formatClockKo(holdBefore.expiresAt)}까지 유효합니다.`,
        "몇 시까지 연장이 필요한지 알려주시면 매장 정책에 따라 바로 확인해 드릴게요.",
      ];
    } else {
      decision = evaluateHoldExtension({
        storeId: input.storeId,
        hold: holdBefore,
        requestedUntil: intent.requestedUntil,
        now,
      });
      const requestedLabel = formatClockKo(intent.requestedUntil);
      if (decision.allowed) {
        const result = extendHold({
          holdId: holdBefore.id,
          requestedUntil: intent.requestedUntil,
          actor: "CUSTOMER_SERVICE_AGENT",
          note: `고객 요청으로 ${requestedLabel}까지 연장 (정책 ${decision.policyId ?? "-"})`,
        });
        toolRuns.push({
          toolName: "request_hold_extension",
          actionType: "EXTEND_HOLD",
          status: result.ok ? "EXECUTED" : "FAILED",
          summary: result.ok
            ? `${formatClockKo(holdBefore.expiresAt)} → ${requestedLabel} 연장`
            : `연장 실패: ${result.reason}`,
          input: { hold_id: holdBefore.id, requested_until: intent.requestedUntil },
          output: { ok: result.ok, reason: result.reason, expires_at: result.hold?.expiresAt ?? null },
          policyIds: decision.policyId ? [decision.policyId] : [],
          approvalRequired: false,
          holdId: holdBefore.id,
        });
        if (result.ok && result.hold) {
          holdAfter = result.hold;
          outcome = "AUTO_RESOLVED";
          bodyLines = [
            `예약을 ${formatClockKo(result.hold.expiresAt)}까지 연장했어요.`,
            describeHold(result.hold),
            `${store.name}(${store.address})에서 찾으시면 됩니다. 오늘 영업 시간은 ${store.openTime}–${store.closeTime}입니다.`,
          ];
          if (decision.approvedText) bodyLines.push(`매장 정책: "${decision.approvedText}"`);
          if (availability) bodyLines.push(describeInventory(availability, result.hold.product.name));
        } else {
          outcome = "NEEDS_HUMAN";
          handoffReason = result.reason;
          bodyLines = [
            `예약 연장을 자동으로 처리하지 못했어요. (${result.reason})`,
            `현재 예약은 ${formatClockKo(holdBefore.expiresAt)}까지 유효하며, 점주님께 바로 전달했습니다.`,
          ];
        }
      } else {
        toolRuns.push({
          toolName: "request_hold_extension",
          actionType: "EXTEND_HOLD",
          status: "BLOCKED",
          summary: `정책상 자동 연장 불가: ${decision.reason}`,
          input: { hold_id: holdBefore.id, requested_until: intent.requestedUntil },
          output: { allowed: false, reason: decision.reason, limits: decision.limits },
          policyIds: decision.policyId ? [decision.policyId] : [],
          approvalRequired: true,
          holdId: holdBefore.id,
        });
        outcome = "NEEDS_HUMAN";
        handoffReason = decision.reason;
        bodyLines = [
          `${requestedLabel}까지 연장 요청을 접수했지만, 제가 바로 승인해 드릴 수는 없어요. (${decision.reason})`,
          `현재 예약은 ${formatClockKo(holdBefore.expiresAt)}까지 유효합니다.`,
        ];
        if (decision.approvedText) bodyLines.push(`매장 정책: "${decision.approvedText}"`);
        bodyLines.push("점주님께 전달했고, 확인되는 대로 안내드릴게요.");
      }
    }
  } else if (intent.category === "CANCELLATION") {
    if (!holdBefore) {
      outcome = "INFO_ONLY";
      bodyLines = ["취소할 예약을 찾지 못했어요. 예약 코드를 알려주시면 바로 확인해 드릴게요."];
    } else {
      decision = evaluateCancellation({ storeId: input.storeId, hold: holdBefore, now });
      if (decision.allowed) {
        const result = cancelHold({
          holdId: holdBefore.id,
          reason: "고객 요청으로 예약 취소",
          actor: "CUSTOMER_SERVICE_AGENT",
        });
        toolRuns.push({
          toolName: "cancel_hold",
          actionType: "CANCEL_HOLD",
          status: result.ok ? "EXECUTED" : "FAILED",
          summary: result.ok ? "예약 취소 완료" : `취소 실패: ${result.reason}`,
          input: { hold_id: holdBefore.id },
          output: { ok: result.ok, reason: result.reason, status: result.hold?.status ?? null },
          policyIds: decision.policyId ? [decision.policyId] : [],
          approvalRequired: false,
          holdId: holdBefore.id,
        });
        if (result.ok && result.hold) {
          holdAfter = result.hold;
          outcome = "AUTO_RESOLVED";
          bodyLines = [
            `예약을 취소했어요. ${holdBefore.product.name} ${holdBefore.quantity}개 예약(코드 ${holdBefore.pickupCode})은 더 이상 유효하지 않습니다.`,
          ];
          if (decision.approvedText) bodyLines.push(`매장 정책: "${decision.approvedText}"`);
        } else {
          outcome = "NEEDS_HUMAN";
          handoffReason = result.reason;
          bodyLines = [`예약 취소를 자동으로 처리하지 못했어요. (${result.reason}) 점주님께 전달했습니다.`];
        }
      } else {
        toolRuns.push({
          toolName: "cancel_hold",
          actionType: "CANCEL_HOLD",
          status: "BLOCKED",
          summary: `정책상 자동 취소 불가: ${decision.reason}`,
          input: { hold_id: holdBefore.id },
          output: { allowed: false, reason: decision.reason, limits: decision.limits },
          policyIds: decision.policyId ? [decision.policyId] : [],
          approvalRequired: true,
          holdId: holdBefore.id,
        });
        outcome = "NEEDS_HUMAN";
        handoffReason = decision.reason;
        bodyLines = [`예약 취소는 제가 바로 처리할 수 없어요. (${decision.reason}) 점주님께 전달했습니다.`];
        if (decision.approvedText) bodyLines.push(`매장 정책: "${decision.approvedText}"`);
      }
    }
  } else if (intent.category === "HOLD_STATUS" || intent.category === "PICKUP") {
    if (!holdBefore) {
      outcome = "INFO_ONLY";
      bodyLines = [
        "이 세션에 연결된 예약을 찾지 못했어요. 예약 코드를 알려주시면 바로 확인해 드릴게요.",
        `${store.name} 영업 시간은 ${store.openTime}–${store.closeTime}입니다.`,
      ];
    } else {
      outcome = "INFO_ONLY";
      bodyLines = [
        `현재 예약은 '${holdBefore.statusLabel}' 상태예요.`,
        describeHold(holdBefore),
        `${store.name}(${store.address}), 오늘 영업 시간 ${store.openTime}–${store.closeTime}. 도보 약 ${holdBefore.walkingMinutes}분 거리입니다.`,
      ];
      const pickupPolicy = getStorePolicy(input.storeId, "PICKUP");
      if (intent.category === "PICKUP" && pickupPolicy) {
        bodyLines.push(`매장 정책: "${pickupPolicy.approvedText}"`);
      }
    }
  } else if (intent.category === "PRE_PURCHASE") {
    if (holdBefore && availability) {
      outcome = "INFO_ONLY";
      bodyLines = [describeInventory(availability, holdBefore.product.name)];
      if (availability.available <= 0) {
        substitutes = findSubstitutes({
          productId: holdBefore.product.id,
          storeId: holdBefore.store.id,
          limit: 3,
          now,
        });
        toolRuns.push({
          toolName: "suggest_substitutes",
          actionType: "SUGGEST_SUBSTITUTES",
          status: "EXECUTED",
          summary: `대체 상품 ${substitutes.length}건 제안`,
          input: { product_id: holdBefore.product.id, store_id: holdBefore.store.id },
          output: substitutes.map((s) => ({ offer_id: s.offerId, price: s.product.price })),
          policyIds: [],
          approvalRequired: false,
          holdId: holdBefore.id,
        });
        for (const substitute of substitutes) {
          grounding.push({
            kind: "INVENTORY",
            label: `대체 상품 · ${substitute.product.name}`,
            detail: `${substitute.store.name} · ${substitute.product.price.toLocaleString("ko-KR")}원 · ${substitute.inventory.freshnessLabel} 기준 ${substitute.inventory.availableQuantity}개 · 재고 확률 ${formatProbability(substitute.inventory.pAvailable)}`,
            observedAt: substitute.inventory.observedAt,
            id: substitute.offerId,
          });
        }
        bodyLines.push(
          substitutes.length
            ? `대신 ${substitutes.map((s) => `${s.product.name}(${s.store.name}, ${s.product.price.toLocaleString("ko-KR")}원)`).join(", ")}를 확인해 보실 수 있어요.`
            : "지금 바로 대체할 수 있는 상품은 확인되지 않았습니다.",
        );
      }
    } else {
      // No hold to lean on: read the question itself, then look it up in *this* store's
      // stock. The answer still comes from a dated snapshot, never from the model.
      const searchIntent = parseIntentDeterministic(message, now);
      const { offers } = searchOffers(searchIntent, { now, limit: 12 });
      const local = offers.filter((offer) => offer.store.id === store.id).slice(0, 3);

      toolRuns.push({
        toolName: "get_inventory_health",
        actionType: "LOOKUP_INVENTORY",
        status: "EXECUTED",
        summary: local.length
          ? `${store.name} 재고 ${local.length}건 확인`
          : `${store.name}에서 조건에 맞는 상품 없음`,
        input: {
          store_id: store.id,
          category: searchIntent.category,
          color: searchIntent.color,
          size: searchIntent.size,
        },
        output: local.map((offer) => ({
          product_id: offer.product.id,
          available: offer.inventory.availableQuantity,
          observed_at: offer.inventory.observedAt,
        })),
        policyIds: [],
        approvalRequired: false,
        holdId: null,
      });

      for (const offer of local) {
        grounding.push({
          kind: "INVENTORY",
          label: offer.product.name,
          detail: `${offer.product.color} ${offer.product.size} · ${offer.product.price.toLocaleString("ko-KR")}원 · ${offer.inventory.freshnessLabel} 기준 ${offer.inventory.availableQuantity}개 · 재고 확률 ${formatProbability(offer.inventory.pAvailable)}`,
          observedAt: offer.inventory.observedAt,
          id: offer.offerId,
        });
      }

      outcome = "INFO_ONLY";
      bodyLines = local.length
        ? [
            `${store.name} 재고를 지금 확인했습니다.`,
            ...local.map(
              (offer) =>
                `· ${offer.product.name} (${offer.product.color} ${offer.product.size}) ${offer.product.price.toLocaleString("ko-KR")}원 — ${offer.inventory.freshnessLabel} 기준 ${offer.inventory.availableQuantity}개, 재고 확률 ${formatProbability(offer.inventory.pAvailable)}`,
            ),
          ]
        : [
            "말씀하신 조건에 맞는 상품이 지금 저희 매장 재고에서는 확인되지 않습니다.",
            "상품명이나 예약 코드를 알려주시면 다시 확인해 드릴게요.",
          ];
    }
  } else if (intent.category === "POLICY") {
    outcome = "INFO_ONLY";
    bodyLines = quotedPolicies.length
      ? [
          `${store.name}의 확인된 매장 정책입니다.`,
          ...quotedPolicies.map((p) => `· ${p.policyType}: "${p.approvedText}"`),
          `영업 시간은 ${store.openTime}–${store.closeTime}입니다.`,
        ]
      : [
          `${store.name}에 등록된 정책 문구가 없어 점주님께 확인을 요청했습니다.`,
          `영업 시간은 ${store.openTime}–${store.closeTime}입니다.`,
        ];
    if (!quotedPolicies.length) {
      outcome = "NEEDS_HUMAN";
      handoffReason = "등록된 매장 정책 문구가 없습니다.";
    }
  } else {
    outcome = "NEEDS_HUMAN";
    handoffReason = "자동으로 처리할 수 있는 요청인지 확인되지 않았습니다.";
    bodyLines = handoffLines(intent, quotedPolicies.map((p) => p.approvedText));
  }

  if (outcome === "NEEDS_HUMAN") {
    toolRuns.push({
      toolName: "handoff_to_merchant",
      actionType: "HANDOFF_TO_MERCHANT",
      status: "BLOCKED",
      summary: handoffReason ?? "점주 확인 필요",
      input: { store_id: input.storeId, category: intent.category, reason: handoffReason },
      output: { status: "NEEDS_HUMAN", automated_action_taken: false },
      policyIds: quotedPolicies.map((p) => p.id),
      approvalRequired: true,
      holdId: holdAfter?.id ?? null,
    });
  }

  // 5 — the model is allowed to phrase the lines above, and nothing else.
  const deterministicMessage = bodyLines.filter(Boolean).join(" ");
  const { message: replyMessage, usage: composeUsage } = await composeReply({
    deterministicMessage,
    grounding,
    intent,
    outcome,
  });

  const priority = computePriority(intent.category, outcome, holdAfter, now);
  const summary = buildCaseSummary(intent.category, outcome, holdAfter, handoffReason);
  const provider: AgentProvider = composeUsage.provider === "XAI" ? "XAI" : classifyUsage.provider;

  const actions = toolRuns.map((run) => ({
    toolName: run.toolName,
    actionType: run.actionType,
    status: run.status,
    summary: run.summary,
  }));

  // 6 — one transaction: agent message + case + one agent_actions row per tool.
  const caseId = inWriteTransaction(() =>
    persistReply({
      conversation,
      storeId: input.storeId,
      category: intent.category,
      priority,
      outcome,
      handoffReason,
      summary,
      message: replyMessage,
      grounding,
      toolRuns,
      holdId: holdAfter?.id ?? null,
      askedAt: now,
      provider,
      confidence: intent.confidence,
    }),
  );

  return {
    conversationId: conversation.id,
    caseId,
    message: replyMessage,
    outcome,
    category: intent.category,
    priority,
    handoffReason,
    provider,
    grounding,
    actions,
    ...(substitutes ? { substitutes } : {}),
  };
}

function escalationReason(intent: CustomerIntent): string | null {
  if (intent.wantsHuman) return "고객이 사람 상담을 직접 요청했습니다.";
  if (intent.category === "REFUND") return "환불·반품은 정책상 자동 처리 금지 대상입니다.";
  if (intent.category === "COMPLAINT") return "불만·분쟁 접수는 점주가 직접 확인합니다.";
  if (intent.confidence < HANDOFF_CONFIDENCE_THRESHOLD) {
    return `요청 의도를 확신할 수 없어(분류 신뢰도 ${formatProbability(intent.confidence)}) 자동 처리하지 않았습니다.`;
  }
  return null;
}

function handoffLines(intent: CustomerIntent, approvedTexts: string[]): string[] {
  const lines: string[] = [];
  if (intent.wantsHuman) {
    lines.push("네, 바로 점주님께 연결해 드릴게요. 대화 내용을 그대로 전달했습니다.");
  } else if (intent.category === "REFUND") {
    lines.push("환불·반품은 AI가 자동으로 승인하지 않습니다. 점주님께 바로 전달했어요.");
  } else if (intent.category === "COMPLAINT") {
    lines.push("불편을 드려 죄송합니다. 내용을 그대로 점주님께 전달했어요.");
  } else {
    lines.push("요청하신 내용을 제가 확실히 이해하지 못해 임의로 처리하지 않고 점주님께 전달했어요.");
  }
  for (const text of approvedTexts) lines.push(`매장 정책: "${text}"`);
  lines.push("확인되는 대로 순서대로 답변드리겠습니다.");
  return lines;
}

/* ─────────────────────────────────── phrasing ────────────────────────────────── */

const REPLY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["message"],
  properties: { message: { type: "string" } },
} as const;

async function composeReply(input: {
  deterministicMessage: string;
  grounding: Grounding[];
  intent: CustomerIntent;
  outcome: CustomerServiceReply["outcome"];
}): Promise<{ message: string; usage: AgentUsage }> {
  const facts = {
    outcome: input.outcome,
    category: input.intent.category,
    grounded_facts: input.grounding.map((g) => ({
      kind: g.kind,
      label: g.label,
      detail: g.detail,
      observed_at: g.observedAt,
    })),
    server_written_answer: input.deterministicMessage,
  };
  const factsJson = maskPii(JSON.stringify(facts));

  const { data, usage } = await safeCall<{ message: string }>({
    agent: "CUSTOMER_SERVICE_AGENT",
    requestKind: "compose_cs_reply",
    system: [
      "너는 한국 오프라인 매장의 고객 응대 에이전트다. 존댓말로 2~4문장 안에 답한다.",
      "아래 JSON에 있는 사실만 사용한다. 숫자·시각·확률·정책 문구는 반드시 그대로 인용한다.",
      "새로운 수량, 가격, 시각, 확률, 정책을 만들어내면 안 된다.",
      "server_written_answer의 내용을 빠짐없이 담되 더 자연스럽게 다듬어라.",
    ].join("\n"),
    user: factsJson,
    schema: { name: "cs_reply", schema: REPLY_SCHEMA as unknown as Record<string, unknown> },
    maxOutputTokens: 400,
    fallback: () => ({ message: input.deterministicMessage }),
  });

  const candidate = typeof data?.message === "string" ? data.message.trim() : "";
  // Any number the model produced must already exist in the facts we handed it.
  const acceptable =
    candidate.length > 0 && candidate.length <= 800 && usesOnlyKnownNumbers(candidate, factsJson);
  return { message: acceptable ? candidate : input.deterministicMessage, usage };
}

function usesOnlyKnownNumbers(text: string, factsJson: string): boolean {
  const known = new Set(factsJson.match(/\d+/g) ?? []);
  for (const token of text.match(/\d+/g) ?? []) {
    if (!known.has(token)) return false;
  }
  return true;
}

async function safeCall<T>(opts: {
  agent: "CUSTOMER_SERVICE_AGENT";
  requestKind: string;
  system: string;
  user: string;
  schema: { name: string; schema: Record<string, unknown> };
  maxOutputTokens: number;
  fallback: () => T;
}): Promise<{ data: T; usage: AgentUsage }> {
  try {
    return await callAgent<T>(opts);
  } catch (error) {
    return {
      data: opts.fallback(),
      usage: {
        provider: "DEMO",
        model: "demo-agent",
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costInUsdTicks: null,
        latencyMs: 0,
        fellBackToDemo: true,
        error: error instanceof Error ? error.message : "provider call failed",
      },
    };
  }
}

/* ───────────────────────────────── persistence ───────────────────────────────── */

function findRelevantHoldId(sessionId: string, storeId: string): string | null {
  const statuses = sql.join(
    ACTIVE_HOLD_STATUSES.map((s) => sql`${s}`),
    sql`, `,
  );
  const active = db.get<{ id: string }>(sql`
    SELECT id FROM holds
    WHERE session_id = ${sessionId} AND store_id = ${storeId} AND status IN (${statuses})
    ORDER BY created_at DESC, id DESC LIMIT 1
  `);
  if (active?.id) return active.id;
  const latest = db.get<{ id: string }>(sql`
    SELECT id FROM holds
    WHERE session_id = ${sessionId} AND store_id = ${storeId}
    ORDER BY created_at DESC, id DESC LIMIT 1
  `);
  return latest?.id ?? null;
}

function openConversation(input: {
  storeId: string;
  sessionId: string;
  conversationId: string | null;
  customerName: string | null;
  relatedHoldId: string | null;
  message: string;
  now: string;
}): CustomerConversation {
  const existing = input.conversationId
    ? db
        .select()
        .from(customerConversations)
        .where(eq(customerConversations.id, input.conversationId))
        .get()
    : db
        .select()
        .from(customerConversations)
        .where(
          and(
            eq(customerConversations.storeId, input.storeId),
            eq(customerConversations.customerSessionId, input.sessionId),
          ),
        )
        .orderBy(desc(customerConversations.updatedAt))
        .all()
        .find((row) => row.status !== "CLOSED");

  if (existing) {
    db.update(customerConversations)
      .set({
        updatedAt: input.now,
        relatedHoldId: input.relatedHoldId ?? existing.relatedHoldId,
        customerName: input.customerName ?? existing.customerName,
      })
      .where(eq(customerConversations.id, existing.id))
      .run();
    return {
      ...existing,
      updatedAt: input.now,
      relatedHoldId: input.relatedHoldId ?? existing.relatedHoldId,
      customerName: input.customerName ?? existing.customerName,
    };
  }

  const row: CustomerConversation = {
    id: newId("conv"),
    storeId: input.storeId,
    customerSessionId: input.sessionId,
    customerName: input.customerName,
    relatedHoldId: input.relatedHoldId,
    status: "OPEN",
    channel: "WEB_CHAT",
    subject: input.message.slice(0, 60),
    createdAt: input.now,
    updatedAt: input.now,
  };
  db.insert(customerConversations).values(row).run();
  return row;
}

function persistReply(input: {
  conversation: CustomerConversation;
  storeId: string;
  category: CustomerIntentCategory;
  priority: CaseView["priority"];
  outcome: CustomerServiceReply["outcome"];
  handoffReason: string | null;
  summary: string;
  message: string;
  grounding: Grounding[];
  toolRuns: ToolRun[];
  holdId: string | null;
  askedAt: string;
  provider: AgentProvider;
  confidence: number;
}): string {
  const repliedAt = nowIso();
  const conversationStatus = input.outcome === "NEEDS_HUMAN" ? "NEEDS_HUMAN" : "AUTO_RESOLVED";
  const caseStatus = input.outcome === "NEEDS_HUMAN" ? "NEEDS_HUMAN" : "AUTO_RESOLVED";

  const existingCase = db
    .select()
    .from(customerServiceCases)
    .where(
      and(
        eq(customerServiceCases.conversationId, input.conversation.id),
        eq(customerServiceCases.category, input.category),
      ),
    )
    .orderBy(desc(customerServiceCases.createdAt))
    .all()
    .find((row) => row.resolutionStatus !== "RESOLVED_BY_HUMAN");

  const caseId = existingCase?.id ?? newId("case");
  const firstResponseSeconds =
    existingCase?.firstResponseSeconds ??
    Math.max(0, Math.round(minutesBetween(input.askedAt, repliedAt) * 60));

  db.insert(customerMessages)
    .values({
      id: newId("msg"),
      conversationId: input.conversation.id,
      senderType: "AGENT",
      content: input.message,
      metaJson: JSON.stringify({
        caseId,
        category: input.category,
        outcome: input.outcome,
        provider: input.provider,
        classifierConfidence: input.confidence,
        handoffReason: input.handoffReason,
        grounding: input.grounding,
        policyIds: [...new Set(input.toolRuns.flatMap((run) => run.policyIds))],
        actions: input.toolRuns.map((run) => ({
          toolName: run.toolName,
          actionType: run.actionType,
          status: run.status,
          summary: run.summary,
        })),
      }),
      createdAt: repliedAt,
    })
    .run();

  if (existingCase) {
    db.update(customerServiceCases)
      .set({
        priority: input.priority,
        resolutionStatus: caseStatus,
        summary: input.summary,
        handoffReason: input.handoffReason,
        firstResponseSeconds,
        resolvedAt: caseStatus === "AUTO_RESOLVED" ? repliedAt : null,
      })
      .where(eq(customerServiceCases.id, caseId))
      .run();
  } else {
    db.insert(customerServiceCases)
      .values({
        id: caseId,
        conversationId: input.conversation.id,
        storeId: input.storeId,
        category: input.category,
        priority: input.priority,
        resolutionStatus: caseStatus,
        assignedTo: null,
        summary: input.summary,
        handoffReason: input.handoffReason,
        firstResponseSeconds,
        createdAt: repliedAt,
        resolvedAt: caseStatus === "AUTO_RESOLVED" ? repliedAt : null,
      })
      .run();
  }

  for (const run of input.toolRuns) {
    db.insert(agentActions)
      .values({
        id: newId("act"),
        caseId,
        conversationId: input.conversation.id,
        holdId: run.holdId,
        actionType: run.actionType,
        toolName: run.toolName,
        inputJson: JSON.stringify(run.input ?? {}),
        outputJson: JSON.stringify(run.output ?? {}),
        approvalRequired: run.approvalRequired,
        approvedBy: null,
        status: run.status,
        policyIds: JSON.stringify(run.policyIds),
        createdAt: repliedAt,
      })
      .run();
  }

  db.update(customerConversations)
    .set({
      status: conversationStatus,
      updatedAt: repliedAt,
      relatedHoldId: input.holdId ?? input.conversation.relatedHoldId,
    })
    .where(eq(customerConversations.id, input.conversation.id))
    .run();

  return caseId;
}

/* ──────────────────────────────── merchant reads ─────────────────────────────── */

type CaseRow = {
  id: string;
  conversation_id: string;
  store_id: string;
  category: string;
  priority: CaseView["priority"];
  resolution_status: CaseView["resolutionStatus"];
  assigned_to: string | null;
  summary: string;
  handoff_reason: string | null;
  first_response_seconds: number | null;
  created_at: string;
  resolved_at: string | null;
  customer_name: string | null;
  customer_session_id: string;
  channel: string;
  related_hold_id: string | null;
  message_count: number;
  last_message: string | null;
  last_message_at: string | null;
};

export function listCases(storeId: string, opts: { status?: string } = {}): CaseSummary[] {
  const rows = db.all<CaseRow>(sql`
    SELECT c.id, c.conversation_id, c.store_id, c.category, c.priority, c.resolution_status,
           c.assigned_to, c.summary, c.handoff_reason, c.first_response_seconds,
           c.created_at, c.resolved_at,
           conv.customer_name, conv.customer_session_id, conv.channel, conv.related_hold_id,
           (SELECT COUNT(*) FROM customer_messages m WHERE m.conversation_id = c.conversation_id) AS message_count,
           (SELECT m.content FROM customer_messages m WHERE m.conversation_id = c.conversation_id
             ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message,
           (SELECT m.created_at FROM customer_messages m WHERE m.conversation_id = c.conversation_id
             ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message_at
    FROM customer_service_cases c
    JOIN customer_conversations conv ON conv.id = c.conversation_id
    WHERE c.store_id = ${storeId}
      ${opts.status ? sql`AND c.resolution_status = ${opts.status}` : sql``}
    ORDER BY c.created_at DESC
  `);

  return rows.map((row) => ({
    id: row.id,
    conversationId: row.conversation_id,
    storeId: row.store_id,
    category: row.category,
    priority: row.priority,
    resolutionStatus: row.resolution_status,
    assignedTo: row.assigned_to,
    summary: row.summary,
    handoffReason: row.handoff_reason,
    firstResponseSeconds: row.first_response_seconds,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
    customerName: row.customer_name,
    customerSessionId: row.customer_session_id,
    channel: row.channel,
    relatedHoldId: row.related_hold_id,
    messageCount: row.message_count,
    lastMessage: row.last_message,
    lastMessageAt: row.last_message_at,
  }));
}

export function getCaseView(caseId: string): CaseView | null {
  const kase = db
    .select()
    .from(customerServiceCases)
    .where(eq(customerServiceCases.id, caseId))
    .get();
  if (!kase) return null;

  const conversation = db
    .select()
    .from(customerConversations)
    .where(eq(customerConversations.id, kase.conversationId))
    .get();
  if (!conversation) return null;

  const store = db.select().from(stores).where(eq(stores.id, kase.storeId)).get();

  const messages = db
    .select()
    .from(customerMessages)
    .where(eq(customerMessages.conversationId, kase.conversationId))
    .orderBy(customerMessages.createdAt)
    .all();

  const actions = db
    .select()
    .from(agentActions)
    .where(eq(agentActions.caseId, kase.id))
    .orderBy(agentActions.createdAt)
    .all();

  const relatedHold = conversation.relatedHoldId ? getHoldView(conversation.relatedHoldId) : null;

  return {
    id: kase.id,
    conversationId: kase.conversationId,
    storeId: kase.storeId,
    storeName: store?.name ?? kase.storeId,
    category: kase.category,
    priority: kase.priority,
    resolutionStatus: kase.resolutionStatus,
    assignedTo: kase.assignedTo,
    summary: kase.summary,
    handoffReason: kase.handoffReason,
    firstResponseSeconds: kase.firstResponseSeconds,
    createdAt: kase.createdAt,
    resolvedAt: kase.resolvedAt,
    customerName: conversation.customerName,
    customerSessionId: conversation.customerSessionId,
    channel: conversation.channel,
    messages: messages.map((row) => ({
      id: row.id,
      senderType: row.senderType,
      content: row.content,
      createdAt: row.createdAt,
      meta: parseJson<Record<string, unknown>>(row.metaJson, null),
    })),
    actions: actions.map((row) => ({
      id: row.id,
      actionType: row.actionType,
      toolName: row.toolName,
      input: parseJson<unknown>(row.inputJson, null),
      output: parseJson<unknown>(row.outputJson, null),
      approvalRequired: row.approvalRequired,
      approvedBy: row.approvedBy,
      status: row.status,
      policyIds: parseJson<string[]>(row.policyIds, []) ?? [],
      createdAt: row.createdAt,
    })),
    relatedHold,
    policies: listStorePolicies(kase.storeId).map((policy) => ({
      id: policy.id,
      policyType: policy.policyType,
      approvedText: policy.approvedText,
    })),
  };
}

export function resolveCase(
  caseId: string,
  merchantUserId: string,
  note: string,
): CaseView | null {
  if (!merchantUserId.trim()) return null;
  const kase = db
    .select()
    .from(customerServiceCases)
    .where(eq(customerServiceCases.id, caseId))
    .get();
  if (!kase) return null;

  const resolvedAt = nowIso();
  inWriteTransaction(() => {
    db.insert(customerMessages)
      .values({
        id: newId("msg"),
        conversationId: kase.conversationId,
        senderType: "MERCHANT_USER",
        content: note.trim() || "점주 확인 완료",
        metaJson: JSON.stringify({ caseId, resolvedBy: merchantUserId }),
        createdAt: resolvedAt,
      })
      .run();

    db.update(customerServiceCases)
      .set({
        resolutionStatus: "RESOLVED_BY_HUMAN",
        assignedTo: merchantUserId,
        resolvedAt,
      })
      .where(eq(customerServiceCases.id, caseId))
      .run();

    db.insert(agentActions)
      .values({
        id: newId("act"),
        caseId,
        conversationId: kase.conversationId,
        holdId: null,
        actionType: "RESOLVE_CASE",
        toolName: "resolve_customer_service_case",
        inputJson: JSON.stringify({ case_id: caseId, merchant_user_id: merchantUserId }),
        outputJson: JSON.stringify({ status: "RESOLVED_BY_HUMAN", note: note.trim() }),
        approvalRequired: false,
        approvedBy: merchantUserId,
        status: "EXECUTED",
        policyIds: JSON.stringify([]),
        createdAt: resolvedAt,
      })
      .run();

    db.update(customerConversations)
      .set({ status: "CLOSED", updatedAt: resolvedAt })
      .where(eq(customerConversations.id, kase.conversationId))
      .run();
  });

  return getCaseView(caseId);
}

export function listConversations(storeId: string): ConversationSummary[] {
  const rows = db.all<{
    id: string;
    store_id: string;
    customer_name: string | null;
    customer_session_id: string;
    related_hold_id: string | null;
    status: CustomerConversation["status"];
    channel: string;
    subject: string | null;
    created_at: string;
    updated_at: string;
    message_count: number;
    last_message: string | null;
    last_message_at: string | null;
    case_id: string | null;
    category: string | null;
  }>(sql`
    SELECT conv.id, conv.store_id, conv.customer_name, conv.customer_session_id,
           conv.related_hold_id, conv.status, conv.channel, conv.subject,
           conv.created_at, conv.updated_at,
           (SELECT COUNT(*) FROM customer_messages m WHERE m.conversation_id = conv.id) AS message_count,
           (SELECT m.content FROM customer_messages m WHERE m.conversation_id = conv.id
             ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message,
           (SELECT m.created_at FROM customer_messages m WHERE m.conversation_id = conv.id
             ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_message_at,
           (SELECT c.id FROM customer_service_cases c WHERE c.conversation_id = conv.id
             ORDER BY c.created_at DESC LIMIT 1) AS case_id,
           (SELECT c.category FROM customer_service_cases c WHERE c.conversation_id = conv.id
             ORDER BY c.created_at DESC LIMIT 1) AS category
    FROM customer_conversations conv
    WHERE conv.store_id = ${storeId}
    ORDER BY conv.updated_at DESC
  `);

  return rows.map((row) => ({
    id: row.id,
    storeId: row.store_id,
    customerName: row.customer_name,
    customerSessionId: row.customer_session_id,
    relatedHoldId: row.related_hold_id,
    status: row.status,
    channel: row.channel,
    subject: row.subject,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    messageCount: row.message_count,
    lastMessage: row.last_message,
    lastMessageAt: row.last_message_at,
    caseId: row.case_id,
    category: row.category,
  }));
}

/* ───────────────────────────────── formatting ────────────────────────────────── */

function describeHold(hold: HoldView): string {
  return `${hold.product.name} (${hold.product.color}/${hold.product.size}) ${hold.quantity}개 · 예약 코드 ${hold.pickupCode} · ${deadlineLabel(hold.expiresAt)}까지`;
}

function describeInventory(availability: AvailabilityView, productName: string): string {
  if (!availability.hasData) {
    return `${productName}의 실시간 재고 데이터가 없어 매장 확인이 필요합니다.`;
  }
  return `${productName}${topicParticle(productName)} ${availability.confidence.freshnessLabel} 기준 실물 ${availability.onHand}개, 예약 ${availability.reserved}개, 지금 구매 가능 ${availability.available}개(재고 확률 ${formatProbability(availability.pAvailable)})입니다.`;
}

/** Same Seoul day → clock only; anything later carries its date. */
function deadlineLabel(iso: string, now: string = nowIso()): string {
  return seoulDateKey(iso) === seoulDateKey(now) ? formatClockKo(iso) : formatDateTimeKo(iso);
}

/** 은/는 agreement — "셔츠는", "블레이저는", "슬랙스은". */
function topicParticle(word: string): string {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0);
  if (Number.isNaN(code) || code < 0xac00 || code > 0xd7a3) return "는";
  return (code - 0xac00) % 28 === 0 ? "는" : "은";
}

function computePriority(
  category: CustomerIntentCategory,
  outcome: CustomerServiceReply["outcome"],
  hold: HoldView | null,
  now: string,
): CaseView["priority"] {
  if (outcome === "NEEDS_HUMAN") {
    const minutesLeft = hold ? minutesBetween(now, hold.expiresAt) : Number.POSITIVE_INFINITY;
    if (hold && !hold.isExpired && minutesLeft <= 30) return "URGENT";
    if (category === "REFUND" || category === "COMPLAINT") return "HIGH";
    return "HIGH";
  }
  return outcome === "AUTO_RESOLVED" ? "NORMAL" : "LOW";
}

function buildCaseSummary(
  category: CustomerIntentCategory,
  outcome: CustomerServiceReply["outcome"],
  hold: HoldView | null,
  handoffReason: string | null,
): string {
  const head = CATEGORY_LABELS[category];
  const holdPart = hold ? ` · ${hold.product.name} ${hold.quantity}개(${hold.pickupCode})` : "";
  if (outcome === "NEEDS_HUMAN") {
    return `${head}${holdPart} — 점주 확인 필요: ${handoffReason ?? "자동 처리 불가"}`;
  }
  if (outcome === "AUTO_RESOLVED") {
    return `${head}${holdPart} — 정책 범위 내에서 자동 처리 완료`;
  }
  return `${head}${holdPart} — 확인된 정보로 안내 완료`;
}

function parseJson<T>(raw: string | null, fallback: T | null): T | null {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
