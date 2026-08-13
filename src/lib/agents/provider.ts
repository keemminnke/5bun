import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentCallLogs, type AgentCallLog } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { newId } from "@/lib/ids";
import { nowIso } from "@/lib/time";
import type { AgentUsage, ProviderStatus } from "@/lib/types";
import type { SchemaSpec } from "@/lib/agents/schemas";

/**
 * One interface, two providers.
 *
 * xAI (grok) *structures language*: it turns a sentence into fields and turns
 * server-computed numbers into prose. The Demo Agent — deterministic TypeScript in
 * `consumer.ts` / `merchant.ts` — does the same job with rules. Every call carries its
 * own fallback, so a missing key, a 401, an empty balance or a slow network downgrades
 * the wording, never the demo.
 */

export const DEMO_MODEL = "demo-agent";

export type AgentName = "CONSUMER_AGENT" | "MERCHANT_AGENT" | "CUSTOMER_SERVICE_AGENT";

const AGENT_NAMES: readonly string[] = [
  "CONSUMER_AGENT",
  "MERCHANT_AGENT",
  "CUSTOMER_SERVICE_AGENT",
];

export type CallOptions = {
  agent: AgentName;
  requestKind: string;
  system: string;
  user: string;
  /** JSON schema for xAI Structured Outputs. Omit for a plain-text completion. */
  schema?: SchemaSpec;
  maxOutputTokens?: number;
};

export function getProviderStatus(): ProviderStatus {
  const env = getEnv();
  if (env.hasXai) {
    return {
      provider: "XAI",
      model: env.xaiModel,
      configured: true,
      label: `xAI · ${env.xaiModel}`,
      detail:
        "문장 구성만 모델이 담당합니다. 재고 수량·확률·가격·정책 판단은 모두 서버 코드가 계산합니다.",
    };
  }
  return {
    provider: "DEMO",
    model: DEMO_MODEL,
    configured: false,
    label: "Demo Agent · 결정적 규칙 엔진",
    detail:
      "XAI_API_KEY가 없어 규칙 기반 데모 에이전트로 동작합니다. 파싱·요약 문장까지 모두 코드에서 생성되며 결과 수치는 동일합니다.",
  };
}

function demoUsage(latencyMs: number, error: string | null): AgentUsage {
  return {
    provider: "DEMO",
    model: DEMO_MODEL,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    costInUsdTicks: null,
    latencyMs,
    // `provider: "DEMO"` already says the rules wrote this sentence. This flag means
    // something *went wrong*: a key was configured and we degraded anyway. Running with
    // no key is the intended mode, not a fallback, and must not be reported as one.
    fellBackToDemo: getEnv().hasXai,
    error,
  };
}

/**
 * Calls xAI with Structured Outputs when XAI_API_KEY is set, otherwise runs `fallback`.
 * ALWAYS falls back on any error (missing key, 401, 429, credit, timeout, bad schema)
 * and records the failure. Writes exactly one `agent_call_logs` row per call.
 *
 * `parse` is how a model response becomes `T`; it must throw when the payload is not
 * trustworthy (every caller in this repo passes a Zod parser). Without it a structured
 * response is returned as-is, which is only safe for schemas the caller already trusts.
 */
export async function callAgent<T>(
  opts: CallOptions & { fallback: () => T; parse?: (raw: unknown) => T },
): Promise<{ data: T; usage: AgentUsage }> {
  const env = getEnv();
  const started = Date.now();

  if (!env.hasXai) {
    const data = opts.fallback();
    const usage = demoUsage(Date.now() - started, null);
    logAgentCall(usage, opts.agent, opts.requestKind);
    return { data, usage };
  }

  try {
    const { default: OpenAI } = await import("openai");
    const client = new OpenAI({
      apiKey: env.xaiApiKey,
      baseURL: env.xaiBaseUrl,
      timeout: env.agentTimeoutMs,
      // A retry storm behind a 20s budget is worse than an immediate deterministic answer.
      maxRetries: 0,
    });

    const response = await client.chat.completions.create(
      {
        model: env.xaiModel,
        max_tokens: Math.min(opts.maxOutputTokens ?? env.maxOutputTokens, env.maxOutputTokens),
        temperature: 0.2,
        messages: [
          { role: "system", content: opts.system },
          { role: "user", content: opts.user },
        ],
        response_format: opts.schema
          ? {
              type: "json_schema",
              json_schema: {
                name: opts.schema.name,
                schema: opts.schema.schema,
                strict: true,
              },
            }
          : { type: "text" },
      },
      { signal: AbortSignal.timeout(env.agentTimeoutMs) },
    );

    const content = response.choices[0]?.message?.content ?? "";
    if (!content.trim()) throw new Error("모델이 빈 응답을 반환했습니다.");

    const raw: unknown = opts.schema ? JSON.parse(content) : content;
    const data = opts.parse ? opts.parse(raw) : (raw as T);

    const usage: AgentUsage = {
      provider: "XAI",
      model: env.xaiModel,
      promptTokens: response.usage?.prompt_tokens ?? 0,
      completionTokens: response.usage?.completion_tokens ?? 0,
      totalTokens:
        response.usage?.total_tokens ??
        (response.usage?.prompt_tokens ?? 0) + (response.usage?.completion_tokens ?? 0),
      costInUsdTicks: readCostTicks(response.usage),
      latencyMs: Date.now() - started,
      fellBackToDemo: false,
      error: null,
    };
    logAgentCall(usage, opts.agent, opts.requestKind);
    return { data, usage };
  } catch (error) {
    const data = opts.fallback();
    const usage = demoUsage(Date.now() - started, `xAI 호출 실패 → 데모 폴백: ${describe(error)}`);
    logAgentCall(usage, opts.agent, opts.requestKind);
    return { data, usage };
  }
}

/** xAI reports spend inside `usage`; kept as raw integer ticks, never converted to a currency. */
function readCostTicks(usage: unknown): number | null {
  if (!usage || typeof usage !== "object") return null;
  const bag = usage as Record<string, unknown>;
  for (const key of ["cost_in_usd_ticks", "costInUsdTicks", "cost_usd_ticks", "cost"]) {
    const value = bag[key];
    if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  }
  return null;
}

function describe(error: unknown): string {
  if (error instanceof Error) {
    const status = (error as { status?: number }).status;
    return status ? `${status} ${error.message}` : error.message;
  }
  return String(error);
}

export function logAgentCall(usage: AgentUsage, agent: string, requestKind: string): void {
  try {
    db.insert(agentCallLogs)
      .values({
        id: newId("call"),
        agent: asAgentName(agent),
        provider: usage.provider,
        model: usage.model,
        requestKind,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
        costInUsdTicks: usage.costInUsdTicks,
        latencyMs: Math.round(usage.latencyMs),
        ok: usage.error === null,
        fellBackToDemo: usage.fellBackToDemo,
        error: usage.error,
        createdAt: nowIso(),
      })
      .run();
  } catch (error) {
    // Telemetry must never take the demo down with it.
    if (process.env.NODE_ENV !== "production") console.error("[agent] log failed", error);
  }
}

function asAgentName(value: string): AgentName {
  return AGENT_NAMES.includes(value) ? (value as AgentName) : "CONSUMER_AGENT";
}

export function getRecentAgentCalls(limit = 20): AgentCallLog[] {
  return db
    .select()
    .from(agentCallLogs)
    // Several calls per request land in the same millisecond; rowid keeps insert order.
    .orderBy(desc(agentCallLogs.createdAt), desc(sql`rowid`))
    .limit(Math.max(1, Math.min(200, limit)))
    .all();
}
