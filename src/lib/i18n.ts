import { LOCALES, type Locale } from "@/lib/types";

/**
 * UI copy for the consumer surfaces.
 *
 * Only the shopper-facing chrome is translated. The merchant console stays Korean on
 * purpose — it is a tool for a Korean shop owner, and pretending otherwise would mean
 * shipping three untested copies of an operations screen.
 *
 * Store names, product names and merchant-approved policy text are never translated:
 * they are what is written on the shop's door and on the shelf.
 */

export const LOCALE_LABELS: Record<Locale, { short: string; name: string }> = {
  ko: { short: "KO", name: "한국어" },
  en: { short: "EN", name: "English" },
  zh: { short: "中", name: "中文" },
};

export const DEFAULT_LOCALE: Locale = "ko";
export const LOCALE_COOKIE = "fivebun_locale";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function normaliseLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

type Dict = {
  demo: {
    mode: string;
    note: string;
    reset: string;
    resetting: string;
    done: string;
    resetTitle: string;
    checking: string;
  };
  nav: {
    find: string;
    gift: string;
    app: string;
    merchantLogin: string;
    consumerView: string;
    myReservations: string;
    merchantConsole: string;
    language: string;
  };
  home: {
    ribbon: string;
    titleTop: string;
    titleBottom: string;
    sub: string;
    stepsLabel: string;
    steps: Array<{ title: string; detail: string }>;
    honestBadge: string;
    honestTitle: string;
    honestBody: string;
    tiers: Array<{ label: string; note: string }>;
    tierStates: [string, string, string];
    storesLabel: string;
    realtime: string;
    manual: string;
    walk: (minutes: number) => string;
    giftTitle: string;
    giftBody: string;
    giftCta: string;
    merchantTitle: string;
    merchantBody: string;
    merchantCta: string;
    mockNote: string;
  };
  app: {
    ribbon: string;
    titleTop: string;
    titleBottom: string;
    sub: string;
    liveLabel: string;
    liveBody: string;
    ctaSearch: string;
    ctaGift: string;
    closingTitle: string;
    closingBody: string;
    badgeStores: string;
    badgeWeb: string;
    mockNote: string;
  };
  reservations: {
    title: string;
    sub: string;
    emptyTitle: string;
    emptyDetail: string;
    emptyCta: string;
    live: string;
    past: string;
    until: (clock: string) => string;
    mockNote: string;
  };
};

const KO: Dict = {
  demo: {
    mode: "demo mode",
    note: "모든 상점·재고·고객 데이터는 가상입니다.",
    reset: "데모 리셋",
    resetting: "리셋 중…",
    done: "데이터 초기화 완료",
    resetTitle: "시드 데이터를 다시 만들어 재고 timestamp를 현재 시각 기준으로 되돌립니다.",
    checking: "agent 확인 중…",
  },
  nav: {
    find: "찾기",
    gift: "선물",
    app: "앱",
    merchantLogin: "상점 로그인",
    consumerView: "소비자 화면",
    myReservations: "내 예약",
    merchantConsole: "상점 운영 콘솔",
    language: "언어",
  },
  home: {
    ribbon: "성수 · 뚝섬 · 서울숲",
    titleTop: "지금 5분 거리에",
    titleBottom: "진짜 있는 것만",
    sub: "찾는 순간 상점 에이전트가 매장 재고를 직접 확인하고, 그 자리에서 픽업 예약까지 끝냅니다. 검색은 링크가 아니라 예약으로 끝납니다.",
    stepsLabel: "어떻게 되나요",
    steps: [
      {
        title: "한 문장으로 말하면",
        detail:
          "“오늘 저녁 면접인데 흰 셔츠”처럼 말해도 색상·사이즈·예산·거리·필요 시각으로 분해됩니다.",
      },
      {
        title: "그 자리에서 물어보고",
        detail:
          "추측하지 않습니다. 상점 에이전트가 방금 매장 POS를 조회해 답한 결과를 그대로 보여줍니다.",
      },
      {
        title: "가기 전에 잡아둡니다",
        detail:
          "상점 에이전트가 그 자리에서 재고를 다시 확인하고 예약을 확정합니다. 헛걸음이 사라집니다.",
      },
    ],
    honestBadge: "실시간 확인",
    honestTitle: "추측하지 않고\n그때 물어봅니다",
    honestBody:
      "검색 결과를 띄우는 순간, 각 가게의 에이전트가 자기 POS를 조회해 답합니다. 화면의 수량은 몇 초 전에 받은 답이지, 오래된 파일에서 계산한 점수가 아닙니다. 답할 수 없는 가게는 그 사실을 그대로 알려 드립니다.",
    tiers: [
      { label: "재고 확인됨", note: "방금 매장 POS를 조회해 답했습니다" },
      { label: "점주 확인 필요", note: "연동이 불안정해 지금 바로 확인하지 못했습니다" },
      { label: "실시간 확인 불가", note: "이 가게는 실시간 연동이 없습니다" },
    ],
    tierStates: ["방금", "대기", "불가"],
    storesLabel: "지금 연결된 동네 가게",
    realtime: "실시간 연동",
    manual: "수동 확인",
    walk: (minutes) => `도보 ${minutes}분`,
    giftTitle: "선물, 취향을 모를 때",
    giftBody:
      "상대의 에이전트에게 이번 선물에 필요한 만큼만 물어봅니다. 동의 없이는 아무것도 오가지 않습니다.",
    giftCta: "선물 찾기",
    merchantTitle: "가게를 운영하신다면",
    merchantBody:
      "같은 에이전트가 재고·발주·고객 문의를 함께 봅니다. 팔린 만큼 다시 채우는 일까지 근거와 함께 제안합니다.",
    merchantCta: "상점 콘솔 열기",
    mockNote:
      "이 프로토타입의 상점·상품·재고·고객 데이터는 모두 가상이며, 결제와 공급사 발주는 시뮬레이션입니다. 재고 조회는 실제로 상점 시스템을 읽어 수량과 확인 시각을 그대로 돌려줍니다.",
  },
  app: {
    ribbon: "5BUN MOBILE",
    titleTop: "주머니 속",
    titleBottom: "동네 재고",
    sub: "아래 화면이 실제로 돌아가는 앱입니다. 그대로 검색하고 예약해 보세요.",
    liveLabel: "전체 화면으로 쓰기",
    liveBody:
      "좁은 화면에서 어떻게 보이는지 확인하려고 프레임을 씌웠을 뿐입니다. 전체 화면으로 쓰시려면 아래 버튼을 누르거나, 휴대폰에서 그대로 접속하세요.",
    ctaSearch: "지금 찾아보기",
    ctaGift: "선물 찾기",
    closingTitle: "헛걸음 없이, 오늘 안에",
    closingBody:
      "가게에 전화해 재고를 묻는 일도, 갔더니 없는 일도 줄어듭니다. 5BUN은 그 사이를 대신 확인합니다.",
    badgeStores: "iOS · Android 준비 중",
    badgeWeb: "웹에서 바로 사용",
    mockNote:
      "화면 속 상점·재고·가격은 데모용 가상 데이터이며, 재고 수량과 확인 시각은 조회 시점에 실제로 읽어 온 값입니다.",
  },
  reservations: {
    title: "내 예약",
    sub: "잡아둔 상품과 픽업 코드를 여기서 확인하세요.",
    emptyTitle: "아직 예약이 없습니다",
    emptyDetail:
      "필요한 걸 한 문장으로 말하면, 가까운 가게의 재고를 확인하고 바로 잡아드릴게요.",
    emptyCta: "찾아보기",
    live: "진행 중",
    past: "지난 예약",
    until: (clock) => `${clock}까지`,
    mockNote: "데모 세션 기준 예약 목록입니다. 데모 리셋을 누르면 모두 초기화됩니다.",
  },
};

const EN: Dict = {
  demo: {
    mode: "demo mode",
    note: "Every shop, stock level and customer here is fictional.",
    reset: "Reset demo",
    resetting: "Resetting…",
    done: "Data reset",
    resetTitle: "Re-seeds the database so stock timestamps are anchored to now.",
    checking: "checking agent…",
  },
  nav: {
    find: "Find",
    gift: "Gifts",
    app: "App",
    merchantLogin: "Shop login",
    consumerView: "Shopper view",
    myReservations: "My holds",
    merchantConsole: "Merchant console",
    language: "Language",
  },
  home: {
    ribbon: "SEONGSU · TTUKSEOM · SEOUL FOREST",
    titleTop: "Five minutes away,",
    titleBottom: "and actually there",
    sub: "The moment you search, each shop's agent checks its own shelf and answers — then holds it for you. A search ends in a reservation, not a link.",
    stepsLabel: "How it works",
    steps: [
      {
        title: "Say it in one sentence",
        detail:
          "“I need a white shirt for an interview tonight” becomes colour, size, budget, distance and a deadline.",
      },
      {
        title: "We ask, right then",
        detail:
          "No guessing. The shop's agent reads its own till the moment you look, and you see that answer.",
      },
      {
        title: "Hold it before you walk",
        detail:
          "The shop's agent re-checks the shelf on the spot and confirms. No wasted trips.",
      },
    ],
    honestBadge: "Live check",
    honestTitle: "We don't guess.\nWe ask.",
    honestBody:
      "The moment results appear, each shop's agent queries its own till and answers. The count on screen is a reply from seconds ago, not a score derived from an old file. Where a shop cannot answer, we say exactly that.",
    tiers: [
      { label: "Confirmed in stock", note: "read from the shop's till just now" },
      { label: "Needs a staff check", note: "the connection is unreliable right now" },
      { label: "Cannot check live", note: "this shop has no live connection" },
    ],
    tierStates: ["now", "wait", "none"],
    storesLabel: "Shops connected right now",
    realtime: "Live sync",
    manual: "Manual count",
    walk: (minutes) => `${minutes} min walk`,
    giftTitle: "A gift, when you don't know their taste",
    giftBody:
      "Ask their agent for only what this gift needs. Nothing crosses without their explicit consent.",
    giftCta: "Find a gift",
    merchantTitle: "Running a shop?",
    merchantBody:
      "The same agent watches stock, restocking and customer questions — and proposes what to reorder, with the evidence attached.",
    merchantCta: "Open the console",
    mockNote:
      "Every shop, product, stock level and customer here is fictional, and payment and supplier orders are simulated. The stock checks are real: each one reads the store's system and returns the quantity and the time it was read.",
  },
  app: {
    ribbon: "5BUN MOBILE",
    titleTop: "Your neighbourhood's",
    titleBottom: "shelf, in your pocket",
    sub: "The frame below is the running app. Search and reserve in it, right here.",
    liveLabel: "Use it full screen",
    liveBody:
      "The frame is only there to show how it looks on a narrow screen. Use it full size with the button below, or just open the site on your phone.",
    ctaSearch: "Start searching",
    ctaGift: "Find a gift",
    closingTitle: "No wasted trips, today",
    closingBody:
      "Fewer calls to ask whether something is in stock, and fewer walks that end in nothing. 5BUN checks in between.",
    badgeStores: "iOS · Android coming",
    badgeWeb: "Works on the web now",
    mockNote:
      "Shops, stock and prices on these screens are demo data; the quantities and check times are read live at the moment you ask.",
  },
  reservations: {
    title: "My holds",
    sub: "Your reserved items and pickup codes.",
    emptyTitle: "Nothing on hold yet",
    emptyDetail:
      "Tell us what you need in one sentence and we'll check nearby shelves and hold it for you.",
    emptyCta: "Start searching",
    live: "Active",
    past: "Past",
    until: (clock) => `until ${clock}`,
    mockNote: "Holds for this demo session. Demo reset clears them all.",
  },
};

const ZH: Dict = {
  demo: {
    mode: "demo mode",
    note: "此处的店铺、库存与顾客数据均为虚构。",
    reset: "重置演示",
    resetting: "重置中…",
    done: "数据已重置",
    resetTitle: "重新生成种子数据，把库存时间锚定到当前时刻。",
    checking: "正在确认代理…",
  },
  nav: {
    find: "搜索",
    gift: "送礼",
    app: "应用",
    merchantLogin: "商家登录",
    consumerView: "顾客视图",
    myReservations: "我的预留",
    merchantConsole: "商家控制台",
    language: "语言",
  },
  home: {
    ribbon: "圣水 · 纛岛 · 首尔林",
    titleTop: "五分钟路程内",
    titleBottom: "真正还在的货",
    sub: "搜索的那一刻，各家店铺的代理会直接确认自家库存并作答，然后当场替你留货。搜索的终点是预留，而不是一个链接。",
    stepsLabel: "怎么用",
    steps: [
      {
        title: "一句话说清楚",
        detail: "“今晚面试要一件白衬衫”会被拆成颜色、尺码、预算、距离和取货时间。",
      },
      {
        title: "当场就去问",
        detail: "不靠猜。店铺代理在您查看的那一刻查询自家 POS，屏幕上显示的就是那个答复。",
      },
      {
        title: "出门前先留住",
        detail: "店铺代理当场重新核对库存并确认预留。不用白跑一趟。",
      },
    ],
    honestBadge: "实时确认",
    honestTitle: "我们不猜，\n我们直接问",
    honestBody:
      "结果出现的那一刻，每家店铺的代理都会查询自己的 POS 并作答。屏幕上的数量是几秒前收到的答复，而不是用旧文件算出来的分数。无法作答的店铺，我们如实告知。",
    tiers: [
      { label: "已确认有货", note: "刚刚查询了门店 POS" },
      { label: "需店主确认", note: "连接不稳定，暂时无法即时确认" },
      { label: "无法实时确认", note: "该店铺没有实时连接" },
    ],
    tierStates: ["刚刚", "等待", "无法"],
    storesLabel: "已连接的附近店铺",
    realtime: "实时同步",
    manual: "人工确认",
    walk: (minutes) => `步行 ${minutes} 分钟`,
    giftTitle: "不知道对方喜好时",
    giftBody: "只向对方的代理询问这次送礼所需的信息。未经同意，任何信息都不会传递。",
    giftCta: "挑选礼物",
    merchantTitle: "您是店主吗",
    merchantBody:
      "同一个代理同时看管库存、补货和顾客咨询，并附上依据提出补货建议。",
    merchantCta: "打开商家控制台",
    mockNote:
      "此原型中的店铺、商品、库存和顾客数据均为虚构，支付与供应商下单为模拟。库存查询是真实的：每次都会读取门店系统，并原样返回数量与查询时间。",
  },
  app: {
    ribbon: "5BUN MOBILE",
    titleTop: "口袋里的",
    titleBottom: "街区库存",
    sub: "下面这个框里就是真实运行的应用。可以直接搜索并预留。",
    liveLabel: "全屏使用",
    liveBody:
      "外面的手机框只是为了展示窄屏下的样子。想全屏使用请点下面的按钮，或直接用手机打开网站。",
    ctaSearch: "现在就搜",
    ctaGift: "挑选礼物",
    closingTitle: "不白跑，就在今天",
    closingBody: "少一次打电话问有没有货，也少一次跑过去却空手而归。5BUN 替你先确认。",
    badgeStores: "iOS · Android 筹备中",
    badgeWeb: "网页版即刻可用",
    mockNote: "画面中的店铺、库存与价格为演示数据；数量与确认时间是查询当下真实读取的值。",
  },
  reservations: {
    title: "我的预留",
    sub: "在这里查看已留住的商品和取货码。",
    emptyTitle: "还没有预留",
    emptyDetail: "用一句话告诉我们需要什么，我们会确认附近店铺的库存并替你留住。",
    emptyCta: "去搜索",
    live: "进行中",
    past: "历史记录",
    until: (clock) => `${clock} 前`,
    mockNote: "这是本次演示会话的预留列表。点击演示重置会全部清空。",
  },
};

const DICTS: Record<Locale, Dict> = { ko: KO, en: EN, zh: ZH };

export function dict(locale: Locale): Dict {
  return DICTS[locale] ?? KO;
}
