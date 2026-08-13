import { fail, handleError, ok } from "@/lib/api";
import { getHoldView } from "@/lib/holds/service";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const hold = getHoldView(id);
    if (!hold) return fail("예약을 찾을 수 없습니다.", 404, "HOLD_NOT_FOUND");
    return ok({ hold });
  } catch (error) {
    return handleError(error);
  }
}
