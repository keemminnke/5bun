import { describe, expect, it } from "vitest";
import {
  detectCategory,
  detectClock,
  detectColor,
  detectGender,
  detectNeededBy,
  detectPriceRange,
  detectSize,
  parseIntentDeterministic,
  parseSearchIntent,
} from "@/lib/agents/consumer";
import { seoulTodayAt } from "@/lib/time";

const NOW = "2026-08-12T09:00:00.000Z"; // 18:00 Seoul

const DEMO_QUERY =
  "오늘 저녁 면접인데 흰 셔츠가 필요해. 성수 근처, 남성 M 사이즈, 5만원 이하로 지금 살 수 있는 곳 찾아줘.";

describe("the demo sentence, with no API key", () => {
  it("becomes a fully structured intent", () => {
    const intent = parseIntentDeterministic(DEMO_QUERY, NOW);
    expect(intent.category).toBe("SHIRT");
    expect(intent.color).toBe("화이트");
    expect(intent.size).toBe("M");
    expect(intent.gender).toBe("MEN");
    expect(intent.maxPrice).toBe(50000);
    expect(intent.location).toContain("성수");
    expect(intent.neededBy).toBe(seoulTodayAt("20:00", NOW));
    expect(intent.occasion).toContain("면접");
    expect(intent.hardConstraints.length).toBeGreaterThan(0);
  });

  it("routes through parseSearchIntent and reports the Demo Agent as the parser", async () => {
    const { intent, usage } = await parseSearchIntent(DEMO_QUERY, NOW);
    expect(intent.color).toBe("화이트");
    expect(intent.maxPrice).toBe(50000);
    expect(usage.provider).toBe("DEMO");
  });
});

describe("colour", () => {
  it.each([
    ["흰 셔츠", "화이트"],
    ["하얀색 셔츠", "화이트"],
    ["화이트 셔츠", "화이트"],
    ["검정 바지", "블랙"],
    ["블랙 니트", "블랙"],
    ["네이비 자켓", "네이비"],
    ["아이보리 셔츠", "아이보리"],
    ["베이지 치노", "베이지"],
  ])("%s → %s", (input, expected) => {
    expect(detectColor(input)).toBe(expected);
  });
});

describe("size", () => {
  it.each([
    ["남성 M 사이즈", "M"],
    ["사이즈는 L로", "L"],
    ["미디움 사이즈", "M"],
    ["라지 주세요", "L"],
    ["XL 있나요", "XL"],
  ])("%s → %s", (input, expected) => {
    expect(detectSize(input)).toBe(expected);
  });
});

describe("price", () => {
  it.each([
    ["5만원 이하", 50000],
    ["50000원 이하로", 50000],
    ["~5만원", 50000],
    ["3만원대", 39000],
    ["10만원 안쪽", 100000],
  ])("%s → max %d", (input, expected) => {
    expect(detectPriceRange(input).maxPrice).toBe(expected);
  });

  it("reads a 만원대 band as both a floor and a ceiling", () => {
    expect(detectPriceRange("3만원대")).toEqual({ maxPrice: 39000, minPrice: 30000 });
  });

  it("ignores a size number that looks like money", () => {
    expect(detectPriceRange("270 사이즈 운동화").maxPrice).toBeNull();
  });
});

describe("category and gender", () => {
  it.each([
    ["셔츠 찾아줘", "SHIRT"],
    ["티셔츠 있어?", "TSHIRT"],
    ["니트 사고 싶어", "KNIT"],
    ["블레이저 필요해", "JACKET"],
    ["슬랙스 어디서 사?", "PANTS"],
    ["구두 보여줘", "SHOES"],
  ])("%s → %s", (input, expected) => {
    expect(detectCategory(input)).toBe(expected);
  });

  it.each([
    ["남성 셔츠", "MEN"],
    ["남자 옷", "MEN"],
    ["여성 셔츠", "WOMEN"],
    ["여자 니트", "WOMEN"],
  ])("%s → %s", (input, expected) => {
    expect(detectGender(input)).toBe(expected);
  });
});

describe("time of day", () => {
  it.each([
    ["오후 3시까지", "15:00"],
    ["8시 30분에 갈게요", "20:30"],
    ["20:30에 갈게요", "20:30"],
    ["오후 8시 반", "20:30"],
  ])("explicit clock: %s → %s", (input, expected) => {
    expect(detectClock(input)).toBe(expected);
  });

  it.each([
    ["오늘 저녁에 필요해", "20:00"],
    ["점심에 들를게요", "12:00"],
    ["밤에 갈게요", "21:00"],
  ])("time-of-day word: %s → today %s KST", (input, expected) => {
    expect(detectNeededBy(input, NOW)).toBe(seoulTodayAt(expected, NOW));
  });

  it("shifts to tomorrow when the customer says 내일", () => {
    const tomorrow = detectNeededBy("내일 저녁에 갈게요", NOW);
    expect(tomorrow).toBe(new Date(Date.parse(seoulTodayAt("20:00", NOW)) + 86_400_000).toISOString());
  });
});

describe("robustness", () => {
  it("survives an empty or nonsense query without throwing", () => {
    expect(() => parseIntentDeterministic("", NOW)).not.toThrow();
    const intent = parseIntentDeterministic("ㅁㄴㅇㄹ", NOW);
    expect(intent.raw).toBe("ㅁㄴㅇㄹ");
  });

  it("does not care about spacing", () => {
    const tight = parseIntentDeterministic("흰셔츠 남성M 5만원이하", NOW);
    expect(tight.color).toBe("화이트");
    expect(tight.size).toBe("M");
    expect(tight.maxPrice).toBe(50000);
  });
});
