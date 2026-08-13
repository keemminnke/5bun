import Link from "next/link";
import { Badge, Card, Chip, cx } from "@/components/ui";
import { formatDateTimeKo } from "@/lib/time";
import { mt } from "@/lib/i18n-merchant";
import type { AgentProvider, Locale, MorningBrief } from "@/lib/types";

/**
 * U4 hero — 아침 브리핑.
 *
 * Only `headline` and `narrative` are written by the agent; every counter and every
 * priority row below them comes from `getMorningBriefData`, which computes them from
 * the database. The provider label and the footnote say exactly that on screen.
 */

type Priority = MorningBrief["priorities"][number];
type Urgency = Priority["urgency"];
type Tone = "neutral" | "pink" | "high" | "medium" | "low" | "info";

const PROVIDER_LABELS: Record<AgentProvider, string> = {
  XAI: "Grok (xAI)",
  DEMO: "데모 에이전트 (규칙 기반)",
};

const URGENCY_TONES: Record<Urgency, Tone> = {
  URGENT: "low",
  HIGH: "medium",
  NORMAL: "neutral",
};

const URGENCY_LABELS: Record<Urgency, string> = {
  URGENT: "긴급",
  HIGH: "높음",
  NORMAL: "보통",
};

const URGENCY_RAIL: Record<Urgency, string> = {
  URGENT: "border-l-[var(--color-low)]",
  HIGH: "border-l-[var(--color-medium)]",
  NORMAL: "border-l-[var(--color-line)]",
};

const KIND_LABELS: Record<Priority["kind"], string> = {
  HOLD: "예약",
  LOW_STOCK: "재고",
  STALE: "재고 정보",
  PURCHASE_ORDER: "발주",
  CUSTOMER_CASE: "고객 문의",
};

export function BriefCard({ brief, locale = "ko" }: { brief: MorningBrief; locale?: Locale }) {
  const t = (korean: string) => mt(locale, korean);
  const c = brief.counters;
  const counters: Array<{ label: string; value: number; tone: string }> = [
    { label: t("준비할 예약"), value: c.holdsToPrepare, tone: "text-[var(--color-ink)]" },
    { label: t("마감 임박"), value: c.holdsExpiringSoon, tone: "text-[var(--color-low)]" },
    { label: t("재고 부족"), value: c.lowStockItems, tone: "text-[var(--color-medium)]" },
    { label: t("재고 정보 오래됨"), value: c.staleItems, tone: "text-[var(--color-medium)]" },
    { label: t("열린 AI 제안"), value: c.openRecommendations, tone: "text-[var(--color-pink)]" },
    { label: t("승인 대기 발주"), value: c.pendingPurchaseOrders, tone: "text-[var(--color-pink)]" },
    { label: t("점주 확인 문의"), value: c.needsHumanCases, tone: "text-[var(--color-low)]" },
  ];

  return (
    <section data-testid="morning-brief" className="min-w-0">
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="pink">{t("아침 브리핑")}</Badge>
          <span className="text-[11px] text-[var(--color-muted)]">
            {brief.storeName} · {brief.date}
          </span>
          <span className="ml-auto text-[11px] text-[var(--color-muted)]">
            {t("기준 시각")} {formatDateTimeKo(brief.generatedAt)}
          </span>
        </div>

        <h2 className="mt-3 text-balance text-xl font-semibold leading-snug tracking-tight text-[var(--color-ink)] sm:text-2xl">
          {brief.headline}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-dim)]">{brief.narrative}</p>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral">
            <span className="text-[var(--color-muted)]">{t("작성")}</span>
            <span className="font-medium">{t(PROVIDER_LABELS[brief.provider])}</span>
          </Badge>
          <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
            {t("문장만 에이전트가 씁니다. 아래 카운터와 우선순위는 재고·예약·발주 테이블에서 서버가 계산한 값입니다.")}
          </p>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[var(--color-line-soft)] pt-4">
          {counters.map((counter) => (
            <Chip key={counter.label}>
              {counter.label}
              <span
                className={cx(
                  "tnum ml-1.5 font-semibold",
                  counter.value > 0 ? counter.tone : "text-[var(--color-muted)]",
                )}
              >
                {counter.value}
              </span>
            </Chip>
          ))}
        </div>

        {brief.priorities.length > 0 ? (
          <ol className="mt-4 space-y-1.5">
            {brief.priorities.map((priority) => (
              <li key={`${priority.rank}-${priority.kind}`}>
                <Link
                  href={priority.href}
                  className={cx(
                    "flex items-start gap-3 rounded-lg border border-[var(--color-line-soft)] border-l-2 bg-[var(--color-bg-soft)] px-3 py-2.5 transition-colors hover:border-[var(--color-line)] hover:bg-[var(--color-surface-2)]",
                    URGENCY_RAIL[priority.urgency],
                  )}
                >
                  <span className="tnum mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[var(--color-surface-3)] text-[11px] font-semibold text-[var(--color-ink-dim)]">
                    {priority.rank}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-medium text-[var(--color-ink)]">
                        {priority.title}
                      </span>
                      <Badge tone={URGENCY_TONES[priority.urgency]}>
                        {t(URGENCY_LABELS[priority.urgency])}
                      </Badge>
                      <Chip>{t(KIND_LABELS[priority.kind])}</Chip>
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-[var(--color-muted)]">
                      {priority.detail}
                    </span>
                  </span>
                  <span aria-hidden className="mt-0.5 shrink-0 text-xs text-[var(--color-muted)]">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 rounded-lg border border-dashed border-[var(--color-line)] px-3 py-4 text-center text-xs text-[var(--color-muted)]">
            {t("지금 우선 처리할 항목이 없습니다.")}
          </p>
        )}
      </Card>
    </section>
  );
}
