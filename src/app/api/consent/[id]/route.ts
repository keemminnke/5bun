import { fail, handleError, ok, readJson } from "@/lib/api";
import {
  decideConsent,
  getConsentView,
  revokeConsent,
  type ConsentResult,
} from "@/lib/consent/service";
import type { ConsentField } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTIONS = ["approve", "deny", "revoke"] as const;
type Action = (typeof ACTIONS)[number];

type DecisionBody = {
  action?: string;
  approvedFields?: ConsentField[];
  note?: string | null;
};

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const view = getConsentView(id);
    if (!view) return fail("동의 요청을 찾을 수 없습니다.", 404, "CONSENT_NOT_FOUND");
    return ok({ request: view });
  } catch (error) {
    return handleError(error);
  }
}

/**
 * `POST /api/consent/[id]` — the subject's side of the exchange. The service decides;
 * this handler only maps a refusal onto a status code, so hitting the route directly
 * cannot approve a field that was never requested.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await readJson<DecisionBody>(request);
    const action = body.action?.trim().toLowerCase() as Action | undefined;
    if (!action || !ACTIONS.includes(action)) {
      return fail(
        `지원하지 않는 동작입니다: ${body.action ?? "(없음)"}`,
        400,
        "UNKNOWN_ACTION",
      );
    }

    const result = runAction(action, id, body);
    if (!result.ok) {
      const { status, code } = classify(result);
      return fail(result.error ?? "동의 상태를 변경할 수 없습니다.", status, code);
    }
    return ok({ request: result.request });
  } catch (error) {
    return handleError(error);
  }
}

function runAction(action: Action, id: string, body: DecisionBody): ConsentResult {
  switch (action) {
    case "approve":
      return decideConsent({
        consentRequestId: id,
        approve: true,
        approvedFields: body.approvedFields,
        note: body.note ?? null,
      });
    case "deny":
      return decideConsent({ consentRequestId: id, approve: false, note: body.note ?? null });
    case "revoke":
      return revokeConsent(id);
  }
}

function classify(result: ConsentResult): { status: number; code: string } {
  const error = result.error ?? "";
  if (!result.request) return { status: 404, code: "CONSENT_NOT_FOUND" };
  if (error.includes("요청하지 않은 항목") || error.includes("공유할 수 없는 항목")) {
    return { status: 400, code: "FIELD_NOT_REQUESTED" };
  }
  if (error.includes("선호 공유를 허용하지 않았습니다")) {
    return { status: 403, code: "SHARING_OPT_OUT" };
  }
  return { status: 409, code: "INVALID_CONSENT_STATE" };
}
