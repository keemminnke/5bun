import { describe, expect, it } from "vitest";
import {
  availabilityProbability,
  bucketFor,
  computeConfidence,
  formatProbability,
} from "@/lib/inventory/confidence";
import { isoMinusMinutes } from "@/lib/time";

const NOW = "2026-08-12T09:00:00.000Z";
const ago = (minutes: number) => isoMinusMinutes(minutes, NOW);

describe("computeConfidence — the rule engine behind P(available)", () => {
  it("trusts a POS update from the last 5 minutes at 0.95", () => {
    const result = computeConfidence({
      source: "POS",
      observedAt: ago(3),
      quantity: 5,
      connectorStatus: "HEALTHY",
      now: NOW,
    });
    expect(result.score).toBe(0.95);
    expect(result.bucket).toBe("HIGH");
    expect(result.freshnessLabel).toBe("3분 전 POS 확인");
  });

  it("docks 0.05 when only one unit is left", () => {
    const result = computeConfidence({
      source: "POS",
      observedAt: ago(3),
      quantity: 1,
      connectorStatus: "HEALTHY",
      now: NOW,
    });
    expect(result.score).toBe(0.9);
    expect(result.factors.some((f) => f.kind === "PENALTY" && f.delta === -0.05)).toBe(true);
  });

  it("uses 0.85 for a merchant confirmation inside 30 minutes", () => {
    const result = computeConfidence({
      source: "MERCHANT_CONFIRMED",
      observedAt: ago(20),
      quantity: 4,
      connectorStatus: "HEALTHY",
      now: NOW,
    });
    expect(result.score).toBe(0.85);
    expect(result.bucket).toBe("HIGH");
  });

  it("uses 0.70 for a merchant confirmation inside 2 hours, minus 0.15 when degraded", () => {
    const healthy = computeConfidence({
      source: "MERCHANT_CONFIRMED",
      observedAt: ago(40),
      quantity: 3,
      connectorStatus: "HEALTHY",
      now: NOW,
    });
    expect(healthy.score).toBe(0.7);

    const degraded = computeConfidence({
      source: "MERCHANT_CONFIRMED",
      observedAt: ago(40),
      quantity: 3,
      connectorStatus: "DEGRADED",
      now: NOW,
    });
    expect(degraded.score).toBe(0.55);
    expect(degraded.bucket).toBe("MEDIUM");
  });

  it("caps day-old CSV/manual values at 0.40 before penalties", () => {
    const csv = computeConfidence({
      source: "CSV_UPLOAD",
      observedAt: ago(26 * 60),
      quantity: 4,
      connectorStatus: "HEALTHY",
      now: NOW,
    });
    expect(csv.score).toBeLessThanOrEqual(0.4);

    const noConnector = computeConfidence({
      source: "CSV_UPLOAD",
      observedAt: ago(26 * 60),
      quantity: 4,
      connectorStatus: "NONE",
      now: NOW,
    });
    expect(noConnector.score).toBe(0.2);
    expect(noConnector.bucket).toBe("LOW");
  });

  it("never returns a score outside [0.05, 0.97]", () => {
    const worst = computeConfidence({
      source: "MANUAL",
      observedAt: ago(60 * 24 * 30),
      quantity: 1,
      connectorStatus: "NONE",
      now: NOW,
    });
    expect(worst.score).toBeGreaterThanOrEqual(0.05);
    expect(worst.score).toBeLessThanOrEqual(0.97);
  });

  it("always explains itself with at least one factor", () => {
    const result = computeConfidence({
      source: "POS",
      observedAt: ago(3),
      quantity: 1,
      connectorStatus: "DEGRADED",
      now: NOW,
    });
    expect(result.factors.length).toBe(3);
    const total = result.factors.reduce((sum, f) => sum + f.delta, 0);
    expect(Math.round(total * 100) / 100).toBe(result.score);
  });
});

describe("availabilityProbability", () => {
  const confidence = computeConfidence({
    source: "POS",
    observedAt: ago(2),
    quantity: 3,
    connectorStatus: "HEALTHY",
    now: NOW,
  });

  it("is zero when nothing is free, no matter how fresh the data is", () => {
    expect(availabilityProbability(0, confidence)).toBe(0);
  });

  it("is zero when fewer units are free than requested", () => {
    expect(availabilityProbability(1, confidence, 2)).toBe(0);
  });

  it("matches the confidence score when stock covers the request", () => {
    expect(availabilityProbability(3, confidence, 2)).toBe(confidence.score);
  });
});

describe("buckets and formatting", () => {
  it("splits High / Medium / Low at 0.80 and 0.55", () => {
    expect(bucketFor(0.8)).toBe("HIGH");
    expect(bucketFor(0.79)).toBe("MEDIUM");
    expect(bucketFor(0.55)).toBe("MEDIUM");
    expect(bucketFor(0.54)).toBe("LOW");
  });

  it("renders probabilities as whole percents", () => {
    expect(formatProbability(0.95)).toBe("95%");
    expect(formatProbability(0.2)).toBe("20%");
  });
});
