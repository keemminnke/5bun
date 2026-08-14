"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { HoldStatus } from "@/db/schema";
import { ConfidenceBreakdown, ConfidenceMeter } from "@/components/confidence";
import { HoldStatusPill } from "@/components/status";
import { freshnessLabel, mt, sourceLabel, statusDict } from "@/lib/i18n-merchant";
import { qty } from "@/lib/merchant/prose";
import {
  Badge,
  Button,
  Card,
  Chip,
  KeyValue,
  LinkButton,
  MockNote,
  SectionHeading,
  cx,
  formatKrw,
} from "@/components/ui";
import { formatDistanceKo } from "@/lib/geo";
import type { AvailabilityView } from "@/lib/inventory/availability";
import { formatClock, formatDuration, formatStamp } from "@/lib/time";
import type { HoldView, Locale } from "@/lib/types";

/** Statuses where the hold still holds units — the only ones with a live countdown. */
const ACTIVE_STATUSES: readonly HoldStatus[] = [
  "REQUESTED",
  "PENDING_MERCHANT",
  "CONFIRMED",
  "READY",
];

const ACTOR_LABELS: Record<string, string> = {
  CONSUMER_AGENT: "소비자 에이전트",
  MERCHANT_AGENT: "상점 에이전트",
  MERCHANT_USER: "점주",
  CUSTOMER_SERVICE_AGENT: "고객응대 에이전트",
  SYSTEM: "시스템",
};

const ACTOR_TONES: Record<string, "pink" | "info" | "neutral"> = {
  CONSUMER_AGENT: "pink",
  MERCHANT_AGENT: "pink",
  CUSTOMER_SERVICE_AGENT: "pink",
  MERCHANT_USER: "info",
  SYSTEM: "neutral",
};

const CONNECTOR_LABELS: Record<string, string> = {
  HEALTHY: "실시간 연동 정상",
  DEGRADED: "연동 불안정 — 매장 확인 권장",
  NONE: "실시간 연동 없음 — 매장 확인 필요",
};

export function ReservationView({
  hold,
  evidence,
  locale = "ko",
}: {
  hold: HoldView;
  evidence: AvailabilityView;
  locale?: Locale;
}) {
  const isActive = ACTIVE_STATUSES.includes(hold.status) && !hold.isExpired;
  const minutesLeft = useMinutesLeft(hold.expiresAt, hold.minutesLeft, isActive);
  const live = hold.store.connectorKind === "POS" && hold.store.connectorStatus === "HEALTHY";

  return (
    <div className="min-w-0 space-y-4">
      <StatusHero hold={hold} isActive={isActive} minutesLeft={minutesLeft} locale={locale} />
      <PickupCode hold={hold} locale={locale} />
      <StoreCard hold={hold} locale={locale} />
      <EvidenceCard hold={hold} evidence={evidence} live={live} locale={locale} />
      <TimelineCard hold={hold} locale={locale} />
      <FooterActions hold={hold} isActive={isActive} locale={locale} />
    </div>
  );
}

/* ─────────────────────────────────── countdown ──────────────────────────────── */

/**
 * Starts from the server-computed `minutesLeft` so the first client render matches the
 * HTML, then re-reads the wall clock every 30초.
 */
function useMinutesLeft(expiresAt: string, initialMinutes: number, active: boolean): number {
  const [minutes, setMinutes] = useState(initialMinutes);

  useEffect(() => {
    if (!active) return;
    const tick = () => {
      const remaining = (new Date(expiresAt).getTime() - Date.now()) / 60_000;
      setMinutes(Math.max(0, Math.round(remaining)));
    };
    tick();
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, [expiresAt, active]);

  return minutes;
}

function StatusHero({
  hold,
  isActive,
  minutesLeft,
  locale,
}: {
  hold: HoldView;
  isActive: boolean;
  minutesLeft: number;
  locale: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const deadlineText = isActive
    ? `${t("마감")} ${formatClock(locale, hold.expiresAt)} · ${walkLabel(locale, hold.walkingMinutes)}`
    : `${statusDict(locale).hold[hold.status]} · ${t("예약 마감")} ${formatStamp(locale, hold.expiresAt)}`;
  const countdownDone = !isActive || minutesLeft <= 0;

  return (
    <Card className="p-5 sm:p-6">
      <div
        data-testid="reservation-status"
        data-status={hold.status}
        className="flex flex-wrap items-center gap-2"
      >
        <HoldStatusPill status={hold.status} locale={locale} />
        {hold.extensionCount > 0 ? (
          <Badge tone="info">{`${t("연장")} ${hold.extensionCount}`}</Badge>
        ) : null}
        <Chip>{`${qty(locale, hold.quantity)} ${t("확보")}`}</Chip>
        <Chip className="font-mono">{hold.id}</Chip>
      </div>

      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[var(--color-ink)] sm:text-3xl">
        {hold.product.name}
      </h1>
      <p className="mt-1 text-sm text-[var(--color-ink-dim)]">
        {hold.product.brand} · {hold.product.color} · {hold.product.size} ·{" "}
        <span className="tnum">{formatKrw(hold.product.price)}</span>
      </p>

      <p
        data-testid="reservation-deadline"
        className="mt-4 text-lg font-semibold tracking-tight text-[var(--color-pink-bright)] sm:text-xl"
      >
        {deadlineText}
      </p>
      <p className="mt-1 text-sm text-[var(--color-muted)]">
        {hold.store.name} · {hold.store.address}
      </p>

      <div
        className={cx(
          "mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border px-4 py-3",
          countdownDone
            ? "border-[var(--color-line)] bg-[var(--color-surface-2)]"
            : "border-[color-mix(in_srgb,var(--color-pink)_32%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_9%,transparent)]",
        )}
      >
        <span className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
          {t("남은 시간")}
        </span>
        <span className="tnum text-xl font-semibold text-[var(--color-ink)]">
          {countdownDone ? t("만료됨") : formatDuration(locale, minutesLeft)}
        </span>
        <span className="text-xs text-[var(--color-muted)]">
          {countdownDone ? `${t("마감")} ${formatClock(locale, hold.expiresAt)}` : t("30초마다 갱신")}
        </span>
      </div>

      {hold.customerNote ? (
        <p className="mt-3 text-xs leading-relaxed text-[var(--color-muted)]">
          {t("남긴 메모")}: {hold.customerNote}
        </p>
      ) : null}
    </Card>
  );
}

/* ────────────────────────────────── pickup code ─────────────────────────────── */

function PickupCode({ hold, locale }: { hold: HoldView; locale: Locale }) {
  const t = (korean: string) => mt(locale, korean);
  return (
    <Card className="p-5">
      <p className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">{t("픽업 코드")}</p>
      <p
        data-testid="pickup-code"
        className="mt-2 rounded-xl border-2 border-[var(--color-pink)] bg-[color-mix(in_srgb,var(--color-pink)_10%,transparent)] px-3 py-4 text-center font-mono text-2xl font-bold tracking-[0.16em] text-[var(--color-pink-bright)] sm:text-4xl"
      >
        {hold.pickupCode}
      </p>
      <p className="mt-2 text-xs leading-relaxed text-[var(--color-muted)]">
        {t("카운터에서 이 코드를 보여주세요")}
        {hold.customerName ? ` · ${hold.customerName}` : ""}.
      </p>
    </Card>
  );
}

/* ─────────────────────────────────── store card ─────────────────────────────── */

function StoreCard({ hold, locale }: { hold: HoldView; locale: Locale }) {
  const t = (korean: string) => mt(locale, korean);
  return (
    <Card className="p-5">
      <SectionHeading title={t("픽업 매장")} subtitle={hold.store.name} />
      <dl className="mt-3 divide-y divide-[var(--color-line-soft)]">
        <KeyValue label={t("주소")}>{hold.store.address}</KeyValue>
        <KeyValue label={t("영업 시간")}>
          <span className="tnum">
            {hold.store.openTime} – {hold.store.closeTime}
          </span>
        </KeyValue>
        <KeyValue label={t("거리")}>
          <span className="tnum">
            {walkLabel(locale, hold.walkingMinutes)} · {formatDistanceKo(hold.distanceKm)}
          </span>
        </KeyValue>
        {hold.store.phone ? (
          <KeyValue label={t("전화")}>
            <a className="tnum text-[var(--color-pink-bright)]" href={`tel:${hold.store.phone}`}>
              {hold.store.phone}
            </a>
          </KeyValue>
        ) : null}
        <KeyValue label={t("재고 연동")}>
          {hold.store.connectorKind} ·{" "}
          {t(CONNECTOR_LABELS[hold.store.connectorStatus] ?? hold.store.connectorStatus)}
        </KeyValue>
      </dl>
    </Card>
  );
}

/* ───────────────────────────────── stock evidence ───────────────────────────── */

function EvidenceCard({
  hold,
  evidence,
  live,
  locale,
}: {
  hold: HoldView;
  evidence: AvailabilityView;
  live: boolean;
  locale: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  return (
    <Card className="p-5">
      <SectionHeading
        title={t("이 예약이 근거로 삼은 재고")}
        subtitle={t("상점 에이전트가 예약을 승인할 때 확인한 재고 데이터입니다.")}
      />

      <div className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-4">
        <ConfidenceMeter
          probability={evidence.pAvailable}
          bucket={evidence.confidence.bucket}
          freshnessLabel={freshnessLabel(locale, evidence.source, evidence.confidence.ageMinutes)}
          locale={locale}
          live={live}
        />
        <dl className="min-w-0 flex-1 basis-56 divide-y divide-[var(--color-line-soft)]">
          <KeyValue label={t("재고 출처")}>{sourceLabel(locale, evidence.source)}</KeyValue>
          <KeyValue label={t("마지막 확인")}>
            <span className="tnum">{formatStamp(locale, evidence.observedAt)}</span>{" "}
            <span className="text-[var(--color-muted)]">
              ({freshnessLabel(locale, evidence.source, evidence.confidence.ageMinutes)})
            </span>
          </KeyValue>
          <KeyValue label={t("매장 실물 재고")}>
            <span className="tnum">{qty(locale, evidence.onHand)}</span>
          </KeyValue>
          <KeyValue label={t("이 예약으로 확보")}>
            <span className="tnum text-[var(--color-pink-bright)]">{qty(locale, hold.quantity)}</span>
          </KeyValue>
          <KeyValue label={t("승인 판정")}>
            <span className="font-mono text-xs text-[var(--color-ink-dim)]">
              {hold.reason ?? "-"}
            </span>
          </KeyValue>
          <KeyValue label={t("예약 접수")}>
            <span className="tnum">{formatStamp(locale, hold.createdAt)}</span>
          </KeyValue>
        </dl>
      </div>

      <div className="mt-4">
        <ConfidenceBreakdown
          locale={locale}
          factors={evidence.confidence.factors}
          score={evidence.confidence.score}
          sourceLabel={evidence.confidence.sourceLabel}
          observedAtLabel={formatStamp(locale, evidence.observedAt)}
        />
      </div>

      {hold.reasonDetail ? (
        <p className="mt-3 border-l-2 border-[var(--color-pink)] pl-3 text-xs leading-relaxed text-[var(--color-ink-dim)]">
          {hold.reasonDetail}
        </p>
      ) : null}

      <div className="mt-3">
        <MockNote>
          {t("시연용 데이터입니다. 재고 수량과 확인 시각은 상점 시스템 조회 결과 그대로이며, AI가 만들어내지 않습니다.")}
        </MockNote>
      </div>
    </Card>
  );
}

/* ──────────────────────────────────── timeline ──────────────────────────────── */

function statusLabel(locale: Locale, status: string): string {
  return statusDict(locale).hold[status as HoldStatus] ?? status;
}

function TimelineCard({ hold, locale }: { hold: HoldView; locale: Locale }) {
  const t = (korean: string) => mt(locale, korean);
  return (
    <Card className="p-5">
      <SectionHeading title={t("예약 진행 기록")} subtitle={`${hold.events.length} · ${t("오래된 순")}`} />
      <ol data-testid="hold-timeline" className="mt-4 space-y-3">
        {hold.events.map((event) => (
          <li key={event.id} className="flex gap-3">
            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--color-pink)]" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Badge tone={ACTOR_TONES[event.actor] ?? "neutral"}>
                  {t(ACTOR_LABELS[event.actor] ?? event.actor)}
                </Badge>
                <span className="text-xs text-[var(--color-ink-dim)]">
                  {event.fromStatus && event.fromStatus !== event.toStatus
                    ? `${statusLabel(locale, event.fromStatus)} → ${statusLabel(locale, event.toStatus)}`
                    : statusLabel(locale, event.toStatus)}
                </span>
                <span className="tnum ml-auto shrink-0 text-[11px] text-[var(--color-muted)]">
                  {formatStamp(locale, event.createdAt)}
                </span>
              </div>
              {event.note ? (
                <p className="mt-1 text-xs leading-relaxed text-[var(--color-muted)]">
                  {event.note}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/* ───────────────────────────────── footer actions ───────────────────────────── */

function FooterActions({
  hold,
  isActive,
  locale,
}: {
  hold: HoldView;
  isActive: boolean;
  locale: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/holds/${hold.id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: "CANCELLED",
          actor: "CONSUMER_AGENT",
          note: t("고객이 예약 화면에서 직접 취소했습니다."),
        }),
      });
      const payload: unknown = await res.json();
      if (!res.ok) {
        const detail = payload as { error?: string };
        setError(detail.error ?? t("예약을 취소하지 못했습니다."));
        return;
      }
      setConfirming(false);
      router.refresh();
    } catch {
      setError(t("네트워크 오류로 예약을 취소하지 못했습니다."));
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <LinkButton href="/" variant="secondary">
          {t("다른 상품 더 찾기")}
        </LinkButton>
        {isActive && !confirming ? (
          <Button variant="danger" onClick={() => setConfirming(true)}>
            {t("예약 취소")}
          </Button>
        ) : null}
        {isActive && confirming ? (
          <>
            <Button variant="danger" onClick={cancel} disabled={pending}>
              {pending ? t("취소 중…") : t("네, 예약을 취소합니다")}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={pending}>
              {t("그대로 두기")}
            </Button>
          </>
        ) : null}
      </div>

      {error ? <p className="mt-3 text-xs text-[var(--color-low)]">{error}</p> : null}

      <p className="mt-3 text-[11px] leading-relaxed text-[var(--color-muted)]">
        {t("예약을 취소하면 확보해 둔 수량은 즉시 다시 판매 가능 상태가 됩니다. 시간 변경이 필요하면 고객응대 에이전트에게 물어보세요.")}
      </p>
    </Card>
  );
}

/** Minutes and walking time, spelled the way each language spells them. */
function walkLabel(locale: Locale, minutes: number): string {
  if (locale === "en") return `${minutes} min walk`;
  if (locale === "zh") return `步行 ${minutes} 分钟`;
  return `도보 ${minutes}분`;
}
