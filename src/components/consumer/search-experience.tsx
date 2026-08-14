"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  OfferCard,
  SubstituteCard,
  clockKo,
  clockLabel,
} from "@/components/consumer/offer-card";
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  LinkButton,
  MockNote,
  SectionHeading,
  cx,
  formatKrw,
} from "@/components/ui";
import { HoldStatusPill } from "@/components/status";
import { colorLabel, placeLabel } from "@/lib/labels";
import { resolveSelection } from "@/lib/search/selection";
import { formatDateTimeKo, seoulHhMm } from "@/lib/time";
import type {
  AgentDialogueTurn,
  AvailabilityQueryMessage,
  AvailabilityResponseMessage,
  Gender,
  HoldRequestMessage,
  HoldResponseMessage,
  HoldView,
  Offer,
  SearchIntent,
  SearchResponse,
} from "@/lib/types";

/**
 * The consumer surface: one sentence in, structured intent + evidence-backed offers out,
 * then the agent-to-agent reservation exchange, all kept on one scrolling thread so the
 * demo reads as a conversation instead of a series of page loads.
 *
 * Three things the screen has to prove on camera:
 *   1. the sentence became *fields* before anything was searched (IntentPanel);
 *   2. when the sentence is too thin, the agent asks one question instead of guessing
 *      (ClarifyCard → the answer is re-sent with `previousIntent` so turns accumulate);
 *   3. reserving is two systems talking — an availability inquiry, then the hold —
 *      rendered as a readable dialogue with the raw JSON folded underneath each turn.
 *
 * This component never touches the database. Everything comes from `/api/search`,
 * `/api/agent/availability` and `/api/holds`, which recompute every number server-side.
 * The customer's language (`intent.language`) decides the language of this screen.
 */

type Lang = SearchIntent["language"];

/**
 * Starter sentences. The label is what someone would actually be doing — never
 * "scenario 1" — so the landing page reads as a product, not a demo index.
 */
/**
 * The example a visitor taps becomes the sentence they send, so it has to be written in
 * the language they are reading — an English tourist tapping a Korean sentence would be
 * asking the agent something they cannot read.
 */
const EXAMPLE_PROMPTS: Array<{ text: Record<Lang, string>; tag: Record<Lang, string> }> = [
  {
    text: {
      ko: "오늘 서울을 떠나요. 성수다운 작은 선물 하나, 4만원 이하로 부피 크지 않고 흔하지 않은 걸로 찾아줘.",
      en: "I'm leaving Seoul tonight. I want a small gift that feels uniquely Seongsu—under ₩40,000, easy to pack, and not something mass-produced.",
      zh: "我今晚离开首尔。想要一份有圣水特色的小礼物，4 万韩元以内，好携带，不要大路货。",
    },
    tag: { ko: "여행 마지막 날", en: "Last day in town", zh: "旅行最后一天" },
  },
  {
    text: {
      ko: "오늘 저녁 면접인데 흰 셔츠가 필요해. 성수 근처, 남성 M 사이즈, 5만원 이하로 지금 살 수 있는 곳 찾아줘.",
      en: "I have an interview tonight and need a white shirt. Near Seongsu, men's M, under ₩50,000, somewhere I can buy right now.",
      zh: "今晚有面试，需要一件白衬衫。圣水附近，男款 M 码，5 万韩元以内，现在就能买到的地方。",
    },
    tag: { ko: "오늘 저녁 면접", en: "Interview tonight", zh: "今晚有面试" },
  },
  {
    text: {
      ko: "동료 두 명에게 줄 거예요. 디자인이랑 커피를 좋아하는데, 기내 반입이라 액체는 안 돼요.",
      en: "Two coworkers. They like design and coffee, but I can't take liquids in my carry-on.",
      zh: "送给两位同事。他们喜欢设计和咖啡，但我随身行李不能带液体。",
    },
    tag: { ko: "받는 사람 알려주기", en: "Say who it's for", zh: "说明送给谁" },
  },
  {
    text: {
      ko: "성수 근처에서 지금 바로 살 수 있는 검정 슬랙스 M 사이즈 보여줘.",
      en: "Show me black slacks in M I can buy near Seongsu right now.",
      zh: "看看圣水附近现在就能买到的黑色西裤 M 码。",
    },
    tag: { ko: "지금 바로", en: "Right now", zh: "现在就要" },
  },
];

const TRACE_STEPS: Record<Lang, string[]> = {
  ko: ["의도 분석", "주변 상점 재고 조회", "결과 정리"],
  en: ["Parsing the request", "Checking nearby stock", "Ranking the results"],
  zh: ["解析需求", "查询附近库存", "整理结果"],
};

/** Mirrors `reminderAt` in the shop agent: an expiry warning 15 minutes ahead. */
const REMINDER_LEAD_MINUTES = 15;

const CATEGORY_LABELS: Record<Lang, Record<string, string>> = {
  ko: {
    SHIRT: "셔츠",
    TSHIRT: "티셔츠",
    KNIT: "니트",
    JACKET: "자켓",
    PANTS: "바지",
    SHOES: "신발",
    ACCESSORY: "액세서리",
    DRESS: "원피스",
    COFFEE: "커피",
    LEATHER: "가죽 소품",
    STATIONERY: "문구",
    HOMEWARE: "홈웨어",
    FRAGRANCE: "향",
  },
  en: {
    SHIRT: "Shirt",
    TSHIRT: "T-shirt",
    KNIT: "Knit",
    JACKET: "Jacket",
    PANTS: "Pants",
    SHOES: "Shoes",
    ACCESSORY: "Accessory",
    DRESS: "Dress",
    COFFEE: "Coffee",
    LEATHER: "Leather goods",
    STATIONERY: "Stationery",
    HOMEWARE: "Homeware",
    FRAGRANCE: "Fragrance",
  },
  zh: {
    SHIRT: "衬衫",
    TSHIRT: "T恤",
    KNIT: "针织",
    JACKET: "外套",
    PANTS: "裤装",
    SHOES: "鞋履",
    ACCESSORY: "配饰",
    DRESS: "连衣裙",
    COFFEE: "咖啡",
    LEATHER: "皮具",
    STATIONERY: "文具",
    HOMEWARE: "家居",
    FRAGRANCE: "香氛",
  },
};

const GENDER_LABELS: Record<Lang, Record<Gender, string>> = {
  ko: { MEN: "남성", WOMEN: "여성", UNISEX: "공용" },
  en: { MEN: "Men", WOMEN: "Women", UNISEX: "Unisex" },
  zh: { MEN: "男款", WOMEN: "女款", UNISEX: "中性" },
};

/** The gift vocabulary the search filters on, in the customer's language. */
const TAG_LABELS: Record<Lang, Record<string, string>> = {
  ko: {
    local_made: "로컬 제작",
    handmade: "수제",
    mass_produced: "대량 생산",
    carry_on_safe: "기내 반입 가능",
    liquid: "액체",
    fragrance: "향수",
    packable_small: "작고 가벼움",
    functional: "실용적",
    minimal: "미니멀",
    neutral_tone: "뉴트럴 톤",
    fragile: "파손 주의",
  },
  en: {
    local_made: "Locally made",
    handmade: "Handmade",
    mass_produced: "Mass-produced",
    carry_on_safe: "Carry-on safe",
    liquid: "Liquid",
    fragrance: "Fragrance",
    packable_small: "Small & packable",
    functional: "Functional",
    minimal: "Minimal",
    neutral_tone: "Neutral tone",
    fragile: "Fragile",
  },
  zh: {
    local_made: "本地制作",
    handmade: "手工制作",
    mass_produced: "大量生产",
    carry_on_safe: "可随身携带",
    liquid: "液体",
    fragrance: "香水",
    packable_small: "小巧易携",
    functional: "实用",
    minimal: "简约",
    neutral_tone: "中性色",
    fragile: "易碎",
  },
};

const GIFT_CATEGORY_LABELS: Record<Lang, Record<string, string>> = {
  ko: {
    beauty: "뷰티",
    fashion_accessory: "패션 액세서리",
    design_accessory: "디자인 소품",
    stationery: "문구",
    food: "식음료",
  },
  en: {
    beauty: "Beauty",
    fashion_accessory: "Fashion accessories",
    design_accessory: "Design objects",
    stationery: "Stationery",
    food: "Food",
  },
  zh: {
    beauty: "美妆",
    fashion_accessory: "时尚配饰",
    design_accessory: "设计小物",
    stationery: "文具",
    food: "食品饮料",
  },
};

const COPY = {
  ko: {
    agentName: "5BUN 에이전트",
    submit: "찾아줘",
    submitting: "찾는 중…",
    placeholder:
      "예) 오늘 저녁 면접인데 흰 셔츠가 필요해. 성수 근처, 남성 M 사이즈, 5만원 이하로 지금 살 수 있는 곳 찾아줘.",
    inputLabel: "무엇이 필요한지 한 문장으로 알려주세요",
    examplesLabel: "이렇게 말해보세요",
    consumerAgent: "Consumer Agent",
    shopAgent: "Shop Agent",
    running: "에이전트 실행 중",
    intentTitle: "구조화된 검색 조건",
    parsedXai: "Grok (xAI) 파싱",
    parsedDemo: "Demo Agent (규칙 기반) 파싱",
    intentEmpty: "문장에서 특정할 조건을 찾지 못해 전체 카탈로그를 조회했습니다.",
    intentNote:
      "한 문장을 위 필드로 분해한 뒤에야 재고 조회가 시작됩니다. 모델은 문장만 구조화하고, 재고는 상점 에이전트가 매장 시스템을 직접 조회해 확인합니다.",
    requireTags: "필수",
    excludeTags: "제외",
    field: {
      category: "카테고리",
      color: "색상",
      size: "사이즈",
      gender: "성별",
      maxPrice: "최대가격",
      minPrice: "최소가격",
      location: "위치",
      neededBy: "필요 시각",
      occasion: "상황",
      gift: "선물",
      recipient: "받는 사람",
      recipientCount: "인원",
      interests: "관심사",
      portability: "휴대성",
      localness: "로컬",
      pickupDeadline: "픽업 마감",
      giftCategories: "선물 분류",
    },
    giftYes: "선물 구매",
    carryOn: "기내 반입",
    anyPortability: "제한 없음",
    localOnly: "로컬 제작만",
    anyLocal: "제한 없음",
    people: (n: number) => `${n}명`,
    until: (clock: string) => `${clock}까지`,
    clarifyLabel: "에이전트 질문",
    clarifyNote:
      "정보가 부족하면 추측하지 않고 한 가지만 되묻습니다. 답을 주시면 앞선 조건에 더해서 다시 찾습니다.",
    offersTitle: (n: number) => `지금 살 수 있는 ${n}곳`,
    offersSubtitle: (n: number) =>
      `조건에 맞는 상품 ${n}건입니다. 각 매장에 지금 재고를 물어봤고, 답이 온 그대로를 상품마다 표시했습니다.`,
    emptyTitle: "지금 확보된 재고가 없습니다",
    emptyDetail:
      "색상이나 가격 조건을 조금 넓혀서 다시 물어봐 주세요. 없는 재고를 있다고 말하지 않는 것이 5BUN의 원칙입니다.",
    dialogueTitle: "에이전트 간 통신",
    dialogueSubtitle: (store: string, product: string, qty: number) =>
      `${store} · ${product} ${qty}개`,
    jsonExpand: "원본 JSON 모두 펼치기",
    jsonCollapse: "원본 JSON 접기",
    rawMessage: "원본 메시지",
    inquirySkipped: "상점 에이전트 재고 문의를 건너뛰고 곧바로 예약을 요청했습니다.",
    shopThinking: "상점 에이전트가 재고를 다시 확인하는 중…",
    autoApprove: "자동 승인 범위",
    needsReview: "점주 확인 필요",
    availableUnits: (n: number) => `가용 ${n}개`,
    holdWindow: (minutes: number, units: number) => `${minutes}분 · 최대 ${units}개`,
    retry: "다시 요청하기",
    retrySearch: "다시 시도",
    holdFailed: "예약 요청에 실패했습니다.",
    searchFailed: "검색에 실패했습니다.",
    reserved: (minutes: number, clock: string) => `도보 ${minutes}분, ${clock}까지 예약됨`,
    pendingTitle: "재고를 점주가 직접 확인한 뒤 확정됩니다",
    rejectedTitle: "이 상품은 지금 예약할 수 없습니다",
    unableSuffix: (n: number) => ` · 확인된 가용 수량 ${n}개`,
    closingTime: "영업 마감",
    recheckedAt: (stamp: string) => `재고 재확인 ${stamp}`,
    cannotHold: "예약 불가",
    checking: "확인 중",
    total: "총액",
    unitPrice: (price: string, qty: number) => `${price} × ${qty}개`,
    pickupGuide: "픽업 안내",
    reminder: "만료 알림",
    reminderAt: (clock: string) => `${clock}에 알림`,
    pickupCode: "픽업 코드",
    reservationDetail: "예약 상세 보기",
    movingOn: "잠시 후 예약 화면으로 이동합니다…",
    pendingNote:
      "요청 수량은 이미 확보해 두었습니다. 점주가 승인하면 예약이 확정되고, 예약 상세 화면에서 상태가 바로 갱신됩니다.",
    substitutesTitle: "대체 상품 제안",
    substitutesSubtitle:
      "사이즈·성별·가격 조건은 그대로 두고 색상이나 매장만 바꾼 결과입니다. 각 제안도 자체 재고 근거를 가집니다.",
    noSubstitutes: "대체 상품도 찾지 못했습니다. 프로토타입은 없는 재고를 만들어내지 않습니다.",
  },
  en: {
    agentName: "5BUN agent",
    submit: "Find it",
    submitting: "Searching…",
    placeholder:
      "e.g. I need a white shirt for an interview tonight — near Seongsu, men's M, under ₩50,000.",
    inputLabel: "Tell us what you need, in one sentence",
    examplesLabel: "Try saying",
    consumerAgent: "Consumer Agent",
    shopAgent: "Shop Agent",
    running: "Agent working",
    intentTitle: "Structured search constraints",
    parsedXai: "Parsed by Grok (xAI)",
    parsedDemo: "Parsed by the demo agent (rule-based)",
    intentEmpty: "Nothing specific to filter on, so the whole catalogue was searched.",
    intentNote:
      "The sentence becomes these fields before any stock is queried. The model only structures language — the stock figures come from the shop agent reading the store's own system.",
    requireTags: "must have",
    excludeTags: "excluded",
    field: {
      category: "Category",
      color: "Color",
      size: "Size",
      gender: "Gender",
      maxPrice: "Max price",
      minPrice: "Min price",
      location: "Area",
      neededBy: "Needed by",
      occasion: "Occasion",
      gift: "Gift",
      recipient: "Recipient",
      recipientCount: "People",
      interests: "Interests",
      portability: "Portability",
      localness: "Local",
      pickupDeadline: "Pickup by",
      giftCategories: "Gift type",
    },
    giftYes: "Gift purchase",
    carryOn: "Carry-on",
    anyPortability: "Any",
    localOnly: "Local makers only",
    anyLocal: "Any",
    people: (n: number) => `${n} people`,
    until: (clock: string) => `by ${clock}`,
    clarifyLabel: "Agent question",
    clarifyNote:
      "When something is missing the agent asks one question instead of guessing. Your answer is merged with what it already understood.",
    offersTitle: (n: number) => `${n} places you can buy from right now`,
    offersSubtitle: (n: number) =>
      `${n} items match. Each shop was asked for its stock just now, and every card shows exactly what came back.`,
    emptyTitle: "Nothing is confirmed in stock right now",
    emptyDetail:
      "Try widening the price or the category. 5BUN never claims stock it cannot prove.",
    dialogueTitle: "Agent-to-agent exchange",
    dialogueSubtitle: (store: string, product: string, qty: number) =>
      `${store} · ${product} × ${qty}`,
    jsonExpand: "Expand every raw message",
    jsonCollapse: "Collapse raw messages",
    rawMessage: "Raw message",
    inquirySkipped: "The availability inquiry was skipped; the hold was requested directly.",
    shopThinking: "The shop agent is re-checking its stock…",
    autoApprove: "Within auto-approval",
    needsReview: "Needs merchant review",
    availableUnits: (n: number) => `${n} available`,
    holdWindow: (minutes: number, units: number) => `${minutes} min · up to ${units} units`,
    retry: "Request again",
    retrySearch: "Try again",
    holdFailed: "The reservation request failed.",
    searchFailed: "The search failed.",
    reserved: (minutes: number, clock: string) => `${minutes} min walk, held until ${clock}`,
    pendingTitle: "The merchant has to confirm the stock first",
    rejectedTitle: "This item cannot be reserved right now",
    unableSuffix: (n: number) => ` · ${n} unit(s) currently available`,
    closingTime: "closing time",
    recheckedAt: (stamp: string) => `stock re-checked ${stamp}`,
    cannotHold: "Not available",
    checking: "Checking",
    total: "Total",
    unitPrice: (price: string, qty: number) => `${price} × ${qty}`,
    pickupGuide: "Pickup",
    reminder: "Expiry reminder",
    reminderAt: (clock: string) => `reminder at ${clock}`,
    pickupCode: "Pickup code",
    reservationDetail: "Open the reservation",
    movingOn: "Opening the reservation screen…",
    pendingNote:
      "The units are already set aside. Once the merchant approves, the reservation is confirmed and the detail screen updates immediately.",
    substitutesTitle: "Alternatives",
    substitutesSubtitle:
      "Size, gender and budget were kept; only colour or store changed. Every alternative carries its own stock evidence.",
    noSubstitutes: "No alternative met the constraints either. This prototype never invents stock.",
  },
  zh: {
    agentName: "5BUN 代理",
    submit: "帮我找",
    submitting: "搜索中…",
    placeholder: "例如：今晚有面试，想在圣水附近买一件白衬衫，男款 M 码，5万韩元以内。",
    inputLabel: "用一句话告诉我们您需要什么",
    examplesLabel: "可以这样说",
    consumerAgent: "Consumer Agent",
    shopAgent: "Shop Agent",
    running: "代理执行中",
    intentTitle: "结构化搜索条件",
    parsedXai: "由 Grok (xAI) 解析",
    parsedDemo: "由演示代理（规则引擎）解析",
    intentEmpty: "句子里没有可筛选的具体条件，因此检索了全部商品。",
    intentNote:
      "先把一句话拆成上面这些字段，才会开始查询库存。模型只负责结构化语言，库存数字来自店铺代理对门店系统的实时查询。",
    requireTags: "必须",
    excludeTags: "排除",
    field: {
      category: "品类",
      color: "颜色",
      size: "尺码",
      gender: "性别",
      maxPrice: "最高价",
      minPrice: "最低价",
      location: "区域",
      neededBy: "需要时间",
      occasion: "场合",
      gift: "送礼",
      recipient: "赠予对象",
      recipientCount: "人数",
      interests: "兴趣",
      portability: "便携性",
      localness: "本地",
      pickupDeadline: "取货截止",
      giftCategories: "礼物类型",
    },
    giftYes: "购买礼物",
    carryOn: "可随身携带",
    anyPortability: "不限",
    localOnly: "仅本地制作",
    anyLocal: "不限",
    people: (n: number) => `${n} 人`,
    until: (clock: string) => `${clock} 前`,
    clarifyLabel: "代理提问",
    clarifyNote:
      "信息不足时，代理不会猜测，只会追问一个问题。您的回答会与之前的条件合并后重新搜索。",
    offersTitle: (n: number) => `现在可以买到的 ${n} 家店`,
    offersSubtitle: (n: number) =>
      `共 ${n} 件符合条件。刚刚向每家店铺查询了库存，每张卡片显示的就是门店的回复。`,
    emptyTitle: "目前没有确认有货的商品",
    emptyDetail:
      "可以把颜色或价格条件放宽一些再问一次。5BUN 不会把没有的库存说成有。",
    dialogueTitle: "代理之间的通信",
    dialogueSubtitle: (store: string, product: string, qty: number) =>
      `${store} · ${product} × ${qty}`,
    jsonExpand: "展开所有原始消息",
    jsonCollapse: "收起原始消息",
    rawMessage: "原始消息",
    inquirySkipped: "跳过了库存询问，直接发起了预留请求。",
    shopThinking: "店铺代理正在重新核对库存…",
    autoApprove: "在自动批准范围内",
    needsReview: "需要店主确认",
    availableUnits: (n: number) => `可预留 ${n} 件`,
    holdWindow: (minutes: number, units: number) => `${minutes} 分钟 · 最多 ${units} 件`,
    retry: "重新请求",
    retrySearch: "重试",
    holdFailed: "预留请求失败。",
    searchFailed: "搜索失败。",
    reserved: (minutes: number, clock: string) => `步行 ${minutes} 分钟，已留至 ${clock}`,
    pendingTitle: "需要店主先确认库存",
    rejectedTitle: "该商品目前无法预留",
    unableSuffix: (n: number) => ` · 当前可预留 ${n} 件`,
    closingTime: "打烊时间",
    recheckedAt: (stamp: string) => `库存于${stamp}重新确认`,
    cannotHold: "无法预留",
    checking: "确认中",
    total: "合计",
    unitPrice: (price: string, qty: number) => `${price} × ${qty}`,
    pickupGuide: "取货地点",
    reminder: "到期提醒",
    reminderAt: (clock: string) => `${clock} 提醒`,
    pickupCode: "取货码",
    reservationDetail: "查看预留详情",
    movingOn: "正在打开预留页面…",
    pendingNote:
      "商品已经先为您留出。店主确认后预留即刻生效，详情页也会同步更新。",
    substitutesTitle: "替代商品",
    substitutesSubtitle:
      "尺码、性别和预算保持不变，只调整了颜色或店铺。每个替代商品都附带自己的库存依据。",
    noSubstitutes: "没有符合条件的替代商品。本原型不会编造库存。",
  },
} satisfies Record<Lang, Record<string, unknown>>;

type Turn = {
  id: string;
  kind: "SEARCH" | "SELECT";
  query: string;
  status: "PENDING" | "DONE" | "ERROR";
  summary: string | null;
  error: string | null;
  language: Lang;
};

type HoldExchange = {
  offer: Offer;
  quantity: number;
  language: Lang;
  status: "PENDING" | "DONE" | "ERROR";
  /** Turns 1–2 of the conversation, written by the shop agent's availability route. */
  inquiryTurns: AgentDialogueTurn[];
  availability: AvailabilityResponseMessage | null;
  /** Set when the inquiry could not be made, so the panel stays honest about it. */
  inquiryNote: string | null;
  /** What we are about to send, shown while the merchant agent is still thinking. */
  draft: Record<string, unknown>;
  draftUntil: string;
  startedAt: string;
  request: HoldRequestMessage | null;
  response: HoldResponseMessage | null;
  hold: HoldView | null;
  error: string | null;
};

let sequence = 0;

export function SearchExperience({ locale = "ko" }: { locale?: Lang }) {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [result, setResult] = useState<SearchResponse | null>(null);
  /** The intent behind an unanswered clarification — sent back so answers accumulate. */
  const [pendingIntent, setPendingIntent] = useState<SearchIntent | null>(null);
  const [searching, setSearching] = useState(false);
  const [exchange, setExchange] = useState<HoldExchange | null>(null);
  const [jsonOpen, setJsonOpen] = useState(false);

  // One key per (offer, session): a double click must never book twice.
  const idempotencyKeys = useRef(new Map<string, string>());
  const holdBusy = useRef(false);
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const holdAnchor = useRef<HTMLDivElement | null>(null);
  // On a phone the composer fills the screen, so a search that only rendered below the
  // fold would look like nothing happened. Bring the newest turn up instead.
  const lastTurnAnchor = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);

  const startHold = useCallback(
    async (offer: Offer, quantity: number) => {
      if (holdBusy.current) return;
      holdBusy.current = true;

      const intent = result?.intent ?? null;
      const language: Lang = intent?.language ?? "ko";
      const neededBy = intent?.gift?.pickupDeadline ?? intent?.neededBy ?? null;
      // The server recomputes this; the draft only needs a sane clock for turn 3.
      const draftUntil = neededBy ?? offer.closesAtIso;
      const idempotencyKey = idempotencyKeyFor(idempotencyKeys.current, offer.offerId, quantity);
      const startedAt = new Date().toISOString();

      setExchange({
        offer,
        quantity,
        language,
        status: "PENDING",
        inquiryTurns: [],
        availability: null,
        inquiryNote: null,
        draft: {
          type: "HOLD_REQUEST",
          store_id: offer.store.id,
          product_id: offer.product.id,
          quantity,
          requested_until: draftUntil,
          inventory_observed_at: offer.inventory.observedAt,
          idempotency_key: idempotencyKey,
        },
        draftUntil,
        startedAt,
        request: null,
        response: null,
        hold: null,
        error: null,
      });
      later(() => holdAnchor.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);

      const applyToThisOffer = (patch: Partial<HoldExchange>) =>
        setExchange((prev) =>
          prev && prev.offer.offerId === offer.offerId ? { ...prev, ...patch } : prev,
        );

      // ── turn 1·2: ask the shop agent what it actually has ─────────────────
      try {
        const res = await fetch("/api/agent/availability", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            storeId: offer.store.id,
            productId: offer.product.id,
            quantity,
            neededBy,
            language,
          }),
        });
        const payload: unknown = await res.json();
        if (!res.ok) throw new Error(errorMessage(payload, COPY[language].inquirySkipped));
        const data = payload as {
          query: AvailabilityQueryMessage;
          response: AvailabilityResponseMessage;
          dialogue: AgentDialogueTurn[];
        };
        applyToThisOffer({
          inquiryTurns: Array.isArray(data.dialogue) ? data.dialogue : [],
          availability: data.response ?? null,
        });
      } catch {
        // A failed inquiry must not block the reservation — say so and carry on.
        applyToThisOffer({ inquiryNote: COPY[language].inquirySkipped });
      }

      // ── turn 3·4: the hold itself ─────────────────────────────────────────
      try {
        const res = await fetch("/api/holds", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            storeId: offer.store.id,
            productId: offer.product.id,
            quantity,
            idempotencyKey,
            neededBy,
            inventoryObservedAt: offer.inventory.observedAt,
            maxPrice: intent?.maxPrice ?? null,
            language,
          }),
        });
        const payload: unknown = await res.json();
        if (!res.ok) throw new Error(errorMessage(payload, COPY[language].holdFailed));
        const data = payload as {
          response: HoldResponseMessage;
          hold: HoldView | null;
          request: HoldRequestMessage;
        };

        applyToThisOffer({
          status: "DONE",
          request: data.request,
          response: data.response,
          hold: data.hold,
        });

        if (data.response.status === "CONFIRMED" && data.response.hold_id) {
          const holdId = data.response.hold_id;
          later(() => router.push(`/reservation/${holdId}`), 2400);
        } else {
          router.refresh();
        }
      } catch (error) {
        applyToThisOffer({
          status: "ERROR",
          error: toMessage(error, COPY[language].holdFailed),
        });
      } finally {
        holdBusy.current = false;
      }
    },
    [later, result, router],
  );

  const submit = useCallback(
    async (rawText: string) => {
      const query = rawText.trim();
      if (!query || searching) return;

      // "가장 가까운 곳" is a choice among the current results, not a new search.
      // While a question is open, every sentence is an answer to it.
      const selection = pendingIntent ? null : resolveSelection(query, result?.offers ?? []);
      if (selection) {
        const picked = selection.offer;
        setTurns((prev) => [
          ...prev,
          {
            id: nextId("turn"),
            kind: "SELECT",
            query,
            status: "DONE",
            // The count is quoted only when the shop agent actually confirmed it.
            summary:
              picked.verification?.status === "VERIFIED"
                ? `${selection.label} → ${picked.store.name}(도보 ${picked.walkingMinutes}분, 방금 확인한 재고 ${picked.inventory.availableQuantity}개)를 선택했어요. 상점 에이전트에 예약을 요청할게요.`
                : `${selection.label} → ${picked.store.name}(도보 ${picked.walkingMinutes}분)를 선택했어요. 상점 에이전트에 재고부터 다시 확인하고 예약을 요청할게요.`,
            error: null,
            language: result?.intent.language ?? "ko",
          },
        ]);
        setInput("");
        void startHold(picked, 1);
        return;
      }

      const turnId = nextId("turn");
      const askedWith = pendingIntent;
      setTurns((prev) => [
        ...prev,
        {
          id: turnId,
          kind: "SEARCH",
          query,
          status: "PENDING",
          summary: null,
          error: null,
          language: askedWith?.language ?? "ko",
        },
      ]);
      setSearching(true);
      setResult(null);
      setExchange(null);
      later(() => lastTurnAnchor.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);

      try {
        const res = await fetch("/api/search", {
          method: "POST",
          headers: { "content-type": "application/json" },
          // `previousIntent` is what turns a bare "Two coworkers." into a merged intent
          // instead of a fresh, contextless search.
          body: JSON.stringify(askedWith ? { query, previousIntent: askedWith } : { query }),
        });
        const payload: unknown = await res.json();
        if (!res.ok) throw new Error(errorMessage(payload, COPY.ko.searchFailed));
        const data = payload as SearchResponse;
        setResult(data);
        setPendingIntent(data.needsClarification ? data.intent : null);
        setTurns((prev) =>
          prev.map((turn) =>
            turn.id === turnId
              ? {
                  ...turn,
                  status: "DONE",
                  summary: data.summary,
                  language: data.intent.language,
                }
              : turn,
          ),
        );
      } catch (error) {
        const message = toMessage(error, COPY.ko.searchFailed);
        setTurns((prev) =>
          prev.map((turn) => (turn.id === turnId ? { ...turn, status: "ERROR", error: message } : turn)),
        );
      } finally {
        setSearching(false);
      }
    },
    [later, pendingIntent, result, searching, startHold],
  );

  const latestSearchId = lastDoneSearchId(turns);
  const holdPendingId = exchange?.status === "PENDING" ? exchange.offer.offerId : null;
  const language: Lang = result?.intent.language ?? locale;
  const t = COPY[language];
  const clarifying = result?.needsClarification === true;

  return (
    <div className="mx-auto mt-6 w-full max-w-3xl space-y-6 sm:mt-8">
      {/* ── composer ─────────────────────────────────────────────────────── */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(input);
        }}
        className="space-y-2.5"
      >
        <div className="group rounded-[1.75rem] border border-[var(--color-line)] bg-[var(--color-surface)] p-2.5 transition-shadow focus-within:border-[var(--color-magenta)] focus-within:shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-magenta)_14%,transparent)]">
          <div className="flex items-end gap-2">
            <textarea
              data-testid="search-input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void submit(input);
                }
              }}
              rows={2}
              aria-label={t.inputLabel}
              placeholder={t.placeholder}
              className="min-w-0 flex-1 resize-none bg-transparent px-2.5 py-2 text-[15px] leading-relaxed text-[var(--color-ink)] outline-none placeholder:text-[var(--color-muted)] sm:text-base"
            />
            <Button
              type="submit"
              data-testid="search-submit"
              size="lg"
              disabled={searching || input.trim().length === 0}
              className="shrink-0 px-5 sm:px-7"
            >
              {searching ? t.submitting : t.submit}
            </Button>
          </div>
        </div>

        <div>
          <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-muted)]">
            {t.examplesLabel}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {EXAMPLE_PROMPTS.map((prompt, index) => (
              <button
                key={prompt.tag.en}
                type="button"
                data-testid={`example-prompt-${index}`}
                onClick={() => {
                  setInput(prompt.text[language]);
                  void submit(prompt.text[language]);
                }}
                disabled={searching}
                className="group flex min-w-0 flex-col items-start gap-0.5 rounded-2xl border border-[var(--color-line-soft)] bg-[var(--color-surface)] px-3.5 py-2.5 text-left transition-colors hover:border-[var(--color-magenta)] hover:bg-[var(--color-surface-tint)] disabled:opacity-50"
              >
                <span className="flex w-full items-center gap-1.5">
                  <span className="truncate text-[12.5px] font-bold text-[var(--color-magenta-deep)]">
                    {prompt.tag[language]}
                  </span>
                  <span className="ml-auto text-[var(--color-muted)] transition-transform group-hover:translate-x-0.5">
                    →
                  </span>
                </span>
                <span className="line-clamp-1 w-full text-[11.5px] text-[var(--color-ink-soft)]">
                  {prompt.text[language]}
                </span>
              </button>
            ))}
          </div>
        </div>

        {result && language === "ko" && !clarifying ? (
          <p className="text-[11px] text-[var(--color-muted)]">
            결과가 나온 뒤에는 <span className="text-[var(--color-ink-dim)]">가장 가까운 곳</span> ·{" "}
            <span className="text-[var(--color-ink-dim)]">1번</span> ·{" "}
            <span className="text-[var(--color-ink-dim)]">가장 싼 곳</span> 처럼 말해도 예약으로
            이어집니다.
          </p>
        ) : null}
      </form>

      {/* ── conversation ─────────────────────────────────────────────────── */}
      {turns.length > 0 ? (
        <div className="space-y-5">
          {turns.map((turn, turnIndex) => (
            <div
              key={turn.id}
              ref={turnIndex === turns.length - 1 ? lastTurnAnchor : undefined}
              className="scroll-mt-4 space-y-2"
            >
              <div className="flex justify-end">
                <p className="max-w-[88%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-[color-mix(in_srgb,var(--color-pink)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_12%,transparent)] px-3.5 py-2 text-[13px] leading-relaxed text-[var(--color-ink)]">
                  {turn.query}
                </p>
              </div>

              <div className="flex gap-2">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[var(--color-pink)] text-[11px] font-black text-white">
                  5
                </span>
                <div className="min-w-0 flex-1 space-y-2">
                  {turn.status === "PENDING" ? <AgentTrace language={turn.language} /> : null}

                  {turn.status === "ERROR" ? (
                    <Card className="border-[color-mix(in_srgb,var(--color-low)_45%,transparent)] p-3.5">
                      <p className="text-sm text-[var(--color-low)]">{turn.error}</p>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="mt-2"
                        onClick={() => void submit(turn.query)}
                        disabled={searching}
                      >
                        {COPY[turn.language].retrySearch}
                      </Button>
                    </Card>
                  ) : null}

                  {turn.status === "DONE" && turn.summary ? (
                    <Card className="p-3.5">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-pink-bright)]">
                        {COPY[turn.language].agentName}
                      </p>
                      <p
                        data-testid={turn.id === latestSearchId ? "agent-summary" : undefined}
                        className="mt-1.5 text-sm leading-relaxed text-[var(--color-ink)]"
                      >
                        {turn.summary}
                      </p>
                      {turn.id === latestSearchId && result?.degradedNotice ? (
                        <p className="mt-2 rounded-lg border border-[color-mix(in_srgb,var(--color-medium)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-medium)_10%,transparent)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--color-medium)]">
                          {result.degradedNotice}
                        </p>
                      ) : null}
                    </Card>
                  ) : null}

                  {turn.id === latestSearchId && result ? <IntentPanel response={result} /> : null}

                  {turn.id === latestSearchId && result && clarifying ? (
                    <ClarifyCard
                      response={result}
                      disabled={searching}
                      onAnswer={(answer) => {
                        setInput(answer);
                        void submit(answer);
                      }}
                    />
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* ── offers ───────────────────────────────────────────────────────── */}
      {result && !clarifying ? (
        <section className="space-y-3">
          <SectionHeading
            title={t.offersTitle(result.offers.length)}
            subtitle={t.offersSubtitle(result.totalCandidates)}
          />
          {result.offers.length === 0 ? (
            <EmptyState title={t.emptyTitle} detail={t.emptyDetail} />
          ) : (
            <div className="space-y-3">
              {result.offers.map((offer, index) => (
                <OfferCard
                  key={offer.offerId}
                  offer={offer}
                  rank={index}
                  language={language}
                  onHold={(picked, quantity) => void startHold(picked, quantity)}
                  pending={holdPendingId === offer.offerId}
                  disabled={holdPendingId !== null && holdPendingId !== offer.offerId}
                />
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* ── agent ↔ agent ────────────────────────────────────────────────── */}
      <div ref={holdAnchor}>
        {exchange ? (
          <AgentDialoguePanel
            exchange={exchange}
            jsonOpen={jsonOpen}
            onToggleJson={setJsonOpen}
            onHold={(picked, quantity) => void startHold(picked, quantity)}
            holdPendingId={holdPendingId}
          />
        ) : null}
      </div>
    </div>
  );
}

/* ─────────────────────────────── agent trace ───────────────────────────────── */

/** Three steps that tick over while the request is in flight. */
function AgentTrace({ language }: { language: Lang }) {
  const [step, setStep] = useState(0);
  const steps = TRACE_STEPS[language];

  useEffect(() => {
    const timer = setInterval(
      () => setStep((prev) => (prev < TRACE_STEPS.ko.length - 1 ? prev + 1 : prev)),
      700,
    );
    return () => clearInterval(timer);
  }, []);

  return (
    <Card className="p-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-muted)]">
        {COPY[language].running}
      </p>
      <ol className="mt-2 space-y-2">
        {steps.map((label, index) => {
          const done = index < step;
          const active = index === step;
          return (
            <li key={label} className="flex items-center gap-2.5">
              <span
                className={cx(
                  "tnum grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[10px] font-semibold",
                  done && "border-[var(--color-high)] text-[var(--color-high)]",
                  active && "border-[var(--color-pink)] text-[var(--color-pink)]",
                  !done && !active && "border-[var(--color-line)] text-[var(--color-muted)]",
                )}
              >
                {done ? "✓" : index + 1}
              </span>
              <span
                className={cx(
                  "shrink-0 text-[13px]",
                  active ? "text-[var(--color-ink)]" : "text-[var(--color-muted)]",
                )}
              >
                {label}
              </span>
              <span className="relative h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--color-surface-3)]">
                {active ? (
                  <span className="animate-sweep absolute inset-y-0 left-0 w-1/3 rounded-full bg-[var(--color-pink)]" />
                ) : done ? (
                  <span className="absolute inset-0 rounded-full bg-[color-mix(in_srgb,var(--color-high)_45%,transparent)]" />
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/* ────────────────────────────── structured intent ──────────────────────────── */

function IntentPanel({ response }: { response: SearchResponse }) {
  const { intent } = response;
  const language = intent.language;
  const t = COPY[language];
  const gift = intent.gift;

  const fields: Array<{ label: string; value: string }> = [];
  if (gift?.isGift) fields.push({ label: t.field.gift, value: t.giftYes });
  if (intent.category) {
    fields.push({
      label: t.field.category,
      value: CATEGORY_LABELS[language][intent.category] ?? intent.category,
    });
  }
  if (intent.color) {
    fields.push({ label: t.field.color, value: colorLabel(language, intent.color) });
  }
  if (intent.size) fields.push({ label: t.field.size, value: intent.size });
  if (intent.gender) {
    fields.push({ label: t.field.gender, value: GENDER_LABELS[language][intent.gender] });
  }
  if (intent.maxPrice !== null) {
    fields.push({ label: t.field.maxPrice, value: money(intent.maxPrice, language) });
  }
  if (intent.minPrice !== null) {
    fields.push({ label: t.field.minPrice, value: money(intent.minPrice, language) });
  }
  if (intent.location) {
    fields.push({ label: t.field.location, value: placeLabel(language, intent.location) });
  }
  if (gift?.recipient) fields.push({ label: t.field.recipient, value: gift.recipient });
  if (gift?.recipientCount) {
    fields.push({ label: t.field.recipientCount, value: t.people(gift.recipientCount) });
  }
  if (gift && gift.interests.length > 0) {
    fields.push({ label: t.field.interests, value: gift.interests.join(", ") });
  }
  if (gift && gift.giftCategories.length > 0) {
    fields.push({
      label: t.field.giftCategories,
      value: gift.giftCategories
        .map((category) => GIFT_CATEGORY_LABELS[language][category] ?? category)
        .join(", "),
    });
  }
  if (gift?.portability) {
    fields.push({
      label: t.field.portability,
      value: gift.portability === "CARRY_ON" ? t.carryOn : t.anyPortability,
    });
  }
  if (gift?.localness) {
    fields.push({
      label: t.field.localness,
      value: gift.localness === "LOCAL_ONLY" ? t.localOnly : t.anyLocal,
    });
  }
  if (gift?.pickupDeadline) {
    fields.push({
      label: t.field.pickupDeadline,
      value: t.until(clockLabel(gift.pickupDeadline, language)),
    });
  } else if (intent.neededBy) {
    fields.push({
      label: t.field.neededBy,
      value: t.until(clockLabel(intent.neededBy, language)),
    });
  }
  if (intent.occasion) fields.push({ label: t.field.occasion, value: intent.occasion });

  const requireTags = gift?.requireTags ?? [];
  const excludeTags = gift?.excludeTags ?? [];

  return (
    <Card className="p-3.5">
      <div data-testid="intent-panel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-muted)]">
            {t.intentTitle}
          </p>
          <Badge tone={response.parsedBy === "XAI" ? "pink" : "neutral"}>
            {response.parsedBy === "XAI" ? t.parsedXai : t.parsedDemo}
          </Badge>
        </div>

        {fields.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--color-muted)]">{t.intentEmpty}</p>
        ) : (
          <dl className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {fields.map((field) => (
              <div
                key={field.label}
                className="min-w-0 rounded-lg border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] px-2.5 py-1.5"
              >
                <dt className="text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
                  {field.label}
                </dt>
                <dd className="tnum mt-0.5 truncate text-[13px] font-medium text-[var(--color-ink)]">
                  {field.value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {intent.hardConstraints.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {intent.hardConstraints.map((constraint) => (
              <Badge key={constraint} tone="pink">
                {constraint}
              </Badge>
            ))}
          </div>
        ) : null}

        {requireTags.length > 0 || excludeTags.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {requireTags.map((tag) => (
              <Badge key={`req-${tag}`} tone="high">
                {t.requireTags} · {TAG_LABELS[language][tag] ?? tag}
              </Badge>
            ))}
            {excludeTags.map((tag) => (
              <Badge key={`ex-${tag}`} tone="low">
                {t.excludeTags} · {TAG_LABELS[language][tag] ?? tag}
              </Badge>
            ))}
          </div>
        ) : null}

        <p className="mt-2.5 text-[11px] leading-relaxed text-[var(--color-muted)]">{t.intentNote}</p>
      </div>
    </Card>
  );
}

/* ────────────────────────────── clarification turn ─────────────────────────── */

/**
 * One question, asked once. The options are chips because on video a tap reads better
 * than typing — but the answer travels the same path either way: back to `/api/search`
 * with `previousIntent`, so the second turn *adds to* the first instead of replacing it.
 */
function ClarifyCard({
  response,
  onAnswer,
  disabled,
}: {
  response: SearchResponse;
  onAnswer: (answer: string) => void;
  disabled: boolean;
}) {
  const language = response.intent.language;
  const t = COPY[language];
  const question = response.clarificationQuestion;
  if (!question) return null;

  return (
    <Card className="border-[color-mix(in_srgb,var(--color-pink)_38%,transparent)] p-3.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-pink-bright)]">
        {t.clarifyLabel}
      </p>
      <p
        data-testid="clarify-question"
        className="mt-1.5 text-[15px] font-medium leading-relaxed text-[var(--color-ink)]"
      >
        {question}
      </p>

      {response.clarificationOptions.length > 0 ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {response.clarificationOptions.map((option, index) => (
            <button
              key={option}
              type="button"
              data-testid={`clarify-option-${index}`}
              disabled={disabled}
              onClick={() => onAnswer(option)}
              className="rounded-full border border-[color-mix(in_srgb,var(--color-pink)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_10%,transparent)] px-3 py-1.5 text-[12px] font-medium text-[var(--color-ink)] transition-colors hover:bg-[color-mix(in_srgb,var(--color-pink)_20%,transparent)] disabled:opacity-50"
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}

      <p className="mt-2.5 text-[11px] leading-relaxed text-[var(--color-muted)]">{t.clarifyNote}</p>
    </Card>
  );
}

/* ──────────────────── consumer agent ↔ shop agent dialogue ─────────────────── */

function AgentDialoguePanel({
  exchange,
  jsonOpen,
  onToggleJson,
  onHold,
  holdPendingId,
}: {
  exchange: HoldExchange;
  jsonOpen: boolean;
  onToggleJson: (open: boolean) => void;
  onHold: (offer: Offer, quantity: number) => void;
  holdPendingId: string | null;
}) {
  const { offer, response, availability, language } = exchange;
  const t = COPY[language];
  const turns = [...exchange.inquiryTurns, ...holdTurns(exchange)];
  const awaitingShop = exchange.status === "PENDING";

  return (
    <section className="space-y-3">
      <SectionHeading
        title={t.dialogueTitle}
        subtitle={t.dialogueSubtitle(offer.store.name, offer.product.name, exchange.quantity)}
        action={
          <Button variant="ghost" size="sm" onClick={() => onToggleJson(!jsonOpen)}>
            {jsonOpen ? t.jsonCollapse : t.jsonExpand}
          </Button>
        }
      />

      {/* `hold-protocol` stays the wrapper around the whole exchange (E2E depends on it). */}
      <div
        data-testid="hold-protocol"
        className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]"
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--color-line-soft)] px-3.5 py-2.5">
          <span className="font-mono text-[11px] uppercase tracking-wide text-[var(--color-pink-bright)]">
            {t.consumerAgent}
          </span>
          <span className="text-[var(--color-muted)]">⇄</span>
          <span className="font-mono text-[11px] uppercase tracking-wide text-[var(--color-info)]">
            {t.shopAgent}
          </span>
          {availability ? (
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
              <Chip>{t.availableUnits(availability.available)}</Chip>
              <Badge tone={availability.can_auto_approve ? "high" : "medium"}>
                {availability.can_auto_approve ? t.autoApprove : t.needsReview}
              </Badge>
              <Chip>
                {t.holdWindow(
                  availability.hold_policy.auto_approve_minutes,
                  availability.hold_policy.max_units_per_hold,
                )}
              </Chip>
            </span>
          ) : null}
        </div>

        <div data-testid="agent-dialogue" className="space-y-3 p-3 sm:p-4">
          {exchange.inquiryNote ? (
            <p className="rounded-lg border border-[color-mix(in_srgb,var(--color-medium)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-medium)_10%,transparent)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--color-medium)]">
              {exchange.inquiryNote}
            </p>
          ) : null}

          {turns.map((turn, index) => (
            <DialogueBubble
              key={`${turn.from}-${index}`}
              turn={turn}
              language={language}
              jsonOpen={jsonOpen}
            />
          ))}

          {awaitingShop ? (
            <div className="flex justify-end">
              <div className="min-w-0 max-w-[92%] rounded-2xl rounded-br-md border border-[color-mix(in_srgb,var(--color-info)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-info)_08%,transparent)] px-3.5 py-2.5 sm:max-w-[78%]">
                <p className="text-[12px] text-[var(--color-ink-dim)]">{t.shopThinking}</p>
                <span className="mt-2 block h-1 w-full overflow-hidden rounded-full bg-[var(--color-surface-3)]">
                  <span className="animate-sweep block h-full w-1/3 rounded-full bg-[var(--color-info)]" />
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {exchange.status === "ERROR" ? (
        <Card className="border-[color-mix(in_srgb,var(--color-low)_45%,transparent)] p-4">
          <p className="text-sm text-[var(--color-low)]">{exchange.error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-2"
            onClick={() => onHold(offer, exchange.quantity)}
          >
            {t.retry}
          </Button>
        </Card>
      ) : null}

      {response ? <HoldResult exchange={exchange} onHold={onHold} holdPendingId={holdPendingId} /> : null}
    </section>
  );
}

/** One side of the conversation: name tag, sentence, and the message behind it. */
function DialogueBubble({
  turn,
  language,
  jsonOpen,
}: {
  turn: AgentDialogueTurn;
  language: Lang;
  jsonOpen: boolean;
}) {
  const consumer = turn.from === "CONSUMER_AGENT";
  const t = COPY[language];
  const type = payloadType(turn.payload);

  return (
    <div
      data-testid="dialogue-turn"
      data-from={turn.from}
      className={cx("flex", consumer ? "justify-start" : "justify-end")}
    >
      <div className="min-w-0 max-w-[92%] sm:max-w-[78%]">
        <div
          className={cx(
            "flex items-center gap-1.5",
            consumer ? "justify-start" : "flex-row-reverse justify-start",
          )}
        >
          <span
            className={cx(
              "grid h-5 w-5 shrink-0 place-items-center rounded-md text-[10px] font-black text-white",
              consumer ? "bg-[var(--color-pink)]" : "bg-[var(--color-info)]",
            )}
          >
            {consumer ? "5" : "S"}
          </span>
          <span className="truncate text-[11px] font-semibold text-[var(--color-ink-dim)]">
            {turn.label}
          </span>
          <span className="tnum shrink-0 text-[10px] text-[var(--color-muted)]">
            {stamp(turn.at, language)}
          </span>
        </div>

        <p
          className={cx(
            "mt-1 whitespace-pre-wrap rounded-2xl border px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--color-ink)]",
            consumer
              ? "rounded-tl-md border-[color-mix(in_srgb,var(--color-pink)_32%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_10%,transparent)]"
              : "rounded-tr-md border-[color-mix(in_srgb,var(--color-info)_32%,transparent)] bg-[color-mix(in_srgb,var(--color-info)_08%,transparent)]",
          )}
        >
          {turn.text}
        </p>

        <details
          key={jsonOpen ? "open" : "closed"}
          open={jsonOpen}
          className="mt-1 overflow-hidden rounded-lg border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)]"
        >
          <summary className="cursor-pointer list-none px-2.5 py-1.5 text-[10px] text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink-dim)]">
            <span className="font-mono uppercase tracking-wide">{type ?? t.rawMessage}</span>
            <span className="ml-1.5">{t.rawMessage}</span>
          </summary>
          <pre className="tnum max-h-64 overflow-auto border-t border-[var(--color-line-soft)] px-2.5 py-2 font-mono text-[10px] leading-relaxed text-[var(--color-ink-dim)]">
            {JSON.stringify(turn.payload, null, 2)}
          </pre>
        </details>
      </div>
    </div>
  );
}

/**
 * Turns 3 and 4 — the hold itself. The shop agent's own two turns arrive from the
 * server; these two are composed here from the request/response messages, so every
 * number in them (quantity, total, code, deadline) comes out of a server payload.
 */
function holdTurns(exchange: HoldExchange): AgentDialogueTurn[] {
  const { offer, quantity, language, request, response, availability } = exchange;
  const t = COPY[language];
  const until = clockLabel(request?.requested_until ?? exchange.draftUntil, language);

  const ask: AgentDialogueTurn = {
    from: "CONSUMER_AGENT",
    label: t.consumerAgent,
    text:
      language === "en"
        ? `Requesting a hold on ${quantity} unit(s) until ${until}. Please return the total to share with the customer and the pickup location.`
        : `${quantity}개를 ${until}까지 hold 요청합니다. 고객에게 공유할 총액과 픽업 위치를 반환해주세요.`,
    payload: request ?? exchange.draft,
    at: request ? exchange.startedAt : exchange.startedAt,
  };
  if (!response) return [ask];

  const total = totalPrice(exchange);
  const guide = pickupGuide(offer, availability, language);
  const reminder = response.expires_at ? reminderIso(response.expires_at) : null;

  let text: string;
  if (response.status === "CONFIRMED") {
    text =
      language === "en"
        ? `Hold ${response.hold_id} confirmed. Total ${money(total, language)}, ${guide}, pickup code ${response.pickup_code}.${
            reminder ? ` I'll send an expiry reminder at ${clockLabel(reminder, language)}.` : ""
          }`
        : `hold ${response.hold_id} 확정. 총액 ${money(total, language)}, ${guide}, 픽업 코드 ${response.pickup_code}.${
            reminder ? ` ${clockLabel(reminder, language)}에 만료 알림을 보내겠습니다.` : ""
          }`;
  } else if (response.status === "PENDING_MERCHANT") {
    text =
      language === "en"
        ? `${quantity} unit(s) are set aside, but the merchant has to confirm. ${response.reason_detail} Total ${money(total, language)}, ${guide}.`
        : `${quantity}개를 확보해 두었지만 점주 확인이 필요합니다. ${response.reason_detail} 총액 ${money(total, language)}, ${guide}.`;
  } else {
    text =
      language === "en"
        ? `I can't accept the request. ${response.reason_detail} ${response.available_quantity} unit(s) available right now.`
        : `요청을 수락할 수 없습니다. ${response.reason_detail} 지금 가용 수량은 ${response.available_quantity}개입니다.`;
  }

  return [
    ask,
    {
      from: "SHOP_AGENT",
      label: `${t.shopAgent} · ${offer.store.name}`,
      text,
      payload: response,
      at: response.checked_at,
    },
  ];
}

/* ─────────────────────────────── hold outcome ──────────────────────────────── */

function HoldResult({
  exchange,
  onHold,
  holdPendingId,
}: {
  exchange: HoldExchange;
  onHold: (offer: Offer, quantity: number) => void;
  holdPendingId: string | null;
}) {
  const response = exchange.response;
  if (!response) return null;
  const { offer, language, availability, quantity } = exchange;
  const t = COPY[language];
  const confirmed = response.status === "CONFIRMED";
  const rejected = response.status === "REJECTED";
  const substitutes = response.substitutes ?? [];
  const total = totalPrice(exchange);
  const guide = pickupGuide(offer, availability, language);
  const reminder = response.expires_at ? reminderIso(response.expires_at) : null;

  return (
    <div data-testid="hold-result" data-status={response.status} className="animate-rise space-y-3">
      <Card
        className={cx(
          "p-4 sm:p-5",
          confirmed && "border-[color-mix(in_srgb,var(--color-pink)_50%,transparent)]",
          rejected && "border-[color-mix(in_srgb,var(--color-low)_45%,transparent)]",
          response.status === "PENDING_MERCHANT" &&
            "border-[color-mix(in_srgb,var(--color-medium)_45%,transparent)]",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          {/* the same pill the merchant console shows, so both roles read one status */}
          {exchange.hold ? (
            <HoldStatusPill status={exchange.hold.status} />
          ) : (
            <Badge tone={rejected ? "low" : "medium"}>{rejected ? t.cannotHold : t.checking}</Badge>
          )}
          <Chip>
            <span className="font-mono">{response.reason}</span>
          </Chip>
          <Chip>{t.recheckedAt(stamp(response.checked_at, language))}</Chip>
        </div>

        {confirmed ? (
          <h3 className="mt-2.5 text-xl font-semibold tracking-tight text-[var(--color-ink)]">
            {t.reserved(
              offer.walkingMinutes,
              response.expires_at ? clockLabel(response.expires_at, language) : t.closingTime,
            )}
          </h3>
        ) : (
          <h3 className="mt-2.5 text-lg font-semibold tracking-tight text-[var(--color-ink)]">
            {response.status === "PENDING_MERCHANT" ? t.pendingTitle : t.rejectedTitle}
          </h3>
        )}

        <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-ink-dim)]">
          {offer.store.name} · {offer.product.name} ({offer.product.color} / {offer.product.size}) ·{" "}
          {formatKrw(offer.product.price)}
        </p>
        <p className="mt-1 text-[13px] leading-relaxed text-[var(--color-muted)]">
          {response.reason_detail}
          {response.status !== "CONFIRMED" ? t.unableSuffix(response.available_quantity) : ""}
        </p>

        {!rejected ? (
          <dl className="mt-3 grid gap-2 sm:grid-cols-3">
            <div className="min-w-0 rounded-xl border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] px-3 py-2">
              <dt className="text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
                {t.total}
              </dt>
              <dd
                data-testid="hold-total"
                className="tnum mt-0.5 text-lg font-semibold text-[var(--color-ink)]"
              >
                {money(total, language)}
              </dd>
              <p className="tnum mt-0.5 text-[10px] text-[var(--color-muted)]">
                {t.unitPrice(money(offer.product.price, language), quantity)}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] px-3 py-2">
              <dt className="text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
                {t.pickupGuide}
              </dt>
              <dd
                data-testid="hold-pickup-guide"
                className="mt-0.5 text-[12px] leading-relaxed text-[var(--color-ink-dim)]"
              >
                {guide}
              </dd>
            </div>
            <div className="min-w-0 rounded-xl border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] px-3 py-2">
              <dt className="text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
                {t.reminder}
              </dt>
              <dd
                data-testid="hold-reminder"
                className="tnum mt-0.5 text-[12px] leading-relaxed text-[var(--color-ink-dim)]"
              >
                {reminder ? t.reminderAt(clockLabel(reminder, language)) : "—"}
              </dd>
            </div>
          </dl>
        ) : null}

        {response.pickup_code ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <div className="rounded-xl border border-[var(--color-pink)] bg-[color-mix(in_srgb,var(--color-pink)_10%,transparent)] px-4 py-2">
              <p className="text-[10px] uppercase tracking-wider text-[var(--color-muted)]">
                {t.pickupCode}
              </p>
              <p className="tnum font-mono text-xl font-bold tracking-[0.2em] text-[var(--color-pink-bright)]">
                {response.pickup_code}
              </p>
            </div>
            {response.hold_id ? (
              <LinkButton
                href={`/reservation/${response.hold_id}`}
                variant={confirmed ? "primary" : "secondary"}
              >
                {t.reservationDetail}
              </LinkButton>
            ) : null}
          </div>
        ) : null}

        {confirmed ? (
          <p className="mt-2.5 text-[11px] text-[var(--color-muted)]">{t.movingOn}</p>
        ) : null}
        {response.status === "PENDING_MERCHANT" ? (
          <p className="mt-2.5 text-[11px] leading-relaxed text-[var(--color-muted)]">
            {t.pendingNote}
          </p>
        ) : null}
      </Card>

      {rejected && substitutes.length > 0 ? (
        <div className="space-y-2">
          <SectionHeading title={t.substitutesTitle} subtitle={t.substitutesSubtitle} />
          <div className="grid gap-3 sm:grid-cols-2">
            {substitutes.map((substitute) => (
              <SubstituteCard
                key={substitute.offerId}
                offer={substitute}
                language={language}
                onHold={onHold}
                pending={holdPendingId === substitute.offerId}
                disabled={holdPendingId !== null && holdPendingId !== substitute.offerId}
              />
            ))}
          </div>
        </div>
      ) : null}

      {rejected && substitutes.length === 0 ? <MockNote>{t.noSubstitutes}</MockNote> : null}
    </div>
  );
}

/* ─────────────────────────────────── helpers ───────────────────────────────── */

/**
 * The total the customer is told. Both branches are arithmetic done here or on the
 * server — the model is never asked what something costs.
 */
function totalPrice(exchange: HoldExchange): number {
  const { availability, quantity, offer } = exchange;
  if (availability && availability.requested_quantity === quantity) return availability.total_price;
  return offer.product.price * quantity;
}

/** The merchant's own approved pickup sentence, or the address we already have. */
function pickupGuide(
  offer: Offer,
  availability: AvailabilityResponseMessage | null,
  language: Lang,
): string {
  if (availability?.pickup_guide) return availability.pickup_guide;
  return language === "en"
    ? `${offer.store.name} · ${offer.store.address} · ${offer.walkingMinutes} min walk`
    : `${offer.store.name} · ${offer.store.address} · 도보 ${offer.walkingMinutes}분`;
}

/** 15 minutes before the hold lapses — the same lead time the shop agent quotes. */
function reminderIso(expiresAt: string): string {
  return new Date(new Date(expiresAt).getTime() - REMINDER_LEAD_MINUTES * 60_000).toISOString();
}

function money(value: number, language: Lang): string {
  // Korean shows 50,000원; both other languages read the ₩ symbol without translating it.
  return language === "ko" ? formatKrw(value) : `₩${value.toLocaleString("en-US")}`;
}

function stamp(iso: string, language: Lang): string {
  return language === "en" ? seoulHhMm(iso) : formatDateTimeKo(iso);
}

/** The `type` field of an agent message, used as the label of its JSON block. */
function payloadType(payload: unknown): string | null {
  if (payload && typeof payload === "object" && "type" in payload) {
    const value = (payload as { type?: unknown }).type;
    if (typeof value === "string" && value.length > 0) return value;
  }
  return null;
}

function nextId(prefix: string): string {
  sequence += 1;
  return `${prefix}_${Date.now().toString(36)}_${sequence}`;
}

function idempotencyKeyFor(keys: Map<string, string>, offerId: string, quantity: number): string {
  // Quantity is part of the key: changing it is a different reservation, but pressing
  // the same button twice with the same quantity must never book twice.
  const mapKey = `${offerId}:${quantity}`;
  const existing = keys.get(mapKey);
  if (existing) return existing;
  const created = `hold_${mapKey}_${randomToken()}`;
  keys.set(mapKey, created);
  return created;
}

function randomToken(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === "function") return webCrypto.randomUUID();
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function lastDoneSearchId(turns: Turn[]): string | null {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    if (turn.kind === "SEARCH" && turn.status === "DONE") return turn.id;
  }
  return null;
}

function errorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object" && "error" in payload) {
    const value = (payload as { error?: unknown }).error;
    if (typeof value === "string" && value.length > 0) return value;
  }
  return fallback;
}

function toMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export { clockKo };
