import { and, eq } from "drizzle-orm";
import { db, inWriteTransaction } from "@/db";
import {
  agentRecommendations,
  merchantUsers,
  products,
  purchaseOrderEvents,
  purchaseOrderItems,
  purchaseOrders,
  stores,
  suppliers,
  type MerchantUser,
  type PurchaseOrder,
  type PurchaseOrderStatus,
} from "@/db/schema";
import { newId } from "@/lib/ids";
import { applyMovement } from "@/lib/inventory/availability";
import { buildReorderEvidence, getStockoutRisk } from "@/lib/merchant/operations";
import { nowIso, seoulDateKey } from "@/lib/time";
import type { PurchaseOrderView, ReorderEvidence, StockoutRisk } from "@/lib/types";

/**
 * Purchase orders — the one place where an agent proposal turns into money and stock.
 *
 * Two rules hold this module together:
 * 1. The agent may only ever produce a DRAFT. Every state change after that needs an
 *    OWNER of the store's merchant, and leaves a `purchase_order_events` row behind.
 * 2. Every quantity and every won of `total_cost` is arithmetic done here from
 *    `reorder_rules` + `suppliers` + `products.unit_cost`. A model never supplies one;
 *    it may only read `evidence.formula` aloud.
 */

export type PurchaseOrderResult = {
  ok: boolean;
  purchaseOrder: PurchaseOrderView | null;
  error?: string;
};

type Action = "approve" | "send" | "receive" | "cancel";

/** Legal transitions. Anything else is refused with a Korean message. */
const ALLOWED_FROM: Record<Action, PurchaseOrderStatus[]> = {
  approve: ["DRAFT"],
  send: ["APPROVED"],
  receive: ["SENT"],
  cancel: ["DRAFT", "APPROVED"],
};

const ACTION_TARGET: Record<Action, PurchaseOrderStatus> = {
  approve: "APPROVED",
  send: "SENT",
  receive: "RECEIVED",
  cancel: "CANCELLED",
};

const ACTION_LABELS: Record<Action, string> = {
  approve: "승인",
  send: "발송",
  receive: "입고 처리",
  cancel: "취소",
};

const STATUS_LABELS: Record<PurchaseOrderStatus, string> = {
  DRAFT: "승인 대기",
  APPROVED: "승인 완료",
  SENT: "발송됨",
  RECEIVED: "입고 완료",
  CANCELLED: "취소됨",
};

/* ──────────────────────────────────── draft ────────────────────────────────── */

export function draftPurchaseOrder(input: {
  storeId: string;
  productId: string;
  merchantUserId?: string;
  suggestedQuantity?: number;
  recommendationId?: string | null;
  now?: string;
}): PurchaseOrderResult {
  const now = input.now ?? nowIso();
  const risk = getStockoutRisk(input.storeId, input.productId, { now });
  if (!risk) {
    return {
      ok: false,
      purchaseOrder: null,
      error: "이 상품에는 재주문 규칙(reorder rule)이 없어 발주서를 만들 수 없습니다.",
    };
  }

  const quantity = resolveQuantity(input.suggestedQuantity, risk);
  const evidence = buildReorderEvidence(risk, { quantity, computedAt: now });
  // Idempotent per (store, product, recommendation) — or per Seoul day when the draft
  // is not tied to a recommendation. Two clicks must never become two purchase orders.
  const idempotencyKey = `po_${input.storeId}_${input.productId}_${input.recommendationId ?? seoulDateKey(now)}`;

  return inWriteTransaction(() => {
    const existing = db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.idempotencyKey, idempotencyKey))
      .get();
    if (existing) return { ok: true, purchaseOrder: buildView(existing) };

    const recommendationId =
      input.recommendationId ?? findOpenReorderRecommendation(input.storeId, input.productId);

    const poId = newId("po");
    db.insert(purchaseOrders)
      .values({
        id: poId,
        storeId: input.storeId,
        supplierId: risk.supplierId,
        status: "DRAFT",
        suggestedReason: risk.reason,
        evidenceJson: JSON.stringify(evidence),
        // The proposal is always the agent's: it computed the quantity and the evidence.
        // Who clicked "초안 만들기" is recorded on the DRAFT audit event instead, and who
        // took responsibility for the spend is `approvedBy`.
        proposedBy: "MERCHANT_AGENT",
        approvedBy: null,
        totalCost: evidence.estimatedCost,
        recommendationId,
        idempotencyKey,
        transportMode: "SIMULATED",
        createdAt: now,
      })
      .run();

    db.insert(purchaseOrderItems)
      .values({
        id: newId("poi"),
        purchaseOrderId: poId,
        productId: input.productId,
        quantity,
        unitCost: risk.unitCost,
      })
      .run();

    db.insert(purchaseOrderEvents)
      .values({
        id: newId("poe"),
        purchaseOrderId: poId,
        actor: input.merchantUserId ? "MERCHANT_USER" : "MERCHANT_AGENT",
        actorUserId: input.merchantUserId ?? null,
        fromStatus: null,
        toStatus: "DRAFT",
        note: `발주 초안 생성 — ${evidence.formula}`,
        createdAt: now,
      })
      .run();

    if (recommendationId) {
      db.update(agentRecommendations)
        .set({ status: "ACCEPTED" })
        .where(
          and(
            eq(agentRecommendations.id, recommendationId),
            eq(agentRecommendations.status, "OPEN"),
          ),
        )
        .run();
    }

    const view = buildView(db.select().from(purchaseOrders).where(eq(purchaseOrders.id, poId)).get()!);
    return { ok: true, purchaseOrder: view };
  });
}

/** A merchant may ask for more than the rule suggests, but never below the supplier MOQ. */
function resolveQuantity(requested: number | undefined, risk: StockoutRisk): number {
  if (requested === undefined || !Number.isFinite(requested)) return risk.suggestedQuantity;
  return Math.max(1, risk.minimumOrderQuantity, Math.floor(requested));
}

function findOpenReorderRecommendation(storeId: string, productId: string): string | null {
  const row = db
    .select({ id: agentRecommendations.id })
    .from(agentRecommendations)
    .where(
      and(
        eq(agentRecommendations.storeId, storeId),
        eq(agentRecommendations.productId, productId),
        eq(agentRecommendations.type, "REORDER"),
        eq(agentRecommendations.status, "OPEN"),
      ),
    )
    .get();
  return row?.id ?? null;
}

/* ───────────────────────────────── transitions ─────────────────────────────── */

export function approvePurchaseOrder(poId: string, merchantUserId: string): PurchaseOrderResult {
  return runTransition(poId, merchantUserId, "approve");
}

/** Supplier transmission is simulated end to end; the event row says so. */
export function sendPurchaseOrder(poId: string, merchantUserId: string): PurchaseOrderResult {
  return runTransition(poId, merchantUserId, "send");
}

/** The only function in this module that creates physical stock. */
export function receivePurchaseOrder(poId: string, merchantUserId: string): PurchaseOrderResult {
  return runTransition(poId, merchantUserId, "receive");
}

export function cancelPurchaseOrder(
  poId: string,
  merchantUserId: string,
  reason: string,
): PurchaseOrderResult {
  return runTransition(poId, merchantUserId, "cancel", reason);
}

function runTransition(
  poId: string,
  merchantUserId: string,
  action: Action,
  reason?: string,
): PurchaseOrderResult {
  return inWriteTransaction(() => {
    const po = db.select().from(purchaseOrders).where(eq(purchaseOrders.id, poId)).get();
    if (!po) return { ok: false, purchaseOrder: null, error: "발주서를 찾을 수 없습니다." };

    const permission = requireOwner(po.storeId, merchantUserId, action);
    if (!permission.ok) {
      return { ok: false, purchaseOrder: buildView(po), error: permission.error };
    }

    if (!ALLOWED_FROM[action].includes(po.status)) {
      return {
        ok: false,
        purchaseOrder: buildView(po),
        error: `현재 상태가 '${STATUS_LABELS[po.status]}'이라 ${ACTION_LABELS[action]}할 수 없습니다.`,
      };
    }

    const now = nowIso();
    const to = ACTION_TARGET[action];
    const user = permission.user;
    let note = `${ACTION_LABELS[action]} — ${user.name}`;

    if (action === "approve") {
      db.update(purchaseOrders)
        .set({ status: to, approvedBy: user.id, approvedAt: now })
        .where(eq(purchaseOrders.id, poId))
        .run();
    } else if (action === "send") {
      const supplier = db.select().from(suppliers).where(eq(suppliers.id, po.supplierId)).get();
      db.update(purchaseOrders)
        .set({ status: to, sentAt: now })
        .where(eq(purchaseOrders.id, poId))
        .run();
      note = `공급사 발송 (시뮬레이션) — ${supplier?.name ?? po.supplierId} · ${supplier?.contactStub ?? "연락처 미등록"}`;
    } else if (action === "receive") {
      const items = db
        .select()
        .from(purchaseOrderItems)
        .where(eq(purchaseOrderItems.purchaseOrderId, poId))
        .all();
      const received: string[] = [];
      for (const item of items) {
        const { onHand } = applyMovement({
          storeId: po.storeId,
          productId: item.productId,
          type: "RECEIVING",
          quantityDelta: item.quantity,
          source: "PURCHASE_ORDER",
          snapshotSource: "AGENT_RECEIVING",
          referenceId: poId,
          note: `발주 입고 (${poId})`,
          occurredAt: now,
        });
        received.push(`${item.productId} +${item.quantity} → ${onHand}개`);
      }
      db.update(purchaseOrders)
        .set({ status: to, receivedAt: now })
        .where(eq(purchaseOrders.id, poId))
        .run();
      if (po.recommendationId) {
        db.update(agentRecommendations)
          .set({ status: "RESOLVED", resolvedAt: now })
          .where(eq(agentRecommendations.id, po.recommendationId))
          .run();
      }
      note = `입고 완료 — ${received.join(", ")}`;
    } else {
      db.update(purchaseOrders)
        .set({ status: to, cancelledAt: now })
        .where(eq(purchaseOrders.id, poId))
        .run();
      note = `발주 취소 — ${reason?.trim() || "사유 미기재"}`;
    }

    db.insert(purchaseOrderEvents)
      .values({
        id: newId("poe"),
        purchaseOrderId: poId,
        actor: "MERCHANT_USER",
        actorUserId: user.id,
        fromStatus: po.status,
        toStatus: to,
        note,
        createdAt: now,
      })
      .run();

    const updated = db.select().from(purchaseOrders).where(eq(purchaseOrders.id, poId)).get();
    return { ok: true, purchaseOrder: updated ? buildView(updated) : null };
  });
}

/**
 * Human approval gate: only an OWNER of the merchant that owns this store may move a
 * purchase order. A STAFF account (or an agent with no user at all) is refused.
 */
function requireOwner(
  storeId: string,
  merchantUserId: string,
  action: Action,
): { ok: true; user: MerchantUser } | { ok: false; error: string } {
  const label = ACTION_LABELS[action];
  if (!merchantUserId) {
    return { ok: false, error: `권한이 없습니다. 발주 ${label}에는 점주 승인이 필요합니다.` };
  }
  const user = db
    .select()
    .from(merchantUsers)
    .where(eq(merchantUsers.id, merchantUserId))
    .get();
  if (!user) {
    return { ok: false, error: "권한이 없습니다. 등록되지 않은 사용자 계정입니다." };
  }
  if (user.role !== "OWNER") {
    return {
      ok: false,
      error: `권한이 없습니다. ${user.name} 계정은 직원 권한이라 발주 ${label}을(를) 할 수 없습니다. 점주 승인이 필요합니다.`,
    };
  }
  const store = db.select().from(stores).where(eq(stores.id, storeId)).get();
  if (!store || store.merchantId !== user.merchantId) {
    return { ok: false, error: "권한이 없습니다. 이 매장을 담당하는 점주 계정이 아닙니다." };
  }
  return { ok: true, user };
}

/* ────────────────────────────────── read side ──────────────────────────────── */

export function getPurchaseOrderView(poId: string): PurchaseOrderView | null {
  const po = db.select().from(purchaseOrders).where(eq(purchaseOrders.id, poId)).get();
  return po ? buildView(po) : null;
}

export function listPurchaseOrders(
  storeId: string,
  opts: { status?: string } = {},
): PurchaseOrderView[] {
  const rows = db
    .select()
    .from(purchaseOrders)
    .where(
      opts.status
        ? and(
            eq(purchaseOrders.storeId, storeId),
            eq(purchaseOrders.status, opts.status as PurchaseOrderStatus),
          )
        : eq(purchaseOrders.storeId, storeId),
    )
    .all();
  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
  return rows.map(buildView);
}

export function purchaseOrderStatusLabel(status: PurchaseOrderStatus): string {
  return STATUS_LABELS[status];
}

function buildView(po: PurchaseOrder): PurchaseOrderView {
  const supplier = db.select().from(suppliers).where(eq(suppliers.id, po.supplierId)).get();
  const itemRows = db
    .select({ item: purchaseOrderItems, product: products })
    .from(purchaseOrderItems)
    .innerJoin(products, eq(purchaseOrderItems.productId, products.id))
    .where(eq(purchaseOrderItems.purchaseOrderId, po.id))
    .all();
  const eventRows = db
    .select()
    .from(purchaseOrderEvents)
    .where(eq(purchaseOrderEvents.purchaseOrderId, po.id))
    .all();
  eventRows.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));

  return {
    id: po.id,
    storeId: po.storeId,
    status: po.status,
    supplierName: supplier?.name ?? po.supplierId,
    supplierId: po.supplierId,
    leadTimeDays: supplier?.leadTimeDays ?? 0,
    suggestedReason: po.suggestedReason,
    evidence: parseEvidence(po.evidenceJson),
    proposedBy: po.proposedBy,
    approvedBy: po.approvedBy,
    totalCost: po.totalCost,
    transportMode: po.transportMode,
    createdAt: po.createdAt,
    approvedAt: po.approvedAt,
    sentAt: po.sentAt,
    receivedAt: po.receivedAt,
    items: itemRows.map(({ item, product }) => ({
      id: item.id,
      productId: item.productId,
      productName: product.name,
      size: product.size,
      color: product.color,
      quantity: item.quantity,
      unitCost: item.unitCost,
      lineTotal: item.unitCost * item.quantity,
    })),
    events: eventRows.map((event) => ({
      id: event.id,
      actor: event.actor,
      actorUserId: event.actorUserId,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      note: event.note,
      createdAt: event.createdAt,
    })),
  };
}

function parseEvidence(raw: string): ReorderEvidence | null {
  try {
    const parsed = JSON.parse(raw) as ReorderEvidence;
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}
