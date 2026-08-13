import { describe, expect, it } from "vitest";
import {
  clarificationFor,
  detectLanguage,
  detectPriceRangeZh,
  parseIntentDeterministic,
  resolveReplyLocale,
  buildOfferSummary,
} from "@/lib/agents/consumer";
import { searchOffers } from "@/lib/search/service";
import { dict, LOCALE_LABELS, normaliseLocale } from "@/lib/i18n";
import { LOCALES } from "@/lib/types";

const ZH_QUERY = "我想在圣水买一件白衬衫，男款 M 码，5万韩元以内";

describe("language detection", () => {
  it.each([
    ["오늘 저녁 면접인데 흰 셔츠", "ko"],
    ["I need a white shirt tonight", "en"],
    ["我想买一件白衬衫", "zh"],
  ])("%s → %s", (text, expected) => {
    expect(detectLanguage(text)).toBe(expected);
  });

  it("treats a Korean sentence with Latin words as Korean", () => {
    expect(detectLanguage("BASIC EDIT 흰 셔츠 M")).toBe("ko");
  });
});

describe("which language we answer in", () => {
  it("follows the message whenever its script says something", () => {
    expect(resolveReplyLocale("흰 셔츠 찾아줘", "en")).toBe("ko");
    expect(resolveReplyLocale("white shirt please", "ko")).toBe("en");
    expect(resolveReplyLocale("白衬衫", "ko")).toBe("zh");
  });

  it("falls back to the header choice only when the text carries no signal", () => {
    expect(resolveReplyLocale("39000", "zh")).toBe("zh");
    expect(resolveReplyLocale("", "en")).toBe("en");
    expect(resolveReplyLocale("  ", null)).toBe("ko");
  });
});

describe("Chinese budget phrasing", () => {
  it.each([
    ["5万韩元以内", 50000],
    ["3万元以下", 30000],
    ["8万韩币", 80000],
  ])("%s → max %d", (text, expected) => {
    expect(detectPriceRangeZh(text).maxPrice).toBe(expected);
  });

  it("reads 以上 as a floor, not a ceiling", () => {
    expect(detectPriceRangeZh("5万韩元以上")).toEqual({ maxPrice: null, minPrice: 50000 });
  });

  it("ignores a bare number that is a size, not a budget", () => {
    expect(detectPriceRangeZh("270 码").maxPrice).toBeNull();
  });
});

describe("a Chinese shopper gets the same three shirts", () => {
  const intent = parseIntentDeterministic(ZH_QUERY);

  it("extracts the same constraints a Korean sentence would", () => {
    expect(intent.language).toBe("zh");
    expect(intent.category).toBe("SHIRT");
    expect(intent.color).toBe("화이트");
    expect(intent.size).toBe("M");
    expect(intent.gender).toBe("MEN");
    expect(intent.maxPrice).toBe(50000);
    expect(intent.location).toContain("성수");
  });

  it("returns the same three offers", () => {
    const { offers } = searchOffers(intent);
    expect(offers).toHaveLength(3);
    expect(offers[0].offerId).toBe("store_1:p_shirt_ox_wh_m");
  });

  it("summarises in Chinese, quoting store names untranslated", () => {
    const { offers } = searchOffers(intent);
    const summary = buildOfferSummary(intent, offers);
    expect(summary).toMatch(/[一-鿿]/);
    expect(summary).toContain("베이직 성수 플래그십");
    // the numbers come from the offers, never invented
    expect(summary).toContain(String(offers[0].walkingMinutes));
  });

  it("asks its clarifying question in Chinese", () => {
    const giftIntent = parseIntentDeterministic("我想买一份圣水的礼物，5万韩元以内，方便携带");
    const clarification = clarificationFor(giftIntent);
    expect(clarification).not.toBeNull();
    expect(clarification!.question).toMatch(/[一-鿿]/);
    expect(clarification!.options).toHaveLength(4);
  });
});

describe("the UI dictionary", () => {
  it("covers every locale with the same shape", () => {
    for (const locale of LOCALES) {
      const t = dict(locale);
      expect(t.nav.find).toBeTruthy();
      expect(t.home.steps).toHaveLength(3);
      expect(t.home.tiers).toHaveLength(3);
      expect(t.app.liveLabel).toBeTruthy();
      expect(t.reservations.until("8:30")).toContain("8:30");
      expect(t.home.walk(7)).toContain("7");
      expect(LOCALE_LABELS[locale].name).toBeTruthy();
    }
  });

  it("falls back to Korean for anything unknown", () => {
    expect(normaliseLocale("de")).toBe("ko");
    expect(normaliseLocale(undefined)).toBe("ko");
    expect(normaliseLocale("zh")).toBe("zh");
  });
});

describe("chips a tourist can actually read", () => {
  it("labels constraints and offer chips in the language that was typed", () => {
    const en = parseIntentDeterministic("white shirt size M near Seongsu under 50,000 won");
    expect(en.language).toBe("en");
    expect(en.hardConstraints).toContain("Near Seongsu");
    expect(en.hardConstraints).toContain("Under ₩50,000");
    expect(en.hardConstraints.join(" ")).not.toMatch(/[가-힣]/);

    const chips = searchOffers(en).offers[0].matchReasons.join(" ");
    expect(chips).toMatch(/min walk/);
    expect(chips).not.toMatch(/[가-힣]/);
  });

  it("does the same in Chinese", () => {
    const zh = parseIntentDeterministic(ZH_QUERY);
    expect(zh.hardConstraints).toContain("圣水附近");
    expect(zh.hardConstraints.join(" ")).not.toMatch(/[가-힣]/);

    const chips = searchOffers(zh).offers[0].matchReasons.join(" ");
    expect(chips).toMatch(/步行/);
    expect(chips).not.toMatch(/[가-힣]/);
  });

  it("leaves the Korean shopper's chips in Korean", () => {
    const ko = parseIntentDeterministic("성수 근처 흰 셔츠 M 5만원 이하");
    expect(ko.hardConstraints).toContain("성수 인근");
    expect(searchOffers(ko).offers[0].matchReasons.join(" ")).toMatch(/도보/);
  });
});
