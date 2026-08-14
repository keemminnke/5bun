import type { ConfidenceBucket, ConfidenceResult } from "@/lib/inventory/confidence";

/**
 * Categories of personal data that are never shareable between agents in this design —
 * not "off by default", but absent from the exchange format entirely.
 */
/** The three languages a shopper can use. The merchant console stays Korean. */
export const LOCALES = ["ko", "en", "zh"] as const;
export type Locale = (typeof LOCALES)[number];

export const NEVER_SHARED_FIELDS = [
  "purchase_history",
  "messages",
  "photos",
  "precise_location",
  "health_data",
] as const;
import type { HoldStatus, InventorySource } from "@/db/schema";

/* ────────────────────────────── search / consumer ───────────────────────────── */

export type Gender = "MEN" | "WOMEN" | "UNISEX";

/**
 * Gift-shopping constraints, structured out of a sentence like
 * "a small gift that feels uniquely Seongsu—under ₩40,000, easy to pack,
 *  and not something mass-produced".
 */
export type GiftConstraints = {
  isGift: boolean;
  /** Free text as the customer said it: "two coworkers", "새로 사귄 연인". */
  recipient: string | null;
  recipientCount: number | null;
  /** What the recipients are into: ["design", "coffee"]. */
  interests: string[];
  /** Normalised buckets: beauty · fashion_accessory · design_accessory · stationery · food. */
  giftCategories: string[];
  /** CARRY_ON rules out liquids and bulky/fragile items. */
  portability: "CARRY_ON" | "ANY" | null;
  /** LOCAL_ONLY rules out mass-produced souvenirs. */
  localness: "LOCAL_ONLY" | "ANY" | null;
  /** Product tags that disqualify a candidate. */
  excludeTags: string[];
  /** Product tags a candidate must carry. */
  requireTags: string[];
  /** Hard deadline to physically collect it (flight, dinner, closing time). */
  pickupDeadline: string | null;
};

/** Structured form of "오늘 저녁 면접인데 흰 셔츠가 필요해…". */
export type SearchIntent = {
  raw: string;
  category: string | null;
  color: string | null;
  size: string | null;
  gender: Gender | null;
  maxPrice: number | null;
  minPrice: number | null;
  location: string | null;
  /** ISO-8601, when the customer must physically have it. */
  neededBy: string | null;
  /** Constraints that must not be relaxed when suggesting substitutes. */
  hardConstraints: string[];
  keywords: string[];
  occasion: string | null;
  notes: string | null;
  /** Reply in the language the customer wrote in. */
  language: Locale;
  /** Present only for gift requests; null for ordinary product search. */
  gift: GiftConstraints | null;
};

/** The shop agent's answer to "is it there right now?", attached to every result. */
export type OfferVerification = {
  status: "VERIFIED" | "MERCHANT_PENDING" | "UNVERIFIED";
  checkedAt: string;
  observedAt: string;
  ageMinutes: number;
  latencyMs: number;
  reason: string;
};

export type OfferInventory = {
  snapshotId: string;
  quantityOnHand: number;
  reservedQuantity: number;
  availableQuantity: number;
  source: InventorySource;
  sourceLabel: string;
  observedAt: string;
  freshnessLabel: string;
  confidence: ConfidenceResult;
  /** P(available) for the requested quantity — 0 when nothing is free. */
  pAvailable: number;
  bucket: ConfidenceBucket;
};

export type OfferStore = {
  id: string;
  name: string;
  address: string;
  openTime: string;
  closeTime: string;
  phone: string | null;
  connectorStatus: "HEALTHY" | "DEGRADED" | "NONE";
  connectorKind: "POS" | "CSV" | "MANUAL";
};

export type OfferProduct = {
  id: string;
  name: string;
  brand: string;
  category: string;
  color: string;
  size: string;
  gender: Gender;
  price: number;
  sku: string;
  description: string | null;
};

export type Offer = {
  offerId: string;
  store: OfferStore;
  product: OfferProduct;
  distanceKm: number;
  walkingMinutes: number;
  inventory: OfferInventory;
  isOpenNow: boolean;
  /** ISO of today's closing time — the latest a hold can run to. */
  closesAtIso: string;
  canHold: boolean;
  holdBlockReason: string | null;
  /** Null until the shop agent has been asked (search attaches it; substitutes may not). */
  verification: OfferVerification | null;
  /** Why this made the list (matched constraints), for the "왜 이 결과?" chip row. */
  matchReasons: string[];
};

export type SearchResponse = {
  intent: SearchIntent;
  offers: Offer[];
  /** One or two sentences from the consumer agent. Never contains invented numbers. */
  summary: string;
  provider: AgentProvider;
  parsedBy: AgentProvider;
  model: string;
  generatedAt: string;
  totalCandidates: number;
  degradedNotice: string | null;
  /**
   * When the request is too vague to search well, the agent asks one question instead of
   * guessing. The client re-submits with `previousIntent` so answers accumulate.
   */
  needsClarification: boolean;
  clarificationQuestion: string | null;
  clarificationOptions: string[];
};

/* ───────────────── agent ↔ shop agent: availability inquiry (시나리오 2) ──────────── */

export type AvailabilityQueryMessage = {
  request_id: string;
  type: "AVAILABILITY_QUERY";
  store_id: string;
  product_id: string;
  quantity: number;
  /** When the customer must be able to collect it. */
  needed_by: string | null;
  session_id: string;
};

export type AvailabilityResponseMessage = {
  request_id: string;
  type: "AVAILABILITY_RESPONSE";
  store_id: string;
  product_id: string;
  sku: string;
  on_hand: number;
  reserved: number;
  available: number;
  requested_quantity: number;
  quantity_ok: boolean;
  max_holdable_quantity: number;
  observed_at: string;
  source: InventorySource;
  source_label: string;
  freshness_label: string;
  confidence: number;
  confidence_bucket: ConfidenceBucket;
  /** The store's own auto-approval window, quoted from an approved policy row. */
  hold_policy: {
    policy_id: string | null;
    auto_approve_minutes: number;
    max_units_per_hold: number;
    approved_text: string | null;
  };
  can_auto_approve: boolean;
  /** Why not, when `can_auto_approve` is false. */
  review_reason: string | null;
  unit_price: number;
  total_price: number;
  pickup_guide: string | null;
  walking_minutes: number;
  is_open_now: boolean;
  checked_at: string;
};

/** One line of the visible Consumer Agent ↔ Shop Agent conversation. */
export type AgentDialogueTurn = {
  from: "CONSUMER_AGENT" | "SHOP_AGENT";
  label: string;
  /** Human sentence, in the customer's language. */
  text: string;
  /** The structured message behind that sentence. */
  payload: unknown;
  at: string;
};

/* ──────────────────── consent-gated preference sharing (시나리오 3) ─────────────────── */

export type ConsentField =
  | "color_preference"
  | "category_preference"
  | "allergy_constraints"
  | "style_preference"
  | "budget_comfort";

/** What an agent may receive. Anything not on this list is not shareable at all. */
export type SharedSignals = {
  style: string[];
  colorTone: string | null;
  categories: string[];
  excludes: string[];
  budgetComfort: number | null;
};

export type ConsentStatus = "PENDING" | "APPROVED" | "DENIED" | "REVOKED" | "EXPIRED";

export type ConsentRequestView = {
  id: string;
  requesterName: string;
  subjectName: string;
  subjectProfileId: string;
  purpose: string;
  requestedFields: ConsentField[];
  status: ConsentStatus;
  sharedFields: ConsentField[];
  withheldFields: ConsentField[];
  sharedSignals: SharedSignals | null;
  subjectNote: string | null;
  expiresAt: string;
  minutesLeft: number;
  decidedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  events: Array<{
    id: string;
    actor: string;
    action: string;
    detail: string | null;
    payload: unknown;
    createdAt: string;
  }>;
};

/* ─────────────────────────── agent ↔ agent hold protocol ────────────────────── */

export type HoldRequestMessage = {
  request_id: string;
  type: "HOLD_REQUEST";
  store_id: string;
  product_id: string;
  quantity: number;
  requested_until: string;
  inventory_observed_at: string | null;
  session_id: string;
  customer_name?: string | null;
  customer_note?: string | null;
  /** The budget the customer stated, carried through so a rejection can't upsell. */
  max_price?: number | null;
  /** The language to write the decision sentence in. Defaults to Korean. */
  language?: Locale;
};

export type HoldDecision = "CONFIRMED" | "PENDING_MERCHANT" | "REJECTED";

export type HoldResponseMessage = {
  request_id: string;
  type: "HOLD_RESPONSE";
  status: HoldDecision;
  hold_id: string | null;
  expires_at: string | null;
  pickup_code: string | null;
  /** Machine reason code, e.g. `STOCK_AVAILABLE`, `OUT_OF_STOCK`, `SNAPSHOT_STALE`. */
  reason: string;
  reason_detail: string;
  available_quantity: number;
  checked_at: string;
  /** Present when REJECTED so the consumer agent can offer something else. */
  substitutes?: SubstituteOffer[];
};

export type HoldView = {
  id: string;
  status: HoldStatus;
  statusLabel: string;
  quantity: number;
  pickupCode: string;
  requestedUntil: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  reason: string | null;
  reasonDetail: string | null;
  customerNote: string | null;
  extensionCount: number;
  sessionId: string;
  customerName: string | null;
  store: OfferStore;
  product: OfferProduct;
  walkingMinutes: number;
  distanceKm: number;
  events: Array<{
    id: string;
    actor: string;
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    createdAt: string;
  }>;
  isExpired: boolean;
  minutesLeft: number;
};

export type SubstituteOffer = Offer & {
  substituteReason: string;
  keptConstraints: string[];
  relaxedConstraints: string[];
};

/* ──────────────────────────── merchant operations ──────────────────────────── */

export type StockoutRisk = {
  productId: string;
  productName: string;
  storeId: string;
  onHand: number;
  reserved: number;
  available: number;
  reorderPoint: number;
  safetyStock: number;
  targetStock: number;
  /** Units per day over the trailing window, computed from stock_movements. */
  salesVelocityPerDay: number;
  velocityWindowDays: number;
  daysOfCover: number | null;
  leadTimeDays: number;
  supplierId: string;
  supplierName: string;
  minimumOrderQuantity: number;
  suggestedQuantity: number;
  unitCost: number;
  estimatedCost: number;
  riskLevel: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  /** Server-authored sentence with all numbers already substituted. */
  reason: string;
};

export type InventoryHealthRow = {
  storeId: string;
  product: OfferProduct;
  onHand: number;
  reserved: number;
  available: number;
  source: InventorySource;
  observedAt: string;
  freshnessLabel: string;
  confidence: ConfidenceResult;
  isStale: boolean;
  isLowStock: boolean;
  isOutOfStock: boolean;
  reorderPoint: number | null;
};

export type MorningBrief = {
  storeId: string;
  storeName: string;
  date: string;
  generatedAt: string;
  provider: AgentProvider;
  /** Agent prose — grounded only in the counters below. */
  headline: string;
  narrative: string;
  counters: {
    holdsToPrepare: number;
    holdsExpiringSoon: number;
    lowStockItems: number;
    staleItems: number;
    openRecommendations: number;
    pendingPurchaseOrders: number;
    needsHumanCases: number;
  };
  priorities: Array<{
    rank: number;
    kind: "HOLD" | "LOW_STOCK" | "STALE" | "PURCHASE_ORDER" | "CUSTOMER_CASE";
    title: string;
    detail: string;
    href: string;
    urgency: "URGENT" | "HIGH" | "NORMAL";
  }>;
};

export type OrderQueueItem = {
  holdId: string;
  status: HoldStatus;
  productName: string;
  productId: string;
  size: string;
  color: string;
  quantity: number;
  pickupCode: string;
  customerName: string | null;
  expiresAt: string;
  minutesLeft: number;
  urgency: "URGENT" | "HIGH" | "NORMAL";
  createdAt: string;
};

export type ReorderEvidence = {
  onHand: number;
  reserved: number;
  available: number;
  reorderPoint: number;
  safetyStock: number;
  targetStock: number;
  salesVelocityPerDay: number;
  velocityWindowDays: number;
  daysOfCover: number | null;
  leadTimeDays: number;
  minimumOrderQuantity: number;
  suggestedQuantity: number;
  unitCost: number;
  estimatedCost: number;
  computedAt: string;
  /** Literal formula string shown in the UI, e.g. "10 = target 12 - available 1 …". */
  formula: string;
};

export type PurchaseOrderView = {
  id: string;
  storeId: string;
  status: "DRAFT" | "APPROVED" | "SENT" | "RECEIVED" | "CANCELLED";
  supplierName: string;
  supplierId: string;
  leadTimeDays: number;
  suggestedReason: string;
  evidence: ReorderEvidence | null;
  proposedBy: string;
  approvedBy: string | null;
  totalCost: number;
  transportMode: string;
  createdAt: string;
  approvedAt: string | null;
  sentAt: string | null;
  receivedAt: string | null;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    size: string;
    color: string;
    quantity: number;
    unitCost: number;
    lineTotal: number;
  }>;
  events: Array<{
    id: string;
    actor: string;
    actorUserId: string | null;
    fromStatus: string | null;
    toStatus: string;
    note: string | null;
    createdAt: string;
  }>;
};

/* ───────────────────────────── customer service ────────────────────────────── */

export type PolicyDecision = {
  allowed: boolean;
  policyId: string | null;
  policyType: string;
  /** Merchant-approved sentence, quoted verbatim. */
  approvedText: string | null;
  reason: string;
  limits: Record<string, unknown>;
};

export type CustomerServiceReply = {
  conversationId: string;
  caseId: string | null;
  message: string;
  /** Auto-handled vs escalated. */
  outcome: "AUTO_RESOLVED" | "NEEDS_HUMAN" | "INFO_ONLY";
  category: string;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  handoffReason: string | null;
  provider: AgentProvider;
  /** Everything the reply is grounded in — rendered as an audit strip in the UI. */
  grounding: Array<{
    kind: "INVENTORY" | "HOLD" | "POLICY" | "ORDER" | "STORE";
    label: string;
    detail: string;
    observedAt: string | null;
    id: string | null;
  }>;
  actions: Array<{
    toolName: string;
    actionType: string;
    status: "EXECUTED" | "BLOCKED" | "PENDING_APPROVAL" | "FAILED";
    summary: string;
  }>;
  substitutes?: SubstituteOffer[];
};

export type CaseView = {
  id: string;
  conversationId: string;
  storeId: string;
  storeName: string;
  category: string;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  resolutionStatus: "OPEN" | "AUTO_RESOLVED" | "NEEDS_HUMAN" | "RESOLVED_BY_HUMAN";
  assignedTo: string | null;
  summary: string;
  handoffReason: string | null;
  firstResponseSeconds: number | null;
  createdAt: string;
  resolvedAt: string | null;
  customerName: string | null;
  customerSessionId: string;
  channel: string;
  messages: Array<{
    id: string;
    senderType: "CUSTOMER" | "AGENT" | "MERCHANT_USER" | "SYSTEM";
    content: string;
    createdAt: string;
    meta: Record<string, unknown> | null;
  }>;
  actions: Array<{
    id: string;
    actionType: string;
    toolName: string;
    input: unknown;
    output: unknown;
    approvalRequired: boolean;
    approvedBy: string | null;
    status: string;
    policyIds: string[];
    createdAt: string;
  }>;
  relatedHold: HoldView | null;
  policies: Array<{ id: string; policyType: string; approvedText: string }>;
};

/* ──────────────────────────────── agent layer ──────────────────────────────── */

export type AgentProvider = "XAI" | "DEMO";

export type AgentUsage = {
  provider: AgentProvider;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costInUsdTicks: number | null;
  latencyMs: number;
  fellBackToDemo: boolean;
  error: string | null;
};

export type ProviderStatus = {
  provider: AgentProvider;
  model: string;
  configured: boolean;
  label: string;
  detail: string;
};

/* ──────────────────────────────── api envelope ─────────────────────────────── */

export type ApiError = { error: string; code?: string; detail?: string };
