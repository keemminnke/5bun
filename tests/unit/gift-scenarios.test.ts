import { describe, expect, it } from "vitest";
import {
  clarificationFor,
  detectGiftConstraints,
  detectLanguage,
  mergeIntents,
  parseIntentDeterministic,
} from "@/lib/agents/consumer";
import { searchOffers } from "@/lib/search/service";
import { buildInquiryDialogue, queryAvailability, reminderAt } from "@/lib/agents/shop-dialogue";
import { uuid } from "@/lib/ids";
import { nowIso } from "@/lib/time";

const MAYA_1 =
  "I'm leaving Seoul tonight. I want a small gift that feels uniquely Seongsu—under ₩40,000, easy to pack, and not something mass-produced.";
const MAYA_2 =
  "Two coworkers. They like design and coffee, but I can't take liquids in my carry-on.";

const NOW = "2026-08-12T02:00:00.000Z"; // 11:00 Seoul — every gift store is open

describe("시나리오 1 — 영어 선물 요청 구조화", () => {
  it("detects the language so the reply can match it", () => {
    expect(detectLanguage(MAYA_1)).toBe("en");
    expect(detectLanguage("흰 셔츠 찾아줘")).toBe("ko");
  });

  it("turns Maya's first sentence into constraints, not keywords", () => {
    const intent = parseIntentDeterministic(MAYA_1, NOW);
    expect(intent.language).toBe("en");
    expect(intent.maxPrice).toBe(40000);
    expect(intent.gift).not.toBeNull();
    expect(intent.gift!.isGift).toBe(true);
    expect(intent.gift!.portability).toBe("CARRY_ON");
    expect(intent.gift!.localness).toBe("LOCAL_ONLY");
    expect(intent.gift!.requireTags).toEqual(
      expect.arrayContaining(["local_made", "carry_on_safe", "packable_small"]),
    );
    expect(intent.gift!.excludeTags).toEqual(expect.arrayContaining(["mass_produced"]));
    expect(intent.gift!.pickupDeadline).toBeTruthy();
  });

  it("asks one question instead of guessing who it is for", () => {
    const intent = parseIntentDeterministic(MAYA_1, NOW);
    const clarification = clarificationFor(intent);
    expect(clarification).not.toBeNull();
    expect(clarification!.question).toMatch(/who is it for/i);
    expect(clarification!.options.length).toBeGreaterThanOrEqual(3);
  });

  it("merges the answer and stops asking", () => {
    const first = parseIntentDeterministic(MAYA_1, NOW);
    const second = parseIntentDeterministic(MAYA_2, NOW);
    const merged = mergeIntents(first, second);

    expect(merged.gift!.recipientCount).toBe(2);
    expect(merged.gift!.interests).toEqual(expect.arrayContaining(["design", "coffee"]));
    expect(merged.gift!.excludeTags).toContain("liquid");
    // constraints from the first turn survive the merge
    expect(merged.maxPrice).toBe(40000);
    expect(merged.gift!.localness).toBe("LOCAL_ONLY");
    expect(clarificationFor(merged)).toBeNull();
  });

  it("also reads the constraints out of a Korean gift request", () => {
    const gift = detectGiftConstraints("성수에서 4만원 이하 선물, 기내에 들고 갈 수 있는 걸로", NOW);
    expect(gift).not.toBeNull();
    expect(gift!.isGift).toBe(true);
    expect(gift!.portability).toBe("CARRY_ON");
  });
});

describe("시나리오 1 — 후보 선정", () => {
  const merged = mergeIntents(
    parseIntentDeterministic(MAYA_1, NOW),
    parseIntentDeterministic(MAYA_2, NOW),
  );

  it("returns the three local gifts, nearest and freshest first", () => {
    const { offers } = searchOffers(merged, { now: NOW });
    expect(offers.slice(0, 3).map((o) => o.offerId)).toEqual([
      "store_4:p_gift_dripbag_set",
      "store_5:p_gift_keyring_leather",
      "store_6:p_gift_sticker_note_set",
    ]);
  });

  it("drops everything that breaks a stated constraint", () => {
    const { offers } = searchOffers(merged, { now: NOW });
    const ids = offers.map((o) => o.product.id);
    expect(ids).not.toContain("p_gift_coldbrew_bottle"); // liquid
    expect(ids).not.toContain("p_gift_perfume_signature"); // liquid + over budget
    expect(ids).not.toContain("p_gift_airport_keychain"); // mass produced
    expect(ids).not.toContain("p_gift_mug_ceramic"); // fragile, not packable
    expect(offers.every((o) => o.product.price <= 40000)).toBe(true);
  });

  it("still carries stock evidence on every gift candidate", () => {
    const { offers } = searchOffers(merged, { now: NOW });
    for (const offer of offers) {
      expect(offer.inventory.observedAt).toBeTruthy();
      expect(offer.inventory.sourceLabel).toBeTruthy();
      expect(offer.inventory.pAvailable).toBeGreaterThan(0);
    }
  });
});

describe("시나리오 2 — Shop AI Agent 재고 문의", () => {
  const query = {
    request_id: uuid(),
    type: "AVAILABILITY_QUERY" as const,
    store_id: "store_5",
    product_id: "p_gift_keyring_leather",
    quantity: 2,
    needed_by: null,
    session_id: "sess_maya_test",
  };

  it("answers with on-hand, other people's holds, and what is actually free", () => {
    const response = queryAvailability(query);
    expect(response.on_hand).toBe(3);
    expect(response.reserved).toBe(1); // the seeded hold from another customer
    expect(response.available).toBe(2);
    expect(response.requested_quantity).toBe(2);
    expect(response.quantity_ok).toBe(true);
    expect(response.sku).toBe("KEYRING-SS-02");
  });

  it("quotes the store's own approved hold policy", () => {
    const response = queryAvailability(query);
    expect(response.hold_policy.auto_approve_minutes).toBe(45);
    expect(response.hold_policy.max_units_per_hold).toBe(3);
    expect(response.hold_policy.policy_id).toBe("pol_store_5_hold_window");
    expect(response.can_auto_approve).toBe(true);
  });

  it("computes the total itself and never lets the model multiply", () => {
    const response = queryAvailability(query);
    expect(response.unit_price).toBe(35000);
    expect(response.total_price).toBe(70000);
  });

  it("tells the customer where to collect it, from the approved pickup policy", () => {
    const response = queryAvailability(query);
    expect(response.pickup_guide).toContain("3번 출구");
    expect(response.walking_minutes).toBe(9);
  });

  it("refuses a quantity the shelf cannot cover", () => {
    const response = queryAvailability({ ...query, quantity: 3 });
    expect(response.quantity_ok).toBe(false);
    expect(response.max_holdable_quantity).toBe(2);
  });

  it("renders a two-sided conversation with the numbers already substituted", () => {
    const response = queryAvailability(query);
    const turns = buildInquiryDialogue({ query, response });
    expect(turns).toHaveLength(2);
    expect(turns[0].from).toBe("CONSUMER_AGENT");
    expect(turns[1].from).toBe("SHOP_AGENT");
    expect(turns[0].text).toContain("KEYRING-SS-02");
    expect(turns[1].text).toContain("3");
    expect(turns[1].text).toContain("2");
    expect(turns[1].text).toContain("45");
  });

  it("schedules the expiry reminder 15 minutes ahead", () => {
    const expires = "2026-08-12T07:40:00.000Z";
    expect(reminderAt(expires)).toBe("2026-08-12T07:25:00.000Z");
  });
});

describe("시나리오 2 — 마감 시간을 넘기는 요청", () => {
  /**
   * The window caps how long the shop holds stock unaided, not when the customer may
   * collect. Someone flying tonight still gets an auto-approved 45-minute hold; only the
   * promise stretching past it needs a person, and the answer has to say which is which.
   */
  const response = queryAvailability({
    request_id: uuid(),
    type: "AVAILABILITY_QUERY",
    store_id: "store_5",
    product_id: "p_gift_keyring_leather",
    quantity: 1,
    // eight hours out is far beyond the 45-minute auto-approval window
    needed_by: new Date(Date.parse(nowIso()) + 8 * 60 * 60 * 1000).toISOString(),
    session_id: "sess_maya_test",
  });

  it("still auto-approves the hold itself", () => {
    expect(response.can_auto_approve).toBe(true);
  });

  it("says plainly that a longer guarantee would need staff", () => {
    expect(response.review_reason).toBeTruthy();
    expect(response.review_reason).toContain("45");
  });

  it("does not contradict itself in the sentence the customer reads", () => {
    const [, answer] = buildInquiryDialogue({ query: { ...response, type: "AVAILABILITY_QUERY" } as never, response });
    expect(answer.text).toContain("자동 승인");
    expect(answer.text).toContain("점주 확인");
  });
});
