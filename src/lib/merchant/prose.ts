import { formatClockKo, seoulHhMm } from "@/lib/time";
import type { InventoryHealthRow, Locale, OrderQueueItem, StockoutRisk } from "@/lib/types";

/**
 * Every sentence the operations layer writes for a merchant, in all three languages.
 *
 * These are not translations of a rendered screen — they are composed from numbers the
 * database already holds, which is why they live next to `operations.ts` rather than in
 * the `mt()` string table: there is no fixed source string to key on, only a shape.
 *
 * The rule the whole console rests on holds here too: this module may phrase a number,
 * never compute one. Every value arrives as an argument.
 */

/* ───────────────────────────── numbers with units ───────────────────────────── */

export function qty(locale: Locale, count: number): string {
  if (locale === "en") return `${count}`;
  if (locale === "zh") return `${count} 件`;
  return `${count}개`;
}

export function days(locale: Locale, count: number): string {
  if (locale === "en") return `${count} days`;
  if (locale === "zh") return `${count} 天`;
  return `${count}일`;
}

export function perDay(locale: Locale, rate: number): string {
  if (locale === "en") return `${rate}/day`;
  if (locale === "zh") return `${rate} 件/天`;
  return `${rate}개/일`;
}

export function won(locale: Locale, amount: number): string {
  return locale === "ko"
    ? `${amount.toLocaleString("ko-KR")}원`
    : `₩${Math.round(amount).toLocaleString("en-US")}`;
}

export function coverLabel(locale: Locale, daysOfCover: number): string {
  if (locale === "en") return `about ${daysOfCover} days`;
  if (locale === "zh") return `约 ${daysOfCover} 天后`;
  return `약 ${daysOfCover}일 후`;
}

export function clock(locale: Locale, iso: string): string {
  return locale === "ko" ? formatClockKo(iso) : seoulHhMm(iso);
}

/* ───────────────────────── why this product is at risk ──────────────────────── */

export function reasonSentence(
  locale: Locale,
  input: {
    onHand: number;
    velocityPerDay: number;
    windowDays: number;
    daysOfCover: number | null;
    leadTimeDays: number;
    reorderPoint: number;
  },
): string {
  const { onHand, velocityPerDay, windowDays, daysOfCover, leadTimeDays, reorderPoint } = input;

  if (locale === "en") {
    const parts = [
      onHand === 0 ? "nothing left on the shelf" : `${onHand} left on the shelf`,
      daysOfCover !== null
        ? `at ${velocityPerDay}/day over the last ${windowDays} days that runs out in about ${daysOfCover} days`
        : `no sales in the last ${windowDays} days, reorder point ${reorderPoint}`,
      `supplier lead time ${leadTimeDays} days`,
    ];
    return `${parts.join(", ")}.`;
  }

  if (locale === "zh") {
    const parts = [
      onHand === 0 ? "货架已售罄" : `货架剩余 ${onHand} 件`,
      daysOfCover !== null
        ? `按近 ${windowDays} 天平均 ${velocityPerDay} 件/天计算，约 ${daysOfCover} 天后售罄`
        : `近 ${windowDays} 天无销售记录，再订货点 ${reorderPoint} 件`,
      `供应商交货周期 ${leadTimeDays} 天`,
    ];
    return `${parts.join("，")}。`;
  }

  const parts = [
    onHand === 0 ? "현재 실물 재고 0개(품절)" : `현재 실물 재고 ${onHand}개`,
    daysOfCover !== null
      ? `최근 ${windowDays}일 평균 판매 ${velocityPerDay}개/일 기준 약 ${daysOfCover}일 후 품절`
      : `최근 ${windowDays}일 판매 이력 없음, 재주문점 ${reorderPoint}개`,
    `공급 리드타임 ${leadTimeDays}일`,
  ];
  return `${parts.join(", ")}.`;
}

/* ──────────────────── how the suggested quantity was reached ─────────────────── */

export function formulaSentence(locale: Locale, quantity: number, risk: StockoutRisk): string {
  const gap = risk.targetStock - risk.onHand;
  const merchantSet = quantity !== risk.suggestedQuantity;
  const moqWins = gap < risk.minimumOrderQuantity;

  if (locale === "en") {
    if (merchantSet) {
      return `${quantity} = your figure (target ${risk.targetStock} − on hand ${risk.onHand} = ${gap}, minimum order ${risk.minimumOrderQuantity})`;
    }
    if (moqWins) {
      return `${quantity} = minimum order ${risk.minimumOrderQuantity} (target ${risk.targetStock} − on hand ${risk.onHand} = ${gap})`;
    }
    return `${quantity} = target ${risk.targetStock} − on hand ${risk.onHand} (at or above the ${risk.minimumOrderQuantity} minimum)`;
  }

  if (locale === "zh") {
    if (merchantSet) {
      return `${quantity} 件 = 店主指定数量（目标库存 ${risk.targetStock} − 实物库存 ${risk.onHand} = ${gap}，最小起订量 ${risk.minimumOrderQuantity}）`;
    }
    if (moqWins) {
      return `${quantity} 件 = 最小起订量 ${risk.minimumOrderQuantity}（目标库存 ${risk.targetStock} − 实物库存 ${risk.onHand} = ${gap}）`;
    }
    return `${quantity} 件 = 目标库存 ${risk.targetStock} − 实物库存 ${risk.onHand}（不低于最小起订量 ${risk.minimumOrderQuantity}）`;
  }

  if (merchantSet) {
    return `${quantity}개 = 점주 지정 수량 (목표재고 ${risk.targetStock} − 현재 실물재고 ${risk.onHand} = ${gap}, 최소 발주 수량 ${risk.minimumOrderQuantity})`;
  }
  if (moqWins) {
    return `${quantity}개 = 최소 발주 수량 ${risk.minimumOrderQuantity} (목표재고 ${risk.targetStock} − 현재 실물재고 ${risk.onHand} = ${gap})`;
  }
  return `${quantity}개 = 목표재고 ${risk.targetStock} − 현재 실물재고 ${risk.onHand} (최소 발주 수량 ${risk.minimumOrderQuantity} 이상)`;
}

/* ───────────────────────── the morning brief's priority rows ─────────────────── */

export function holdPriority(
  locale: Locale,
  hold: OrderQueueItem,
): { title: string; detail: string } {
  const who = hold.customerName ?? anonymousCustomer(locale);
  if (locale === "en") {
    return {
      title: `Prepare ${hold.quantity} × ${hold.productName} (${hold.pickupCode})`,
      detail: `${who} · until ${clock(locale, hold.expiresAt)} · ${hold.minutesLeft} min left`,
    };
  }
  if (locale === "zh") {
    return {
      title: `备货 ${hold.productName} ${hold.quantity} 件（${hold.pickupCode}）`,
      detail: `${who} · ${clock(locale, hold.expiresAt)} 截止 · 剩 ${hold.minutesLeft} 分钟`,
    };
  }
  return {
    title: `${hold.productName} ${hold.quantity}개 픽업 준비 (${hold.pickupCode})`,
    detail: `${who} · ${clock(locale, hold.expiresAt)}까지 · ${hold.minutesLeft}분 남음`,
  };
}

export function riskPriorityTitle(locale: Locale, risk: StockoutRisk): string {
  if (locale === "en") return `Reorder ${risk.suggestedQuantity} × ${risk.productName}`;
  if (locale === "zh") return `${risk.productName} 需补货 ${risk.suggestedQuantity} 件`;
  return `${risk.productName} 재주문 ${risk.suggestedQuantity}개 필요`;
}

export function draftOrdersPriority(
  locale: Locale,
  count: number,
  totalCost: number,
): { title: string; detail: string } {
  if (locale === "en") {
    return {
      title: `${count} purchase ${count === 1 ? "order" : "orders"} awaiting approval`,
      detail: `${won(locale, totalCost)} in total · nothing is sent until you approve it.`,
    };
  }
  if (locale === "zh") {
    return {
      title: `${count} 份采购单待审批`,
      detail: `合计 ${won(locale, totalCost)} · 未经店主批准不会发送。`,
    };
  }
  return {
    title: `승인 대기 중인 발주서 ${count}건`,
    detail: `총 ${won(locale, totalCost)} · 점주 승인 후에만 발송됩니다.`,
  };
}

export function casePriorityTitle(locale: Locale): string {
  if (locale === "en") return "An enquiry needs you";
  if (locale === "zh") return "有咨询需要店主处理";
  return "고객 문의 직접 확인 필요";
}

export function stalePriority(
  locale: Locale,
  stale: InventoryHealthRow[],
): { title: string; detail: string } {
  const names = stale.slice(0, 3).map((row) => row.product.name).join(", ");
  const more = stale.length > 3;
  if (locale === "en") {
    return {
      title: `${stale.length} ${stale.length === 1 ? "item has" : "items have"} a stale count`,
      detail: `${names}${more ? " and others" : ""} — a quick recount makes them reservable again.`,
    };
  }
  if (locale === "zh") {
    return {
      title: `${stale.length} 件商品的库存信息已过期`,
      detail: `${names}${more ? " 等" : ""} — 重新清点后即可恢复预留。`,
    };
  }
  return {
    title: `재고 정보가 오래된 상품 ${stale.length}건`,
    detail: `${names}${more ? " 외" : ""} — 실물 수량을 확인하면 다시 예약을 받을 수 있습니다.`,
  };
}

function anonymousCustomer(locale: Locale): string {
  if (locale === "en") return "Customer";
  if (locale === "zh") return "顾客";
  return "고객";
}

/* ─────────────── what the shop agent writes back when it decides ─────────────── */

/** Why a hold could not be granted: the shelf simply does not hold that many. */
export function shortStockSentence(
  locale: Locale,
  freshness: string,
  available: number,
  wanted: number,
): string {
  if (locale === "en") {
    return `As of ${freshness} only ${available} can be reserved, so ${wanted} is more than the shelf holds.`;
  }
  if (locale === "zh") {
    return `截至${freshness}，可预留数量为 ${available} 件，因此无法预留 ${wanted} 件。`;
  }
  return `${freshness} 기준 예약 가능 수량이 ${available}개여서 ${wanted}개 예약은 어렵습니다.`;
}

/** Granted: the count it rested on, and how long it is held for. */
export function holdGrantedSentence(
  locale: Locale,
  freshness: string,
  available: number,
  quantity: number,
  untilClock: string,
): string {
  if (locale === "en") {
    return `As of ${freshness} there were ${available} on the shelf; ${quantity} are held for you until ${untilClock}.`;
  }
  if (locale === "zh") {
    return `截至${freshness}，货架上有 ${available} 件；已为您保留 ${quantity} 件至 ${untilClock}。`;
  }
  return `${freshness} 기준 재고 ${available}개 중 ${quantity}개를 ${untilClock}까지 예약했습니다.`;
}

/** Held, but the snapshot is too old to confirm without the owner looking. */
export function holdPendingSentence(locale: Locale, age: string, quantity: number): string {
  if (locale === "en") {
    return `The stock reading is from ${age}, so the owner needs to confirm. ${quantity} are set aside until they do.`;
  }
  if (locale === "zh") {
    return `库存信息为${age}的读数，需要店主确认。在此之前已为您留出 ${quantity} 件。`;
  }
  return `재고 정보가 ${age} 기준이라 점주 확인이 필요합니다. 확인 전까지 ${quantity}개를 잡아둡니다.`;
}
