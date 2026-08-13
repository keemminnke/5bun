import { fail, handleError, ok, readJson } from "@/lib/api";
import { setOnHandQuantity } from "@/lib/inventory/availability";
import { getInventoryHealth } from "@/lib/merchant/operations";
import { DEMO_STORE_ID } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const storeId = new URL(request.url).searchParams.get("storeId") ?? DEMO_STORE_ID;
    return ok({ rows: getInventoryHealth(storeId) });
  } catch (error) {
    return handleError(error);
  }
}

type UpdateBody = {
  storeId?: string;
  productId?: string;
  quantity?: number;
  note?: string;
};

/** Manual stock correction by a store user — the "지금 몇 개 있어요" button. */
export async function POST(request: Request) {
  try {
    const body = await readJson<UpdateBody>(request);
    const storeId = body.storeId ?? DEMO_STORE_ID;
    const productId = body.productId;
    const quantity = Number(body.quantity);
    if (!productId) return fail("productId가 필요합니다.", 400, "MISSING_PRODUCT_ID");
    if (!Number.isInteger(quantity) || quantity < 0) {
      return fail("수량은 0 이상의 정수여야 합니다.", 400, "INVALID_QUANTITY");
    }

    setOnHandQuantity(storeId, productId, quantity, body.note?.trim() || "점주 직접 확인");
    const row = getInventoryHealth(storeId).find((item) => item.product.id === productId);
    if (!row) return fail("해당 매장에서 상품을 찾을 수 없습니다.", 404, "NOT_FOUND");
    return ok({ row });
  } catch (error) {
    return handleError(error);
  }
}
