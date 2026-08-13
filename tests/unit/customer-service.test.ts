import { beforeAll, describe, expect, it } from "vitest";
import { evaluateCancellation, evaluateHoldExtension, getStorePolicy } from "@/lib/customer/policies";
import {
  classifyCustomerIntentSync,
  getCaseView,
  handleCustomerMessage,
  maskPii,
  parseRequestedTime,
} from "@/lib/customer/service";
import { getHoldView, requestHold } from "@/lib/holds/service";
import { setOnHandQuantity } from "@/lib/inventory/availability";
import { uuid } from "@/lib/ids";
import { isoPlusMinutes, nowIso, seoulTodayAt } from "@/lib/time";
import type { HoldView } from "@/lib/types";

const NOW = "2026-08-12T09:00:00.000Z"; // 18:00 Seoul — store_1 open until 21:00

function makeHold(overrides: Partial<HoldView> = {}): HoldView {
  const base = {
    status: "CONFIRMED",
    expiresAt: seoulTodayAt("20:00", NOW),
    requestedUntil: seoulTodayAt("20:00", NOW),
    extensionCount: 0,
    quantity: 1,
  };
  return { ...(base as unknown as HoldView), ...overrides } as HoldView;
}

describe("the demo message is understood", () => {
  const MESSAGE = "면접이 늦어져서 8시 30분에 갈 것 같아요. 예약을 30분 연장할 수 있나요?";

  it("is classified as an extension request for 20:30", () => {
    const intent = classifyCustomerIntentSync(MESSAGE, {
      now: NOW,
      currentUntil: seoulTodayAt("20:00", NOW),
    });
    expect(intent.category).toBe("EXTENSION");
    expect(intent.requestedUntil).toBe(seoulTodayAt("20:30", NOW));
    expect(intent.confidence).toBeGreaterThanOrEqual(0.55);
    expect(intent.wantsHuman).toBe(false);
  });

  it("also understands a purely relative ask", () => {
    const parsed = parseRequestedTime("30분만 더 연장해 주세요", {
      now: NOW,
      currentUntil: seoulTodayAt("20:00", NOW),
    });
    expect(parsed?.iso).toBe(seoulTodayAt("20:30", NOW));
  });

  it("resolves day-scale asks so the policy engine can reject them", () => {
    // "하루만 더" is hopeless against a 60분 policy — but it has to reach the policy check
    // to be refused and handed off, rather than dead-ending in "몇 시까지요?".
    const anchor = seoulTodayAt("20:00", NOW);
    const intent = classifyCustomerIntentSync("예약을 하루만 더 연장해 주세요.", {
      now: NOW,
      currentUntil: anchor,
    });
    expect(intent.category).toBe("EXTENSION");
    expect(intent.requestedUntil).toBe(new Date(Date.parse(anchor) + 86_400_000).toISOString());

    const decision = evaluateHoldExtension({
      storeId: "store_1",
      hold: makeHold(),
      requestedUntil: intent.requestedUntil!,
      now: NOW,
    });
    expect(decision.allowed).toBe(false);
  });

  it("routes refunds and human requests away from automation", () => {
    expect(classifyCustomerIntentSync("환불해 주세요", { now: NOW }).category).toBe("REFUND");
    expect(classifyCustomerIntentSync("사람이랑 통화하고 싶어요", { now: NOW }).wantsHuman).toBe(true);
  });
});

describe("hold extension policy", () => {
  it("allows the demo case: +30분, first extension, before closing", () => {
    const decision = evaluateHoldExtension({
      storeId: "store_1",
      hold: makeHold(),
      requestedUntil: seoulTodayAt("20:30", NOW),
      now: NOW,
    });
    expect(decision.allowed).toBe(true);
    expect(decision.policyId).toBe("pol_store_1_extension");
    expect(decision.approvedText).toContain("60분");
  });

  it("refuses more than the approved 60분", () => {
    const decision = evaluateHoldExtension({
      storeId: "store_1",
      hold: makeHold(),
      requestedUntil: seoulTodayAt("21:30", NOW),
      now: NOW,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBeTruthy();
  });

  it("refuses a second extension", () => {
    const decision = evaluateHoldExtension({
      storeId: "store_1",
      hold: makeHold({ extensionCount: 1 }),
      requestedUntil: seoulTodayAt("20:30", NOW),
      now: NOW,
    });
    expect(decision.allowed).toBe(false);
  });

  it("refuses to run past closing time", () => {
    const decision = evaluateHoldExtension({
      storeId: "store_1",
      hold: makeHold({ expiresAt: seoulTodayAt("20:45", NOW) }),
      requestedUntil: seoulTodayAt("21:15", NOW),
      now: NOW,
    });
    expect(decision.allowed).toBe(false);
  });

  it("refuses to extend a hold that is already finished", () => {
    const decision = evaluateHoldExtension({
      storeId: "store_1",
      hold: makeHold({ status: "PICKED_UP" }),
      requestedUntil: seoulTodayAt("20:30", NOW),
      now: NOW,
    });
    expect(decision.allowed).toBe(false);
  });

  it("hands off entirely for a store whose policy is not auto-approvable", () => {
    const decision = evaluateHoldExtension({
      storeId: "store_3",
      hold: makeHold({ expiresAt: seoulTodayAt("18:30", NOW) }),
      requestedUntil: seoulTodayAt("19:00", NOW),
      now: NOW,
    });
    expect(decision.allowed).toBe(false);
    expect(decision.policyId).toBe("pol_store_3_extension");
  });

  it("only ever quotes merchant-approved policy text", () => {
    const policy = getStorePolicy("store_1", "HOLD_EXTENSION");
    expect(policy?.approvedBy).toBe("user_owner_1");
    const decision = evaluateHoldExtension({
      storeId: "store_1",
      hold: makeHold(),
      requestedUntil: seoulTodayAt("20:30", NOW),
      now: NOW,
    });
    expect(decision.approvedText).toBe(policy?.approvedText);
  });

  it("allows a free cancellation before pickup time", () => {
    const decision = evaluateCancellation({ storeId: "store_1", hold: makeHold(), now: NOW });
    expect(decision.allowed).toBe(true);
  });
});

describe("privacy", () => {
  it("masks identifiers before they cross the model boundary", () => {
    const masked = maskPii("연락처는 010-1234-5678, 메일은 hong@example.com 입니다.");
    expect(masked).not.toContain("1234-5678");
    expect(masked).not.toContain("hong@example.com");
  });
});

describe("handling a real conversation", () => {
  let holdId = "";

  beforeAll(() => {
    setOnHandQuantity("store_1", "p_ac_belt_bk", 4, "고객 응대 테스트 준비");
    const response = requestHold(
      {
        request_id: uuid(),
        type: "HOLD_REQUEST",
        store_id: "store_1",
        product_id: "p_ac_belt_bk",
        quantity: 1,
        requested_until: isoPlusMinutes(60),
        inventory_observed_at: null,
        session_id: "sess_cs_test",
      },
      { idempotencyKey: `cs-test-${Date.now()}` },
    );
    holdId = response.hold_id ?? "";
  });

  it("extends the hold when the policy allows, and says so with its evidence", async () => {
    expect(holdId).toBeTruthy();
    const before = getHoldView(holdId)!;

    const reply = await handleCustomerMessage({
      storeId: "store_1",
      sessionId: "sess_cs_test",
      holdId,
      message: "조금 늦을 것 같아요. 예약을 30분만 연장할 수 있을까요?",
    });

    expect(reply.outcome).toBe("AUTO_RESOLVED");
    expect(reply.category).toBe("EXTENSION");
    expect(reply.grounding.some((g) => g.kind === "POLICY")).toBe(true);
    expect(reply.grounding.some((g) => g.kind === "HOLD")).toBe(true);
    expect(reply.actions.length).toBeGreaterThan(0);

    const after = getHoldView(holdId)!;
    expect(new Date(after.expiresAt).getTime()).toBe(
      new Date(before.expiresAt).getTime() + 30 * 60_000,
    );
    expect(after.extensionCount).toBe(1);

    // the case is auditable
    const view = getCaseView(reply.caseId!);
    expect(view).not.toBeNull();
    expect(view!.actions.length).toBeGreaterThan(0);
    expect(view!.messages.some((m) => m.senderType === "AGENT")).toBe(true);
  });

  it("never refunds by itself", async () => {
    const reply = await handleCustomerMessage({
      storeId: "store_1",
      sessionId: "sess_cs_refund",
      message: "이거 마음에 안 들어요. 지금 바로 환불해 주세요.",
    });
    expect(reply.outcome).toBe("NEEDS_HUMAN");
    expect(reply.handoffReason).toBeTruthy();
    expect(reply.category).toBe("REFUND");
  });

  it("hands over immediately when the customer asks for a person", async () => {
    const reply = await handleCustomerMessage({
      storeId: "store_1",
      sessionId: "sess_cs_human",
      message: "그냥 사장님이랑 직접 통화하고 싶어요.",
    });
    expect(reply.outcome).toBe("NEEDS_HUMAN");
  });

  it("answers a stock question only from a dated snapshot", async () => {
    const reply = await handleCustomerMessage({
      storeId: "store_1",
      sessionId: "sess_cs_stock",
      message: "흰색 M 셔츠 지금 재고 있나요?",
    });
    const inventory = reply.grounding.filter((g) => g.kind === "INVENTORY");
    expect(inventory.length).toBeGreaterThan(0);
    for (const fact of inventory) {
      expect(fact.observedAt).toBeTruthy();
      expect(new Date(fact.observedAt!).getTime()).toBeLessThanOrEqual(Date.parse(nowIso()) + 1000);
    }
  });
});
