"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HoldStatusPill } from "@/components/status";
import { Button, Chip, EmptyState, LinkButton, SectionHeading, cx } from "@/components/ui";
import { mt } from "@/lib/i18n-merchant";
import type { Locale } from "@/lib/types";
import { formatClock, formatStamp } from "@/lib/time";
import type { HoldView, InventoryHealthRow } from "@/lib/types";

/**
 * The store side of the hold protocol: every reservation the merchant still has to
 * act on, with only the transitions its current status allows.
 *
 * Nothing here decides anything — each button posts to `/api/holds/[id]/transition`
 * and the server re-renders the queue. The one transition that moves physical stock
 * (`PICKED_UP`) also re-reads the inventory row afterwards so the callout can quote
 * the server's number instead of guessing it.
 */

type HoldStatusValue = HoldView["status"];

type QueueAction = {
  to: HoldStatusValue;
  label: string;
  pendingLabel: string;
  variant: "primary" | "secondary" | "danger" | "success";
};

const APPROVE_ACTIONS: QueueAction[] = [
  { to: "CONFIRMED", label: "승인", pendingLabel: "승인 중…", variant: "primary" },
  { to: "REJECTED", label: "거절", pendingLabel: "거절 중…", variant: "danger" },
];

/** The status machine, filtered down to what a store user may do by hand. */
const ACTIONS: Partial<Record<HoldStatusValue, QueueAction[]>> = {
  REQUESTED: APPROVE_ACTIONS,
  PENDING_MERCHANT: APPROVE_ACTIONS,
  CONFIRMED: [
    { to: "READY", label: "준비 완료", pendingLabel: "처리 중…", variant: "primary" },
    { to: "CANCELLED", label: "취소", pendingLabel: "취소 중…", variant: "danger" },
  ],
  READY: [
    { to: "PICKED_UP", label: "픽업 완료", pendingLabel: "처리 중…", variant: "primary" },
    { to: "CANCELLED", label: "취소", pendingLabel: "취소 중…", variant: "danger" },
  ],
};

const ACTIVE_STATUSES: readonly HoldStatusValue[] = [
  "REQUESTED",
  "PENDING_MERCHANT",
  "CONFIRMED",
  "READY",
];

const COMPLETED_LIMIT = 6;

type PickupCallout = {
  holdId: string;
  productName: string;
  /** On-hand read back from the server after the sale; null when the read failed. */
  onHand: number | null;
};

export function HoldQueue({
  holds,
  storeId,
  merchantUserId,
  locale = "ko",
}: {
  holds: HoldView[];
  storeId: string;
  merchantUserId: string;
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [callout, setCallout] = useState<PickupCallout | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  // The countdown starts from the server-rendered `minutesLeft` so hydration matches,
  // then ticks on its own every 30 seconds.
  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const busy = pendingKey !== null || refreshing;
  const active = holds.filter((hold) => ACTIVE_STATUSES.includes(hold.status));
  const completed = holds
    .filter((hold) => !ACTIVE_STATUSES.includes(hold.status))
    .slice(0, COMPLETED_LIMIT);

  async function readOnHand(productId: string): Promise<number | null> {
    try {
      const res = await fetch(`/api/merchant/inventory?storeId=${encodeURIComponent(storeId)}`, {
        cache: "no-store",
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { rows?: InventoryHealthRow[] };
      const row = data.rows?.find((item) => item.product.id === productId);
      return row ? row.onHand : null;
    } catch {
      return null;
    }
  }

  async function transition(hold: HoldView, action: QueueAction) {
    setPendingKey(`${hold.id}:${action.to}`);
    setError(null);
    try {
      const res = await fetch(`/api/holds/${encodeURIComponent(hold.id)}/transition`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to: action.to, merchantUserId }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? t("예약 상태를 변경하지 못했습니다."));
        return;
      }
      if (action.to === "PICKED_UP") {
        setCallout({
          holdId: hold.id,
          productName: hold.product.name,
          onHand: await readOnHand(hold.product.id),
        });
      }
      startTransition(() => router.refresh());
    } catch {
      setError(t("네트워크 오류로 요청을 보내지 못했습니다. 다시 시도해 주세요."));
    } finally {
      setPendingKey(null);
    }
  }

  return (
    <section className="space-y-3">
      <SectionHeading
        title={t("예약 처리 대기열")}
        subtitle={t("상태별로 지금 할 수 있는 처리만 표시됩니다. 픽업 완료만 실물 재고를 차감합니다.")}
        action={
          <Chip className="tnum">
            {`${t("처리 대기")} ${active.length} · ${t("완료")} ${holds.length - active.length}`}
          </Chip>
        }
      />

      {callout ? (
        <div
          data-testid="pickup-callout"
          className="animate-rise rounded-xl border border-[color-mix(in_srgb,var(--color-pink)_50%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_12%,transparent)] px-4 py-3"
        >
          <p className="text-[11px] uppercase tracking-wider text-[var(--color-pink-bright)]">
            픽업 완료 · {callout.productName}
          </p>
          <p className="mt-1 text-sm text-[var(--color-ink)]">
            {callout.onHand === null
              ? t("실물 재고가 차감되었습니다.")
              : `재고가 ${callout.onHand}개로 줄었습니다.`}{" "}
            운영 브리핑에서 발주 제안을 확인하세요.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <LinkButton href="/merchant/operations" size="sm">
              운영 브리핑 열기
            </LinkButton>
            <Button variant="ghost" size="sm" type="button" onClick={() => setCallout(null)}>
              닫기
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-[color-mix(in_srgb,var(--color-low)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-low)_10%,transparent)] px-3 py-2 text-xs text-[var(--color-low)]"
        >
          {error}
        </p>
      ) : null}

      {active.length === 0 ? (
        <EmptyState
          title={t("처리할 예약이 없습니다")}
          detail={t("새 예약이 들어오면 이곳에 상태별 처리 버튼과 함께 표시됩니다.")}
        />
      ) : (
        <ul className="space-y-2">
          {active.map((hold) => (
            <HoldCard
              locale={locale}
              key={hold.id}
              hold={hold}
              nowMs={nowMs}
              busy={busy}
              pendingKey={pendingKey}
              onAction={transition}
            />
          ))}
        </ul>
      )}

      {completed.length > 0 ? (
        <div className="space-y-2 pt-1">
          <p className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
            {t("최근 처리 완료")}
          </p>
          <ul className="space-y-1.5">
            {completed.map((hold) => (
              <li
                key={hold.id}
                data-testid="hold-queue-item"
                data-hold-id={hold.id}
                data-status={hold.status}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] px-3 py-2 text-[13px]"
              >
                <HoldStatusPill status={hold.status} locale={locale} />
                <span className="min-w-0 truncate text-[var(--color-ink-dim)]">
                  {hold.product.name}
                </span>
                <span className="tnum font-mono text-[11px] text-[var(--color-muted)]">
                  {hold.pickupCode}
                </span>
                <span className="tnum ml-auto text-[11px] text-[var(--color-muted)]">
                  {formatStamp(locale, hold.updatedAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function HoldCard({
  locale,
  hold,
  nowMs,
  busy,
  pendingKey,
  onAction,
}: {
  locale: Locale;
  hold: HoldView;
  nowMs: number | null;
  busy: boolean;
  pendingKey: string | null;
  onAction: (hold: HoldView, action: QueueAction) => void;
}) {
  const t = (korean: string) => mt(locale, korean);
  const actions = ACTIONS[hold.status] ?? [];
  const minutesLeft =
    nowMs === null
      ? hold.minutesLeft
      : Math.max(0, Math.round((new Date(hold.expiresAt).getTime() - nowMs) / 60_000));

  return (
    // A plain <li> rather than <Card>: the shared card does not forward data-* props,
    // and the E2E suite selects these rows by attribute.
    <li
      data-testid="hold-queue-item"
      data-hold-id={hold.id}
      data-status={hold.status}
      className={cx(
        "rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-3",
        "border-l-2",
        hold.status === "READY"
          ? "border-l-[var(--color-info)]"
          : hold.status === "PENDING_MERCHANT"
            ? "border-l-[var(--color-medium)]"
            : "border-l-[var(--color-pink)]",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <HoldStatusPill status={hold.status} locale={locale} />
        <span className="tnum rounded-md border border-[color-mix(in_srgb,var(--color-pink)_45%,transparent)] px-2 py-0.5 font-mono text-[12px] tracking-widest text-[var(--color-pink-bright)]">
          {hold.pickupCode}
        </span>
        <span
          className={cx(
            "tnum ml-auto text-[12px]",
            minutesLeft <= 30
              ? "text-[var(--color-low)]"
              : minutesLeft <= 60
                ? "text-[var(--color-medium)]"
                : "text-[var(--color-muted)]",
          )}
        >
          {formatRemaining(minutesLeft)}
        </span>
      </div>

      <p className="mt-2 text-sm font-semibold text-[var(--color-ink)]">
        {hold.product.name}
        <span className="tnum ml-1.5 text-xs font-normal text-[var(--color-muted)]">
          {hold.quantity}개
        </span>
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <Chip>{hold.product.size}</Chip>
        <Chip>{hold.product.color}</Chip>
        <Chip className="font-mono">{hold.product.sku}</Chip>
      </div>

      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-0.5 text-[12px] text-[var(--color-muted)] sm:grid-cols-2">
        <div className="flex gap-1.5">
          <dt>{t("고객")}</dt>
          <dd className="text-[var(--color-ink-dim)]">{hold.customerName ?? t("이름 미기재")}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>{t("픽업 마감")}</dt>
          <dd className="tnum text-[var(--color-ink-dim)]">
            {formatClock(locale, hold.expiresAt)}까지
            {hold.extensionCount > 0 ? ` · ${hold.extensionCount}회 연장` : ""}
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt>{t("요청")}</dt>
          <dd className="tnum text-[var(--color-ink-dim)]">{formatStamp(locale, hold.createdAt)}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt>{t("예약 ID")}</dt>
          <dd className="truncate font-mono text-[11px] text-[var(--color-ink-dim)]">{hold.id}</dd>
        </div>
      </dl>

      {hold.customerNote ? (
        <p className="mt-2 rounded-md bg-[var(--color-surface-2)] px-2 py-1.5 text-[12px] text-[var(--color-ink-dim)]">
          고객 메모 · {hold.customerNote}
        </p>
      ) : null}

      {actions.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {actions.map((action) => {
            const pending = pendingKey === `${hold.id}:${action.to}`;
            return (
              <Button
                key={action.to}
                type="button"
                size="sm"
                variant={action.variant}
                data-testid="hold-action"
                data-to={action.to}
                data-hold-id={hold.id}
                disabled={busy}
                onClick={() => onAction(hold, action)}
                className="min-w-[6.5rem] flex-1 sm:flex-none"
              >
                {/* The label repeats `data-to` so selectors that look for a descendant
                    carrying the target status resolve to this button. */}
                <span data-to={action.to}>{pending ? t(action.pendingLabel) : t(action.label)}</span>
              </Button>
            );
          })}
        </div>
      ) : null}
    </li>
  );
}

function formatRemaining(minutes: number): string {
  if (minutes <= 0) return "시간 만료";
  if (minutes < 60) return `${minutes}분 남음`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}시간 남음` : `${hours}시간 ${rest}분 남음`;
}
