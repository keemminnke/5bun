/**
 * Pre-flight for the demo video.
 *
 * Reads only — safe to run right before recording. Verifies that the seeded world still
 * produces the exact story the demo script tells: three white shirts, the nearest one
 * freshest, the price filter biting, and the reorder maths landing on 10.
 *
 *   npx tsx scripts/demo-check.ts
 */
import { loadEnvFiles } from "@/lib/env";

loadEnvFiles();

type Check = { label: string; ok: boolean; detail: string };
const checks: Check[] = [];

function check(label: string, ok: boolean, detail: string) {
  checks.push({ label, ok, detail });
}

const DEMO_QUERY =
  "오늘 저녁 면접인데 흰 셔츠가 필요해. 성수 근처, 남성 M 사이즈, 5만원 이하로 지금 살 수 있는 곳 찾아줘.";

async function main() {
  const { parseSearchIntent } = await import("@/lib/agents/consumer");
  const { searchOffers, findSubstitutes } = await import("@/lib/search/service");
  const { getAvailability, getSalesVelocity } = await import("@/lib/inventory/availability");
  const { getProviderStatus } = await import("@/lib/agents/provider");
  const { listStorePolicies } = await import("@/lib/customer/policies");

  const provider = getProviderStatus();
  check("agent provider", true, `${provider.provider} · ${provider.model} — ${provider.label}`);

  const { intent } = await parseSearchIntent(DEMO_QUERY);
  check(
    "자연어 → 구조화된 의도",
    intent.color === "화이트" &&
      intent.size === "M" &&
      intent.gender === "MEN" &&
      intent.maxPrice === 50000 &&
      intent.category === "SHIRT",
    `category=${intent.category} color=${intent.color} size=${intent.size} gender=${intent.gender} maxPrice=${intent.maxPrice} location=${intent.location} neededBy=${intent.neededBy}`,
  );

  const { offers } = searchOffers(intent);
  check("검색 결과 3건", offers.length === 3, `${offers.length}건 — ${offers.map((o) => o.product.name).join(", ")}`);

  const first = offers[0];
  check(
    "가장 가까운 상점이 첫 결과",
    Boolean(first) && first.offerId === "store_1:p_shirt_ox_wh_m",
    first
      ? `${first.store.name} · 도보 ${first.walkingMinutes}분 · P=${Math.round(first.inventory.pAvailable * 100)}% · ${first.inventory.freshnessLabel}`
      : "결과 없음",
  );

  check(
    "결과마다 확률·출처·시각",
    offers.every((o) => o.inventory.pAvailable > 0 && o.inventory.observedAt && o.inventory.sourceLabel),
    offers
      .map((o) => `${o.store.name.slice(0, 6)} ${Math.round(o.inventory.pAvailable * 100)}% (${o.inventory.freshnessLabel})`)
      .join(" | "),
  );

  check(
    "가격 제약이 실제로 걸린다",
    !offers.some((o) => o.product.id === "p_shirt_noiron_wh_m") && offers.every((o) => o.product.price <= 50000),
    `최고가 ${Math.max(...offers.map((o) => o.product.price)).toLocaleString("ko-KR")}원 (논아이론 59,000원 제외됨)`,
  );

  const buckets = offers.map((o) => o.inventory.confidence.bucket);
  check(
    "신뢰도가 상점별로 갈린다",
    new Set(buckets).size >= 2,
    offers.map((o) => `${o.store.name.slice(0, 6)}=${o.inventory.confidence.bucket}`).join(" "),
  );

  // Mirrors the real rejection path: the customer's budget travels with the request.
  const substitutes = findSubstitutes({
    productId: "p_shirt_ox_wh_m",
    storeId: "store_1",
    intent: { maxPrice: intent.maxPrice, size: intent.size, gender: intent.gender },
    limit: 3,
  });
  check(
    "대체 상품 제안 (제약 유지 + 재고 근거)",
    substitutes.length > 0 &&
      substitutes.every(
        (s) =>
          s.product.size === "M" &&
          s.product.price <= 50000 &&
          s.inventory.observedAt &&
          s.inventory.availableQuantity > 0,
      ),
    substitutes
      .map(
        (s) =>
          `${s.product.name}(${s.product.color} ${s.product.price.toLocaleString("ko-KR")}원) ${Math.round(s.inventory.pAvailable * 100)}%`,
      )
      .join(", ") || "없음",
  );

  const hero = getAvailability("store_1", "p_shirt_ox_wh_m");
  const velocity = getSalesVelocity("store_1", "p_shirt_ox_wh_m");
  const afterPickup = hero.onHand - 1;
  const target = 11;
  check(
    "픽업 후 발주 수량이 10개가 되는가",
    hero.onHand === 2 && velocity.perDay === 0.5 && target - afterPickup === 10,
    `현재 실물 ${hero.onHand}개 → 픽업 후 ${afterPickup}개, 판매 ${velocity.perDay}개/일 (14일 ${velocity.unitsSold}개), 소진 예상 ${(afterPickup / velocity.perDay).toFixed(0)}일, 제안 ${target - afterPickup}개`,
  );

  const policies = listStorePolicies("store_1");
  check(
    "예약 연장 정책이 승인된 상태",
    policies.some((p) => p.policyType === "HOLD_EXTENSION"),
    policies.map((p) => p.policyType).join(", "),
  );

  /* ───────────────────────── 시나리오 1 · 2 · 3 ───────────────────────── */

  const { mergeIntents, clarificationFor, parseIntentDeterministic } = await import(
    "@/lib/agents/consumer"
  );
  const { queryAvailability } = await import("@/lib/agents/shop-dialogue");
  const { listProfiles } = await import("@/lib/consent/service");
  const { uuid } = await import("@/lib/ids");

  const MAYA_1 =
    "I'm leaving Seoul tonight. I want a small gift that feels uniquely Seongsu—under ₩40,000, easy to pack, and not something mass-produced.";
  const MAYA_2 =
    "Two coworkers. They like design and coffee, but I can't take liquids in my carry-on.";

  const mayaFirst = parseIntentDeterministic(MAYA_1);
  const question = clarificationFor(mayaFirst);
  check(
    "시나리오 1 · 영어 요청 → 되묻기",
    mayaFirst.language === "en" && mayaFirst.maxPrice === 40000 && Boolean(question),
    question ? question.question : "되묻지 않음",
  );

  const giftIntent = mergeIntents(mayaFirst, parseIntentDeterministic(MAYA_2));
  const gifts = searchOffers(giftIntent).offers;
  const topThree = gifts.slice(0, 3).map((o) => o.offerId);
  check(
    "시나리오 1 · 로컬 선물 후보 3건",
    topThree.join(",") ===
      "store_4:p_gift_dripbag_set,store_5:p_gift_keyring_leather,store_6:p_gift_sticker_note_set",
    gifts
      .slice(0, 3)
      .map((o) => `${o.product.name}(도보 ${o.walkingMinutes}분 ${Math.round(o.inventory.pAvailable * 100)}%)`)
      .join(", "),
  );

  check(
    "시나리오 1 · 제약 위반 후보 제외",
    !gifts.some((o) =>
      ["p_gift_coldbrew_bottle", "p_gift_perfume_signature", "p_gift_airport_keychain"].includes(
        o.product.id,
      ),
    ),
    "액체 · 향수 · 대량생산 기념품 모두 제외됨",
  );

  const availability = queryAvailability({
    request_id: uuid(),
    type: "AVAILABILITY_QUERY",
    store_id: "store_5",
    product_id: "p_gift_keyring_leather",
    quantity: 2,
    needed_by: null,
    session_id: "sess_preflight",
  });
  check(
    "시나리오 2 · Shop Agent 재고 응답",
    availability.on_hand === 3 &&
      availability.reserved === 1 &&
      availability.available === 2 &&
      availability.can_auto_approve &&
      availability.total_price === 70000,
    `실물 ${availability.on_hand} · 기존 예약 ${availability.reserved} · 가용 ${availability.available} · 총액 ${availability.total_price.toLocaleString("ko-KR")}원 · 자동 승인 ${availability.hold_policy.auto_approve_minutes}분`,
  );

  const profiles = listProfiles();
  check(
    "시나리오 3 · 동의 프로필",
    profiles.some((p) => p.id === "prof_jiwon" && p.optInSharing) &&
      profiles.some((p) => p.id === "prof_minseo" && !p.optInSharing),
    profiles.map((p) => `${p.personName}(${p.optInSharing ? "공유 허용" : "공유 꺼짐"})`).join(", "),
  );

  const width = Math.max(...checks.map((c) => c.label.length));
  console.log("\n5BUN demo pre-flight\n");
  for (const c of checks) {
    console.log(`${c.ok ? "✔" : "✘"} ${c.label.padEnd(width)}  ${c.detail}`);
  }
  const failed = checks.filter((c) => !c.ok);
  console.log(
    failed.length === 0
      ? "\n전부 통과 — 지금 녹화해도 됩니다.\n"
      : `\n${failed.length}건 실패 — 'npm run db:seed' 후 다시 확인하세요.\n`,
  );
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
