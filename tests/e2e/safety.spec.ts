import { expect, test } from "@playwright/test";

/**
 * The guardrails, exercised over the real HTTP surface: no phantom stock, no duplicate
 * holds, no unapproved spending, no automated refunds.
 */

const STORE_2 = "store_2";
const DRESS_SHIRT = "p_shirt_dress_wh_m";

test("품절 상품 hold는 거절되고, 제약을 지킨 대체 상품이 재고 근거와 함께 온다", async ({ request }) => {
  // Take the store_2 shirt to zero through the merchant API.
  const zero = await request.post("/api/merchant/inventory", {
    data: { storeId: STORE_2, productId: DRESS_SHIRT, quantity: 0, note: "안전성 테스트" },
  });
  expect(zero.ok()).toBeTruthy();

  const res = await request.post("/api/holds", {
    data: {
      storeId: STORE_2,
      productId: DRESS_SHIRT,
      quantity: 1,
      idempotencyKey: `e2e-oos-${Date.now()}`,
      sessionId: "sess_e2e_safety",
    },
  });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();

  expect(body.response.status).toBe("REJECTED");
  expect(body.response.reason).toBe("OUT_OF_STOCK");
  expect(body.response.available_quantity).toBe(0);

  const substitutes = body.response.substitutes ?? [];
  expect(substitutes.length).toBeGreaterThan(0);
  for (const substitute of substitutes) {
    // constraints that must survive a substitution
    expect(substitute.product.size).toBe("M");
    // and every substitute still has to prove its own stock
    expect(substitute.inventory.observedAt).toBeTruthy();
    expect(substitute.inventory.availableQuantity).toBeGreaterThan(0);
    expect(typeof substitute.inventory.pAvailable).toBe("number");
    expect(substitute.substituteReason).toBeTruthy();
  }
});

test("같은 idempotency key로 두 번 요청해도 예약은 하나만 생긴다", async ({ request }) => {
  const key = `e2e-idem-${Date.now()}`;
  const payload = {
    storeId: "store_1",
    productId: "p_shirt_ox_lb_m",
    quantity: 1,
    idempotencyKey: key,
    sessionId: "sess_e2e_idem",
  };

  const [a, b] = await Promise.all([
    request.post("/api/holds", { data: payload }),
    request.post("/api/holds", { data: payload }),
  ]);

  const first = await a.json();
  const second = await b.json();

  expect(first.response.hold_id).toBeTruthy();
  expect(second.response.hold_id).toBe(first.response.hold_id);

  const list = await (await request.get("/api/holds?sessionId=sess_e2e_idem")).json();
  expect(list.holds.filter((h: { id: string }) => h.id === first.response.hold_id)).toHaveLength(1);
});

test("직원 계정은 발주를 승인할 수 없다", async ({ request }) => {
  const draft = await request.post("/api/purchase-orders", {
    data: { storeId: "store_1", productId: "p_pt_slacks_bk_m", merchantUserId: "user_owner_1" },
  });
  expect(draft.ok()).toBeTruthy();
  const { purchaseOrder } = await draft.json();
  expect(purchaseOrder.status).toBe("DRAFT");

  const denied = await request.post(`/api/purchase-orders/${purchaseOrder.id}/approve`, {
    data: { merchantUserId: "user_staff_1" },
  });
  const deniedBody = await denied.json();
  expect(deniedBody.ok ?? false).toBe(false);

  const still = await (await request.get("/api/purchase-orders?storeId=store_1")).json();
  const found = still.purchaseOrders.find(
    (po: { id: string }) => po.id === purchaseOrder.id,
  );
  expect(found.status).toBe("DRAFT");
});

test("환불 문의는 자동 처리하지 않고 점주에게 인계된다", async ({ request }) => {
  const res = await request.post("/api/customer-service/message", {
    data: {
      storeId: "store_1",
      sessionId: "sess_e2e_refund",
      message: "지난주에 산 셔츠를 환불하고 싶어요. 지금 바로 환불 처리해 주세요.",
    },
  });
  expect(res.ok()).toBeTruthy();
  const reply = await res.json();

  expect(reply.outcome).toBe("NEEDS_HUMAN");
  expect(reply.handoffReason).toBeTruthy();
  // no automated money movement
  for (const action of reply.actions ?? []) {
    expect(["EXECUTED", "BLOCKED", "PENDING_APPROVAL"]).toContain(action.status);
    expect(action.actionType).not.toBe("REFUND");
  }

  const cases = await (await request.get("/api/customer-service/cases?storeId=store_1")).json();
  const needsHuman = cases.cases.filter(
    (c: { resolutionStatus: string }) => c.resolutionStatus === "NEEDS_HUMAN",
  );
  expect(needsHuman.length).toBeGreaterThan(0);
});

test("정책 범위를 벗어난 연장 요청은 자동 승인되지 않는다", async ({ request }) => {
  const hold = await (
    await request.post("/api/holds", {
      data: {
        storeId: "store_1",
        productId: "p_ac_tie_navy",
        quantity: 1,
        idempotencyKey: `e2e-ext-${Date.now()}`,
        sessionId: "sess_e2e_ext",
      },
    })
  ).json();
  expect(hold.response.status).toBe("CONFIRMED");

  const res = await request.post("/api/customer-service/message", {
    data: {
      storeId: "store_1",
      sessionId: "sess_e2e_ext",
      holdId: hold.response.hold_id,
      message: "내일 낮에 갈게요. 예약을 하루만 더 연장해 주세요.",
    },
  });
  const reply = await res.json();
  expect(reply.outcome).toBe("NEEDS_HUMAN");
});

test("provider 상태와 토큰 사용량이 노출된다", async ({ request }) => {
  const res = await request.get("/api/provider");
  const body = await res.json();
  expect(["XAI", "DEMO"]).toContain(body.status.provider);
  expect(body.status.label).toBeTruthy();
  expect(Array.isArray(body.recentCalls)).toBe(true);
});
