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
  "최근 처리 완료": "Recently handled",
  "셔츠": "Shirt",
  "실물 수량": "on-shelf quantity",
  "품절 위험": "Stockout risk",
  "예약 처리하기": "Handle the holds",
  "품절": "Out of stock",
  "품절 임박": "Running out",
  "안정": "Healthy",
  "면접이 늦어져서 8시 30분에 갈 것 같아요. 예약을 30분 연장할 수 있나요?":
    "My interview is running late — I'll get there around 20:30. Can the hold be extended by 30 minutes?",
  "픽업 코드랑 매장 위치를 다시 알려주세요.": "Could you tell me the pickup code and the shop's location again?",
  "같은 사이즈로 다른 색상도 지금 살 수 있나요?": "Is the same size available in another colour right now?",
  "High · 높음": "High",
  "Medium · 보통": "Medium",
  "Low · 낮음": "Low",
  "소비자 에이전트": "Consumer agent",
  "연동 불안정 — 매장 확인 권장": "live feed unstable — worth calling ahead",
  "실시간 연동 없음 — 매장 확인 필요": "no live feed — call the shop to confirm",
  // consumer reservation + service chat
  "30초마다 갱신": "refreshes every 30s",
  "AI 응대": "AI reply",
  "Demo Agent 작성": "written by Demo Agent",
  "Enter 전송 · Shift+Enter 줄바꿈": "Enter to send · Shift+Enter for a new line",
  "Grok 작성": "written by Grok",
  "거리": "Distance",
  "고객이 예약 화면에서 직접 취소했습니다.": "The customer cancelled it from their reservation screen.",
  "그대로 두기": "Keep it",
  "근거 확인 중 · 예약 상태 → 재고 스냅샷 → 매장 정책":
    "Checking the grounds · hold status → stock snapshot → shop policy",
  "근거 확인 중…": "Checking…",
  "남긴 메모": "Your note",
  "네, 예약을 취소합니다": "Yes, cancel the hold",
  "네트워크 오류로 메시지를 보내지 못했습니다.": "A network error stopped the message from sending.",
  "네트워크 오류로 예약을 취소하지 못했습니다.": "A network error stopped the cancellation.",
  "다른 상품 더 찾기": "Look for something else",
  "답변 근거": "What this rests on",
  "답변을 받지 못했습니다. 다시 시도해 주세요.": "No reply came back. Please try again.",
  "대체 상품 제안": "Alternatives offered",
  "도구 기록 접기": "Hide the tool log",
  "만료됨": "expired",
  "매장 실물 재고": "On the shelf",
  "보내기": "Send",
  "상점 에이전트가 예약을 승인할 때 확인한 재고 데이터입니다.":
    "The stock the shop agent read at the moment it approved this hold.",
  "승인 판정": "Decision",
  "시연용 데이터입니다. 재고 수량과 확인 시각은 상점 시스템 조회 결과 그대로이며, AI가 만들어내지 않습니다.":
    "Demo data. The quantity and the check time are exactly what the store system returned; no AI produced them.",
  "에이전트가 사용한 도구 보기": "Show the tools the agent used",
  "연장": "extended",
  "영업 시간": "Hours",
  "예: 8시 30분에 도착할 것 같아요. 예약을 연장할 수 있나요?":
    "e.g. I'll get there around 20:30 — can the hold be extended?",
  "예약 마감": "Hold ends",
  "예약 접수": "Requested at",
  "예약 진행 기록": "Hold timeline",
  "예약 취소": "Cancel the hold",
  "예약·재고·매장 정책을 직접 확인한 뒤 답변합니다.":
    "It checks the hold, the stock and the shop's policy before answering.",
  "예약을 취소하면 확보해 둔 수량은 즉시 다시 판매 가능 상태가 됩니다. 시간 변경이 필요하면 고객응대 에이전트에게 물어보세요.":
    "Cancelling releases the units you were holding back to the shelf immediately. If you only need a different time, ask the service agent instead.",
  "예약을 취소하지 못했습니다.": "The hold could not be cancelled.",
  "오래된 순": "oldest first",
  "이 예약으로 확보": "Held by you",
  "이 예약이 근거로 삼은 재고": "The stock this hold rests on",
  "재고 연동": "Stock feed",
  "재고 출처": "Stock source",
  "점주에게 전달됨": "Handed to the owner",
  "정책 범위를 벗어난 요청은 에이전트가 임의로 처리하지 않고 점주 확인을 받습니다. 기존 예약은 그대로 유지됩니다.":
    "Anything outside policy is not acted on by the agent; it goes to the owner. Your existing hold stays exactly as it is.",
  "카운터에서 이 코드를 보여주세요": "Show this code at the counter",
  "픽업 매장": "Pickup store",
  "픽업 시간 변경, 예약 상태, 재고 문의를 남겨보세요. 모든 답변에는 어떤 근거로 답했는지 함께 표시됩니다.":
    "Ask about a different pickup time, the hold's status, or the stock. Every answer shows what it was based on.",
  "픽업 코드": "Pickup code",
  "확보": "held",
  "공급사 전송과 입고는 시뮬레이션입니다. 실제 거래는 발생하지 않습니다.":
    "Sending and receiving are simulated. No real transaction takes place.",
  "방금 갱신": "just updated",
  "사이즈": "Size",
  "색상": "Colour",
  "수정": "Edit",
  "카테고리": "Category",
  // onboarding / setup
  "영업": "Open",
  "취급 상품": "Products carried",
  "재고 스냅샷이 있는 상품": "products with a stock snapshot",
  "실물 재고 합계": "Total on the shelf",
  "최신 스냅샷 기준": "from the latest snapshot",
  "마지막 재고 확인": "Last stock check",
  "가장 최근 관측 시각": "most recent observation",
  "주소": "Address",
  "현재 영업시간": "Opening hours",
  "연동": "Connector",
  "전화": "Phone",
  "미등록": "not set",
  "실시간 연동 정상": "live feed healthy",
  "연동 불안정": "live feed unstable",
  "실시간 연동 없음": "no live feed",
  "POS 실시간 연동": "POS live feed",
  "판매 시점마다 자동 갱신": "updates itself at every sale",
  "상품 등록 · 재고 수정": "product registration · stock edits",
  "CSV 업로드": "CSV upload",
  "파일을 올린 시점의 스냅샷": "a snapshot from when the file was uploaded",
  "같은 수량·같은 시각이어도 출처에 따라 신뢰도가 다릅니다":
    "Same quantity, same timestamp — confidence still differs by where it came from",
  "그래서 CSV로 올린 재고는 POS 연동 재고보다 항상 낮은 확률로 소비자에게 표시됩니다.":
    "That is why stock uploaded by CSV is always shown to shoppers at a lower probability than stock from a live POS.",
  "공급사 POS 연동 대신 CSV 파일 업로드로 시뮬레이션합니다. 수량은 파일 그대로 기록되고, 확률은 서버가 계산합니다.":
    "Instead of a supplier POS integration, this is simulated with a CSV upload. Quantities are recorded exactly as the file states them; the probability is computed by the server.",
  "상점명": "Shop name",
  "오픈": "Opens",
  "마감 시간은 예약 종료 시각의 상한으로 쓰입니다.":
    "Closing time is the ceiling on how late a hold can run.",
  "상점 정보 저장": "Save shop details",
  "상품명": "Product name",
  "브랜드": "Brand",
  "성별": "Gender",
  "판매가 (원)": "Price (KRW)",
  "원가 (원)": "Unit cost (KRW)",
  "초기 수량 (개)": "Opening quantity",
  "점주 직접 확인 스냅샷으로 기록됩니다.": "Recorded as a snapshot you counted yourself.",
  "등록 중…": "Registering…",
  "실물": "On the shelf",
  "확인 시각과 출처는 서버가 기록한 값 그대로입니다.":
    "The check time and its source are exactly what the server recorded.",
  "재고 CSV (sku, 상품명, 수량)": "Stock CSV (sku, product name, quantity)",
  "파일 선택 (.csv)": "Choose a file (.csv)",
  "샘플 다시 채우기": "Refill the sample",
  "업로드 중…": "Uploading…",
  "적용됨": "Applied",
  "상품 없음": "No such product",
  "수량 오류": "Bad quantity",
  "중복 일치": "Ambiguous match",
  "표를 옆으로 밀면 결과와 신뢰도가 보입니다.":
    "Scroll the table sideways to see the outcome and the confidence.",
  "행": "Row",
  "결과": "Outcome",
  "POS 연동이면": "with a live POS it would be",
  "티셔츠": "T-shirt",
  "니트": "Knitwear",
  "자켓·아우터": "Jacket · outerwear",
  "바지": "Trousers",
  "신발": "Shoes",
  "원피스": "Dress",
  "액세서리": "Accessory",
  "남성": "Men",
  "여성": "Women",
  "공용": "Unisex",
  "상점·재고·예약 데이터는 프로토타입용 가상 데이터입니다. 재고 수량과 확인 시각은 매장 시스템 조회 결과 그대로이며 AI가 만들어내지 않습니다.":
    "The shop, stock and hold data here is fictional prototype data. The quantities and check times are exactly what the store system returned, and no AI produced them.",
  // customer case detail + thread
  "고객 문의 목록": "Back to enquiries",
  "고객 대화, 인용된 매장 정책, 에이전트가 실행하거나 차단한 액션이 모두 기록됩니다.":
    "The conversation, the shop policies quoted, and every action the agent ran or was blocked from running.",
  "접수": "Opened",
  "AI가 자동으로 처리하지 않았습니다": "The AI did not settle this on its own",
  "환불·분쟁처럼 되돌리기 어려운 요청은 에이전트가 실행하지 않고 점주에게 넘깁니다.":
    "Refunds, disputes and anything hard to undo are handed to you rather than executed.",
  "대화 내역": "Conversation",
  "채널": "channel",
  "문의 요약": "Summary",
  "분류": "Category",
  "우선순위": "Priority",
  "상태": "Status",
  "담당": "Assigned to",
  "미배정": "unassigned",
  "초": "s",
  "접수 시각": "Opened at",
  "처리 완료": "Resolved",
  "매장": "Shop",
  "연결된 예약": "Linked hold",
  "이 문의에 연결된 예약이 없습니다.": "No hold is linked to this enquiry.",
  "사용된 정책": "Policies used",
  "에이전트는 점주가 승인한 문구만 인용합니다.": "The agent quotes only wording you approved.",
  "이 문의에 인용됨": "quoted here",
  "등록된 매장 정책이 없습니다.": "No shop policies are registered.",
  "에이전트 액션 감사 로그": "Agent action audit log",
  "자동 실행 차단": "blocked from running",
  "기록된 에이전트 액션이 없습니다.": "No agent actions were recorded.",
  "모든 도구 호출은 입력·출력 그대로 저장됩니다. BLOCKED는 오류가 아니라 정책상 자동 실행이 막힌 정상 동작입니다.":
    "Every tool call is stored with its input and output verbatim. BLOCKED is not an error — it is policy stopping an automatic run, working as intended.",
  "점주 처리": "Your resolution",
  "이미 점주가 처리한 문의입니다.": "You have already resolved this one.",
  "확인 후 처리 내용을 남기면 고객 대화와 감사 로그에 함께 기록됩니다.":
    "Leave a note once you've handled it; it goes into both the conversation and the audit log.",
  "도보": "walk",
  "분": " min",
  "예약 상세 보기": "Open the hold",
  "안전 장치 작동": "Safety catch held",
  "에이전트가 임의로 실행하지 않고 점주 승인 대기로 넘겼습니다. 의도된 동작입니다.":
    "the agent did not act on its own and left it waiting for your approval. That is the intended behaviour.",
  "승인 필요": "Approval required",
  "예 (점주 권한)": "yes (owner role)",
  "아니오": "no",
  "승인자": "Approved by",
  "없음": "none",
  "기록 시각": "Recorded at",
  "인용 정책": "Policies quoted",
  "입력 · 출력 JSON 보기": "Show input · output JSON",
  "JSON 접기": "Hide JSON",
  "아직 대화 내역이 없습니다.": "No messages yet.",
  "고객응대 에이전트": "Service agent",
  "이 답변의 근거": "What this answer rests on",
  "자동 처리 완료": "Settled automatically",
  "점주에게 인계": "Handed to the owner",
  "정보 안내": "Information only",
  "처리 내용 (고객 대화에 점주 메시지로 남습니다)":
    "What you did (it appears in the conversation as your message)",
  "예: 고객에게 연락해 환불 절차를 안내했습니다.":
    "e.g. Called the customer and walked them through the refund.",
  "점주가 직접 확인하고 고객에게 안내했습니다.": "Checked it myself and told the customer.",
  "고객에게 연락해 매장 방문 시 처리하기로 안내했습니다.":
    "Called the customer; we'll sort it out when they come in.",
  "정책 범위 내에서 확인 후 환불 처리했습니다.": "Checked it against policy and refunded.",
  "추가 확인이 필요해 고객에게 다시 연락하기로 했습니다.":
    "Needs more checking; I'll get back to the customer.",
  "처리 내용을 입력해 주세요.": "Please write what you did.",
  "처리에 실패했습니다.": "The resolution could not be saved.",
  "네트워크 오류로 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.":
    "A network error stopped it from saving. Please try again shortly.",
  "점주 처리 완료": "Mark as resolved",
  "처리자": "Resolved by",
  "점주 처리 완료로 기록했습니다. 대화와 감사 로그에 반영되었습니다.":
    "Recorded as resolved by you, in both the conversation and the audit log.",
  "주문": "Order",
  // purchase orders
  "발주 상태 흐름": "Purchase order stages",
  "건": "",
  "진행 중": "In flight",
  "공급사 전송과 입고는 이 프로토타입에서 모두 시뮬레이션입니다.":
    "Sending to the supplier and receiving are both simulated in this prototype.",
  "최신순": "newest first",
  "품절 위험 보기": "See stockout risk",
  "운영 브리핑의 품절 위험 카드에서 '발주 초안 만들기'를 누르면 여기에 DRAFT가 생깁니다.":
    "Press \u201cDraft the order\u201d on a stockout-risk card in the operations brief and the DRAFT appears here.",
  "운영 브리핑으로 이동": "Go to the operations brief",
  "발주 초안": "Draft",
  "AI 제안": "AI suggestion",
  "점주 확인": "Your approval",
  "공급사 전송": "Sent to supplier",
  "모의": "simulated",
  "재고 반영": "stock updated",
  // one purchase order card
  "생성": "created",
  "제안": "Proposed by",
  "점주 승인 대기": "waiting for your approval",
  "5BUN 발주 에이전트 (AI 제안)": "5BUN purchasing agent (AI suggestion)",
  "점주 직접 작성": "Written by you",
  "시스템": "System",
  "상점 에이전트": "Shop agent",
  "점주": "Owner",
  "금액": "Amount",
  "합계": "Total",
  "ai 근거": "ai working",
  "계산 근거 보기": "Show the working",
  "계산 근거 접기": "Hide the working",
  "구매 가능": "Available",
  "공급 리드타임": "Supplier lead time",
  "최소 발주 수량": "Minimum order",
  "수량과 금액은 재주문 규칙과 판매 기록으로 서버가 계산했습니다. AI는 이 숫자를 문장으로 옮길 뿐 만들어내지 않습니다.":
    "The quantity and the cost were computed by the server from the reorder rule and the sales record. The AI only puts those numbers into a sentence; it does not produce them.",
  "이 발주서에는 저장된 계산 근거가 없습니다.": "No working was stored with this order.",
  "점주 승인 필요 — AI는 초안까지만 만듭니다.":
    "Needs your approval — the AI stops at the draft.",
  "승인 시 점주 권한을 확인합니다. 승인 주체": "Approving checks your role. Approved by",
  "승인하면 아래 금액의 발주가 확정되고, 승인한 계정과 시각이 감사 기록에 남습니다.":
    "Approving commits an order of this value, and records the account and the time in the audit log.",
  "공급사 전송됨 (시뮬레이션)": "Sent to the supplier (simulated)",
  "발주서를 보낸 것으로 처리했습니다. 실제 메일·EDI·API 호출은 일어나지 않았습니다.":
    "Recorded as sent. No real email, EDI message or API call was made.",
  "입고 처리 완료 (모의) — 실물 재고와 마지막 확인 시각이 함께 바뀌었습니다.":
    "Received (simulated) — both the shelf count and the last-checked time moved.",
  "재고 확인 시각": "Stock checked at",
  "출처": "source",
  "재고 현황에서 확인하기": "See it in the stock list",
  "취소 사유 (선택)": "Reason for cancelling (optional)",
  "예: 다음 주 시즌 상품으로 대체": "e.g. replaced by next week's seasonal line",
  "발주 상태를 변경하지 못했습니다.": "The order status could not be changed.",
  "승인 처리 중…": "Approving…",
  "승인 완료": "Approved",
  "발주 전송 (모의)": "Send to supplier (simulated)",
  "전송 중…": "Sending…",
  "전송 완료": "Sent",
  "입고 처리 (모의)": "Receive (simulated)",
  "입고 처리 중…": "Receiving…",
  "발주 취소": "Cancel order",
  "취소 중…": "Cancelling…",
  "취소 완료": "Cancelled",
  "다음 단계는 공급사 전송입니다.": "Next comes sending it to the supplier.",
  "공급사 전송을 시뮬레이션했습니다. 실제로 나간 메일은 없습니다.":
    "Sending was simulated. No email actually left.",
  "실물 재고가 늘고 재고 확인 시각이 방금으로 갱신되었습니다.":
    "The shelf count went up and the last-checked time is now.",
  "화면 갱신 중…": "refreshing…",
  "감사 기록": "Audit log",
  "신규": "new",
  "전송 방식": "Transport",
  // customer enquiry inbox
  "누적": "all time",
  "자동 완료": "settled without you",
  "기록된 응답 없음": "no replies recorded",
  "건 기준": "replies measured",
  "처리 중": "in progress",
  "이 조건에 해당하는 문의가 없습니다.": "No enquiries match this filter.",
  "고객이 예약 화면에서 문의를 보내면 이 목록에 바로 쌓입니다.":
    "As soon as a customer writes from their reservation screen, it lands here.",
  "고객 문의는 웹 채팅 시뮬레이션이며, 자동 처리 여부와 첫 응답 시간은 서버에 기록된 값을 그대로 집계한 것입니다.":
    "Enquiries are a simulated web chat. Whether one was settled automatically, and how fast the first reply came, are tallied straight from what the server recorded.",
  "익명 고객": "Anonymous customer",
  "마지막 메시지": "Last message",
  "점주 인계 사유": "Handed to you because",
  "첫 응답": "First reply",
  "기록 없음": "not recorded",
  "메시지": "Messages",
  "예약 연결됨": "Linked to a hold",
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
  "최근 처리 완료": "最近已处理",
  "셔츠": "衬衫",
  "실물 수량": "实物数量",
  "품절 위험": "缺货风险",
  "예약 처리하기": "处理预留",
  "품절": "已售罄",
  "품절 임박": "即将售罄",
  "안정": "正常",
  "면접이 늦어져서 8시 30분에 갈 것 같아요. 예약을 30분 연장할 수 있나요?": "面试拖晚了，我大概 20:30 到。预留可以延长 30 分钟吗？",
  "픽업 코드랑 매장 위치를 다시 알려주세요.": "请再告诉我一次取货码和门店位置。",
  "같은 사이즈로 다른 색상도 지금 살 수 있나요?": "同尺码的其他颜色现在有货吗？",
  "High · 높음": "高",
  "Medium · 보통": "中",
  "Low · 낮음": "低",
  "소비자 에이전트": "消费者代理",
  "연동 불안정 — 매장 확인 권장": "实时连接不稳定 —— 建议先致电确认",
  "실시간 연동 없음 — 매장 확인 필요": "无实时连接 —— 需致电门店确认",
  // consumer reservation + service chat
  "30초마다 갱신": "每 30 秒刷新",
  "AI 응대": "AI 应答",
  "Demo Agent 작성": "由演示代理撰写",
  "Enter 전송 · Shift+Enter 줄바꿈": "Enter 发送 · Shift+Enter 换行",
  "Grok 작성": "由 Grok 撰写",
  "거리": "距离",
  "고객이 예약 화면에서 직접 취소했습니다.": "顾客在预留页面自行取消。",
  "그대로 두기": "保持不变",
  "근거 확인 중 · 예약 상태 → 재고 스냅샷 → 매장 정책": "正在核对依据 · 预留状态 → 库存快照 → 门店政策",
  "근거 확인 중…": "核对中…",
  "남긴 메모": "留言",
  "네, 예약을 취소합니다": "是的，取消预留",
  "네트워크 오류로 메시지를 보내지 못했습니다.": "网络错误，消息未能发送。",
  "네트워크 오류로 예약을 취소하지 못했습니다.": "网络错误，未能取消预留。",
  "다른 상품 더 찾기": "再找找别的商品",
  "답변 근거": "回答依据",
  "답변을 받지 못했습니다. 다시 시도해 주세요.": "没有收到回复。请重试。",
  "대체 상품 제안": "替代商品建议",
  "도구 기록 접기": "收起工具记录",
  "만료됨": "已过期",
  "매장 실물 재고": "货架实物",
  "보내기": "发送",
  "상점 에이전트가 예약을 승인할 때 확인한 재고 데이터입니다.": "店铺代理批准本次预留时读取的库存数据。",
  "승인 판정": "批准判定",
  "시연용 데이터입니다. 재고 수량과 확인 시각은 상점 시스템 조회 결과 그대로이며, AI가 만들어내지 않습니다.":
    "演示数据。库存数量与确认时间为门店系统查询结果的原样呈现，并非 AI 生成。",
  "에이전트가 사용한 도구 보기": "查看代理使用的工具",
  "연장": "已延长",
  "영업 시간": "营业时间",
  "예: 8시 30분에 도착할 것 같아요. 예약을 연장할 수 있나요?": "例：我大概 20:30 到，可以延长预留吗？",
  "예약 마감": "预留截止",
  "예약 접수": "受理时间",
  "예약 진행 기록": "预留进度记录",
  "예약 취소": "取消预留",
  "예약·재고·매장 정책을 직접 확인한 뒤 답변합니다.": "先核对预留、库存与门店政策，再作答。",
  "예약을 취소하면 확보해 둔 수량은 즉시 다시 판매 가능 상태가 됩니다. 시간 변경이 필요하면 고객응대 에이전트에게 물어보세요.":
    "取消后，为您保留的数量会立即恢复可售。若只是想改时间，可以直接询问客服代理。",
  "예약을 취소하지 못했습니다.": "未能取消预留。",
  "오래된 순": "由旧到新",
  "이 예약으로 확보": "本次预留",
  "이 예약이 근거로 삼은 재고": "本次预留依据的库存",
  "재고 연동": "库存连接",
  "재고 출처": "库存来源",
  "점주에게 전달됨": "已转交店主",
  "정책 범위를 벗어난 요청은 에이전트가 임의로 처리하지 않고 점주 확인을 받습니다. 기존 예약은 그대로 유지됩니다.":
    "超出政策范围的请求，代理不会擅自处理，而是转交店主。您现有的预留保持不变。",
  "카운터에서 이 코드를 보여주세요": "请在收银台出示此码",
  "픽업 매장": "取货门店",
  "픽업 시간 변경, 예약 상태, 재고 문의를 남겨보세요. 모든 답변에는 어떤 근거로 답했는지 함께 표시됩니다.": "可以询问取货时间、预留状态或库存。每条回答都会附上其依据。",
  "픽업 코드": "取货码",
  "확보": "已保留",
  "공급사 전송과 입고는 시뮬레이션입니다. 실제 거래는 발생하지 않습니다.":
    "发送与入库均为模拟，不会发生真实交易。",
  "방금 갱신": "刚刚更新",
  "사이즈": "尺码",
  "색상": "颜色",
  "수정": "修改",
  "카테고리": "品类",
  // onboarding / setup
  "영업": "营业",
  "취급 상품": "在售商品",
  "재고 스냅샷이 있는 상품": "有库存快照的商品",
  "실물 재고 합계": "实物库存合计",
  "최신 스냅샷 기준": "以最新快照为准",
  "마지막 재고 확인": "最后一次库存确认",
  "가장 최근 관측 시각": "最近一次观测时间",
  "주소": "地址",
  "현재 영업시간": "营业时间",
  "연동": "连接",
  "전화": "电话",
  "미등록": "未登记",
  "실시간 연동 정상": "实时连接正常",
  "연동 불안정": "连接不稳定",
  "실시간 연동 없음": "无实时连接",
  "POS 실시간 연동": "POS 实时连接",
  "판매 시점마다 자동 갱신": "每笔销售后自动更新",
  "상품 등록 · 재고 수정": "商品登记 · 库存修改",
  "CSV 업로드": "CSV 上传",
  "파일을 올린 시점의 스냅샷": "上传文件那一刻的快照",
  "같은 수량·같은 시각이어도 출처에 따라 신뢰도가 다릅니다":
    "数量相同、时间相同，可信度仍会因来源不同而不同",
  "그래서 CSV로 올린 재고는 POS 연동 재고보다 항상 낮은 확률로 소비자에게 표시됩니다.":
    "因此，通过 CSV 上传的库存，向顾客展示的概率始终低于 POS 实时连接的库存。",
  "공급사 POS 연동 대신 CSV 파일 업로드로 시뮬레이션합니다. 수량은 파일 그대로 기록되고, 확률은 서버가 계산합니다.":
    "此处以 CSV 上传模拟供应商 POS 对接。数量按文件原样记录，概率由服务器计算。",
  "상점명": "店铺名称",
  "오픈": "开门",
  "마감 시간은 예약 종료 시각의 상한으로 쓰입니다.": "关门时间是预留结束时间的上限。",
  "상점 정보 저장": "保存店铺信息",
  "상품명": "商品名称",
  "브랜드": "品牌",
  "성별": "性别",
  "판매가 (원)": "售价（韩元）",
  "원가 (원)": "成本价（韩元）",
  "초기 수량 (개)": "初始数量",
  "점주 직접 확인 스냅샷으로 기록됩니다.": "将记录为店主亲自清点的快照。",
  "등록 중…": "登记中…",
  "실물": "实物",
  "확인 시각과 출처는 서버가 기록한 값 그대로입니다.": "确认时间与来源均为服务器记录的原始值。",
  "재고 CSV (sku, 상품명, 수량)": "库存 CSV（sku、商品名、数量）",
  "파일 선택 (.csv)": "选择文件（.csv）",
  "샘플 다시 채우기": "重新填入示例",
  "업로드 중…": "上传中…",
  "적용됨": "已应用",
  "상품 없음": "无此商品",
  "수량 오류": "数量有误",
  "중복 일치": "匹配重复",
  "표를 옆으로 밀면 결과와 신뢰도가 보입니다.": "横向滑动表格可查看结果与可信度。",
  "행": "行",
  "결과": "结果",
  "POS 연동이면": "若接入 POS 则为",
  "티셔츠": "T恤",
  "니트": "针织",
  "자켓·아우터": "夹克 · 外套",
  "바지": "裤子",
  "신발": "鞋",
  "원피스": "连衣裙",
  "액세서리": "配饰",
  "남성": "男款",
  "여성": "女款",
  "공용": "中性",
  "상점·재고·예약 데이터는 프로토타입용 가상 데이터입니다. 재고 수량과 확인 시각은 매장 시스템 조회 결과 그대로이며 AI가 만들어내지 않습니다.":
    "店铺、库存与预留数据均为原型用虚构数据。库存数量与确认时间是门店系统查询结果的原样呈现，并非 AI 生成。",
  // customer case detail + thread
  "고객 문의 목록": "返回咨询列表",
  "고객 대화, 인용된 매장 정책, 에이전트가 실행하거나 차단한 액션이 모두 기록됩니다.":
    "顾客对话、引用的店铺政策，以及代理执行或被拦截的每一个动作，都会被记录。",
  "접수": "受理于",
  "AI가 자동으로 처리하지 않았습니다": "AI 没有自动处理这一条",
  "환불·분쟁처럼 되돌리기 어려운 요청은 에이전트가 실행하지 않고 점주에게 넘깁니다.":
    "退款、纠纷等难以撤回的请求，代理不会执行，而是转交店主。",
  "대화 내역": "对话记录",
  "채널": "渠道",
  "문의 요약": "咨询摘要",
  "분류": "分类",
  "우선순위": "优先级",
  "상태": "状态",
  "담당": "负责人",
  "미배정": "未分配",
  "초": " 秒",
  "접수 시각": "受理时间",
  "처리 완료": "已处理",
  "매장": "门店",
  "연결된 예약": "关联的预留",
  "이 문의에 연결된 예약이 없습니다.": "这条咨询没有关联的预留。",
  "사용된 정책": "使用的政策",
  "에이전트는 점주가 승인한 문구만 인용합니다.": "代理只引用店主批准过的文字。",
  "이 문의에 인용됨": "本条已引用",
  "등록된 매장 정책이 없습니다.": "尚未登记门店政策。",
  "에이전트 액션 감사 로그": "代理动作审计日志",
  "자동 실행 차단": "已拦截自动执行",
  "기록된 에이전트 액션이 없습니다.": "没有记录到代理动作。",
  "모든 도구 호출은 입력·출력 그대로 저장됩니다. BLOCKED는 오류가 아니라 정책상 자동 실행이 막힌 정상 동작입니다.":
    "每次工具调用的输入与输出都会原样保存。BLOCKED 不是错误，而是政策拦截自动执行的正常行为。",
  "점주 처리": "店主处理",
  "이미 점주가 처리한 문의입니다.": "这条咨询您已经处理过了。",
  "확인 후 처리 내용을 남기면 고객 대화와 감사 로그에 함께 기록됩니다.":
    "处理完后写下说明，它会同时记入顾客对话与审计日志。",
  "도보": "步行",
  "분": " 分钟",
  "예약 상세 보기": "查看预留详情",
  "안전 장치 작동": "安全机制已生效",
  "에이전트가 임의로 실행하지 않고 점주 승인 대기로 넘겼습니다. 의도된 동작입니다.":
    "代理没有擅自执行，而是转为等待店主批准。这是预期行为。",
  "승인 필요": "需要批准",
  "예 (점주 권한)": "是（店主权限）",
  "아니오": "否",
  "승인자": "批准人",
  "없음": "无",
  "기록 시각": "记录时间",
  "인용 정책": "引用的政策",
  "입력 · 출력 JSON 보기": "查看输入 · 输出 JSON",
  "JSON 접기": "收起 JSON",
  "아직 대화 내역이 없습니다.": "还没有对话记录。",
  "고객응대 에이전트": "客服代理",
  "이 답변의 근거": "本回答的依据",
  "자동 처리 완료": "已自动处理",
  "점주에게 인계": "已转交店主",
  "정보 안내": "仅信息告知",
  "처리 내용 (고객 대화에 점주 메시지로 남습니다)": "处理说明（会作为店主消息出现在顾客对话中）",
  "예: 고객에게 연락해 환불 절차를 안내했습니다.": "例如：已联系顾客并说明退款流程。",
  "점주가 직접 확인하고 고객에게 안내했습니다.": "店主已亲自确认并告知顾客。",
  "고객에게 연락해 매장 방문 시 처리하기로 안내했습니다.": "已联系顾客，约定到店时处理。",
  "정책 범위 내에서 확인 후 환불 처리했습니다.": "在政策范围内确认后已办理退款。",
  "추가 확인이 필요해 고객에게 다시 연락하기로 했습니다.": "需要进一步确认，将再次联系顾客。",
  "처리 내용을 입력해 주세요.": "请填写处理说明。",
  "처리에 실패했습니다.": "处理未能保存。",
  "네트워크 오류로 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.": "网络错误，未能保存。请稍后重试。",
  "점주 처리 완료": "标记为已处理",
  "처리자": "处理人",
  "점주 처리 완료로 기록했습니다. 대화와 감사 로그에 반영되었습니다.":
    "已记录为店主处理完成，并同步到对话与审计日志。",
  "주문": "订单",
  // purchase orders
  "발주 상태 흐름": "采购单流程",
  "건": "",
  "진행 중": "进行中",
  "공급사 전송과 입고는 이 프로토타입에서 모두 시뮬레이션입니다.":
    "本原型中，向供应商发送与入库均为模拟。",
  "최신순": "按时间倒序",
  "품절 위험 보기": "查看缺货风险",
  "운영 브리핑의 품절 위험 카드에서 '발주 초안 만들기'를 누르면 여기에 DRAFT가 생깁니다.":
    "在运营简报的缺货风险卡片上点击“生成采购草案”，草案就会出现在这里。",
  "운영 브리핑으로 이동": "前往运营简报",
  "발주 초안": "采购草案",
  "AI 제안": "AI 建议",
  "점주 확인": "店主批准",
  "공급사 전송": "已发送供应商",
  "모의": "模拟",
  "재고 반영": "库存已更新",
  // one purchase order card
  "생성": "创建于",
  "제안": "提出方",
  "점주 승인 대기": "等待店主批准",
  "5BUN 발주 에이전트 (AI 제안)": "5BUN 采购代理（AI 建议）",
  "점주 직접 작성": "店主手动填写",
  "시스템": "系统",
  "상점 에이전트": "店铺代理",
  "점주": "店主",
  "금액": "金额",
  "합계": "合计",
  "ai 근거": "ai 依据",
  "계산 근거 보기": "查看计算依据",
  "계산 근거 접기": "收起计算依据",
  "구매 가능": "可售",
  "공급 리드타임": "供应交货周期",
  "최소 발주 수량": "最小起订量",
  "수량과 금액은 재주문 규칙과 판매 기록으로 서버가 계산했습니다. AI는 이 숫자를 문장으로 옮길 뿐 만들어내지 않습니다.":
    "数量与金额由服务器依据补货规则和销售记录计算得出。AI 只是把这些数字写成句子，并不生成它们。",
  "이 발주서에는 저장된 계산 근거가 없습니다.": "这份采购单没有保存计算依据。",
  "점주 승인 필요 — AI는 초안까지만 만듭니다.": "需要店主批准 —— AI 只做到草案为止。",
  "승인 시 점주 권한을 확인합니다. 승인 주체": "批准时会校验店主权限。批准人",
  "승인하면 아래 금액의 발주가 확정되고, 승인한 계정과 시각이 감사 기록에 남습니다.":
    "批准后将确定下述金额的采购，批准的账号与时间会记入审计记录。",
  "공급사 전송됨 (시뮬레이션)": "已发送供应商（模拟）",
  "발주서를 보낸 것으로 처리했습니다. 실제 메일·EDI·API 호출은 일어나지 않았습니다.":
    "已按发送处理。没有真实的邮件、EDI 或 API 调用发生。",
  "입고 처리 완료 (모의) — 실물 재고와 마지막 확인 시각이 함께 바뀌었습니다.":
    "入库完成（模拟）—— 实物库存与最后确认时间同时更新。",
  "재고 확인 시각": "库存确认时间",
  "출처": "来源",
  "재고 현황에서 확인하기": "在库存列表中查看",
  "취소 사유 (선택)": "取消原因（可选）",
  "예: 다음 주 시즌 상품으로 대체": "例如：改用下周的季节新品",
  "발주 상태를 변경하지 못했습니다.": "未能变更采购单状态。",
  "승인 처리 중…": "批准中…",
  "승인 완료": "已批准",
  "발주 전송 (모의)": "发送采购单（模拟）",
  "전송 중…": "发送中…",
  "전송 완료": "已发送",
  "입고 처리 (모의)": "入库处理（模拟）",
  "입고 처리 중…": "入库处理中…",
  "발주 취소": "取消采购单",
  "취소 중…": "取消中…",
  "취소 완료": "已取消",
  "다음 단계는 공급사 전송입니다.": "下一步是发送给供应商。",
  "공급사 전송을 시뮬레이션했습니다. 실제로 나간 메일은 없습니다.":
    "已模拟发送。实际上没有邮件发出。",
  "실물 재고가 늘고 재고 확인 시각이 방금으로 갱신되었습니다.":
    "实物库存已增加，库存确认时间更新为刚刚。",
  "화면 갱신 중…": "刷新中…",
  "감사 기록": "审计记录",
  "신규": "新建",
  "전송 방식": "发送方式",
  // customer enquiry inbox
  "누적": "累计",
  "자동 완료": "已自动完成",
  "기록된 응답 없음": "没有回复记录",
  "건 기준": "条回复的统计",
  "처리 중": "处理中",
  "이 조건에 해당하는 문의가 없습니다.": "没有符合该筛选条件的咨询。",
  "고객이 예약 화면에서 문의를 보내면 이 목록에 바로 쌓입니다.":
    "顾客从预留页面发出咨询后，会立即出现在这里。",
  "고객 문의는 웹 채팅 시뮬레이션이며, 자동 처리 여부와 첫 응답 시간은 서버에 기록된 값을 그대로 집계한 것입니다.":
    "顾客咨询为网页聊天模拟。是否自动处理、首次回复用时，均按服务器记录原样统计。",
  "익명 고객": "匿名顾客",
  "마지막 메시지": "最后一条消息",
  "점주 인계 사유": "转交店主的原因",
  "첫 응답": "首次回复",
  "기록 없음": "无记录",
  "메시지": "消息",
  "예약 연결됨": "已关联预留",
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
