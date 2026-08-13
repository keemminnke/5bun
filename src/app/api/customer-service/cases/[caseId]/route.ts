import { fail, handleError, ok, readJson } from "@/lib/api";
import { getCaseView, resolveCase } from "@/lib/customer/service";
import { DEMO_MERCHANT_USER_ID } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ caseId: string }> }) {
  try {
    const { caseId } = await params;
    const view = getCaseView(caseId);
    if (!view) return fail("문의 내역을 찾을 수 없습니다.", 404, "CASE_NOT_FOUND");
    return ok({ case: view });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ caseId: string }> }) {
  try {
    const { caseId } = await params;
    const body = await readJson<{ merchantUserId?: string; note?: string }>(request);
    const merchantUserId = body.merchantUserId?.trim() || DEMO_MERCHANT_USER_ID;
    const note = (body.note ?? "").trim();
    if (!note) return fail("처리 내용을 입력해 주세요.", 400, "MISSING_NOTE");

    const view = resolveCase(caseId, merchantUserId, note);
    if (!view) return fail("문의 내역을 찾을 수 없습니다.", 404, "CASE_NOT_FOUND");
    return ok({ case: view });
  } catch (error) {
    return handleError(error);
  }
}
