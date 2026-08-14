import { expect, test } from "@playwright/test";

/**
 * 시나리오 1·2·3 — 관광객 선물 검색, 에이전트 간 재고 협상, 동의 기반 선호 공유.
 */
test.describe.configure({ mode: "serial" });

const DRIPBAG = "store_4:p_gift_dripbag_set";
const KEYRING = "store_5:p_gift_keyring_leather";
const STICKERS = "store_6:p_gift_sticker_note_set";

const FOLLOW_UP =
  "Two coworkers. They like design and coffee, but I can't take liquids in my carry-on.";

test("시나리오 1 — 영어 선물 요청을 구조화하고, 되물은 뒤, 성수 로컬 후보 3건을 낸다", async ({
  page,
  context,
}) => {
  // Maya reads the site in English, so the example she taps is the English one.
  await context.addCookies([
    { name: "fivebun_locale", value: "en", url: "http://127.0.0.1:3100" },
  ]);
  await page.goto("/");

  await page.getByTestId("example-prompt-0").click();
  await expect(page.getByTestId("search-input")).toHaveValue(/uniquely Seongsu/i);
  await page.getByTestId("search-submit").click();

  // 아직 못 정한 것은 지어내지 않고 한 번 되묻는다
  const question = page.getByTestId("clarify-question");
  await expect(question).toBeVisible({ timeout: 30_000 });
  await expect(question).toContainText(/who is it for/i);

  await page.getByTestId("search-input").fill(FOLLOW_UP);
  await page.getByTestId("search-submit").click();

  const cards = page.getByTestId("offer-card");
  await expect(cards.first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("clarify-question")).toHaveCount(0);

  // 시나리오가 명시한 세 후보가 그 순서대로 상위에 온다
  await expect(cards.nth(0)).toHaveAttribute("data-offer-id", DRIPBAG);
  await expect(cards.nth(1)).toHaveAttribute("data-offer-id", KEYRING);
  await expect(cards.nth(2)).toHaveAttribute("data-offer-id", STICKERS);

  // 제약을 어기는 후보는 아예 나오지 않는다
  for (const forbidden of ["콜드브루", "퍼퓸", "기념품 열쇠고리"]) {
    await expect(cards.filter({ hasText: forbidden })).toHaveCount(0);
  }

  // 후보마다 상점 에이전트의 실시간 확인 결과와 마지막 확인 시각이 붙어 있다
  for (const index of [0, 1, 2]) {
    const card = cards.nth(index);
    await expect(card.getByTestId("offer-verification")).toBeVisible();
    await expect(card.getByTestId("offer-freshness")).not.toBeEmpty();
  }
  // POS가 연결된 두 곳은 그 자리에서 확인되고, CSV 매장은 확인되지 않는다
  await expect(cards.nth(0).getByTestId("offer-verification")).toHaveAttribute(
    "data-status",
    "VERIFIED",
  );
  await expect(cards.nth(2).getByTestId("offer-verification")).toHaveAttribute(
    "data-status",
    "MERCHANT_PENDING",
  );

  // 구조화된 의도에 예산과 휴대성 제약이 남아 있다
  await expect(page.getByTestId("intent-panel")).toContainText("40,000");
});

test("시나리오 2 — Consumer Agent가 Shop Agent에 재고를 묻고 2개를 예약한다", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("example-prompt-0").click();
  await page.getByTestId("search-submit").click();
  await expect(page.getByTestId("clarify-question")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("search-input").fill(FOLLOW_UP);
  await page.getByTestId("search-submit").click();

  const keyring = page.locator(`[data-testid="offer-card"][data-offer-id="${KEYRING}"]`);
  await expect(keyring).toBeVisible({ timeout: 30_000 });

  // 실물 3개 중 1개는 다른 고객이 잡고 있으므로 가용 2개
  await expect(keyring).toContainText("2");

  await keyring.locator('[data-testid="qty-increase"]').click();
  await expect(keyring.locator('[data-testid="qty-value"]')).toHaveText("2");

  await keyring.locator('[data-testid="hold-button"]').click();

  // 재고 문의 → 응답 → hold 요청 → 확정, 네 턴이 화면에 보인다
  const dialogue = page.getByTestId("agent-dialogue");
  await expect(dialogue).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("dialogue-turn")).toHaveCount(4, { timeout: 30_000 });
  await expect(dialogue).toContainText("KEYRING-SS-02");
  await expect(dialogue).toContainText("45");

  const result = page.getByTestId("hold-result");
  await expect(result).toHaveAttribute("data-status", "CONFIRMED", { timeout: 30_000 });
  await expect(page.getByTestId("hold-total")).toContainText("70,000");
  await expect(page.getByTestId("hold-pickup-guide")).toContainText("3번 출구");
  await expect(page.getByTestId("hold-reminder")).toBeVisible();

  await page.waitForURL(/\/reservation\//, { timeout: 30_000 });
  await expect(page.getByTestId("pickup-code")).toContainText("5B-");
  await expect(page.getByTestId("reservation-status")).toHaveAttribute("data-status", "CONFIRMED");
});

test("시나리오 2 — 예약 후 가용 재고가 0이 되어 더는 잡을 수 없다", async ({ request }) => {
  const res = await request.post("/api/agent/availability", {
    data: { storeId: "store_5", productId: "p_gift_keyring_leather", quantity: 1 },
  });
  expect(res.ok()).toBeTruthy();
  const { response } = await res.json();
  expect(response.on_hand).toBe(3);
  // 시드 hold 1 + 방금 예약한 2
  expect(response.reserved).toBe(3);
  expect(response.available).toBe(0);
  expect(response.quantity_ok).toBe(false);
});

test("시나리오 3 — 동의 없이는 아무것도 오가지 않는다", async ({ page }) => {
  await page.goto("/gift");

  // 공유를 꺼 둔 상대에게는 요청 자체가 만들어지지 않는다
  await page.getByTestId("subject-prof_minseo").click();
  await page.getByTestId("consent-send").click();
  await expect(page.getByTestId("consent-error")).toBeVisible({ timeout: 20_000 });

  await page.getByTestId("subject-prof_jiwon").click();
  await page.getByTestId("consent-send").click();

  const requestCard = page.getByTestId("consent-request");
  await expect(requestCard).toBeVisible({ timeout: 20_000 });
  // 요청 항목과, 절대 공유되지 않는 항목이 함께 보인다
  await expect(requestCard).toContainText(/색상|color/i);
  await expect(page.getByTestId("never-shared")).toContainText(/구매|purchase/i);

  await page.getByTestId("consent-approve").click();

  const shared = page.getByTestId("shared-signals");
  await expect(shared).toBeVisible({ timeout: 20_000 });
  await expect(shared).toContainText(/fragrance|향수/i);
  await expect(page.getByTestId("withheld-signals")).toBeVisible();

  const candidates = page.getByTestId("gift-candidate");
  await expect(candidates.first()).toBeVisible({ timeout: 30_000 });
  // 향수는 제외 신호가 붙었으므로 후보에 없어야 한다
  await expect(candidates.filter({ hasText: "퍼퓸" })).toHaveCount(0);
  await expect(candidates.first().getByTestId("offer-verification")).toBeVisible();

  // 언제든 철회할 수 있고, 철회하면 즉시 못 쓴다
  await page.getByTestId("consent-revoke").click();
  await expect(page.getByTestId("consent-revoked")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("gift-candidate")).toHaveCount(0);
});

test("시나리오 3 — 동의는 요청한 항목을 넘어설 수 없다", async ({ request }) => {
  const created = await request.post("/api/consent", {
    data: {
      subjectProfileId: "prof_jiwon",
      requesterName: "Alex",
      purpose: "8만원 이하 선물 추천",
      requestedFields: ["color_preference", "category_preference"],
    },
  });
  const { request: consent } = await created.json();
  expect(consent.status).toBe("PENDING");

  // 요청하지 않은 항목까지 승인하려는 시도는 거부된다
  const overreach = await request.post(`/api/consent/${consent.id}`, {
    data: { action: "approve", approvedFields: ["color_preference", "allergy_constraints"] },
  });
  expect(overreach.status()).toBe(400);
  expect((await overreach.json()).code).toBe("FIELD_NOT_REQUESTED");

  // 일부만 승인하는 것은 정상 경로다
  const fine = await request.post(`/api/consent/${consent.id}`, {
    data: { action: "approve", approvedFields: ["color_preference"] },
  });
  expect(fine.ok()).toBe(true);
  const fineBody = await fine.json();
  expect(fineBody.request.sharedFields).toEqual(["color_preference"]);
  expect(fineBody.request.withheldFields).toContain("category_preference");
});
