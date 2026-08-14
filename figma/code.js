/**
 * 5BUN — App UI, built as a real Figma file.
 *
 * Run this once and it lays down the whole design: paint styles and text styles from
 * the same tokens `globals.css` uses, a small component kit, and seven screens drawn
 * with auto-layout so they stay editable rather than arriving as flat pictures.
 *
 * The numbers on the screens are the demo store's real ones (베이직 성수 플래그십,
 * 여성 옥스퍼드 셔츠, 38,000원, 3 on the shelf), so a Figma frame and the running app
 * can be put side by side without one of them lying.
 *
 * Set LOCALE below to "ko" | "en" | "zh" before running to build the file in that
 * language — the same three the product ships.
 */

const LOCALE = "ko";

/* ─────────────────────────────── tokens ─────────────────────────────── */

const C = {
  cream: "#fdf4ea",
  creamDeep: "#f9e9d6",
  blush: "#fbe4ef",
  blushDeep: "#f7d3e5",
  surface: "#fffcf8",
  surfaceTint: "#fff6fa",
  ink: "#4c1533",
  inkSoft: "#8c3a63",
  muted: "#b5799a",
  magenta: "#de2a83",
  magentaDeep: "#b81d6b",
  magentaBright: "#f453a1",
  olive: "#8fa02b",
  oliveDeep: "#6f8b1e",
  amber: "#e08a16",
  amberDeep: "#c2740a",
  rose: "#e14a63",
  roseDeep: "#cc2f4a",
  white: "#ffffff",
};

/** Hairlines are magenta at low alpha, exactly as `--color-line` mixes them. */
const LINE = { hex: C.magenta, alpha: 0.24 };
const LINE_SOFT = { hex: C.magenta, alpha: 0.12 };

const STYLE_SWATCHES = [
  ["ground/cream", C.cream, "page ground"],
  ["ground/cream deep", C.creamDeep, "banded ground"],
  ["ground/blush", C.blush, "tinted panel"],
  ["ground/surface", C.surface, "card"],
  ["ground/surface tint", C.surfaceTint, "nested card"],
  ["ink/ink", C.ink, "body copy"],
  ["ink/soft", C.inkSoft, "secondary copy"],
  ["ink/muted", C.muted, "captions, hairline labels"],
  ["brand/magenta", C.magenta, "primary action"],
  ["brand/magenta deep", C.magentaDeep, "pressed, headings"],
  ["brand/magenta bright", C.magentaBright, "accents"],
  ["brand/olive", C.olive, "confirmed stock"],
  ["brand/olive deep", C.oliveDeep, "confirmed stock, text"],
  ["state/high", C.oliveDeep, "verified"],
  ["state/medium", C.amberDeep, "merchant pending"],
  ["state/low", C.roseDeep, "unverified, blocked"],
];

/* ────────────────────────────── plumbing ────────────────────────────── */

function rgb(hex) {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.slice(0, 2), 16) / 255,
    g: parseInt(h.slice(2, 4), 16) / 255,
    b: parseInt(h.slice(4, 6), 16) / 255,
  };
}

function solid(hex, opacity) {
  const paint = { type: "SOLID", color: rgb(hex) };
  if (typeof opacity === "number") paint.opacity = opacity;
  return paint;
}

/**
 * Pretendard and Quicksand are self-hosted by the web app and will not be in most
 * Figma accounts. Try the real thing, then the closest Google-hosted stand-ins, then
 * Inter — and remember which weights the winner actually has, so a missing "Medium"
 * degrades to "Regular" instead of throwing halfway through the build.
 */
const FONT_CANDIDATES = ["Pretendard", "Pretendard Variable", "Noto Sans KR", "Inter"];
const WANTED_STYLES = ["Regular", "Medium", "SemiBold", "Bold"];

let FONT_FAMILY = "Inter";
let AVAILABLE = { Regular: true };

async function resolveFonts() {
  for (const family of FONT_CANDIDATES) {
    try {
      await figma.loadFontAsync({ family, style: "Regular" });
    } catch {
      continue;
    }
    FONT_FAMILY = family;
    AVAILABLE = { Regular: true };
    for (const style of WANTED_STYLES) {
      if (style === "Regular") continue;
      try {
        await figma.loadFontAsync({ family, style });
        AVAILABLE[style] = true;
      } catch {
        AVAILABLE[style] = false;
      }
    }
    return;
  }
  await figma.loadFontAsync({ family: "Inter", style: "Regular" });
  await figma.loadFontAsync({ family: "Inter", style: "Bold" });
  FONT_FAMILY = "Inter";
  AVAILABLE = { Regular: true, Bold: true };
}

/** Nearest weight the resolved family actually ships. */
function font(style) {
  const order = ["Bold", "SemiBold", "Medium", "Regular"];
  const from = order.indexOf(style);
  for (let i = from < 0 ? order.length - 1 : from; i < order.length; i += 1) {
    if (AVAILABLE[order[i]]) return { family: FONT_FAMILY, style: order[i] };
  }
  return { family: FONT_FAMILY, style: "Regular" };
}

/* ───────────────────────────── node builders ────────────────────────── */

function frame(name, opts) {
  const o = opts || {};
  const node = figma.createFrame();
  node.name = name;
  node.clipsContent = o.clip !== false;

  if (o.direction) {
    node.layoutMode = o.direction === "row" ? "HORIZONTAL" : "VERTICAL";
    node.primaryAxisSizingMode = "AUTO";
    node.counterAxisSizingMode = "AUTO";
    node.itemSpacing = o.gap || 0;
    const p = o.padding || [0, 0, 0, 0];
    node.paddingTop = p[0];
    node.paddingRight = p[1];
    node.paddingBottom = p[2];
    node.paddingLeft = p[3];
    if (o.align) node.counterAxisAlignItems = o.align;
    if (o.justify) node.primaryAxisAlignItems = o.justify;
    if (o.wrap) node.layoutWrap = "WRAP";
  }

  node.fills = o.fill ? [solid(o.fill, o.fillOpacity)] : [];
  if (o.stroke) {
    node.strokes = [solid(o.stroke.hex || o.stroke, o.stroke.alpha)];
    node.strokeWeight = o.strokeWeight || 1;
    node.strokeAlign = "INSIDE";
  }
  if (typeof o.radius === "number") node.cornerRadius = o.radius;
  if (o.width && o.height) node.resize(o.width, o.height);
  return node;
}

/**
 * Append first, then size: `layoutSizingHorizontal` is only meaningful once the node
 * has an auto-layout parent, and text that should wrap needs FILL before HEIGHT.
 */
function addText(parent, characters, opts) {
  const o = opts || {};
  const node = figma.createText();
  node.fontName = font(o.weight || "Regular");
  node.fontSize = o.size || 13;
  node.lineHeight = { unit: "PERCENT", value: o.leading || 145 };
  node.characters = characters;
  node.fills = [solid(o.color || C.ink, o.opacity)];
  if (o.align) node.textAlignHorizontal = o.align;
  if (typeof o.tracking === "number") {
    node.letterSpacing = { unit: "PIXELS", value: o.tracking };
  }
  parent.appendChild(node);
  if (o.fill) {
    node.layoutSizingHorizontal = "FILL";
    node.textAutoResize = "HEIGHT";
  } else {
    node.textAutoResize = "WIDTH_AND_HEIGHT";
  }
  return node;
}

function divider(parent, hex) {
  const rule = figma.createRectangle();
  rule.name = "rule";
  rule.resize(100, 1);
  rule.fills = [solid((hex && hex.hex) || C.magenta, hex ? hex.alpha : 0.12)];
  parent.appendChild(rule);
  rule.layoutSizingHorizontal = "FILL";
  return rule;
}

/* ───────────────────────────── component kit ────────────────────────── */

function chip(label, opts) {
  const o = opts || {};
  const node = frame("Chip", {
    direction: "row",
    gap: 5,
    padding: [4, 9, 4, 9],
    radius: 999,
    align: "CENTER",
    fill: o.fill || C.surface,
    fillOpacity: o.fillOpacity,
    stroke: o.stroke || LINE_SOFT,
  });
  if (o.dot) {
    const dot = figma.createEllipse();
    dot.name = "dot";
    dot.resize(5, 5);
    dot.fills = [solid(o.dot)];
    node.appendChild(dot);
  }
  addText(node, label, { size: 10.5, weight: "Medium", color: o.color || C.inkSoft });
  return node;
}

function button(label, opts) {
  const o = opts || {};
  const primary = o.variant !== "secondary";
  const node = frame("Button", {
    direction: "row",
    gap: 6,
    padding: [11, 18, 11, 18],
    radius: 999,
    align: "CENTER",
    justify: "CENTER",
    fill: primary ? C.magenta : C.surface,
    stroke: primary ? null : LINE,
  });
  addText(node, label, {
    size: 13,
    weight: "SemiBold",
    color: primary ? C.white : C.magentaDeep,
  });
  return node;
}

/**
 * The one card the whole product turns on: a live answer from the shop, or an
 * estimate that says out loud that it is one.
 */
function verificationBadge(state) {
  const dict = {
    ko: {
      verified: ["재고 확인됨", "방금 매장 POS 조회 · 1ms", "구매 가능 3개"],
      pending: ["점주 확인 요청됨", "실시간 연동 불안정 · 12분 전 확인", "추정 78%"],
      unverified: ["실시간 확인 불가", "마지막 기록 3시간 전", "추정 61%"],
    },
    en: {
      verified: ["Confirmed in stock", "read from the till just now · 1ms", "3 available"],
      pending: ["Owner asked to confirm", "live feed unstable · checked 12 min ago", "estimate 78%"],
      unverified: ["Cannot be checked live", "last recorded 3h ago", "estimate 61%"],
    },
    zh: {
      verified: ["已确认有货", "刚刚查询门店 POS · 1ms", "可购 3 件"],
      pending: ["已请店主确认", "实时连接不稳定 · 12 分钟前确认", "估算 78%"],
      unverified: ["无法实时查询", "最后记录于 3 小时前", "估算 61%"],
    },
  }[LOCALE];

  const tone = {
    verified: { accent: C.oliveDeep, fill: C.olive },
    pending: { accent: C.amberDeep, fill: C.amber },
    unverified: { accent: C.roseDeep, fill: C.rose },
  }[state];

  const node = frame("Verification badge", {
    direction: "vertical",
    gap: 3,
    padding: [10, 12, 10, 12],
    radius: 12,
    fill: tone.fill,
    fillOpacity: 0.1,
    stroke: { hex: tone.fill, alpha: 0.4 },
  });

  const head = frame("head", { direction: "row", gap: 6, align: "CENTER" });
  const dot = figma.createEllipse();
  dot.resize(6, 6);
  dot.fills = [solid(tone.accent)];
  head.appendChild(dot);
  addText(head, dict[state][0], { size: 12.5, weight: "Bold", color: tone.accent });
  node.appendChild(head);

  addText(node, dict[state][1], { size: 10.5, color: C.muted });
  addText(node, dict[state][2], { size: 11.5, weight: "SemiBold", color: C.ink });
  return node;
}

function offerCard(data) {
  const card = frame("Offer card", {
    direction: "vertical",
    gap: 10,
    padding: [14, 14, 14, 14],
    radius: 20,
    fill: C.surface,
    stroke: LINE,
    width: 342,
  });
  card.counterAxisSizingMode = "FIXED";

  const head = frame("head", { direction: "row", gap: 8, align: "CENTER" });
  const rank = frame("rank", {
    radius: 999,
    fill: C.magenta,
    width: 20,
    height: 20,
    justify: "CENTER",
    align: "CENTER",
    direction: "row",
  });
  addText(rank, String(data.rank), { size: 11, weight: "Bold", color: C.white });
  head.appendChild(rank);
  addText(head, data.product, { size: 14, weight: "Bold", color: C.ink });
  card.appendChild(head);
  head.layoutSizingHorizontal = "FILL";

  addText(card, data.meta, { size: 10.5, color: C.muted, fill: true });
  addText(card, data.price, { size: 24, weight: "Bold", color: C.magentaDeep });

  const badge = verificationBadge(data.state);
  card.appendChild(badge);
  badge.layoutSizingHorizontal = "FILL";

  const store = frame("store", { direction: "vertical", gap: 2 });
  card.appendChild(store);
  store.layoutSizingHorizontal = "FILL";
  addText(store, data.store, { size: 12, weight: "SemiBold", color: C.ink, fill: true });
  addText(store, data.walk, { size: 10.5, color: C.muted, fill: true });

  const chips = frame("chips", { direction: "row", gap: 5, wrap: true });
  card.appendChild(chips);
  chips.layoutSizingHorizontal = "FILL";
  for (const label of data.chips) chips.appendChild(chip(label));

  const cta = button(data.cta);
  card.appendChild(cta);
  cta.layoutSizingHorizontal = "FILL";
  return card;
}

/* ───────────────────────────── screen chrome ────────────────────────── */

function phone(name) {
  const node = frame(name, {
    direction: "vertical",
    gap: 0,
    fill: C.cream,
    width: 390,
    height: 844,
  });
  node.primaryAxisSizingMode = "FIXED";
  node.counterAxisSizingMode = "FIXED";
  return node;
}

function appBar(parent) {
  const bar = frame("App bar", {
    direction: "row",
    gap: 10,
    padding: [14, 16, 14, 16],
    align: "CENTER",
    justify: "SPACE_BETWEEN",
    fill: C.cream,
  });
  parent.appendChild(bar);
  bar.layoutSizingHorizontal = "FILL";

  addText(bar, "5BUN", { size: 15, weight: "Bold", color: C.magentaDeep, tracking: 0.4 });

  const toggle = frame("Locale toggle", {
    direction: "row",
    gap: 2,
    padding: [3, 4, 3, 4],
    radius: 999,
    fill: C.surface,
    stroke: LINE_SOFT,
    align: "CENTER",
  });
  const locales = ["KO", "EN", "中"];
  for (const code of locales) {
    const active =
      (LOCALE === "ko" && code === "KO") ||
      (LOCALE === "en" && code === "EN") ||
      (LOCALE === "zh" && code === "中");
    const pill = frame("locale", {
      direction: "row",
      padding: [4, 9, 4, 9],
      radius: 999,
      fill: active ? C.magenta : null,
      align: "CENTER",
      justify: "CENTER",
    });
    addText(pill, code, {
      size: 11,
      weight: active ? "Bold" : "Medium",
      color: active ? C.white : C.muted,
    });
    toggle.appendChild(pill);
  }
  bar.appendChild(toggle);
  return bar;
}

function demoRibbon(parent) {
  const t = {
    ko: "DEMO MODE · 모든 상점·재고·고객 데이터는 가상입니다",
    en: "DEMO MODE · every shop, stock level and customer here is fictional",
    zh: "DEMO MODE · 所有店铺、库存与顾客数据均为虚构",
  }[LOCALE];
  const bar = frame("Demo ribbon", {
    direction: "row",
    padding: [7, 16, 7, 16],
    fill: C.blush,
    align: "CENTER",
  });
  parent.appendChild(bar);
  bar.layoutSizingHorizontal = "FILL";
  addText(bar, t, { size: 9.5, weight: "Medium", color: C.magentaDeep, fill: true });
  return bar;
}

function body(parent, gap) {
  const node = frame("Body", {
    direction: "vertical",
    gap: gap || 14,
    padding: [18, 16, 24, 16],
    fill: C.cream,
  });
  parent.appendChild(node);
  node.layoutSizingHorizontal = "FILL";
  node.layoutSizingVertical = "FILL";
  return node;
}

/* ─────────────────────────────── screen 1 ───────────────────────────── */

/** The neighbourhood map, drawn the way the app draws it: schematic, labelled as such. */
function storeMap(parent) {
  const map = frame("Store map", {
    radius: 20,
    fill: C.creamDeep,
    stroke: LINE,
    width: 342,
    height: 210,
  });
  parent.appendChild(map);
  map.layoutSizingHorizontal = "FILL";

  const streets = [
    "M 20 150 L 330 96",
    "M 12 62 L 318 84",
    "M 96 12 L 132 200",
    "M 228 8 L 208 200",
  ];
  for (const data of streets) {
    const line = figma.createVector();
    line.name = "street";
    line.vectorPaths = [{ windingRule: "NONE", data }];
    line.strokes = [solid(C.magenta, 0.16)];
    line.strokeWeight = 6;
    line.strokeCap = "ROUND";
    line.fills = [];
    map.appendChild(line);
  }

  const pins = [
    { x: 108, y: 74, live: true, label: "베이직 성수" },
    { x: 216, y: 118, live: true, label: "성수 편집숍" },
    { x: 268, y: 58, live: false, label: "서울숲 리빙" },
    { x: 148, y: 156, live: false, label: "뚝섬 문구" },
  ];
  for (const pin of pins) {
    const dot = figma.createEllipse();
    dot.name = pin.label;
    dot.resize(14, 14);
    dot.x = pin.x;
    dot.y = pin.y;
    dot.fills = [solid(pin.live ? C.olive : C.muted)];
    dot.strokes = [solid(C.surface)];
    dot.strokeWeight = 2.5;
    map.appendChild(dot);

    const tag = figma.createText();
    tag.fontName = font("Medium");
    tag.fontSize = 9.5;
    tag.characters = pin.label;
    tag.fills = [solid(pin.live ? C.oliveDeep : C.muted)];
    map.appendChild(tag);
    tag.x = pin.x + 18;
    tag.y = pin.y;
  }

  // "you are here", and the walking rings the app draws at 5/10/15 minutes
  for (const r of [46, 78]) {
    const ring = figma.createEllipse();
    ring.name = "walking ring";
    ring.resize(r * 2, r * 2);
    ring.x = 171 - r;
    ring.y = 105 - r;
    ring.fills = [];
    ring.strokes = [solid(C.magenta, 0.22)];
    ring.strokeWeight = 1;
    ring.dashPattern = [4, 4];
    map.appendChild(ring);
  }
  const me = figma.createEllipse();
  me.resize(10, 10);
  me.x = 166;
  me.y = 100;
  me.fills = [solid(C.magenta)];
  me.strokes = [solid(C.surface)];
  me.strokeWeight = 2.5;
  map.appendChild(me);

  const note = chip(
    { ko: "지도는 개략도입니다", en: "schematic, not surveyed", zh: "示意图，非实测" }[LOCALE],
    { fill: C.surface },
  );
  map.appendChild(note);
  note.x = 12;
  note.y = 176;
  return map;
}

function screenHome() {
  const t = {
    ko: {
      eyebrow: "성수 · 뚝섬 · 서울숲",
      title: "지금 5분 거리에\n진짜 있는 것만",
      sub: "찾는 순간 상점 에이전트가 매장 재고를 직접 확인하고, 그 자리에서 픽업 예약까지 끝냅니다.",
      input: "예) 오늘 저녁 면접인데 흰 셔츠가 필요해. 성수 근처, 남성 M, 5만원 이하",
      cta: "찾아줘",
      examplesLabel: "이렇게 말해보세요",
      examples: [
        ["여행 마지막 날", "성수에서 가볍게 들고 갈 선물 하나"],
        ["오늘 저녁 면접", "흰 셔츠 M 사이즈, 5만원 이하"],
        ["지금 바로", "검정 슬랙스 M 살 수 있는 곳"],
      ],
      live: "지금 실시간 확인 가능한 매장 2곳",
    },
    en: {
      eyebrow: "Seongsu · Ttukseom · Seoul Forest",
      title: "Only what is\nreally there now",
      sub: "The moment you ask, each shop's agent reads its own stock and the pickup is booked on the spot.",
      input: "e.g. Interview tonight, I need a white shirt. Near Seongsu, men's M, under ₩50,000",
      cta: "Find it",
      examplesLabel: "try saying",
      examples: [
        ["Last day here", "A small gift from Seongsu I can carry on"],
        ["Interview tonight", "White shirt, size M, under ₩50,000"],
        ["Right now", "Black slacks in M I can buy today"],
      ],
      live: "2 shops can be checked live right now",
    },
    zh: {
      eyebrow: "圣水 · 纛岛 · 首尔林",
      title: "只显示此刻\n真正有货的",
      sub: "你一开口，店铺代理就会实时查询自家库存，并当场完成取货预留。",
      input: "例：今晚有面试，需要白衬衫。圣水附近，男款 M，5 万韩元以内",
      cta: "帮我找",
      examplesLabel: "可以这样说",
      examples: [
        ["旅行最后一天", "在圣水买一份好带走的礼物"],
        ["今晚面试", "白衬衫 M 码，5 万韩元以内"],
        ["现在就要", "能马上买到的黑色西裤 M"],
      ],
      live: "现在有 2 家店可实时查询",
    },
  }[LOCALE];

  const screen = phone("01 · Home");
  appBar(screen);
  demoRibbon(screen);
  const b = body(screen, 14);

  storeMap(b);

  const live = chip(t.live, { dot: C.oliveDeep, fill: C.olive, fillOpacity: 0.1, color: C.oliveDeep });
  b.appendChild(live);

  addText(b, t.eyebrow, { size: 10.5, weight: "SemiBold", color: C.muted, tracking: 1.6, fill: true });
  addText(b, t.title, { size: 27, weight: "Bold", color: C.magentaDeep, leading: 125, fill: true });
  addText(b, t.sub, { size: 12.5, color: C.inkSoft, fill: true });

  const composer = frame("Composer", {
    direction: "row",
    gap: 10,
    padding: [10, 10, 10, 14],
    radius: 26,
    fill: C.surface,
    stroke: LINE,
    align: "CENTER",
  });
  b.appendChild(composer);
  composer.layoutSizingHorizontal = "FILL";
  const placeholder = addText(composer, t.input, { size: 12, color: C.muted });
  placeholder.layoutSizingHorizontal = "FILL";
  placeholder.textAutoResize = "HEIGHT";
  composer.appendChild(button(t.cta));

  addText(b, t.examplesLabel.toUpperCase(), {
    size: 9.5,
    weight: "SemiBold",
    color: C.muted,
    tracking: 1.4,
    align: "CENTER",
    fill: true,
  });

  for (const [tag, line] of t.examples) {
    const card = frame("Example", {
      direction: "vertical",
      gap: 2,
      padding: [10, 13, 10, 13],
      radius: 16,
      fill: C.surface,
      stroke: LINE_SOFT,
    });
    b.appendChild(card);
    card.layoutSizingHorizontal = "FILL";
    addText(card, tag, { size: 12, weight: "Bold", color: C.magentaDeep, fill: true });
    addText(card, line, { size: 11, color: C.inkSoft, fill: true });
  }
  return screen;
}

/* ─────────────────────────────── screen 2 ───────────────────────────── */

function screenResults() {
  const t = {
    ko: {
      you: "오늘 저녁 면접인데 흰 셔츠가 필요해. 성수 근처, 남성 M, 5만원 이하",
      summary:
        "성수 근처 3곳에서 조건에 맞는 흰 셔츠를 찾았어요. 가장 가까운 곳은 베이직 성수 플래그십(도보 7분)이고, 상점 에이전트가 방금 답해 실물 3개가 남아 있어요.",
      warn: "1곳은 지금 실시간 확인이 되지 않아, 마지막으로 받은 숫자를 그대로 보여 주고 있습니다.",
      intentLabel: "구조화된 검색 조건",
      fields: [["카테고리", "셔츠"], ["색상", "화이트"], ["사이즈", "M"], ["최대가격", "50,000원"]],
      resultsTitle: "지금 살 수 있는 3곳",
      card1: {
        rank: 1,
        product: "여성 옥스퍼드 셔츠",
        meta: "BASIC EDIT · 화이트 · M",
        price: "38,000원",
        store: "베이직 성수 플래그십",
        walk: "도보 7분 · 500m · 서울 성동구 성수이로 118",
        chips: ["화이트", "M", "5만원 이하", "도보 7분"],
        cta: "이 매장에 예약",
        state: "verified",
      },
      card2: {
        rank: 2,
        product: "코튼 옥스퍼드 셔츠",
        meta: "BASIC EDIT · 화이트 · M",
        price: "39,000원",
        store: "성수 편집숍",
        walk: "도보 9분 · 700m",
        chips: ["화이트", "M", "5만원 이하", "도보 9분"],
        cta: "이 매장에 예약",
        state: "pending",
      },
    },
    en: {
      you: "Interview tonight, I need a white shirt. Near Seongsu, men's M, under ₩50,000",
      summary:
        "I found 3 places near Seongsu that fit. The closest is 베이직 성수 플래그십, a 7-minute walk, and its stock agent answered just now: 3 on the shelf.",
      warn: "1 of these shops could not be checked live just now, so its numbers are the last thing we were told.",
      intentLabel: "STRUCTURED SEARCH CONSTRAINTS",
      fields: [["Category", "Shirt"], ["Colour", "White"], ["Size", "M"], ["Max price", "₩50,000"]],
      resultsTitle: "3 places you can buy from now",
      card1: {
        rank: 1,
        product: "여성 옥스퍼드 셔츠",
        meta: "BASIC EDIT · White · M",
        price: "₩38,000",
        store: "베이직 성수 플래그십",
        walk: "7 min walk · 500m · Seongsu-i-ro 118",
        chips: ["White", "M", "Under ₩50,000", "7 min walk"],
        cta: "Reserve at this store",
        state: "verified",
      },
      card2: {
        rank: 2,
        product: "코튼 옥스퍼드 셔츠",
        meta: "BASIC EDIT · White · M",
        price: "₩39,000",
        store: "성수 편집숍",
        walk: "9 min walk · 700m",
        chips: ["White", "M", "Under ₩50,000", "9 min walk"],
        cta: "Reserve at this store",
        state: "pending",
      },
    },
    zh: {
      you: "今晚有面试，需要白衬衫。圣水附近，男款 M，5 万韩元以内",
      summary:
        "在圣水附近找到 3 家符合条件的店。最近的是 베이직 성수 플래그십，步行 7 分钟，店铺代理刚刚回复，货架上还有 3 件。",
      warn: "其中 1 家店铺此刻无法实时查询，显示的是上次收到的数字。",
      intentLabel: "结构化搜索条件",
      fields: [["品类", "衬衫"], ["颜色", "白色"], ["尺码", "M"], ["最高价", "₩50,000"]],
      resultsTitle: "现在可以买到的 3 家店",
      card1: {
        rank: 1,
        product: "여성 옥스퍼드 셔츠",
        meta: "BASIC EDIT · 白色 · M",
        price: "₩38,000",
        store: "베이직 성수 플래그십",
        walk: "步行 7 分钟 · 500m",
        chips: ["白色", "M", "₩50,000 以内", "步行 7 分钟"],
        cta: "在这家店预留",
        state: "verified",
      },
      card2: {
        rank: 2,
        product: "코튼 옥스퍼드 셔츠",
        meta: "BASIC EDIT · 白色 · M",
        price: "₩39,000",
        store: "성수 편집숍",
        walk: "步行 9 分钟 · 700m",
        chips: ["白色", "M", "₩50,000 以内", "步行 9 分钟"],
        cta: "在这家店预留",
        state: "pending",
      },
    },
  }[LOCALE];

  const screen = phone("02 · Search results");
  appBar(screen);
  const b = body(screen, 12);

  const bubble = frame("You", {
    direction: "row",
    padding: [9, 13, 9, 13],
    radius: 16,
    fill: C.blush,
    stroke: { hex: C.magenta, alpha: 0.3 },
  });
  b.appendChild(bubble);
  bubble.layoutSizingHorizontal = "FILL";
  addText(bubble, t.you, { size: 12, color: C.ink, fill: true });

  const reply = frame("Agent reply", { direction: "row", gap: 8 });
  b.appendChild(reply);
  reply.layoutSizingHorizontal = "FILL";
  const avatar = frame("avatar", {
    radius: 8,
    fill: C.magenta,
    width: 22,
    height: 22,
    direction: "row",
    justify: "CENTER",
    align: "CENTER",
  });
  addText(avatar, "5", { size: 11, weight: "Bold", color: C.white });
  reply.appendChild(avatar);
  const replyBody = frame("copy", { direction: "vertical", gap: 8 });
  reply.appendChild(replyBody);
  replyBody.layoutSizingHorizontal = "FILL";
  addText(replyBody, t.summary, { size: 12.5, color: C.ink, fill: true });

  const warn = frame("Honesty note", {
    direction: "row",
    padding: [9, 11, 9, 11],
    radius: 12,
    fill: C.amber,
    fillOpacity: 0.12,
    stroke: { hex: C.amber, alpha: 0.35 },
  });
  replyBody.appendChild(warn);
  warn.layoutSizingHorizontal = "FILL";
  addText(warn, t.warn, { size: 11, color: C.amberDeep, fill: true });

  const intent = frame("Structured intent", {
    direction: "vertical",
    gap: 8,
    padding: [12, 12, 12, 12],
    radius: 16,
    fill: C.surfaceTint,
    stroke: LINE_SOFT,
  });
  replyBody.appendChild(intent);
  intent.layoutSizingHorizontal = "FILL";
  addText(intent, t.intentLabel.toUpperCase(), {
    size: 9,
    weight: "SemiBold",
    color: C.muted,
    tracking: 1.2,
    fill: true,
  });
  const grid = frame("fields", { direction: "row", gap: 8, wrap: true });
  intent.appendChild(grid);
  grid.layoutSizingHorizontal = "FILL";
  for (const [label, value] of t.fields) {
    const cell = frame("field", {
      direction: "vertical",
      gap: 1,
      padding: [8, 10, 8, 10],
      radius: 10,
      fill: C.surface,
      stroke: LINE_SOFT,
      width: 146,
    });
    cell.counterAxisSizingMode = "FIXED";
    addText(cell, label.toUpperCase(), { size: 8.5, weight: "Medium", color: C.muted, tracking: 0.8 });
    addText(cell, value, { size: 13, weight: "SemiBold", color: C.ink });
    grid.appendChild(cell);
  }

  addText(b, t.resultsTitle, { size: 17, weight: "Bold", color: C.magentaDeep, fill: true });
  const c1 = offerCard(t.card1);
  b.appendChild(c1);
  c1.layoutSizingHorizontal = "FILL";
  const c2 = offerCard(t.card2);
  b.appendChild(c2);
  c2.layoutSizingHorizontal = "FILL";
  return screen;
}

/* ─────────────────────────────── screen 3 ───────────────────────────── */

function screenExchange() {
  const t = {
    ko: {
      title: "에이전트 간 통신",
      sub: "베이직 성수 플래그십 · 여성 옥스퍼드 셔츠 2개",
      turns: [
        ["소비자 에이전트", "AVAILABILITY_INQUIRY", "여성 옥스퍼드 셔츠 M 2개, 오늘 20:00까지 픽업 가능한가요?"],
        ["상점 에이전트", "AVAILABILITY_RESPONSE", "POS를 지금 읽었습니다. 실물 3개, 예약 0개 — 2개 확보 가능합니다."],
        ["소비자 에이전트", "HOLD_REQUEST", "2개를 20:00까지 예약 요청합니다. (idempotency_key 첨부)"],
        ["상점 에이전트", "HOLD_CONFIRMED", "확정했습니다. 픽업 코드 7K2M, 20:00까지 보관합니다."],
      ],
      resultTitle: "예약 확정",
      code: "7K2M",
      note: "재고 3개 중 2개가 확보되어 가용 수량은 1개가 되었습니다.",
    },
    en: {
      title: "Agent-to-agent exchange",
      sub: "베이직 성수 플래그십 · 2 × 여성 옥스퍼드 셔츠",
      turns: [
        ["Consumer agent", "AVAILABILITY_INQUIRY", "2 × white oxford shirt, size M — can they be picked up by 20:00 today?"],
        ["Shop agent", "AVAILABILITY_RESPONSE", "Read the till just now. 3 on the shelf, 0 held — 2 can be reserved."],
        ["Consumer agent", "HOLD_REQUEST", "Reserving 2 until 20:00. (idempotency_key attached)"],
        ["Shop agent", "HOLD_CONFIRMED", "Confirmed. Pickup code 7K2M, held until 20:00."],
      ],
      resultTitle: "Hold confirmed",
      code: "7K2M",
      note: "2 of the 3 on the shelf are now held, leaving 1 available.",
    },
    zh: {
      title: "代理间通信",
      sub: "베이직 성수 플래그십 · 여성 옥스퍼드 셔츠 2 件",
      turns: [
        ["消费者代理", "AVAILABILITY_INQUIRY", "白色牛津衬衫 M 码 2 件，今天 20:00 前可以取货吗？"],
        ["店铺代理", "AVAILABILITY_RESPONSE", "刚刚读取了 POS。实物 3 件，已预留 0 件 —— 可预留 2 件。"],
        ["消费者代理", "HOLD_REQUEST", "申请预留 2 件至 20:00。（附 idempotency_key）"],
        ["店铺代理", "HOLD_CONFIRMED", "已确认。取货码 7K2M，保留至 20:00。"],
      ],
      resultTitle: "预留已确认",
      code: "7K2M",
      note: "3 件中已预留 2 件，可售数量变为 1 件。",
    },
  }[LOCALE];

  const screen = phone("03 · Agent ↔ Shop agent");
  appBar(screen);
  const b = body(screen, 12);

  addText(b, t.title, { size: 17, weight: "Bold", color: C.magentaDeep, fill: true });
  addText(b, t.sub, { size: 11, color: C.muted, fill: true });

  t.turns.forEach(function (turn, i) {
    const consumer = i % 2 === 0;
    const row = frame("Turn " + (i + 1), {
      direction: "vertical",
      gap: 5,
      padding: [11, 12, 11, 12],
      radius: 14,
      fill: consumer ? C.surface : C.surfaceTint,
      stroke: consumer ? LINE_SOFT : { hex: C.magenta, alpha: 0.22 },
    });
    b.appendChild(row);
    row.layoutSizingHorizontal = "FILL";

    const head = frame("head", { direction: "row", gap: 6, align: "CENTER" });
    row.appendChild(head);
    head.layoutSizingHorizontal = "FILL";
    addText(head, turn[0], {
      size: 11,
      weight: "Bold",
      color: consumer ? C.magentaDeep : C.oliveDeep,
    });
    head.appendChild(
      chip(turn[1], { fill: consumer ? C.magenta : C.olive, fillOpacity: 0.1, color: C.inkSoft }),
    );
    addText(row, turn[2], { size: 12, color: C.ink, fill: true });
  });

  const result = frame("Hold confirmed", {
    direction: "vertical",
    gap: 8,
    padding: [16, 16, 16, 16],
    radius: 20,
    fill: C.olive,
    fillOpacity: 0.12,
    stroke: { hex: C.olive, alpha: 0.45 },
    align: "CENTER",
  });
  b.appendChild(result);
  result.layoutSizingHorizontal = "FILL";
  addText(result, t.resultTitle, { size: 13, weight: "Bold", color: C.oliveDeep });
  addText(result, t.code, { size: 40, weight: "Bold", color: C.magentaDeep, tracking: 6 });
  addText(result, t.note, { size: 11, color: C.inkSoft, align: "CENTER", fill: true });
  return screen;
}

/* ─────────────────────────────── screen 4 ───────────────────────────── */

function screenReservation() {
  const t = {
    ko: {
      status: "예약 확정",
      until: "마감 오후 8:00 · 도보 7분",
      product: "여성 옥스퍼드 셔츠 · 화이트 · M",
      left: "남은 시간",
      time: "1시간 12분",
      refresh: "30초마다 갱신",
      codeLabel: "픽업 코드",
      code: "7K2M",
      codeNote: "카운터에서 이 코드를 보여주세요.",
      storeTitle: "픽업 매장",
      store: "베이직 성수 플래그십",
      rows: [["주소", "서울 성동구 성수이로 118 1층"], ["영업 시간", "11:00 – 21:00"], ["거리", "도보 7분 · 500m"]],
      evidenceTitle: "이 예약이 근거로 삼은 재고",
      evidence: [["재고 출처", "매장 POS 실시간 조회"], ["마지막 확인", "방금"], ["매장 실물 재고", "3개"], ["이 예약으로 확보", "2개"]],
      cancel: "예약 취소",
    },
    en: {
      status: "Hold confirmed",
      until: "until 20:00 · 7 min walk",
      product: "여성 옥스퍼드 셔츠 · White · M",
      left: "Time left",
      time: "1h 12m",
      refresh: "refreshes every 30s",
      codeLabel: "PICKUP CODE",
      code: "7K2M",
      codeNote: "Show this code at the counter.",
      storeTitle: "Pickup store",
      store: "베이직 성수 플래그십",
      rows: [["Address", "Seongsu-i-ro 118, 1F"], ["Hours", "11:00 – 21:00"], ["Distance", "7 min walk · 500m"]],
      evidenceTitle: "The stock this hold rests on",
      evidence: [["Source", "live POS read"], ["Last checked", "just now"], ["On the shelf", "3"], ["Held by you", "2"]],
      cancel: "Cancel the hold",
    },
    zh: {
      status: "预留已确认",
      until: "截止 20:00 · 步行 7 分钟",
      product: "여성 옥스퍼드 셔츠 · 白色 · M",
      left: "剩余时间",
      time: "1 小时 12 分",
      refresh: "每 30 秒刷新",
      codeLabel: "取货码",
      code: "7K2M",
      codeNote: "请在收银台出示此码。",
      storeTitle: "取货门店",
      store: "베이직 성수 플래그십",
      rows: [["地址", "首尔城东区圣水二路 118 1层"], ["营业时间", "11:00 – 21:00"], ["距离", "步行 7 分钟 · 500m"]],
      evidenceTitle: "本次预留依据的库存",
      evidence: [["来源", "门店 POS 实时查询"], ["最后确认", "刚刚"], ["货架实物", "3 件"], ["本次预留", "2 件"]],
      cancel: "取消预留",
    },
  }[LOCALE];

  const screen = phone("04 · Reservation");
  appBar(screen);
  const b = body(screen, 12);

  const hero = frame("Status hero", {
    direction: "vertical",
    gap: 6,
    padding: [16, 16, 16, 16],
    radius: 20,
    fill: C.surface,
    stroke: LINE,
  });
  b.appendChild(hero);
  hero.layoutSizingHorizontal = "FILL";
  const heroHead = frame("head", { direction: "row", gap: 6, align: "CENTER" });
  hero.appendChild(heroHead);
  heroHead.appendChild(chip(t.status, { fill: C.olive, fillOpacity: 0.14, color: C.oliveDeep, dot: C.oliveDeep }));
  addText(hero, t.product, { size: 14, weight: "Bold", color: C.ink, fill: true });
  addText(hero, t.until, { size: 11, color: C.muted, fill: true });
  divider(hero);
  addText(hero, t.left.toUpperCase(), { size: 9, weight: "SemiBold", color: C.muted, tracking: 1.2, fill: true });
  addText(hero, t.time, { size: 30, weight: "Bold", color: C.magentaDeep, fill: true });
  addText(hero, t.refresh, { size: 10, color: C.muted, fill: true });

  const codeCard = frame("Pickup code", {
    direction: "vertical",
    gap: 6,
    padding: [18, 16, 18, 16],
    radius: 20,
    fill: C.blush,
    stroke: { hex: C.magenta, alpha: 0.3 },
    align: "CENTER",
  });
  b.appendChild(codeCard);
  codeCard.layoutSizingHorizontal = "FILL";
  addText(codeCard, t.codeLabel.toUpperCase(), { size: 9.5, weight: "SemiBold", color: C.muted, tracking: 1.6 });
  addText(codeCard, t.code, { size: 46, weight: "Bold", color: C.magentaDeep, tracking: 8 });
  addText(codeCard, t.codeNote, { size: 11, color: C.inkSoft, align: "CENTER", fill: true });

  const storeCard = frame("Store", {
    direction: "vertical",
    gap: 7,
    padding: [14, 14, 14, 14],
    radius: 18,
    fill: C.surface,
    stroke: LINE_SOFT,
  });
  b.appendChild(storeCard);
  storeCard.layoutSizingHorizontal = "FILL";
  addText(storeCard, t.storeTitle, { size: 12, weight: "Bold", color: C.magentaDeep, fill: true });
  addText(storeCard, t.store, { size: 13, weight: "SemiBold", color: C.ink, fill: true });
  for (const [k, v] of t.rows) keyValue(storeCard, k, v);

  const evidence = frame("Evidence", {
    direction: "vertical",
    gap: 7,
    padding: [14, 14, 14, 14],
    radius: 18,
    fill: C.surfaceTint,
    stroke: LINE_SOFT,
  });
  b.appendChild(evidence);
  evidence.layoutSizingHorizontal = "FILL";
  addText(evidence, t.evidenceTitle, { size: 12, weight: "Bold", color: C.magentaDeep, fill: true });
  for (const [k, v] of t.evidence) keyValue(evidence, k, v);

  const cancel = button(t.cancel, { variant: "secondary" });
  b.appendChild(cancel);
  cancel.layoutSizingHorizontal = "FILL";
  return screen;
}

function keyValue(parent, label, value) {
  const row = frame("row", { direction: "row", gap: 10, justify: "SPACE_BETWEEN", align: "CENTER" });
  parent.appendChild(row);
  row.layoutSizingHorizontal = "FILL";
  addText(row, label, { size: 11, color: C.muted });
  const v = addText(row, value, { size: 11.5, weight: "Medium", color: C.ink, align: "RIGHT" });
  v.layoutSizingHorizontal = "FILL";
  v.textAutoResize = "HEIGHT";
  return row;
}

/* ─────────────────────────────── screen 5 ───────────────────────────── */

function screenGift() {
  const t = {
    ko: {
      ribbon: "MVP 이후 비전 시나리오",
      title: "취향을 모를 때,\n물어볼 수 있게",
      sub: "상대에게 직접 묻지 않고도, 상대의 에이전트에게 이번 선물에 필요한 만큼만 요청합니다.",
      askTitle: "요청할 항목",
      asks: [["선물 분류 선호", "요청함"], ["색상 계열", "요청함"], ["사이즈", "요청함"]],
      neverTitle: "절대 요청하지 않는 것",
      never: ["구매 내역", "메시지", "사진", "정확한 위치", "건강 정보"],
      consentTitle: "상대의 동의",
      consent: "1회 한정 · 24시간 후 만료 · 언제든 철회 가능",
      cta: "동의 요청 보내기",
      foot: "상대가 수락하기 전까지 어떤 정보도 오가지 않습니다.",
    },
    en: {
      ribbon: "POST-MVP CONCEPT",
      title: "When you don't know\ntheir taste — ask",
      sub: "Without asking the person directly, ask their agent for exactly as much as this one gift needs.",
      askTitle: "What is being asked for",
      asks: [["Gift category preference", "requested"], ["Colour family", "requested"], ["Size", "requested"]],
      neverTitle: "Never asked for",
      never: ["Purchase history", "Messages", "Photos", "Precise location", "Health data"],
      consentTitle: "Their consent",
      consent: "single use · expires in 24h · revocable at any time",
      cta: "Send the consent request",
      foot: "Nothing crosses until they accept.",
    },
    zh: {
      ribbon: "MVP 之后的构想",
      title: "不知道对方喜好时，\n可以先问一问",
      sub: "无需直接询问本人，只向对方的代理请求这份礼物所必需的那部分信息。",
      askTitle: "将要请求的项目",
      asks: [["礼物品类偏好", "已请求"], ["色系", "已请求"], ["尺码", "已请求"]],
      neverTitle: "绝不请求的内容",
      never: ["购买记录", "消息", "照片", "精确位置", "健康信息"],
      consentTitle: "对方的同意",
      consent: "仅限一次 · 24 小时后失效 · 可随时撤回",
      cta: "发送同意请求",
      foot: "在对方接受之前，不会有任何信息流出。",
    },
  }[LOCALE];

  const screen = phone("05 · Gift consent");
  appBar(screen);
  const b = body(screen, 12);

  b.appendChild(chip(t.ribbon, { fill: C.magenta, fillOpacity: 0.1, color: C.magentaDeep }));
  addText(b, t.title, { size: 24, weight: "Bold", color: C.magentaDeep, leading: 128, fill: true });
  addText(b, t.sub, { size: 12.5, color: C.inkSoft, fill: true });

  const ask = frame("Requested", {
    direction: "vertical",
    gap: 8,
    padding: [14, 14, 14, 14],
    radius: 18,
    fill: C.surface,
    stroke: LINE,
  });
  b.appendChild(ask);
  ask.layoutSizingHorizontal = "FILL";
  addText(ask, t.askTitle, { size: 12, weight: "Bold", color: C.magentaDeep, fill: true });
  for (const [label, state] of t.asks) {
    const row = frame("ask", { direction: "row", gap: 8, justify: "SPACE_BETWEEN", align: "CENTER" });
    ask.appendChild(row);
    row.layoutSizingHorizontal = "FILL";
    addText(row, label, { size: 12, color: C.ink });
    row.appendChild(chip(state, { fill: C.olive, fillOpacity: 0.12, color: C.oliveDeep }));
  }

  const never = frame("Never shared", {
    direction: "vertical",
    gap: 8,
    padding: [14, 14, 14, 14],
    radius: 18,
    fill: C.rose,
    fillOpacity: 0.08,
    stroke: { hex: C.rose, alpha: 0.3 },
  });
  b.appendChild(never);
  never.layoutSizingHorizontal = "FILL";
  addText(never, t.neverTitle, { size: 12, weight: "Bold", color: C.roseDeep, fill: true });
  const neverChips = frame("chips", { direction: "row", gap: 6, wrap: true });
  never.appendChild(neverChips);
  neverChips.layoutSizingHorizontal = "FILL";
  for (const label of t.never) {
    neverChips.appendChild(chip(label, { fill: C.surface, color: C.roseDeep }));
  }

  const consent = frame("Consent", {
    direction: "vertical",
    gap: 6,
    padding: [14, 14, 14, 14],
    radius: 18,
    fill: C.surfaceTint,
    stroke: LINE_SOFT,
  });
  b.appendChild(consent);
  consent.layoutSizingHorizontal = "FILL";
  addText(consent, t.consentTitle, { size: 12, weight: "Bold", color: C.magentaDeep, fill: true });
  addText(consent, t.consent, { size: 11.5, color: C.inkSoft, fill: true });

  const cta = button(t.cta);
  b.appendChild(cta);
  cta.layoutSizingHorizontal = "FILL";
  addText(b, t.foot, { size: 10.5, color: C.muted, align: "CENTER", fill: true });
  return screen;
}

/* ─────────────────────────────── screen 6 ───────────────────────────── */

function screenMerchant() {
  const t = {
    ko: {
      nav: ["재고 · 예약", "브리핑", "고객", "발주", "설정"],
      title: "운영 브리핑",
      sub: "베이직 성수 플래그십 · 오늘 처리할 일과 에이전트 제안을 한 화면에 모았습니다.",
      briefBadge: "아침 브리핑",
      headline: "베이직 성수 플래그십 오늘 아침, 재고 보충 1건 · 고객 확인 1건이 기다리고 있어요.",
      narrative:
        "지금 준비해야 할 예약은 없습니다. 재고가 기준 아래로 내려간 상품 1개가 있습니다. 에이전트 제안 1건이 검토를 기다리고 있어요.",
      counters: [["준비할 예약", "0"], ["마감 임박", "0"], ["재고 부족", "1"], ["열린 AI 제안", "1"], ["승인 대기 발주", "0"], ["점주 확인 문의", "1"]],
      riskTitle: "품절 위험 · 발주 제안",
      riskProduct: "테이퍼드 슬랙스",
      riskBadge: "AI 제안 · 점주 승인 필요",
      riskReason: "현재 실물 재고 1개, 최근 14일 평균 판매 0.36개/일 기준 약 2.8일 후 품절, 공급 리드타임 3일.",
      evidence: [["실물 재고", "1"], ["재주문점", "3"], ["판매 속도", "0.36개/일"], ["재고 소진 예상", "약 2.8일 후"], ["제안 수량", "7"], ["예상 금액", "217,000원"]],
      formulaLabel: "수량 산식",
      formula: "7개 = 목표재고 8 − 현재 실물재고 1 (최소 발주 수량 5 이상)",
      formulaNote: "재고 스냅샷, 최근 판매 이력, 재주문 규칙에서 서버가 계산했습니다. 언어 모델은 이 숫자를 만들지도, 바꾸지도 않습니다.",
      draft: "발주 초안 만들기",
      dismiss: "무시",
    },
    en: {
      nav: ["Stock · Holds", "Briefing", "Customers", "Purchasing", "Setup"],
      title: "Operations briefing",
      sub: "베이직 성수 플래그십 · today's work and the agent's suggestions, on one screen.",
      briefBadge: "Morning brief",
      headline: "This morning at 베이직 성수 플래그십: 1 to restock, 1 to answer.",
      narrative:
        "No holds need preparing right now. On the shelves: 1 item is below the reorder point. 1 agent suggestion is waiting on you.",
      counters: [["Holds to prepare", "0"], ["Expiring soon", "0"], ["Low stock", "1"], ["Open AI suggestions", "1"], ["Orders awaiting approval", "0"], ["Cases needing you", "1"]],
      riskTitle: "Stockout risk · reorder suggestions",
      riskProduct: "테이퍼드 슬랙스",
      riskBadge: "AI suggestion · needs your approval",
      riskReason: "1 left on the shelf, at 0.36/day over the last 14 days that runs out in about 2.8 days, supplier lead time 3 days.",
      evidence: [["On the shelf", "1"], ["Reorder point", "3"], ["Sales rate", "0.36/day"], ["Runs out in", "about 2.8 days"], ["Suggested quantity", "7"], ["Estimated cost", "₩217,000"]],
      formulaLabel: "QUANTITY FORMULA",
      formula: "7 = target 8 − on hand 1 (at or above the 5 minimum)",
      formulaNote: "Computed by the server from the stock snapshot, the recent sales history and the reorder rule. The language model neither produced nor altered these numbers.",
      draft: "Draft the order",
      dismiss: "Dismiss",
    },
    zh: {
      nav: ["库存 · 预留", "简报", "顾客", "采购", "设置"],
      title: "运营简报",
      sub: "베이직 성수 플래그십 · 今天要处理的事与代理的建议，集中在一屏。",
      briefBadge: "早间简报",
      headline: "베이직 성수 플래그십 今天早上，需补货 1 项 · 待回复 1 条在等着您。",
      narrative: "目前没有需要备货的预留。货架方面：1 项低于再订货点。1 条代理建议正在等待您处理。",
      counters: [["待备货预留", "0"], ["即将到期", "0"], ["库存不足", "1"], ["待处理的 AI 建议", "1"], ["待审批采购单", "0"], ["需店主处理的咨询", "1"]],
      riskTitle: "缺货风险 · 补货建议",
      riskProduct: "테이퍼드 슬랙스",
      riskBadge: "AI 建议 · 需店主批准",
      riskReason: "货架剩余 1 件，按近 14 天平均 0.36 件/天计算，约 2.8 天后售罄，供应商交货周期 3 天。",
      evidence: [["货架实物", "1"], ["再订货点", "3"], ["销售速度", "0.36 件/天"], ["预计售罄", "约 2.8 天后"], ["建议数量", "7"], ["预计金额", "₩217,000"]],
      formulaLabel: "数量算式",
      formula: "7 件 = 目标库存 8 − 实物库存 1（不低于最小起订量 5）",
      formulaNote: "由服务器依据库存快照、近期销售记录与补货规则计算得出。语言模型既未生成也未修改这些数字。",
      draft: "生成采购草案",
      dismiss: "忽略",
    },
  }[LOCALE];

  const screen = frame("06 · Merchant operations", {
    direction: "vertical",
    gap: 0,
    fill: C.cream,
    width: 1280,
    height: 980,
  });
  screen.primaryAxisSizingMode = "FIXED";
  screen.counterAxisSizingMode = "FIXED";

  const nav = frame("Console nav", {
    direction: "row",
    gap: 18,
    padding: [14, 28, 14, 28],
    align: "CENTER",
    fill: C.blush,
  });
  screen.appendChild(nav);
  nav.layoutSizingHorizontal = "FILL";
  addText(nav, "5BUN", { size: 15, weight: "Bold", color: C.magentaDeep, tracking: 0.4 });
  t.nav.forEach(function (label, i) {
    if (i === 1) {
      nav.appendChild(chip(label, { fill: C.magenta, color: C.white, stroke: LINE }));
    } else {
      addText(nav, label, { size: 12.5, weight: "Medium", color: C.inkSoft });
    }
  });

  const b = frame("Body", {
    direction: "vertical",
    gap: 16,
    padding: [24, 28, 28, 28],
    fill: C.cream,
  });
  screen.appendChild(b);
  b.layoutSizingHorizontal = "FILL";
  b.layoutSizingVertical = "FILL";

  addText(b, t.title, { size: 22, weight: "Bold", color: C.magentaDeep, fill: true });
  addText(b, t.sub, { size: 12.5, color: C.inkSoft, fill: true });

  const brief = frame("Morning brief", {
    direction: "vertical",
    gap: 12,
    padding: [20, 22, 20, 22],
    radius: 22,
    fill: C.surface,
    stroke: LINE,
  });
  b.appendChild(brief);
  brief.layoutSizingHorizontal = "FILL";
  brief.appendChild(chip(t.briefBadge, { fill: C.magenta, fillOpacity: 0.12, color: C.magentaDeep }));
  addText(brief, t.headline, { size: 20, weight: "Bold", color: C.ink, leading: 132, fill: true });
  addText(brief, t.narrative, { size: 12.5, color: C.inkSoft, fill: true });
  divider(brief);
  const counters = frame("counters", { direction: "row", gap: 8, wrap: true });
  brief.appendChild(counters);
  counters.layoutSizingHorizontal = "FILL";
  for (const [label, value] of t.counters) {
    const pill = frame("counter", {
      direction: "row",
      gap: 6,
      padding: [6, 12, 6, 12],
      radius: 999,
      fill: C.surfaceTint,
      stroke: LINE_SOFT,
      align: "CENTER",
    });
    addText(pill, label, { size: 11, color: C.inkSoft });
    addText(pill, value, { size: 11.5, weight: "Bold", color: value === "0" ? C.muted : C.magenta });
    counters.appendChild(pill);
  }

  addText(b, t.riskTitle, { size: 15, weight: "Bold", color: C.magentaDeep, fill: true });

  const risk = frame("Stockout risk card", {
    direction: "vertical",
    gap: 12,
    padding: [20, 22, 20, 22],
    radius: 22,
    fill: C.surface,
    stroke: LINE,
  });
  b.appendChild(risk);
  risk.layoutSizingHorizontal = "FILL";

  const riskHead = frame("head", { direction: "row", gap: 10, align: "CENTER" });
  risk.appendChild(riskHead);
  riskHead.layoutSizingHorizontal = "FILL";
  addText(riskHead, t.riskProduct, { size: 16, weight: "Bold", color: C.ink });
  riskHead.appendChild(chip(t.riskBadge, { fill: C.magenta, fillOpacity: 0.12, color: C.magentaDeep }));

  const reason = frame("reason", {
    direction: "row",
    padding: [10, 14, 10, 14],
    radius: 10,
    fill: C.surfaceTint,
  });
  risk.appendChild(reason);
  reason.layoutSizingHorizontal = "FILL";
  addText(reason, t.riskReason, { size: 12.5, color: C.inkSoft, fill: true });

  const cells = frame("evidence", { direction: "row", gap: 10, wrap: true });
  risk.appendChild(cells);
  cells.layoutSizingHorizontal = "FILL";
  t.evidence.forEach(function (pair, i) {
    const emphasis = i >= 4;
    const cell = frame("cell", {
      direction: "vertical",
      gap: 3,
      padding: [10, 12, 10, 12],
      radius: 12,
      fill: emphasis ? C.blush : C.surfaceTint,
      stroke: emphasis ? { hex: C.magenta, alpha: 0.35 } : LINE_SOFT,
      width: 190,
    });
    cell.counterAxisSizingMode = "FIXED";
    addText(cell, pair[0].toUpperCase(), { size: 8.5, weight: "Medium", color: C.muted, tracking: 0.8, fill: true });
    addText(cell, pair[1], { size: 15, weight: "Bold", color: emphasis ? C.magentaDeep : C.ink, fill: true });
    cells.appendChild(cell);
  });

  const formula = frame("formula", {
    direction: "vertical",
    gap: 5,
    padding: [12, 14, 12, 14],
    radius: 12,
    fill: C.surfaceTint,
    stroke: LINE_SOFT,
  });
  risk.appendChild(formula);
  formula.layoutSizingHorizontal = "FILL";
  addText(formula, t.formulaLabel.toUpperCase(), { size: 8.5, weight: "Medium", color: C.muted, tracking: 1, fill: true });
  addText(formula, t.formula, { size: 12.5, weight: "Medium", color: C.ink, fill: true });
  addText(formula, t.formulaNote, { size: 10.5, color: C.muted, fill: true });

  const actions = frame("actions", { direction: "row", gap: 10, align: "CENTER" });
  risk.appendChild(actions);
  actions.layoutSizingHorizontal = "FILL";
  actions.appendChild(button(t.draft));
  actions.appendChild(button(t.dismiss, { variant: "secondary" }));
  return screen;
}

/* ─────────────────────────────── screen 7 ───────────────────────────── */

function screenDesignSystem() {
  const board = frame("07 · Design system", {
    direction: "vertical",
    gap: 22,
    padding: [32, 32, 32, 32],
    fill: C.cream,
    width: 1280,
    height: 900,
  });
  board.primaryAxisSizingMode = "FIXED";
  board.counterAxisSizingMode = "FIXED";

  addText(board, "5BUN — design system", { size: 22, weight: "Bold", color: C.magentaDeep, fill: true });
  addText(
    board,
    {
      ko: "웹 앱의 globals.css 토큰과 같은 값입니다. 이 파일과 코드가 어긋나면 코드가 정답입니다.",
      en: "The same values as the web app's globals.css tokens. Where this file and the code disagree, the code wins.",
      zh: "与 Web 应用 globals.css 中的令牌取值一致。若此文件与代码不一致，以代码为准。",
    }[LOCALE],
    { size: 12.5, color: C.inkSoft, fill: true },
  );

  const swatches = frame("Colour", { direction: "row", gap: 10, wrap: true });
  board.appendChild(swatches);
  swatches.layoutSizingHorizontal = "FILL";
  for (const [name, hex, use] of STYLE_SWATCHES) {
    const cell = frame("swatch", {
      direction: "vertical",
      gap: 0,
      radius: 12,
      fill: C.surface,
      stroke: LINE_SOFT,
      width: 190,
    });
    cell.counterAxisSizingMode = "FIXED";
    const patch = frame("patch", { fill: hex, width: 190, height: 56 });
    cell.appendChild(patch);
    patch.layoutSizingHorizontal = "FILL";
    const meta = frame("meta", { direction: "vertical", gap: 1, padding: [8, 10, 10, 10] });
    cell.appendChild(meta);
    meta.layoutSizingHorizontal = "FILL";
    addText(meta, name, { size: 11, weight: "SemiBold", color: C.ink, fill: true });
    addText(meta, hex + " · " + use, { size: 9.5, color: C.muted, fill: true });
    swatches.appendChild(cell);
  }

  const typeRow = frame("Type", { direction: "vertical", gap: 8 });
  board.appendChild(typeRow);
  typeRow.layoutSizingHorizontal = "FILL";
  const samples = [
    ["Display / 27 Bold", 27, "Bold", C.magentaDeep],
    ["Title / 17 Bold", 17, "Bold", C.magentaDeep],
    ["Body / 12.5 Regular", 12.5, "Regular", C.ink],
    ["Caption / 10.5 Regular", 10.5, "Regular", C.muted],
  ];
  for (const [label, size, weight, color] of samples) {
    const row = frame("sample", { direction: "row", gap: 16, align: "CENTER" });
    typeRow.appendChild(row);
    row.layoutSizingHorizontal = "FILL";
    const key = addText(row, label, { size: 11, color: C.muted });
    key.resize(180, key.height);
    key.textAutoResize = "HEIGHT";
    addText(row, "오분 거리의 실시간 재고 · 5 minutes away", { size, weight, color });
  }

  const kit = frame("Components", { direction: "row", gap: 14, align: "CENTER", wrap: true });
  board.appendChild(kit);
  kit.layoutSizingHorizontal = "FILL";
  kit.appendChild(button(LOCALE === "ko" ? "이 매장에 예약" : LOCALE === "zh" ? "在这家店预留" : "Reserve at this store"));
  kit.appendChild(button(LOCALE === "ko" ? "예약 취소" : LOCALE === "zh" ? "取消预留" : "Cancel", { variant: "secondary" }));
  kit.appendChild(chip("M"));
  kit.appendChild(chip(LOCALE === "ko" ? "도보 7분" : LOCALE === "zh" ? "步行 7 分钟" : "7 min walk"));
  kit.appendChild(verificationBadge("verified"));
  kit.appendChild(verificationBadge("pending"));
  kit.appendChild(verificationBadge("unverified"));
  return board;
}

/* ──────────────────────────────── styles ────────────────────────────── */

function createStyles() {
  const existing = {};
  for (const style of figma.getLocalPaintStyles()) existing[style.name] = true;
  for (const [name, hex] of STYLE_SWATCHES) {
    if (existing[name]) continue;
    const style = figma.createPaintStyle();
    style.name = name;
    style.paints = [solid(hex)];
  }

  const textStyles = [
    ["display", 27, "Bold", 125],
    ["title", 17, "Bold", 135],
    ["subtitle", 14, "SemiBold", 140],
    ["body", 12.5, "Regular", 150],
    ["caption", 10.5, "Regular", 145],
    ["label", 9.5, "SemiBold", 130],
  ];
  const haveText = {};
  for (const style of figma.getLocalTextStyles()) haveText[style.name] = true;
  for (const [name, size, weight, leading] of textStyles) {
    if (haveText[name]) continue;
    const style = figma.createTextStyle();
    style.name = name;
    style.fontName = font(weight);
    style.fontSize = size;
    style.lineHeight = { unit: "PERCENT", value: leading };
  }
}

/* ──────────────────────────────── build ─────────────────────────────── */

async function build() {
  await resolveFonts();
  createStyles();

  const page = figma.currentPage;
  const screens = [
    screenHome(),
    screenResults(),
    screenExchange(),
    screenReservation(),
    screenGift(),
    screenMerchant(),
    screenDesignSystem(),
  ];

  // Phones in a row, the two wide boards beneath them.
  let x = 0;
  const gap = 64;
  for (const screen of screens) {
    if (screen.width > 400) break;
    page.appendChild(screen);
    screen.x = x;
    screen.y = 0;
    x += screen.width + gap;
  }
  let y = 844 + gap;
  for (const screen of screens) {
    if (screen.width <= 400) continue;
    page.appendChild(screen);
    screen.x = 0;
    screen.y = y;
    y += screen.height + gap;
  }

  figma.currentPage.selection = screens;
  figma.viewport.scrollAndZoomIntoView(screens);
  figma.notify("5BUN — " + screens.length + " screens built in " + LOCALE.toUpperCase());
  figma.closePlugin();
}

build().catch(function (error) {
  figma.notify("5BUN build failed: " + error.message, { error: true });
  figma.closePlugin();
});
