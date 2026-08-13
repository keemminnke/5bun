import { HOLD_STATUSES } from "@/db/schema";
import type { HoldStatus } from "@/db/schema";
import { fail, handleError, ok, readJson } from "@/lib/api";
import { transitionHold, type HoldActor } from "@/lib/holds/service";
import { DEMO_MERCHANT_USER_ID } from "@/lib/session";

export const dynamic = "force-dynamic";

const ACTORS: readonly HoldActor[] = [
  "MERCHANT_USER",
  "MERCHANT_AGENT",
  "CONSUMER_AGENT",
  "CUSTOMER_SERVICE_AGENT",
  "SYSTEM",
];

type TransitionBody = {
  to?: string;
  note?: string | null;
  merchantUserId?: string | null;
  actor?: string;
};

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await readJson<TransitionBody>(request);
    const to = body.to?.trim().toUpperCase() as HoldStatus | undefined;
    if (!to || !HOLD_STATUSES.includes(to)) {
      return fail("변경할 상태(to)가 올바르지 않습니다.", 400, "INVALID_STATUS");
    }

    const requestedActor = body.actor?.trim().toUpperCase() as HoldActor | undefined;
    const actor: HoldActor =
      requestedActor && ACTORS.includes(requestedActor) ? requestedActor : "MERCHANT_USER";
    // Store-side status changes are a human action, so an owner id is always attached.
    const actorUserId =
      body.merchantUserId?.trim() || (actor === "MERCHANT_USER" ? DEMO_MERCHANT_USER_ID : null);

    const result = transitionHold({
      holdId: id,
      to,
      actor,
      actorUserId,
      note: body.note?.trim() || null,
    });

    if (!result.ok) {
      const status = result.hold ? 409 : 404;
      return fail(result.error ?? "예약 상태를 변경할 수 없습니다.", status, "ILLEGAL_TRANSITION");
    }
    return ok({ hold: result.hold });
  } catch (error) {
    return handleError(error);
  }
}
