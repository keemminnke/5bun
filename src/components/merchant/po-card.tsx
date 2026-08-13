"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { PO_STATUS_LABELS, PoStatusPill, SimulatedTag } from "@/components/status";
import { Button, Chip, KeyValue, MockNote, cx, formatKrw } from "@/components/ui";
import { formatDateTimeKo } from "@/lib/time";
import type { PurchaseOrderView } from "@/lib/types";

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

function statusLabel(status: string | null): string {
  if (!status) return "신규";
  return PO_STATUS_LABELS[status as PoStatus] ?? status;
}

function readErrorMessage(payload: unknown): string {
  if (typeof payload === "object" && payload !== null && "error" in payload) {
    const message = (payload as { error: unknown }).error;
    if (typeof message === "string" && message.length > 0) return message;
  }
  return "발주 상태를 변경하지 못했습니다.";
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
}: {
  po: PurchaseOrderView;
  merchantUserId: string;
  merchantUserName: string;
}) {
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
      setError("네트워크 오류로 요청을 보내지 못했습니다. 다시 시도해 주세요.");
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
            <Chip>리드타임 {po.leadTimeDays}일</Chip>
          </div>
          <p className="tnum mt-1 truncate font-mono text-[11px] text-[var(--color-muted)]">
            {po.id} · 생성 {formatDateTimeKo(po.createdAt)}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {po.status === "SENT" || po.status === "RECEIVED" ? <SimulatedTag /> : null}
          <PoStatusPill status={po.status} />
        </div>
      </header>

      <div className="space-y-4 px-4 py-4">
        {/* ── who proposed, who approved ───────────────────────────────────── */}
        <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          <KeyValue label="제안">
            {PROPOSED_BY_LABELS[po.proposedBy] ?? po.proposedBy}
          </KeyValue>
          <KeyValue label="승인">
            {po.approvedBy ? (
              <span>
                {po.approvedBy === merchantUserId ? merchantUserName : po.approvedBy}
                {po.approvedAt ? (
                  <span className="tnum ml-1 text-[11px] text-[var(--color-muted)]">
                    {formatDateTimeKo(po.approvedAt)}
                  </span>
                ) : null}
              </span>
            ) : (
              <span className="text-[var(--color-medium)]">점주 승인 대기</span>
            )}
          </KeyValue>
        </dl>

        {/* ── items ────────────────────────────────────────────────────────── */}
        <div className="overflow-x-auto rounded-xl border border-[var(--color-line-soft)]">
          <table className="w-full min-w-[19rem] border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] text-[10px] uppercase tracking-wider text-[var(--color-muted)]">
                <th scope="col" className="px-3 py-2 font-medium">
                  상품
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  수량
                </th>
                <th scope="col" className="px-2 py-2 text-right font-medium">
                  단가
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  금액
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
                    {item.quantity}개
                  </td>
                  <td className="tnum px-2 py-2 text-right text-[13px] text-[var(--color-ink-dim)]">
                    {formatKrw(item.unitCost)}
                  </td>
                  <td className="tnum px-3 py-2 text-right text-[13px] font-medium text-[var(--color-ink)]">
                    {formatKrw(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-[var(--color-line)] bg-[var(--color-bg-soft)]">
                <td className="px-3 py-2 text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
                  합계
                </td>
                <td colSpan={3} className="tnum px-3 py-2 text-right text-[15px] font-semibold text-[var(--color-ink)]">
                  {formatKrw(po.totalCost)}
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
              ai 근거
            </span>
            <span className="group-open:hidden">계산 근거 보기</span>
            <span className="hidden group-open:inline">계산 근거 접기</span>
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
                <KeyValue label="실물 재고">
                  <span className="tnum">{evidence.onHand}개</span>
                </KeyValue>
                <KeyValue label="예약">
                  <span className="tnum">{evidence.reserved}개</span>
                </KeyValue>
                <KeyValue label="구매 가능">
                  <span className="tnum">{evidence.available}개</span>
                </KeyValue>
                <KeyValue label="재주문점">
                  <span className="tnum">{evidence.reorderPoint}개</span>
                </KeyValue>
                <KeyValue label="안전재고">
                  <span className="tnum">{evidence.safetyStock}개</span>
                </KeyValue>
                <KeyValue label="목표재고">
                  <span className="tnum">{evidence.targetStock}개</span>
                </KeyValue>
                <KeyValue label={`판매 속도(${evidence.velocityWindowDays}일)`}>
                  <span className="tnum">{evidence.salesVelocityPerDay}개/일</span>
                </KeyValue>
                <KeyValue label="재고 소진 예상">
                  <span className="tnum">
                    {evidence.daysOfCover === null ? "판매 이력 없음" : `약 ${evidence.daysOfCover}일 후`}
                  </span>
                </KeyValue>
                <KeyValue label="공급 리드타임">
                  <span className="tnum">{evidence.leadTimeDays}일</span>
                </KeyValue>
                <KeyValue label="최소 발주 수량">
                  <span className="tnum">{evidence.minimumOrderQuantity}개</span>
                </KeyValue>
                <KeyValue label="제안 수량">
                  <span className="tnum font-semibold text-[var(--color-ink)]">
                    {evidence.suggestedQuantity}개
                  </span>
                </KeyValue>
                <KeyValue label="예상 금액">
                  <span className="tnum">{formatKrw(evidence.estimatedCost)}</span>
                </KeyValue>
              </dl>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
                수량·금액은 재주문 규칙과 판매 기록으로 서버가 계산했습니다. AI는 이 숫자를 문장으로
                옮길 뿐 만들어내지 않습니다. 계산 시각 {formatDateTimeKo(evidence.computedAt)}.
              </p>
            </>
          ) : (
            <p className="mt-2 text-[11px] text-[var(--color-muted)]">
              이 발주서에는 저장된 계산 근거가 없습니다.
            </p>
          )}
        </details>

        {/* ── lifecycle banners ────────────────────────────────────────────── */}
        {po.status === "DRAFT" ? (
          <div className="rounded-xl border border-[color-mix(in_srgb,var(--color-pink)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_8%,transparent)] px-3 py-2.5">
            <p className="text-xs font-semibold text-[var(--color-pink-bright)]">
              점주 승인 필요 — AI는 초안까지만 만듭니다.
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--color-ink-dim)]">
              승인 시 점주 권한을 확인합니다. 승인 주체 {merchantUserName} ·{" "}
              <span className="font-mono">{merchantUserId}</span> · OWNER. 승인하면{" "}
              <span className="tnum font-medium text-[var(--color-ink)]">
                {formatKrw(po.totalCost)}
              </span>{" "}
              규모의 발주가 확정되고 계정과 시각이 감사 기록에 남습니다.
            </p>
          </div>
        ) : null}

        {po.status === "SENT" && po.sentAt ? (
          <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 py-2.5">
            <p className="text-xs font-semibold text-[var(--color-ink)]">
              공급사 전송됨 (시뮬레이션)
            </p>
            <p className="tnum mt-1 text-[11px] leading-relaxed text-[var(--color-ink-dim)]">
              {formatDateTimeKo(po.sentAt)} · {po.supplierName} 앞으로 발주서를 보낸 것으로
              처리했습니다. 실제 메일·EDI·API 호출은 일어나지 않았습니다.
            </p>
          </div>
        ) : null}

        {po.status === "RECEIVED" ? (
          <div className="rounded-xl border border-[color-mix(in_srgb,var(--color-high)_38%,transparent)] bg-[color-mix(in_srgb,var(--color-high)_10%,transparent)] px-3 py-2.5">
            <p className="text-xs font-semibold text-[var(--color-high)]">
              입고 처리 완료 (모의) — 실물 재고와 마지막 확인 시각이 함께 바뀌었습니다.
            </p>
            <ul className="tnum mt-1.5 space-y-0.5 text-[11px] text-[var(--color-ink-dim)]">
              {po.items.map((item) => (
                <li key={item.id}>
                  {item.productName} 실물 재고 +{item.quantity}개
                </li>
              ))}
              {po.receivedAt ? (
                <li>
                  재고 확인 시각 → {formatDateTimeKo(po.receivedAt)} · 출처 AGENT_RECEIVING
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
              재고 현황에서 확인하기
            </Link>
          </div>
        ) : null}

        {/* ── actions ──────────────────────────────────────────────────────── */}
        {actions.length > 0 ? (
          <div className="space-y-2">
            {actions.includes("cancel") ? (
              <label className="block">
                <span className="text-[11px] text-[var(--color-muted)]">취소 사유 (선택)</span>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(event) => setCancelReason(event.target.value)}
                  disabled={busy}
                  placeholder="예: 다음 주 시즌 상품으로 대체"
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
                  {pendingAction === action ? ACTION_LABELS[action].pending : ACTION_LABELS[action].idle}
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
            {ACTION_LABELS[lastAction].done}
            {lastAction === "approve"
              ? ` — ${merchantUserName} 계정으로 승인했습니다. 다음 단계는 공급사 전송입니다.`
              : null}
            {lastAction === "send"
              ? " — 공급사 전송을 시뮬레이션했습니다. 실제로 나간 메일은 없습니다."
              : null}
            {lastAction === "receive"
              ? " — 실물 재고가 늘고 재고 확인 시각이 방금으로 갱신되었습니다."
              : null}
            {refreshing ? " (화면 갱신 중…)" : null}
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
            감사 기록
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
                    {ACTOR_LABELS[event.actor] ?? event.actor}
                  </span>
                  {event.actorUserId ? (
                    <span className="font-mono text-[10px] text-[var(--color-muted)]">
                      {event.actorUserId}
                    </span>
                  ) : null}
                  <span className="tnum text-[11px] text-[var(--color-muted)]">
                    {statusLabel(event.fromStatus)} → {statusLabel(event.toStatus)}
                  </span>
                  <span className="tnum ml-auto text-[10px] text-[var(--color-muted)]">
                    {formatDateTimeKo(event.createdAt)}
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
            ? "공급사 전송과 입고는 시뮬레이션입니다. 실제 거래는 발생하지 않습니다."
            : `전송 방식 ${po.transportMode}.`}
        </MockNote>
      </div>
    </article>
  );
}
