import { beforeAll, describe, expect, it } from "vitest";
import {
  computeSuggestedQuantity,
  detectStockoutRisks,
  getStockoutRisk,
} from "@/lib/merchant/operations";
import {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  draftPurchaseOrder,
  getPurchaseOrderView,
  receivePurchaseOrder,
  sendPurchaseOrder,
} from "@/lib/merchant/purchase-orders";
import { getAvailability, setOnHandQuantity } from "@/lib/inventory/availability";

const STORE = "store_1";
const SHIRT = "p_shirt_ox_wh_m";
const OWNER = "user_owner_1";
const STAFF = "user_staff_1";

describe("suggested quantity", () => {
  it("fills to target stock", () => {
    expect(computeSuggestedQuantity(11, 1, 5)).toBe(10);
  });

  it("never orders below the supplier minimum", () => {
    expect(computeSuggestedQuantity(8, 6, 5)).toBe(5);
  });

  it("never orders zero", () => {
    expect(computeSuggestedQuantity(4, 9, 1)).toBe(1);
  });
});

describe("the reorder story the demo tells", () => {
  beforeAll(() => {
    // The state right after the customer walks out with the shirt.
    setOnHandQuantity(STORE, SHIRT, 1, "픽업 완료 시뮬레이션");
  });

  it("explains the stockout with numbers the server computed", () => {
    const risk = getStockoutRisk(STORE, SHIRT);
    expect(risk).not.toBeNull();
    expect(risk!.onHand).toBe(1);
    expect(risk!.salesVelocityPerDay).toBe(0.5);
    expect(risk!.velocityWindowDays).toBe(14);
    expect(risk!.daysOfCover).toBe(2);
    expect(risk!.leadTimeDays).toBe(3);
    expect(risk!.suggestedQuantity).toBe(10);
    expect(risk!.reorderPoint).toBe(2);
    expect(risk!.estimatedCost).toBe(10 * risk!.unitCost);
    // days of cover under lead time is the whole reason this is urgent
    expect(["HIGH", "CRITICAL"]).toContain(risk!.riskLevel);
    expect(risk!.reason).toContain("1");
    expect(risk!.reason).toContain("3");
  });

  it("surfaces the shirt in the store-wide sweep", () => {
    const risks = detectStockoutRisks(STORE);
    expect(risks.some((r) => r.productId === SHIRT)).toBe(true);
  });
});

describe("purchase order lifecycle", () => {
  let poId = "";

  it("drafts once, no matter how many times the button is pressed", () => {
    const first = draftPurchaseOrder({ storeId: STORE, productId: SHIRT, merchantUserId: OWNER });
    const second = draftPurchaseOrder({ storeId: STORE, productId: SHIRT, merchantUserId: OWNER });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(second.purchaseOrder!.id).toBe(first.purchaseOrder!.id);

    poId = first.purchaseOrder!.id;
    const po = first.purchaseOrder!;
    expect(po.status).toBe("DRAFT");
    expect(po.proposedBy).toBe("MERCHANT_AGENT");
    expect(po.approvedBy).toBeNull();
    expect(po.items[0].quantity).toBe(10);
    expect(po.totalCost).toBe(po.items[0].quantity * po.items[0].unitCost);
    // the arithmetic is written down, not implied
    expect(po.evidence?.formula).toContain("10");
    expect(po.evidence?.leadTimeDays).toBe(3);
  });

  it("refuses approval from a non-owner", () => {
    const denied = approvePurchaseOrder(poId, STAFF);
    expect(denied.ok).toBe(false);
    expect(denied.error).toBeTruthy();
    expect(getPurchaseOrderView(poId)!.status).toBe("DRAFT");
  });

  it("refuses to skip straight to sending", () => {
    const skipped = sendPurchaseOrder(poId, OWNER);
    expect(skipped.ok).toBe(false);
    expect(getPurchaseOrderView(poId)!.status).toBe("DRAFT");
  });

  it("moves DRAFT → APPROVED → SENT → RECEIVED with the owner's clicks", () => {
    const approved = approvePurchaseOrder(poId, OWNER);
    expect(approved.ok).toBe(true);
    expect(approved.purchaseOrder!.status).toBe("APPROVED");
    expect(approved.purchaseOrder!.approvedBy).toBe(OWNER);

    const sent = sendPurchaseOrder(poId, OWNER);
    expect(sent.ok).toBe(true);
    expect(sent.purchaseOrder!.status).toBe("SENT");
    expect(sent.purchaseOrder!.transportMode).toBe("SIMULATED");

    const before = getAvailability(STORE, SHIRT);
    const received = receivePurchaseOrder(poId, OWNER);
    expect(received.ok).toBe(true);
    expect(received.purchaseOrder!.status).toBe("RECEIVED");

    const after = getAvailability(STORE, SHIRT);
    expect(after.onHand).toBe(before.onHand + 10);
    // receiving re-stamps the observation, so the shelf count is trusted again
    expect(new Date(after.observedAt).getTime()).toBeGreaterThan(
      new Date(before.observedAt).getTime(),
    );
    expect(after.source).toBe("AGENT_RECEIVING");
  });

  it("leaves an audit trail for every transition", () => {
    const po = getPurchaseOrderView(poId)!;
    const transitions = po.events.map((e) => e.toStatus);
    expect(transitions).toEqual(["DRAFT", "APPROVED", "SENT", "RECEIVED"]);
    for (const event of po.events.slice(1)) {
      expect(event.actorUserId).toBe(OWNER);
    }
  });

  it("refuses to cancel an order that already arrived", () => {
    const cancelled = cancelPurchaseOrder(poId, OWNER, "테스트");
    expect(cancelled.ok).toBe(false);
    expect(getPurchaseOrderView(poId)!.status).toBe("RECEIVED");
  });
});
