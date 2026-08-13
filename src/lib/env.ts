/** Env access with demo-safe defaults. No secret ever reaches the client bundle. */

let loaded = false;

/** For `tsx` scripts (Next loads .env files itself). Node 22's loadEnvFile, no dep. */
export function loadEnvFiles(): void {
  if (loaded) return;
  loaded = true;
  for (const file of [".env", ".env.local"]) {
    try {
      (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile(file);
    } catch {
      // absent or unreadable — the prototype is designed to run with no env at all
    }
  }
}

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getEnv() {
  const apiKey = process.env.XAI_API_KEY?.trim() ?? "";
  return {
    xaiApiKey: apiKey,
    hasXai: apiKey.length > 0,
    xaiModel: process.env.XAI_MODEL?.trim() || "grok-4.3",
    xaiBaseUrl: process.env.XAI_BASE_URL?.trim() || "https://api.x.ai/v1",
    maxOutputTokens: num(process.env.AGENT_MAX_OUTPUT_TOKENS, 1200),
    maxCallsPerRequest: num(process.env.AGENT_MAX_CALLS_PER_REQUEST, 4),
    agentTimeoutMs: num(process.env.AGENT_TIMEOUT_MS, 20_000),
    holdDefaultMinutes: num(process.env.HOLD_DEFAULT_MINUTES, 120),
    holdMaxSnapshotAgeMinutes: num(process.env.HOLD_MAX_SNAPSHOT_AGE_MINUTES, 120),
  };
}

export type Env = ReturnType<typeof getEnv>;
