import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { countLiveChecksToday, verifyMany, verifyStock } from "@/lib/inventory/verification";
import { getAvailability, setOnHandQuantity } from "@/lib/inventory/availability";
import { isoPlusMinutes, nowIso } from "@/lib/time";
import { buildOfferSummary, parseIntentDeterministic } from "@/lib/agents/consumer";
import { searchOffers } from "@/lib/search/service";

/**
 * The product's central claim: we do not estimate whether something is on the shelf,
 * we ask the shop and show the answer.
 */

describe("asking a shop that can answer", () => {
  it("reads the till and reports it as verified, right now", () => {
    const result = verifyStock("store_1", "p_shirt_ox_wh_m");
    expect(result.status).toBe("VERIFIED");
    expect(result.reason).toBe("POS_LIVE_READ");
    expect(result.ageMinutes).toBe(0);
    expect(result.available).toBe(getAvailability("store_1", "p_shirt_ox_wh_m").available);
  });

  it("re-stamps the observation, so everyone downstream sees a fresh check", () => {
    const before = getAvailability("store_1", "p_shirt_ox_wh_l").observedAt;
    verifyStock("store_1", "p_shirt_ox_wh_l", { force: true });
    const after = getAvailability("store_1", "p_shirt_ox_wh_l").observedAt;
    expect(Date.parse(after)).toBeGreaterThan(Date.parse(before));
  });

  it("reports what is actually on the shelf, not a cached number", () => {
    setOnHandQuantity("store_1", "p_tee_wh_m", 4, "검증 테스트");
    const result = verifyStock("store_1", "p_tee_wh_m", { force: true });
    expect(result.onHand).toBe(4);
    expect(result.status).toBe("VERIFIED");
  });

  it("does not re-query the till twice within its cache window", () => {
    const countRows = () =>
      db.get<{ c: number }>(sql`
        SELECT COUNT(*) AS c FROM inventory_snapshots
        WHERE store_id = 'store_1' AND product_id = 'p_ac_tie_navy'
      `)?.c ?? 0;

    verifyStock("store_1", "p_ac_tie_navy", { force: true });
    const afterFirst = countRows();
    verifyStock("store_1", "p_ac_tie_navy");
    expect(countRows()).toBe(afterFirst);
  });
});

describe("asking a shop that cannot answer", () => {
  it("says the staff have to look when the connector is unreliable", () => {
    const result = verifyStock("store_2", "p_shirt_dress_wh_m");
    expect(result.status).toBe("MERCHANT_PENDING");
    expect(result.reason).toBe("CONNECTOR_DEGRADED");
    // and it does not pretend the old count is fresh
    expect(result.ageMinutes).toBeGreaterThan(0);
  });

  it("says so plainly when there is no live connection at all", () => {
    const result = verifyStock("store_3", "p_shirt_daily_wh_m");
    expect(result.status).toBe("UNVERIFIED");
    expect(result.reason).toBe("NO_CONNECTOR");
  });

  it("never invents an observation for a shop it could not reach", () => {
    const before = getAvailability("store_3", "p_shirt_daily_wh_m").observedAt;
    verifyStock("store_3", "p_shirt_daily_wh_m");
    expect(getAvailability("store_3", "p_shirt_daily_wh_m").observedAt).toBe(before);
  });

  it("returns UNVERIFIED for something the shop does not carry", () => {
    const result = verifyStock("store_3", "p_gift_keyring_leather");
    expect(result.status).toBe("UNVERIFIED");
    expect(result.reason).toBe("UNKNOWN_ITEM");
  });
});

describe("the three shops in the demo answer differently", () => {
  it("gives one status per shop, in one pass", () => {
    const results = verifyMany([
      { storeId: "store_1", productId: "p_shirt_ox_wh_m" },
      { storeId: "store_2", productId: "p_shirt_dress_wh_m" },
      { storeId: "store_3", productId: "p_shirt_daily_wh_m" },
      // duplicate — must not double-query
      { storeId: "store_1", productId: "p_shirt_ox_wh_m" },
    ]);

    expect(results.size).toBe(3);
    expect(results.get("store_1::p_shirt_ox_wh_m")?.status).toBe("VERIFIED");
    expect(results.get("store_2::p_shirt_dress_wh_m")?.status).toBe("MERCHANT_PENDING");
    expect(results.get("store_3::p_shirt_daily_wh_m")?.status).toBe("UNVERIFIED");
  });
});

describe("what the merchant sees", () => {
  it("counts the live checks its agent answered today", () => {
    const before = countLiveChecksToday("store_1");
    verifyStock("store_1", "p_knit_bg_m", { force: true });
    expect(countLiveChecksToday("store_1")).toBe(before + 1);
  });

  it("ignores checks older than a day", () => {
    const future = isoPlusMinutes(60 * 25, nowIso());
    expect(countLiveChecksToday("store_1", future)).toBe(0);
  });
});

describe("what the agent is allowed to say about stock", () => {
  const intent = parseIntentDeterministic("성수 근처 흰 셔츠 M 5만원 이하");

  /** Same two steps the search route takes: rank first, then ask each shop. */
  function checkedOffers() {
    const first = searchOffers(intent).offers;
    const verifications = verifyMany(
      first.map((offer) => ({ storeId: offer.store.id, productId: offer.product.id })),
    );
    return searchOffers(intent, { verifications }).offers;
  }

  it("quotes the live count and never a probability for a shop that answered", () => {
    const verified = checkedOffers().filter((offer) => offer.verification?.status === "VERIFIED");
    expect(verified.length).toBeGreaterThan(0);

    // Only verified shops in play → the sentence must not hedge with a percentage.
    const summary = buildOfferSummary(intent, verified);
    expect(summary).not.toMatch(/확률|%/);
    const nearest = [...verified].sort((a, b) => a.walkingMinutes - b.walkingMinutes)[0];
    expect(summary).toContain(`${nearest.inventory.availableQuantity}개`);
  });

  it("labels the number an estimate when nobody could confirm it", () => {
    const unverified = checkedOffers().filter(
      (offer) => offer.verification?.status === "UNVERIFIED",
    );
    expect(unverified.length).toBeGreaterThan(0);

    const summary = buildOfferSummary(intent, unverified);
    expect(summary).toContain("추정");
    expect(summary).toMatch(/%/);
  });

  it("says the same thing in English and Chinese", () => {
    const verified = checkedOffers().filter((offer) => offer.verification?.status === "VERIFIED");

    const en = buildOfferSummary({ ...intent, language: "en" }, verified);
    expect(en).not.toMatch(/chance|probabilit|%/i);
    expect(en).toContain("just now");

    const zh = buildOfferSummary({ ...intent, language: "zh" }, verified);
    expect(zh).not.toMatch(/概率|%/);
    expect(zh).toContain("刚刚");
  });
});
