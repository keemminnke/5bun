import { describe, expect, it } from "vitest";
import { matchSelectionCommand, resolveSelection } from "@/lib/search/selection";
import type { Offer } from "@/lib/types";

/** Three offers shaped like the demo's, with the ordering deliberately jumbled. */
const OFFERS = [
  offer("store_2:p_b", "성수 셔츠랩", 45000, 12, 0.55),
  offer("store_1:p_a", "베이직 성수 플래그십", 39000, 7, 0.95),
  offer("store_3:p_c", "뚝섬 데일리웨어", 32000, 17, 0.2),
] as Offer[];

function offer(
  offerId: string,
  storeName: string,
  price: number,
  walking: number,
  pAvailable: number,
) {
  return {
    offerId,
    store: { id: offerId.split(":")[0], name: storeName },
    product: { id: offerId.split(":")[1], price },
    walkingMinutes: walking,
    distanceKm: walking / 12,
    inventory: { pAvailable },
  } as unknown as Offer;
}

describe("selection commands", () => {
  it("picks the nearest store", () => {
    for (const text of ["가장 가까운 곳", "제일 가까운 데로 해줘", "가까운 곳으로 예약해줘"]) {
      expect(matchSelectionCommand(text, OFFERS)?.offerId).toBe("store_1:p_a");
    }
  });

  it("picks the cheapest", () => {
    for (const text of ["가장 싼 곳", "제일 저렴한 걸로"]) {
      expect(matchSelectionCommand(text, OFFERS)?.offerId).toBe("store_3:p_c");
    }
  });

  it("picks the most certain stock", () => {
    expect(matchSelectionCommand("가장 확실한 곳으로", OFFERS)?.offerId).toBe("store_1:p_a");
  });

  it("picks by position", () => {
    expect(matchSelectionCommand("첫 번째", OFFERS)?.offerId).toBe(OFFERS[0].offerId);
    expect(matchSelectionCommand("2번", OFFERS)?.offerId).toBe(OFFERS[1].offerId);
  });

  it("picks by store name", () => {
    expect(matchSelectionCommand("뚝섬 데일리웨어로 할게요", OFFERS)?.offerId).toBe("store_3:p_c");
  });

  it("returns null for a fresh search so it is treated as a new query", () => {
    expect(matchSelectionCommand("검정 니트 L 사이즈 찾아줘", OFFERS)).toBeNull();
    expect(matchSelectionCommand("", OFFERS)).toBeNull();
  });

  it("returns null when there are no offers to choose from", () => {
    expect(matchSelectionCommand("가장 가까운 곳", [])).toBeNull();
  });

  it("explains which rule fired", () => {
    expect(resolveSelection("가장 가까운 곳", OFFERS)?.kind).toBe("NEAREST");
    expect(resolveSelection("제일 저렴한 걸로", OFFERS)?.kind).toBe("CHEAPEST");
    expect(resolveSelection("뚝섬 데일리웨어", OFFERS)?.kind).toBe("STORE_NAME");
  });
});
