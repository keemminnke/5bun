import { fail, handleError, ok, readJson } from "@/lib/api";
import { handleCustomerMessage } from "@/lib/customer/service";
import { DEMO_STORE_ID, getSessionId } from "@/lib/session";
import type { CustomerServiceReply } from "@/lib/types";

export const dynamic = "force-dynamic";

type Body = {
  storeId?: string;
  message?: string;
  conversationId?: string | null;
  holdId?: string | null;
  sessionId?: string;
  customerName?: string | null;
};

export async function POST(request: Request) {
  try {
    const body = await readJson<Body>(request);
    const message = (body.message ?? "").trim();
    if (!message) return fail("메시지를 입력해 주세요.", 400, "EMPTY_MESSAGE");

    const storeId = body.storeId?.trim() || DEMO_STORE_ID;
    const sessionId = body.sessionId?.trim() || (await getSessionId());

    const reply: CustomerServiceReply = await handleCustomerMessage({
      storeId,
      sessionId,
      message,
      conversationId: body.conversationId ?? null,
      holdId: body.holdId ?? null,
      customerName: body.customerName ?? null,
    });

    return ok(reply);
  } catch (error) {
    return handleError(error);
  }
}
