import { composeMorningBrief } from "@/lib/agents/merchant";
import { handleError, ok } from "@/lib/api";
import { getMorningBriefData } from "@/lib/merchant/operations";
import { getLocale } from "@/lib/locale";
import { DEMO_STORE_ID } from "@/lib/session";
import type { MorningBrief } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Every counter and priority is computed by `getMorningBriefData`; the agent only gets
 * to write the two sentences on top of them.
 */
export async function GET(request: Request) {
  try {
    const storeId = new URL(request.url).searchParams.get("storeId") ?? DEMO_STORE_ID;
    const locale = await getLocale();
    const data = getMorningBriefData(storeId, { locale });
    const { headline, narrative, usage } = await composeMorningBrief(data, locale);
    const brief: MorningBrief = { ...data, headline, narrative, provider: usage.provider };
    return ok({ brief });
  } catch (error) {
    return handleError(error);
  }
}
