import { expect, test } from "@playwright/test";

/**
 * The demo script, executed. Every step below maps to a numbered step of the
 * "반드시 작동해야 하는 데모 시나리오" in the brief.
 */
test.describe.configure({ mode: "serial" });

const HERO_OFFER = "store_1:p_shirt_ox_wh_m";
let reservationUrl = "";

async function deadlineText(page: import("@playwright/test").Page): Promise<string> {
  return (await page.getByTestId("reservation-deadline").textContent()) ?? "";
}

/** "오후 8:30까지 예약됨 · 도보 7분" → minutes past the hour-12 mark, for delta checks. */
function minutesOf(label: string): number {
  const found = /(\d{1,2}):(\d{2})/.exec(label);
  if (!found) throw new Error(`no clock in deadline label: ${label}`);
  return (Number(found[1]) % 12) * 60 + Number(found[2]);
}

test("1–3. 자연어 검색 → 구조화된 의도 → 재고 확률이 붙은 결과 3건", async ({ page }) => {
  await page.goto("/");

  await page.getByTestId("example-prompt-1").click();
  await expect(page.getByTestId("search-input")).toHaveValue(/흰 셔츠/);
  await page.getByTestId("search-submit").click();

  const cards = page.getByTestId("offer-card");
  await expect(cards).toHaveCount(3, { timeout: 30_000 });

  // 2. the intent was structured, not just echoed
  const intent = page.getByTestId("intent-panel");
  await expect(intent).toContainText("화이트");
  await expect(intent).toContainText("M");
  await expect(intent).toContainText("50,000");

  // 3. every result carries the shop agent's answer, its source and its timestamp
  for (const card of await cards.all()) {
    await expect(card.getByTestId("offer-verification")).toBeVisible();
    await expect(card.getByTestId("offer-freshness")).toHaveText(/(전|방금)/);
    await expect(card.getByTestId("offer-price")).toContainText("원");
  }

  // the POS-connected shop answered live; the other two could not be checked
  const first = cards.first();
  await expect(first).toHaveAttribute("data-offer-id", HERO_OFFER);
  await expect(first.getByTestId("offer-verification")).toHaveAttribute(
    "data-status",
    "VERIFIED",
  );
  await expect(first.getByTestId("offer-verification")).toContainText("재고 확인됨");
  await expect(cards.nth(1).getByTestId("offer-verification")).toHaveAttribute(
    "data-status",
    "MERCHANT_PENDING",
  );
  await expect(cards.nth(2).getByTestId("offer-verification")).toHaveAttribute(
    "data-status",
    "UNVERIFIED",
  );

  // the 59,000원 shirt was excluded by the price constraint
  await expect(page.getByTestId("offer-card").filter({ hasText: "논아이론" })).toHaveCount(0);

  await expect(page.getByTestId("agent-summary")).toBeVisible();
});

test("4–7. hold 요청 → Merchant Agent 승인 → 예약 코드", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("example-prompt-1").click();
  await page.getByTestId("search-submit").click();
  await expect(page.getByTestId("offer-card")).toHaveCount(3, { timeout: 30_000 });

  await page.getByTestId("hold-button").first().click();

  // 5. the agent-to-agent exchange is visible, not implied
  const protocolPanel = page.getByTestId("hold-protocol");
  await expect(protocolPanel).toBeVisible({ timeout: 30_000 });
  await expect(protocolPanel).toContainText("HOLD_REQUEST");
  await expect(protocolPanel).toContainText("HOLD_RESPONSE");

  // 6–7. approved, with a deadline and a pickup code
  const result = page.getByTestId("hold-result");
  await expect(result).toHaveAttribute("data-status", "CONFIRMED");
  await expect(result).toContainText("예약");

  await page.waitForURL(/\/reservation\//, { timeout: 20_000 });
  reservationUrl = page.url();

  await expect(page.getByTestId("pickup-code")).toContainText("5B-");
  await expect(page.getByTestId("reservation-deadline")).toBeVisible();
  await expect(page.getByTestId("reservation-status")).toHaveAttribute("data-status", "CONFIRMED");
});

test("14–15. 픽업 지연 문의 → 정책 확인 후 예약 연장", async ({ page }) => {
  test.skip(!reservationUrl, "reservation not created");
  await page.goto(reservationUrl);

  const before = (await page.getByTestId("reservation-deadline").textContent()) ?? "";

  await page.getByTestId("cs-quick-0").click();
  await page.getByTestId("cs-send").click();

  const reply = page.getByTestId("cs-reply").last();
  await expect(reply).toBeVisible({ timeout: 30_000 });
  await expect(reply).toHaveAttribute("data-outcome", "AUTO_RESOLVED");

  // the answer is grounded: policy id and stock check are shown, not just prose
  const grounding = page.getByTestId("cs-grounding").last();
  await expect(grounding).toContainText("pol_store_1_extension");

  // and the deadline actually moved — by the 30 minutes that were asked for
  await expect(page.getByTestId("reservation-deadline")).not.toHaveText(before, {
    timeout: 20_000,
  });
  await expect(page.getByTestId("hold-timeline")).toContainText("연장");
  expect(minutesOf(await deadlineText(page))).toBe((minutesOf(before) + 30) % (12 * 60));
});

test("8–10. merchant dashboard에서 같은 예약을 READY → PICKED_UP", async ({ page }) => {
  await page.goto("/merchant");

  const holdRow = page.getByTestId("hold-queue-item").first();
  await expect(holdRow).toBeVisible();
  await expect(holdRow).toHaveAttribute("data-status", "CONFIRMED");

  await holdRow.getByTestId("hold-action").filter({ has: page.locator('[data-to="READY"]') }).first().click().catch(async () => {
    await holdRow.locator('[data-testid="hold-action"][data-to="READY"]').click();
  });
  await expect(
    page.getByTestId("hold-queue-item").first(),
  ).toHaveAttribute("data-status", "READY", { timeout: 20_000 });

  await page.locator('[data-testid="hold-action"][data-to="PICKED_UP"]').first().click();
  await expect(page.locator('[data-testid="hold-queue-item"][data-status="PICKED_UP"]')).toHaveCount(
    1,
    { timeout: 20_000 },
  );

  // 10. the sale moved physical stock: 2 -> 1
  const row = page.locator('[data-testid="inventory-row"][data-product-id="p_shirt_ox_wh_m"]');
  await expect(row).toContainText("1");
});

test("11–12. 품절 위험 감지 → 발주 초안 → 승인 → 발송 → 입고", async ({ page }) => {
  await page.goto("/merchant/operations");

  await expect(page.getByTestId("morning-brief")).toBeVisible();

  const risk = page.locator('[data-testid="risk-card"][data-product-id="p_shirt_ox_wh_m"]');
  await expect(risk).toBeVisible({ timeout: 20_000 });
  // evidence the server computed: 10개 제안, 2일 후 소진, 리드타임 3일
  await expect(risk.getByTestId("risk-suggested-quantity")).toContainText("10");
  await expect(risk).toContainText("3");

  await page
    .locator('[data-testid="draft-po-button"][data-product-id="p_shirt_ox_wh_m"]')
    .click();

  await page.goto("/merchant/purchase-orders");
  const po = page.getByTestId("po-card").first();
  await expect(po).toHaveAttribute("data-status", "DRAFT");
  await expect(po.getByTestId("po-formula")).toContainText("10");

  await po.locator('[data-testid="po-action"][data-action="approve"]').click();
  await expect(page.getByTestId("po-card").first()).toHaveAttribute("data-status", "APPROVED", {
    timeout: 20_000,
  });

  await page.locator('[data-testid="po-action"][data-action="send"]').first().click();
  await expect(page.getByTestId("po-card").first()).toHaveAttribute("data-status", "SENT", {
    timeout: 20_000,
  });

  await page.locator('[data-testid="po-action"][data-action="receive"]').first().click();
  await expect(page.getByTestId("po-card").first()).toHaveAttribute("data-status", "RECEIVED", {
    timeout: 20_000,
  });

  // 12. receiving raised on-hand and re-stamped the timestamp
  await page.goto("/merchant");
  const row = page.locator('[data-testid="inventory-row"][data-product-id="p_shirt_ox_wh_m"]');
  await expect(row).toContainText("11");
  await expect(row).toContainText(/(방금|분 전)/);
});

test("13. 아침 브리핑에 오늘 처리할 일이 모여 있다", async ({ page }) => {
  await page.goto("/merchant/operations");
  const brief = page.getByTestId("morning-brief");
  await expect(brief).toBeVisible();
  await expect(brief).toContainText(/재고|예약|발주|문의/);
});
