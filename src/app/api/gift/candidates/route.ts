import { parseIntentDeterministic } from "@/lib/agents/consumer";
import { fail, handleError, ok, readJson } from "@/lib/api";
import { getConsentView, signalsToIntent, usableSignals } from "@/lib/consent/service";
import { searchOffers } from "@/lib/search/service";
import { nowIso } from "@/lib/time";
import type { SearchIntent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = { consentRequestId?: string; maxPrice?: number; query?: string };

/**
 * Candidates for a gift, derived from consented preference signals.
 *
 * The consent check lives here rather than in the client: once the subject revokes or the
 * window lapses, this route stops returning anything, so a stale browser tab cannot keep
 * shopping on withdrawn consent.
 */
export async function POST(request: Request) {
  try {
    const body = await readJson<Body>(request);
    const consentRequestId = body.consentRequestId?.trim();
    if (!consentRequestId) {
      return fail("동의 요청 id가 필요합니다.", 400, "INVALID_REQUEST");
    }

    const view = getConsentView(consentRequestId);
    if (!view) return fail("동의 요청을 찾을 수 없습니다.", 404, "CONSENT_NOT_FOUND");

    const signals = usableSignals(consentRequestId);
    if (!signals) {
      return fail(
        view.status === "REVOKED"
          ? "동의가 철회되어 더 이상 사용할 수 없습니다."
          : view.status === "EXPIRED"
            ? "동의 유효 시간이 지나 더 이상 사용할 수 없습니다."
            : "아직 공유 동의를 받지 못했습니다.",
        403,
        "CONSENT_NOT_USABLE",
      );
    }

    const now = nowIso();
    const maxPrice = Number(body.maxPrice) > 0 ? Math.round(Number(body.maxPrice)) : null;
    // Start from whatever the buyer typed, then layer the consented signals on top.
    const base = parseIntentDeterministic(body.query?.trim() || "", now);
    const overlay = signalsToIntent(signals, maxPrice ?? base.maxPrice);
    const overlayGift = overlay.gift ?? base.gift;
    const intent: SearchIntent = {
      ...base,
      ...overlay,
      gift: overlayGift
        ? {
            ...overlayGift,
            // This surface is "a thoughtful gift from Seongsu": local makers only, and
            // no airport souvenirs, whatever else the consented signals happen to say.
            requireTags: [...new Set([...overlayGift.requireTags, "local_made"])],
            excludeTags: [...new Set([...overlayGift.excludeTags, "mass_produced"])],
            localness: "LOCAL_ONLY",
          }
        : null,
      keywords: [...new Set([...base.keywords, ...(overlay.keywords ?? [])])],
    };

    const { offers, totalCandidates } = searchOffers(intent, { now, limit: 6 });

    return ok({ offers, totalCandidates, signals, intent, consent: view });
  } catch (error) {
    return handleError(error);
  }
}
