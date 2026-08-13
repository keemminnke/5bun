import type { HoldStatus, PurchaseOrderStatus } from "@/db/schema";
import type { Locale } from "@/lib/types";

/**
 * Copy for the merchant console and the gift screen.
 *
 * Kept apart from `@/lib/i18n` (the shopper chrome) purely so neither file becomes
 * unreadable. Same rules apply: shop names, product names, merchant-approved policy
 * text and the sentences the agents generate per-case stay in the language they were
 * written in — translating a quoted policy would change what the shop actually promised.
 */

export type StatusDict = {
  hold: Record<HoldStatus, string>;
  po: Record<PurchaseOrderStatus, string>;
  case: Record<string, string>;
  category: Record<string, string>;
  priority: Record<string, string>;
  risk: Record<string, string>;
  simulated: string;
};

const STATUS_KO: StatusDict = {
  hold: {
    REQUESTED: "요청됨",
    PENDING_MERCHANT: "점주 확인 대기",
    CONFIRMED: "예약 확정",
    READY: "준비 완료",
    PICKED_UP: "픽업 완료",
    REJECTED: "거절됨",
    CANCELLED: "취소됨",
    EXPIRED: "만료됨",
  },
  po: {
    DRAFT: "발주 초안",
    APPROVED: "승인됨",
    SENT: "발송됨",
    RECEIVED: "입고 완료",
    CANCELLED: "취소됨",
  },
  case: {
    OPEN: "처리 중",
    AUTO_RESOLVED: "AI 자동 처리",
    NEEDS_HUMAN: "점주 확인 필요",
    RESOLVED_BY_HUMAN: "점주 처리 완료",
  },
  category: {
    PRE_PURCHASE: "구매 전 문의",
    HOLD_STATUS: "예약 상태",
    PICKUP: "픽업 안내",
    EXTENSION: "예약 연장",
    CANCELLATION: "예약 취소",
    REFUND: "환불",
    COMPLAINT: "불만·분쟁",
    POLICY: "정책 문의",
    OTHER: "기타",
  },
  priority: { LOW: "낮음", NORMAL: "보통", HIGH: "높음", URGENT: "긴급" },
  risk: { CRITICAL: "품절", HIGH: "품절 임박", MEDIUM: "재고 주의", LOW: "안정" },
  simulated: "simulated",
};

const STATUS_EN: StatusDict = {
  hold: {
    REQUESTED: "Requested",
    PENDING_MERCHANT: "Awaiting your check",
    CONFIRMED: "Confirmed",
    READY: "Ready",
    PICKED_UP: "Picked up",
    REJECTED: "Rejected",
    CANCELLED: "Cancelled",
    EXPIRED: "Expired",
  },
  po: {
    DRAFT: "Draft",
    APPROVED: "Approved",
    SENT: "Sent",
    RECEIVED: "Received",
    CANCELLED: "Cancelled",
  },
  case: {
    OPEN: "Open",
    AUTO_RESOLVED: "Handled by AI",
    NEEDS_HUMAN: "Needs you",
    RESOLVED_BY_HUMAN: "Handled by you",
  },
  category: {
    PRE_PURCHASE: "Pre-purchase",
    HOLD_STATUS: "Hold status",
    PICKUP: "Pickup",
    EXTENSION: "Extension",
    CANCELLATION: "Cancellation",
    REFUND: "Refund",
    COMPLAINT: "Complaint",
    POLICY: "Policy",
    OTHER: "Other",
  },
  priority: { LOW: "Low", NORMAL: "Normal", HIGH: "High", URGENT: "Urgent" },
  risk: { CRITICAL: "Out of stock", HIGH: "Running out", MEDIUM: "Watch", LOW: "Healthy" },
  simulated: "simulated",
};

const STATUS_ZH: StatusDict = {
  hold: {
    REQUESTED: "已提交",
    PENDING_MERCHANT: "待店主确认",
    CONFIRMED: "预留确认",
    READY: "已备货",
    PICKED_UP: "已取货",
    REJECTED: "已拒绝",
    CANCELLED: "已取消",
    EXPIRED: "已过期",
  },
  po: {
    DRAFT: "采购草稿",
    APPROVED: "已批准",
    SENT: "已发送",
    RECEIVED: "已入库",
    CANCELLED: "已取消",
  },
  case: {
    OPEN: "处理中",
    AUTO_RESOLVED: "AI 自动处理",
    NEEDS_HUMAN: "需店主确认",
    RESOLVED_BY_HUMAN: "店主已处理",
  },
  category: {
    PRE_PURCHASE: "购买前咨询",
    HOLD_STATUS: "预留状态",
    PICKUP: "取货指引",
    EXTENSION: "延长预留",
    CANCELLATION: "取消预留",
    REFUND: "退款",
    COMPLAINT: "投诉·纠纷",
    POLICY: "政策咨询",
    OTHER: "其他",
  },
  priority: { LOW: "低", NORMAL: "普通", HIGH: "高", URGENT: "紧急" },
  risk: { CRITICAL: "缺货", HIGH: "即将缺货", MEDIUM: "库存注意", LOW: "稳定" },
  simulated: "simulated",
};

const STATUS: Record<Locale, StatusDict> = { ko: STATUS_KO, en: STATUS_EN, zh: STATUS_ZH };

export function statusDict(locale: Locale): StatusDict {
  return STATUS[locale] ?? STATUS_KO;
}

/* ─────────────────────────────── merchant console ──────────────────────────── */

export type MerchantDict = {
  tabs: { inventory: string; operations: string; inbox: string; orders: string; onboarding: string };
  console: string;
  signedInAs: string;
  connector: Record<"HEALTHY" | "DEGRADED" | "NONE", string>;
  stats: {
    liveChecks: string;
    liveChecksHint: string;
    holdsToday: string;
    holdsTodayHint: string;
    toPrepare: string;
    toPrepareHint: string;
    lowStock: string;
    lowStockHint: string;
    stale: string;
    staleHint: string;
  };
  queue: {
    title: string;
    subtitle: string;
    empty: string;
    emptyDetail: string;
    counts: (waiting: number, done: number) => string;
    pickupBy: string;
    holdId: string;
    customer: string;
    requested: string;
    left: (label: string) => string;
    actions: Record<string, string>;
    pickedUpCallout: string;
    pickedUpCta: string;
  };
  inventory: {
    title: string;
    subtitle: string;
    summary: (total: number, low: number, stale: number) => string;
    columns: {
      product: string;
      stock: string;
      source: string;
      lastCheck: string;
      trust: string;
      edit: string;
    };
    onHand: (n: number) => string;
    reserved: (n: number) => string;
    available: (n: number) => string;
    reorderPoint: (n: number) => string;
    save: string;
    saving: string;
    lowBadge: string;
    staleBadge: string;
    mockNote: string;
  };
  common: {
    open: string;
    close: string;
    back: string;
    approve: string;
    reject: string;
    cancel: string;
    confirm: string;
    pending: string;
    none: string;
    viewAll: string;
    mock: string;
    generatedKorean: string;
  };
};

const MERCHANT_KO: MerchantDict = {
  tabs: {
    inventory: "재고 · 예약",
    operations: "운영 브리핑",
    inbox: "고객 문의",
    orders: "발주",
    onboarding: "등록",
  },
  console: "상점 운영 콘솔",
  signedInAs: "로그인 계정",
  connector: {
    HEALTHY: "실시간 연동 정상",
    DEGRADED: "연동 불안정",
    NONE: "실시간 연동 없음",
  },
  stats: {
    liveChecks: "실시간 확인 응답",
    liveChecksHint: "오늘 손님 검색에 답한 횟수",
    holdsToday: "오늘 예약",
    holdsTodayHint: "오늘 접수된 예약 건수",
    toPrepare: "준비 대기",
    toPrepareHint: "처리해야 할 예약",
    lowStock: "저재고",
    lowStockHint: "재주문점 미만",
    stale: "오래된 재고",
    staleHint: "12시간 이상 미확인",
  },
  queue: {
    title: "예약 처리 대기열",
    subtitle: "상태별로 지금 할 수 있는 처리만 표시됩니다. 픽업 완료만 실물 재고를 차감합니다.",
    empty: "처리할 예약이 없습니다",
    emptyDetail: "새 예약이 들어오면 이곳에 상태별 처리 버튼과 함께 표시됩니다.",
    counts: (waiting, done) => `처리 대기 ${waiting}건 · 완료 ${done}건`,
    pickupBy: "픽업 마감",
    holdId: "예약 ID",
    customer: "고객",
    requested: "요청",
    left: (label) => `${label} 남음`,
    actions: {
      CONFIRMED: "예약 승인",
      REJECTED: "거절",
      READY: "준비 완료",
      PICKED_UP: "픽업 완료",
      CANCELLED: "취소",
    },
    pickedUpCallout: "재고가 줄었습니다. 운영 브리핑에서 발주 제안을 확인하세요.",
    pickedUpCta: "운영 브리핑 열기",
  },
  inventory: {
    title: "재고 현황",
    subtitle: "수량을 저장하면 출처가 점주 직접 확인으로 바뀌고 마지막 확인 시각이 갱신됩니다.",
    summary: (total, low, stale) => `총 ${total}개 · 저재고 ${low} · 오래된 정보 ${stale}`,
    columns: {
      product: "상품",
      stock: "실물 · 예약 · 가능",
      source: "출처",
      lastCheck: "마지막 확인",
      trust: "신뢰도",
      edit: "수정",
    },
    onHand: (n) => `실물 ${n}개`,
    reserved: (n) => `예약 ${n}개`,
    available: (n) => `가능 ${n}개`,
    reorderPoint: (n) => `재주문점 ${n}개`,
    save: "저장",
    saving: "저장 중…",
    lowBadge: "재고 주의",
    staleBadge: "확인 필요",
    mockNote:
      "상점·재고·예약 데이터는 프로토타입용 가상 데이터입니다. 재고 수량과 확률은 서버 규칙으로 계산되며 AI가 만들어내지 않습니다.",
  },
  common: {
    open: "열기",
    close: "닫기",
    back: "뒤로",
    approve: "승인",
    reject: "거절",
    cancel: "취소",
    confirm: "확인",
    pending: "처리 중…",
    none: "없음",
    viewAll: "전체 보기",
    mock: "mock",
    generatedKorean: "에이전트가 생성한 문장은 한국어로 기록됩니다.",
  },
};

const MERCHANT_EN: MerchantDict = {
  tabs: {
    inventory: "Stock · Holds",
    operations: "Briefing",
    inbox: "Customers",
    orders: "Purchasing",
    onboarding: "Setup",
  },
  console: "Merchant console",
  signedInAs: "Signed in as",
  connector: {
    HEALTHY: "live sync healthy",
    DEGRADED: "sync unstable",
    NONE: "no live sync",
  },
  stats: {
    liveChecks: "Live checks answered",
    liveChecksHint: "shopper searches answered today",
    holdsToday: "Holds today",
    holdsTodayHint: "reservations taken today",
    toPrepare: "To prepare",
    toPrepareHint: "holds waiting on you",
    lowStock: "Low stock",
    lowStockHint: "below reorder point",
    stale: "Stale counts",
    staleHint: "unchecked for 12h+",
  },
  queue: {
    title: "Holds to handle",
    subtitle:
      "Only the actions available at each status are shown. Only “picked up” moves physical stock.",
    empty: "Nothing to handle",
    emptyDetail: "New reservations appear here with the actions available for their status.",
    counts: (waiting, done) => `${waiting} waiting · ${done} done`,
    pickupBy: "Pickup by",
    holdId: "Hold ID",
    customer: "Customer",
    requested: "Requested",
    left: (label) => `${label} left`,
    actions: {
      CONFIRMED: "Approve",
      REJECTED: "Reject",
      READY: "Mark ready",
      PICKED_UP: "Mark picked up",
      CANCELLED: "Cancel",
    },
    pickedUpCallout: "Stock went down. Check the reorder suggestion in the briefing.",
    pickedUpCta: "Open briefing",
  },
  inventory: {
    title: "Stock",
    subtitle:
      "Saving a quantity records it as your own count and refreshes the last-checked time.",
    summary: (total, low, stale) => `${total} items · ${low} low · ${stale} stale`,
    columns: {
      product: "Product",
      stock: "On hand · held · free",
      source: "Source",
      lastCheck: "Last checked",
      trust: "Trust",
      edit: "Edit",
    },
    onHand: (n) => `${n} on hand`,
    reserved: (n) => `${n} held`,
    available: (n) => `${n} free`,
    reorderPoint: (n) => `reorder at ${n}`,
    save: "Save",
    saving: "Saving…",
    lowBadge: "Low",
    staleBadge: "Recheck",
    mockNote:
      "Shops, stock and holds are demo data. Quantities and probabilities are computed by server rules, never written by a model.",
  },
  common: {
    open: "Open",
    close: "Close",
    back: "Back",
    approve: "Approve",
    reject: "Reject",
    cancel: "Cancel",
    confirm: "Confirm",
    pending: "Working…",
    none: "None",
    viewAll: "View all",
    mock: "mock",
    generatedKorean: "Sentences written by the agents are recorded in Korean.",
  },
};

const MERCHANT_ZH: MerchantDict = {
  tabs: {
    inventory: "库存 · 预留",
    operations: "运营简报",
    inbox: "顾客咨询",
    orders: "采购",
    onboarding: "登记",
  },
  console: "商家运营控制台",
  signedInAs: "登录账号",
  connector: {
    HEALTHY: "实时同步正常",
    DEGRADED: "同步不稳定",
    NONE: "无实时同步",
  },
  stats: {
    liveChecks: "实时确认应答",
    liveChecksHint: "今日回应顾客搜索的次数",
    holdsToday: "今日预留",
    holdsTodayHint: "今日收到的预留数",
    toPrepare: "待处理",
    toPrepareHint: "需要您处理的预留",
    lowStock: "低库存",
    lowStockHint: "低于再订货点",
    stale: "过期库存信息",
    staleHint: "超过 12 小时未确认",
  },
  queue: {
    title: "预留处理队列",
    subtitle: "只显示当前状态可执行的操作。只有“已取货”会扣减实物库存。",
    empty: "没有待处理的预留",
    emptyDetail: "有新预留时会显示在这里，并附上对应状态的操作按钮。",
    counts: (waiting, done) => `待处理 ${waiting} 件 · 已完成 ${done} 件`,
    pickupBy: "取货截止",
    holdId: "预留 ID",
    customer: "顾客",
    requested: "提交",
    left: (label) => `剩余 ${label}`,
    actions: {
      CONFIRMED: "批准预留",
      REJECTED: "拒绝",
      READY: "已备货",
      PICKED_UP: "已取货",
      CANCELLED: "取消",
    },
    pickedUpCallout: "库存减少了。请到运营简报查看补货建议。",
    pickedUpCta: "打开运营简报",
  },
  inventory: {
    title: "库存状况",
    subtitle: "保存数量后，来源会变为店主亲自确认，最后确认时间也会更新。",
    summary: (total, low, stale) => `共 ${total} 项 · 低库存 ${low} · 信息过期 ${stale}`,
    columns: {
      product: "商品",
      stock: "实物 · 预留 · 可售",
      source: "来源",
      lastCheck: "最后确认",
      trust: "可信度",
      edit: "修改",
    },
    onHand: (n) => `实物 ${n} 件`,
    reserved: (n) => `预留 ${n} 件`,
    available: (n) => `可售 ${n} 件`,
    reorderPoint: (n) => `再订货点 ${n} 件`,
    save: "保存",
    saving: "保存中…",
    lowBadge: "库存注意",
    staleBadge: "需确认",
    mockNote:
      "店铺、库存与预留均为演示数据。库存数量和概率由服务器规则计算，并非模型生成。",
  },
  common: {
    open: "打开",
    close: "关闭",
    back: "返回",
    approve: "批准",
    reject: "拒绝",
    cancel: "取消",
    confirm: "确认",
    pending: "处理中…",
    none: "无",
    viewAll: "查看全部",
    mock: "mock",
    generatedKorean: "代理生成的句子以韩语记录。",
  },
};

const MERCHANT: Record<Locale, MerchantDict> = {
  ko: MERCHANT_KO,
  en: MERCHANT_EN,
  zh: MERCHANT_ZH,
};

export function merchantDict(locale: Locale): MerchantDict {
  return MERCHANT[locale] ?? MERCHANT_KO;
}

/* ───────────────────────── source-keyed strings ─────────────────────────────
 * The console and the gift screen carry a few hundred short labels. Rather than
 * invent a key for each one, they are looked up by their Korean source text. An
 * untranslated string falls back to Korean instead of rendering a raw key, so a
 * gap degrades into "one Korean label" rather than a broken screen.
 * ────────────────────────────────────────────────────────────────────────── */

const EN_STRINGS: Record<string, string> = {
  // operations briefing page (U4)
  "오늘 처리할 일과 에이전트 제안을 한 화면에 모았습니다.":
    "Today's work and the agent's suggestions, on one screen.",
  "발주 목록": "Purchase orders",
  "재주문점 아래로 내려간 상품이 생기면 발주 제안이 여기에 나타납니다.":
    "When something drops below its reorder point, the suggestion appears here.",
  "12시간 이내에 확인된 상품만 있습니다.": "Everything here was counted within the last 12 hours.",
  "마감이 급한 순서입니다.": "Soonest deadline first.",
  "대기 중인 예약이 없습니다": "No holds are waiting",
  "새 예약이 들어오면 여기에 표시됩니다.": "A new hold shows up here as soon as it arrives.",
  "마감": "Until",
  "고객 문의 대기": "Enquiries waiting",
  "AI가 자동 처리하지 못한 문의입니다.": "Enquiries the AI would not settle on its own.",
  "고객 문의함에서 확인하기": "Open the enquiry inbox",
  "고객응대 에이전트는 정책·재고·예약 상태로 답할 수 있는 문의만 자동 처리합니다. 환불, 불만, 정책을 벗어난 요청은 자동으로 처리하지 않고 점주에게 넘깁니다.":
    "The service agent settles only what policy, stock and hold state can answer. Refunds, complaints and anything outside policy are handed to you instead.",
  // stockout risk / reorder proposal card (U4)
  "이 제안은 이 화면에서만 접었습니다.": "This suggestion is hidden on this screen only.",
  "다시 보기": "Show again",
  "최소 발주": "Minimum order",
  "AI 제안 · 점주 승인 필요": "AI suggestion · needs your approval",
  "제안 신뢰도": "Suggestion confidence",
  "검토 대기": "Awaiting review",
  "발주 초안 생성됨": "Draft order created",
  "무시함": "Dismissed",
  "입고 완료": "Received",
  "계산 근거 (DB 값)": "Working (values from the database)",
  "실물 재고": "On the shelf",
  "가능": "Available",
  "재주문점": "Reorder point",
  "판매 속도": "Sales rate",
  "재고 소진 예상": "Runs out in",
  "판매 이력 없음": "No sales history",
  "리드타임": "Lead time",
  "안전재고": "Safety stock",
  "목표재고": "Target stock",
  "제안 수량": "Suggested quantity",
  "예상 금액": "Estimated cost",
  "단가": "Unit cost",
  "수량 산식": "Quantity formula",
  "재고 스냅샷, 최근 판매 이력, 재주문 규칙에서 서버가 계산했습니다.":
    "Computed by the server from the stock snapshot, the recent sales history and the reorder rule.",
  "계산 시각": "Computed at",
  "언어 모델은 이 숫자를 만들지도, 바꾸지도 않습니다.":
    "The language model neither produced nor altered these numbers.",
  "발주 초안이 생성되었습니다": "Draft order created",
  "에이전트는 초안까지만 만들 수 있습니다. 공급사 발송은 점주 승인 후에만 진행됩니다.":
    "The agent can only get as far as a draft. Nothing is sent to the supplier until you approve it.",
  "발주 승인하러 가기": "Go and approve the order",
  "발주 초안 만드는 중…": "Drafting the order…",
  "브리핑 갱신 중…": "Refreshing the brief…",
  "발주 초안 만들기": "Draft the order",
  "무시": "Dismiss",
  "초안만 만들어집니다. 무시는 이 화면에서만 적용되고 제안은 다음 브리핑에 다시 나타납니다.":
    "Only a draft is created. Dismissing applies to this screen alone; the suggestion returns in the next brief.",
  "발주 초안을 만들지 못했습니다.": "The draft order could not be created.",
  "네트워크 오류로 발주 초안을 만들지 못했습니다.":
    "A network error stopped the draft order from being created.",
  "운영 브리핑에서 실물 수량 재확인": "Re-counted from the operations brief",
  "재고 확인을 저장하지 못했습니다.": "The stock check could not be saved.",
  "네트워크 오류로 재고 확인을 저장하지 못했습니다.":
    "A network error stopped the stock check from being saved.",
  "확인 중…": "Checking…",
  "갱신 중…": "Refreshing…",
  "다시 확인": "Check again",
  "지금 재고 확인": "Check stock now",
  // morning brief (U4)
  "아침 브리핑": "Morning brief",
  "기준 시각": "As of",
  "작성": "Written by",
  "데모 에이전트 (규칙 기반)": "Demo agent (rule-based)",
  "문장만 에이전트가 씁니다. 아래 카운터와 우선순위는 재고·예약·발주 테이블에서 서버가 계산한 값입니다.":
    "The agent writes only the prose. Every counter and priority below is computed by the server from the stock, hold and purchase-order tables.",
  "준비할 예약": "Holds to prepare",
  "마감 임박": "Expiring soon",
  "재고 부족": "Low stock",
  "열린 AI 제안": "Open AI suggestions",
  "승인 대기 발주": "Orders awaiting approval",
  "점주 확인 문의": "Cases needing you",
  "지금 우선 처리할 항목이 없습니다.": "Nothing needs your attention right now.",
  긴급: "Urgent",
  높음: "High",
  보통: "Normal",
  예약: "Hold",
  재고: "Stock",
  "재고 정보": "Stock data",
  // gift screen
  "MVP 이후 비전 시나리오": "Post-MVP concept",
  "이 화면의 선호 프로필은 합성 데이터입니다.": "The preference profiles here are synthetic.",
  "상대방이 선호 공유를 미리 허용하고, 이번 요청에 대해 다시 한 번 동의해야만 어떤 정보도 오가지 않습니다. 구매 내역·메시지·사진·정확한 위치·건강 정보는 교환 형식에 아예 없습니다.":
    "Nothing crosses unless the other person has switched sharing on and then approves this specific request. Purchase history, messages, photos, precise location and health data are absent from the exchange format entirely.",
  "취향을 모를 때,": "When you don't know",
  "물어볼 수 있게": "their taste — ask",
  "상대에게 직접 묻지 않고도, 상대의 에이전트에게 이번 선물에 필요한 만큼만 요청합니다. 무엇을 왜 언제까지 쓰는지 상대가 먼저 확인하고, 언제든 철회할 수 있습니다.":
    "Ask their agent for only what this gift needs, without asking them directly. They see what, why and for how long — and can withdraw at any time.",
  "선호 프로필·상점·재고는 모두 데모용 가상 데이터입니다. 결제와 예약은 항상 구매자가 최종 승인하며, 에이전트는 후보를 좁혀 줄 뿐입니다.":
    "Profiles, shops and stock are demo data. The buyer always gives final approval for payment and reservation; the agent only narrows the shortlist.",
  "Alex의 에이전트": "Alex's agent",
  "구매자": "Buyer",
  "받는 사람": "Recipient",
  "상대의 취향을 모를 때, 추측하지 않고 물어봅니다.": "When their taste is unknown, we ask instead of guessing.",
  "Alex의 요청": "Alex's request",
  "지원 님의 취향 정보를 제가 가지고 있지 않습니다. 지원 님이 선호 공유를 허용해 두었다면, 이번 추천에 필요한 항목만 1회 요청할 수 있어요. 연결 요청을 보낼까요?":
    "I don't hold Jiwon's preferences. If Jiwon has sharing switched on, I can ask once for only the fields this recommendation needs. Shall I send the request?",
  "공유 허용됨": "sharing on",
  "공유 꺼짐": "sharing off",
  "요청 보내는 중…": "Sending…",
  "요청 내용을 본인이 먼저 확인하고, 항목별로 고릅니다.": "They review the request first and choose field by field.",
  "아직 받은 요청이 없습니다.": "No request yet.",
  "왼쪽에서 연결 요청을 보내면 여기에 표시됩니다.": "Send one from the left and it appears here.",
  "요청된 항목 — 원하는 것만 고르세요": "Requested fields — pick only what you want to share",
  "이 항목들은 어떤 경우에도 공유되지 않습니다": "These are never shared, under any circumstances",
  "기본값이 꺼져 있는 게 아니라, 교환 형식에 아예 없는 항목입니다.":
    "Not off by default — absent from the exchange format entirely.",
  "덧붙일 메모 (선택)": "A note (optional)",
  "선택한 항목만 공유": "Share only what I picked",
  "처리 중…": "Working…",
  "거절": "Decline",
  "전달받은 선호 신호": "Signals received",
  "전달되지 않은 항목": "Not shared",
  "후보 다시 찾기": "Find candidates again",
  "찾는 중…": "Searching…",
  "동의 철회": "Withdraw consent",
  "동의 감사 기록": "Consent audit trail",
  "목적": "Purpose",
  "유효 시간": "Valid until",
  "선호 스타일": "Style",
  "선호 색감": "Colour",
  "선호 카테고리": "Category",
  "알레르기 · 회피 항목": "Allergies · avoid",
  "편안한 예산대": "Comfortable budget",
  "구매 이력": "Purchase history",
  "대화 내용": "Messages",
  "사진": "Photos",
  "정확한 위치": "Precise location",
  "건강 데이터": "Health data",
  "동의받은 신호로 좁힌 후보": "Shortlisted with the consented signals",
  "공유 불가 항목": "never shareable",
  "남은 시간": "Time left",
  "재고 현황": "Stock",
  "수량을 저장하면 출처가 점주 직접 확인으로 바뀌고 마지막 확인 시각이 갱신됩니다.":
    "Saving a quantity records it as your own count and refreshes the last-checked time.",
  "실물 · 예약 · 가능": "On hand · held · free",
  "마지막 확인": "Last checked",
  "신뢰도": "Trust",
  "등록된 재고가 없습니다": "No stock on file",
  "상품 등록 화면에서 상품과 수량을 추가하면 이곳에 표시됩니다.":
    "Add products and quantities on the setup screen and they appear here.",
  "저장 중…": "Saving…",
  "점주 직접 확인": "your own count",
  "재고 정보 오래됨": "Stale counts",
  "이름 미기재": "no name given",
  "예약 ID": "Hold ID",
  "예약 처리 대기열": "Holds to handle",
  "상태별로 지금 할 수 있는 처리만 표시됩니다. 픽업 완료만 실물 재고를 차감합니다.":
    "Only the actions available at each status are shown. Only “picked up” moves physical stock.",
  "처리할 예약이 없습니다": "Nothing to handle",
  "새 예약이 들어오면 이곳에 상태별 처리 버튼과 함께 표시됩니다.":
    "New reservations appear here with the actions available for their status.",
  "재고를 저장하지 못했습니다.": "Could not save the count.",
  "네트워크 오류로 재고를 저장하지 못했습니다. 다시 시도해 주세요.":
    "A network error stopped the save. Please try again.",
  "예약 상태를 변경하지 못했습니다.": "Could not change the hold status.",
  "네트워크 오류로 요청을 보내지 못했습니다. 다시 시도해 주세요.":
    "A network error stopped the request. Please try again.",
  "실물 재고가 차감되었습니다.": "Physical stock has been reduced.",
  "픽업 마감": "Pickup by",
  "요청": "Requested",
  "운영 브리핑": "Operations briefing",
  "품절 위험 · 발주 제안": "Stockout risk · reorder suggestions",
  "재고 스냅샷과 최근 판매 이력으로 서버가 계산했습니다. 에이전트는 초안까지만 만들 수 있습니다.":
    "Computed by the server from stock snapshots and recent sales. The agent may only draft.",
  "품절 위험 상품이 없습니다": "Nothing at risk of running out",
  "오래된 재고": "Stale counts",
  "마지막 확인 후 12시간이 지났거나 신뢰도가 낮은 상품입니다. 확인만 해도 예약 확률이 올라갑니다.":
    "Unchecked for 12 hours or low-trust. A quick recount is enough to make these reservable again.",
  "재고 정보가 모두 최신입니다": "Every count is current",
  "오늘 처리할 예약": "Holds to handle today",
  "고객 문의": "Customer enquiries",
  "고객응대 에이전트가 처리한 내역과 점주 확인이 필요한 문의입니다. 자동 처리된 건도 모두 남습니다.":
    "What the support agent handled, and what needs you. Auto-handled cases are kept too.",
  "발주서": "Purchase orders",
  "아직 발주서가 없습니다.": "No purchase orders yet.",
  "발주 관리": "Purchasing",
  "에이전트는 재고 규칙으로 초안(DRAFT)까지만 만듭니다. 승인·전송·입고는 점주 계정으로만 실행되고, 모든 단계가 감사 기록에 남습니다.":
    "The agent only drafts. Approving, sending and receiving happen under the owner's account, and every step is written to the audit log.",
  "상점 · 상품 등록": "Shop · product setup",
  "여기서 저장한 내용은 실제 데이터베이스에 기록되고, 재고 신뢰도는 서버 규칙 엔진이 다시 계산합니다.":
    "What you save here is written to the real database, and stock trust is recomputed by the server's rule engine.",
  "상점 정보": "Shop details",
  "이름과 영업시간을 수정합니다.": "Edit the name and opening hours.",
  "상품 등록": "Add a product",
  "등록과 동시에 점주 확인 재고 스냅샷이 기록됩니다.":
    "Adding one also records an owner-confirmed stock snapshot.",
  "CSV 업로드 시뮬레이션": "CSV upload (simulated)",
  "sku 또는 상품명으로 카탈로그와 대조해 재고를 반영하고, 행마다 결과를 보여줍니다.":
    "Matched against the catalogue by SKU or name, with a per-row result.",
  "Demo Agent · 결정적 규칙 엔진": "Demo Agent · deterministic rules",
  "재고 주의": "Low",
  "확인 필요": "Recheck",
  "총": "Total",
  "저재고": "low",
  "오래된 정보": "stale",
  "처리 대기": "waiting",
  "상점·재고·예약 데이터는 프로토타입용 가상 데이터입니다. 재고 수량과 확률은 서버 규칙으로 계산되며 AI가 만들어내지 않습니다.":
    "Shops, stock and holds are prototype data. Quantities and probabilities are computed by server rules, never written by a model.",
  // merchant, common
  "상품": "Product",
  "수량": "Quantity",
  "저장": "Save",
  "취소": "Cancel",
  "승인": "Approve",
  "발주": "Purchasing",
  "고객": "Customer",
  "정책": "Policy",
  "근거": "Evidence",
  "전체": "All",
  "완료": "Done",
  "대기 중": "Waiting",
  "오늘 문의": "Enquiries today",
  "자동 처리율": "Auto-handled",
  "평균 첫 응답": "Avg first reply",
  "점주 확인 필요": "Needs you",
  "AI 자동 처리": "Handled by AI",
};

const ZH_STRINGS: Record<string, string> = {
  // operations briefing page (U4)
  "오늘 처리할 일과 에이전트 제안을 한 화면에 모았습니다.": "今天要处理的事与代理的建议，集中在一屏。",
  "발주 목록": "采购单列表",
  "재주문점 아래로 내려간 상품이 생기면 발주 제안이 여기에 나타납니다.":
    "当有商品跌破再订货点时，采购建议会出现在这里。",
  "12시간 이내에 확인된 상품만 있습니다.": "这里的商品都在 12 小时内确认过。",
  "마감이 급한 순서입니다.": "按截止时间由近及远排列。",
  "대기 중인 예약이 없습니다": "没有待处理的预留",
  "새 예약이 들어오면 여기에 표시됩니다.": "有新预留时会立即显示在这里。",
  "마감": "截止",
  "고객 문의 대기": "待处理咨询",
  "AI가 자동 처리하지 못한 문의입니다.": "AI 未能自动处理的咨询。",
  "고객 문의함에서 확인하기": "打开客户咨询箱",
  "고객응대 에이전트는 정책·재고·예약 상태로 답할 수 있는 문의만 자동 처리합니다. 환불, 불만, 정책을 벗어난 요청은 자동으로 처리하지 않고 점주에게 넘깁니다.":
    "客服代理只自动处理能依据政策、库存与预留状态回答的咨询。退款、投诉以及超出政策范围的请求都会转交店主。",
  // stockout risk / reorder proposal card (U4)
  "이 제안은 이 화면에서만 접었습니다.": "该建议仅在本页面隐藏。",
  "다시 보기": "重新显示",
  "최소 발주": "最小起订量",
  "AI 제안 · 점주 승인 필요": "AI 建议 · 需店主批准",
  "제안 신뢰도": "建议可信度",
  "검토 대기": "待审阅",
  "발주 초안 생성됨": "已生成采购草案",
  "무시함": "已忽略",
  "입고 완료": "已入库",
  "계산 근거 (DB 값)": "计算依据（数据库数值）",
  "실물 재고": "货架实物",
  "가능": "可售",
  "재주문점": "再订货点",
  "판매 속도": "销售速度",
  "재고 소진 예상": "预计售罄",
  "판매 이력 없음": "无销售记录",
  "리드타임": "交货周期",
  "안전재고": "安全库存",
  "목표재고": "目标库存",
  "제안 수량": "建议数量",
  "예상 금액": "预计金额",
  "단가": "单价",
  "수량 산식": "数量算式",
  "재고 스냅샷, 최근 판매 이력, 재주문 규칙에서 서버가 계산했습니다.":
    "由服务器依据库存快照、近期销售记录与补货规则计算得出。",
  "계산 시각": "计算时间",
  "언어 모델은 이 숫자를 만들지도, 바꾸지도 않습니다.": "语言模型既未生成也未修改这些数字。",
  "발주 초안이 생성되었습니다": "已生成采购草案",
  "에이전트는 초안까지만 만들 수 있습니다. 공급사 발송은 점주 승인 후에만 진행됩니다.":
    "代理最多只能生成草案。未经店主批准，不会向供应商发送任何内容。",
  "발주 승인하러 가기": "前往批准采购单",
  "발주 초안 만드는 중…": "正在生成采购草案…",
  "브리핑 갱신 중…": "正在刷新简报…",
  "발주 초안 만들기": "生成采购草案",
  "무시": "忽略",
  "초안만 만들어집니다. 무시는 이 화면에서만 적용되고 제안은 다음 브리핑에 다시 나타납니다.":
    "仅生成草案。忽略只作用于本页面，该建议会在下次简报中再次出现。",
  "발주 초안을 만들지 못했습니다.": "未能生成采购草案。",
  "네트워크 오류로 발주 초안을 만들지 못했습니다.": "网络错误，未能生成采购草案。",
  "운영 브리핑에서 실물 수량 재확인": "从运营简报重新清点实物数量",
  "재고 확인을 저장하지 못했습니다.": "未能保存库存确认。",
  "네트워크 오류로 재고 확인을 저장하지 못했습니다.": "网络错误，未能保存库存确认。",
  "확인 중…": "确认中…",
  "갱신 중…": "刷新中…",
  "다시 확인": "再次确认",
  "지금 재고 확인": "立即确认库存",
  // morning brief (U4)
  "아침 브리핑": "早间简报",
  "기준 시각": "截至",
  "작성": "撰写",
  "데모 에이전트 (규칙 기반)": "演示代理（规则引擎）",
  "문장만 에이전트가 씁니다. 아래 카운터와 우선순위는 재고·예약·발주 테이블에서 서버가 계산한 값입니다.":
    "代理只负责撰写文字。下面的计数与优先级均由服务器根据库存、预留与采购单表计算得出。",
  "준비할 예약": "待备货预留",
  "마감 임박": "即将到期",
  "재고 부족": "库存不足",
  "열린 AI 제안": "待处理的 AI 建议",
  "승인 대기 발주": "待审批采购单",
  "점주 확인 문의": "需店主处理的咨询",
  "지금 우선 처리할 항목이 없습니다.": "目前没有需要优先处理的事项。",
  긴급: "紧急",
  높음: "高",
  보통: "普通",
  예약: "预留",
  재고: "库存",
  "재고 정보": "库存信息",
  // gift screen
  "MVP 이후 비전 시나리오": "MVP 之后的构想",
  "이 화면의 선호 프로필은 합성 데이터입니다.": "此页面的偏好档案为合成数据。",
  "상대방이 선호 공유를 미리 허용하고, 이번 요청에 대해 다시 한 번 동의해야만 어떤 정보도 오가지 않습니다. 구매 내역·메시지·사진·정확한 위치·건강 정보는 교환 형식에 아예 없습니다.":
    "只有对方事先开启共享，并针对本次请求再次同意，信息才会传递。购买记录、聊天内容、照片、精确位置和健康数据根本不在交换格式之内。",
  "취향을 모를 때,": "不知道对方喜好时，",
  "물어볼 수 있게": "可以去问",
  "상대에게 직접 묻지 않고도, 상대의 에이전트에게 이번 선물에 필요한 만큼만 요청합니다. 무엇을 왜 언제까지 쓰는지 상대가 먼저 확인하고, 언제든 철회할 수 있습니다.":
    "不必直接询问本人，只向对方的代理请求这次送礼所需的信息。用什么、为什么、到什么时候，对方先确认，并可随时撤回。",
  "선호 프로필·상점·재고는 모두 데모용 가상 데이터입니다. 결제와 예약은 항상 구매자가 최종 승인하며, 에이전트는 후보를 좁혀 줄 뿐입니다.":
    "偏好档案、店铺与库存均为演示数据。支付与预留始终由购买者最终确认，代理只负责缩小候选范围。",
  "Alex의 에이전트": "Alex 的代理",
  "구매자": "购买者",
  "받는 사람": "收礼人",
  "상대의 취향을 모를 때, 추측하지 않고 물어봅니다.": "不知道对方喜好时，不靠猜，直接去问。",
  "Alex의 요청": "Alex 的请求",
  "지원 님의 취향 정보를 제가 가지고 있지 않습니다. 지원 님이 선호 공유를 허용해 두었다면, 이번 추천에 필요한 항목만 1회 요청할 수 있어요. 연결 요청을 보낼까요?":
    "我并不掌握 지원 的偏好。如果 지원 已开启共享，我可以只为这次推荐请求所需的项目，且仅一次。要发送连接请求吗？",
  "공유 허용됨": "已开启共享",
  "공유 꺼짐": "共享已关闭",
  "요청 보내는 중…": "发送中…",
  "요청 내용을 본인이 먼저 확인하고, 항목별로 고릅니다.": "本人先查看请求内容，并逐项选择。",
  "아직 받은 요청이 없습니다.": "还没有收到请求。",
  "왼쪽에서 연결 요청을 보내면 여기에 표시됩니다.": "从左侧发送连接请求后会显示在这里。",
  "요청된 항목 — 원하는 것만 고르세요": "请求的项目 — 只选您愿意共享的",
  "이 항목들은 어떤 경우에도 공유되지 않습니다": "以下项目在任何情况下都不会共享",
  "기본값이 꺼져 있는 게 아니라, 교환 형식에 아예 없는 항목입니다.":
    "不是默认关闭，而是根本不在交换格式之内。",
  "덧붙일 메모 (선택)": "附加备注（可选）",
  "선택한 항목만 공유": "只共享所选项目",
  "처리 중…": "处理中…",
  "거절": "拒绝",
  "전달받은 선호 신호": "已接收的偏好信号",
  "전달되지 않은 항목": "未传递的项目",
  "후보 다시 찾기": "重新查找候选",
  "찾는 중…": "查找中…",
  "동의 철회": "撤回同意",
  "동의 감사 기록": "同意审计记录",
  "목적": "用途",
  "유효 시간": "有效期至",
  "선호 스타일": "偏好风格",
  "선호 색감": "偏好色调",
  "선호 카테고리": "偏好品类",
  "알레르기 · 회피 항목": "过敏 · 回避项",
  "편안한 예산대": "舒适预算区间",
  "구매 이력": "购买记录",
  "대화 내용": "聊天内容",
  "사진": "照片",
  "정확한 위치": "精确位置",
  "건강 데이터": "健康数据",
  "동의받은 신호로 좁힌 후보": "根据已同意的信号筛选的候选",
  "공유 불가 항목": "不可共享项",
  "남은 시간": "剩余时间",
  "재고 현황": "库存状况",
  "수량을 저장하면 출처가 점주 직접 확인으로 바뀌고 마지막 확인 시각이 갱신됩니다.":
    "保存数量后，来源会变为店主亲自确认，最后确认时间也会更新。",
  "실물 · 예약 · 가능": "实物 · 预留 · 可售",
  "마지막 확인": "最后确认",
  "신뢰도": "可信度",
  "등록된 재고가 없습니다": "尚未登记库存",
  "상품 등록 화면에서 상품과 수량을 추가하면 이곳에 표시됩니다.":
    "在商品登记页面添加商品和数量后，会显示在这里。",
  "저장 중…": "保存中…",
  "점주 직접 확인": "店主亲自确认",
  "재고 정보 오래됨": "库存信息过期",
  "이름 미기재": "未填写姓名",
  "예약 ID": "预留 ID",
  "예약 처리 대기열": "预留处理队列",
  "상태별로 지금 할 수 있는 처리만 표시됩니다. 픽업 완료만 실물 재고를 차감합니다.":
    "只显示当前状态可执行的操作。只有“已取货”会扣减实物库存。",
  "처리할 예약이 없습니다": "没有待处理的预留",
  "새 예약이 들어오면 이곳에 상태별 처리 버튼과 함께 표시됩니다.":
    "有新预留时会显示在这里，并附上对应状态的操作按钮。",
  "재고를 저장하지 못했습니다.": "未能保存库存。",
  "네트워크 오류로 재고를 저장하지 못했습니다. 다시 시도해 주세요.":
    "网络错误导致保存失败，请重试。",
  "예약 상태를 변경하지 못했습니다.": "未能变更预留状态。",
  "네트워크 오류로 요청을 보내지 못했습니다. 다시 시도해 주세요.":
    "网络错误导致请求未发出，请重试。",
  "실물 재고가 차감되었습니다.": "实物库存已扣减。",
  "픽업 마감": "取货截止",
  "요청": "提交",
  "운영 브리핑": "运营简报",
  "품절 위험 · 발주 제안": "缺货风险 · 补货建议",
  "재고 스냅샷과 최근 판매 이력으로 서버가 계산했습니다. 에이전트는 초안까지만 만들 수 있습니다.":
    "由服务器根据库存快照和近期销售记录计算。代理只能生成草稿。",
  "품절 위험 상품이 없습니다": "没有缺货风险的商品",
  "오래된 재고": "过期库存信息",
  "마지막 확인 후 12시간이 지났거나 신뢰도가 낮은 상품입니다. 확인만 해도 예약 확률이 올라갑니다.":
    "超过 12 小时未确认或可信度较低的商品。只要重新确认，预留成功率就会提高。",
  "재고 정보가 모두 최신입니다": "库存信息均为最新",
  "오늘 처리할 예약": "今天要处理的预留",
  "고객 문의": "顾客咨询",
  "고객응대 에이전트가 처리한 내역과 점주 확인이 필요한 문의입니다. 자동 처리된 건도 모두 남습니다.":
    "客服代理处理过的记录，以及需要店主确认的咨询。自动处理的记录也会全部保留。",
  "발주서": "采购单",
  "아직 발주서가 없습니다.": "还没有采购单。",
  "발주 관리": "采购管理",
  "에이전트는 재고 규칙으로 초안(DRAFT)까지만 만듭니다. 승인·전송·입고는 점주 계정으로만 실행되고, 모든 단계가 감사 기록에 남습니다.":
    "代理只会依据库存规则生成草稿。批准、发送与入库只能由店主账号执行，且每一步都会写入审计记录。",
  "상점 · 상품 등록": "店铺 · 商品登记",
  "여기서 저장한 내용은 실제 데이터베이스에 기록되고, 재고 신뢰도는 서버 규칙 엔진이 다시 계산합니다.":
    "在此保存的内容会写入真实数据库，库存可信度由服务器规则引擎重新计算。",
  "상점 정보": "店铺信息",
  "이름과 영업시간을 수정합니다.": "修改名称与营业时间。",
  "상품 등록": "登记商品",
  "등록과 동시에 점주 확인 재고 스냅샷이 기록됩니다.": "登记的同时会记录一条店主确认的库存快照。",
  "CSV 업로드 시뮬레이션": "CSV 上传模拟",
  "sku 또는 상품명으로 카탈로그와 대조해 재고를 반영하고, 행마다 결과를 보여줍니다.":
    "按 SKU 或商品名与目录比对后更新库存，并逐行显示结果。",
  "Demo Agent · 결정적 규칙 엔진": "Demo Agent · 确定性规则引擎",
  "재고 주의": "库存注意",
  "확인 필요": "需确认",
  "총": "共",
  "저재고": "低库存",
  "오래된 정보": "信息过期",
  "처리 대기": "待处理",
  "상점·재고·예약 데이터는 프로토타입용 가상 데이터입니다. 재고 수량과 확률은 서버 규칙으로 계산되며 AI가 만들어내지 않습니다.":
    "店铺、库存与预留均为原型演示数据。库存数量和概率由服务器规则计算，并非模型生成。",
  "상품": "商品",
  "수량": "数量",
  "저장": "保存",
  "취소": "取消",
  "승인": "批准",
  "발주": "采购",
  "고객": "顾客",
  "정책": "政策",
  "근거": "依据",
  "전체": "全部",
  "완료": "已完成",
  "대기 중": "等待中",
  "오늘 문의": "今日咨询",
  "자동 처리율": "自动处理率",
  "평균 첫 응답": "平均首次响应",
  "점주 확인 필요": "需店主确认",
  "AI 자동 처리": "AI 自动处理",
};

const STRINGS: Record<Locale, Record<string, string>> = {
  ko: {},
  en: EN_STRINGS,
  zh: ZH_STRINGS,
};

const SOURCE_LABELS: Record<Locale, Record<string, string>> = {
  ko: {
    POS: "POS 확인",
    MERCHANT_CONFIRMED: "점주 확인",
    CSV_UPLOAD: "CSV 업로드",
    MANUAL: "수기 입력",
    AGENT_RECEIVING: "입고 반영",
  },
  en: {
    POS: "POS check",
    MERCHANT_CONFIRMED: "owner count",
    CSV_UPLOAD: "CSV upload",
    MANUAL: "manual entry",
    AGENT_RECEIVING: "goods received",
  },
  zh: {
    POS: "POS 确认",
    MERCHANT_CONFIRMED: "店主确认",
    CSV_UPLOAD: "CSV 上传",
    MANUAL: "手动录入",
    AGENT_RECEIVING: "入库更新",
  },
};

const SOURCE_LONG: Record<Locale, Record<string, string>> = {
  ko: {
    POS: "POS 자동 연동",
    MERCHANT_CONFIRMED: "점주 직접 확인",
    CSV_UPLOAD: "CSV 업로드",
    MANUAL: "수기 입력",
    AGENT_RECEIVING: "입고 처리 반영",
  },
  en: {
    POS: "live POS sync",
    MERCHANT_CONFIRMED: "counted by the owner",
    CSV_UPLOAD: "CSV upload",
    MANUAL: "manual entry",
    AGENT_RECEIVING: "goods-received update",
  },
  zh: {
    POS: "POS 自动同步",
    MERCHANT_CONFIRMED: "店主亲自确认",
    CSV_UPLOAD: "CSV 上传",
    MANUAL: "手动录入",
    AGENT_RECEIVING: "入库处理更新",
  },
};

/** "2시간 34분 전 POS 확인" in the console's language, rebuilt from the raw values. */
export function freshnessLabel(locale: Locale, source: string, ageMinutes: number): string {
  const label = SOURCE_LABELS[locale]?.[source] ?? source;
  const mins = Math.max(0, Math.round(ageMinutes));
  if (locale === "en") {
    const ago =
      mins < 1
        ? "just now"
        : mins < 60
          ? `${mins} min ago`
          : mins < 60 * 24
            ? `${Math.floor(mins / 60)}h ago`
            : `${Math.floor(mins / (60 * 24))}d ago`;
    return `${label} · ${ago}`;
  }
  if (locale === "zh") {
    const ago =
      mins < 1
        ? "刚刚"
        : mins < 60
          ? `${mins} 分钟前`
          : mins < 60 * 24
            ? `${Math.floor(mins / 60)} 小时前`
            : `${Math.floor(mins / (60 * 24))} 天前`;
    return `${ago} ${label}`;
  }
  const ago =
    mins < 1
      ? "방금"
      : mins < 60
        ? `${mins}분 전`
        : mins < 60 * 24
          ? `${Math.floor(mins / 60)}시간 전`
          : `${Math.floor(mins / (60 * 24))}일 전`;
  return `${ago} ${label}`;
}

export function sourceLabel(locale: Locale, source: string): string {
  return SOURCE_LONG[locale]?.[source] ?? source;
}

/** Translate by Korean source text. Falls back to the Korean when untranslated. */
export function mt(locale: Locale, korean: string): string {
  if (locale === "ko") return korean;
  return STRINGS[locale]?.[korean] ?? korean;
}
