import { handleError, ok, readJson } from "@/lib/api";
import { listRecommendations, refreshRecommendations } from "@/lib/merchant/operations";
import { DEMO_STORE_ID } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * GET also refreshes: `refreshRecommendations` is idempotent per product and Seoul day,
 * so opening the dashboard can never produce duplicates — and never shows an empty list
 * just because nobody pressed a button first.
 */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const storeId = params.get("storeId") ?? DEMO_STORE_ID;
    const status = params.get("status") ?? "OPEN";
    refreshRecommendations(storeId);
    const recommendations = listRecommendations(
      storeId,
      status === "ALL" ? {} : { status },
    );
    return ok({ recommendations });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJson<{ storeId?: string }>(request);
    const storeId = body.storeId ?? DEMO_STORE_ID;
    const created = refreshRecommendations(storeId);
    return ok({
      recommendations: listRecommendations(storeId, { status: "OPEN" }),
      refreshed: created.length,
    });
  } catch (error) {
    return handleError(error);
  }
}
