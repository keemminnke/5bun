import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { agentActions, customerConversations, customerServiceCases } from "@/db/schema";
import type { JsonSchema } from "@/lib/agents/schemas";
import { newId } from "@/lib/ids";
import { isoPlusMinutes, nowIso } from "@/lib/time";
import type { HoldView, InventoryHealthRow, StockoutRisk, SubstituteOffer } from "@/lib/types";
import { cancelHold, extendHold, getHoldView, listHoldsForSession } from "@/lib/holds/service";
import { getStorePolicy, listStorePolicies, evaluateHoldExtension } from "@/lib/customer/policies";
import {
  detectStockoutRisks,
  getInventoryHealth,
  getMorningBriefData,
  getStockoutRisk,
  listOrderQueue,
} from "@/lib/merchant/operations";
import {
  approvePurchaseOrder,
  draftPurchaseOrder,
  receivePurchaseOrder,
  sendPurchaseOrder,
} from "@/lib/merchant/purchase-orders";
import { findSubstitutes } from "@/lib/search/service";

/**
 * The tool surface the merchant / customer-service agents are allowed to call.
 *
 * Two invariants:
 * 1. Every tool is a thin wrapper over the real service function — nothing here
 *    recomputes stock, price or policy.
 * 2. Anything with an effect outside this process (approving, sending, receiving a
 *    purchase order, cancelling a customer's hold) refuses without an explicit
 *    `merchant_user_id`, and the refusal is written to `agent_actions` as BLOCKED so
 *    the audit trail shows what the agent wanted to do.
 */

export type AgentTool = {
  name: string;
  description: string;
  /** JSON schema for the model's function-calling payload. */
  parameters: JsonSchema;
  execute: (args: unknown) => unknown;
};

export type ToolRefusal = { blocked: true; reason: string };

const APPROVAL_REQUIRED_REASON = "점주 승인이 필요합니다.";

/* ──────────────────────────────── schema helpers ──────────────────────────────── */

function params(properties: Record<string, JsonSchema>, required: string[]): JsonSchema {
  return { type: "object", properties, required, additionalProperties: false };
}

const str = (description: string): JsonSchema => ({ type: "string", description });
const int = (description: string): JsonSchema => ({ type: "integer", description });
const bool = (description: string): JsonSchema => ({ type: "boolean", description });

function tool<S extends z.ZodTypeAny>(spec: {
  name: string;
  description: string;
  parameters: JsonSchema;
  args: S;
  run: (args: z.infer<S>) => unknown;
}): AgentTool {
  return {
    name: spec.name,
    description: spec.description,
    parameters: spec.parameters,
    execute: (raw) => {
      const parsed = spec.args.safeParse(raw ?? {});
      if (!parsed.success) {
        return {
          error: "도구 인자가 올바르지 않습니다.",
          issues: parsed.error.issues.map(
            (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
          ),
        };
      }
      return spec.run(parsed.data);
    },
  };
}

/* ─────────────────────────────── approval guard ──────────────────────────────── */

function textField(input: unknown, field: string): string | null {
  if (!input || typeof input !== "object") return null;
  const value = (input as Record<string, unknown>)[field];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function recordBlocked(toolName: string, input: unknown, reason: string): void {
  try {
    db.insert(agentActions)
      .values({
        id: newId("act"),
        caseId: textField(input, "case_id"),
        conversationId: textField(input, "conversation_id"),
        holdId: textField(input, "hold_id"),
        actionType: toolName.toUpperCase(),
        toolName,
        inputJson: JSON.stringify(input ?? {}),
        outputJson: JSON.stringify({ blocked: true, reason }),
        approvalRequired: true,
        approvedBy: null,
        status: "BLOCKED",
        policyIds: null,
        createdAt: nowIso(),
      })
      .run();
  } catch (error) {
    if (process.env.NODE_ENV !== "production") console.error("[tools] audit write failed", error);
  }
}

/** Returns a refusal (and audits it) when the caller did not name a merchant user. */
function requireMerchantUser(toolName: string, input: unknown): ToolRefusal | null {
  if (textField(input, "merchant_user_id")) return null;
  recordBlocked(toolName, input, APPROVAL_REQUIRED_REASON);
  return { blocked: true, reason: APPROVAL_REQUIRED_REASON };
}

/* ──────────────────────────────── result mappers ─────────────────────────────── */

function holdSummary(hold: HoldView) {
  return {
    hold_id: hold.id,
    status: hold.status,
    status_label: hold.statusLabel,
    product_name: hold.product.name,
    size: hold.product.size,
    color: hold.product.color,
    quantity: hold.quantity,
    pickup_code: hold.pickupCode,
    store_name: hold.store.name,
    store_address: hold.store.address,
    store_hours: `${hold.store.openTime}–${hold.store.closeTime}`,
    requested_until: hold.requestedUntil,
    expires_at: hold.expiresAt,
    minutes_left: hold.minutesLeft,
    extension_count: hold.extensionCount,
    is_expired: hold.isExpired,
    customer_note: hold.customerNote,
  };
}

function inventoryRow(row: InventoryHealthRow) {
  return {
    product_id: row.product.id,
    product_name: row.product.name,
    size: row.product.size,
    color: row.product.color,
    price: row.product.price,
    on_hand: row.onHand,
    reserved: row.reserved,
    available: row.available,
    source: row.source,
    observed_at: row.observedAt,
    freshness: row.freshnessLabel,
    confidence: row.confidence.score,
    confidence_bucket: row.confidence.bucket,
    is_stale: row.isStale,
    is_low_stock: row.isLowStock,
    is_out_of_stock: row.isOutOfStock,
    reorder_point: row.reorderPoint,
  };
}

function riskRow(risk: StockoutRisk) {
  return {
    product_id: risk.productId,
    product_name: risk.productName,
    risk_level: risk.riskLevel,
    on_hand: risk.onHand,
    reserved: risk.reserved,
    available: risk.available,
    reorder_point: risk.reorderPoint,
    target_stock: risk.targetStock,
    sales_velocity_per_day: risk.salesVelocityPerDay,
    velocity_window_days: risk.velocityWindowDays,
    days_of_cover: risk.daysOfCover,
    lead_time_days: risk.leadTimeDays,
    supplier_name: risk.supplierName,
    minimum_order_quantity: risk.minimumOrderQuantity,
    suggested_quantity: risk.suggestedQuantity,
    estimated_cost: risk.estimatedCost,
    reason: risk.reason,
  };
}

function substituteRow(offer: SubstituteOffer) {
  return {
    offer_id: offer.offerId,
    product_id: offer.product.id,
    product_name: offer.product.name,
    color: offer.product.color,
    size: offer.product.size,
    price: offer.product.price,
    store_name: offer.store.name,
    walking_minutes: offer.walkingMinutes,
    available_quantity: offer.inventory.availableQuantity,
    p_available: offer.inventory.pAvailable,
    freshness: offer.inventory.freshnessLabel,
    substitute_reason: offer.substituteReason,
    kept_constraints: offer.keptConstraints,
    relaxed_constraints: offer.relaxedConstraints,
  };
}

/* ─────────────────────────────── merchant tools ──────────────────────────────── */

const suggestSubstitutesTool = tool({
  name: "suggest_substitutes",
  description:
    "요청한 상품을 대체할 수 있는 상품을 같은 매장 또는 인근 매장에서 찾는다. 하드 제약(사이즈·성별·예산)은 유지된다.",
  parameters: params(
    {
      product_id: str("대체 대상 상품 id"),
      store_id: str("우선적으로 찾을 매장 id (선택)"),
      limit: int("최대 개수 (기본 3)"),
    },
    ["product_id"],
  ),
  args: z.object({
    product_id: z.string().min(1),
    store_id: z.string().min(1).optional(),
    limit: z.number().int().min(1).max(10).optional(),
  }),
  run: (args) => ({
    substitutes: findSubstitutes({
      productId: args.product_id,
      storeId: args.store_id,
      limit: args.limit ?? 3,
    }).map(substituteRow),
  }),
});

export const MERCHANT_TOOLS: AgentTool[] = [
  tool({
    name: "get_morning_brief",
    description: "오늘 아침 매장 운영 카운터와 우선순위 목록을 가져온다. 문장은 별도로 작성한다.",
    parameters: params({ store_id: str("매장 id") }, ["store_id"]),
    args: z.object({ store_id: z.string().min(1) }),
    run: (args) => getMorningBriefData(args.store_id),
  }),

  tool({
    name: "get_inventory_health",
    description: "매장 재고 상태(실물·예약·판매가능·신선도·부족 여부)를 조회한다.",
    parameters: params(
      {
        store_id: str("매장 id"),
        only_alerts: bool("재고 부족·정보 오래됨·품절 항목만 볼지 여부"),
      },
      ["store_id"],
    ),
    args: z.object({ store_id: z.string().min(1), only_alerts: z.boolean().optional() }),
    run: (args) => {
      const rows = getInventoryHealth(args.store_id);
      const filtered = args.only_alerts
        ? rows.filter((row) => row.isLowStock || row.isStale || row.isOutOfStock)
        : rows;
      return { store_id: args.store_id, count: filtered.length, rows: filtered.map(inventoryRow) };
    },
  }),

  tool({
    name: "list_order_queue",
    description: "오늘 준비해야 할 예약(픽업 대기) 목록을 마감 임박 순으로 조회한다.",
    parameters: params({ store_id: str("매장 id") }, ["store_id"]),
    args: z.object({ store_id: z.string().min(1) }),
    run: (args) => {
      const items = listOrderQueue(args.store_id);
      return { store_id: args.store_id, count: items.length, items };
    },
  }),

  tool({
    name: "get_stockout_risk",
    description:
      "품절 위험을 계산된 수치로 조회한다. product_id를 주면 해당 상품만, 없으면 매장 전체 위험 목록.",
    parameters: params(
      { store_id: str("매장 id"), product_id: str("상품 id (선택)") },
      ["store_id"],
    ),
    args: z.object({ store_id: z.string().min(1), product_id: z.string().min(1).optional() }),
    run: (args) => {
      if (args.product_id) {
        const risk = getStockoutRisk(args.store_id, args.product_id);
        return risk ? { risk: riskRow(risk) } : { risk: null, note: "발주 규칙이 없는 상품입니다." };
      }
      const risks = detectStockoutRisks(args.store_id);
      return { count: risks.length, risks: risks.map(riskRow) };
    },
  }),

  tool({
    name: "draft_purchase_order",
    description:
      "발주 초안(DRAFT)을 만든다. 수량·금액은 서버가 재주문 규칙과 공급처 정보로 계산하며 에이전트는 지정할 수 없다. 초안은 점주 승인 전까지 아무 효력이 없다.",
    parameters: params(
      {
        store_id: str("매장 id"),
        product_id: str("상품 id"),
        recommendation_id: str("연결할 추천 id (선택)"),
        merchant_user_id: str("초안을 요청한 점주 사용자 id (선택)"),
      },
      ["store_id", "product_id"],
    ),
    args: z.object({
      store_id: z.string().min(1),
      product_id: z.string().min(1),
      recommendation_id: z.string().min(1).optional(),
      merchant_user_id: z.string().min(1).optional(),
    }),
    run: (args) =>
      draftPurchaseOrder({
        storeId: args.store_id,
        productId: args.product_id,
        recommendationId: args.recommendation_id ?? null,
        merchantUserId: args.merchant_user_id,
      }),
  }),

  tool({
    name: "approve_purchase_order",
    description: "발주 초안을 승인한다. 점주 사용자 id가 반드시 필요하다.",
    parameters: params(
      { purchase_order_id: str("발주 id"), merchant_user_id: str("승인하는 점주 사용자 id") },
      ["purchase_order_id"],
    ),
    args: z.object({
      purchase_order_id: z.string().min(1),
      merchant_user_id: z.string().min(1).optional(),
    }),
    run: (args) => {
      const refusal = requireMerchantUser("approve_purchase_order", args);
      if (refusal) return refusal;
      return approvePurchaseOrder(args.purchase_order_id, args.merchant_user_id as string);
    },
  }),

  tool({
    name: "simulate_send_purchase_order",
    description: "승인된 발주를 공급처로 전송한다(모의 전송). 점주 사용자 id가 반드시 필요하다.",
    parameters: params(
      { purchase_order_id: str("발주 id"), merchant_user_id: str("전송하는 점주 사용자 id") },
      ["purchase_order_id"],
    ),
    args: z.object({
      purchase_order_id: z.string().min(1),
      merchant_user_id: z.string().min(1).optional(),
    }),
    run: (args) => {
      const refusal = requireMerchantUser("simulate_send_purchase_order", args);
      if (refusal) return refusal;
      return sendPurchaseOrder(args.purchase_order_id, args.merchant_user_id as string);
    },
  }),

  tool({
    name: "simulate_receive_purchase_order",
    description:
      "발주 입고를 처리한다(모의). 실물 재고가 증가하므로 점주 사용자 id 없이는 실행하지 않는다.",
    parameters: params(
      { purchase_order_id: str("발주 id"), merchant_user_id: str("입고 처리하는 점주 사용자 id") },
      ["purchase_order_id"],
    ),
    args: z.object({
      purchase_order_id: z.string().min(1),
      merchant_user_id: z.string().min(1).optional(),
    }),
    run: (args) => {
      const refusal = requireMerchantUser("simulate_receive_purchase_order", args);
      if (refusal) return refusal;
      return receivePurchaseOrder(args.purchase_order_id, args.merchant_user_id as string);
    },
  }),

  suggestSubstitutesTool,
];

/* ───────────────────────────── customer service tools ─────────────────────────── */

export const CUSTOMER_TOOLS: AgentTool[] = [
  tool({
    name: "get_customer_context",
    description: "세션의 예약 이력과 진행 중인 대화를 조회한다. 고객 확인 없이 답하지 않기 위한 근거 수집용.",
    parameters: params(
      { session_id: str("고객 세션 id"), store_id: str("매장 id (선택)") },
      ["session_id"],
    ),
    args: z.object({ session_id: z.string().min(1), store_id: z.string().min(1).optional() }),
    run: (args) => {
      const holds = listHoldsForSession(args.session_id).filter(
        (hold) => !args.store_id || hold.store.id === args.store_id,
      );
      const conversations = db
        .select()
        .from(customerConversations)
        .where(eq(customerConversations.customerSessionId, args.session_id))
        .orderBy(desc(customerConversations.updatedAt))
        .all();
      const active = holds.find((hold) =>
        ["REQUESTED", "PENDING_MERCHANT", "CONFIRMED", "READY"].includes(hold.status),
      );
      return {
        session_id: args.session_id,
        hold_count: holds.length,
        active_hold: active ? holdSummary(active) : null,
        holds: holds.map(holdSummary),
        conversations: conversations.map((conversation) => ({
          conversation_id: conversation.id,
          store_id: conversation.storeId,
          status: conversation.status,
          subject: conversation.subject,
          related_hold_id: conversation.relatedHoldId,
          updated_at: conversation.updatedAt,
        })),
      };
    },
  }),

  tool({
    name: "get_hold_or_order_status",
    description: "예약(픽업 주문)의 현재 상태·픽업 코드·마감 시각을 조회한다.",
    parameters: params(
      { hold_id: str("예약 id"), session_id: str("예약 id를 모를 때 쓸 고객 세션 id") },
      [],
    ),
    args: z.object({
      hold_id: z.string().min(1).optional(),
      session_id: z.string().min(1).optional(),
    }),
    run: (args) => {
      if (args.hold_id) {
        const hold = getHoldView(args.hold_id);
        return hold ? { hold: holdSummary(hold) } : { hold: null, error: "예약을 찾을 수 없습니다." };
      }
      if (!args.session_id) return { hold: null, error: "hold_id 또는 session_id가 필요합니다." };
      const holds = listHoldsForSession(args.session_id);
      return { hold: holds[0] ? holdSummary(holds[0]) : null, hold_count: holds.length };
    },
  }),

  tool({
    name: "get_store_policy",
    description: "매장이 승인한 정책 문구를 그대로 가져온다. 정책은 이 문구 밖에서 만들어 낼 수 없다.",
    parameters: params(
      {
        store_id: str("매장 id"),
        policy_type: str("HOLD_EXTENSION | CANCELLATION | REFUND | PICKUP | HOURS | EXCHANGE"),
      },
      ["store_id"],
    ),
    args: z.object({ store_id: z.string().min(1), policy_type: z.string().min(1).optional() }),
    run: (args) => {
      if (args.policy_type) {
        const policy = getStorePolicy(args.store_id, args.policy_type);
        return policy
          ? {
              policy: {
                id: policy.id,
                policy_type: policy.policyType,
                approved_text: policy.approvedText,
                structured_rules: safeJson(policy.structuredRules),
              },
            }
          : { policy: null, note: "해당 유형의 승인된 정책이 없습니다." };
      }
      return {
        policies: listStorePolicies(args.store_id).map((policy) => ({
          id: policy.id,
          policy_type: policy.policyType,
          approved_text: policy.approvedText,
          structured_rules: safeJson(policy.structuredRules),
        })),
      };
    },
  }),

  tool({
    name: "request_hold_extension",
    description:
      "예약 연장을 요청한다. 허용 여부는 매장 정책 규칙으로 판정하며, 허용될 때만 실제로 연장된다.",
    parameters: params(
      {
        hold_id: str("예약 id"),
        extend_minutes: int("연장할 분 (기본 30)"),
        requested_until: str("연장 후 마감 시각 ISO-8601 (선택)"),
      },
      ["hold_id"],
    ),
    args: z.object({
      hold_id: z.string().min(1),
      extend_minutes: z.number().int().min(1).max(240).optional(),
      requested_until: z.string().min(1).optional(),
    }),
    run: (args) => {
      const hold = getHoldView(args.hold_id);
      if (!hold) return { ok: false, error: "예약을 찾을 수 없습니다." };
      const requestedUntil =
        args.requested_until ?? isoPlusMinutes(args.extend_minutes ?? 30, hold.requestedUntil);
      const decision = evaluateHoldExtension({
        storeId: hold.store.id,
        hold,
        requestedUntil,
      });
      if (!decision.allowed) {
        return {
          ok: false,
          allowed: false,
          policy_id: decision.policyId,
          approved_text: decision.approvedText,
          reason: decision.reason,
        };
      }
      const result = extendHold({
        holdId: hold.id,
        requestedUntil,
        actor: "CUSTOMER_SERVICE_AGENT",
        note: "고객 요청에 따른 자동 연장 (정책 자동 승인)",
      });
      return {
        ok: result.ok,
        allowed: true,
        policy_id: decision.policyId,
        approved_text: decision.approvedText,
        reason: result.reason,
        hold: result.hold ? holdSummary(result.hold) : null,
      };
    },
  }),

  tool({
    name: "cancel_hold",
    description: "예약을 취소한다. 고객 재고를 풀어 주는 실제 변경이므로 점주 사용자 id가 반드시 필요하다.",
    parameters: params(
      {
        hold_id: str("예약 id"),
        reason: str("취소 사유"),
        merchant_user_id: str("취소를 승인한 점주 사용자 id"),
      },
      ["hold_id", "reason"],
    ),
    args: z.object({
      hold_id: z.string().min(1),
      reason: z.string().min(1),
      merchant_user_id: z.string().min(1).optional(),
    }),
    run: (args) => {
      const refusal = requireMerchantUser("cancel_hold", args);
      if (refusal) return refusal;
      const result = cancelHold({
        holdId: args.hold_id,
        reason: args.reason,
        actor: "MERCHANT_USER",
      });
      return {
        ok: result.ok,
        reason: result.reason,
        hold: result.hold ? holdSummary(result.hold) : null,
      };
    },
  }),

  tool({
    name: "create_customer_service_case",
    description: "고객 문의를 케이스로 기록한다. 자동 처리할 수 없는 요청을 남겨 두는 용도.",
    parameters: params(
      {
        conversation_id: str("대화 id"),
        store_id: str("매장 id (생략 시 대화의 매장)"),
        category: str(
          "PRE_PURCHASE | HOLD_STATUS | PICKUP | EXTENSION | CANCELLATION | REFUND | COMPLAINT | POLICY | OTHER",
        ),
        summary: str("한국어 한 줄 요약"),
        priority: str("LOW | NORMAL | HIGH | URGENT"),
        handoff_reason: str("사람에게 넘겨야 하는 이유 (선택)"),
      },
      ["conversation_id", "category", "summary"],
    ),
    args: z.object({
      conversation_id: z.string().min(1),
      store_id: z.string().min(1).optional(),
      category: z.enum([
        "PRE_PURCHASE",
        "HOLD_STATUS",
        "PICKUP",
        "EXTENSION",
        "CANCELLATION",
        "REFUND",
        "COMPLAINT",
        "POLICY",
        "OTHER",
      ]),
      summary: z.string().min(1),
      priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).optional(),
      handoff_reason: z.string().min(1).optional(),
    }),
    run: (args) => {
      const conversation = db
        .select()
        .from(customerConversations)
        .where(eq(customerConversations.id, args.conversation_id))
        .get();
      if (!conversation) return { error: "대화를 찾을 수 없습니다." };

      const id = newId("case");
      const createdAt = nowIso();
      const resolutionStatus = args.handoff_reason ? "NEEDS_HUMAN" : "OPEN";
      db.insert(customerServiceCases)
        .values({
          id,
          conversationId: conversation.id,
          storeId: args.store_id ?? conversation.storeId,
          category: args.category,
          priority: args.priority ?? "NORMAL",
          resolutionStatus,
          assignedTo: null,
          summary: args.summary,
          handoffReason: args.handoff_reason ?? null,
          firstResponseSeconds: null,
          createdAt,
          resolvedAt: null,
        })
        .run();
      return {
        case_id: id,
        conversation_id: conversation.id,
        resolution_status: resolutionStatus,
        created_at: createdAt,
      };
    },
  }),

  tool({
    name: "handoff_to_merchant",
    description:
      "자동으로 처리하면 안 되는 요청을 점주에게 넘긴다. 대화 상태를 NEEDS_HUMAN으로 바꾸고 감사 로그를 남긴다.",
    parameters: params(
      {
        conversation_id: str("대화 id"),
        reason: str("넘기는 이유 (한국어)"),
        case_id: str("연결된 케이스 id (선택)"),
      },
      ["conversation_id", "reason"],
    ),
    args: z.object({
      conversation_id: z.string().min(1),
      reason: z.string().min(1),
      case_id: z.string().min(1).optional(),
    }),
    run: (args) => {
      const conversation = db
        .select()
        .from(customerConversations)
        .where(eq(customerConversations.id, args.conversation_id))
        .get();
      if (!conversation) return { error: "대화를 찾을 수 없습니다." };

      const now = nowIso();
      db.update(customerConversations)
        .set({ status: "NEEDS_HUMAN", updatedAt: now })
        .where(eq(customerConversations.id, conversation.id))
        .run();
      if (args.case_id) {
        db.update(customerServiceCases)
          .set({ resolutionStatus: "NEEDS_HUMAN", handoffReason: args.reason })
          .where(eq(customerServiceCases.id, args.case_id))
          .run();
      }
      db.insert(agentActions)
        .values({
          id: newId("act"),
          caseId: args.case_id ?? null,
          conversationId: conversation.id,
          holdId: conversation.relatedHoldId,
          actionType: "HANDOFF_TO_MERCHANT",
          toolName: "handoff_to_merchant",
          inputJson: JSON.stringify(args),
          outputJson: JSON.stringify({ status: "NEEDS_HUMAN" }),
          approvalRequired: true,
          approvedBy: null,
          status: "EXECUTED",
          policyIds: null,
          createdAt: now,
        })
        .run();
      return {
        ok: true,
        conversation_id: conversation.id,
        case_id: args.case_id ?? null,
        status: "NEEDS_HUMAN",
        reason: args.reason,
      };
    },
  }),

  suggestSubstitutesTool,
];

/* ──────────────────────────────── registry / exec ────────────────────────────── */

export const ALL_TOOLS: AgentTool[] = [
  ...MERCHANT_TOOLS,
  ...CUSTOMER_TOOLS.filter(
    (customerTool) => !MERCHANT_TOOLS.some((merchantTool) => merchantTool.name === customerTool.name),
  ),
];

const TOOL_REGISTRY = new Map(ALL_TOOLS.map((entry) => [entry.name, entry]));

export function getTool(name: string): AgentTool | null {
  return TOOL_REGISTRY.get(name) ?? null;
}

/** Validates `args` with the tool's Zod schema, then runs it. Never throws. */
export function executeTool(name: string, args: unknown): unknown {
  const entry = TOOL_REGISTRY.get(name);
  if (!entry) return { error: `알 수 없는 도구입니다: ${name}` };
  try {
    return entry.execute(args);
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "도구 실행 중 오류가 발생했습니다.",
    };
  }
}

/** Shape the registry into the OpenAI/xAI function-calling payload. */
export function toModelTools(tools: AgentTool[]): Array<{
  type: "function";
  function: { name: string; description: string; parameters: JsonSchema };
}> {
  return tools.map((entry) => ({
    type: "function" as const,
    function: {
      name: entry.name,
      description: entry.description,
      parameters: entry.parameters,
    },
  }));
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}
