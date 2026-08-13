import { describe, expect, it } from "vitest";
import { DEFAULT_ORIGIN, formatDistanceKo, haversineKm, resolveLocation, walkingMinutes } from "@/lib/geo";
import {
  ageMinutes,
  formatAgeKo,
  formatClockKo,
  isPast,
  isoPlusMinutes,
  seoulHhMm,
  seoulTodayAt,
} from "@/lib/time";

describe("geo", () => {
  it("resolves Seongsu landmarks and falls back to 성수역", () => {
    expect(resolveLocation("성수 근처").label).toBe("성수동");
    expect(resolveLocation("뚝섬역 앞").label).toBe("뚝섬역");
    expect(resolveLocation(null).label).toBe(DEFAULT_ORIGIN.label);
    expect(resolveLocation("어딘가 이상한 곳").label).toBe(DEFAULT_ORIGIN.label);
  });

  it("measures the seeded store distances the demo script quotes", () => {
    const store1 = haversineKm(DEFAULT_ORIGIN, { latitude: 37.5485, longitude: 127.0583 });
    expect(walkingMinutes(store1)).toBe(7);

    const store2 = haversineKm(DEFAULT_ORIGIN, { latitude: 37.541, longitude: 127.064 });
    expect(walkingMinutes(store2)).toBe(12);

    const store3 = haversineKm(DEFAULT_ORIGIN, { latitude: 37.5372, longitude: 127.0448 });
    expect(walkingMinutes(store3)).toBe(17);
  });

  it("formats distance in metres under 1km", () => {
    expect(formatDistanceKo(0.52)).toBe("520m");
    expect(formatDistanceKo(1.26)).toBe("1.3km");
  });
});

describe("time", () => {
  const NOW = "2026-08-12T09:00:00.000Z";

  it("describes snapshot age the way the result card does", () => {
    expect(formatAgeKo("2026-08-12T08:57:00.000Z", NOW)).toBe("3분 전");
    expect(formatAgeKo("2026-08-12T08:59:40.000Z", NOW)).toBe("방금");
    expect(formatAgeKo("2026-08-12T07:20:00.000Z", NOW)).toBe("1시간 40분 전");
    expect(formatAgeKo("2026-08-11T07:00:00.000Z", NOW)).toBe("1일 전");
  });

  it("never reports negative age for a clock skew", () => {
    expect(ageMinutes(isoPlusMinutes(5, NOW), NOW)).toBe(0);
  });

  it("anchors Seoul wall-clock times to the right UTC instant", () => {
    // 2026-08-12 09:00Z is 18:00 in Seoul, so "today 20:00 KST" is 11:00Z.
    expect(seoulTodayAt("20:00", NOW)).toBe("2026-08-12T11:00:00.000Z");
    expect(seoulHhMm("2026-08-12T11:00:00.000Z")).toBe("20:00");
  });

  it("formats a pickup deadline for the customer", () => {
    expect(formatClockKo("2026-08-12T11:00:00.000Z")).toContain("8");
  });

  it("knows when a deadline has passed", () => {
    expect(isPast("2026-08-12T08:00:00.000Z", NOW)).toBe(true);
    expect(isPast("2026-08-12T10:00:00.000Z", NOW)).toBe(false);
  });
});
