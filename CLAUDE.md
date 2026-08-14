# CLAUDE.md — 5BUN

Context for anyone (person or agent) picking this repo up. If this file and the code
disagree, the code wins — fix this file.

Repo: https://github.com/keemminnke/5bun

---

## What this is

A locally-runnable prototype of a Korean neighbourhood retail AI-agent service.

One sentence — *"오늘 저녁 면접인데 흰 셔츠가 필요해. 성수 근처, 남성 M, 5만원 이하"* — becomes
a structured search, a **live stock check against each nearby shop**, and a pickup
reservation, without the customer phoning anyone. The same agent sits on the shop's side
as an operations copilot for stock, reordering and customer enquiries.

**Everything is mock data.** Shops, products, stock, customers, payment and supplier
orders are all fictional or simulated. No screen hides that.

## The one rule everything else follows

> Never present stock we have not confirmed as if we had.

Concretely, `src/lib/inventory/verification.ts` returns one of three states, and the UI
must show which one it got:

| State | Meaning | How it may be phrased |
|---|---|---|
| `VERIFIED` | the shop's POS answered *just now* | quote the count as fact |
| `MERCHANT_PENDING` | connector up but unreliable; a person must look | say the owner was asked |
| `UNVERIFIED` | no live check possible | show the estimate **and label it an estimate** |

The confidence engine (`inventory/confidence.ts`) still exists, but it is a *fallback*,
not the headline. Earlier versions led with "재고 확률 95%" — that framing was removed on
purpose. If you find probability language presented as fact, it is a bug.

Guarded by `tests/unit/verification.test.ts` — a summary built from `VERIFIED` offers
that contains `확률` or `%` fails the suite.

## Second rule: the model writes sentences, the server writes numbers

Every quantity, price, distance, timestamp and formula is computed in `src/lib/**` from
the database. The agent layer may only put those values into a sentence. Both agent
paths have a deterministic twin, and the deterministic one is the reference
implementation — not a stub for "no API key".

- With `XAI_API_KEY` set → xAI Grok via the OpenAI SDK (`baseURL: https://api.x.ai/v1`)
- Without → the **Demo Agent**, a rule engine that produces the same shape

Failures (credit, rate limit, timeout) fall back to the Demo Agent and say so in the UI.
Running without a key is the *intended* demo mode, not a degraded one.

---

## Running it

Needs Node 20+ (developed on 22). SQLite ships inside `better-sqlite3`; `data/` is
created on migrate.

```bash
npm install
cp .env.example .env.local     # works with no key at all
npm run db:migrate
npm run db:seed
npm run dev                    # http://localhost:3000
```

`npm run verify` runs the whole gate: `lint → typecheck → unit → build → e2e`.

**When you rebuild, restart the server.** `next start` holds the build it booted with; a
`npm run build` underneath a running server makes an open browser tab request chunks that
no longer exist, which looks exactly like the site dying.

### Databases

Three separate SQLite files so a test run never disturbs a demo you are about to record:

| File | Used by |
|---|---|
| `data/5bun.db` | `npm run dev` / `npm run start` |
| `data/e2e.db` | Playwright (`DATABASE_URL` set in `playwright.config.ts`) |
| `data/test.db` | Vitest |

---

## Layout

```
src/app/          Next.js App Router — pages under /, /app, /gift, /reservations,
                  /reservation/[id], /merchant/**, plus /api/**
src/components/   consumer/ and merchant/ UI, plus shared status + confidence pieces
src/lib/
  agents/         consumer.ts, merchant.ts, shop-dialogue.ts, provider.ts, schemas.ts
  inventory/      verification.ts (the live check), availability.ts, confidence.ts
  holds/          service.ts (the hold state machine), expiry.ts
  search/         service.ts (the one place an Offer is built), selection.ts
  merchant/       operations.ts (all merchant arithmetic), prose.ts, purchase-orders.ts
  customer/       service.ts (enquiries), policies.ts
  consent/        service.ts (gift preference sharing)
  i18n.ts         consumer chrome dictionary (ko/en/zh)
  i18n-merchant.ts  source-keyed translation table + statusDict/freshnessLabel/mt()
  labels.ts       colour + place names — a leaf module, safe for client bundles
docs/             CONTRACT.md, CONTRACT-SCENARIOS.md, UI-SPEC.md, DEMO-SCRIPT.md
figma/            a Figma plugin that builds the app's screens inside Figma
tests/unit/       13 files, 167 tests (vitest)
tests/e2e/        19 specs across 4 files (playwright)
```

### Things that are easy to get wrong

- **`composeOffer` in `search/service.ts` is the only place an `Offer` is constructed.**
  Do not assemble one anywhere else, or the screens will disagree about stock.
- **Database access is synchronous** (`better-sqlite3`): `.all()` / `.get()` / `.run()`.
  A `better-sqlite3` transaction cannot span an `await`. Writes go through
  `inWriteTransaction()`, which runs the statement through `tx.immediate()`.
- **Holds are idempotent.** A double-clicked button must not book twice; the key is
  derived if the client does not send one. `tests/unit/hold-concurrency.test.ts` races
  two real OS processes for the last unit and asserts exactly one `CONFIRMED`.
- **Agent output is Zod-validated** before it reaches a screen (`agents/schemas.ts`).

---

## Languages (ko / en / zh)

The header toggle sets a `fivebun_locale` cookie, read server-side.

**The agent answers in the language the customer typed in**, not the toggle: Hangul → ko,
Han → zh, Latin → en. The toggle is the UI language and the fallback when the text
carries no signal (`resolveReplyLocale` in `agents/consumer.ts`).

Two translation mechanisms, for two different problems:

1. **`mt(locale, "한국어 원문")`** — screen copy, keyed on the Korean source string.
   Missing entries fall back to Korean, so a gap degrades to one Korean line rather than
   a broken screen.
2. **`lib/merchant/prose.ts`** — sentences the server *composes* from numbers (the
   morning brief, stockout reasoning, quantity formulas, hold decisions). These have no
   fixed source string to key on, so each language is written separately. The numbers are
   computed once; only the wording differs.

### What is deliberately never translated

Names and records. Translating them would misreport what someone actually wrote:

- shop names, product names, addresses, people's names
- the customer's own enquiry text
- `store_policies.approved_text` — wording the owner approved
- audit records (`hold_events.note`, `purchase_order_events.note`, `agent_actions.summary`)

### Two tests guard this

- `tests/unit/i18n-coverage.test.ts` — walks the source for every `t("…")` call and fails
  if any Korean key lacks an EN or ZH entry.
- `tests/e2e/locale-sweep.spec.ts` — loads 8 real pages in EN and ZH and fails on any
  Hangul left on screen. It reads the untranslatable names and records **from the
  database**, so it keeps working as seed data changes. This catches what the unit test
  cannot: a date formatter hard-wired to Korean, a status pill never handed the locale, a
  sentence composed on the server.

If you add a screen, use `formatStamp` / `formatClock` / `formatAge` / `formatDuration`
from `lib/time.ts` (locale-aware), not the `*Ko` variants.

---

## Scenarios the demo is built around

Documented in `docs/CONTRACT-SCENARIOS.md`, covered by `tests/e2e/scenarios.spec.ts`.

1. **Canadian tourist, in English** — a gift request near Seongsu. The agent structures
   the sentence, asks *one* clarifying question rather than guessing, then returns three
   local candidates.
2. **Consumer Agent ↔ Shop Agent** — a four-turn protocol: availability inquiry → live
   POS read → hold request (with idempotency key) → confirmation with a pickup code.
   After the hold, available stock drops and a further hold is refused.
3. **Consent-gated gift preferences** — nothing is exchanged until the other person has
   sharing on *and* approves this specific request. Single-use, time-boxed, revocable, and
   the consent can never exceed what was asked for.

Safety behaviours in `tests/e2e/safety.spec.ts`: out-of-stock holds are rejected with a
substitute that respects the stated budget; staff accounts cannot approve purchase
orders; refund enquiries are handed to the owner rather than auto-resolved.

---

## Figma

`figma/` is a plugin that builds the app inside Figma as real auto-layout frames, paint
and text styles — not an exported picture. Figma desktop → Plugins → Development →
Import plugin from manifest → `figma/manifest.json`. Set `LOCALE` at the top of
`figma/code.js` to build in ko, en or zh. See `figma/README.md`.

---

## Out of scope (do not add without asking)

Real payment, real POS integration, delivery, multi-store cart, native app, deployment.

---

## Current state

Verified green at the time of writing: lint 0, tsc 0, 167 unit tests, 19 E2E specs,
production build succeeds.

Known gaps:

- The stored **customer-case seed text** is Korean by nature (it is what a customer
  wrote). That is correct, not a bug.
- The merchant console has no auth; `DEMO_STORE_ID` / `DEMO_MERCHANT_USER_ID` stand in
  for a session. Role checks exist for purchase-order approval only.
- `/app` frames the live site in an iframe at phone size. It is the real app, so any
  change to `/` shows up there immediately.
