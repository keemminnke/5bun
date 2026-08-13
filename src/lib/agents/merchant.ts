import { callAgent } from "@/lib/agents/provider";
import {
  MORNING_BRIEF_SCHEMA,
  MorningBriefProseSchema,
  STOCKOUT_EXPLANATION_SCHEMA,
  StockoutExplanationSchema,
} from "@/lib/agents/schemas";
import { formatKrw, josa } from "@/lib/agents/consumer";
import type { AgentUsage, Locale, MorningBrief, StockoutRisk } from "@/lib/types";

/**
 * The merchant agent writes prose over numbers that `@/lib/merchant/operations` already
 * computed. It never adds, subtracts or re-rounds anything: both fallbacks below build
 * their sentences by string-interpolating the counters they were handed, and the model
 * prompts say the same in Korean.
 */

export type MorningBriefData = Omit<MorningBrief, "headline" | "narrative" | "provider">;

const RISK_LABELS: Record<StockoutRisk["riskLevel"], string> = {
  CRITICAL: "품절",
  HIGH: "품절 임박",
  MEDIUM: "재고 부족",
  LOW: "안정",
};

/* ─────────────────────────────── morning brief ─────────────────────────────── */

export function buildBriefHeadline(data: MorningBriefData, locale: Locale = "ko"): string {
  const c = data.counters;

  if (locale === "en") {
    const parts: string[] = [];
    if (c.holdsToPrepare > 0) parts.push(`${c.holdsToPrepare} to prepare`);
    if (c.lowStockItems > 0) parts.push(`${c.lowStockItems} to restock`);
    if (c.staleItems > 0) parts.push(`${c.staleItems} to recount`);
    if (c.needsHumanCases > 0) parts.push(`${c.needsHumanCases} to answer`);
    if (parts.length === 0) return `Nothing needs you at ${data.storeName} this morning.`;
    return `This morning at ${data.storeName}: ${parts.slice(0, 3).join(", ")}.`;
  }

  if (locale === "zh") {
    const parts: string[] = [];
    if (c.holdsToPrepare > 0) parts.push(`待备货 ${c.holdsToPrepare} 单`);
    if (c.lowStockItems > 0) parts.push(`需补货 ${c.lowStockItems} 项`);
    if (c.staleItems > 0) parts.push(`需清点 ${c.staleItems} 项`);
    if (c.needsHumanCases > 0) parts.push(`待回复 ${c.needsHumanCases} 条`);
    if (parts.length === 0) return `${data.storeName} 今天早上没有需要立即处理的事项。`;
    return `${data.storeName} 今天早上，${parts.slice(0, 3).join(" · ")}在等着您。`;
  }

  const parts: string[] = [];
  if (c.holdsToPrepare > 0) parts.push(`준비할 예약 ${c.holdsToPrepare}건`);
  if (c.lowStockItems > 0) parts.push(`재고 보충 ${c.lowStockItems}건`);
  if (c.staleItems > 0) parts.push(`재고 정보 확인 ${c.staleItems}건`);
  if (c.needsHumanCases > 0) parts.push(`고객 확인 ${c.needsHumanCases}건`);
  if (parts.length === 0) {
    return `${data.storeName} 오늘 아침, 지금 당장 처리할 알림은 없습니다.`;
  }
  return `${data.storeName} 오늘 아침, ${parts.slice(0, 3).join(" · ")}이 기다리고 있어요.`;
}

export function buildBriefNarrative(data: MorningBriefData, locale: Locale = "ko"): string {
  if (locale === "en") return briefNarrativeEn(data);
  if (locale === "zh") return briefNarrativeZh(data);
  const c = data.counters;
  const sentences: string[] = [];

  if (c.holdsToPrepare > 0) {
    sentences.push(
      c.holdsExpiringSoon > 0
        ? `준비할 예약이 ${c.holdsToPrepare}건이고 그중 ${c.holdsExpiringSoon}건은 곧 마감이라 먼저 꺼내 두시는 게 좋습니다.`
        : `준비할 예약이 ${c.holdsToPrepare}건 있습니다.`,
    );
  } else {
    sentences.push("지금 준비해야 할 예약은 없습니다.");
  }

  const stock: string[] = [];
  if (c.lowStockItems > 0) stock.push(`재고가 기준 아래로 내려간 상품 ${c.lowStockItems}개`);
  if (c.staleItems > 0) stock.push(`재고 정보가 오래된 상품 ${c.staleItems}개`);
  if (stock.length > 0) sentences.push(`${stock.join(", ")}가 있습니다.`);

  const queue: string[] = [];
  if (c.openRecommendations > 0) queue.push(`에이전트 제안 ${c.openRecommendations}건`);
  if (c.pendingPurchaseOrders > 0) queue.push(`승인 대기 발주 ${c.pendingPurchaseOrders}건`);
  if (queue.length > 0) sentences.push(`${queue.join("과 ")}이 검토를 기다리고 있어요.`);

  if (c.needsHumanCases > 0) {
    sentences.push(`고객 문의 ${c.needsHumanCases}건은 자동 처리 대상이 아니라 점주님 확인이 필요합니다.`);
  }

  const first = data.priorities[0];
  if (first) sentences.push(`가장 먼저 볼 일은 "${first.title}" 입니다. ${first.detail}`);

  return sentences.join(" ");
}

function briefNarrativeEn(data: MorningBriefData): string {
  const c = data.counters;
  const sentences: string[] = [];

  sentences.push(
    c.holdsToPrepare === 0
      ? "No holds need preparing right now."
      : c.holdsExpiringSoon > 0
        ? `There ${c.holdsToPrepare === 1 ? "is 1 hold" : `are ${c.holdsToPrepare} holds`} to prepare, and ${c.holdsExpiringSoon} of them ${c.holdsExpiringSoon === 1 ? "expires" : "expire"} soon — worth pulling those first.`
        : `There ${c.holdsToPrepare === 1 ? "is 1 hold" : `are ${c.holdsToPrepare} holds`} to prepare.`,
  );

  const stock: string[] = [];
  if (c.lowStockItems > 0) {
    stock.push(`${c.lowStockItems} ${c.lowStockItems === 1 ? "item is" : "items are"} below the reorder point`);
  }
  if (c.staleItems > 0) {
    stock.push(`${c.staleItems} ${c.staleItems === 1 ? "has" : "have"} a stale count`);
  }
  if (stock.length > 0) sentences.push(`On the shelves: ${stock.join(", ")}.`);

  const queue: string[] = [];
  if (c.openRecommendations > 0) {
    queue.push(`${c.openRecommendations} agent ${c.openRecommendations === 1 ? "suggestion" : "suggestions"}`);
  }
  if (c.pendingPurchaseOrders > 0) {
    queue.push(`${c.pendingPurchaseOrders} ${c.pendingPurchaseOrders === 1 ? "order" : "orders"} awaiting approval`);
  }
  if (queue.length > 0) {
    // "1 suggestion is waiting" / "2 suggestions and 1 order are waiting"
    const single = queue.length === 1 && c.openRecommendations + c.pendingPurchaseOrders === 1;
    sentences.push(`${queue.join(" and ")} ${single ? "is" : "are"} waiting on you.`);
  }

  if (c.needsHumanCases > 0) {
    sentences.push(
      `${c.needsHumanCases} customer ${c.needsHumanCases === 1 ? "enquiry is" : "enquiries are"} outside what the agent settles on its own and needs your answer.`,
    );
  }

  const first = data.priorities[0];
  if (first) sentences.push(`Start with "${first.title}". ${first.detail}`);

  return sentences.join(" ");
}

function briefNarrativeZh(data: MorningBriefData): string {
  const c = data.counters;
  const sentences: string[] = [];

  sentences.push(
    c.holdsToPrepare === 0
      ? "目前没有需要备货的预留。"
      : c.holdsExpiringSoon > 0
        ? `有 ${c.holdsToPrepare} 单预留待备货，其中 ${c.holdsExpiringSoon} 单即将到期，建议先取出。`
        : `有 ${c.holdsToPrepare} 单预留待备货。`,
  );

  const stock: string[] = [];
  if (c.lowStockItems > 0) stock.push(`${c.lowStockItems} 项低于再订货点`);
  if (c.staleItems > 0) stock.push(`${c.staleItems} 项库存信息已过期`);
  if (stock.length > 0) sentences.push(`货架方面：${stock.join("，")}。`);

  const queue: string[] = [];
  if (c.openRecommendations > 0) queue.push(`${c.openRecommendations} 条代理建议`);
  if (c.pendingPurchaseOrders > 0) queue.push(`${c.pendingPurchaseOrders} 份待审批采购单`);
  if (queue.length > 0) sentences.push(`${queue.join("与")}正在等待您处理。`);

  if (c.needsHumanCases > 0) {
    sentences.push(`${c.needsHumanCases} 条顾客咨询超出代理自动处理范围，需要您回复。`);
  }

  const first = data.priorities[0];
  if (first) sentences.push(`建议先看“${first.title}”。${first.detail}`);

  return sentences.join(" ");
}

/** The last line is what changes: the numbers rule is identical in every language. */
function briefSystem(locale: Locale): string {
  const shared = [
    "너는 매장 점주에게 아침 브리핑을 읽어 주는 운영 에이전트다.",
    "입력 JSON의 숫자는 이미 서버가 계산한 값이다. 더하거나 빼거나 반올림하지 말고 그대로 인용한다.",
    "입력에 없는 매출·고객 수·예측·추측을 절대 만들지 않는다.",
  ];
  const voice =
    locale === "en"
      ? "Answer in English. headline is one sentence, narrative is 2–4 sentences. Plain and calm, no exclamations."
      : locale === "zh"
        ? "用中文回答。headline 一句话，narrative 2~4 句。语气平实，不要感叹语。"
        : "headline은 한 문장, narrative는 2~4문장. 존댓말, 담백한 한국어, 감탄사 금지.";
  return [...shared, voice].join("\n");
}

export async function composeMorningBrief(
  data: MorningBriefData,
  locale: Locale = "ko",
): Promise<{ headline: string; narrative: string; usage: AgentUsage }> {
  const fallback = () => ({
    headline: buildBriefHeadline(data, locale),
    narrative: buildBriefNarrative(data, locale),
  });

  const facts = {
    매장: data.storeName,
    날짜: data.date,
    카운터: {
      준비할_예약: data.counters.holdsToPrepare,
      마감임박_예약: data.counters.holdsExpiringSoon,
      재고부족_상품: data.counters.lowStockItems,
      정보오래된_상품: data.counters.staleItems,
      열린_제안: data.counters.openRecommendations,
      승인대기_발주: data.counters.pendingPurchaseOrders,
      점주확인_문의: data.counters.needsHumanCases,
    },
    우선순위: data.priorities.map((priority) => ({
      순위: priority.rank,
      종류: priority.kind,
      제목: priority.title,
      상세: priority.detail,
      긴급도: priority.urgency,
    })),
    참고문장: fallback(),
  };

  const { data: prose, usage } = await callAgent<{ headline: string; narrative: string }>({
    agent: "MERCHANT_AGENT",
    requestKind: "morning_brief",
    system: briefSystem(locale),
    user: JSON.stringify(facts),
    schema: MORNING_BRIEF_SCHEMA,
    maxOutputTokens: 600,
    fallback,
    parse: (raw) => {
      const parsed = MorningBriefProseSchema.parse(raw);
      return { headline: parsed.headline.trim(), narrative: parsed.narrative.trim() };
    },
  });

  return { headline: prose.headline, narrative: prose.narrative, usage };
}

/* ───────────────────────────── stockout explanation ────────────────────────── */

export function buildStockoutExplanation(risk: StockoutRisk): string {
  const name = risk.productName;
  const sentences: string[] = [];

  sentences.push(
    `${name}${josa(name, "은")} 현재 실물 재고 ${risk.onHand}개(예약 ${risk.reserved}개, 판매 가능 ${risk.available}개)로 재주문 기준 ${risk.reorderPoint}개 대비 ${
      risk.onHand < risk.reorderPoint ? "부족" : "여유"
    } 상태입니다.`,
  );

  if (risk.daysOfCover !== null && risk.salesVelocityPerDay > 0) {
    sentences.push(
      `최근 ${risk.velocityWindowDays}일 평균 ${risk.salesVelocityPerDay}개/일 판매 속도로는 약 ${risk.daysOfCover}일 뒤 소진되는데, ${risk.supplierName} 리드타임이 ${risk.leadTimeDays}일이라 ${
        risk.daysOfCover <= risk.leadTimeDays ? "지금 발주해도 공백이 생길 수 있습니다" : "여유는 있지만 미리 준비하는 편이 안전합니다"
      }.`,
    );
  } else {
    sentences.push(
      `최근 ${risk.velocityWindowDays}일 판매 이력이 없어 소진 시점은 계산하지 않았습니다. ${risk.supplierName} 리드타임은 ${risk.leadTimeDays}일입니다.`,
    );
  }

  sentences.push(
    `권장 발주 수량은 ${risk.suggestedQuantity}개(목표 재고 ${risk.targetStock}개, 최소 발주 ${risk.minimumOrderQuantity}개 기준), 예상 비용은 ${formatKrw(risk.estimatedCost)}입니다.`,
  );

  return `[${RISK_LABELS[risk.riskLevel]}] ${sentences.join(" ")}`;
}

const STOCKOUT_SYSTEM = [
  "너는 매장 점주에게 품절 위험을 설명하는 운영 에이전트다.",
  "입력 JSON의 수량·판매 속도·리드타임·발주 수량·금액은 서버가 계산한 확정값이다. 다시 계산하지 말고 그대로 인용한다.",
  "입력에 없는 원인·프로모션·경쟁사·예측을 만들어 내지 않는다.",
  "존댓말 2~3문장. 왜 위험한지, 언제까지 발주해야 하는지, 몇 개를 발주해야 하는지 순서로 쓴다.",
].join("\n");

export async function explainStockoutRisk(
  risk: StockoutRisk,
): Promise<{ explanation: string; usage: AgentUsage }> {
  const fallback = () => buildStockoutExplanation(risk);

  const facts = {
    상품: risk.productName,
    위험도: risk.riskLevel,
    실물재고: risk.onHand,
    예약수량: risk.reserved,
    판매가능: risk.available,
    재주문기준: risk.reorderPoint,
    안전재고: risk.safetyStock,
    목표재고: risk.targetStock,
    판매속도_개per일: risk.salesVelocityPerDay,
    집계기간_일: risk.velocityWindowDays,
    소진예상_일: risk.daysOfCover,
    공급처: risk.supplierName,
    리드타임_일: risk.leadTimeDays,
    최소발주수량: risk.minimumOrderQuantity,
    권장발주수량: risk.suggestedQuantity,
    예상비용: formatKrw(risk.estimatedCost),
    서버가_쓴_이유: risk.reason,
    참고문장: fallback(),
  };

  const { data, usage } = await callAgent<string>({
    agent: "MERCHANT_AGENT",
    requestKind: "explain_stockout_risk",
    system: STOCKOUT_SYSTEM,
    user: JSON.stringify(facts),
    schema: STOCKOUT_EXPLANATION_SCHEMA,
    maxOutputTokens: 400,
    fallback,
    parse: (raw) => StockoutExplanationSchema.parse(raw).explanation.trim(),
  });

  return { explanation: data, usage };
}
