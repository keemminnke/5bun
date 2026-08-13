import { fail, handleError, ok, readJson } from "@/lib/api";
import { draftPurchaseOrder, listPurchaseOrders } from "@/lib/merchant/purchase-orders";
import { DEMO_STORE_ID } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const storeId = params.get("storeId") ?? DEMO_STORE_ID;
    const status = params.get("status");
    return ok({
      purchaseOrders: listPurchaseOrders(storeId, status ? { status } : {}),
    });
  } catch (error) {
    return handleError(error);
  }
}

type DraftBody = {
  storeId?: string;
  productId?: string;
  recommendationId?: string | null;
  merchantUserId?: string;
  suggestedQuantity?: number;
};

/** Drafting is the only purchase-order action an agent may take on its own. */
export async function POST(request: Request) {
  try {
    const body = await readJson<DraftBody>(request);
    if (!body.productId) return fail("productId가 필요합니다.", 400, "MISSING_PRODUCT_ID");

    const result = draftPurchaseOrder({
      storeId: body.storeId ?? DEMO_STORE_ID,
      productId: body.productId,
      recommendationId: body.recommendationId ?? null,
      merchantUserId: body.merchantUserId,
      suggestedQuantity: body.suggestedQuantity,
    });
    if (!result.ok) return fail(result.error ?? "발주서를 만들 수 없습니다.", 400, "DRAFT_FAILED");
    return ok({ purchaseOrder: result.purchaseOrder });
  } catch (error) {
    return handleError(error);
  }
}
