import {
  clarificationFor,
  mergeIntents,
  parseSearchIntent,
  resolveReplyLocale,
  summariseOffers,
} from "@/lib/agents/consumer";
import { fail, handleError, ok, readJson } from "@/lib/api";
import { getEnv } from "@/lib/env";
import { searchOffers } from "@/lib/search/service";
import { verifyMany } from "@/lib/inventory/verification";
import { ensureSessionCookie, getSessionId } from "@/lib/session";
import { getLocale } from "@/lib/locale";
import { nowIso } from "@/lib/time";
import type { AgentUsage, Locale, Offer, SearchIntent, SearchResponse } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SEARCH_LIMIT = 12;

type SearchBody = {
  query?: string;
  sessionId?: string;
  /** The intent from the previous turn, so a follow-up answer accumulates. */
  previousIntent?: SearchIntent | null;
};

/**
 * POST /api/search — the consumer agent's entry point.
 *
 * The model only parses the sentence and writes the summary. Every offer, price,
 * quantity and probability below is re-read from the database by `searchOffers`
 * after parsing, so a hallucinated field in the parse result cannot reach the UI.
 */
export async function POST(request: Request) {
  try {
    const body = await readJson<SearchBody>(request);
    const query = body.query?.trim() ?? "";
    if (!query) return fail("검색어를 입력해 주세요.", 400, "EMPTY_QUERY");

    const sessionId = body.sessionId?.trim() || (await getSessionId());
    await ensureSessionCookie(sessionId);

    const now = nowIso();
    const preferred = await getLocale();
    const parsed = await parseSearchIntent(query, now);
    // What they typed wins when it is unambiguous; otherwise answer in the language
    // they picked in the header.
    parsed.intent.language = resolveReplyLocale(query, preferred);
    // A follow-up ("Two coworkers…") has to keep the budget and constraints from the
    // turn that came before it, or answering the question would restart the search.
    const intent = body.previousIntent
      ? mergeIntents(body.previousIntent, parsed.intent)
      : parsed.intent;

    // Too vague to search well? Ask one question instead of guessing.
    const clarification = clarificationFor(intent);
    if (clarification) {
      const response: SearchResponse = {
        intent,
        offers: [],
        summary: clarification.question,
        provider: parsed.usage.provider,
        parsedBy: parsed.usage.provider,
        model: parsed.usage.model,
        generatedAt: now,
        totalCandidates: 0,
        degradedNotice: null,
        needsClarification: true,
        clarificationQuestion: clarification.question,
        clarificationOptions: clarification.options,
      };
      return ok(response);
    }

    const found = searchOffers(intent, { now, limit: SEARCH_LIMIT });
    // Ask each shop's agent whether the item is on the shelf *right now*, then re-read
    // the results so what the customer sees is the answer, not the estimate.
    const verifications = verifyMany(
      found.offers.map((offer) => ({ storeId: offer.store.id, productId: offer.product.id })),
      { now },
    );
    const { offers, totalCandidates } = searchOffers(intent, {
      now,
      limit: SEARCH_LIMIT,
      verifications,
    });
    const summarised = await summariseOffers(intent, offers);

    const response: SearchResponse = {
      intent,
      offers,
      summary: summarised.summary,
      provider: summarised.usage.provider,
      parsedBy: parsed.usage.provider,
      model: summarised.usage.model || parsed.usage.model,
      generatedAt: now,
      totalCandidates,
      degradedNotice: buildDegradedNotice(
        offers,
        [parsed.usage, summarised.usage],
        intent.language,
      ),
      needsClarification: false,
      clarificationQuestion: null,
      clarificationOptions: [],
    };
    return ok(response);
  } catch (error) {
    return handleError(error);
  }
}

function buildDegradedNotice(
  offers: Offer[],
  usages: AgentUsage[],
  locale: Locale = "ko",
): string | null {
  const notices: string[] = [];
  // A shop we could not reach live is the thing worth warning about — a healthy shop
  // that answered is not "low confidence", it is a counted shelf.
  const unchecked = offers.filter((offer) => offer.verification?.status !== "VERIFIED");
  if (unchecked.length > 0) {
    notices.push(
      locale === "en"
        ? `${unchecked.length} of these shops could not be checked live just now, so their numbers are the last thing we were told. Reserving before you walk over is the safe move.`
        : locale === "zh"
          ? `其中 ${unchecked.length} 家店铺此刻无法实时查询，显示的是上次收到的数字。建议先预留再前往。`
          : `${unchecked.length}곳은 지금 실시간 확인이 되지 않아, 마지막으로 받은 숫자를 그대로 보여 주고 있습니다. 방문 전 예약으로 확정하는 것을 권장합니다.`,
    );
  }
  // Running the Demo Agent with no key configured is the intended mode, not a failure —
  // only say something went wrong when a *configured* provider actually fell over.
  if (getEnv().hasXai && usages.some((usage) => usage.fellBackToDemo)) {
    notices.push(
      locale === "en"
        ? "Grok did not answer, so the wording fell back to the built-in phrasing. The stock figures are untouched."
        : locale === "zh"
          ? "未能收到 Grok 的回复，已改用内置文案。库存数字保持不变。"
          : "Grok 응답을 받지 못해 기본 문구로 대체했습니다. 재고 수치는 확인된 값 그대로입니다.",
    );
  }
  return notices.length > 0 ? notices.join(" ") : null;
}
