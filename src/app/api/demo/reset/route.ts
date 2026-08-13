import { seed } from "@/db/seed";
import { handleError, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/**
 * Rebuild the demo world. Every `observed_at` is re-anchored to now, so the hero card
 * says "3분 전 POS 확인" again — run this right before recording.
 */
export async function POST() {
  try {
    const result = await seed();
    return ok(result);
  } catch (error) {
    return handleError(error);
  }
}
