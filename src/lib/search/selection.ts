import type { Offer } from "@/lib/types";

/**
 * Turning a *second* sentence into a choice among the offers already on screen.
 *
 * The demo's step 4 is typed, not clicked: after the three white shirts are listed the
 * customer writes "가장 가까운 곳" and the consumer agent must reserve that one instead of
 * running another search. This module is the decision, kept pure (no DB, no React, no
 * fetch) so it can be unit-tested and so the search UI can call it before every request.
 *
 * The rule that keeps it safe: when the sentence looks like a *new* search we return
 * `null` and let the search API handle it. Selecting the wrong shirt is worse than
 * searching twice.
 */

export type SelectionKind = "INDEX" | "NEAREST" | "CHEAPEST" | "MOST_CERTAIN" | "STORE_NAME";

export type SelectionMatch = {
  offer: Offer;
  kind: SelectionKind;
  /** Korean phrase the agent echoes back: "가장 가까운 곳". */
  label: string;
};

/** Words that mean "act on one of the results" — they defeat the new-search guard. */
const SELECTION_VERBS = /(예약|잡아|선택|골라|고를|이걸로|그걸로|이거로|여기로|거기로|주문|부탁)/;
/** Words that mean "go find something" … */
const SEARCH_VERBS = /(찾아|검색|구해|추천|알려|보여|필요해|필요합니다|있나요|있을까|사고\s*싶)/;
/** … but only when the sentence also names something to look for. */
const SEARCH_SUBJECTS =
  /(셔츠|티셔츠|니트|자켓|재킷|블레이저|바지|슬랙스|팬츠|데님|신발|구두|로퍼|스니커즈|원피스|코트|만원|원\s*이하|사이즈|색상)/;

/** A selection command is short; a search sentence is not. */
const MAX_COMMAND_LENGTH = 40;

const NEAREST_PATTERN = /(가까운|가깝|가까워|최단|근접|도보가짧)/;
const CHEAPEST_PATTERN = /(싼|저렴|최저가|가격이낮|제일쌈)/;
const CERTAIN_PATTERN = /(확실|확률이높|높은확률|믿을만|재고가많)/;

const ORDINAL_WORDS: Array<[RegExp, number]> = [
  [/(첫번째|첫째|처음것|맨위|제일위|맨처음)/, 0],
  [/(두번째|둘째)/, 1],
  [/(세번째|셋째)/, 2],
  [/(네번째|넷째)/, 3],
];

/**
 * The offer the sentence points at, or `null` when it is a new search.
 * Recognises 가장 가까운 곳 / 첫 번째 / 1번 / 가장 싼 / 가장 확실한 / 상점 이름.
 */
export function matchSelectionCommand(text: string, offers: Offer[]): Offer | null {
  return resolveSelection(text, offers)?.offer ?? null;
}

/** Same decision as `matchSelectionCommand`, plus why — used for the agent's reply line. */
export function resolveSelection(text: string, offers: Offer[]): SelectionMatch | null {
  if (offers.length === 0) return null;
  const raw = text.trim();
  if (!raw) return null;

  const explicitPick = SELECTION_VERBS.test(raw);
  if (!explicitPick) {
    if (SEARCH_VERBS.test(raw) && SEARCH_SUBJECTS.test(raw)) return null;
    if (raw.length > MAX_COMMAND_LENGTH) return null;
  }

  const compact = normalize(raw);

  const index = matchIndex(compact);
  if (index !== null) {
    const offer = offers[index];
    return offer ? { offer, kind: "INDEX", label: `${index + 1}번째 결과` } : null;
  }
  if (NEAREST_PATTERN.test(compact)) {
    return { offer: pickBy(offers, byNearest), kind: "NEAREST", label: "가장 가까운 곳" };
  }
  if (CHEAPEST_PATTERN.test(compact)) {
    return { offer: pickBy(offers, byCheapest), kind: "CHEAPEST", label: "가장 저렴한 곳" };
  }
  if (CERTAIN_PATTERN.test(compact)) {
    return { offer: pickBy(offers, byCertain), kind: "MOST_CERTAIN", label: "재고가 가장 확실한 곳" };
  }

  const store = matchStoreName(compact, offers);
  if (store) return { offer: store, kind: "STORE_NAME", label: store.store.name };

  return null;
}

/* ────────────────────────────────── matchers ────────────────────────────────── */

function matchIndex(compact: string): number | null {
  for (const [pattern, index] of ORDINAL_WORDS) {
    if (pattern.test(compact)) return index;
  }
  // "1번", "2번째", "3 번" — a bare digit alone is too ambiguous to act on.
  const numbered = compact.match(/([1-9])번(?:째)?/);
  if (numbered) return Number(numbered[1]) - 1;
  return null;
}

/** "성수 셔츠랩에 예약해줘" and the bare fragment "셔츠랩" both point at store_2. */
function matchStoreName(compact: string, offers: Offer[]): Offer | null {
  const contained = offers.filter((offer) => compact.includes(normalize(offer.store.name)));
  if (contained.length > 0) return contained[0];

  if (compact.length < 2) return null;
  const partial = offers.filter((offer) => normalize(offer.store.name).includes(compact));
  // "성수" matches two stores — ambiguous, so we ask again instead of guessing.
  const distinctStores = new Set(partial.map((offer) => offer.store.id));
  return distinctStores.size === 1 ? partial[0] : null;
}

/* ───────────────────────────────── comparators ──────────────────────────────── */

function pickBy(offers: Offer[], compare: (a: Offer, b: Offer) => number): Offer {
  return [...offers].sort(compare)[0];
}

function byNearest(a: Offer, b: Offer): number {
  if (a.walkingMinutes !== b.walkingMinutes) return a.walkingMinutes - b.walkingMinutes;
  if (a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
  return b.inventory.pAvailable - a.inventory.pAvailable;
}

function byCheapest(a: Offer, b: Offer): number {
  if (a.product.price !== b.product.price) return a.product.price - b.product.price;
  return b.inventory.pAvailable - a.inventory.pAvailable;
}

function byCertain(a: Offer, b: Offer): number {
  if (a.inventory.pAvailable !== b.inventory.pAvailable) {
    return b.inventory.pAvailable - a.inventory.pAvailable;
  }
  return a.walkingMinutes - b.walkingMinutes;
}

function normalize(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}
