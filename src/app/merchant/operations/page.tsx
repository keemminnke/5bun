import Link from "next/link";
import { BriefCard } from "@/components/merchant/brief-card";
import { RiskCard, StaleInventoryRow, type RiskRecommendation } from "@/components/merchant/risk-card";
import { PageShell } from "@/components/site-header";
import { HoldStatusPill } from "@/components/status";
import {
  Badge,
  Card,
  Chip,
  EmptyState,
  LinkButton,
  MockNote,
  SectionHeading,
  Stat,
  cx,
} from "@/components/ui";
import { composeMorningBrief } from "@/lib/agents/merchant";
import {
  buildReorderEvidence,
  detectStaleInventory,
  detectStockoutRisks,
  getMorningBriefData,
  listOrderQueue,
  listRecommendations,
} from "@/lib/merchant/operations";
import { DEMO_STORE_ID } from "@/lib/session";
import { formatClock, nowIso } from "@/lib/time";
import type { Locale, MorningBrief, OrderQueueItem } from "@/lib/types";

import { mt } from "@/lib/i18n-merchant";
import { getLocale } from "@/lib/locale";
import { colorLabel } from "@/lib/labels";

export const dynamic = "force-dynamic";

/**
 * U4 — 운영 브리핑.
 *
 * Every number on this page is read from the database through `@/lib/merchant/operations`
 * inside this server component; the agent layer is only asked for the two sentences at the
 * top of the brief. Nothing here can be drafted, approved or sent without the owner.
 */

const QUEUE_URGENCY_TONES: Record<OrderQueueItem["urgency"], "low" | "medium" | "neutral"> = {
  URGENT: "low",
  HIGH: "medium",
  NORMAL: "neutral",
};

const QUEUE_URGENCY_LABELS: Record<OrderQueueItem["urgency"], string> = {
  URGENT: "긴급",
  HIGH: "높음",
  NORMAL: "보통",
};

export default async function OperationsPage() {
  const locale = await getLocale();
  const t = (korean: string) => mt(locale, korean);
  const storeId = DEMO_STORE_ID;
  const now = nowIso();

  // Computed first: it also lays down today's recommendations (idempotent per Seoul day),
  // so the risk cards below always find the persisted agent_recommendations row.
  const briefData = getMorningBriefData(storeId, { now, locale });
  const { headline, narrative, usage } = await composeMorningBrief(briefData, locale);
  const brief: MorningBrief = { ...briefData, headline, narrative, provider: usage.provider };

  const risks = detectStockoutRisks(storeId, { now, locale });
  const staleRows = detectStaleInventory(storeId, { now });
  const queue = listOrderQueue(storeId, { now });

  const reorderRecommendations = new Map<string, RiskRecommendation>();
  for (const reco of listRecommendations(storeId)) {
    if (reco.type !== "REORDER" || !reco.productId) continue;
    if (reorderRecommendations.has(reco.productId)) continue; // newest first
    reorderRecommendations.set(reco.productId, {
      id: reco.id,
      confidence: reco.confidence,
      status: reco.status,
      proposedBy: reco.proposedBy,
      createdAt: reco.createdAt,
    });
  }

  const needsHumanCases = brief.counters.needsHumanCases;

  return (
    <PageShell variant="merchant" className="space-y-6">
      <SectionHeading
        title={t("운영 브리핑")}
        subtitle={`${brief.storeName} · ${t("오늘 처리할 일과 에이전트 제안을 한 화면에 모았습니다.")}`}
        action={
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip>
              {t("품절 위험")}
              <span className="tnum ml-1.5 font-semibold text-[var(--color-ink)]">
                {risks.length}
              </span>
            </Chip>
            <Chip>
              {t("오래된 재고")}
              <span className="tnum ml-1.5 font-semibold text-[var(--color-ink)]">
                {staleRows.length}
              </span>
            </Chip>
            <LinkButton href="/merchant/purchase-orders" variant="secondary" size="sm">
              {t("발주 목록")}
            </LinkButton>
          </div>
        }
      />

      <BriefCard brief={brief} locale={locale} />

      {/* ─────────────────────── 품절 위험 / 발주 제안 ─────────────────────── */}
      <section className="space-y-3">
        <SectionHeading
          title={t("품절 위험 · 발주 제안")}
          subtitle={t("재고 스냅샷과 최근 판매 이력으로 서버가 계산했습니다. 에이전트는 초안까지만 만들 수 있습니다.")}
          action={<Badge tone="pink">{t("AI 제안 · 점주 승인 필요")}</Badge>}
        />
        {risks.length === 0 ? (
          <EmptyState
            title={t("품절 위험 상품이 없습니다")}
            detail={t("재주문점 아래로 내려간 상품이 생기면 발주 제안이 여기에 나타납니다.")}
            action={
              <LinkButton href="/merchant" variant="secondary" size="sm">
                재고 현황 보기
              </LinkButton>
            }
          />
        ) : (
          <div className={cx("grid gap-3", risks.length > 1 && "xl:grid-cols-2")}>
            {risks.map((risk) => (
              <RiskCard
                key={risk.productId}
                risk={risk}
                evidence={buildReorderEvidence(risk, { computedAt: now, locale })}
                recommendation={reorderRecommendations.get(risk.productId) ?? null}
                storeId={storeId}
                locale={locale}
              />
            ))}
          </div>
        )}
      </section>

      {/* ───────────────────────────── 오래된 재고 ───────────────────────────── */}
      <section className="space-y-3">
        <SectionHeading
          title={t("오래된 재고")}
          subtitle={t("마지막 확인 후 12시간이 지났거나 신뢰도가 낮은 상품입니다. 확인만 해도 예약 확률이 올라갑니다.")}
        />
        {staleRows.length === 0 ? (
          <EmptyState
            title={t("재고 정보가 모두 최신입니다")}
            detail={t("12시간 이내에 확인된 상품만 있습니다.")}
          />
        ) : (
          <Card>
            <ul className="divide-y divide-[var(--color-line-soft)]">
              {staleRows.map((row) => (
                <StaleInventoryRow
                  key={row.product.id}
                  row={row}
                  storeId={storeId}
                  locale={locale}
                />
              ))}
            </ul>
            <div className="border-t border-[var(--color-line-soft)] px-3 py-2.5">
              <MockNote>
                &ldquo;지금 재고 확인&rdquo;은 현재 실물 수량을 그대로 다시 기록해 확인 시각만
                갱신합니다. 수량이 달라졌다면 재고 현황에서 수정해 주세요.
              </MockNote>
            </div>
          </Card>
        )}
      </section>

      {/* ──────────────── 오늘 처리할 예약 · 고객 문의 대기 ──────────────── */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="space-y-3 lg:col-span-2">
          <SectionHeading
            title={t("오늘 처리할 예약")}
            subtitle={t("마감이 급한 순서입니다.")}
            action={
              <LinkButton href="/merchant" variant="secondary" size="sm">
                {t("예약 처리하기")}
              </LinkButton>
            }
          />
          {queue.length === 0 ? (
            <EmptyState
              title={t("대기 중인 예약이 없습니다")}
              detail={t("새 예약이 들어오면 여기에 표시됩니다.")}
            />
          ) : (
            <Card>
              <ul className="divide-y divide-[var(--color-line-soft)]">
                {queue.map((item) => (
                  <li key={item.holdId}>
                    <Link
                      href="/merchant"
                      className={cx(
                        "flex flex-col gap-2 border-l-2 px-3 py-3 transition-colors hover:bg-[var(--color-surface-2)] sm:flex-row sm:items-center sm:gap-4",
                        item.urgency === "URGENT"
                          ? "border-l-[var(--color-low)]"
                          : item.urgency === "HIGH"
                            ? "border-l-[var(--color-medium)]"
                            : "border-l-[var(--color-line)]",
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[var(--color-ink)]">
                          {item.productName}
                          <span className="ml-1.5 text-[11px] font-normal text-[var(--color-muted)]">
                            {colorLabel(locale, item.color)} · {item.size} · {qty(locale, item.quantity)}
                          </span>
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--color-muted)]">
                          <span>{item.customerName ?? t("고객")}</span>
                          <span className="tnum font-mono text-[var(--color-ink-dim)]">
                            {item.pickupCode}
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <HoldStatusPill status={item.status} />
                        <Badge tone={QUEUE_URGENCY_TONES[item.urgency]}>
                          {t(QUEUE_URGENCY_LABELS[item.urgency])}
                        </Badge>
                        <span className="tnum text-[11px] text-[var(--color-ink-dim)]">
                          {t("마감")} {formatClock(locale, item.expiresAt)} · {mins(locale, item.minutesLeft)}
                        </span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>

        <section className="space-y-3">
          <SectionHeading
            title={t("고객 문의 대기")}
            subtitle={t("AI가 자동 처리하지 못한 문의입니다.")}
          />
          <Stat
            label={`${t("점주 확인 필요")} (NEEDS_HUMAN)`}
            value={needsHumanCases}
            hint={`${t("고객 문의함에서 확인하기")} →`}
            tone={needsHumanCases > 0 ? "low" : "neutral"}
            href="/merchant/inbox"
          />
          <Card className="px-4 py-3">
            <p className="text-xs leading-relaxed text-[var(--color-ink-dim)]">
              {t("고객응대 에이전트는 정책·재고·예약 상태로 답할 수 있는 문의만 자동 처리합니다. 환불, 불만, 정책을 벗어난 요청은 자동으로 처리하지 않고 점주에게 넘깁니다.")}
            </p>
            <p className="mt-2 text-[11px] text-[var(--color-muted)]">
              {t("열린 AI 제안")} {brief.counters.openRecommendations} ·{" "}
              {t("승인 대기 발주")} {brief.counters.pendingPurchaseOrders}
            </p>
          </Card>
        </section>
      </div>
    </PageShell>
  );
}

/** Counts with the unit the reader expects; the integer never changes. */
function qty(locale: Locale, count: number): string {
  if (locale === "en") return `${count}`;
  if (locale === "zh") return `${count} 件`;
  return `${count}개`;
}

function mins(locale: Locale, count: number): string {
  if (locale === "en") return `${count} min left`;
  if (locale === "zh") return `剩 ${count} 分钟`;
  return `${count}분`;
}
