import { and, eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { products, stores } from "@/db/schema";
import type { Product, Store } from "@/db/schema";
import { colorLabel } from "@/lib/labels";
import {
  DEFAULT_ORIGIN,
  haversineKm,
  resolveLocation,
  walkingMinutes,
  type LatLng,
} from "@/lib/geo";
import {
  getAvailability,
  getAvailabilityMap,
  key,
  type AvailabilityView,
} from "@/lib/inventory/availability";
import { availabilityProbability } from "@/lib/inventory/confidence";
import { countLiveChecksToday } from "@/lib/inventory/verification";
import { hhmmLte, isPast, nowIso, seoulHhMm, seoulTodayAt } from "@/lib/time";
import type {
  Gender,
  GiftConstraints,
  Offer,
  OfferInventory,
  OfferProduct,
  OfferStore,
  Locale,
  OfferVerification,
  SearchIntent,
  SubstituteOffer,
} from "@/lib/types";

/**
 * Catalogue search for the consumer agent.
 *
 * Everything a shopper is shown — quantity, P(available), observed_at, price, distance —
 * is read or computed here. The agent layer may only phrase what this module returns.
 *
 * `composeOffer` is the one and only place an `Offer` is built, so `searchOffers`,
 * `buildOffer` and `findSubstitutes` can never disagree about stock or freshness.
 */

const DEFAULT_SEARCH_LIMIT = 12;
const DEFAULT_SUBSTITUTE_LIMIT = 3;
/** How far above the original price a substitute may sit when no budget was stated. */
const SUBSTITUTE_PRICE_HEADROOM = 1.15;

/* ────────────────────────────── vocabulary tables ───────────────────────────── */

/** Keyword → category. Longest/most specific first (티셔츠 contains 셔츠). */
const CATEGORY_KEYWORDS: Array<[string, string]> = [
  ["티셔츠", "TSHIRT"],
  ["반팔", "TSHIRT"],
  ["맨투맨", "TSHIRT"],
  ["셔츠", "SHIRT"],
  ["남방", "SHIRT"],
  ["와이셔츠", "SHIRT"],
  ["니트", "KNIT"],
  ["스웨터", "KNIT"],
  ["가디건", "KNIT"],
  ["블레이저", "JACKET"],
  ["자켓", "JACKET"],
  ["재킷", "JACKET"],
  ["코트", "JACKET"],
  ["슬랙스", "PANTS"],
  ["팬츠", "PANTS"],
  ["바지", "PANTS"],
  ["청바지", "PANTS"],
  ["데님", "PANTS"],
  ["스니커즈", "SHOES"],
  ["운동화", "SHOES"],
  ["구두", "SHOES"],
  ["신발", "SHOES"],
  ["원피스", "DRESS"],
];

const CATEGORY_LABELS: Record<string, string> = {
  SHIRT: "셔츠",
  TSHIRT: "티셔츠",
  KNIT: "니트",
  JACKET: "자켓",
  PANTS: "바지",
  SHOES: "신발",
  ACCESSORY: "액세서리",
  DRESS: "원피스",
};

const GENDER_LABELS: Record<Gender, string> = {
  MEN: "남성",
  WOMEN: "여성",
  UNISEX: "공용",
};

/** Synonyms the catalogue does not store — normalised to the seed colour spelling. */
const COLOR_ALIASES: Record<string, string> = {
  흰: "화이트",
  흰색: "화이트",
  하양: "화이트",
  하얀: "화이트",
  WHITE: "화이트",
  검정: "블랙",
  검은: "블랙",
  BLACK: "블랙",
  IVORY: "아이보리",
  CREAM: "크림",
  NAVY: "네이비",
  GRAY: "그레이",
  GREY: "그레이",
  BEIGE: "베이지",
};

const SIZE_ALIASES: Record<string, string> = {
  스몰: "S",
  미디움: "M",
  미디엄: "M",
  라지: "L",
  엑스라지: "XL",
  프리: "FREE",
};

/**
 * Colour neighbours for substitutes: 화이트 ↔ 아이보리 ↔ 크림 ↔ 라이트그레이.
 * Anything inside the same chain counts as a near neighbour; the distance along the
 * chain only breaks ties between equally trustworthy offers.
 */
const COLOR_CHAINS: string[][] = [
  ["화이트", "아이보리", "크림", "라이트그레이"],
  ["블랙", "차콜", "다크그레이"],
  ["네이비", "인디고", "다크블루"],
  ["그레이", "라이트그레이", "멜란지그레이"],
  ["베이지", "크림", "카키"],
];

/* ─────────────────────────────── gift vocabulary ────────────────────────────── */

/** Gift bucket the customer named → the catalogue categories it may be served from. */
const GIFT_CATEGORY_MAP: Record<string, string[]> = {
  design_accessory: ["LEATHER", "ACCESSORY", "HOMEWARE"],
  stationery: ["STATIONERY"],
  food: ["COFFEE"],
  beauty: ["FRAGRANCE", "BEAUTY"],
  fashion_accessory: ["ACCESSORY", "LEATHER"],
};

/** The customer's own word for an interest → the bucket we score against. */
const INTEREST_ALIASES: Record<string, string> = {
  디자인: "design",
  소품: "design",
  커피: "coffee",
  원두: "coffee",
  문구: "stationery",
  뷰티: "beauty",
  향수: "beauty",
  패션: "fashion",
  가죽: "fashion",
  음식: "food",
  간식: "food",
};

/**
 * What counts as "this matches their interest". An interest scores **at most once** per
 * product, so an item carrying three design-ish tags never outranks an item that speaks
 * to both stated interests — which is what puts the coffee gift set at the top for
 * "design and coffee".
 */
const INTEREST_SIGNALS: Record<string, { tags: string[]; categories: string[] }> = {
  design: {
    tags: ["handmade", "minimal", "neutral_tone"],
    categories: ["LEATHER", "ACCESSORY", "HOMEWARE", "STATIONERY"],
  },
  coffee: { tags: [], categories: ["COFFEE"] },
  food: { tags: [], categories: ["COFFEE"] },
  stationery: { tags: [], categories: ["STATIONERY"] },
  beauty: { tags: ["fragrance"], categories: ["FRAGRANCE", "BEAUTY"] },
  fashion: { tags: [], categories: ["ACCESSORY", "LEATHER"] },
};

/* ──────────────────────────────── public API ────────────────────────────────── */

export function searchOffers(
  intent: SearchIntent,
  opts: {
    limit?: number;
    now?: string;
    requestedQuantity?: number;
    /** Live shop-agent answers, keyed `storeId::productId`. */
    verifications?: Map<string, OfferVerification>;
  } = {},
): { offers: Offer[]; totalCandidates: number } {
  const now = opts.now ?? nowIso();
  const limit = Math.max(1, opts.limit ?? DEFAULT_SEARCH_LIMIT);
  const requestedQuantity = Math.max(1, opts.requestedQuantity ?? 1);
  const resolved = resolveIntent(intent);
  const origin = resolveLocation(resolved.location);
  const gift = resolved.gift;

  const candidates = collectCandidates(queryProducts(resolved), now);
  const totalCandidates = candidates.length;

  const offers = candidates
    .filter((candidate) => candidate.availability.available >= requestedQuantity)
    .map((candidate) => {
      const walking = walkingMinutes(distanceFrom(origin, candidate.store));
      const offer = composeOffer(candidate, {
        now,
        origin,
        requestedQuantity,
        matchReasons: buildMatchReasons(resolved, candidate.product, walking),
        pickupDeadline: gift?.pickupDeadline ?? null,
        language: resolved.language,
        verification: opts.verifications?.get(key(candidate.store.id, candidate.product.id)) ?? null,
      });
      // Only a gift search has interests to score; everything below it is the ordinary
      // ranking, so an ordinary search comes out in exactly the order it always has.
      return {
        offer,
        interestMatches: gift ? countInterestMatches(gift, candidate.product) : 0,
      };
    })
    .sort((a, b) =>
      a.interestMatches === b.interestMatches
        ? compareOffers(a.offer, b.offer)
        : b.interestMatches - a.interestMatches,
    )
    .slice(0, limit)
    .map((ranked) => ranked.offer);

  return { offers, totalCandidates };
}

/** offerId is `${storeId}:${productId}`. */
export function getOfferById(offerId: string, opts: { now?: string } = {}): Offer | null {
  const separator = offerId.indexOf(":");
  if (separator <= 0 || separator === offerId.length - 1) return null;
  return buildOffer(offerId.slice(0, separator), offerId.slice(separator + 1), {
    now: opts.now,
  });
}

export function buildOffer(
  storeId: string,
  productId: string,
  opts: {
    now?: string;
    origin?: { latitude: number; longitude: number };
    matchReasons?: string[];
  } = {},
): Offer | null {
  const now = opts.now ?? nowIso();
  const store = db.select().from(stores).where(eq(stores.id, storeId)).get();
  const product = db.select().from(products).where(eq(products.id, productId)).get();
  if (!store || !product) return null;

  const availability = getAvailability(storeId, productId, { now });
  return composeOffer(
    { store, product, availability },
    {
      now,
      origin: opts.origin ?? DEFAULT_ORIGIN,
      requestedQuantity: 1,
      matchReasons: opts.matchReasons,
    },
  );
}

/** Same colour/size/price band first, then relaxed one axis at a time. */
export function findSubstitutes(params: {
  productId: string;
  storeId?: string;
  intent?: Partial<SearchIntent>;
  excludeOfferIds?: string[];
  limit?: number;
  now?: string;
}): SubstituteOffer[] {
  const now = params.now ?? nowIso();
  const limit = Math.max(1, params.limit ?? DEFAULT_SUBSTITUTE_LIMIT);
  const base = db.select().from(products).where(eq(products.id, params.productId)).get();
  if (!base) return [];

  const baseStore = params.storeId
    ? (db.select().from(stores).where(eq(stores.id, params.storeId)).get() ?? null)
    : null;
  const intent = params.intent ?? {};
  // A gift substitute may change colour or shop, never the tag constraints the customer
  // stated — "no liquids in my carry-on" is not a preference we get to relax. The gift
  // buckets are dropped here on purpose: the base product's category is the harder rule.
  const gift = intent.gift
    ? toGiftFilter(intent.gift, intent.language ?? "ko", [])
    : null;

  // Hard constraints survive every substitution: category, size, gender, price band.
  const filter: CatalogueFilter = {
    language: intent.language ?? "ko",
    category: base.category,
    color: null,
    // A gift has no size to match and is not bought for the shopper's own body.
    size: gift ? null : normalizeSize(intent.size ?? base.size),
    gender: gift ? null : (intent.gender ?? base.gender),
    // A substitute has to sit in the same price band. With a stated budget we use it;
    // without one, allow a little headroom over the original (so a 42,000원 아이보리 can
    // stand in for a 39,000원 화이트) but never a 59,000원 upsell.
    maxPrice: intent.maxPrice ?? Math.round(base.price * SUBSTITUTE_PRICE_HEADROOM),
    minPrice: intent.minPrice ?? null,
    location: intent.location ?? null,
    gift,
  };

  const origin = resolveLocation(filter.location);
  const excluded = new Set(params.excludeOfferIds ?? []);
  const baseColor = normalizeToken(base.color);

  const ranked = collectCandidates(queryProducts(filter), now)
    .filter((candidate) => candidate.availability.available > 0)
    .filter(
      (candidate) =>
        !(candidate.product.id === base.id && candidate.store.id === params.storeId),
    )
    .filter((candidate) => !excluded.has(offerIdOf(candidate.store.id, candidate.product.id)))
    .map((candidate) => {
      const chainDistance = colorChainDistance(baseColor, normalizeToken(candidate.product.color));
      const colorTier = chainDistance === 0 ? 0 : chainDistance === Infinity ? 2 : 1;
      const storeTier = params.storeId && candidate.store.id !== params.storeId ? 1 : 0;
      const walking = walkingMinutes(distanceFrom(origin, candidate.store));
      const offer = composeOffer(candidate, {
        now,
        origin,
        requestedQuantity: 1,
        matchReasons: buildMatchReasons(filter, candidate.product, walking),
        pickupDeadline: gift?.pickupDeadline ?? null,
        language: filter.language,
      });
      return {
        offer,
        // One relaxed axis (colour *or* store) always beats two.
        tier: colorTier + storeTier,
        chainDistance: chainDistance === Infinity ? 99 : chainDistance,
      };
    })
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.offer.inventory.pAvailable !== b.offer.inventory.pAvailable) {
        return b.offer.inventory.pAvailable - a.offer.inventory.pAvailable;
      }
      if (a.chainDistance !== b.chainDistance) return a.chainDistance - b.chainDistance;
      return compareOffers(a.offer, b.offer);
    })
    .slice(0, limit);

  return ranked.map(({ offer }) => describeSubstitute(offer, base, baseStore, filter));
}

/* ──────────────────────────── offer construction ────────────────────────────── */

type OfferCandidate = {
  store: Store;
  product: Product;
  availability: AvailabilityView;
};

type ComposeOptions = {
  now: string;
  origin: LatLng;
  requestedQuantity: number;
  matchReasons?: string[];
  /** A gift bought before a flight has a hard collection deadline. */
  pickupDeadline?: string | null;
  /** Blocking reasons are written in the customer's language. Defaults to Korean. */
  language?: Locale;
  /** The shop agent's live answer, when it has already been asked. */
  verification?: OfferVerification | null;
};

/** The single constructor for `Offer`. Nothing else may assemble one. */
function composeOffer(candidate: OfferCandidate, opts: ComposeOptions): Offer {
  const { store, product, availability } = candidate;
  const distanceKm = distanceFrom(opts.origin, store);
  const walking = walkingMinutes(distanceKm);
  const requested = Math.max(1, opts.requestedQuantity);
  const language = opts.language ?? "ko";
  const closesAtIso = closesAt(store, opts.now);

  const inventory: OfferInventory = {
    // A product a store has never counted has no snapshot; the empty id says so.
    snapshotId: availability.snapshotId ?? "",
    quantityOnHand: availability.onHand,
    reservedQuantity: availability.reserved,
    availableQuantity: availability.available,
    source: availability.source,
    sourceLabel: availability.confidence.sourceLabel,
    observedAt: availability.observedAt,
    freshnessLabel: availability.confidence.freshnessLabel,
    confidence: availability.confidence,
    pAvailable: availabilityProbability(availability.available, availability.confidence, requested),
    bucket: availability.confidence.bucket,
  };

  let canHold = availability.available >= requested;
  let holdBlockReason: string | null = null;
  if (availability.available <= 0) {
    holdBlockReason =
      language === "en"
        ? "There is nothing free to hold right now."
        : language === "zh"
          ? "目前没有可预留的库存。"
          : "지금은 예약 가능한 재고가 없습니다.";
  } else if (!canHold) {
    holdBlockReason =
      language === "en"
        ? `Only ${availability.available} left — fewer than the ${requested} you asked for.`
        : language === "zh"
          ? `剩余 ${availability.available} 件，少于您需要的 ${requested} 件。`
          : `요청 수량 ${requested}개보다 남은 재고가 적습니다 (현재 ${availability.available}개).`;
  }

  if (canHold) {
    const deadlineReason = deadlineBlockReason({
      store,
      closesAtIso,
      pickupDeadline: opts.pickupDeadline,
      walking,
      now: opts.now,
      language,
    });
    if (deadlineReason) {
      canHold = false;
      holdBlockReason = deadlineReason;
    }
  }

  return {
    offerId: offerIdOf(store.id, product.id),
    store: toOfferStore(store),
    product: toOfferProduct(product),
    distanceKm: Math.round(distanceKm * 100) / 100,
    walkingMinutes: walking,
    inventory,
    isOpenNow: isOpenNow(store, opts.now),
    closesAtIso,
    canHold,
    holdBlockReason,
    verification: opts.verification ?? null,
    matchReasons: opts.matchReasons ?? [walkChip(language, walking)],
  };
}

/**
 * The real collection window is `[now + walk, min(closing time, deadline)]`; we block the
 * hold only when that window is already empty. Closing *earlier* than the deadline is not
 * itself a problem — a workshop that shuts at 20:00 still serves a 21:00 flight — so the
 * test is against the earlier of the two, never against the deadline alone. A deadline
 * that has already passed says the intent is stale, not that this shop failed.
 */
function deadlineBlockReason(input: {
  store: Store;
  closesAtIso: string;
  pickupDeadline: string | null | undefined;
  walking: number;
  now: string;
  language: Locale;
}): string | null {
  if (!input.pickupDeadline) return null;
  const deadline = Date.parse(input.pickupDeadline);
  const now = Date.parse(input.now);
  const closes = Date.parse(input.closesAtIso);
  if (!Number.isFinite(deadline) || !Number.isFinite(now) || !Number.isFinite(closes)) {
    return null;
  }
  if (deadline <= now) return null;

  const latestHandover = Math.min(closes, deadline);
  if (now + input.walking * 60_000 <= latestHandover) return null;

  const clock = seoulHhMm(input.pickupDeadline);
  if (closes < deadline) {
    return input.language === "en"
      ? `This shop closes at ${input.store.closeTime}, too early to collect it before your ${clock} deadline.`
      : input.language === "zh"
        ? `该店 ${input.store.closeTime} 关门，赶不上您 ${clock} 的取货时间。`
        : `이 매장은 ${input.store.closeTime}에 닫아 ${clock} 픽업 기한 안에 수령하기 어렵습니다.`;
  }
  return input.language === "en"
    ? `A ${input.walking}-minute walk no longer fits before your ${clock} deadline.`
    : input.language === "zh"
      ? `步行 ${input.walking} 分钟，已赶不上 ${clock} 的取货时间。`
      : `${clock} 픽업 기한까지 도보 ${input.walking}분 거리를 다녀오기 어렵습니다.`;
}

function toOfferStore(store: Store): OfferStore {
  return {
    id: store.id,
    name: store.name,
    address: store.address,
    openTime: store.openTime,
    closeTime: store.closeTime,
    phone: store.phone,
    connectorStatus: store.connectorStatus,
    connectorKind: store.connectorKind,
  };
}

function toOfferProduct(product: Product): OfferProduct {
  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    category: product.category,
    color: product.color,
    size: product.size,
    gender: product.gender,
    price: product.price,
    sku: product.sku,
    description: product.description,
  };
}

function distanceFrom(origin: LatLng, store: Store): number {
  return haversineKm(origin, { latitude: store.latitude, longitude: store.longitude });
}

function isOpenNow(store: Store, now: string): boolean {
  const clock = seoulHhMm(now);
  // Stores that close after midnight ("18:00"–"02:00") wrap around the day boundary.
  if (hhmmLte(store.openTime, store.closeTime)) {
    return hhmmLte(store.openTime, clock) && hhmmLte(clock, store.closeTime);
  }
  return hhmmLte(store.openTime, clock) || hhmmLte(clock, store.closeTime);
}

function closesAt(store: Store, now: string): string {
  const today = seoulTodayAt(store.closeTime, now);
  if (!isPast(today, now)) return today;
  return new Date(new Date(today).getTime() + 24 * 60 * 60 * 1000).toISOString();
}

function compareOffers(a: Offer, b: Offer): number {
  if (a.inventory.pAvailable !== b.inventory.pAvailable) {
    return b.inventory.pAvailable - a.inventory.pAvailable;
  }
  if (a.walkingMinutes !== b.walkingMinutes) return a.walkingMinutes - b.walkingMinutes;
  if (a.product.price !== b.product.price) return a.product.price - b.product.price;
  return a.offerId.localeCompare(b.offerId);
}

function offerIdOf(storeId: string, productId: string): string {
  return `${storeId}:${productId}`;
}

/* ─────────────────────────────── catalogue read ─────────────────────────────── */

type CatalogueFilter = {
  /** The language every chip and sentence built from this filter comes out in. */
  language: Locale;
  category: string | null;
  color: string | null;
  size: string | null;
  gender: Gender | null;
  maxPrice: number | null;
  minPrice: number | null;
  location: string | null;
  /** Gift-only constraints. `null` for an ordinary product search. */
  gift: GiftFilter | null;
};

/** `GiftConstraints` after normalisation, ready to filter and rank with. */
type GiftFilter = {
  /** Catalogue categories the gift buckets map to. Empty means "no restriction". */
  categories: string[];
  requireTags: string[];
  excludeTags: string[];
  interests: string[];
  pickupDeadline: string | null;
  language: Locale;
};

function queryProducts(filter: CatalogueFilter): Product[] {
  const conditions: SQL[] = [];
  // Comparisons are exact but case/space-insensitive on both sides.
  if (filter.gift && filter.gift.categories.length > 0) {
    const categories = filter.gift.categories.map((c) => sql`${c}`);
    conditions.push(
      sql`upper(replace(${products.category}, ' ', '')) in (${sql.join(categories, sql`, `)})`,
    );
  } else if (filter.category) {
    conditions.push(
      sql`upper(replace(${products.category}, ' ', '')) = ${normalizeToken(filter.category)}`,
    );
  }
  if (filter.color) {
    conditions.push(
      sql`upper(replace(${products.color}, ' ', '')) = ${normalizeColor(filter.color)}`,
    );
  }
  if (filter.size) {
    conditions.push(
      sql`upper(replace(${products.size}, ' ', '')) = ${normalizeSize(filter.size)}`,
    );
  }
  if (filter.gender) {
    // A man's search also matches unisex stock; a unisex search stays unisex.
    conditions.push(
      filter.gender === "UNISEX"
        ? sql`${products.gender} = 'UNISEX'`
        : sql`${products.gender} IN (${filter.gender}, 'UNISEX')`,
    );
  }
  if (filter.maxPrice !== null) conditions.push(sql`${products.price} <= ${filter.maxPrice}`);
  if (filter.minPrice !== null) conditions.push(sql`${products.price} >= ${filter.minPrice}`);

  const rows = db
    .select()
    .from(products)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .all();

  // Tags live as a JSON array in a text column, so this one stays in TypeScript.
  const gift = filter.gift;
  return gift ? rows.filter((row) => matchesGiftTags(row, gift)) : rows;
}

/** `requireTags` must all be present; a single `excludeTags` hit disqualifies the item. */
function matchesGiftTags(product: Product, gift: GiftFilter): boolean {
  if (gift.requireTags.length === 0 && gift.excludeTags.length === 0) return true;
  const tags = parseTags(product.tags);
  if (gift.excludeTags.some((tag) => tags.has(tag))) return false;
  return gift.requireTags.every((tag) => tags.has(tag));
}

/**
 * `products.tags` is operator-editable JSON. A malformed value must never take the
 * search down — it just means the product carries no tags, so it fails `requireTags`.
 */
function parseTags(raw: string | null | undefined): Set<string> {
  const out = new Set<string>();
  if (!raw) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!Array.isArray(parsed)) return out;
  for (const entry of parsed) {
    if (typeof entry !== "string") continue;
    const tag = entry.trim().toLowerCase();
    if (tag) out.add(tag);
  }
  return out;
}

/**
 * Every (store, product) pair the catalogue actually carries, with one batched
 * availability read for the whole list — never one query per row.
 */
function collectCandidates(matching: Product[], now: string): OfferCandidate[] {
  if (matching.length === 0) return [];
  const availability = getAvailabilityMap({ now });
  const storeRows = db.select().from(stores).all();
  const candidates: OfferCandidate[] = [];
  for (const store of storeRows) {
    for (const product of matching) {
      const view = availability.get(key(store.id, product.id));
      if (!view) continue; // this store does not carry the item at all
      candidates.push({ store, product, availability: view });
    }
  }
  return candidates;
}

/* ─────────────────────────────── intent handling ────────────────────────────── */

function resolveIntent(intent: SearchIntent): CatalogueFilter {
  const gift = resolveGiftFilter(intent);
  if (gift) {
    return {
      language: intent.language,
      // In gift mode the categories come from the gift buckets, and colour/size/gender
      // stop being hard filters: a keyring has no size and is not bought for a body.
      category: null,
      color: null,
      size: null,
      gender: null,
      maxPrice: intent.maxPrice ?? null,
      minPrice: intent.minPrice ?? null,
      location: intent.location ?? null,
      gift,
    };
  }
  return {
    language: intent.language,
    category: resolveCategory(intent),
    color: intent.color ? normalizeColor(intent.color) : null,
    size: intent.size ? normalizeSize(intent.size) : null,
    gender: intent.gender ?? null,
    maxPrice: intent.maxPrice ?? null,
    minPrice: intent.minPrice ?? null,
    location: intent.location ?? null,
    gift: null,
  };
}

/** null when this is an ordinary product search, so nothing about it changes. */
function resolveGiftFilter(intent: SearchIntent): GiftFilter | null {
  if (!intent.gift) return null;
  const explicit = intent.category?.trim();
  // When the customer named no gift bucket, an explicit category still narrows the shelf.
  const fallbackCategories = explicit
    ? [inferCategory(explicit) ?? normalizeToken(explicit)]
    : [];
  const gift = toGiftFilter(intent.gift, intent.language, fallbackCategories);
  const stated =
    intent.gift.isGift ||
    gift.requireTags.length > 0 ||
    gift.excludeTags.length > 0 ||
    gift.categories.length > 0;
  return stated ? gift : null;
}

function toGiftFilter(
  gift: GiftConstraints,
  language: Locale | undefined,
  fallbackCategories: string[],
): GiftFilter {
  const categories = uniqueStrings(
    toStringArray(gift.giftCategories).flatMap(
      (bucket) => GIFT_CATEGORY_MAP[bucket.trim().toLowerCase()] ?? [normalizeToken(bucket)],
    ),
  );
  return {
    categories: categories.length > 0 ? categories : uniqueStrings(fallbackCategories),
    requireTags: normalizeTagList(gift.requireTags),
    excludeTags: normalizeTagList(gift.excludeTags),
    interests: uniqueStrings(
      toStringArray(gift.interests).map((interest) => {
        const token = interest.trim().toLowerCase();
        return INTEREST_ALIASES[token] ?? token;
      }),
    ),
    pickupDeadline: gift.pickupDeadline ?? null,
    language: language ?? "ko",
  };
}

/** How many of the stated interests this product speaks to — one point each, never more. */
function countInterestMatches(gift: GiftFilter, product: Product): number {
  if (gift.interests.length === 0) return 0;
  const tags = parseTags(product.tags);
  const category = normalizeToken(product.category);
  let matches = 0;
  for (const interest of gift.interests) {
    const signal = INTEREST_SIGNALS[interest];
    if (signal) {
      if (signal.categories.includes(category) || signal.tags.some((tag) => tags.has(tag))) {
        matches += 1;
      }
      continue;
    }
    // Consented preference signals ("functional", "minimal", "neutral_tone") name a
    // product tag directly rather than an interest bucket — score those too, or a
    // plain sock would outrank the item the recipient actually described.
    if (tags.has(interest)) matches += 1;
  }
  return matches;
}

function normalizeTagList(value: unknown): string[] {
  return uniqueStrings(toStringArray(value).map((tag) => tag.trim().toLowerCase()));
}

/** The intent can arrive over HTTP, so never trust a field to actually be an array. */
function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}

function resolveCategory(intent: SearchIntent): string | null {
  const explicit = intent.category?.trim();
  if (explicit) return inferCategory(explicit) ?? normalizeToken(explicit);
  return inferCategory([intent.raw, ...(intent.keywords ?? [])].join(" "));
}

/** Keyword → category, used when the parsed intent has none. */
function inferCategory(text: string): string | null {
  const haystack = normalizeToken(text);
  for (const [keyword, category] of CATEGORY_KEYWORDS) {
    if (haystack.includes(keyword)) return category;
  }
  return null;
}

function normalizeToken(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

function normalizeColor(value: string): string {
  const token = normalizeToken(value);
  return COLOR_ALIASES[token] ?? token;
}

function normalizeSize(value: string): string {
  const token = normalizeToken(value);
  return SIZE_ALIASES[token] ?? token;
}

/** Short chips in the customer's language: ["White", "M", "Under ₩50,000", "7 min walk"]. */
function buildMatchReasons(
  filter: CatalogueFilter,
  product: Product,
  walking: number,
): string[] {
  if (filter.gift) return buildGiftMatchReasons(filter, filter.gift, product, walking);
  const locale = filter.language;
  const reasons: string[] = [];
  if (filter.color) reasons.push(colorLabel(locale, product.color));
  if (filter.size) reasons.push(product.size);
  if (filter.maxPrice !== null) reasons.push(priceCapChip(locale, filter.maxPrice, "max"));
  else if (filter.minPrice !== null) reasons.push(priceCapChip(locale, filter.minPrice, "min"));
  reasons.push(walkChip(locale, walking));
  return reasons;
}

/** "5만원 이하" / "Under ₩50,000" / "₩50,000 以内". */
function priceCapChip(locale: Locale, value: number, bound: "max" | "min"): string {
  if (locale === "en") {
    return bound === "max" ? `Under ${formatWonEn(value)}` : `Over ${formatWonEn(value)}`;
  }
  if (locale === "zh") {
    return bound === "max" ? `${formatWonEn(value)} 以内` : `${formatWonEn(value)} 以上`;
  }
  return bound === "max" ? `${formatManwonKo(value)} 이하` : `${formatManwonKo(value)} 이상`;
}

function walkChip(locale: Locale, walking: number): string {
  if (locale === "en") return `${walking} min walk`;
  if (locale === "zh") return `步行 ${walking} 分钟`;
  return `도보 ${walking}분`;
}

/**
 * Gift chips read as constraints met, not attributes:
 * ["로컬 제작", "기내 반입 가능", "4만원 이하", "도보 6분"], or the English equivalents
 * when the customer wrote in English. The tags come off the product, so a chip is never
 * shown for something the item does not actually carry.
 */
function buildGiftMatchReasons(
  filter: CatalogueFilter,
  gift: GiftFilter,
  product: Product,
  walking: number,
): string[] {
  const locale = gift.language;
  const tag = (ko: string, en: string, zh: string) =>
    locale === "en" ? en : locale === "zh" ? zh : ko;
  const tags = parseTags(product.tags);
  const reasons: string[] = [];
  if (tags.has("local_made")) reasons.push(tag("로컬 제작", "Locally made", "本地制作"));
  if (tags.has("carry_on_safe")) {
    reasons.push(tag("기내 반입 가능", "Carry-on friendly", "可带上飞机"));
  }
  if (tags.has("handmade")) reasons.push(tag("수제", "Handmade", "手工制作"));
  if (filter.maxPrice !== null) reasons.push(priceCapChip(locale, filter.maxPrice, "max"));
  else if (filter.minPrice !== null) reasons.push(priceCapChip(locale, filter.minPrice, "min"));
  reasons.push(walkChip(locale, walking));
  return reasons;
}

/* ──────────────────────────────── substitutes ───────────────────────────────── */

/** 0 when identical, chain distance for a near neighbour, Infinity otherwise. */
function colorChainDistance(a: string, b: string): number {
  if (a === b) return 0;
  let best = Infinity;
  for (const chain of COLOR_CHAINS) {
    const ia = chain.findIndex((c) => normalizeToken(c) === a);
    const ib = chain.findIndex((c) => normalizeToken(c) === b);
    if (ia >= 0 && ib >= 0) best = Math.min(best, Math.abs(ia - ib));
  }
  return best;
}

function describeSubstitute(
  offer: Offer,
  base: Product,
  baseStore: Store | null,
  filter: CatalogueFilter,
): SubstituteOffer {
  const sameColor = normalizeToken(offer.product.color) === normalizeToken(base.color);
  const sameStore = baseStore ? offer.store.id === baseStore.id : false;
  const sameProduct = offer.product.id === base.id;
  const stock = offer.inventory.availableQuantity;
  const freshness = offer.inventory.freshnessLabel;

  const kept: string[] = [`사이즈 ${offer.product.size}`, GENDER_LABELS[offer.product.gender]];
  const categoryLabel = CATEGORY_LABELS[offer.product.category] ?? offer.product.category;
  kept.push(categoryLabel);
  if (sameColor) kept.push(offer.product.color);
  if (filter.maxPrice !== null) kept.push(`${formatManwonKo(filter.maxPrice)} 이하`);
  if (sameStore) kept.push("같은 매장");

  const relaxed: string[] = [];
  if (!sameColor) relaxed.push(`색상 ${base.color} → ${offer.product.color}`);
  if (baseStore && !sameStore) relaxed.push(`매장 ${baseStore.name} → ${offer.store.name}`);
  if (!sameProduct) relaxed.push(`상품 ${base.name} → ${offer.product.name}`);
  if (offer.product.price !== base.price) {
    relaxed.push(`가격 ${formatWonKo(base.price)} → ${formatWonKo(offer.product.price)}`);
  }

  let substituteReason: string;
  if (sameProduct) {
    substituteReason = `같은 상품을 ${offer.store.name}에서 확인했습니다. 재고 ${stock}개, 도보 ${offer.walkingMinutes}분, ${freshness}.`;
  } else if (sameColor) {
    substituteReason = `같은 ${offer.product.color} ${offer.product.size} ${categoryLabel}입니다. ${offer.store.name} 재고 ${stock}개, 도보 ${offer.walkingMinutes}분, ${freshness}.`;
  } else {
    substituteReason = `${base.color} 대신 ${offer.product.color} 색상입니다. ${offer.store.name} 재고 ${stock}개, 도보 ${offer.walkingMinutes}분, ${freshness}.`;
  }

  return { ...offer, substituteReason, keptConstraints: kept, relaxedConstraints: relaxed };
}

/* ───────────────────────────────── formatting ───────────────────────────────── */

function formatWonKo(price: number): string {
  return `${price.toLocaleString("ko-KR")}원`;
}

/** 40000 → "₩40,000". */
function formatWonEn(price: number): string {
  return `₩${price.toLocaleString("en-US")}`;
}

/** 50000 → "5만원", 35000 → "3.5만원", 9900 → "9,900원". */
function formatManwonKo(price: number): string {
  if (price >= 10000 && price % 1000 === 0) return `${price / 10000}만원`;
  return formatWonKo(price);
}

/* ─────────────────────────── storefront directory ───────────────────────────── */

export type StorefrontSummary = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  openTime: string;
  closeTime: string;
  connectorStatus: Store["connectorStatus"];
  connectorKind: Store["connectorKind"];
  distanceKm: number;
  walkingMinutes: number;
  /** How many live checks this shop's agent answered in the last 24h. */
  liveChecks: number;
};

/** Every connected shop, nearest first — the landing page's "동네 가게" strip. */
export function listStorefronts(origin: LatLng = DEFAULT_ORIGIN): StorefrontSummary[] {
  return db
    .select()
    .from(stores)
    .all()
    .map((store) => {
      const distanceKm = distanceFrom(origin, store);
      return {
        id: store.id,
        name: store.name,
        address: store.address,
        latitude: store.latitude,
        longitude: store.longitude,
        liveChecks: countLiveChecksToday(store.id),
        openTime: store.openTime,
        closeTime: store.closeTime,
        connectorStatus: store.connectorStatus,
        connectorKind: store.connectorKind,
        distanceKm,
        walkingMinutes: walkingMinutes(distanceKm),
      };
    })
    .sort((a, b) => a.walkingMinutes - b.walkingMinutes);
}
