import { spawn } from "node:child_process";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { getAvailability, setOnHandQuantity } from "@/lib/inventory/availability";
import { isoPlusMinutes } from "@/lib/time";

const STORE = "store_1";
/** A product outside the hero story so this test never disturbs the demo narrative. */
const PRODUCT = "p_tee_bk_m";

type ChildResult = {
  ok: boolean;
  status?: string;
  holdId?: string | null;
  reason?: string;
  error?: string;
};

function runCompetitor(args: string[]): Promise<ChildResult> {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ["--import", "tsx", path.join(process.cwd(), "tests/helpers/hold-race-child.ts"), ...args],
      {
        cwd: process.cwd(),
        env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? "./data/test.db" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", () => {
      try {
        resolve(JSON.parse(out.trim()) as ChildResult);
      } catch {
        resolve({ ok: false, error: `unparsable output: ${out}\n${err}` });
      }
    });
  });
}

describe("two shoppers, one shirt", () => {
  beforeAll(() => {
    setOnHandQuantity(STORE, PRODUCT, 1, "동시성 테스트 준비");
  });

  it("reserves the last unit exactly once across two processes", async () => {
    const availableBefore = getAvailability(STORE, PRODUCT).available;
    expect(availableBefore).toBe(1);

    const requestedUntil = isoPlusMinutes(90);
    // Give both processes time to boot, then have them start at the same instant.
    const startAt = Date.now() + 4000;

    const [a, b] = await Promise.all([
      runCompetitor([
        String(startAt),
        STORE,
        PRODUCT,
        "sess_race_a",
        "race-key-a",
        requestedUntil,
      ]),
      runCompetitor([
        String(startAt),
        STORE,
        PRODUCT,
        "sess_race_b",
        "race-key-b",
        requestedUntil,
      ]),
    ]);

    expect(a.ok, a.error).toBe(true);
    expect(b.ok, b.error).toBe(true);

    const statuses = [a.status, b.status].sort();
    const winners = statuses.filter((s) => s === "CONFIRMED" || s === "PENDING_MERCHANT");
    const losers = statuses.filter((s) => s === "REJECTED");

    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);

    // And the ledger agrees: one unit reserved, nothing left to promise.
    const after = getAvailability(STORE, PRODUCT);
    expect(after.reserved).toBe(1);
    expect(after.available).toBe(0);
    expect(after.pAvailable).toBe(0);
  }, 40_000);
});
