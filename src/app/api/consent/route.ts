import { fail, handleError, ok, readJson } from "@/lib/api";
import {
  listConsentRequests,
  listProfiles,
  requestConsent,
  type ConsentResult,
} from "@/lib/consent/service";
import { DEMO_CUSTOMER_NAME, ensureSessionCookie, getSessionId } from "@/lib/session";
import type { ConsentField } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CreateConsentBody = {
  subjectProfileId?: string;
  requesterName?: string;
  purpose?: string;
  requestedFields?: ConsentField[];
  ttlMinutes?: number;
  sessionId?: string;
};

/** `GET /api/consent?sessionId=` — the profile directory plus this session's requests. */
export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sessionId = url.searchParams.get("sessionId")?.trim() || (await getSessionId());
    return ok({ profiles: listProfiles(), requests: listConsentRequests(sessionId) });
  } catch (error) {
    return handleError(error);
  }
}

/**
 * `POST /api/consent` — open a request. The refusal path matters more than the happy one:
 * a profile with sharing switched off is rejected here with 403 and no row is written.
 */
export async function POST(request: Request) {
  try {
    const body = await readJson<CreateConsentBody>(request);
    const sessionId = body.sessionId?.trim() || (await getSessionId());

    const result = requestConsent({
      requesterName: body.requesterName?.trim() || DEMO_CUSTOMER_NAME,
      requesterSessionId: sessionId,
      subjectProfileId: body.subjectProfileId?.trim() ?? "",
      purpose: body.purpose?.trim() ?? "",
      requestedFields: body.requestedFields ?? [],
      ttlMinutes: body.ttlMinutes,
    });

    if (!result.ok) {
      const { status, code } = classify(result);
      return fail(result.error ?? "동의 요청을 만들 수 없습니다.", status, code);
    }

    // The cookie only keeps the browser demo on one session; the request is already
    // stored, so a cookie failure must never surface as a failed consent request.
    try {
      await ensureSessionCookie(sessionId);
    } catch {
      // no request scope (server-to-server call) — nothing to keep
    }

    return ok({ request: result.request });
  } catch (error) {
    return handleError(error);
  }
}

function classify(result: ConsentResult): { status: number; code: string } {
  const error = result.error ?? "";
  if (error.includes("선호 공유를 허용하지 않았습니다")) {
    return { status: 403, code: "SHARING_OPT_OUT" };
  }
  if (error.includes("찾을 수 없습니다")) return { status: 404, code: "PROFILE_NOT_FOUND" };
  return { status: 400, code: "INVALID_REQUEST" };
}
