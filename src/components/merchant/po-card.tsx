"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { PoStatusPill, SimulatedTag } from "@/components/status";
import { mt, statusDict } from "@/lib/i18n-merchant";
import { coverLabel, days, perDay, qty, won } from "@/lib/merchant/prose";
import { Button, Chip, KeyValue, MockNote, cx } from "@/components/ui";
import { formatStamp, seoulHhMm } from "@/lib/time";
import type { Locale, PurchaseOrderView } from "@/lib/types";

type PoStatus = PurchaseOrderView["status"];
type PoAction = "approve" | "send" | "receive" | "cancel";

const ACTIONS_BY_STATUS: Record<PoStatus, PoAction[]> = {
  DRAFT: ["approve", "cancel"],
  APPROVED: ["send", "cancel"],
  SENT: ["receive"],
  RECEIVED: [],
  CANCELLED: [],
};

const ACTION_LABELS: Record<PoAction, { idle: string; pending: string; done: string }> = {
  approve: { idle: "승인", pending: "승인 처리 중…", done: "승인 완료" },
  send: { idle: "발주 전송 (모의)", pending: "전송 중…", done: "전송 완료" },
  receive: { idle: "입고 처리 (모의)", pending: "입고 처리 중…", done: "입고 완료" },
  cancel: { idle: "발주 취소", pending: "취소 중…", done: "취소 완료" },
};

const ACTOR_LABELS: Record<string, string> = {
  MERCHANT_AGENT: "상점 에이전트",
  MERCHANT_USER: "점주",
  SYSTEM: "시스템",
};

const PROPOSED_BY_LABELS: Record<string, string> = {
  MERCHANT_AGENT: "5BUN 발주 에이전트 (AI 제안)",
  MERCHANT_USER: "점주 직접 작성",
  SYSTEM: "시스템",
};

function statusLabel(locale: Locale, status: string | null): string {
  if (!status) return mt(locale, "신규");
  return statusDict(locale).po[status as PoStatus] ?? status;
}

const FALLBACK_ERROR = "발주 상태를 변경하지 못했습니다.";

function readErrorMessage(payload: unknown): string {
  if (typeof payload === "object" && payload !== null && "error" in payload) {
    const message = (payload as { error: unknown }).error;
    if (typeof message === "string" && message.length > 0) return message;
  }
  return FALLBACK_ERROR;
}

/**
 * One purchase order, from AI draft to simulated receiving.
 *
 * The card is a client component on purpose: every lifecycle action is a POST to
 * `/api/purchase-orders/[id]/[action]` followed by `router.refresh()`, so the server
 * component above it re-reads the row and the status rail updates with it.
 */
export function PoCard({
  po,
  merchantUserId,
  merchantUserName,
  locale = "ko",
}: {
  po: PurchaseOrderView;
  merchantUserId: string;
  merchantUserName: string;
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const n = (count: number) => qty(locale, count);
  const money = (value: number) => won(locale, value);
  const stamp = (iso: string) => (locale === "ko" ? formatStamp(locale, iso) : seoulHhMm(iso));
  const router = useRouter();
  const [pendingAction, setPendingAction] = useState<PoAction | null>(null);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<PoAction | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const busy = pendingAction !== null || refreshing;
  const actions = ACTIONS_BY_STATUS[po.status];
  const evidence = po.evidence;
  const receivedEvent = po.events.find((event) => event.toStatus === "RECEIVED") ?? null;
  const isClosed = po.status === "CANCELLED";

  async function runAction(action: PoAction) {
    setPendingAction(action);
    setError(null);
    try {
      const response = await fetch(`/api/purchase-orders/${po.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchantUserId,
          reason: action === "cancel" ? cancelReason.trim() : undefined,
        }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        setError(readErrorMessage(payload));
        return;
      }
      setLastAction(action);
      startTransition(() => router.refresh());
    } catch {
      setError(t("네트워크 오류로 요청을 보내지 못했습니다. 다시 시도해 주세요."));
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <article
      data-testid="po-card"
      data-po-id={po.id}
      data-status={po.status}
      className={cx(
        "rounded-2xl border bg-[var(--color-surface)]",
        po.status === "DRAFT"
          ? "border-[color-mix(in_srgb,var(--color-pink)_38%,transparent)]"
          : "border-[var(--color-line)]",
        isClosed && "opacity-60",
      )}
    >
      {/* ── header ─────────────────────────────────────────────────────────── */}
      <header className="flex flex-wrap items-start gap-x-3 gap-y-2 border-b border-[var(--color-line-soft)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-[15px] font-semibold text-[var(--color-ink)]">
              {po.supplierName}
            </h3>
            <Chip>{`${t("리드타임")} ${days(locale, po.leadTimeDays)}`}</Chip>
          </div>
          <p className="tnum mt-1 truncate font-mono text-[11px] text-[var(--color-muted)]">
            {po.id} · {t("생성")} {stamp(po.createdAt)}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {po.status === "SENT" || po.status === "RECEIVED" ? <SimulatedTag /> : null}
          <PoStatusPill status={po.status} locale={locale} />
        </div>
      </header>

      <div className="space-y-4 px-4 py-4">
        {/* ── who proposed, who approved ───────────────────────────────────── */}
        <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          <KeyValue label={t("제안")}>
            {t(PROPOSED_BY_LABELS[po.proposedBy] ?? po.proposedBy)}
          </KeyValue>
          <KeyValue label={t("승인")}>
            {po.approvedBy ? (
              <span>
                {po.approvedBy === merchantUserId ? merchantUserName : po.approvedBy}
                {po.approvedAt ? (
                  <span className="tnum ml-1 text-[11px] text-[var(--color-muted)]">
                    {formatStamp(locale, po.approvedAt)}
                  </span>
                ) : null}
              </span>
            ) : (
              <span className="text-[var(--color-medium)]">{t("점주 승인 대기")}</span>
            )}
          </KeyValue>
        </dl>

        {/* ── items ────────────────────────────────────────────────────────── */}
        <div className="overflow-x-auto rounded-xl border border-[var(--color-line-soft)]">
          <table className="w-full min-w-[19rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] text-[10px] uppercase tracking-wider text-[var(--color-muted)]">
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("상품")}
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  {t("수량")}
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  {t("단가")}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t("금액")}
                </th>
              </tr>
            </thead>
            <tbody>
              {po.items.map((item) => (
                <tr key={item.id} className="border-b border-[var(--color-line-soft)] last:border-0">
                  <td className="px-3 py-2">
                    <p className="text-[13px] font-medium text-[var(--color-ink)]">
                      {item.productName}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                      {item.color} · {item.size}
                    </p>
                  </td>
                  <td className="tnum px-2 py-2 text-right text-[13px] text-[var(--color-ink)]">
                    {n(item.quantity)}
                  </td>
                  <td className="tnum px-2 py-2 text-right text-[13px] text-[var(--color-ink-dim)]">
                    {money(item.unitCost)}
                  </td>
                  <td className="tnum px-3 py-2 text-right text-[13px] font-medium text-[var(--color-ink)]">
                    {money(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-[var(--color-line)] bg-[var(--color-bg-soft)]">
                <td className="px-3 py-2 text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
                  {t("합계")}
                </td>
                <td colSpan={3} className="tnum px-3 py-2 text-right text-[15px] font-semibold text-[var(--color-ink)]">
                  {money(po.totalCost)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* ── AI evidence ──────────────────────────────────────────────────── */}
        <details
          open={po.status === "DRAFT"}
          className="group rounded-xl border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] px-3 py-2"
        >
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-xs text-[var(--color-ink-dim)]">
            <span className="rounded bg-[var(--color-surface-3)] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-[var(--color-muted)]">
              {t("ai 근거")}
            </span>
            <span className="group-open:hidden">{t("계산 근거 보기")}</span>
            <span className="hidden group-open:inline">{t("계산 근거 접기")}</span>
          </summary>

          <p className="mt-2 text-[13px] leading-relaxed text-[var(--color-ink-dim)]">
            {po.suggestedReason}
          </p>

          {evidence ? (
            <>
              <p
                data-testid="po-formula"
                className="tnum mt-2 break-words rounded-lg border border-[var(--color-line-soft)] bg-[var(--color-surface)] px-2.5 py-2 font-mono text-[11px] leading-relaxed text-[var(--color-pink-bright)]"
              >
                {evidence.formula}
              </p>
              <dl className="mt-2 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                <KeyValue label={t("실물 재고")}>
                  <span className="tnum">{n(evidence.onHand)}</span>
                </KeyValue>
                <KeyValue label={t("예약")}>
                  <span className="tnum">{n(evidence.reserved)}</span>
                </KeyValue>
                <KeyValue label={t("구매 가능")}>
                  <span className="tnum">{n(evidence.available)}</span>
                </KeyValue>
                <KeyValue label={t("재주문점")}>
                  <span className="tnum">{n(evidence.reorderPoint)}</span>
                </KeyValue>
                <KeyValue label={t("안전재고")}>
                  <span className="tnum">{n(evidence.safetyStock)}</span>
                </KeyValue>
                <KeyValue label={t("목표재고")}>
                  <span className="tnum">{n(evidence.targetStock)}</span>
                </KeyValue>
                <KeyValue label={`${t("판매 속도")} (${days(locale, evidence.velocityWindowDays)})`}>
                  <span className="tnum">{perDay(locale, evidence.salesVelocityPerDay)}</span>
                </KeyValue>
                <KeyValue label={t("재고 소진 예상")}>
                  <span className="tnum">
                    {evidence.daysOfCover === null
                      ? t("판매 이력 없음")
                      : coverLabel(locale, evidence.daysOfCover)}
                  </span>
                </KeyValue>
                <KeyValue label={t("공급 리드타임")}>
                  <span className="tnum">{days(locale, evidence.leadTimeDays)}</span>
                </KeyValue>
                <KeyValue label={t("최소 발주 수량")}>
                  <span className="tnum">{n(evidence.minimumOrderQuantity)}</span>
                </KeyValue>
                <KeyValue label={t("제안 수량")}>
                  <span className="tnum font-semibold text-[var(--color-ink)]">
                    {n(evidence.suggestedQuantity)}
                  </span>
                </KeyValue>
                <KeyValue label={t("예상 금액")}>
                  <span className="tnum">{money(evidence.estimatedCost)}</span>
                </KeyValue>
              </dl>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
                {t("수량과 금액은 재주문 규칙과 판매 기록으로 서버가 계산했습니다. AI는 이 숫자를 문장으로 옮길 뿐 만들어내지 않습니다.")}{" "}
                {t("계산 시각")} {stamp(evidence.computedAt)}.
              </p>
            </>
          ) : (
            <p className="mt-2 text-[11px] text-[var(--color-muted)]">
              {t("이 발주서에는 저장된 계산 근거가 없습니다.")}
            </p>
          )}
        </details>

        {/* ── lifecycle banners ────────────────────────────────────────────── */}
        {po.status === "DRAFT" ? (
          <div className="rounded-xl border border-[color-mix(in_srgb,var(--color-pink)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_8%,transparent)] px-3 py-2.5">
            <p className="text-xs font-semibold text-[var(--color-pink-bright)]">
              {t("점주 승인 필요 — AI는 초안까지만 만듭니다.")}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--color-ink-dim)]">
              {t("승인 시 점주 권한을 확인합니다. 승인 주체")} {merchantUserName} ·{" "}
              <span className="font-mono">{merchantUserId}</span> · OWNER.{" "}
              {t("승인하면 아래 금액의 발주가 확정되고, 승인한 계정과 시각이 감사 기록에 남습니다.")}{" "}
              <span className="tnum font-medium text-[var(--color-ink)]">
                {money(po.totalCost)}
              </span>
            </p>
          </div>
        ) : null}

        {po.status === "SENT" && po.sentAt ? (
          <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 py-2.5">
            <p className="text-xs font-semibold text-[var(--color-ink)]">
              {t("공급사 전송됨 (시뮬레이션)")}
            </p>
            <p className="tnum mt-1 text-[11px] leading-relaxed text-[var(--color-ink-dim)]">
              {stamp(po.sentAt)} · {po.supplierName}.{" "}
              {t("발주서를 보낸 것으로 처리했습니다. 실제 메일·EDI·API 호출은 일어나지 않았습니다.")}
            </p>
          </div>
        ) : null}

        {po.status === "RECEIVED" ? (
          <div className="rounded-xl border border-[color-mix(in_srgb,var(--color-high)_38%,transparent)] bg-[color-mix(in_srgb,var(--color-high)_10%,transparent)] px-3 py-2.5">
            <p className="text-xs font-semibold text-[var(--color-high)]">
              {t("입고 처리 완료 (모의) — 실물 재고와 마지막 확인 시각이 함께 바뀌었습니다.")}
            </p>
            <ul className="tnum mt-1.5 space-y-0.5 text-[11px] text-[var(--color-ink-dim)]">
              {po.items.map((item) => (
                <li key={item.id}>
                  {item.productName} · {t("실물 재고")} +{item.quantity}
                </li>
              ))}
              {po.receivedAt ? (
                <li>
                  {t("재고 확인 시각")} → {stamp(po.receivedAt)} · {t("출처")} AGENT_RECEIVING
                </li>
              ) : null}
            </ul>
            {receivedEvent?.note ? (
              <p className="tnum mt-1.5 break-words rounded-lg bg-[var(--color-surface)] px-2 py-1.5 font-mono text-[10px] text-[var(--color-muted)]">
                {receivedEvent.note}
              </p>
            ) : null}
            <Link
              href="/merchant"
              className="mt-2 inline-block text-[11px] font-medium text-[var(--color-pink-bright)] underline underline-offset-2"
            >
              {t("재고 현황에서 확인하기")}
            </Link>
          </div>
        ) : null}

        {/* ── actions ──────────────────────────────────────────────────────── */}
        {actions.length > 0 ? (
          <div className="space-y-2">
            {actions.includes("cancel") ? (
              <label className="block">
                <span className="text-[11px] text-[var(--color-muted)]">{t("취소 사유 (선택)")}</span>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(event) => setCancelReason(event.target.value)}
                  disabled={busy}
                  placeholder={t("예: 다음 주 시즌 상품으로 대체")}
                  className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-bg-soft)] px-2.5 py-1.5 text-[13px] text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-pink)] focus:outline-none disabled:opacity-50"
                />
              </label>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {actions.map((action) => (
                <Button
                  key={action}
                  type="button"
                  data-testid="po-action"
                  data-action={action}
                  variant={action === "cancel" ? "danger" : "primary"}
                  size="md"
                  className={action === "cancel" ? "" : "flex-1 sm:flex-none"}
                  disabled={busy}
                  onClick={() => void runAction(action)}
                >
                  {t(pendingAction === action ? ACTION_LABELS[action].pending : ACTION_LABELS[action].idle)}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        {lastAction && !error ? (
          <p
            className={cx(
              "rounded-lg px-3 py-2 text-[11px] leading-relaxed",
              lastAction === "cancel"
                ? "bg-[var(--color-surface-2)] text-[var(--color-ink-dim)]"
                : "bg-[color-mix(in_srgb,var(--color-high)_12%,transparent)] text-[var(--color-high)]",
            )}
          >
            {t(ACTION_LABELS[lastAction].done)}
            {lastAction === "approve"
              ? ` — ${merchantUserName}. ${t("다음 단계는 공급사 전송입니다.")}`
              : null}
            {lastAction === "send"
              ? ` — ${t("공급사 전송을 시뮬레이션했습니다. 실제로 나간 메일은 없습니다.")}`
              : null}
            {lastAction === "receive"
              ? ` — ${t("실물 재고가 늘고 재고 확인 시각이 방금으로 갱신되었습니다.")}`
              : null}
            {refreshing ? ` (${t("화면 갱신 중…")})` : null}
          </p>
        ) : null}

        {error ? (
          <p className="rounded-lg border border-[color-mix(in_srgb,var(--color-low)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-low)_10%,transparent)] px-3 py-2 text-[11px] leading-relaxed text-[var(--color-low)]">
            {error}
          </p>
        ) : null}

        {/* ── audit timeline ───────────────────────────────────────────────── */}
        <section>
          <h4 className="text-[11px] font-medium uppercase tracking-wider text-[var(--color-muted)]">
            {t("감사 기록")}
          </h4>
          <ol className="mt-2 space-y-2.5 border-l border-[var(--color-line)] pl-4">
            {po.events.map((event) => (
              <li key={event.id} className="relative">
                <span
                  className={cx(
                    "absolute -left-5 top-1.5 h-1.5 w-1.5 rounded-full",
                    event.actor === "MERCHANT_USER"
                      ? "bg-[var(--color-pink)]"
                      : "bg-[var(--color-line)]",
                  )}
                />
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-[11px] font-medium text-[var(--color-ink-dim)]">
                    {t(ACTOR_LABELS[event.actor] ?? event.actor)}
                  </span>
                  {event.actorUserId ? (
                    <span className="font-mono text-[10px] text-[var(--color-muted)]">
                      {event.actorUserId}
                    </span>
                  ) : null}
                  <span className="tnum text-[11px] text-[var(--color-muted)]">
                    {statusLabel(locale, event.fromStatus)} → {statusLabel(locale, event.toStatus)}
                  </span>
                  <span className="tnum ml-auto text-[10px] text-[var(--color-muted)]">
                    {stamp(event.createdAt)}
                  </span>
                </div>
                {event.note ? (
                  <p className="mt-0.5 break-words text-[11px] leading-relaxed text-[var(--color-muted)]">
                    {event.note}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </section>

        <MockNote>
          {po.transportMode === "SIMULATED"
            ? t("공급사 전송과 입고는 시뮬레이션입니다. 실제 거래는 발생하지 않습니다.")
            : `${t("전송 방식")} ${po.transportMode}.`}
        </MockNote>
      </div>
    </article>
  );
}
