import { fail, handleError, ok, readJson } from "@/lib/api";
import {
  computeRequestedUntil,
  holdIdempotencyKey,
  getHoldView,
  listHoldsForSession,
  listHoldsForStore,
  requestHold,
} from "@/lib/holds/service";
import { uuid } from "@/lib/ids";
import { DEMO_CUSTOMER_NAME, ensureSessionCookie, getSessionId } from "@/lib/session";
import { nowIso } from "@/lib/time";
import { normaliseLocale } from "@/lib/i18n";
import type { HoldRequestMessage } from "@/lib/types";
import type { HoldStatus } from "@/db/schema";

export const dynamic = "force-dynamic";

type CreateHoldBody = {
  storeId?: string;
  productId?: string;
  quantity?: number;
  sessionId?: string;
  requestedUntil?: string | null;
  neededBy?: string | null;
  idempotencyKey?: string;
  inventoryObservedAt?: string | null;
  customerName?: string | null;
  customerNote?: string | null;
  /** The budget from the original search, so a rejection suggests nothing dearer. */
  maxPrice?: number | null;
  /** The language the shop agent should write its decision sentence in. */
  language?: string | null;
};

export async function POST(request: Request) {
  try {
    const body = await readJson<CreateHoldBody>(request);
    const storeId = body.storeId?.trim();
    const productId = body.productId?.trim();
    if (!storeId || !productId) {
      return fail("storeId와 productId는 필수입니다.", 400, "INVALID_REQUEST");
    }

    const now = nowIso();
    const sessionId = body.sessionId?.trim() || (await getSessionId());
    const quantity = Math.max(1, Math.round(Number(body.quantity) || 1));
    // The deadline is server-computed: never longer than the store's closing time.
    const requestedUntil = computeRequestedUntil(
      storeId,
      body.requestedUntil ?? body.neededBy ?? null,
      now,
    );
    // A missing key would let a double-clicked button book twice — derive a stable one.
    const idempotencyKey =
      body.idempotencyKey?.trim() ||
      holdIdempotencyKey({ sessionId, storeId, productId, requestedUntil });

    const message: HoldRequestMessage = {
      request_id: uuid(),
      type: "HOLD_REQUEST",
      store_id: storeId,
      product_id: productId,
      quantity,
      requested_until: requestedUntil,
      inventory_observed_at: body.inventoryObservedAt ?? null,
      session_id: sessionId,
      customer_name: body.customerName?.trim() || DEMO_CUSTOMER_NAME,
      customer_note: body.customerNote?.trim() || null,
      max_price: Number(body.maxPrice) > 0 ? Math.round(Number(body.maxPrice)) : null,
      // The decision sentence is written for whoever asked, not for the console.
      language: normaliseLocale(body.language ?? undefined),
    };

    const response = requestHold(message, { idempotencyKey, now });
    const hold = response.hold_id ? getHoldView(response.hold_id, { now }) : null;
    // The cookie only keeps the browser demo on one session; the hold is already
    // committed, so a cookie failure must never surface as a failed reservation.
    try {
      await ensureSessionCookie(sessionId);
    } catch {
      // no request scope (server-to-server call) — nothing to keep
    }

    return ok({ response, hold, request: message });
  } catch (error) {
    return handleError(error);
  }
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const storeId = url.searchParams.get("storeId")?.trim();
    if (storeId) {
      const statuses = (url.searchParams.get("status") ?? "")
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean) as HoldStatus[];
      return ok({ holds: listHoldsForStore(storeId, { statuses }) });
    }
    const sessionId = url.searchParams.get("sessionId")?.trim() || (await getSessionId());
    return ok({ holds: listHoldsForSession(sessionId) });
  } catch (error) {
    return handleError(error);
  }
}
