import { callAgent } from "@/lib/agents/provider";
import {
  OfferSummarySchema,
  OFFER_SUMMARY_SCHEMA,
  SearchIntentDraftSchema,
  SEARCH_INTENT_SCHEMA,
  type SearchIntentDraft,
} from "@/lib/agents/schemas";
import { LANDMARKS } from "@/lib/geo";
import { colorLabel, placeLabel } from "@/lib/labels";
import { formatProbability } from "@/lib/inventory/confidence";
import { nowIso, seoulHhMm, seoulTodayAt } from "@/lib/time";
import type {
  AgentUsage,
  Gender,
  GiftConstraints,
  Locale,
  Offer,
  SearchIntent,
} from "@/lib/types";

/**
 * The consumer agent: sentence → structured intent, offers → one honest sentence.
 *
 * Everything here has a deterministic twin. The rule parser below is not a stub for
 * "no API key" — it is the reference implementation, and the model is only allowed to
 * fill the gaps it leaves (unusual phrasings). Prices and times the rules recognised
 * always win over the model, because a budget or a pickup deadline is a fact.
 *
 * The parser is bilingual: a tourist writes in English, a local writes in Korean, and
 * `intent.language` decides which language every sentence this module writes comes out in.
 */

/* ─────────────────────────────── Korean copy helpers ─────────────────────────────── */

/** Picks the right particle for a Korean word: 셔츠 + 을/를 → "셔츠를". */
export function josa(word: string, pair: "을" | "이" | "은" | "와"): string {
  const pairs = {
    을: ["을", "를"],
    이: ["이", "가"],
    은: ["은", "는"],
    와: ["과", "와"],
  } as const;
  const [withBatchim, withoutBatchim] = pairs[pair];
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0);
  const isHangulSyllable = code >= 0xac00 && code <= 0xd7a3;
  if (!isHangulSyllable) return withoutBatchim;
  return (code - 0xac00) % 28 !== 0 ? withBatchim : withoutBatchim;
}

export function formatKrw(value: number): string {
  return `${Math.round(value).toLocaleString("ko-KR")}원`;
}

/** 50000 → "5만원", 45000 → "4.5만원", 9000 → "9,000원". */
export function formatPriceKo(value: number): string {
  if (value >= 10000 && value % 10000 === 0) return `${value / 10000}만원`;
  // Only round to 만 when nothing is lost — 39,999 must not read as "4.0만원".
  if (value >= 10000 && value % 1000 === 0) return `${(value / 10000).toFixed(1)}만원`;
  return formatKrw(value);
}

/** 40000 → "₩40,000". The tourist reads the same integer the merchant console does. */
export function formatKrwEn(value: number): string {
  return `₩${Math.round(value).toLocaleString("en-US")}`;
}

/* ──────────────────────────────── vocabulary tables ──────────────────────────────── */

type AliasTable = ReadonlyArray<readonly [string, readonly string[]]>;

const COLOR_ALIASES: AliasTable = [
  ["화이트", ["화이트", "흰색", "흰", "하양", "하얀", "백색", "white", "白色", "白"]],
  ["아이보리", ["아이보리", "ivory", "象牙白", "米白"]],
  ["크림", ["크림", "크림색", "cream", "奶油色"]],
  ["블랙", ["블랙", "검정", "검은", "까만", "black", "黑色", "黑"]],
  ["네이비", ["네이비", "남색", "navy", "藏青", "深蓝"]],
  ["그레이", ["그레이", "회색", "gray", "grey", "灰色", "灰"]],
  ["베이지", ["베이지", "beige", "米色"]],
  ["라이트블루", ["라이트블루", "하늘색", "연청", "lightblue"]],
  ["인디고", ["인디고", "진청", "indigo"]],
  ["브라운", ["브라운", "갈색", "brown", "棕色"]],
];

const SIZE_ALIASES: AliasTable = [
  ["XS", ["엑스스몰", "엑스에스"]],
  ["XXL", ["더블엑스라지", "투엑스라지"]],
  ["XL", ["엑스라지", "엑스엘"]],
  ["S", ["스몰", "s码", "小码"]],
  ["M", ["미디움", "미디엄", "중간사이즈", "m码", "中码"]],
  ["L", ["라지", "l码", "大码"]],
];

const GENDER_ALIASES: ReadonlyArray<readonly [Gender, readonly string[]]> = [
  ["UNISEX", ["유니섹스", "남녀공용", "공용", "unisex", "中性", "男女通用"]],
  ["MEN", ["남성용", "남성", "남자", "맨즈", "men", "男款", "男士", "男装"]],
  ["WOMEN", ["여성용", "여성", "여자", "우먼", "레이디", "women", "女款", "女士", "女装"]],
];

const CATEGORY_ALIASES: AliasTable = [
  ["TSHIRT", ["티셔츠", "티셔트", "반팔티", "tshirt", "t恤", "短袖"]],
  ["SHIRT", ["와이셔츠", "셔츠", "남방", "shirt", "衬衫", "衬衣"]],
  ["KNIT", ["가디건", "스웨터", "니트", "针织", "毛衣", "开衫"]],
  ["JACKET", ["블레이저", "아우터", "자켓", "재킷", "코트", "外套", "夹克", "西装外套", "大衣"]],
  ["PANTS", ["청바지", "슬랙스", "팬츠", "데님", "바지", "裤子", "西裤", "牛仔裤", "长裤"]],
  ["SHOES", ["스니커즈", "운동화", "로퍼", "구두", "신발", "运动鞋", "皮鞋", "鞋子", "乐福鞋"]],
  ["DRESS", ["원피스", "连衣裙"]],
  ["ACCESSORY", ["카드홀더", "넥타이", "양말", "벨트", "타이", "지갑", "领带", "皮带", "袜子", "卡包"]],
];

const CATEGORY_KO: Record<string, string> = {
  SHIRT: "셔츠",
  TSHIRT: "티셔츠",
  KNIT: "니트",
  JACKET: "자켓",
  PANTS: "바지",
  SHOES: "신발",
  DRESS: "원피스",
  ACCESSORY: "액세서리",
};

/** 저녁 → 20:00 … the store-hours anchors the demo script relies on. */
const TIME_WORDS: ReadonlyArray<readonly [string, string]> = [
  ["점심시간", "12:00"],
  ["퇴근후", "19:00"],
  ["퇴근", "19:00"],
  ["저녁", "20:00"],
  ["점심", "12:00"],
  ["오전", "11:00"],
  ["오후", "15:00"],
  ["아침", "09:00"],
  ["새벽", "07:00"],
  ["밤", "21:00"],
];

const OCCASIONS = [
  "결혼식",
  "장례식",
  "졸업식",
  "입학식",
  "상견례",
  "소개팅",
  "돌잔치",
  "면접",
  "데이트",
  "출근",
  "회식",
  "미팅",
  "발표",
  "여행",
  "파티",
] as const;

const URGENT_RE = /지금|당장|바로|즉시/;

/* ────────────────────── English vocabulary (tourist path) ────────────────────── */

/** Romanised landmark names map back onto the Korean keys `@/lib/geo` knows. */
const LANDMARK_ALIASES_EN: AliasTable = [
  ["서울숲", ["seoulforest", "seoulsup", "首尔林"]],
  ["성수역", ["seongsustation", "seongsu-station"]],
  ["성수", ["seongsu", "seongsudong", "sungsu", "seongsoo", "圣水"]],
  ["뚝섬", ["ttukseom", "ddukseom", "纛岛"]],
  ["건대", ["konkuk", "kondae", "geondae"]],
  ["왕십리", ["wangsimni", "wangsimri"]],
  ["강남", ["gangnam", "kangnam"]],
];

/** Whitespace is stripped before matching, so "this evening" arrives as "thisevening". */
const TIME_WORDS_EN: ReadonlyArray<readonly [string, string]> = [
  ["tonight", "21:00"],
  ["thisevening", "20:00"],
  ["evening", "20:00"],
  ["afternoon", "15:00"],
  ["lunchtime", "12:00"],
  ["lunch", "12:00"],
  ["midday", "12:00"],
  ["noon", "12:00"],
  ["morning", "11:00"],
  ["night", "21:00"],
  ["beforeclosing", "21:00"],
  ["closingtime", "21:00"],
  // A bare "today" means "before the shops shut", not "this instant".
  ["today", "21:00"],
];

const URGENT_EN_RE = /rightnow|assoonaspossible|asap|immediately|withinthehour/;

/** Tokens that carry no search signal in English; only applied to English queries. */
const STOPWORDS_EN = new Set([
  "i", "im", "id", "ill", "ive", "a", "an", "the", "to", "and", "or", "but", "so", "not",
  "no", "is", "are", "am", "be", "was", "were", "it", "its", "this", "that", "these",
  "those", "my", "me", "we", "our", "us", "you", "your", "they", "them", "their", "he",
  "she", "his", "her", "of", "for", "in", "on", "at", "by", "with", "from", "into",
  "can", "cant", "cannot", "could", "would", "should", "will", "want", "wants", "need",
  "needs", "looking", "look", "like", "likes", "something", "anything", "some", "any",
  "get", "buy", "find", "please", "really", "very", "just", "only", "there", "here",
  "have", "has", "had", "do", "does", "dont", "than", "then", "too", "also", "about",
  "around", "under", "over", "less", "more", "thing", "things", "one", "s", "t", "d",
  "ll", "re", "ve", "m",
]);

/* ────────────────────────── gift vocabulary (시나리오 1) ────────────────────────── */

const GIFT_WORDS_EN = /gift|present|presents|souvenir|keepsake|omiyage/;
const GIFT_WORDS_KO = /선물|기념품|답례품|집들이|프러포즈|礼物|伴手礼|纪念品/;
/** Korean needs a giving verb next to the recipient — "친구랑 셔츠 보러" is not a gift. */
const GIVING_KO = /줄|드릴|사줄|사드릴|주려|드리려|건넬|선사/;

/** CARRY_ON: it has to survive a cabin bag — no bottles, nothing bulky. */
const PORTABILITY_EN =
  /easytopack|easilypack|carry-?on|handluggage|handbaggage|cabinbag|cabinsize|packable|packsmall|liquid|suitcase|luggage|flight|flying|onaplane|lightweight/;
const PORTABILITY_KO = /기내|비행기|캐리어|수하물|액체|가벼운|가볍게|부피|随身|登机|行李|液体|轻便|好携带/;

/** LOCAL_ONLY: made here, by someone, not printed by the thousand at the airport. */
const LOCALNESS_EN =
  /uniquely|locallymade|local|handmade|hand-?crafted|handcraft|artisan|craft|independent|smallbatch|oneofakind|authentic|mass-?produced|massproduce/;
const LOCALNESS_KO = /로컬|현지|수제|핸드메이드|장인|공방|대량생산|기성품|기념품스러|本地|当地|手工|工房|量产|大量生产/;

const INTEREST_ALIASES: AliasTable = [
  ["design", ["design", "designer", "interior", "디자인", "인테리어"]],
  ["coffee", ["coffee", "espresso", "cafe", "roastery", "커피", "카페", "원두"]],
  ["stationery", ["stationery", "stationary", "notebook", "paper", "문구", "노트", "필기구"]],
  ["beauty", ["beauty", "skincare", "cosmetic", "cosmetics", "makeup", "뷰티", "화장품", "스킨케어"]],
  ["fashion", ["fashion", "accessory", "accessories", "jewellery", "jewelry", "패션", "액세서리", "악세서리"]],
  ["fragrance", ["fragrance", "perfume", "candle", "향수", "향초", "디퓨저"]],
  ["food", ["food", "snack", "snacks", "chocolate", "dessert", "먹거리", "간식", "디저트", "초콜릿"]],
  ["books", ["book", "books", "reading", "책", "독서"]],
  ["leather", ["leather", "가죽"]],
];

/**
 * An interest is not a category: "design" is served by a leather keyring *and* by a
 * riso-printed notebook, so it opens two buckets.
 */
const INTEREST_CATEGORIES: Record<string, readonly string[]> = {
  design: ["design_accessory", "stationery"],
  coffee: ["food"],
  food: ["food"],
  stationery: ["stationery"],
  books: ["stationery"],
  beauty: ["beauty"],
  fragrance: ["beauty"],
  fashion: ["fashion_accessory"],
  leather: ["fashion_accessory", "design_accessory"],
};

const RECIPIENT_NOUNS_EN =
  "coworkers?|co-?workers?|colleagues?|workmates?|teammates?|classmates?|roommates?|flatmates?|friends?|girlfriends?|boyfriends?|partners?|wife|husband|spouse|parents|mom|mum|mother|dad|father|sisters?|brothers?|cousins?|niece|nephew|kids?|children|child|teachers?|bosses|boss|hosts?|clients?|neighbours?|neighbors?|grandmothers?|grandfathers?";

const RECIPIENT_EN_RE = new RegExp(
  `\\b(?:for\\s+)?(my\\s+|our\\s+|a\\s+|an\\s+|the\\s+|his\\s+|her\\s+)?((?:one|two|three|four|five|six|seven|eight|nine|ten|\\d{1,2})\\s+)?(${RECIPIENT_NOUNS_EN})\\b`,
  "i",
);

const COUNT_WORDS_EN: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

const RECIPIENT_KO_RE =
  /(여자친구|여친|남자친구|남친|연인|아내|와이프|남편|배우자|부모님|어머니|아버지|엄마|아빠|직장동료|동료|상사|선배|후배|친구|조카|아들|딸|선생님|팀원|지인)/;
const COUNT_KO_RE = /(한|두|세|네|다섯|여섯|\d{1,2})\s*(명|분)/;

const COUNT_WORDS_KO: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6 };

/** Nouns that end in "s" but mean one person. */
const SINGULAR_S_NOUNS = new Set(["boss"]);

const STOPWORDS = new Set([
  "오늘", "내일", "모레", "지금", "당장", "바로", "즉시", "근처", "주변", "인근",
  "필요해", "필요", "필요한", "찾아줘", "찾아", "찾고", "있는", "있어", "있을", "없어",
  "구매", "구입", "사고", "사려", "싶어", "싶은", "해요", "주세요", "알려줘", "부탁",
  "사이즈", "가격", "이하", "이상", "정도", "매장", "가게", "어디", "어디서", "가능",
  "가능한", "그리고", "제일", "가장", "좀더", "조금", "다른", "추천", "옷", "제품", "상품",
]);

const PARTICLES = [
  "인데", "이고", "이나", "에서", "으로", "까지", "부터", "한테", "에게", "이랑",
  "랑", "은", "는", "이", "가", "을", "를", "에", "로", "와", "과", "도", "만", "의",
];

/* ────────────────────────────────── detectors ─────────────────────────────────── */

function pack(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

function matchAlias<T extends string>(
  packed: string,
  table: ReadonlyArray<readonly [T, readonly string[]]>,
): T | null {
  // Longest alias first so 티셔츠 beats 셔츠 and 엑스라지 beats 라지.
  const flat = table
    .flatMap(([canonical, aliases]) => aliases.map((alias) => ({ canonical, alias })))
    .sort((a, b) => b.alias.length - a.alias.length);
  for (const entry of flat) {
    if (packed.includes(entry.alias)) return entry.canonical;
  }
  return null;
}

export function detectColor(text: string): string | null {
  return matchAlias(pack(text), COLOR_ALIASES);
}

export function detectGender(text: string): Gender | null {
  return matchAlias(pack(text), GENDER_ALIASES);
}

export function detectCategory(text: string): string | null {
  return matchAlias(pack(text), CATEGORY_ALIASES);
}

export function detectSize(text: string): string | null {
  const packed = pack(text);

  // Shoe sizes only count when the number is explicitly labelled (265 사이즈 / 270mm).
  const shoe = packed.match(/(\d{3})(?:mm|㎜|사이즈)/);
  if (shoe) {
    const mm = Number(shoe[1]);
    if (mm >= 190 && mm <= 340) return String(mm);
  }

  const word = matchAlias(packed, SIZE_ALIASES);
  if (word) return word;

  const upper = packed.toUpperCase();
  const patterns = [
    /사이즈[:은는]?(XXL|XL|XS|[SML])(?![A-Z])/,
    /(?<![A-Z])(XXL|XL|XS|[SML])(?:사이즈|SIZE)/,
    /(?<![A-Z])(XXL|XL|XS|[SML])(?![A-Z])/,
  ];
  for (const pattern of patterns) {
    const found = upper.match(pattern);
    if (found) return found[1];
  }
  return null;
}

export function detectLocation(text: string): string | null {
  const packed = pack(text);
  const keys = Object.keys(LANDMARKS).sort((a, b) => b.length - a.length);
  for (const keyword of keys) {
    if (packed.includes(keyword)) return keyword;
  }
  return null;
}

export function detectOccasion(text: string): string | null {
  const packed = pack(text);
  for (const occasion of OCCASIONS) {
    if (packed.includes(occasion)) return occasion;
  }
  return null;
}

function toAmount(digits: string, unit: string | undefined): number | null {
  const base = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(base)) return null;
  if (unit === "만") return Math.round(base * 10_000);
  if (unit === "천") return Math.round(base * 1_000);
  return Math.round(base);
}

/**
 * "5만원 이하", "~5만원", "50,000원", "3만원대", "3~5만원", "3만원 이상".
 * A bare number is only read as money when it carries 만/천/원 — otherwise "8시 30분"
 * would become a budget.
 */
export function detectPriceRange(text: string): {
  maxPrice: number | null;
  minPrice: number | null;
} {
  const packed = pack(text);
  let maxPrice: number | null = null;
  let minPrice: number | null = null;

  const range = packed.match(
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(만|천)?\s*원?\s*(?:~|-|–|에서|부터)\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*(만|천)?\s*원?/,
  );
  if (range) {
    const tailUnit = range[4];
    const low = toAmount(range[1], range[2] ?? tailUnit);
    const high = toAmount(range[3], tailUnit);
    if (low !== null && high !== null && high >= low && high >= 1_000) {
      return { minPrice: low, maxPrice: high };
    }
  }

  const scanner =
    /([~≤])?([0-9][0-9,]*(?:\.[0-9]+)?)(만|천)?(원|₩)?(이하|이내|미만|아래|까지|이상|초과|넘게|대)?/g;
  for (const found of packed.matchAll(scanner)) {
    const [, tilde, digits, unit, won, qualifier] = found;
    const isMoney = Boolean(unit || won);
    const value = toAmount(digits, unit);
    if (value === null) continue;
    if (!isMoney && !(qualifier && value >= 1_000)) continue;

    if (qualifier === "대") {
      // "3만원대" = 30,000–39,000: shelf prices in this market end in 000.
      const band = unit === "만" ? 9_000 : 900;
      if (minPrice === null) minPrice = value;
      if (maxPrice === null) maxPrice = value + band;
      continue;
    }
    if (qualifier === "이상") {
      if (minPrice === null) minPrice = value;
      continue;
    }
    if (qualifier === "초과" || qualifier === "넘게") {
      if (minPrice === null) minPrice = value + 1;
      continue;
    }
    if (qualifier === "미만") {
      if (maxPrice === null) maxPrice = value - 1;
      continue;
    }
    // 이하 / 이내 / 아래 / 까지 / "~5만원" / 조건 없는 금액은 모두 예산 상한으로 읽는다.
    if (maxPrice === null && (qualifier || tilde || isMoney)) maxPrice = value;
  }

  return { maxPrice, minPrice };
}

/** "8시 30분", "20:30", "오후 8시 반" → "20:30". */
export function detectClock(text: string): string | null {
  const packed = pack(text);

  const iso = packed.match(/(\d{1,2}):(\d{2})/);
  if (iso) {
    const hour = Number(iso[1]);
    const minute = Number(iso[2]);
    if (hour <= 23 && minute <= 59) return `${pad(hour)}:${pad(minute)}`;
  }

  const korean = packed.match(/(오전|오후|저녁|밤|아침|새벽|낮)?(\d{1,2})시(?:(\d{1,2})분|(반))?/);
  if (korean) {
    const meridiem = korean[1];
    let hour = Number(korean[2]);
    const minute = korean[4] ? 30 : Number(korean[3] ?? 0);
    if (hour > 24 || minute > 59) return null;
    if (meridiem && ["오후", "저녁", "밤", "낮"].includes(meridiem) && hour < 12) hour += 12;
    else if (meridiem && ["오전", "아침", "새벽"].includes(meridiem) && hour === 12) hour = 0;
    // No meridiem and a single-digit hour: shops are open in the evening, not at 8am.
    else if (!meridiem && hour >= 1 && hour <= 9) hour += 12;
    if (hour === 24) hour = 0;
    return `${pad(hour)}:${pad(minute)}`;
  }
  return null;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function shiftDays(iso: string, days: number): string {
  if (days === 0) return iso;
  return new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();
}

/** When the customer must physically have it. Explicit clock > 시간대 단어 > 지금. */
export function detectNeededBy(text: string, now: string = nowIso()): string | null {
  const packed = pack(text);
  const dayOffset = packed.includes("모레") ? 2 : packed.includes("내일") ? 1 : 0;

  const clock = detectClock(packed);
  if (clock) return shiftDays(seoulTodayAt(clock, now), dayOffset);

  for (const [word, hhmm] of TIME_WORDS) {
    if (packed.includes(word)) return shiftDays(seoulTodayAt(hhmm, now), dayOffset);
  }
  if (URGENT_RE.test(packed)) return shiftDays(now, dayOffset);
  return null;
}

function stripParticles(token: string): string {
  for (const particle of PARTICLES) {
    if (token.length - particle.length >= 2 && token.endsWith(particle)) {
      return token.slice(0, token.length - particle.length);
    }
  }
  return token;
}

export function extractKeywords(query: string): string[] {
  const out: string[] = [];
  for (const token of query.split(/[^0-9A-Za-z가-힣]+/)) {
    if (!token) continue;
    const word = stripParticles(token);
    if (!word || STOPWORDS.has(word) || STOPWORDS_EN.has(word.toLowerCase())) continue;
    const isSingleLatin = /^[A-Za-z]$/.test(word);
    if (word.length < 2 && !isSingleLatin) continue;
    if (!out.includes(word)) out.push(word);
  }
  return out.slice(0, 10);
}

/** The constraints a substitute may never relax. Order: 색상 → 사이즈 → 가격 → 지역. */
export function buildHardConstraints(
  input: {
    color: string | null;
    size: string | null;
    maxPrice: number | null;
    minPrice: number | null;
    location: string | null;
  },
  locale: Locale = "ko",
): string[] {
  const constraints: string[] = [];
  const color = input.color ? colorLabel(locale, input.color) : null;
  const place = input.location ? placeLabel(locale, input.location) : null;

  if (locale === "en") {
    if (color) constraints.push(`Colour ${color}`);
    if (input.size) constraints.push(`Size ${input.size}`);
    if (input.maxPrice !== null) constraints.push(`Under ${formatKrwEn(input.maxPrice)}`);
    if (input.minPrice !== null) constraints.push(`Over ${formatKrwEn(input.minPrice)}`);
    if (place) constraints.push(`Near ${place}`);
    return constraints;
  }

  if (locale === "zh") {
    if (color) constraints.push(`颜色 ${color}`);
    if (input.size) constraints.push(`尺码 ${input.size}`);
    if (input.maxPrice !== null) constraints.push(`${formatKrwEn(input.maxPrice)} 以内`);
    if (input.minPrice !== null) constraints.push(`${formatKrwEn(input.minPrice)} 以上`);
    if (place) constraints.push(`${place}附近`);
    return constraints;
  }

  if (color) constraints.push(`색상 ${color}`);
  if (input.size) constraints.push(`사이즈 ${input.size}`);
  if (input.maxPrice !== null) constraints.push(`${formatPriceKo(input.maxPrice)} 이하`);
  if (input.minPrice !== null) constraints.push(`${formatPriceKo(input.minPrice)} 이상`);
  if (place) constraints.push(`${place} 인근`);
  return constraints;
}

/* ──────────────────────── english + gift constraint parsing ────────────────────── */

const HANGUL_RE = /[가-힣]/;
const HAN_RE = /[\u4e00-\u9fff]/;

/**
 * Answer in the language the customer used. Hangul wins outright — Korean occasionally
 * borrows a Han character, but a Chinese sentence never contains Hangul.
 */
/**
 * Which language to answer in.
 *
 * The message wins whenever its script says something: write Hangul and you get Korean
 * back even with the header set to English. The header choice is the fallback for input
 * that carries no signal at all ("M 39000"), and it always drives the UI chrome.
 */
export function resolveReplyLocale(text: string, preferred?: Locale | null): Locale {
  const value = text ?? "";
  if (HANGUL_RE.test(value)) return "ko";
  if (HAN_RE.test(value)) return "zh";
  if (/[A-Za-z]/.test(value)) return "en";
  return preferred ?? "ko";
}

export function detectLanguage(text: string): Locale {
  const value = text ?? "";
  if (HANGUL_RE.test(value)) return "ko";
  if (HAN_RE.test(value)) return "zh";
  return "en";
}

function detectLocationEn(text: string): string | null {
  return matchAlias(pack(text), LANDMARK_ALIASES_EN);
}

/** Every canonical whose alias appears — unlike matchAlias, which stops at the first. */
function collectAliases(packed: string, table: AliasTable): string[] {
  const found: string[] = [];
  for (const [canonical, aliases] of table) {
    if (aliases.some((alias) => packed.includes(alias)) && !found.includes(canonical)) {
      found.push(canonical);
    }
  }
  return found;
}

const EN_MAX_PRICE_RE =
  /(under|below|less\s+than|up\s+to|no\s+more\s+than|within|at\s+most|max(?:imum)?(?:\s+of)?|budget(?:\s+of)?)\s*(?:₩|krw\s*)?([0-9][0-9,]*)/i;
const EN_MIN_PRICE_RE =
  /(over|above|at\s+least|more\s+than|starting\s+(?:at|from))\s*(?:₩|krw\s*)?([0-9][0-9,]*)/i;
const EN_BARE_PRICE_RE = /(?:₩\s*([0-9][0-9,]*)|([0-9][0-9,]*)\s*(?:won|krw))/i;

function toPlainAmount(digits: string | undefined): number | null {
  if (!digits) return null;
  const value = Number(digits.replace(/,/g, ""));
    return Number.isFinite(value) && value >= 1_000 ? value : null;
}

/** "under ₩40,000", "less than 80,000 KRW", "up to 40000 won". */
export function detectPriceRangeEn(text: string): {
  maxPrice: number | null;
  minPrice: number | null;
} {
  const max = EN_MAX_PRICE_RE.exec(text);
  const min = EN_MIN_PRICE_RE.exec(text);
  const bare = EN_BARE_PRICE_RE.exec(text);
  return {
    maxPrice: toPlainAmount(max?.[2]) ?? (min ? null : toPlainAmount(bare?.[1] ?? bare?.[2])),
    minPrice: toPlainAmount(min?.[2]),
  };
}

/** "5万韩元以内", "3万元以下", "8万韩币". Whitespace is already stripped. */
export function detectPriceRangeZh(text: string): {
  maxPrice: number | null;
  minPrice: number | null;
} {
  const packed = pack(text);
  const found = /([0-9][0-9,.]*)\s*(万|千)?\s*(?:韩元|韩币|韩圆|元|块|won|krw)?\s*(以内|以下|之内|左右|以上|起)?/.exec(
    packed,
  );
  if (!found) return { maxPrice: null, minPrice: null };

  const [, digits, unit, qualifier] = found;
  const base = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(base)) return { maxPrice: null, minPrice: null };
  const value = unit === "万" ? base * 10_000 : unit === "千" ? base * 1_000 : base;
  // A bare number with no unit and no currency word is a size or a count, not a budget.
  if (!unit && value < 1_000) return { maxPrice: null, minPrice: null };

  if (qualifier === "以上" || qualifier === "起") return { maxPrice: null, minPrice: value };
  return { maxPrice: value, minPrice: null };
}

/** "by 5:30pm", "before 17:30", "leaving tonight". */
export function detectClockEn(text: string): string | null {
  const meridiem = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text);
  if (meridiem) {
    let hour = Number(meridiem[1]);
    const minute = Number(meridiem[2] ?? 0);
    const isPm = meridiem[3].toLowerCase() === "pm";
    if (isPm && hour < 12) hour += 12;
    if (!isPm && hour === 12) hour = 0;
    if (hour <= 23 && minute <= 59) {
      return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
  }
  const digital = /\b(?:by|before|until)\s+(\d{1,2}):(\d{2})\b/i.exec(text);
  if (digital) {
    const hour = Number(digital[1]);
    const minute = Number(digital[2]);
    if (hour <= 23 && minute <= 59) {
      return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    }
  }
  const packed = pack(text);
  for (const [word, hhmm] of TIME_WORDS_EN) {
    if (packed.includes(word)) return hhmm;
  }
  return null;
}

function detectNeededByEn(text: string, now: string): string | null {
  const clock = detectClockEn(text);
  if (!clock) return null;
  const days = /\btomorrow\b/i.test(text) ? 1 : 0;
  const iso = seoulTodayAt(clock, now);
  return days === 0 ? iso : new Date(Date.parse(iso) + days * 86_400_000).toISOString();
}

const NO_FRAGRANCE_RE = /no(?:perfume|fragrance|scent)|향수는?(?:빼|제외|말고)|무향/;

/** Uses the recipient vocabulary defined near the top of this file. */
function detectRecipient(text: string): { recipient: string | null; count: number | null } {
  const en = RECIPIENT_EN_RE.exec(text);
  if (en) {
    const [, possessive, countToken, noun] = en;
    const token = countToken?.trim().toLowerCase();
    const explicit = token ? (COUNT_WORDS_EN[token] ?? Number(token)) : NaN;
    const plural = /s$/i.test(noun) && !SINGULAR_S_NOUNS.has(noun.toLowerCase());
    const count = Number.isFinite(explicit) ? explicit : plural ? 2 : 1;
    const recipient = `${possessive ?? ""}${countToken ?? ""}${noun}`.trim().toLowerCase();
    return { recipient, count };
  }

  const ko = RECIPIENT_KO_RE.exec(text);
  if (ko) {
    const countMatch = COUNT_KO_RE.exec(text);
    const token = countMatch?.[1];
    const explicit = token ? (COUNT_WORDS_KO[token] ?? Number(token)) : NaN;
    return { recipient: ko[1], count: Number.isFinite(explicit) ? explicit : 1 };
  }

  return { recipient: null, count: null };
}

function uniq(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

/**
 * Pull the gift-shaped constraints out of a sentence: who it's for, what they're into,
 * and the physical limits (fits in a carry-on, made here, not a mass-produced souvenir).
 *
 * Returns null for ordinary product search so nothing changes for the existing demo.
 * `opts.force` keeps a follow-up answer ("Two coworkers…") attached to a gift request
 * that was established a turn earlier.
 */
export function detectGiftConstraints(
  text: string,
  now: string = nowIso(),
  opts: { force?: boolean } = {},
): GiftConstraints | null {
  const raw = text ?? "";
  const packed = pack(raw);
  const namesRecipient = RECIPIENT_EN_RE.test(raw) || RECIPIENT_KO_RE.test(raw);
  const isGift =
    opts.force ||
    GIFT_WORDS_EN.test(packed) ||
    GIFT_WORDS_KO.test(packed) ||
    // "친구에게 줄" is a gift; "친구랑 셔츠 보러" is not — Korean needs the giving verb.
    (namesRecipient && GIVING_KO.test(packed));
  if (!isGift) return null;

  const requireTags: string[] = [];
  const excludeTags: string[] = [];

  const carryOn = PORTABILITY_EN.test(packed) || PORTABILITY_KO.test(packed);
  if (carryOn) {
    requireTags.push("carry_on_safe", "packable_small");
    // A carry-on constraint is a liquid constraint, whether or not they spelled it out.
    excludeTags.push("liquid");
  }

  const localOnly = LOCALNESS_EN.test(packed) || LOCALNESS_KO.test(packed);
  if (localOnly) {
    requireTags.push("local_made");
    excludeTags.push("mass_produced");
  }

  if (NO_FRAGRANCE_RE.test(packed)) excludeTags.push("fragrance");

  const interests = collectAliases(packed, INTEREST_ALIASES);
  const giftCategories = uniq(
    interests.flatMap((name) => [...(INTEREST_CATEGORIES[name] ?? [])]),
  );
  const { recipient, count } = detectRecipient(raw);

  return {
    isGift: true,
    recipient,
    recipientCount: count,
    interests,
    giftCategories,
    portability: carryOn ? "CARRY_ON" : null,
    localness: localOnly ? "LOCAL_ONLY" : null,
    excludeTags: uniq(excludeTags),
    requireTags: uniq(requireTags),
    pickupDeadline: detectNeededByEn(raw, now) ?? detectNeededBy(raw, now),
  };
}

/**
 * Fold a follow-up answer onto the intent we already had. New information wins; anything
 * the customer only said once survives. Without this, answering "Two coworkers" would
 * throw away the budget and the carry-on constraint from the sentence before.
 */
export function mergeIntents(previous: SearchIntent, next: SearchIntent): SearchIntent {
  const wasGift = Boolean(previous.gift?.isGift);
  const nextGift =
    next.gift ?? (wasGift ? detectGiftConstraints(next.raw, undefined, { force: true }) : null);

  const gift: GiftConstraints | null =
    previous.gift || nextGift
      ? {
          isGift: true,
          recipient: nextGift?.recipient ?? previous.gift?.recipient ?? null,
          recipientCount: nextGift?.recipientCount ?? previous.gift?.recipientCount ?? null,
          interests: uniq([...(previous.gift?.interests ?? []), ...(nextGift?.interests ?? [])]),
          giftCategories: uniq([
            ...(previous.gift?.giftCategories ?? []),
            ...(nextGift?.giftCategories ?? []),
          ]),
          portability: nextGift?.portability ?? previous.gift?.portability ?? null,
          localness: nextGift?.localness ?? previous.gift?.localness ?? null,
          excludeTags: uniq([
            ...(previous.gift?.excludeTags ?? []),
            ...(nextGift?.excludeTags ?? []),
          ]),
          requireTags: uniq([
            ...(previous.gift?.requireTags ?? []),
            ...(nextGift?.requireTags ?? []),
          ]),
          pickupDeadline: nextGift?.pickupDeadline ?? previous.gift?.pickupDeadline ?? null,
        }
      : null;

  return {
    ...previous,
    raw: next.raw || previous.raw,
    category: next.category ?? previous.category,
    color: next.color ?? previous.color,
    size: next.size ?? previous.size,
    gender: next.gender ?? previous.gender,
    maxPrice: next.maxPrice ?? previous.maxPrice,
    minPrice: next.minPrice ?? previous.minPrice,
    location: next.location ?? previous.location,
    neededBy: next.neededBy ?? previous.neededBy,
    occasion: next.occasion ?? previous.occasion,
    notes: next.notes ?? previous.notes,
    keywords: uniq([...previous.keywords, ...next.keywords]),
    hardConstraints: uniq([...previous.hardConstraints, ...next.hardConstraints]),
    language: previous.language,
    gift,
  };
}

/**
 * A gift request with no idea who it is for is not searchable. Ask one question rather
 * than guessing — guessing is how you end up recommending perfume to a coworker.
 */
export function clarificationFor(
  intent: SearchIntent,
): { question: string; options: string[] } | null {
  const gift = intent.gift;
  if (!gift?.isGift) return null;
  if (gift.recipient || gift.interests.length > 0 || gift.giftCategories.length > 0) return null;

  if (intent.language === "en") {
    return {
      question:
        "Who is it for, and would you prefer beauty, fashion accessories, stationery, or food?",
      options: ["Beauty", "Fashion accessories", "Stationery", "Food"],
    };
  }
  if (intent.language === "zh") {
    return {
      question: "这份礼物送给谁？您更想要美妆、时尚配饰、文具，还是食品饮料？",
      options: ["美妆", "时尚配饰", "文具", "食品饮料"],
    };
  }
  return ({
    question:
      "누구에게 드릴 선물인가요? 뷰티 · 패션 액세서리 · 문구 · 먹거리 중에서는 어느 쪽이 좋을까요?",
    options: ["뷰티", "패션 액세서리", "문구", "먹거리"],
  });
}

const GIFT_CONSTRAINT_LABELS: Record<string, Record<Locale, string>> = {
  carry_on_safe: { ko: "기내 반입 가능", en: "Carry-on friendly", zh: "可随身携带" },
  packable_small: { ko: "포장·휴대 쉬움", en: "Easy to pack", zh: "小巧易携" },
  local_made: { ko: "성수 로컬 제작", en: "Locally made", zh: "圣水本地制作" },
};

function giftHardConstraints(gift: GiftConstraints, language: Locale): string[] {
  const out: string[] = [];
  for (const tag of gift.requireTags) {
    const label = GIFT_CONSTRAINT_LABELS[tag];
    if (label) out.push(label[language]);
  }
  if (gift.excludeTags.includes("mass_produced")) {
    out.push(
      language === "en"
        ? "No mass-produced souvenirs"
        : language === "zh"
          ? "排除大量生产纪念品"
          : "대량생산 기념품 제외",
    );
  }
  if (gift.excludeTags.includes("liquid")) {
    out.push(language === "en" ? "No liquids" : language === "zh" ? "排除液体" : "액체 제외");
  }
  return out;
}

/* ─────────────────────────── deterministic intent parser ─────────────────────────── */

export function parseIntentDeterministic(query: string, now: string = nowIso()): SearchIntent {
  const raw = query ?? "";
  const language = detectLanguage(raw);
  const color = detectColor(raw);
  const size = detectSize(raw);
  const gender = detectGender(raw);
  const category = detectCategory(raw);
  const location = detectLocation(raw) ?? detectLocationEn(raw);
  const korean = detectPriceRange(raw);
  // Phrasings the Korean scanner cannot see: "under ₩40,000", "5万韩元以内".
  const english = detectPriceRangeEn(raw);
  const chinese = language === "zh" ? detectPriceRangeZh(raw) : { maxPrice: null, minPrice: null };
  const maxPrice = korean.maxPrice ?? chinese.maxPrice ?? english.maxPrice;
  const minPrice = korean.minPrice ?? chinese.minPrice ?? english.minPrice;
  const neededBy = detectNeededBy(raw, now) ?? detectNeededByEn(raw, now);
  const occasion = detectOccasion(raw);
  const gift = detectGiftConstraints(raw, now);

  const keywords = extractKeywords(raw);
  if (color && !keywords.includes(color)) keywords.push(color);

  const hardConstraints = buildHardConstraints({ color, size, maxPrice, minPrice, location }, language);
  if (gift) hardConstraints.push(...giftHardConstraints(gift, language));

  return {
    raw,
    category,
    color,
    size,
    gender,
    maxPrice,
    minPrice,
    location,
    neededBy: neededBy ?? gift?.pickupDeadline ?? null,
    hardConstraints: uniq(hardConstraints),
    keywords,
    occasion,
    notes:
      URGENT_RE.test(pack(raw)) || URGENT_EN_RE.test(pack(raw))
        ? language === "en"
          ? "Prefer stores that can hand it over right now"
          : "지금 바로 픽업 가능한 매장 우선"
        : null,
    language,
    gift,
  };
}

/**
 * Merge a model draft onto the rule parse. The rules win wherever they found something:
 * a budget and a pickup deadline are facts, and facts do not come from a model.
 */
export function intentFromDraft(
  draft: SearchIntentDraft,
  query: string,
  now: string = nowIso(),
): SearchIntent {
  const base = parseIntentDeterministic(query, now);

  const color = base.color ?? (draft.color ? detectColor(draft.color) ?? draft.color : null);
  const size = base.size ?? (draft.size ? detectSize(draft.size) ?? null : null);
  const gender = base.gender ?? (draft.gender ? detectGender(draft.gender) : null);
  const category =
    base.category ?? (draft.category ? detectCategory(draft.category) ?? normaliseCategory(draft.category) : null);
  const location = base.location ?? (draft.location ? detectLocation(draft.location) : null);
  const maxPrice = base.maxPrice ?? sanePrice(draft.maxPrice);
  const minPrice = base.minPrice ?? sanePrice(draft.minPrice);
  const neededBy =
    base.neededBy ?? (isHhMm(draft.neededByTime) ? seoulTodayAt(draft.neededByTime, now) : null);

  const keywords = [...base.keywords];
  for (const keyword of draft.keywords) {
    const trimmed = keyword.trim();
    if (trimmed && trimmed.length >= 2 && !keywords.includes(trimmed)) keywords.push(trimmed);
  }

  return {
    raw: query,
    category,
    color,
    size,
    gender,
    maxPrice,
    minPrice,
    location,
    neededBy,
    hardConstraints: uniq([
      ...buildHardConstraints({ color, size, maxPrice, minPrice, location }, base.language),
      ...(base.gift ? giftHardConstraints(base.gift, base.language) : []),
    ]),
    keywords: keywords.slice(0, 12),
    occasion: base.occasion ?? (draft.occasion?.trim() || null),
    notes: base.notes ?? (draft.notes?.trim() || null),
    // The model may rewrite wording, never the language we answer in or the gift limits.
    language: base.language,
    gift: base.gift,
  };
}

function normaliseCategory(value: string): string | null {
  const upper = value.trim().toUpperCase();
  return upper in CATEGORY_KO ? upper : null;
}

function isHhMm(value: string | null): value is string {
  return typeof value === "string" && /^\d{2}:\d{2}$/.test(value);
}

function sanePrice(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded >= 1_000 && rounded <= 100_000_000 ? rounded : null;
}

/* ──────────────────────────────── public agent API ──────────────────────────────── */

const INTENT_SYSTEM = [
  "너는 한국 오프라인 매장 재고 검색 서비스의 문장 파서다.",
  "사용자의 한국어 문장을 주어진 JSON 스키마로만 변환한다.",
  "규칙:",
  "1. 문장에 없는 값은 절대 추측하지 말고 null로 둔다.",
  "2. 금액은 사용자가 말한 숫자만 원 단위 정수로 옮긴다. 할인·환율·추정 금지.",
  "3. 날짜는 만들지 않는다. 시각만 'HH:MM' 24시간제로 적는다.",
  "4. 색상은 화이트/블랙/아이보리/네이비/그레이/베이지/크림/라이트블루/인디고/브라운 중 가장 가까운 표준어로.",
  "5. category는 SHIRT/TSHIRT/KNIT/JACKET/PANTS/SHOES/DRESS/ACCESSORY 중 하나.",
  "6. gender는 MEN/WOMEN/UNISEX 중 하나.",
].join("\n");

export async function parseSearchIntent(
  query: string,
  now: string = nowIso(),
): Promise<{ intent: SearchIntent; usage: AgentUsage }> {
  const { data, usage } = await callAgent<SearchIntent>({
    agent: "CONSUMER_AGENT",
    requestKind: "parse_intent",
    system: INTENT_SYSTEM,
    user: `현재 서울 시각: ${seoulHhMm(now)}\n문장: ${query}`,
    schema: SEARCH_INTENT_SCHEMA,
    maxOutputTokens: 500,
    fallback: () => parseIntentDeterministic(query, now),
    parse: (raw) => intentFromDraft(SearchIntentDraftSchema.parse(raw), query, now),
  });
  return { intent: data, usage };
}

function describeWanted(intent: SearchIntent): string {
  const noun = (intent.category && CATEGORY_KO[intent.category]) || "상품";
  return intent.color ? `${intent.color} ${noun}` : noun;
}

/**
 * How the agent is allowed to talk about stock.
 *
 * A live check is the headline whenever we have one — the shop agent read the store's
 * POS this second and the count is a fact. The probability only surfaces when nobody
 * could answer, and it is labelled an estimate there, never a claim about the shelf.
 */
function stockClause(locale: Locale, offer: Offer): string {
  const status = offer.verification?.status ?? "UNVERIFIED";
  const left = offer.inventory.availableQuantity;
  const seen = offer.inventory.freshnessLabel;

  if (status === "VERIFIED") {
    if (locale === "en") return `its stock agent answered just now: ${left} on the shelf`;
    if (locale === "zh") return `店铺代理刚刚回复，货架上还有 ${left} 件`;
    return `상점 에이전트가 방금 답해 실물 ${left}개가 남아 있어요`;
  }

  if (status === "MERCHANT_PENDING") {
    if (locale === "en") return `its live feed is down, so the owner has been asked to confirm — last checked ${seen}`;
    if (locale === "zh") return `实时连接中断，已请店主确认，最后一次确认是 ${seen}`;
    return `실시간 연동이 끊겨 점주 확인을 요청해 뒀고, 마지막 확인은 ${seen}입니다`;
  }

  if (locale === "en") {
    return `it can't be checked live, so this is an estimate from the last update (${seen}, ${formatProbability(offer.inventory.pAvailable)})`;
  }
  if (locale === "zh") {
    return `无法实时查询，这是根据上次更新（${seen}）的估算 ${formatProbability(offer.inventory.pAvailable)}`;
  }
  return `실시간 확인이 되지 않아 마지막 기록(${seen}) 기준 추정 ${formatProbability(
    offer.inventory.pAvailable,
  )}입니다`;
}

/** The offer whose stock we are surest of: a live answer beats any estimate. */
function surestOffer(offers: Offer[]): Offer {
  const rank = (offer: Offer) =>
    offer.verification?.status === "VERIFIED"
      ? 0
      : offer.verification?.status === "MERCHANT_PENDING"
        ? 1
        : 2;
  return [...offers].sort(
    (a, b) => rank(a) - rank(b) || b.inventory.availableQuantity - a.inventory.availableQuantity,
  )[0];
}

/** The whole sentence, every number lifted straight out of `offers`. */
export function buildOfferSummary(intent: SearchIntent, offers: Offer[]): string {
  if (intent.language === "en") return buildOfferSummaryEn(intent, offers);
  if (intent.language === "zh") return buildOfferSummaryZh(intent, offers);
  const where = intent.location ? `${intent.location} 근처 ` : "";
  const wanted = describeWanted(intent);

  if (offers.length === 0) {
    return `${where}조건에 맞는 재고를 지금 확인할 수 있는 매장을 찾지 못했어요. 색상이나 가격 조건을 조금 넓히면 다시 찾아볼 수 있습니다.`;
  }

  const nearest = [...offers].sort((a, b) => a.walkingMinutes - b.walkingMinutes)[0];
  const sentences = [
    `${where}${offers.length}곳에서 조건에 맞는 ${wanted}${josa(wanted, "을")} 찾았어요.`,
    `가장 가까운 곳은 ${nearest.store.name}(도보 ${nearest.walkingMinutes}분)이고, ${stockClause(
      "ko",
      nearest,
    )}.`,
  ];

  if (offers.length > 1) {
    const prices = offers.map((offer) => offer.product.price);
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    if (low !== high) sentences.push(`가격대는 ${formatKrw(low)}부터 ${formatKrw(high)}까지예요.`);

    const surest = surestOffer(offers);
    if (surest.offerId !== nearest.offerId) {
      sentences.push(`재고가 가장 확실한 곳은 ${surest.store.name}으로, ${stockClause("ko", surest)}.`);
    }
  }

  return sentences.join(" ");
}

/** Same sentences, same numbers, English. Every figure comes from the offers passed in. */
function buildOfferSummaryEn(intent: SearchIntent, offers: Offer[]): string {
  const where = intent.location ? `near ${intent.location}` : "nearby";

  if (offers.length === 0) {
    return `I couldn't find anything ${where} that matches and has stock confirmed right now. Widening the budget or the style would give me more to work with.`;
  }

  const nearest = [...offers].sort((a, b) => a.walkingMinutes - b.walkingMinutes)[0];
  const sentences = [
    `I found ${offers.length} ${offers.length === 1 ? "place" : "places"} ${where} that fit.`,
    `The closest is ${nearest.store.name}, a ${nearest.walkingMinutes}-minute walk, and ${stockClause(
      "en",
      nearest,
    )}.`,
  ];

  if (offers.length > 1) {
    const prices = offers.map((offer) => offer.product.price);
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    if (low !== high) {
      sentences.push(`Prices run from ${formatKrwEn(low)} to ${formatKrwEn(high)}.`);
    }

    const surest = surestOffer(offers);
    if (surest.offerId !== nearest.offerId) {
      sentences.push(`The surest stock is at ${surest.store.name}, where ${stockClause("en", surest)}.`);
    }
  }

  return sentences.join(" ");
}

/** Same sentences, same numbers, Chinese. Every figure comes from the offers passed in. */
function buildOfferSummaryZh(intent: SearchIntent, offers: Offer[]): string {
  const where = intent.location ? `${intent.location}附近` : "附近";

  if (offers.length === 0) {
    return `${where}暂时没有找到符合条件且已确认有货的店铺。把预算或款式条件放宽一些，我可以再找一次。`;
  }

  const nearest = [...offers].sort((a, b) => a.walkingMinutes - b.walkingMinutes)[0];
  const sentences = [
    `在${where}找到 ${offers.length} 家符合条件的店。`,
    `最近的是${nearest.store.name}，步行 ${nearest.walkingMinutes} 分钟，${stockClause("zh", nearest)}。`,
  ];

  if (offers.length > 1) {
    const prices = offers.map((offer) => offer.product.price);
    const low = Math.min(...prices);
    const high = Math.max(...prices);
    if (low !== high) {
      sentences.push(`价格区间为 ${formatKrwEn(low)} 至 ${formatKrwEn(high)}。`);
    }
    const surest = surestOffer(offers);
    if (surest.offerId !== nearest.offerId) {
      sentences.push(`库存最有把握的是${surest.store.name}，${stockClause("zh", surest)}。`);
    }
  }

  return sentences.join(" ");
}

const SUMMARY_SYSTEM = [
  "너는 소비자에게 매장 재고 검색 결과를 알려 주는 에이전트다.",
  "입력 JSON에 있는 값만 사용한다. 매장 이름·가격·도보 시간·재고 수량·확인상태를 새로 계산하거나 반올림하지 말고 문자열 그대로 인용한다.",
  "확인상태가 '실시간 확인됨'이면 재고수량을 사실로 말한다. 그 경우 확률·가능성 같은 표현을 쓰지 않는다.",
  "확인상태가 '실시간 확인됨'이 아닐 때만 추정치를 말하고, 반드시 추정임을 밝힌다.",
  "입력에 없는 매장, 재고, 할인, 배송, 예약 확정 여부를 절대 언급하지 않는다.",
  "존댓말로 담백하게 1~3문장. 과장·감탄사 금지.",
].join("\n");

export async function summariseOffers(
  intent: SearchIntent,
  offers: Offer[],
): Promise<{ summary: string; usage: AgentUsage }> {
  const facts = {
    요청: {
      색상: intent.color,
      사이즈: intent.size,
      성별: intent.gender,
      예산: intent.maxPrice === null ? null : formatKrw(intent.maxPrice),
      지역: intent.location,
      상황: intent.occasion,
    },
    결과_매장수: offers.length,
    매장: offers.map((offer) => ({
      매장명: offer.store.name,
      상품명: offer.product.name,
      가격: formatKrw(offer.product.price),
      도보: `${offer.walkingMinutes}분`,
      재고수량: `${offer.inventory.availableQuantity}개`,
      확인상태:
        offer.verification?.status === "VERIFIED"
          ? "실시간 확인됨"
          : offer.verification?.status === "MERCHANT_PENDING"
            ? "점주 확인 대기"
            : "실시간 확인 불가",
      // Only meaningful when 확인상태 is not 실시간 확인됨; the system prompt gates its use.
      추정확률: formatProbability(offer.inventory.pAvailable),
      신선도: offer.inventory.freshnessLabel,
      영업중: offer.isOpenNow,
    })),
    // The deterministic sentence, handed over as the reference wording to polish.
    참고문장: buildOfferSummary(intent, offers),
  };

  const { data, usage } = await callAgent<string>({
    agent: "CONSUMER_AGENT",
    requestKind: "summarise_offers",
    system: SUMMARY_SYSTEM,
    user: JSON.stringify(facts),
    schema: OFFER_SUMMARY_SCHEMA,
    maxOutputTokens: 400,
    fallback: () => buildOfferSummary(intent, offers),
    parse: (raw) => OfferSummarySchema.parse(raw).summary.trim(),
  });
  return { summary: data, usage };
}
