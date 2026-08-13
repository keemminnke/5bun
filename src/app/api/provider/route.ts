import { getProviderStatus, getRecentAgentCalls } from "@/lib/agents/provider";
import { handleError, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Which agent provider is live, plus the token/cost log the demo UI renders. */
export async function GET(request: Request): Promise<Response> {
  try {
    const limit = Number(new URL(request.url).searchParams.get("limit") ?? 20);
    return ok({
      status: getProviderStatus(),
      recentCalls: getRecentAgentCalls(Number.isFinite(limit) ? limit : 20),
    });
  } catch (error) {
    return handleError(error);
  }
}
