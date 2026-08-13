import { describe, expect, it } from "vitest";
import { buildBriefHeadline, buildBriefNarrative } from "@/lib/agents/merchant";
import {
  buildReorderEvidence,
  detectStockoutRisks,
  getMorningBriefData,
} from "@/lib/merchant/operations";
import { LOCALES } from "@/lib/types";

/**
 * The merchant console is read by whoever runs the shop. Every sentence the server
 * writes has to arrive in their language — and carry the same numbers in all three.
 *
 * A blunt "contains no Hangul" check would be wrong for most of these strings: a title
 * embeds a product name, a hold detail embeds a customer's name, a case detail quotes
 * the customer's own message. Those are data, and rewriting any of them would misreport
 * what someone actually wrote. So each composed fragment is asserted on its own.
 */

const HANGUL = /[가-힣]/;
const STORE = "store_1";

/** A phrase the narrative can only contain if it was composed in that language. */
const NARRATIVE_MARKER: Record<string, RegExp> = {
  en: /holds|shelves|waiting|enquir|Start with|Nothing needs you/,
  zh: /预留|货架|等待|咨询|建议先看|没有需要/,
};

describe("stockout reasoning", () => {
  it("explains itself in each language, quoting identical numbers", () => {
    const ko = detectStockoutRisks(STORE, { locale: "ko" });
    expect(ko.length).toBeGreaterThan(0);

    for (const locale of LOCALES) {
      const risks = detectStockoutRisks(STORE, { locale });
      expect(risks).toHaveLength(ko.length);

      risks.forEach((risk, i) => {
        // the arithmetic is one calculation, phrased three ways
        expect(risk.onHand).toBe(ko[i].onHand);
        expect(risk.suggestedQuantity).toBe(ko[i].suggestedQuantity);
        expect(risk.daysOfCover).toBe(ko[i].daysOfCover);

        const { formula } = buildReorderEvidence(risk, { locale });
        expect(formula).toContain(String(risk.suggestedQuantity));
        expect(formula).toContain(String(risk.targetStock));

        // reason and formula are pure prose over numbers — no names in either
        if (locale !== "ko") {
          expect(risk.reason).not.toMatch(HANGUL);
          expect(formula).not.toMatch(HANGUL);
        }
      });
    }
  });
});

describe("the morning brief", () => {
  it("writes its headline, narrative and priorities in the reader's language", () => {
    const counters = getMorningBriefData(STORE, { locale: "ko" }).counters;

    for (const locale of LOCALES) {
      const data = getMorningBriefData(STORE, { locale });
      // the same morning, counted once — only the wording moves
      expect(data.counters).toEqual(counters);

      const headline = buildBriefHeadline(data, locale);
      const narrative = buildBriefNarrative(data, locale);
      expect(headline).toBeTruthy();
      expect(narrative).toBeTruthy();
      if (locale === "ko") continue;

      const purchase = data.priorities.find((p) => p.kind === "PURCHASE_ORDER");
      if (purchase) {
        expect(purchase.title).not.toMatch(HANGUL);
        expect(purchase.detail).not.toMatch(HANGUL);
      }
      const lowStock = data.priorities.find((p) => p.kind === "LOW_STOCK");
      if (lowStock) expect(lowStock.detail).not.toMatch(HANGUL);
      const stale = data.priorities.find((p) => p.kind === "STALE");
      if (stale) expect(stale.title).not.toMatch(HANGUL);

      expect(headline.replace(data.storeName, "")).not.toMatch(HANGUL);
      expect(narrative).toMatch(NARRATIVE_MARKER[locale]);
    }
  });
});
