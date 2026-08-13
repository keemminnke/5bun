"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ConfidencePill, StockLine } from "@/components/confidence";
import { RiskPill } from "@/components/status";
import { Badge, Button, Card, Chip, LinkButton, cx, formatKrw } from "@/components/ui";
import { bucketFor } from "@/lib/inventory/confidence";
import { formatDateTimeKo } from "@/lib/time";
import { freshnessLabel, mt } from "@/lib/i18n-merchant";
import { colorLabel } from "@/lib/labels";
import type {
  InventoryHealthRow,
  Locale,
  PurchaseOrderView,
  ReorderEvidence,
  StockoutRisk,
} from "@/lib/types";

/**
 * The two "the agent noticed something" cards of U4.
 *
 * Both are client components because both mutate through an API route (draft a purchase
 * order / re-stamp a stock snapshot). Neither one computes a number: every value on
 * screen arrives as a prop from a service function, and the evidence grid plus the
 * `formula` string exist so the merchant can redo the arithmetic by eye before approving.
 */

/** Summary of the persisted `agent_recommendations` row behind a risk card. */
export type RiskRecommendation = {
  id: string;
  confidence: number;
  status: string;
  proposedBy: string;
  createdAt: string;
};

type DraftResponse = { purchaseOrder?: PurchaseOrderView | null; error?: string };
type InventoryResponse = { row?: InventoryHealthRow; error?: string };

const RECO_STATUS_LABELS: Record<string, string> = {
  OPEN: "검토 대기",
  ACCEPTED: "발주 초안 생성됨",
  DISMISSED: "무시함",
  RESOLVED: "입고 완료",
};

/* ─────────────────────────── 품절 위험 / 발주 제안 ─────────────────────────── */

export function RiskCard({
  risk,
  evidence,
  recommendation,
  storeId,
  locale = "ko",
}: {
  risk: StockoutRisk;
  /** Built by `buildReorderEvidence` on the server — includes the literal formula. */
  evidence: ReorderEvidence;
  recommendation: RiskRecommendation | null;
  storeId: string;
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const n = (count: number) => unit(locale, count);
  const days = (count: number) => dayUnit(locale, count);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [draft, setDraft] = useState<PurchaseOrderView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  const busy = pending || refreshing;

  async function createDraft() {
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/purchase-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // keepalive so a click immediately followed by a navigation still reaches the server.
        keepalive: true,
        body: JSON.stringify({
          storeId,
          productId: risk.productId,
          recommendationId: recommendation?.id ?? null,
        }),
      });
      const data = (await res.json()) as DraftResponse;
      if (!res.ok || !data.purchaseOrder) {
        setError(data.error ?? t("발주 초안을 만들지 못했습니다."));
        return;
      }
      setDraft(data.purchaseOrder);
      startTransition(() => router.refresh());
    } catch {
      setError(t("네트워크 오류로 발주 초안을 만들지 못했습니다."));
    } finally {
      setPending(false);
    }
  }

  if (collapsed) {
    return (
      <article data-testid="risk-card" data-product-id={risk.productId} className="min-w-0">
        <Card className="flex flex-wrap items-center gap-2 px-4 py-3">
          <RiskPill level={risk.riskLevel} />
          <p className="min-w-0 flex-1 truncate text-xs text-[var(--color-muted)]">
            {t("이 제안은 이 화면에서만 접었습니다.")} · {risk.productName}
          </p>
          <Button type="button" variant="ghost" size="sm" onClick={() => setCollapsed(false)}>
            {t("다시 보기")}
          </Button>
        </Card>
      </article>
    );
  }

  return (
    <article data-testid="risk-card" data-product-id={risk.productId} className="min-w-0">
      <Card className="flex h-full flex-col gap-3 p-4 sm:p-5">
        {/* header */}
        <div className="flex flex-wrap items-start gap-x-2 gap-y-1.5">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold leading-snug tracking-tight text-[var(--color-ink)]">
              {risk.productName}
            </h3>
            <p className="mt-0.5 truncate text-[11px] text-[var(--color-muted)]">
              {risk.supplierName} · {t("최소 발주")} {n(risk.minimumOrderQuantity)} ·{" "}
              <span className="font-mono">{risk.productId}</span>
            </p>
          </div>
          <RiskPill level={risk.riskLevel} />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="pink">{t("AI 제안 · 점주 승인 필요")}</Badge>
          {recommendation ? (
            <>
              <span className="text-[11px] text-[var(--color-muted)]">{t("제안 신뢰도")}</span>
              <ConfidencePill
                probability={recommendation.confidence}
                bucket={bucketFor(recommendation.confidence)}
              />
              <Chip>{t(RECO_STATUS_LABELS[recommendation.status] ?? recommendation.status)}</Chip>
            </>
          ) : null}
        </div>

        {/* the server-written sentence */}
        <p className="rounded-lg border-l-2 border-[var(--color-pink)] bg-[var(--color-bg-soft)] px-3 py-2 text-sm leading-relaxed text-[var(--color-ink-dim)]">
          {risk.reason}
        </p>

        {/* evidence */}
        <div>
          <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            {t("계산 근거 (DB 값)")}
          </p>
          <dl className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5">
            <EvidenceCell label={t("실물 재고")} value={n(risk.onHand)} />
            <EvidenceCell label={t("예약")} value={n(risk.reserved)} hint={`${t("가능")} ${n(risk.available)}`} />
            <EvidenceCell label={t("재주문점")} value={n(risk.reorderPoint)} />
            <EvidenceCell
              label={`${t("판매 속도")} (${days(risk.velocityWindowDays)})`}
              value={perDay(locale, risk.salesVelocityPerDay)}
            />
            <EvidenceCell
              label={t("재고 소진 예상")}
              value={
                risk.daysOfCover !== null
                  ? coverLabel(locale, risk.daysOfCover)
                  : t("판매 이력 없음")
              }
            />
            <EvidenceCell label={t("리드타임")} value={days(risk.leadTimeDays)} />
            <EvidenceCell label={t("안전재고")} value={n(risk.safetyStock)} />
            <EvidenceCell label={t("목표재고")} value={n(risk.targetStock)} />
            <EvidenceCell
              label={t("제안 수량")}
              value={n(evidence.suggestedQuantity)}
              testId="risk-suggested-quantity"
              emphasis
            />
            <EvidenceCell
              label={t("예상 금액")}
              value={won(locale, evidence.estimatedCost)}
              hint={`${t("단가")} ${won(locale, evidence.unitCost)}`}
            />
          </dl>
        </div>

        {/* formula */}
        <div className="rounded-lg border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] px-3 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            {t("수량 산식")}
          </p>
          <p className="tnum mt-1 break-words font-mono text-[11px] leading-relaxed text-[var(--color-ink)]">
            {evidence.formula}
          </p>
          <p className="mt-1.5 text-[10px] leading-relaxed text-[var(--color-muted)]">
            {t("재고 스냅샷, 최근 판매 이력, 재주문 규칙에서 서버가 계산했습니다.")}{" "}
            {t("계산 시각")} {formatDateTimeKo(evidence.computedAt)}.{" "}
            {t("언어 모델은 이 숫자를 만들지도, 바꾸지도 않습니다.")}
          </p>
        </div>

        {/* result / error */}
        {draft ? (
          <div className="rounded-lg border border-[color-mix(in_srgb,var(--color-high)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-high)_10%,transparent)] px-3 py-2.5">
            <p className="text-xs font-medium text-[var(--color-high)]">
              {t("발주 초안이 생성되었습니다")} ·{" "}
              {n(draft.items[0]?.quantity ?? evidence.suggestedQuantity)} ·{" "}
              {won(locale, draft.totalCost)}
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-[var(--color-muted)]">{draft.id}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--color-ink-dim)]">
              {t("에이전트는 초안까지만 만들 수 있습니다. 공급사 발송은 점주 승인 후에만 진행됩니다.")}
            </p>
            <LinkButton
              href="/merchant/purchase-orders"
              variant="secondary"
              size="sm"
              className="mt-2 w-full sm:w-auto"
            >
              {t("발주 승인하러 가기")}
            </LinkButton>
          </div>
        ) : null}

        {error ? (
          <p className="rounded-lg border border-[color-mix(in_srgb,var(--color-low)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-low)_10%,transparent)] px-3 py-2 text-xs text-[var(--color-low)]">
            {error}
          </p>
        ) : null}

        {/* actions */}
        <div className="mt-auto flex flex-col gap-2 border-t border-[var(--color-line-soft)] pt-3 sm:flex-row sm:items-center">
          <Button
            type="button"
            data-testid="draft-po-button"
            data-product-id={risk.productId}
            onClick={createDraft}
            disabled={busy}
            className="w-full sm:w-auto"
          >
            {pending ? t("발주 초안 만드는 중…") : refreshing ? t("브리핑 갱신 중…") : t("발주 초안 만들기")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setCollapsed(true)}
            disabled={busy}
            className="w-full sm:w-auto"
          >
            {t("무시")}
          </Button>
          <p className="text-[10px] leading-relaxed text-[var(--color-muted)] sm:ml-auto sm:max-w-[13rem] sm:text-right">
            {t("초안만 만들어집니다. 무시는 이 화면에서만 적용되고 제안은 다음 브리핑에 다시 나타납니다.")}
          </p>
        </div>
      </Card>
    </article>
  );
}

function EvidenceCell({
  label,
  value,
  hint,
  testId,
  emphasis = false,
}: {
  label: string;
  value: string;
  hint?: string;
  testId?: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cx(
        "min-w-0 rounded-lg border px-2.5 py-2",
        emphasis
          ? "border-[color-mix(in_srgb,var(--color-pink)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_10%,transparent)]"
          : "border-[var(--color-line-soft)] bg-[var(--color-bg-soft)]",
      )}
    >
      <dt className="truncate text-[10px] tracking-wide text-[var(--color-muted)]">{label}</dt>
      <dd
        data-testid={testId}
        className={cx(
          "tnum mt-0.5 text-sm font-semibold",
          emphasis ? "text-[var(--color-pink-bright)]" : "text-[var(--color-ink)]",
        )}
      >
        {value}
      </dd>
      {hint ? <dd className="tnum mt-0.5 text-[10px] text-[var(--color-muted)]">{hint}</dd> : null}
    </div>
  );
}

/* ───────────────────────────────── 오래된 재고 ─────────────────────────────── */

/**
 * Re-checking posts the *same* quantity back: nothing about the shelf changes, only the
 * snapshot's `observed_at` and source, which is exactly what the confidence engine reads.
 */
export function StaleInventoryRow({
  row,
  storeId,
  locale = "ko",
}: {
  row: InventoryHealthRow;
  storeId: string;
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [updated, setUpdated] = useState<InventoryHealthRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy = pending || refreshing;
  const current = updated ?? row;

  async function recheck() {
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/merchant/inventory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          storeId,
          productId: row.product.id,
          quantity: row.onHand,
          note: t("운영 브리핑에서 실물 수량 재확인"),
        }),
      });
      const data = (await res.json()) as InventoryResponse;
      if (!res.ok || !data.row) {
        setError(data.error ?? t("재고 확인을 저장하지 못했습니다."));
        return;
      }
      setUpdated(data.row);
      startTransition(() => router.refresh());
    } catch {
      setError(t("네트워크 오류로 재고 확인을 저장하지 못했습니다."));
    } finally {
      setPending(false);
    }
  }

  return (
    <li
      data-testid="stale-row"
      data-product-id={row.product.id}
      className={cx(
        "flex flex-col gap-2 border-l-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-4",
        updated ? "border-l-[var(--color-high)]" : "border-l-[var(--color-medium)]",
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[var(--color-ink)]">{row.product.name}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--color-muted)]">
          <span>
            {colorLabel(locale, row.product.color)} · {row.product.size}
          </span>
          <span className="font-mono">{row.product.sku}</span>
        </p>
        <div className="mt-1">
          <StockLine
            locale={locale}
            onHand={current.onHand}
            reserved={current.reserved}
            available={current.available}
          />
        </div>
      </div>

      <div className="flex min-w-0 shrink-0 flex-col gap-1 sm:w-52">
        <div className="flex items-center gap-1.5">
          <ConfidencePill probability={current.confidence.score} bucket={current.confidence.bucket} />
          {updated ? null : <Badge tone="medium">{t("점주 확인 필요")}</Badge>}
        </div>
        <p className="tnum truncate text-[11px] text-[var(--color-muted)]">
          {t("마지막 확인")}{" "}
          {freshnessLabel(locale, current.source, current.confidence.ageMinutes)} ·{" "}
          {formatDateTimeKo(current.observedAt)}
        </p>
        {updated ? (
          <p className="tnum text-[11px] text-[var(--color-high)]">
            {freshnessLabel(locale, row.source, row.confidence.ageMinutes)} →{" "}
            {freshnessLabel(locale, updated.source, updated.confidence.ageMinutes)} ({t("신뢰도")}{" "}
            {Math.round(row.confidence.score * 100)}% → {Math.round(updated.confidence.score * 100)}%)
          </p>
        ) : null}
        {error ? <p className="text-[11px] text-[var(--color-low)]">{error}</p> : null}
      </div>

      <Button
        type="button"
        variant={updated ? "success" : "secondary"}
        size="sm"
        onClick={recheck}
        disabled={busy}
        className="w-full sm:w-auto"
      >
        {pending ? t("확인 중…") : refreshing ? t("갱신 중…") : updated ? t("다시 확인") : t("지금 재고 확인")}
      </Button>
    </li>
  );
}

/* ─────────────────── number + unit, in the reader's language ─────────────────── */

function unit(locale: Locale, count: number): string {
  if (locale === "en") return `${count}`;
  if (locale === "zh") return `${count} 件`;
  return `${count}개`;
}

function dayUnit(locale: Locale, count: number): string {
  if (locale === "en") return `${count} days`;
  if (locale === "zh") return `${count} 天`;
  return `${count}일`;
}

function perDay(locale: Locale, rate: number): string {
  if (locale === "en") return `${rate}/day`;
  if (locale === "zh") return `${rate} 件/天`;
  return `${rate}개/일`;
}

function coverLabel(locale: Locale, days: number): string {
  if (locale === "en") return `about ${days} days`;
  if (locale === "zh") return `约 ${days} 天后`;
  return `약 ${days}일 후`;
}

function won(locale: Locale, value: number): string {
  return locale === "ko" ? formatKrw(value) : `₩${Math.round(value).toLocaleString("en-US")}`;
}
