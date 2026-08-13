import { fail, handleError, ok, readJson } from "@/lib/api";
import {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  receivePurchaseOrder,
  sendPurchaseOrder,
  type PurchaseOrderResult,
} from "@/lib/merchant/purchase-orders";

export const dynamic = "force-dynamic";

const ACTIONS = ["approve", "send", "receive", "cancel"] as const;
type Action = (typeof ACTIONS)[number];

type Body = { merchantUserId?: string; reason?: string };

/**
 * The human gate. Every action here needs an OWNER `merchantUserId`; the library layer
 * re-checks it, so a caller cannot skip the check by hitting the route directly.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; action: string }> },
) {
  try {
    const { id, action } = await params;
    if (!ACTIONS.includes(action as Action)) {
      return fail(`지원하지 않는 동작입니다: ${action}`, 400, "UNKNOWN_ACTION");
    }

    const body = await readJson<Body>(request);
    const merchantUserId = body.merchantUserId ?? "";
    const result = runAction(action as Action, id, merchantUserId, body.reason ?? "");

    if (!result.ok) {
      const forbidden = result.error?.startsWith("권한이 없습니다") ?? false;
      return fail(
        result.error ?? "발주 상태를 변경할 수 없습니다.",
        forbidden ? 403 : 409,
        forbidden ? "FORBIDDEN" : "INVALID_TRANSITION",
      );
    }
    return ok({ purchaseOrder: result.purchaseOrder });
  } catch (error) {
    return handleError(error);
  }
}

function runAction(
  action: Action,
  poId: string,
  merchantUserId: string,
  reason: string,
): PurchaseOrderResult {
  switch (action) {
    case "approve":
      return approvePurchaseOrder(poId, merchantUserId);
    case "send":
      return sendPurchaseOrder(poId, merchantUserId);
    case "receive":
      return receivePurchaseOrder(poId, merchantUserId);
    case "cancel":
      return cancelPurchaseOrder(poId, merchantUserId, reason);
  }
}
