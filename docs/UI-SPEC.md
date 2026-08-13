# 5BUN — UI spec

Read `docs/CONTRACT.md` first for the service signatures, then this. Every page below is
already backed by working services; your job is the screen.

## Visual language (non-negotiable — this is the pitch deck's identity)

- Near-black background, white body text, **hot pink** accent (`--color-pink: #ff2e88`).
  Never introduce a new accent hue; use the tokens in `src/app/globals.css`.
- Consumer screens feel like a product: airy, large type, pink glow (`PageShell variant="consumer"`).
- Merchant screens feel like an operations console: dense, tabular, `tnum` numerals, restrained
  colour (`PageShell variant="merchant"`). A viewer must never confuse the two roles.
- On a result card, `P(available)` and the freshness stamp ("3분 전 POS 확인") are the most
  prominent elements after the product name — bigger and higher-contrast than price.
- Confidence always shows the number *and* the High/Medium/Low colour.
- Never hide that data is mock. Never render a probability the server did not compute.
- Everything must survive a 390px-wide viewport: no horizontal page scroll, tables either
  collapse to cards or scroll inside their own container.

## Shared building blocks (import, don't re-invent)

```tsx
// @/components/ui
Card, SectionHeading, EmptyState, Button, LinkButton, buttonClass, Badge, Chip, Stat,
MockNote, KeyValue, formatKrw, cx
// @/components/confidence
ConfidenceMeter, ConfidenceBreakdown, ConfidencePill, StockLine
// @/components/status
HoldStatusPill, PoStatusPill, CaseStatusPill, PriorityPill, RiskPill, SimulatedTag,
HOLD_STATUS_LABELS, PO_STATUS_LABELS, CASE_CATEGORY_LABELS, RISK_LABELS
// @/components/site-header
PageShell
// @/lib/time  formatAgeKo, formatClockKo, formatDateTimeKo
```

## Rules

1. Server components fetch by **calling the service functions directly** (`import { listHoldsForStore }
   from "@/lib/holds/service"`). Do not `fetch()` your own API from a server component.
2. Client components (anything with state, forms, buttons that mutate) call the API routes.
   After a successful mutation call `router.refresh()` so server data re-renders.
3. Every page that reads the DB: `export const dynamic = "force-dynamic";`
4. Dynamic params are Promises: `const { id } = await params;`
5. Korean UI copy, English identifiers.
6. Loading states matter on video: show a real pending state on every async button
   (`disabled` + label change), never a frozen UI.
7. No `any`. No unused imports. Keep each page file under ~400 lines by extracting
   components into the page's own folder or `src/components/`.

---

# U1 — Consumer search (`/`)

**Files:** `src/app/page.tsx`, `src/components/consumer/search-experience.tsx`,
`src/components/consumer/offer-card.tsx`, `src/lib/search/selection.ts`

The centrepiece. A first-time viewer must understand the product in 5 seconds.

Layout:
- Hero: wordmark line, one-sentence positioning ("지금, 5분 거리에 진짜 있는 재고만."),
  then a large natural-language input with a pink focus ring and a send button.
- Under the input: 2–3 clickable example prompts. The **first one must be exactly**
  `오늘 저녁 면접인데 흰 셔츠가 필요해. 성수 근처, 남성 M 사이즈, 5만원 이하로 지금 살 수 있는 곳 찾아줘.`
  Clicking one fills the input and submits — this is how the demo video starts.
- While the request is in flight, show an agent trace with three steps that tick over:
  `의도 분석` → `주변 상점 재고 조회` → `결과 정리`. Use the `.animate-sweep` shimmer.
- After the response:
  - **Structured intent panel**: the parsed `SearchIntent` as labelled chips
    (카테고리/색상/사이즈/성별/최대가격/위치/필요 시각). This proves requirement #1 of the brief.
    Include a small note of which parser produced it (`intent.parsedBy`: Grok vs Demo Agent).
  - The agent's `summary` sentence in a Card with a small "5BUN 에이전트" label.
  - The offer list.
- Keep the conversation visible: each submitted query and each agent summary stacks in a
  thread above the current results, so the video shows a dialogue, not a page reload.

`OfferCard` (the single most-screenshotted component):
```
┌──────────────────────────────────────────────────────────┐
│ 코튼 옥스퍼드 셔츠            BASIC EDIT · 화이트 · M      │
│ 39,000원                                    ┌──────────┐ │
│ 베이직 성수 플래그십 · 도보 7분 · 520m        │   95%    │ │
│ 서울 성동구 성수이로 118                      │ ▓▓▓▓░ High│ │
│ [화이트] [M] [5만원 이하] [지금 영업 중]      │ ● 3분 전  │ │
│                                              │  POS 확인 │ │
│ 왜 이 확률인가요? ▸                          └──────────┘ │
│                                    [ 이 상점에 예약하기 ] │
└──────────────────────────────────────────────────────────┘
```
- `ConfidenceMeter` with `live={store.connectorKind === "POS" && store.connectorStatus === "HEALTHY"}`.
- `ConfidenceBreakdown` in the collapsed `<details>`.
- `StockLine` for on-hand/reserved/available.
- Show `holdBlockReason` instead of the button when `canHold` is false.
- The store's `connectorStatus === "DEGRADED" | "NONE"` earns a small warning chip
  ("실시간 연동 없음 — 매장 확인 필요").
- Mobile: the meter moves under the price, full width; the button becomes full-width.

Hold flow (client):
- Pressing 예약하기 POSTs `/api/holds` with `{ storeId, productId, quantity: 1, idempotencyKey,
  neededBy: intent.neededBy, inventoryObservedAt: offer.inventory.observedAt,
  maxPrice: intent.maxPrice }` — passing the budget is what keeps a rejected hold from
  suggesting a pricier substitute.
  Generate the idempotency key once per (offer, session) and reuse it on retry —
  double-clicking must not create two holds.
- Show the agent-to-agent exchange as it happens: render the `HOLD_REQUEST` JSON and the
  `HOLD_RESPONSE` JSON in a compact mono panel labelled
  `Consumer Agent → Merchant Agent`. This is requirement #3 of the brief made visible;
  keep it collapsible but **open by default** on the first hold.
- `CONFIRMED` → success card: `"도보 7분, 오후 8시까지 예약됨"` + pickup code + a
  `LinkButton` to `/reservation/[id]`, then `router.push` after ~1.2s.
- `PENDING_MERCHANT` → explain the store must confirm, still link to the reservation page.
- `REJECTED` → show `reason_detail` and render `response.substitutes` as substitute cards
  with their own `ConfidenceMeter` (requirement #16). Label them `대체 상품 제안`.

`src/lib/search/selection.ts` — pure, unit-testable:
```ts
export function matchSelectionCommand(text: string, offers: Offer[]): Offer | null;
```
Recognises 가장 가까운 곳 / 제일 가까운 / 첫 번째 / 1번 / 가장 싼 / 제일 저렴한 /
가장 확실한 (highest pAvailable), and a store name substring. Returns null when the text is
a new search. The search experience calls it first: a match triggers the hold flow for that
offer instead of a new search, so "가장 가까운 곳" works as step 4 of the demo script.

---

# U2 — Reservation (`/reservation/[id]`)

**Files:** `src/app/reservation/[id]/page.tsx`,
`src/components/consumer/reservation-view.tsx`, `src/components/consumer/customer-chat.tsx`

Server component loads `getHoldView(id)`; 404 → `notFound()`.

Content:
- Big status header: `HoldStatusPill`, product name, store, and the pickup deadline as
  `"오후 8시까지 예약됨 · 도보 7분"`.
- **Pickup code** in a large mono block with a pink border — the thing a customer shows at
  the counter.
- A live countdown ("남은 시간 1시간 52분") updating each 30s in a client component; when it
  hits zero, show 만료됨.
- Store card: name, address, hours, phone, walking time.
- Status timeline from `hold.events` (actor, from → to, time, note), newest last. Label
  actors in Korean: 소비자 에이전트 / 상점 에이전트 / 점주 / 고객응대 에이전트 / 시스템.
- The stock evidence this hold was granted on: source, observed_at, P(available) at the time.
- **Customer chat** (`customer-chat.tsx`, client): a message box wired to
  `POST /api/customer-service/message` with `{ storeId, holdId, message }`.
  - Quick-reply chips; the **first must be exactly**
    `면접이 늦어져서 8시 30분에 갈 것 같아요. 예약을 30분 연장할 수 있나요?`
  - Render the reply plus, underneath it, the grounding strip: one chip per
    `reply.grounding` entry (`[정책 pol_store_1_extension]`, `[재고 3분 전 POS 확인]`,
    `[예약 CONFIRMED]`). This is what makes "근거 있는 응대" visible on camera.
  - When `outcome === "NEEDS_HUMAN"`, show a distinct amber block: 점주에게 전달됨 + reason.
  - On success `router.refresh()` so the new deadline appears in the header and timeline.
- Footer actions: 예약 취소 (POST cancel), and a link back to search.

---

# U3 — Merchant dashboard (`/merchant`)

**Files:** `src/app/merchant/page.tsx`, `src/components/merchant/hold-queue.tsx`,
`src/components/merchant/inventory-table.tsx`

Server component for `store_1` (`DEMO_STORE_ID`), passing data to client components.

- Header row: store name, connector status chip, 4 `Stat` tiles — 오늘 예약, 준비 대기,
  저재고, 오래된 재고.
- **예약 처리 대기열** (`listHoldsForStore`): a card per hold with product, size, customer,
  pickup code, countdown, `HoldStatusPill`, and the action buttons that apply to its status:
  - `PENDING_MERCHANT` → 승인 / 거절
  - `CONFIRMED` → 준비 완료(READY) / 취소
  - `READY` → 픽업 완료(PICKED_UP) / 취소
  Each posts `/api/holds/[id]/transition` with `{ to, merchantUserId }`, disables while
  pending, then `router.refresh()`.
  **픽업 완료 is the money button in the demo** — after it fires, surface an inline callout:
  "재고가 1개로 줄었습니다. 운영 브리핑에서 발주 제안을 확인하세요." with a link to
  `/merchant/operations`.
- **재고 현황** (`getInventoryHealth`): a table — 상품 / 실물·예약·가능 / 출처 / 마지막 확인 /
  신뢰도(`ConfidencePill`) / 수정. The 수정 control is an inline number input that POSTs
  `/api/merchant/inventory`; on save the row's source becomes 점주 직접 확인 and the timestamp
  refreshes, which must be visible immediately.
- Rows that are stale or below reorder point get a left pink/amber border and a `RiskPill`.
- Mobile: the table becomes a card list.

---

# U4 — Operations briefing (`/merchant/operations`)

**File:** `src/app/merchant/operations/page.tsx` (+ components in `src/components/merchant/`)

- **아침 브리핑** hero card: `brief.headline` large, `brief.narrative` below, the seven
  counters as a chip row, and the ranked `priorities` list with urgency colour and a link
  each. Small label showing which provider wrote it.
- **품절 위험 / 발주 제안** (`detectStockoutRisks` + `listRecommendations`): one card per
  risky product showing the server-written `reason` sentence, then the evidence as a
  labelled grid — 실물 재고, 예약, 판매 속도(14일), 재고 소진 예상, 리드타임, 안전재고,
  목표재고, 제안 수량, 예상 금액. Then the formula string in mono.
  Primary action: **발주 초안 만들기** → `POST /api/purchase-orders` → on success link to
  `/merchant/purchase-orders`. Secondary: 무시.
  Every card carries `AI 제안 · 점주 승인 필요` and the recommendation's confidence.
- **오래된 재고** (`detectStaleInventory`): list with last-checked time and a
  "지금 재고 확인" button that POSTs the same quantity back to `/api/merchant/inventory`,
  which re-stamps `observed_at` (show the timestamp change).
- **오늘 처리할 예약** (`listOrderQueue`): compact urgency-sorted list linking to `/merchant`.
- **고객 문의 대기**: count of NEEDS_HUMAN cases linking to `/merchant/inbox`.

---

# U5 — Customer inbox (`/merchant/inbox`)

**File:** `src/app/merchant/inbox/page.tsx`

- Filter tabs: 전체 / 점주 확인 필요 / AI 자동 처리 / 완료 (client-side filtering is fine —
  keep the server component simple and pass all cases down).
- Row per case: category badge, priority, status pill, customer, one-line summary, relative
  time, first-response seconds, and — when handed off — the handoff reason in amber.
- `NEEDS_HUMAN` rows sort first and get a pink left border.
- Each row links to `/merchant/customers/[caseId]`.
- Header stats: 오늘 문의, 자동 처리율(%), 평균 첫 응답(초), 대기 중.
  Compute these in the page from the case list; do not invent metrics.

---

# U6 — Case detail (`/merchant/customers/[caseId]`)

**File:** `src/app/merchant/customers/[caseId]/page.tsx`

Two columns on desktop, stacked on mobile.

- Left: the conversation thread. Customer messages left-aligned on surface, agent messages
  with a pink left border and an `AI` tag, merchant messages in a different tone. Under each
  agent message render its grounding chips from `meta_json`.
- Right rail:
  - Case summary card: category, priority, status, assigned, first response time, summary.
  - **연결된 예약**: the related `HoldView` (status, code, deadline, product) with a link.
  - **사용된 정책**: each policy with its id in mono and the `approvedText` quoted.
  - **에이전트 액션 감사 로그**: one row per `agent_actions` entry — tool name, status
    (EXECUTED / BLOCKED / PENDING_APPROVAL), whether approval was required, who approved,
    time, and collapsible input/output JSON. `BLOCKED` rows must read as a *feature*
    (안전 장치 작동), not an error.
  - Action: 점주 처리 완료 (POST to the case route with `{ merchantUserId, note }`).

---

# U7 — Purchase orders (`/merchant/purchase-orders`)

**File:** `src/app/merchant/purchase-orders/page.tsx` (+ client action buttons)

- A status rail at the top: DRAFT → APPROVED → SENT → RECEIVED as a horizontal stepper with
  counts, so the lifecycle is legible on video.
- Card per PO: supplier, lead time, `PoStatusPill`, `SimulatedTag` on SENT/RECEIVED, items
  table (상품/수량/단가/금액), total, `proposedBy`/`approvedBy`, and the AI evidence block
  (reason sentence + formula + the numbers) collapsed by default for non-DRAFT.
- Actions by status, each posting to `/api/purchase-orders/[id]/[action]` with
  `{ merchantUserId: DEMO_MERCHANT_USER_ID }`:
  - DRAFT → **승인** (승인 시 점주 권한 확인) / 취소
  - APPROVED → **발주 전송 (모의)**
  - SENT → **입고 처리 (모의)** — after this, show a callout that stock and timestamp changed.
  - Show a permanent note: 공급사 전송과 입고는 이 프로토타입에서 모두 시뮬레이션입니다.
- Audit timeline per PO from `purchase_order_events`: actor, user, from → to, time.

---

# U8 — Onboarding (`/merchant/onboarding`)

**Files:** `src/app/merchant/onboarding/page.tsx`,
`src/app/api/merchant/onboarding/route.ts`

Simple but real — it must actually write to the database.

- **상점 정보** card: current store's name/address/hours/connector, editable name + hours,
  `POST /api/merchant/onboarding` with `{ kind: "STORE", storeId, name, openTime, closeTime }`.
- **상품 등록**: form (상품명, 브랜드, 카테고리, 색상, 사이즈, 성별, 가격, 원가, 수량) →
  `{ kind: "PRODUCT", ... }` → inserts a product row + an initial `MERCHANT_CONFIRMED`
  snapshot via `recordSnapshot`, and shows the created row with its fresh confidence.
- **CSV 업로드 시뮬레이션**: a textarea pre-filled with a valid sample
  (`sku,상품명,수량` header + 3 rows), a 파일 선택 input that reads a local .csv into the
  textarea, and a 업로드 button → `{ kind: "CSV", storeId, csv }`. The API parses, matches
  products by sku **or** name, writes `CSV_UPLOAD` snapshots, and returns a per-row result
  (적용됨 / 상품 없음). Render that result table, and point out that CSV-sourced stock gets a
  lower confidence than POS — with the resulting `ConfidencePill` shown per row.
- Validate on the server with Zod; return Korean field errors and render them inline.

---

# Test hooks (required — the E2E suite selects on these)

Add `data-testid` exactly as named. Where a list is involved, also add the id attribute
listed so a specific row can be targeted.

| testid | where | extra attribute |
|--------|-------|-----------------|
| `search-input` | U1 natural-language input | |
| `search-submit` | U1 submit button | |
| `example-prompt-0` | U1 first example prompt (the demo sentence) | |
| `intent-panel` | U1 structured-intent panel | |
| `agent-summary` | U1 agent summary sentence | |
| `offer-card` | U1 each offer card | `data-offer-id={offer.offerId}` |
| `offer-price` | U1 price inside a card | |
| `offer-probability` | U1 the `NN%` text | |
| `offer-freshness` | U1 the "3분 전 POS 확인" text | |
| `hold-button` | U1 예약하기 button in a card | `data-offer-id` |
| `hold-protocol` | U1 the HOLD_REQUEST/HOLD_RESPONSE panel | |
| `hold-result` | U1 the confirmation / rejection block | `data-status={response.status}` |
| `substitute-card` | U1 + chat substitutes | `data-offer-id` |
| `reservation-status` | U2 status pill area | `data-status={hold.status}` |
| `pickup-code` | U2 the code block | |
| `reservation-deadline` | U2 the "오후 8시까지" text | |
| `hold-timeline` | U2 event timeline | |
| `cs-input` | U2 chat input | |
| `cs-send` | U2 chat send button | |
| `cs-quick-0` | U2 first quick reply (the extension sentence) | |
| `cs-reply` | U2 each agent reply bubble | `data-outcome={reply.outcome}` |
| `cs-grounding` | U2 grounding chip row under a reply | |
| `hold-queue-item` | U3 each hold row | `data-hold-id`, `data-status` |
| `hold-action` | U3 each transition button | `data-to={targetStatus}` |
| `inventory-row` | U3 each inventory row | `data-product-id` |
| `inventory-qty-input` | U3 quantity input | `data-product-id` |
| `inventory-save` | U3 save button | `data-product-id` |
| `morning-brief` | U4 briefing card | |
| `risk-card` | U4 each stockout-risk card | `data-product-id` |
| `risk-suggested-quantity` | U4 the suggested quantity number | |
| `draft-po-button` | U4 발주 초안 만들기 | `data-product-id` |
| `stale-row` | U4 each stale-inventory row | `data-product-id` |
| `case-row` | U5 each case row | `data-case-id`, `data-status` |
| `case-status` | U6 case status pill | `data-status` |
| `agent-action-row` | U6 each audit row | `data-status` |
| `policy-card` | U6 each policy used | `data-policy-id` |
| `po-card` | U7 each purchase order | `data-po-id`, `data-status` |
| `po-action` | U7 each lifecycle button | `data-action={approve\|send\|receive\|cancel}` |
| `po-formula` | U7 the reorder formula string | |
| `onboarding-csv` | U8 the CSV textarea | |
| `onboarding-csv-submit` | U8 upload button | |
| `csv-result-row` | U8 each parsed row result | `data-sku` |
