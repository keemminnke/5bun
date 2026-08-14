import { PoCard } from "@/components/merchant/po-card";
import { PageShell } from "@/components/site-header";
import { EmptyState, LinkButton, MockNote, SectionHeading, cx } from "@/components/ui";
import { won } from "@/lib/merchant/prose";
import { listPurchaseOrders } from "@/lib/merchant/purchase-orders";
import { DEMO_MERCHANT_USER_ID, DEMO_MERCHANT_USER_NAME, DEMO_STORE_ID } from "@/lib/session";
import type { PurchaseOrderView } from "@/lib/types";

import { mt } from "@/lib/i18n-merchant";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";

type PoStatus = PurchaseOrderView["status"];

const STEPS: Array<{ status: PoStatus; label: string; hint: string; accent: string }> = [
  { status: "DRAFT", label: "발주 초안", hint: "AI 제안", accent: "var(--color-medium)" },
  { status: "APPROVED", label: "승인", hint: "점주 확인", accent: "var(--color-info)" },
  { status: "SENT", label: "공급사 전송", hint: "모의", accent: "var(--color-pink)" },
  { status: "RECEIVED", label: "입고 완료", hint: "재고 반영", accent: "var(--color-high)" },
];

/** 발주 콘솔 — AI가 초안까지, 점주가 승인부터. */
export default async function PurchaseOrdersPage() {
  const locale = await getLocale();
  const t = (korean: string) => mt(locale, korean);
  const purchaseOrders = listPurchaseOrders(DEMO_STORE_ID);

  const counts: Record<PoStatus, number> = {
    DRAFT: 0,
    APPROVED: 0,
    SENT: 0,
    RECEIVED: 0,
    CANCELLED: 0,
  };
  for (const po of purchaseOrders) counts[po.status] += 1;

  const inFlight = purchaseOrders.filter(
    (po) => po.status === "DRAFT" || po.status === "APPROVED" || po.status === "SENT",
  );
  const inFlightCost = inFlight.reduce((sum, po) => sum + po.totalCost, 0);

  return (
    <PageShell variant="merchant" className="space-y-5">
      <header>
        <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--color-muted)]">
          merchant console · purchase orders
        </p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--color-ink)]">
          {t("발주 관리")}
        </h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--color-muted)]">
          {t("에이전트는 재고 규칙으로 초안(DRAFT)까지만 만듭니다. 승인·전송·입고는 점주 계정으로만 실행되고, 모든 단계가 감사 기록에 남습니다.")}
        </p>
      </header>

      {/* ── lifecycle rail ───────────────────────────────────────────────────── */}
      <section
        aria-label={t("발주 상태 흐름")}
        className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3"
      >
        <div className="flex items-stretch gap-1 overflow-x-auto pb-1">
          {STEPS.map((step, index) => {
            const count = counts[step.status];
            const active = count > 0;
            return (
              <div key={step.status} className="flex shrink-0 items-stretch gap-1">
                {index > 0 ? (
                  <span
                    aria-hidden
                    className="self-center px-0.5 text-sm text-[var(--color-line)]"
                  >
                    →
                  </span>
                ) : null}
                <div
                  className={cx(
                    "min-w-[7.25rem] rounded-xl border px-3 py-2 transition-colors",
                    active
                      ? "bg-[var(--color-surface-2)]"
                      : "border-[var(--color-line-soft)] bg-transparent",
                  )}
                  style={active ? { borderColor: `color-mix(in srgb, ${step.accent} 45%, transparent)` } : undefined}
                >
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--color-ink-dim)]">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: active ? step.accent : "var(--color-line)" }}
                    />
                    {t(step.label)}
                  </p>
                  <p
                    className="tnum mt-1 text-2xl font-semibold leading-none"
                    style={{ color: active ? step.accent : "var(--color-muted)" }}
                  >
                    {count}
                    <span className="ml-0.5 text-[11px] font-normal text-[var(--color-muted)]">{t("건")}</span>
                  </p>
                  <p className="mt-1 font-mono text-[9px] uppercase tracking-wider text-[var(--color-muted)]">
                    {step.status} · {t(step.hint)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--color-line-soft)] pt-2">
          <p className="tnum text-[11px] text-[var(--color-muted)]">
            {t("진행 중")} <span className="text-[var(--color-ink-dim)]">{inFlight.length}</span> ·{" "}
            {t("예상 금액")}{" "}
            <span className="text-[var(--color-ink-dim)]">{won(locale, inFlightCost)}</span>
            {counts.CANCELLED > 0 ? ` · ${t("취소")} ${counts.CANCELLED}` : null}
          </p>
          <div className="ml-auto">
            <MockNote>{t("공급사 전송과 입고는 이 프로토타입에서 모두 시뮬레이션입니다.")}</MockNote>
          </div>
        </div>
      </section>

      {/* ── purchase orders ──────────────────────────────────────────────────── */}
      <section className="space-y-3">
        <SectionHeading
          title={t("발주서")}
          subtitle={`${purchaseOrders.length} · ${t("최신순")}`}
          action={
            <LinkButton href="/merchant/operations" variant="secondary" size="sm">
              {t("품절 위험 보기")}
            </LinkButton>
          }
        />

        {purchaseOrders.length === 0 ? (
          <EmptyState
            title={t("아직 발주서가 없습니다.")}
            detail={t("운영 브리핑의 품절 위험 카드에서 '발주 초안 만들기'를 누르면 여기에 DRAFT가 생깁니다.")}
            action={
              <LinkButton href="/merchant/operations" variant="primary" size="sm">
                {t("운영 브리핑으로 이동")}
              </LinkButton>
            }
          />
        ) : (
          <div className="space-y-4">
            {purchaseOrders.map((po) => (
              <PoCard
                key={po.id}
                po={po}
                merchantUserId={DEMO_MERCHANT_USER_ID}
                merchantUserName={DEMO_MERCHANT_USER_NAME}
                locale={locale}
              />
            ))}
          </div>
        )}
      </section>
    </PageShell>
  );
}
