import { fail, handleError, ok } from "@/lib/api";
import { listCases } from "@/lib/customer/service";
import { DEMO_STORE_ID } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const storeId = url.searchParams.get("storeId")?.trim() || DEMO_STORE_ID;
    const status = url.searchParams.get("status")?.trim() || undefined;
    if (!storeId) return fail("storeId가 필요합니다.", 400, "MISSING_STORE_ID");
    return ok({ cases: listCases(storeId, { status }) });
  } catch (error) {
    return handleError(error);
  }
}
