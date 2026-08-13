# 5BUN — module contract

Single source of truth for every service boundary in this prototype. Implementations must
match these signatures exactly; the UI and tests are written against them.

## Hard rules (apply to every file)

1. **Database access is synchronous.** This is `better-sqlite3` via Drizzle. Always use
   `.all()`, `.get()`, `.run()`. Never `await db.select()...` inside anything that can run
   in a transaction — a transaction cannot span an `await`.
2. **The truth about stock, money and time is computed in code.** The model may only
   *phrase* server-computed values. Never accept a quantity, price, probability, date or
   policy decision from an LLM response.
3. Imports use the `@/` alias (`@/db`, `@/lib/...`).
4. Timestamps are ISO-8601 UTC strings, produced by `@/lib/time`.
5. Money is integer KRW.
6. Anything touching physical stock (hold create, pickup, receiving) runs inside
   `inWriteTransaction()` from `@/db`.
7. Route handlers: Next.js 15 App Router. Dynamic route params are **Promises**:
   `{ params }: { params: Promise<{ id: string }> }` → `const { id } = await params`.
8. Pages that read the DB must `export const dynamic = "force-dynamic"`.
9. Server-only modules must never be imported from a `"use client"` component. Client
   components talk to API routes.
10. UI copy is Korean. Code identifiers and comments are English.

## Already implemented (do not modify — import and use)

```ts
// @/db
export const db;                       // drizzle instance (sync)
export const sqlite;                   // raw better-sqlite3 handle
export function inWriteTransaction<T>(fn: () => T): T;   // BEGIN IMMEDIATE

// @/db/schema — all tables + row types (Store, Product, Hold, ...)

// @/lib/inventory/confidence
export function computeConfidence(input): ConfidenceResult;
export function availabilityProbability(availableQty, confidence, requestedQty?): number;
export function formatProbability(p: number): string;      // 0.95 -> "95%"
export const BUCKET_LABELS, SOURCE_LABELS, SOURCE_SHORT_LABELS;
export type ConfidenceResult = {
  score: number; bucket: "HIGH"|"MEDIUM"|"LOW"; factors: {label,delta,kind}[];
  ageMinutes: number; sourceLabel: string; freshnessLabel: string;  // "3분 전 POS 확인"
};

// @/lib/inventory/availability   (all synchronous)
export function getAvailability(storeId, productId, opts?): AvailabilityView;
export function getAvailabilityMap(opts?: {storeId?}): Map<"storeId::productId", AvailabilityView>;
export function getReservedQuantity(storeId, productId, excludeHoldId?): number;
export function recordSnapshot(input): string;             // returns snapshot id
export function applyMovement(input): { onHand, snapshotId };
export function getSalesVelocity(storeId, productId, windowDays?, now?): { perDay, unitsSold, windowDays };
export function setOnHandQuantity(storeId, productId, quantity, note?): string;
export function key(storeId, productId): string;           // "storeId::productId"
export type AvailabilityView = {
  storeId; productId; snapshotId: string|null; hasData: boolean;
  onHand: number; reserved: number; available: number;
  source: InventorySource; observedAt: string; connectorStatus;
  confidence: ConfidenceResult; pAvailable: number;
};

// @/lib/holds/expiry
export function expireStaleHolds(now?): number;
export const RESERVING_HOLD_STATUSES = ["REQUESTED","PENDING_MERCHANT","CONFIRMED","READY"];

// @/lib/geo
export function resolveLocation(text): {latitude, longitude, label};
export function haversineKm(a, b): number;
export function walkingMinutes(km): number;
export function formatDistanceKo(km): string;
export const DEFAULT_ORIGIN;   // 성수역

// @/lib/time
nowIso, isoPlusMinutes, isoMinusMinutes, minutesBetween, ageMinutes, isPast,
formatAgeKo, formatClockKo, formatDateTimeKo, seoulHhMm, seoulDateKey, seoulTodayAt, hhmmLte

// @/lib/ids       newId(prefix), uuid(), newPickupCode(), newSessionId()
// @/lib/env       getEnv(), loadEnvFiles()
// @/lib/session   getSessionId(), ensureSessionCookie(), DEMO_SESSION_ID, DEMO_STORE_ID,
//                 DEMO_MERCHANT_USER_ID, DEMO_MERCHANT_USER_NAME, DEMO_CUSTOMER_NAME
// @/lib/api       ok(data), fail(msg, status, code?), handleError(e), readJson<T>(req)
// @/lib/types     every shared type used below — read this file first
// @/db/seed       export async function seed(): Promise<{seededAt, counts}>
```

## Seed facts the demo depends on

| id | 상점 | 연동 | 영업 | 도보 |
|----|------|------|------|------|
| `store_1` | 베이직 성수 플래그십 | POS · HEALTHY | 11:00–21:00 | 7분 |
| `store_2` | 성수 셔츠랩 | POS · DEGRADED | 12:00–22:00 | 12분 |
| `store_3` | 뚝섬 데일리웨어 | MANUAL · NONE | 10:30–20:00 | 17분 |

Hero search (`흰 셔츠 / 남성 M / ≤50,000원 / 성수`) must return exactly these three:

| product | 상점 | 가격 | 재고 | 신선도 | P |
|---------|------|------|------|--------|---|
| `p_shirt_ox_wh_m` 코튼 옥스퍼드 셔츠 | store_1 | 39,000 | 2 | 3분 전 POS | ~0.95 HIGH |
| `p_shirt_dress_wh_m` 슬림핏 드레스 셔츠 | store_2 | 45,000 | 3 | 40분 전 점주확인 | ~0.55 MEDIUM |
| `p_shirt_daily_wh_m` 데일리 베이직 셔츠 | store_3 | 32,000 | 4 | 26시간 전 CSV | ~0.20 LOW |

`p_shirt_noiron_wh_m` (59,000) must be excluded by `max_price`.
`p_shirt_ivory_m` (아이보리 42,000, store_1) is the substitute when the hero is rejected.

Reorder story: `store_1 / p_shirt_ox_wh_m` — on-hand 2, reorder point 2, target 11,
safety 2, supplier `sup_1` (lead 3일, MOQ 5), velocity 0.5/day. After PICKED_UP on-hand
becomes 1 → below reorder point → suggested quantity `11 − 1 = 10`, days of cover `1 / 0.5 = 2`.

---

# S1 — search  (owner: agent S1)

**Files:** `src/lib/search/service.ts`, `src/app/api/search/route.ts`

```ts
export function searchOffers(
  intent: SearchIntent,
  opts?: { limit?: number; now?: string; requestedQuantity?: number },
): { offers: Offer[]; totalCandidates: number };

/** offerId is `${storeId}:${productId}`. */
export function getOfferById(offerId: string, opts?: { now?: string }): Offer | null;
export function buildOffer(storeId: string, productId: string, opts?: {
  now?: string; origin?: {latitude:number;longitude:number}; matchReasons?: string[];
}): Offer | null;

/** Same colour/size/price band first, then relaxed one axis at a time. */
export function findSubstitutes(params: {
  productId: string;
  storeId?: string;                 // prefer same store, then nearby
  intent?: Partial<SearchIntent>;
  excludeOfferIds?: string[];
  limit?: number;                   // default 3
  now?: string;
}): SubstituteOffer[];
```

Matching rules:
- `color`, `size`, `gender`, `category` are exact (case/space-insensitive) when present in intent.
  `gender: "MEN"` also matches `UNISEX`.
- `maxPrice`/`minPrice` filter on `products.price`.
- Category is inferred from keywords when the intent has none (셔츠→SHIRT, 티셔츠→TSHIRT,
  니트→KNIT, 자켓/블레이저→JACKET, 바지/슬랙스/팬츠/데님→PANTS, 신발/구두/스니커즈→SHOES).
- Only offers with `availability.available > 0` are returned by default; sort by
  `pAvailable` desc, then `walkingMinutes` asc, then price asc.
- `totalCandidates` = catalogue rows matching the constraints before the stock filter.
- `canHold` is false when `available <= 0`; `holdBlockReason` explains it in Korean.
- `matchReasons` — short Korean chips: `["화이트", "M", "5만원 이하", "도보 7분"]`.
- `closesAtIso`: `seoulTodayAt(store.closeTime)`; if already past, add 24h.
- `isOpenNow`: Seoul clock between open and close.

`findSubstitutes` must keep hard constraints (size, gender, max price) and may relax
colour to a near neighbour (화이트 ↔ 아이보리 ↔ 크림) or store. Every substitute carries
`substituteReason` (Korean), `keptConstraints`, `relaxedConstraints`, and a full `inventory`
block — a substitute without a fresh P(available) is not acceptable.

**Route** `POST /api/search` — body `{ query: string; sessionId?: string }` →
`SearchResponse` (from `@/lib/types`). It calls `parseSearchIntent` + `summariseOffers`
from S4, then `searchOffers`. Never trust price/stock from the model: re-read every field
from the DB after parsing.

---

# S2 — holds  (owner: agent S2)

**Files:** `src/lib/holds/service.ts`, `src/app/api/holds/route.ts`,
`src/app/api/holds/[id]/route.ts`, `src/app/api/holds/[id]/transition/route.ts`

```ts
export function requestHold(msg: HoldRequestMessage): HoldResponseMessage;
export function getHoldView(holdId: string, opts?: {now?: string}): HoldView | null;
export function listHoldsForSession(sessionId: string): HoldView[];
export function listHoldsForStore(storeId: string, opts?: { statuses?: HoldStatus[] }): HoldView[];
export function transitionHold(input: {
  holdId: string;
  to: HoldStatus;
  actor: "MERCHANT_USER" | "MERCHANT_AGENT" | "CONSUMER_AGENT" | "CUSTOMER_SERVICE_AGENT" | "SYSTEM";
  actorUserId?: string | null;
  note?: string | null;
}): { ok: boolean; hold: HoldView | null; error?: string };
export function extendHold(input: {
  holdId: string; requestedUntil: string;
  actor: "CUSTOMER_SERVICE_AGENT" | "MERCHANT_USER"; note?: string | null;
}): { ok: boolean; hold: HoldView | null; reason: string };
export function cancelHold(input: {
  holdId: string; reason: string;
  actor: "CONSUMER_AGENT" | "MERCHANT_USER" | "CUSTOMER_SERVICE_AGENT"; }): { ok, hold, reason };
/** Latest a hold may run to: min(neededBy ?? now+default, today's closing). */
export function computeRequestedUntil(storeId: string, neededBy?: string | null, now?: string): string;
```

`requestHold` — the merchant agent's decision function. Inside **one**
`inWriteTransaction`:

1. `expireStaleHolds(now)`.
2. Idempotency: if a hold with this `idempotency_key` exists, return the *same* response
   built from it (status derived from the stored hold). Never create a second hold.
3. Re-read availability with `getAvailability(storeId, productId, { skipExpiry: true })`.
4. Decide:
   - `available >= quantity` **and** snapshot age ≤ `HOLD_MAX_SNAPSHOT_AGE_MINUTES`
     → `CONFIRMED`, reason `STOCK_AVAILABLE`.
   - `available >= quantity` but snapshot older than that (or connector `NONE`/`DEGRADED`
     with age > 30분) → `PENDING_MERCHANT`, reason `SNAPSHOT_STALE` — the units are still
     reserved so the merchant can confirm.
   - `available < quantity` → `REJECTED`, reason `OUT_OF_STOCK`, no row reserved.
     Attach `substitutes` via `findSubstitutes` (S1).
5. Insert the hold + a `hold_events` row, generate `pickupCode` with `newPickupCode()`.
6. `expires_at = requested_until`.

Status machine — reject anything else with a Korean error:
```
REQUESTED       → PENDING_MERCHANT | CONFIRMED | REJECTED | CANCELLED
PENDING_MERCHANT→ CONFIRMED | REJECTED | CANCELLED | EXPIRED
CONFIRMED       → READY | PICKED_UP | CANCELLED | EXPIRED
READY           → PICKED_UP | CANCELLED | EXPIRED
PICKED_UP / REJECTED / CANCELLED / EXPIRED  → terminal
```
Every transition writes a `hold_events` row with actor + from/to.

**PICKED_UP is the only transition that changes physical stock**: inside the same
transaction call
`applyMovement({ type:"SALE", quantityDelta: -hold.quantity, source:"POS",
snapshotSource:"POS", referenceId: holdId, note:"예약 픽업 완료" })`. This is what drops the
white shirt to 1 and re-stamps `observed_at`.

`extendHold` — re-check inside a transaction that the hold is still active and stock is
still reserved, then move `requestedUntil`/`expiresAt` and increment `extension_count`.
Policy evaluation happens in S5; this function enforces mechanics only (must be in the
future, hold must be extendable, ≤ closing time).

**Routes**
- `POST /api/holds` body `{ storeId, productId, quantity?, sessionId?, requestedUntil?,
  neededBy?, idempotencyKey, inventoryObservedAt?, customerName?, customerNote? }`
  → `{ response: HoldResponseMessage, hold: HoldView | null, request: HoldRequestMessage }`.
  Generate `request_id` with `uuid()`. If `idempotencyKey` is missing, derive one from
  `sessionId+storeId+productId+requestedUntil` so a double-click cannot double-book.
- `GET /api/holds?sessionId=` or `?storeId=` → `{ holds: HoldView[] }`
- `GET /api/holds/[id]` → `{ hold: HoldView }`
- `POST /api/holds/[id]/transition` body `{ to, note?, merchantUserId? }` → `{ hold }`

---

# S3 — merchant operations & purchase orders  (owner: agent S3)

**Files:** `src/lib/merchant/operations.ts`, `src/lib/merchant/purchase-orders.ts`,
`src/app/api/merchant/brief/route.ts`, `src/app/api/merchant/inventory/route.ts`,
`src/app/api/merchant/recommendations/route.ts`,
`src/app/api/purchase-orders/route.ts`, `src/app/api/purchase-orders/[id]/[action]/route.ts`

```ts
// operations.ts
export function getInventoryHealth(storeId: string, opts?: {now?: string}): InventoryHealthRow[];
export function listOrderQueue(storeId: string, opts?: {now?: string}): OrderQueueItem[];
export function getStockoutRisk(storeId: string, productId: string, opts?: {now?: string}): StockoutRisk | null;
export function detectStockoutRisks(storeId: string, opts?: {now?: string}): StockoutRisk[];
/** Persists OPEN agent_recommendations (idempotent per product+day) and returns them. */
export function refreshRecommendations(storeId: string, opts?: {now?: string}): AgentRecommendation[];
export function listRecommendations(storeId: string, opts?: {status?: string}): Array<AgentRecommendation & { evidence: unknown }>;
export function getMorningBriefData(storeId: string, opts?: {now?: string}): Omit<MorningBrief,"headline"|"narrative"|"provider">;
export function detectStaleInventory(storeId: string, opts?: {now?: string; thresholdMinutes?: number}): InventoryHealthRow[];
export function dismissRecommendation(id: string, merchantUserId: string): void;
```
- Stale threshold: 12시간 (720분) since `observed_at`, or confidence bucket `LOW`.
- Low stock: `onHand < reorderPoint` (physical units — reserved units are still in the
  store; that is why the alert appears at pickup, not at hold time). Document this in a
  comment.
- `salesVelocityPerDay` from `getSalesVelocity(...)` over 14 days.
- `daysOfCover = onHand / velocity` (null when velocity is 0), rounded to 1 decimal.
- `suggestedQuantity = max(targetStock − onHand, minimumOrderQuantity)`, and never < 1.
- `riskLevel`: CRITICAL when `onHand === 0`; HIGH when `daysOfCover <= leadTimeDays`;
  MEDIUM when `onHand < reorderPoint`; else LOW.
- `reason` is a Korean sentence written **by this function**, all numbers substituted, e.g.
  `"현재 실물 재고 1개, 최근 14일 평균 판매 0.5개/일 기준 약 2일 후 품절, 공급 리드타임 3일."`

```ts
// purchase-orders.ts
export function draftPurchaseOrder(input: {
  storeId: string; productId: string; merchantUserId?: string;
  suggestedQuantity?: number; recommendationId?: string | null; now?: string;
}): { ok: boolean; purchaseOrder: PurchaseOrderView | null; error?: string };

export function approvePurchaseOrder(poId: string, merchantUserId: string): Result;
export function sendPurchaseOrder(poId: string, merchantUserId: string): Result;   // SIMULATED
export function receivePurchaseOrder(poId: string, merchantUserId: string): Result; // creates stock
export function cancelPurchaseOrder(poId: string, merchantUserId: string, reason: string): Result;
export function getPurchaseOrderView(poId: string): PurchaseOrderView | null;
export function listPurchaseOrders(storeId: string, opts?: {status?: string}): PurchaseOrderView[];
type Result = { ok: boolean; purchaseOrder: PurchaseOrderView | null; error?: string };
```

Safety requirements — these are graded:
- The agent may only ever produce `DRAFT`. `approve/send/receive/cancel` require a
  `merchantUserId` whose row in `merchant_users` has role `OWNER` **and** belongs to the
  store's merchant; otherwise return `{ ok:false, error:"권한이 없습니다…" }`.
- Every transition writes a `purchase_order_events` row (actor, actorUserId, from, to).
- Legal transitions only: `DRAFT→APPROVED→SENT→RECEIVED`, and `DRAFT|APPROVED→CANCELLED`.
- `draftPurchaseOrder` is idempotent per `(storeId, productId, recommendationId ?? day)`
  via `idempotency_key`; a second call returns the existing draft, never a duplicate.
- Quantities and `total_cost` are computed here from `reorder_rules`, `suppliers` and
  `products.unit_cost`. Never from a model.
- `receivePurchaseOrder` is the only one that touches stock:
  `applyMovement({type:"RECEIVING", quantityDelta:+qty, source:"PURCHASE_ORDER",
  snapshotSource:"AGENT_RECEIVING", referenceId: poId})` inside `inWriteTransaction`, and
  marks the linked recommendation `RESOLVED`.
- `evidenceJson` stores `ReorderEvidence` including the literal `formula` string, e.g.
  `"10개 = 목표재고 11 − 현재 실물재고 1 (최소 발주 수량 5 이상)"`.

**Routes**
- `GET /api/merchant/brief?storeId=` → `{ brief: MorningBrief }` (calls S4's
  `composeMorningBrief` for headline/narrative over the server-computed counters).
- `GET /api/merchant/inventory?storeId=` → `{ rows: InventoryHealthRow[] }`;
  `POST` body `{ storeId, productId, quantity, note? }` → `{ row }` (uses `setOnHandQuantity`).
- `GET /api/merchant/recommendations?storeId=` → `{ recommendations }`;
  `POST` body `{ storeId }` → runs `refreshRecommendations`.
- `GET /api/purchase-orders?storeId=` → `{ purchaseOrders }`;
  `POST /api/purchase-orders` body `{ storeId, productId, recommendationId?, merchantUserId? }`
  → draft.
- `POST /api/purchase-orders/[id]/[action]` where action ∈ `approve|send|receive|cancel`,
  body `{ merchantUserId, reason? }`.

---

# S4 — agent layer  (owner: agent S4)

**Files:** `src/lib/agents/provider.ts`, `src/lib/agents/schemas.ts`,
`src/lib/agents/consumer.ts`, `src/lib/agents/merchant.ts`, `src/lib/agents/tools.ts`,
`src/app/api/provider/route.ts`

The rule that matters: **the model structures language and writes sentences; it never
produces facts.** Two providers behind one interface, chosen per call.

```ts
// provider.ts
export function getProviderStatus(): ProviderStatus;   // configured? XAI : DEMO
export type CallOptions = {
  agent: "CONSUMER_AGENT" | "MERCHANT_AGENT" | "CUSTOMER_SERVICE_AGENT";
  requestKind: string;              // "parse_intent", "summarise_offers", ...
  system: string;
  user: string;
  schema?: { name: string; schema: Record<string, unknown> };  // JSON schema for structured output
  maxOutputTokens?: number;
};
/**
 * Calls xAI with Structured Outputs when XAI_API_KEY is set, otherwise runs `fallback`.
 * ALWAYS falls back to `fallback` on any error (missing key, 401, 429, credit, timeout)
 * and records the failure — a demo must never break because of the network.
 */
export async function callAgent<T>(opts: CallOptions & { fallback: () => T }): Promise<{
  data: T; usage: AgentUsage;
}>;
export function logAgentCall(usage: AgentUsage, agent: string, requestKind: string): void;
export function getRecentAgentCalls(limit?: number): AgentCallLog[];
```
Implementation notes:
- Use the `openai` package with `baseURL: getEnv().xaiBaseUrl`, `apiKey: xaiApiKey`,
  model `getEnv().xaiModel`. Structured Outputs via
  `response_format: { type: "json_schema", json_schema: { name, schema, strict: true } }`.
- Cap `max_tokens` at `getEnv().maxOutputTokens`; abort after `agentTimeoutMs`.
- Record `usage.prompt_tokens`, `completion_tokens`, and `cost_in_usd_ticks` if present on
  the response (xAI sends it in `usage`); write one `agent_call_logs` row per call, including
  DEMO calls (provider `DEMO`, zero tokens) so the UI can show a call/usage table.
- Validate every model response with Zod (`schemas.ts`). On validation failure → fallback.

```ts
// consumer.ts
export async function parseSearchIntent(query: string, now?: string):
  Promise<{ intent: SearchIntent; usage: AgentUsage }>;
export async function summariseOffers(intent: SearchIntent, offers: Offer[]):
  Promise<{ summary: string; usage: AgentUsage }>;
```
The **deterministic parser is the fallback and must fully handle the demo sentence**
"오늘 저녁 면접인데 흰 셔츠가 필요해. 성수 근처, 남성 M 사이즈, 5만원 이하로 지금 살 수 있는 곳 찾아줘."
→ `{ category:"SHIRT", color:"화이트", size:"M", gender:"MEN", maxPrice:50000,
location:"성수", neededBy: seoulTodayAt("20:00"), occasion:"면접",
hardConstraints:["색상 화이트","사이즈 M","5만원 이하","성수 인근"], keywords:[...] }`.
Handle at minimum: 흰/화이트/하양→화이트, 검정/블랙→블랙, 아이보리, 네이비, 그레이, 베이지;
S/M/L/XL and 스몰/미디움/라지; `5만원`, `50000원`, `5만원 이하`, `~5만원`, `3만원대`;
저녁→20:00, 점심→12:00, 오전→11:00, 밤→21:00, 지금/당장→now; 남성/남자→MEN, 여성/여자→WOMEN.
`summariseOffers` fallback: a template sentence built from the offer list, e.g.
`"성수 근처 3곳에서 조건에 맞는 흰 셔츠를 찾았어요. 가장 가까운 곳은 베이직 성수 플래그십(도보 7분), 재고 확률 95%입니다."`
— every number interpolated from the passed offers, none invented.

```ts
// merchant.ts
export async function composeMorningBrief(data: Omit<MorningBrief,"headline"|"narrative"|"provider">):
  Promise<{ headline: string; narrative: string; usage: AgentUsage }>;
export async function explainStockoutRisk(risk: StockoutRisk):
  Promise<{ explanation: string; usage: AgentUsage }>;
```
Both take server-computed numbers and return prose only. The system prompt must instruct
the model that every number is given and must be quoted exactly, never recomputed.

```ts
// tools.ts — the Merchant/CS agent tool surface named in the brief.
// Each entry: { name, description, parameters (JSON schema), execute(args) => JSON }
export const MERCHANT_TOOLS: AgentTool[];    // get_morning_brief, get_inventory_health,
//   list_order_queue, get_stockout_risk, draft_purchase_order, approve_purchase_order,
//   simulate_send_purchase_order, simulate_receive_purchase_order, suggest_substitutes
export const CUSTOMER_TOOLS: AgentTool[];    // get_customer_context, get_hold_or_order_status,
//   get_store_policy, request_hold_extension, cancel_hold, create_customer_service_case,
//   handoff_to_merchant, suggest_substitutes
export function executeTool(name: string, args: unknown): unknown;   // validates args with Zod
```
Tools that cause external effects (`approve_purchase_order`, `simulate_send_purchase_order`,
`cancel_hold`) must refuse to run without an explicit `merchant_user_id` and return
`{ blocked: true, reason: "점주 승인이 필요합니다." }` when it is absent. Register that refusal
in `agent_actions` with status `BLOCKED`.

`GET /api/provider` → `{ status: ProviderStatus, recentCalls: AgentCallLog[] }`.

---

# S5 — customer service  (owner: agent S5)

**Files:** `src/lib/customer/policies.ts`, `src/lib/customer/service.ts`,
`src/app/api/customer-service/message/route.ts`,
`src/app/api/customer-service/cases/route.ts`,
`src/app/api/customer-service/cases/[caseId]/route.ts`

```ts
// policies.ts
export function getStorePolicy(storeId: string, policyType: string): StorePolicy | null;
export function listStorePolicies(storeId: string): StorePolicy[];
/** Pure decision function over `structured_rules` — never over free text. */
export function evaluateHoldExtension(input: {
  storeId: string; hold: HoldView; requestedUntil: string; now?: string;
}): PolicyDecision;
export function evaluateCancellation(input: { storeId; hold: HoldView; now?: string }): PolicyDecision;
export function requiresHuman(storeId: string, policyType: string): boolean;
```
`evaluateHoldExtension` returns `allowed:false` with a Korean `reason` when: the policy has
`autoApprove:false`; the delta exceeds `maxExtensionMinutes`; `extension_count >=
maxExtensions`; the new time is past closing (minus `closingBufferMinutes`); or the hold is
not in `CONFIRMED|READY`. The demo case — store_1, 20:00 → 20:30 (+30분, 1st extension,
closing 21:00) — must return `allowed:true` and quote `pol_store_1_extension`.

```ts
// service.ts
export async function handleCustomerMessage(input: {
  storeId: string; sessionId: string; message: string;
  conversationId?: string | null; holdId?: string | null; customerName?: string | null;
}): Promise<CustomerServiceReply>;
export function listCases(storeId: string, opts?: {status?: string}): Array<{...case summary}>;
export function getCaseView(caseId: string): CaseView | null;
export function resolveCase(caseId: string, merchantUserId: string, note: string): CaseView | null;
export function listConversations(storeId: string): Array<{...}>;
```
`handleCustomerMessage` pipeline:
1. Find or create the conversation (link `relatedHoldId`; if not passed, use the session's
   most recent active hold). Insert the customer message.
2. Classify with S4's provider (`classifyCustomerIntent`, implemented in this module using
   `callAgent` + a deterministic fallback) →
   `{ category, requestedUntilText?, wantsHuman, confidence }`.
   The deterministic classifier must handle
   "면접이 늦어져서 8시 30분에 갈 것 같아요. 예약을 30분 연장할 수 있나요?"
   → `{ category:"EXTENSION", requestedUntil: seoulTodayAt("20:30"), confidence: 0.9 }`.
   Parse 시각 forms: `8시 30분`, `20:30`, `오후 8시 반`, `30분 더/연장`.
3. **Gather grounding before answering** — never answer from memory:
   hold status (`getHoldView`), stock (`getAvailability`), policy (`getStorePolicy`).
   Every fact used goes into `reply.grounding` with its `observedAt`.
4. Decide:
   - `EXTENSION` → `evaluateHoldExtension`; if allowed, `extendHold` (S2) and report the new
     time; else create a `NEEDS_HUMAN` case.
   - `REFUND | COMPLAINT` | policy exception | `wantsHuman` | classifier confidence < 0.55
     → `NEEDS_HUMAN`, no automated action.
   - `HOLD_STATUS | PICKUP` → answer from the hold row (status, pickup code, address,
     until-time, store hours).
   - `PRE_PURCHASE` → answer from `getAvailability` with source + observedAt + confidence;
     when nothing is available, attach `findSubstitutes` results.
   - `CANCELLATION` → `evaluateCancellation`, then `cancelHold` when allowed.
5. Compose the customer-facing sentence. Model call is allowed **only** to phrase the
   grounded facts (pass them in the prompt as JSON); deterministic templates are the
   fallback and must be complete on their own.
6. Persist: agent `customer_messages` row (with `metaJson` = grounding), a
   `customer_service_cases` row (create or update; set `firstResponseSeconds`), and one
   `agent_actions` row per tool used, including `policyIds` and `approvalRequired`.
7. Set conversation status: `AUTO_RESOLVED` or `NEEDS_HUMAN`.

Privacy: mask any phone/email in the text sent to the model (`010-****-1234`) — implement
`maskPii(text)` in `service.ts` and use it on everything crossing the provider boundary.

**Routes**
- `POST /api/customer-service/message` body `{ storeId, message, conversationId?, holdId?,
  sessionId?, customerName? }` → `CustomerServiceReply`.
- `GET /api/customer-service/cases?storeId=` → `{ cases }`.
- `GET /api/customer-service/cases/[caseId]` → `{ case: CaseView }`;
  `POST` body `{ merchantUserId, note }` → resolve, returns `{ case }`.
