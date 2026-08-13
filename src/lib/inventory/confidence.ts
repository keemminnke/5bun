import type { ConnectorStatus, InventorySource } from "@/db/schema";
import { ageMinutes, formatAgeKo, nowIso } from "@/lib/time";

/**
 * Stock confidence is a *rule engine*, not a model output.
 *
 * The LLM is never allowed to produce these numbers — it may only read the result
 * and put it in a sentence. Every score ships with the factors that produced it so
 * the UI can answer "왜 이 확률인가?" without hand-waving.
 */

export type ConfidenceBucket = "HIGH" | "MEDIUM" | "LOW";

export type ConfidenceFactor = {
  label: string;
  delta: number;
  kind: "BASE" | "PENALTY";
};

export type ConfidenceResult = {
  score: number;
  bucket: ConfidenceBucket;
  factors: ConfidenceFactor[];
  ageMinutes: number;
  sourceLabel: string;
  /** e.g. "3분 전 POS 확인" */
  freshnessLabel: string;
};

export type ConfidenceInput = {
  source: InventorySource;
  observedAt: string;
  quantity: number;
  connectorStatus?: ConnectorStatus;
  now?: string;
};

export const SOURCE_LABELS: Record<InventorySource, string> = {
  POS: "POS 자동 연동",
  MERCHANT_CONFIRMED: "점주 직접 확인",
  CSV_UPLOAD: "CSV 업로드",
  MANUAL: "수기 입력",
  AGENT_RECEIVING: "입고 처리 반영",
};

export const SOURCE_SHORT_LABELS: Record<InventorySource, string> = {
  POS: "POS 확인",
  MERCHANT_CONFIRMED: "점주 확인",
  CSV_UPLOAD: "CSV 업로드",
  MANUAL: "수기 입력",
  AGENT_RECEIVING: "입고 반영",
};

const MIN_SCORE = 0.05;
const MAX_SCORE = 0.97;

/** Base trust by (source, freshness). Ordered most-fresh first. */
const BASE_TIERS: Record<InventorySource, Array<{ maxAgeMin: number; score: number; label: string }>> = {
  POS: [
    { maxAgeMin: 5, score: 0.95, label: "5분 이내 POS 업데이트" },
    { maxAgeMin: 30, score: 0.88, label: "30분 이내 POS 업데이트" },
    { maxAgeMin: 120, score: 0.75, label: "2시간 이내 POS 업데이트" },
    { maxAgeMin: 1440, score: 0.5, label: "하루 이내 POS 업데이트" },
    { maxAgeMin: Infinity, score: 0.35, label: "하루 이상 지난 POS 값" },
  ],
  MERCHANT_CONFIRMED: [
    { maxAgeMin: 30, score: 0.85, label: "30분 이내 점주 확인" },
    { maxAgeMin: 120, score: 0.7, label: "2시간 이내 점주 확인" },
    { maxAgeMin: 1440, score: 0.5, label: "하루 이내 점주 확인" },
    { maxAgeMin: Infinity, score: 0.35, label: "하루 이상 지난 점주 확인" },
  ],
  AGENT_RECEIVING: [
    { maxAgeMin: 30, score: 0.85, label: "30분 이내 입고 반영" },
    { maxAgeMin: 120, score: 0.7, label: "2시간 이내 입고 반영" },
    { maxAgeMin: 1440, score: 0.5, label: "하루 이내 입고 반영" },
    { maxAgeMin: Infinity, score: 0.35, label: "하루 이상 지난 입고 값" },
  ],
  CSV_UPLOAD: [
    { maxAgeMin: 120, score: 0.65, label: "2시간 이내 CSV 업로드" },
    { maxAgeMin: 1440, score: 0.5, label: "하루 이내 CSV 업로드" },
    { maxAgeMin: 4320, score: 0.4, label: "하루 이상 지난 CSV 값" },
    { maxAgeMin: Infinity, score: 0.3, label: "3일 이상 지난 CSV 값" },
  ],
  MANUAL: [
    { maxAgeMin: 120, score: 0.65, label: "2시간 이내 수기 입력" },
    { maxAgeMin: 1440, score: 0.5, label: "하루 이내 수기 입력" },
    { maxAgeMin: 4320, score: 0.4, label: "하루 이상 지난 수기 입력" },
    { maxAgeMin: Infinity, score: 0.3, label: "3일 이상 지난 수기 입력" },
  ],
};

export function computeConfidence(input: ConfidenceInput): ConfidenceResult {
  const now = input.now ?? nowIso();
  const age = ageMinutes(input.observedAt, now);
  const tiers = BASE_TIERS[input.source] ?? BASE_TIERS.MANUAL;
  const tier = tiers.find((t) => age <= t.maxAgeMin) ?? tiers[tiers.length - 1];

  const factors: ConfidenceFactor[] = [{ label: tier.label, delta: tier.score, kind: "BASE" }];
  let score = tier.score;

  // A single remaining unit is the one most likely to have just walked out the door.
  if (input.quantity === 1) {
    score -= 0.05;
    factors.push({ label: "마지막 1개 (수량 1)", delta: -0.05, kind: "PENALTY" });
  }

  const connector = input.connectorStatus ?? "HEALTHY";
  if (connector === "DEGRADED") {
    score -= 0.15;
    factors.push({ label: "연동 상태 불안정 (degraded)", delta: -0.15, kind: "PENALTY" });
  } else if (connector === "NONE") {
    score -= 0.2;
    factors.push({ label: "실시간 연동 없음", delta: -0.2, kind: "PENALTY" });
  }

  score = clamp(round2(score));

  return {
    score,
    bucket: bucketFor(score),
    factors,
    ageMinutes: age,
    sourceLabel: SOURCE_LABELS[input.source] ?? input.source,
    freshnessLabel: `${formatAgeKo(input.observedAt, now)} ${SOURCE_SHORT_LABELS[input.source] ?? input.source}`,
  };
}

/**
 * P(available) for a *specific* requested quantity.
 * Zero available units means zero — no amount of freshness makes stock appear.
 */
export function availabilityProbability(
  availableQuantity: number,
  confidence: ConfidenceResult,
  requestedQuantity = 1,
): number {
  if (availableQuantity < requestedQuantity) return 0;
  return confidence.score;
}

export function bucketFor(score: number): ConfidenceBucket {
  if (score >= 0.8) return "HIGH";
  if (score >= 0.55) return "MEDIUM";
  return "LOW";
}

export const BUCKET_LABELS: Record<ConfidenceBucket, string> = {
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
};

export function formatProbability(p: number): string {
  return `${Math.round(p * 100)}%`;
}

function clamp(n: number): number {
  return Math.min(MAX_SCORE, Math.max(MIN_SCORE, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
