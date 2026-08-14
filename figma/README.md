# 5BUN — Figma version

This folder builds the 5BUN app **inside Figma** as a real, editable file: auto-layout
frames, paint and text styles from the same tokens `src/app/globals.css` uses, and a
small component kit. It is a plugin rather than an exported picture, because a picture
starts drifting from the product the first time either one changes.

## Run it (about 30 seconds)

1. Open the Figma **desktop app** (plugin development needs the desktop app, not the browser).
2. Open or create a file to build into.
3. Menu → **Plugins → Development → Import plugin from manifest…**
4. Choose `figma/manifest.json` from this repo.
5. Menu → **Plugins → Development → 5BUN — App UI**.

It draws seven frames and selects them. Re-running adds another set, so undo (`⌘Z`)
before a second run, or run into a fresh page.

## What gets built

| Frame | Size | What it shows |
|---|---|---|
| `01 · Home` | 390×844 | Neighbourhood map with walking rings, live-shop count, composer, example prompts |
| `02 · Search results` | 390×844 | The customer's sentence → structured constraints → offer cards with verification state |
| `03 · Agent ↔ Shop agent` | 390×844 | The four-turn protocol, ending in a confirmed hold and a pickup code |
| `04 · Reservation` | 390×844 | Countdown, pickup code, pickup store, and the stock evidence the hold rests on |
| `05 · Gift consent` | 390×844 | What is asked for, what is never asked for, and the single-use consent |
| `06 · Merchant operations` | 1280×980 | Morning brief, counters, stockout-risk card with its working and formula |
| `07 · Design system` | 1280×900 | Colour styles, type scale, and the component kit |

Also created, as reusable Figma styles:

- **16 paint styles** — `ground/*`, `ink/*`, `brand/*`, `state/*`
- **6 text styles** — display, title, subtitle, body, caption, label

## Language

The top of `code.js` has one switch:

```js
const LOCALE = "ko";   // "ko" | "en" | "zh"
```

Change it, save, and re-run to get the same seven screens in that language — the same
three the product ships. Store names, product names and addresses stay in Korean on
purpose: those are the names written on the shop's own sign, and the app does not
translate them either.

## Fonts

The web app self-hosts Pretendard and Quicksand, which will not be in most Figma
accounts. The plugin tries `Pretendard → Pretendard Variable → Noto Sans KR → Inter`,
takes the first that loads, and then checks which weights that family actually ships,
so a missing `SemiBold` quietly becomes `Medium` instead of failing the build halfway.

For an exact match, install [Pretendard](https://github.com/orioncactus/pretendard)
locally before running.

## Where the numbers came from

Every figure on the screens is the demo store's real one — 베이직 성수 플래그십, 여성
옥스퍼드 셔츠 at 38,000원, 3 on the shelf, reorder 7 with the formula
`7 = target 8 − on hand 1`. A Figma frame and the running app can be put side by side
without either of them lying.

The three verification states on the cards are the product's actual model, not a visual
mood: `VERIFIED` quotes a live count as fact, `MERCHANT_PENDING` says the owner has been
asked, and `UNVERIFIED` shows an estimate **and labels it one**.

## If this file and the code disagree

The code wins. This plugin is a design surface generated from the same tokens, not the
source of truth for them.
