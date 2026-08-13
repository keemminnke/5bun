# 5BUN — 시나리오 1·2·3 구현 계약

기존 `docs/CONTRACT.md`와 `docs/UI-SPEC.md`의 규칙은 그대로 유효합니다. 이 문서는 세 개의
새 시나리오를 위해 **추가·변경**되는 부분만 정의합니다.

## 하드 룰 (재확인)

1. DB 접근은 동기 (`.all()/.get()/.run()`). 트랜잭션 안에서 `await` 금지.
2. 수량·금액·확률·정책 판단은 코드가 계산합니다. 모델은 문장만 씁니다.
3. `@/` alias, ISO-8601 UTC, 정수 KRW.
4. Next.js 15: `const { id } = await params`. DB 읽는 페이지는 `export const dynamic = "force-dynamic"`.
5. **응답 언어는 고객이 쓴 언어를 따릅니다** (`intent.language`). 영어로 물으면 영어로 답합니다.
   상점 콘솔(merchant)은 항상 한국어입니다.
6. 자기 소유 파일만 수정. 다른 에이전트 파일은 절대 건드리지 않습니다.

## 이미 준비된 것 (읽고 그대로 쓰세요)

`src/lib/types.ts` — `GiftConstraints`, `SearchIntent.language`, `SearchIntent.gift`,
`SearchResponse.needsClarification / clarificationQuestion / clarificationOptions`,
`AvailabilityQueryMessage`, `AvailabilityResponseMessage`, `AgentDialogueTurn`,
`ConsentField`, `SharedSignals`, `ConsentStatus`, `ConsentRequestView`, `NEVER_SHARED_FIELDS`.

`src/db/schema.ts` — `products.tags`(JSON 배열 문자열), `preferenceProfiles`,
`consentRequests`, `consentEvents`, `storePolicies.policyType`에 `HOLD_WINDOW` 추가.

### 시드 데이터 (이미 들어 있음)

| store | 이름 | 연동 | 도보 | 성격 |
|-------|------|------|------|------|
| `store_4` | 성수 로스터리 랩 | POS · HEALTHY | 6분 | 커피 |
| `store_5` | 성수 수제화 공방 | POS · HEALTHY | 9분 | 가죽 공예 |
| `store_6` | 독립문구 성수 | CSV · DEGRADED | 12분 | 문구·소품 |

상품 태그 어휘: `local_made` `handmade` `mass_produced` `carry_on_safe` `liquid`
`fragrance` `packable_small` `functional` `minimal` `neutral_tone` `fragile`

시나리오 1이 반드시 상위 3건으로 뽑아야 하는 결과:

| 상품 | id | 매장 | 가격 | 신선도 |
|------|----|------|------|--------|
| 로컬 로스터리 드립백 선물세트 | `p_gift_dripbag_set` | store_4 (6분) | 28,000 | 4분 전 POS |
| 성수 수제화 가죽 키링 | `p_gift_keyring_leather` (SKU `KEYRING-SS-02`) | store_5 (9분) | 35,000 | 6분 전 POS |
| 서울 스티커·노트 세트 | `p_gift_sticker_note_set` | store_6 (12분) | 22,000 | 25분 전 점주확인 |

제외되어야 하는 것들과 그 이유:
`p_gift_coldbrew_bottle`(liquid) · `p_gift_perfume_signature`(fragrance·liquid·예산초과) ·
`p_gift_airport_keychain`(mass_produced) · `p_gift_mug_ceramic`(fragile, 포장 어려움) ·
`p_gift_beans_single`·`p_gift_cardholder_leather`(4만원 초과)

`store_5 / p_gift_keyring_leather`: 실물 3개, 시드 hold 1건(`hold_seed_keyring`) →
**가용 2개**. 이것이 시나리오 2의 "3개 확인, 기존 hold 1개, 가용 2개"입니다.
`pol_store_5_hold_window` = 45분 자동 승인 · 1회 최대 3개.
`pol_store_5_pickup` = "성수역 3번 출구에서 도보 9분…".

선호 프로필: `prof_jiwon`(공유 ON, 합성) · `prof_minseo`(공유 OFF — 거부 경로용).

---

# G1 — 영어·선물 의도 파싱

**파일:** `src/lib/agents/consumer.ts` (기존 파일, 단독 소유)

기존 export를 하나도 깨지 말고 확장하세요. 추가/변경:

```ts
export function detectLanguage(text: string): "ko" | "en";
export function detectGiftConstraints(text: string, now?: string): GiftConstraints | null;
/** 이미 있는 함수. gift/language 필드를 채우도록 확장. */
export function parseIntentDeterministic(query: string, now?: string): SearchIntent;
/** 이전 턴의 intent와 새 답변을 합칩니다. 새 정보가 이깁니다. */
export function mergeIntents(previous: SearchIntent, next: SearchIntent): SearchIntent;
/** 검색하기엔 정보가 부족한가? 부족하면 물어볼 질문 1개를 돌려줍니다. */
export function clarificationFor(intent: SearchIntent): { question: string; options: string[] } | null;
```

Maya의 첫 문장이 기준입니다:

> I'm leaving Seoul tonight. I want a small gift that feels uniquely Seongsu—under ₩40,000,
> easy to pack, and not something mass-produced.

→ `language:"en"`, `gift.isGift:true`, `maxPrice:40000`,
`gift.portability:"CARRY_ON"`, `gift.localness:"LOCAL_ONLY"`,
`gift.requireTags:["local_made","carry_on_safe","packable_small"]`,
`gift.excludeTags:["mass_produced","liquid"]`,
`gift.pickupDeadline` = 오늘 밤(21:00 KST), `location:"성수"`.

이 단계에서는 recipient·interests가 비어 있으므로 `clarificationFor`가 다음을 돌려줘야 합니다:

> "Who is it for, and would you prefer beauty, fashion accessories, stationery, or food?"
> options: ["Beauty", "Fashion accessories", "Stationery", "Food"]

두 번째 문장:

> Two coworkers. They like design and coffee, but I can't take liquids in my carry-on.

→ `gift.recipient:"two coworkers"`, `gift.recipientCount:2`,
`gift.interests:["design","coffee"]`, `gift.excludeTags`에 `liquid` 유지/추가,
`gift.giftCategories:["design_accessory","stationery","food"]`.
합친 뒤에는 `clarificationFor`가 `null`이어야 합니다.

영어 파싱 최소 요구:
- 금액: `under ₩40,000` `under 40000 won` `less than 80,000 KRW` `₩80,000`
- 휴대성: `easy to pack` `carry-on` `hand luggage` `no liquids` `can't take liquids`
- 로컬: `uniquely Seongsu` `local` `not mass-produced` `handmade` `artisan`
- 시간: `leaving tonight` `by 5:30pm` `before 17:30` `today`
- 인원: `two coworkers` `my girlfriend` `a friend` `for my partner`
- 관심사: `design` `coffee` `stationery` `beauty` `fashion`
한국어도 같은 개념을 커버하세요 (`선물` `기내` `액체` `대량생산` `수제` 등).

`parseSearchIntent`(LLM 경로)는 그대로 두되, fallback이 위를 전부 처리해야 합니다.
`summariseOffers`/`buildOfferSummary`는 `intent.language === "en"`이면 영어 문장을 만듭니다.
숫자는 반드시 전달받은 offer에서만 가져옵니다.

---

# G2 — 선물 검색 필터와 랭킹

**파일:** `src/lib/search/service.ts` (기존 파일, 단독 소유)

`searchOffers`가 `intent.gift`를 존중하도록 확장합니다. 시그니처는 그대로.

- `gift.requireTags`: 상품 `tags`에 **전부** 있어야 통과.
- `gift.excludeTags`: 하나라도 있으면 탈락.
- `gift.giftCategories` → 상품 카테고리 매핑:
  `design_accessory` → `LEATHER|ACCESSORY|HOMEWARE`, `stationery` → `STATIONERY`,
  `food` → `COFFEE`, `beauty` → `FRAGRANCE|BEAUTY`, `fashion_accessory` → `ACCESSORY|LEATHER`.
  비어 있으면 카테고리 제한 없음.
- 선물 검색에서는 `size`/`gender`/`color`를 **하드 조건으로 쓰지 않습니다** (선물은 사이즈가 없음).
- `gift.pickupDeadline`이 있으면, 그 시각 이전에 문을 닫는 매장은 `canHold:false`로 두고
  `holdBlockReason`에 이유를 남깁니다(결과에서 지우지는 마세요).
- 랭킹: 관심사 태그 일치 수 desc → `pAvailable` desc → `walkingMinutes` asc → 가격 asc.
- `matchReasons`에 선물 조건 칩을 넣습니다: `["로컬 제작","기내 반입 가능","4만원 이하","도보 6분"]`
  (영어 intent면 영어 칩: `["Locally made","Carry-on friendly","Under ₩40,000","6 min walk"]`).

`findSubstitutes`는 gift intent를 받으면 `requireTags`/`excludeTags`를 하드 조건으로 유지합니다.

**검증:** 위 표의 세 상품이 정확히 이 순서로 상위 3건에 오는지 프로브로 확인하세요.

---

# G3 — Shop AI Agent 재고 문의 프로토콜

**파일:** `src/lib/agents/shop-dialogue.ts` (신규),
`src/app/api/agent/availability/route.ts` (신규)

```ts
export function queryAvailability(msg: AvailabilityQueryMessage): AvailabilityResponseMessage;
/** 시나리오 2의 4턴 대화를 화면에 그릴 수 있는 형태로 만듭니다. */
export function buildInquiryDialogue(input: {
  query: AvailabilityQueryMessage;
  response: AvailabilityResponseMessage;
  language?: "ko" | "en";
}): AgentDialogueTurn[];
export function buildHoldDialogue(input: {
  request: HoldRequestMessage;
  response: HoldResponseMessage;
  availability?: AvailabilityResponseMessage | null;
  language?: "ko" | "en";
}): AgentDialogueTurn[];
/** 만료 15분 전 알림 시각. */
export function reminderAt(expiresAt: string): string;
```

`queryAvailability`는 `getAvailability`로 on-hand/reserved/available을 다시 읽고,
`store_policies`의 `HOLD_WINDOW`에서 자동 승인 범위를 읽어옵니다(없으면 기본 45분/3개).
`can_auto_approve`는 (요청 수량 ≤ maxUnitsPerHold) **그리고** (needed_by까지 남은 시간 ≤
autoApproveMinutes) **그리고** (스냅샷이 신선함)일 때만 true. 아니면 `review_reason`을 채웁니다.
`total_price = unit_price × requested_quantity` — 코드가 곱합니다.
`pickup_guide`는 해당 매장의 `PICKUP` 정책 `approvedText`를 그대로 씁니다.

대화 문장은 시나리오 2를 그대로 따릅니다(수치는 전부 응답 객체에서 보간):

1. Consumer Agent → Shop Agent: "상품 KEYRING-SS-02 두 개가 오늘 17:30 이전 픽업 가능한가요?
   현재 수량, 마지막 확인시각, 예약 가능 정책을 알려주세요."
2. Shop Agent: "POS에서 6분 전 3개 확인됐고, 기존 hold 1개가 있어 가용재고는 2개입니다.
   재고 신뢰도는 높음입니다. 45분 hold는 자동 승인 범위이며 두 개를 함께 예약할 수 있습니다."
3. Consumer Agent: "두 개를 16:40까지 hold 요청합니다. 고객에게 공유할 총액과 픽업 위치를 반환해주세요."
4. Shop Agent: "hold {id} 확정. 총액 70,000원, {pickup_guide}, 픽업 코드 {code}.
   {reminder}에 만료 알림을 보내겠습니다."

**Route** `POST /api/agent/availability` — body
`{ storeId, productId, quantity?, neededBy?, sessionId? }` →
`{ query, response, dialogue }`. `runtime`/`dynamic` 설정은 기존 라우트와 동일하게.

---

# G4 — 동의 기반 선호 공유 (시나리오 3)

**파일:** `src/lib/consent/service.ts` (신규),
`src/app/api/consent/route.ts`, `src/app/api/consent/[id]/route.ts` (신규)

```ts
export function listProfiles(): Array<{ id, personName, optInSharing, note }>;
export function requestConsent(input: {
  requesterName: string; requesterSessionId: string; subjectProfileId: string;
  purpose: string; requestedFields: ConsentField[]; ttlMinutes?: number;
}): { ok: boolean; request: ConsentRequestView | null; error?: string };
export function decideConsent(input: {
  consentRequestId: string; approve: boolean;
  approvedFields?: ConsentField[]; note?: string | null;
}): { ok: boolean; request: ConsentRequestView | null; error?: string };
export function revokeConsent(consentRequestId: string): { ok, request, error? };
export function getConsentView(consentRequestId: string): ConsentRequestView | null;
/** 승인·미만료 상태일 때만 payload를 돌려줍니다. 아니면 null. */
export function usableSignals(consentRequestId: string, now?: string): SharedSignals | null;
/** 동의받은 신호를 검색 intent로 바꿉니다. */
export function signalsToIntent(signals: SharedSignals, maxPrice: number | null): Partial<SearchIntent>;
```

지켜야 할 것 — 이게 이 기능의 전부입니다:

- `optInSharing === false`인 프로필에는 **요청 자체가 생성되지 않습니다**
  (`{ ok:false, error:"…선호 공유를 허용하지 않았습니다." }`). 데이터를 읽지도 마세요.
- 요청은 `requestedFields`에 적힌 항목만 물어볼 수 있고, 승인 시 `approvedFields`가
  그 부분집합이 아니면 거부합니다.
- `NEVER_SHARED_FIELDS`에 해당하는 값은 어떤 경로로도 payload에 실리지 않습니다.
  (프로필에 그런 컬럼 자체가 없습니다. 방어적으로 한 번 더 필터링하세요.)
- 동의는 **1회·시간 제한**입니다. 기본 `ttlMinutes = 30`. 만료되면 `usableSignals`는 `null`.
- 모든 단계(`REQUESTED`,`APPROVED`,`DENIED`,`REVOKED`,`EXPIRED`,`SIGNALS_DELIVERED`)를
  `consent_events`에 남깁니다. payload도 함께 저장해 감사 가능하게.
- 철회(`revokeConsent`)는 언제든 가능하고, 철회 후 `usableSignals`는 즉시 `null`.

**Routes**
- `GET /api/consent?sessionId=` → `{ profiles, requests }`
- `POST /api/consent` body `{ subjectProfileId, requesterName, purpose, requestedFields, ttlMinutes? }`
- `GET /api/consent/[id]` → `{ request }`
- `POST /api/consent/[id]` body `{ action: "approve"|"deny"|"revoke", approvedFields?, note? }`

---

# G5 — 소비자 화면: 시나리오 1·2

**파일:** `src/components/consumer/search-experience.tsx`,
`src/components/consumer/offer-card.tsx`, `src/app/page.tsx` (모두 기존 파일, 단독 소유)

기존 흰 셔츠 데모를 **깨뜨리지 말고** 다음을 추가합니다.

1. 예시 프롬프트를 4개로. **첫 번째(`example-prompt-0`)를 Maya의 영어 문장으로 교체**:
   `I'm leaving Seoul tonight. I want a small gift that feels uniquely Seongsu—under ₩40,000, easy to pack, and not something mass-produced.`
   두 번째(`example-prompt-1`)는 기존 흰 셔츠 한국어 문장(그대로 유지).
2. **되묻기 턴**: 응답에 `needsClarification`이면 결과 대신 에이전트 질문 말풍선과
   `clarificationOptions` 칩을 보여주고, 답을 입력하면 `previousIntent`를 함께 보내
   다시 `/api/search`를 호출합니다. testid: `clarify-question`, `clarify-option-{i}`.
3. **수량 선택**: 결과 카드에 수량 스텝퍼(1~가용수량, 최대 5). testid `qty-stepper`,
   `qty-increase`, `qty-decrease`, `qty-value` (`data-offer-id` 포함).
4. **예약 전 재고 문의**: 예약하기를 누르면 먼저 `POST /api/agent/availability`를 호출해
   4턴 대화 중 앞 2턴을 보여주고, 이어서 `POST /api/holds`로 나머지 2턴을 채웁니다.
   대화는 사람이 읽는 문장(왼쪽/오른쪽 말풍선, 에이전트 이름표)으로 그리고,
   각 턴 아래 접힌 `<details>`에 원본 JSON을 둡니다. testid `agent-dialogue`,
   `dialogue-turn` (`data-from`).
   기존 `hold-protocol` testid는 이 패널을 감싸는 컨테이너에 그대로 유지하세요(E2E 의존).
5. 홀드 성공 카드에 **총액**(`unit_price × quantity`)과 **픽업 안내 문구**, **만료 알림 시각**을
   표시합니다. testid `hold-total`, `hold-pickup-guide`, `hold-reminder`.
6. 영어 intent면 소비자 화면 문구를 영어로 렌더합니다(칩·질문·요약·성공 문구).
   `intent.language`로 분기하고, 한국어 경로 문구는 지금 그대로 두세요.
7. 선물 결과 카드에는 태그 칩(로컬 제작/기내 반입/수제)을 노출합니다.

`/gift` 로 가는 링크를 히어로 아래에 눈에 띄게 배치하세요(`선물 추천 · 에이전트 연결`).

---

# G6 — `/gift` 화면: 시나리오 3

**파일:** `src/app/gift/page.tsx`, `src/components/consumer/gift-consent.tsx` (신규)

한 화면에 **두 개의 패널**을 나란히 둡니다. 왼쪽 = Alex(구매자), 오른쪽 = 지원(상대방).
카메라로 찍었을 때 "두 에이전트가 대화하고 있다"가 한눈에 보여야 합니다.

화면 상단에 반드시:
> **MVP 이후 비전 시나리오입니다.** 이 화면의 선호 프로필은 합성 데이터이며,
> 상대방의 명시적 동의 없이는 어떤 정보도 오가지 않습니다.

흐름:
1. Alex 입력(기본값으로 채워 둠):
   `We've only been dating for three weeks. I want something thoughtful from Seongsu under ₩80,000, but I don't know what she likes.`
   → 에이전트가 "취향 정보가 없다"고 인정하고 **연결 요청**을 제안합니다. testid `gift-ask`.
2. 상대 선택(지원 / 민서) 후 `요청 보내기` → `POST /api/consent`.
   민서를 고르면 즉시 거부 사유가 뜹니다(공유 OFF). testid `consent-send`, `consent-error`.
3. 오른쪽 패널에 지원의 에이전트가 받은 요청이 뜹니다: 요청자, **목적**, **요청 항목 3개**,
   **만료 시각**, 그리고 "이 항목들은 공유되지 않습니다" 목록(`NEVER_SHARED_FIELDS`).
   testid `consent-request`, `consent-field-{field}`, `never-shared`.
4. 지원이 항목을 개별로 체크/해제하고 메모(`향수는 제외해줘`)를 남긴 뒤 `공유 승인`.
   testid `consent-approve`, `consent-deny`, `consent-field-toggle-{field}`.
5. 왼쪽 패널에 전달된 신호가 그대로 표시됩니다:
   `fragrance=false · style=functional/minimal · color=neutral · category=design_accessory|stationery`
   그리고 **공유되지 않은 항목**도 같이 표시. testid `shared-signals`, `withheld-signals`.
6. `이 신호로 후보 찾기` → 신호를 intent로 바꿔 `/api/search` 호출 → 후보 3건을
   기존 `OfferCard`로 렌더. 각 카드에 재고 확률·출처·시각이 그대로 있어야 합니다.
   testid `gift-candidate` (`data-offer-id`).
7. 항상 보이는 `동의 철회` 버튼 + 남은 시간 카운트다운. 철회하면 후보가 사라지고
   "동의가 철회되어 더 이상 사용할 수 없습니다"가 뜹니다. testid `consent-revoke`,
   `consent-countdown`, `consent-revoked`.
8. 결제·예약은 구매자가 최종 승인한다는 점을 문구로 명시하고, 예약 버튼은 기존 hold 흐름을 씁니다.
