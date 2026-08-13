import { buildInquiryDialogue, queryAvailability } from "@/lib/agents/shop-dialogue";
import { fail, handleError, ok, readJson } from "@/lib/api";
import { uuid } from "@/lib/ids";
import { getSessionId } from "@/lib/session";
import { nowIso } from "@/lib/time";
import type { AvailabilityQueryMessage } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AvailabilityBody = {
  storeId?: string;
  productId?: string;
  quantity?: number;
  neededBy?: string | null;
  sessionId?: string;
  /** Answer in the language the customer wrote in. The merchant console stays Korean. */
  language?: "ko" | "en";
};

/**
 * POST /api/agent/availability — the consumer agent asking the shop agent for stock
 * before it tries to reserve anything (시나리오 2, turns 1–2).
 *
 * Nothing here is written: quantities, the hold policy and the auto-approval decision
 * are read from the database by `queryAvailability`, and the two returned turns are
 * that same response phrased for the customer.
 */
export async function POST(request: Request) {
  try {
    const body = await readJson<AvailabilityBody>(request);
    const storeId = body.storeId?.trim();
    const productId = body.productId?.trim();
    if (!storeId || !productId) {
      return fail("storeId와 productId는 필수입니다.", 400, "INVALID_REQUEST");
    }

    const now = nowIso();
    const sessionId = body.sessionId?.trim() || (await getSessionId());
    const language = body.language === "en" ? "en" : "ko";

    const query: AvailabilityQueryMessage = {
      request_id: uuid(),
      type: "AVAILABILITY_QUERY",
      store_id: storeId,
      product_id: productId,
      quantity: Math.max(1, Math.round(Number(body.quantity) || 1)),
      needed_by: parseIso(body.neededBy),
      session_id: sessionId,
    };

    const response = queryAvailability(query, { now });
    const dialogue = buildInquiryDialogue({ query, response, language });

    return ok({ query, response, dialogue });
  } catch (error) {
    return handleError(error);
  }
}

/** An unparseable deadline is dropped rather than guessed at. */
function parseIso(value?: string | null): string | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
