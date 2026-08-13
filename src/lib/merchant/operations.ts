import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  agentRecommendations,
  customerServiceCases,
  holds,
  products,
  purchaseOrders,
  reorderRules,
  stores,
  suppliers,
  type AgentRecommendation,
  type Product,
} from "@/db/schema";
import { newId } from "@/lib/ids";
import {
  getAvailability,
  getAvailabilityMap,
  getSalesVelocity,
  key,
  type AvailabilityView,
} from "@/lib/inventory/availability";
import { minutesBetween, nowIso, seoulDateKey } from "@/lib/time";
import {
  casePriorityTitle,
  draftOrdersPriority,
  formulaSentence,
  holdPriority,
  reasonSentence,
  riskPriorityTitle,
  stalePriority,
} from "@/lib/merchant/prose";
import type {
  InventoryHealthRow,
  Locale,
  MorningBrief,
  OfferProduct,
  OrderQueueItem,
  ReorderEvidence,
  StockoutRisk,
} from "@/lib/types";

/**
 * The merchant read layer: what is on the shelf, what has to be prepared today, and
 * what should be reordered.
 *
 * Every number that leaves this module is computed here from the database. The agent
 * layer may only put these values into a sentence — see `@/lib/agents/merchant`.
 * Synchronous throughout: better-sqlite3 transactions cannot span an await.
 */

/** Snapshot older than this (or a LOW confidence bucket) counts as stale. */
const STALE_THRESHOLD_MINUTES = 720; // 12시간

/** Holds that still need work from the store. */
const QUEUE_STATUSES = ["REQUESTED", "PENDING_MERCHANT", "CONFIRMED", "READY"] as const;

const VELOCITY_WINDOW_DAYS = 14;

const RISK_WEIGHT: Record<StockoutRisk["riskLevel"], number> = {
  CRITICAL: 3,
  HIGH: 2,
  MEDIUM: 1,
  LOW: 0,
};

const URGENCY_WEIGHT: Record<"URGENT" | "HIGH" | "NORMAL", number> = {
  URGENT: 2,
  HIGH: 1,
  NORMAL: 0,
};

/* ─────────────────────────────── inventory health ──────────────────────────── */

export function getInventoryHealth(
  storeId: string,
  opts: { now?: string } = {},
): InventoryHealthRow[] {
  return buildHealthRows(storeId, opts.now ?? nowIso(), STALE_THRESHOLD_MINUTES);
}

export function detectStaleInventory(
  storeId: string,
  opts: { now?: string; thresholdMinutes?: number } = {},
): InventoryHealthRow[] {
  const threshold = opts.thresholdMinutes ?? STALE_THRESHOLD_MINUTES;
  return buildHealthRows(storeId, opts.now ?? nowIso(), threshold).filter((row) => row.isStale);
}

function buildHealthRows(
  storeId: string,
  now: string,
  thresholdMinutes: number,
): InventoryHealthRow[] {
  const availability = getAvailabilityMap({ storeId, now });
  const views = [...availability.values()];
  if (views.length === 0) return [];

  const productRows = db
    .select()
    .from(products)
    .where(inArray(products.id, views.map((v) => v.productId)))
    .all();
  const productById = new Map(productRows.map((p) => [p.id, p]));
  const reorderPointByProduct = new Map(
    db
      .select()
      .from(reorderRules)
      .where(eq(reorderRules.storeId, storeId))
      .all()
      .map((rule) => [rule.productId, rule.reorderPoint] as const),
  );

  const rows: InventoryHealthRow[] = [];
  for (const view of views) {
    const product = productById.get(view.productId);
    if (!product) continue;
    const reorderPoint = reorderPointByProduct.get(view.productId) ?? null;
    rows.push({
      storeId,
      product: toOfferProduct(product),
      onHand: view.onHand,
      reserved: view.reserved,
      available: view.available,
      source: view.source,
      observedAt: view.observedAt,
      freshnessLabel: view.confidence.freshnessLabel,
      confidence: view.confidence,
      isStale:
        view.confidence.ageMinutes > thresholdMinutes || view.confidence.bucket === "LOW",
      // Low stock is judged on PHYSICAL on-hand, never on available-to-promise.
      // Reserved units are still sitting in the store, so a reservation must not trigger
      // a reorder — the alert is meant to fire when the customer physically walks out
      // with the item (the PICKED_UP movement), not when they book it.
      isLowStock: reorderPoint !== null && view.onHand < reorderPoint,
      isOutOfStock: view.onHand <= 0,
      reorderPoint,
    });
  }

  rows.sort(
    (a, b) =>
      Number(b.isOutOfStock) - Number(a.isOutOfStock) ||
      Number(b.isLowStock) - Number(a.isLowStock) ||
      Number(b.isStale) - Number(a.isStale) ||
      a.onHand - b.onHand ||
      a.product.name.localeCompare(b.product.name, "ko"),
  );
  return rows;
}

/* ───────────────────────────────── order queue ─────────────────────────────── */

export function listOrderQueue(storeId: string, opts: { now?: string } = {}): OrderQueueItem[] {
  const now = opts.now ?? nowIso();
  const rows = db
    .select({ hold: holds, product: products })
    .from(holds)
    .innerJoin(products, eq(holds.productId, products.id))
    .where(and(eq(holds.storeId, storeId), inArray(holds.status, [...QUEUE_STATUSES])))
    .all();

  const items = rows.map(({ hold, product }) => {
    const minutesLeft = Math.max(0, Math.round(minutesBetween(now, hold.expiresAt)));
    return {
      holdId: hold.id,
      status: hold.status,
      productName: product.name,
      productId: product.id,
      size: product.size,
      color: product.color,
      quantity: hold.quantity,
      pickupCode: hold.pickupCode,
      customerName: hold.customerName,
      expiresAt: hold.expiresAt,
      minutesLeft,
      urgency: queueUrgency(hold.status, minutesLeft),
      createdAt: hold.createdAt,
    } satisfies OrderQueueItem;
  });

  items.sort(
    (a, b) =>
      URGENCY_WEIGHT[b.urgency] - URGENCY_WEIGHT[a.urgency] ||
      a.expiresAt.localeCompare(b.expiresAt),
  );
  return items;
}

function queueUrgency(
  status: OrderQueueItem["status"],
  minutesLeft: number,
): OrderQueueItem["urgency"] {
  // A hold the merchant has not answered yet blocks a waiting customer, so it never
  // sits below HIGH no matter how much time is left.
  if (status === "PENDING_MERCHANT" || status === "REQUESTED") {
    return minutesLeft <= 60 ? "URGENT" : "HIGH";
  }
  if (minutesLeft <= 30) return "URGENT";
  if (minutesLeft <= 60) return "HIGH";
  return "NORMAL";
}

/* ──────────────────────────────── stockout risk ────────────────────────────── */

export function getStockoutRisk(
  storeId: string,
  productId: string,
  opts: { now?: string; locale?: Locale } = {},
): StockoutRisk | null {
  const now = opts.now ?? nowIso();
  const rule = db
    .select()
    .from(reorderRules)
    .where(and(eq(reorderRules.storeId, storeId), eq(reorderRules.productId, productId)))
    .get();
  if (!rule) return null;

  const product = db.select().from(products).where(eq(products.id, productId)).get();
  const supplier = db.select().from(suppliers).where(eq(suppliers.id, rule.supplierId)).get();
  if (!product || !supplier) return null;

  return buildRisk({
    storeId,
    rule,
    product,
    supplier,
    availability: getAvailability(storeId, productId, { now }),
    now,
    locale: opts.locale ?? "ko",
  });
}

export function detectStockoutRisks(
  storeId: string,
  opts: { now?: string; locale?: Locale } = {},
): StockoutRisk[] {
  const now = opts.now ?? nowIso();
  const rules = db.select().from(reorderRules).where(eq(reorderRules.storeId, storeId)).all();
  if (rules.length === 0) return [];

  const productById = new Map(
    db
      .select()
      .from(products)
      .where(inArray(products.id, rules.map((r) => r.productId)))
      .all()
      .map((p) => [p.id, p] as const),
  );
  const supplierById = new Map(
    db
      .select()
      .from(suppliers)
      .where(inArray(suppliers.id, rules.map((r) => r.supplierId)))
      .all()
      .map((s) => [s.id, s] as const),
  );
  const availability = getAvailabilityMap({ storeId, now });

  const risks: StockoutRisk[] = [];
  for (const rule of rules) {
    const product = productById.get(rule.productId);
    const supplier = supplierById.get(rule.supplierId);
    if (!product || !supplier) continue;
    const view =
      availability.get(key(storeId, rule.productId)) ??
      getAvailability(storeId, rule.productId, { now, skipExpiry: true });
    const risk = buildRisk({
      storeId,
      rule,
      product,
      supplier,
      availability: view,
      now,
      locale: opts.locale ?? "ko",
    });
    if (risk.riskLevel !== "LOW") risks.push(risk);
  }

  risks.sort(
    (a, b) =>
      RISK_WEIGHT[b.riskLevel] - RISK_WEIGHT[a.riskLevel] ||
      (a.daysOfCover ?? Number.POSITIVE_INFINITY) - (b.daysOfCover ?? Number.POSITIVE_INFINITY) ||
      a.productName.localeCompare(b.productName, "ko"),
  );
  return risks;
}

function buildRisk(input: {
  storeId: string;
  rule: { reorderPoint: number; targetStock: number; safetyStock: number; supplierId: string };
  product: Product;
  supplier: { id: string; name: string; leadTimeDays: number; minimumOrderQuantity: number };
  availability: AvailabilityView;
  now: string;
  locale?: Locale;
}): StockoutRisk {
  const { storeId, rule, product, supplier, availability, now } = input;
  const locale = input.locale ?? "ko";
  const velocity = getSalesVelocity(storeId, product.id, VELOCITY_WINDOW_DAYS, now);
  const onHand = availability.onHand;
  const daysOfCover = velocity.perDay > 0 ? round1(onHand / velocity.perDay) : null;
  const suggestedQuantity = computeSuggestedQuantity(
    rule.targetStock,
    onHand,
    supplier.minimumOrderQuantity,
  );

  const riskLevel: StockoutRisk["riskLevel"] =
    onHand === 0
      ? "CRITICAL"
      : daysOfCover !== null && daysOfCover <= supplier.leadTimeDays
        ? "HIGH"
        : onHand < rule.reorderPoint
          ? "MEDIUM"
          : "LOW";

  return {
    productId: product.id,
    productName: product.name,
    storeId,
    onHand,
    reserved: availability.reserved,
    available: availability.available,
    reorderPoint: rule.reorderPoint,
    safetyStock: rule.safetyStock,
    targetStock: rule.targetStock,
    salesVelocityPerDay: velocity.perDay,
    velocityWindowDays: velocity.windowDays,
    daysOfCover,
    leadTimeDays: supplier.leadTimeDays,
    supplierId: supplier.id,
    supplierName: supplier.name,
    minimumOrderQuantity: supplier.minimumOrderQuantity,
    suggestedQuantity,
    unitCost: product.unitCost,
    estimatedCost: product.unitCost * suggestedQuantity,
    riskLevel,
    reason: reasonSentence(locale, {
      onHand,
      velocityPerDay: velocity.perDay,
      windowDays: velocity.windowDays,
      daysOfCover,
      leadTimeDays: supplier.leadTimeDays,
      reorderPoint: rule.reorderPoint,
    }),
  };
}

/** `max(target − on-hand, MOQ)`, never below 1. Arithmetic lives here, never in a model. */
export function computeSuggestedQuantity(
  targetStock: number,
  onHand: number,
  minimumOrderQuantity: number,
): number {
  return Math.max(1, Math.max(targetStock - onHand, minimumOrderQuantity));
}

/**
 * The evidence blob attached to a recommendation and to the purchase order it becomes.
 * `formula` is the literal string the UI shows next to the quantity — the merchant must
 * be able to redo the arithmetic by eye.
 */
export function buildReorderEvidence(
  risk: StockoutRisk,
  opts: { quantity?: number; computedAt?: string; locale?: Locale } = {},
): ReorderEvidence {
  const quantity = opts.quantity ?? risk.suggestedQuantity;
  const computedAt = opts.computedAt ?? nowIso();
  return {
    onHand: risk.onHand,
    reserved: risk.reserved,
    available: risk.available,
    reorderPoint: risk.reorderPoint,
    safetyStock: risk.safetyStock,
    targetStock: risk.targetStock,
    salesVelocityPerDay: risk.salesVelocityPerDay,
    velocityWindowDays: risk.velocityWindowDays,
    daysOfCover: risk.daysOfCover,
    leadTimeDays: risk.leadTimeDays,
    minimumOrderQuantity: risk.minimumOrderQuantity,
    suggestedQuantity: quantity,
    unitCost: risk.unitCost,
    estimatedCost: risk.unitCost * quantity,
    computedAt,
    formula: formulaSentence(opts.locale ?? "ko", quantity, risk),
  };
}

/* ────────────────────────────── recommendations ────────────────────────────── */

/**
 * Write today's OPEN recommendations. Idempotent per (store, type, product, Seoul day)
 * through `idempotency_key`, so calling it on every dashboard load is safe.
 */
export function refreshRecommendations(
  storeId: string,
  opts: { now?: string } = {},
): AgentRecommendation[] {
  const now = opts.now ?? nowIso();
  const day = seoulDateKey(now);
  const keys: string[] = [];

  for (const risk of detectStockoutRisks(storeId, { now })) {
    const idempotencyKey = `reco_${storeId}_REORDER_${risk.productId}_${day}`;
    keys.push(idempotencyKey);
    db.insert(agentRecommendations)
      .values({
        id: newId("reco"),
        storeId,
        type: "REORDER",
        productId: risk.productId,
        title: `${risk.productName} 재주문 ${risk.suggestedQuantity}개 제안`,
        evidenceJson: JSON.stringify({
          ...buildReorderEvidence(risk, { computedAt: now }),
          riskLevel: risk.riskLevel,
          supplierId: risk.supplierId,
          supplierName: risk.supplierName,
          reason: risk.reason,
        }),
        // Confidence in the *recommendation*, derived from the risk level the rules
        // produced — not a model score.
        confidence: risk.riskLevel === "CRITICAL" ? 0.95 : risk.riskLevel === "HIGH" ? 0.9 : 0.8,
        status: "OPEN",
        proposedBy: "MERCHANT_AGENT",
        idempotencyKey,
        createdAt: now,
      })
      .onConflictDoNothing()
      .run();
  }

  for (const row of detectStaleInventory(storeId, { now })) {
    const idempotencyKey = `reco_${storeId}_STALE_${row.product.id}_${day}`;
    keys.push(idempotencyKey);
    db.insert(agentRecommendations)
      .values({
        id: newId("reco"),
        storeId,
        type: "STALE_INVENTORY",
        productId: row.product.id,
        title: `${row.product.name} 재고 정보 확인 필요 (${row.freshnessLabel})`,
        evidenceJson: JSON.stringify({
          onHand: row.onHand,
          reserved: row.reserved,
          available: row.available,
          source: row.source,
          observedAt: row.observedAt,
          ageMinutes: Math.round(row.confidence.ageMinutes),
          confidence: row.confidence.score,
          bucket: row.confidence.bucket,
          computedAt: now,
          reason: `${row.freshnessLabel} 이후 업데이트가 없어 재고 신뢰도가 ${Math.round(row.confidence.score * 100)}%입니다. 실물 수량을 확인해 주세요.`,
        }),
        confidence: row.confidence.score,
        status: "OPEN",
        proposedBy: "MERCHANT_AGENT",
        idempotencyKey,
        createdAt: now,
      })
      .onConflictDoNothing()
      .run();
  }

  if (keys.length === 0) return [];
  const rows = db
    .select()
    .from(agentRecommendations)
    .where(inArray(agentRecommendations.idempotencyKey, keys))
    .all();
  rows.sort(
    (a, b) =>
      (a.type === "REORDER" ? 0 : 1) - (b.type === "REORDER" ? 0 : 1) ||
      b.confidence - a.confidence ||
      a.title.localeCompare(b.title, "ko"),
  );
  return rows;
}

export function listRecommendations(
  storeId: string,
  opts: { status?: string } = {},
): Array<AgentRecommendation & { evidence: unknown }> {
  const rows = db
    .select()
    .from(agentRecommendations)
    .where(
      opts.status
        ? and(
            eq(agentRecommendations.storeId, storeId),
            eq(
              agentRecommendations.status,
              opts.status as AgentRecommendation["status"],
            ),
          )
        : eq(agentRecommendations.storeId, storeId),
    )
    .all();

  rows.sort(
    (a, b) =>
      b.createdAt.localeCompare(a.createdAt) ||
      (a.type === "REORDER" ? 0 : 1) - (b.type === "REORDER" ? 0 : 1) ||
      b.confidence - a.confidence,
  );
  return rows.map((row) => ({ ...row, evidence: parseJson(row.evidenceJson) }));
}

export function dismissRecommendation(id: string, merchantUserId: string): void {
  const row = db
    .select()
    .from(agentRecommendations)
    .where(eq(agentRecommendations.id, id))
    .get();
  if (!row || row.status !== "OPEN") return;
  const now = nowIso();
  const evidence = parseJson(row.evidenceJson);
  const merged =
    evidence && typeof evidence === "object" && !Array.isArray(evidence)
      ? { ...(evidence as Record<string, unknown>), dismissedBy: merchantUserId, dismissedAt: now }
      : { evidence, dismissedBy: merchantUserId, dismissedAt: now };
  db.update(agentRecommendations)
    .set({ status: "DISMISSED", resolvedAt: now, evidenceJson: JSON.stringify(merged) })
    .where(eq(agentRecommendations.id, id))
    .run();
}

/* ─────────────────────────────── morning brief ─────────────────────────────── */

export function getMorningBriefData(
  storeId: string,
  opts: { now?: string; locale?: Locale } = {},
): Omit<MorningBrief, "headline" | "narrative" | "provider"> {
  const now = opts.now ?? nowIso();
  const locale = opts.locale ?? "ko";
  const store = db.select().from(stores).where(eq(stores.id, storeId)).get();
  if (!store) throw new Error(`알 수 없는 매장입니다: ${storeId}`);

  const queue = listOrderQueue(storeId, { now });
  const health = buildHealthRows(storeId, now, STALE_THRESHOLD_MINUTES);
  const lowStock = health.filter((row) => row.isLowStock);
  const stale = health.filter((row) => row.isStale);
  // The brief is when the merchant agent looks at the store, so it also lays down the
  // day's recommendations. Idempotent per day, so re-reading the dashboard is free.
  const recommendations = refreshRecommendations(storeId, { now });
  const risks = detectStockoutRisks(storeId, { now, locale });

  const openPurchaseOrders = db
    .select()
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.storeId, storeId),
        inArray(purchaseOrders.status, ["DRAFT", "APPROVED", "SENT"]),
      ),
    )
    .all();
  const needsHumanCases = db
    .select()
    .from(customerServiceCases)
    .where(
      and(
        eq(customerServiceCases.storeId, storeId),
        eq(customerServiceCases.resolutionStatus, "NEEDS_HUMAN"),
      ),
    )
    .all();

  const priorities = buildPriorities({
    queue,
    risks,
    stale,
    openPurchaseOrders,
    needsHumanCases,
    locale,
  });

  return {
    storeId,
    storeName: store.name,
    date: seoulDateKey(now),
    generatedAt: now,
    counters: {
      holdsToPrepare: queue.length,
      holdsExpiringSoon: queue.filter((item) => item.minutesLeft <= 60).length,
      lowStockItems: lowStock.length,
      staleItems: stale.length,
      openRecommendations: recommendations.filter((row) => row.status === "OPEN").length,
      pendingPurchaseOrders: openPurchaseOrders.length,
      needsHumanCases: needsHumanCases.length,
    },
    priorities,
  };
}

type Priority = MorningBrief["priorities"][number];

function buildPriorities(input: {
  queue: OrderQueueItem[];
  risks: StockoutRisk[];
  stale: InventoryHealthRow[];
  openPurchaseOrders: Array<{ id: string; status: string; totalCost: number }>;
  needsHumanCases: Array<{ id: string; summary: string; category: string }>;
  locale?: Locale;
}): Priority[] {
  const locale = input.locale ?? "ko";
  const items: Array<Omit<Priority, "rank">> = [];

  for (const hold of input.queue.slice(0, 3)) {
    items.push({
      kind: "HOLD",
      ...holdPriority(locale, hold),
      href: "/merchant",
      urgency: hold.urgency,
    });
  }

  for (const risk of input.risks.slice(0, 3)) {
    items.push({
      kind: "LOW_STOCK",
      title: riskPriorityTitle(locale, risk),
      detail: risk.reason,
      href: "/merchant/operations",
      urgency: risk.riskLevel === "CRITICAL" ? "URGENT" : risk.riskLevel === "HIGH" ? "HIGH" : "NORMAL",
    });
  }

  const drafts = input.openPurchaseOrders.filter((po) => po.status === "DRAFT");
  if (drafts.length > 0) {
    items.push({
      kind: "PURCHASE_ORDER",
      ...draftOrdersPriority(
        locale,
        drafts.length,
        drafts.reduce((sum, po) => sum + po.totalCost, 0),
      ),
      href: "/merchant/purchase-orders",
      urgency: "HIGH",
    });
  }

  for (const c of input.needsHumanCases.slice(0, 2)) {
    items.push({
      kind: "CUSTOMER_CASE",
      title: casePriorityTitle(locale),
      detail: c.summary,
      href: "/merchant/inbox",
      urgency: "HIGH",
    });
  }

  if (input.stale.length > 0) {
    items.push({
      kind: "STALE",
      ...stalePriority(locale, input.stale),
      href: "/merchant",
      urgency: "NORMAL",
    });
  }

  return items
    .sort((a, b) => URGENCY_WEIGHT[b.urgency] - URGENCY_WEIGHT[a.urgency])
    .slice(0, 6)
    .map((item, index) => ({ rank: index + 1, ...item }));
}

/* ───────────────────────────────── helpers ─────────────────────────────────── */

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

export function formatKrw(amount: number): string {
  return `${amount.toLocaleString("ko-KR")}원`;
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
