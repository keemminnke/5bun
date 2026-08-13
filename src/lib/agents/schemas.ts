import { z } from "zod";

/**
 * The validation boundary for everything a model produces.
 *
 * Nothing that came out of an LLM is used before it has passed one of these schemas.
 * On failure the caller runs its deterministic fallback instead — see `provider.ts`.
 * The JSON Schemas below are what we hand to xAI Structured Outputs, so they follow
 * the strict-mode rules: every property listed in `required`, `additionalProperties:false`,
 * and optionality expressed as a nullable type rather than an absent key.
 */

export type JsonSchema = Record<string, unknown>;
export type SchemaSpec = { name: string; schema: JsonSchema };

function nullableString(description: string): JsonSchema {
  return { type: ["string", "null"], description };
}

function nullableNumber(description: string): JsonSchema {
  return { type: ["number", "null"], description };
}

function object(properties: Record<string, JsonSchema>): JsonSchema {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

/* ───────────────────────────── consumer: intent ───────────────────────────── */

/**
 * What the model is allowed to return for a search query. Note `neededByTime` is a
 * wall-clock "HH:MM" and never a date: the ISO timestamp is computed server-side from
 * the Seoul clock, so a hallucinated date can never reach a hold.
 */
export const SearchIntentDraftSchema = z.object({
  category: z.string().nullable(),
  color: z.string().nullable(),
  size: z.string().nullable(),
  gender: z.string().nullable(),
  maxPrice: z.number().nullable(),
  minPrice: z.number().nullable(),
  location: z.string().nullable(),
  neededByTime: z.string().nullable(),
  occasion: z.string().nullable(),
  keywords: z.array(z.string()),
  notes: z.string().nullable(),
});
export type SearchIntentDraft = z.infer<typeof SearchIntentDraftSchema>;

export const SEARCH_INTENT_SCHEMA: SchemaSpec = {
  name: "search_intent",
  schema: object({
    category: nullableString(
      "SHIRT | TSHIRT | KNIT | JACKET | PANTS | SHOES | DRESS | ACCESSORY 중 하나, 없으면 null",
    ),
    color: nullableString("한국어 표준 색상명 (화이트, 블랙, 아이보리, 네이비, 그레이, 베이지 …)"),
    size: nullableString("XS | S | M | L | XL | XXL 또는 신발 mm 숫자"),
    gender: nullableString("MEN | WOMEN | UNISEX"),
    maxPrice: nullableNumber("상한 예산 (KRW 정수). 사용자가 말한 금액만, 추정 금지"),
    minPrice: nullableNumber("하한 예산 (KRW 정수)"),
    location: nullableString("사용자가 말한 지역/랜드마크 (예: 성수)"),
    neededByTime: nullableString("필요 시각 'HH:MM' 24시간제. 날짜는 서버가 계산하므로 시각만"),
    occasion: nullableString("면접, 결혼식, 출근 등"),
    keywords: {
      type: "array",
      items: { type: "string" },
      description: "검색에 쓸 핵심 단어",
    },
    notes: nullableString("그 외 참고할 요구사항"),
  }),
};

/* ───────────────────────────── consumer: summary ──────────────────────────── */

export const OfferSummarySchema = z.object({ summary: z.string().min(1) });

export const OFFER_SUMMARY_SCHEMA: SchemaSpec = {
  name: "offer_summary",
  schema: object({
    summary: {
      type: "string",
      description:
        "한국어 1~3문장. 입력 JSON에 있는 숫자만 그대로 인용하고 어떤 수치도 새로 만들지 말 것",
    },
  }),
};

/* ───────────────────────────── merchant: prose ────────────────────────────── */

export const MorningBriefProseSchema = z.object({
  headline: z.string().min(1),
  narrative: z.string().min(1),
});

export const MORNING_BRIEF_SCHEMA: SchemaSpec = {
  name: "morning_brief_prose",
  schema: object({
    headline: { type: "string", description: "한국어 한 문장 요약 (40자 내외)" },
    narrative: { type: "string", description: "한국어 2~4문장. 주어진 숫자만 인용" },
  }),
};

export const StockoutExplanationSchema = z.object({ explanation: z.string().min(1) });

export const STOCKOUT_EXPLANATION_SCHEMA: SchemaSpec = {
  name: "stockout_explanation",
  schema: object({
    explanation: {
      type: "string",
      description: "한국어 2~3문장. 재고·판매속도·리드타임·발주 수량을 주어진 값 그대로 설명",
    },
  }),
};

/* ─────────────────────── customer service: classification ─────────────────── */

/** Shared with S5 so the CS classifier validates its model output the same way. */
export const CustomerIntentDraftSchema = z.object({
  category: z.string(),
  requestedUntilText: z.string().nullable(),
  wantsHuman: z.boolean(),
  confidence: z.number(),
});
export type CustomerIntentDraft = z.infer<typeof CustomerIntentDraftSchema>;

export const CUSTOMER_INTENT_SCHEMA: SchemaSpec = {
  name: "customer_intent",
  schema: object({
    category: {
      type: "string",
      description:
        "PRE_PURCHASE | HOLD_STATUS | PICKUP | EXTENSION | CANCELLATION | REFUND | COMPLAINT | POLICY | OTHER",
    },
    requestedUntilText: nullableString("고객이 말한 시각 'HH:MM' 24시간제, 없으면 null"),
    wantsHuman: { type: "boolean", description: "사람 상담원을 명시적으로 요청했는가" },
    confidence: { type: "number", description: "0.0 ~ 1.0 분류 확신도" },
  }),
};

/** Zod parse helper for callers that prefer a nullable result over an exception. */
export function safeParseWith<T>(schema: z.ZodType<T>, raw: unknown): T | null {
  const result = schema.safeParse(raw);
  return result.success ? result.data : null;
}
