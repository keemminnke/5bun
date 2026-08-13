"use client";

import { useState } from "react";
import { ConfidenceBreakdown, StockLine } from "@/components/confidence";
import { VerificationBadge } from "@/components/verification";
import { Badge, Button, Card, Chip, cx, formatKrw } from "@/components/ui";
import { colorLabel } from "@/lib/labels";
import { freshnessLabel, sourceLabel } from "@/lib/i18n-merchant";
import { formatDistanceKo } from "@/lib/geo";
import { formatClockKo, formatDateTimeKo, seoulHhMm } from "@/lib/time";
import type { Offer, SearchIntent, SubstituteOffer } from "@/lib/types";

/**
 * The result card. Reading order is deliberate: what it is → how sure we are it is
 * really there → how fresh that belief is → what it costs. Price is the least
 * prominent number on the card, because a price nobody can buy is worthless.
 *
 * A gift request may need more than one unit ("two coworkers"), so the card also owns
 * the quantity stepper. Its ceiling is the *server-computed* available quantity — the
 * UI never offers to reserve stock the server did not confirm.
 */

type Lang = SearchIntent["language"];

/** Second argument is the quantity picked in the stepper (1 for substitutes). */
type HoldHandler = (offer: Offer, quantity: number) => void;

/** Nobody walks 5 minutes to buy eleven keyrings; the demo caps a single hold at 5. */
const MAX_HOLD_QUANTITY = 5;

const CARD_COPY = {
  ko: {
    quantity: "수량",
    decrease: "수량 줄이기",
    increase: "수량 늘리기",
    maxUnits: (max: number) => `가용 ${max}개까지`,
    hold: "이 상점에 예약하기",
    holdMany: (qty: number) => `이 상점에 ${qty}개 예약하기`,
    holdPending: "상점 에이전트 확인 중…",
    holdBlocked: "지금은 예약할 수 없습니다.",
    walk: (minutes: number) => `도보 ${minutes}분`,
    openNow: (closesAt: string) => `지금 영업 중 · ${closesAt} 마감`,
    closed: (opensAt: string) => `영업 종료 · ${opensAt} 오픈`,
    noSync: "실시간 연동 없음 — 매장 확인 필요",
    livePos: "실시간 POS 연동",
    degraded: "연동 불안정 · 점주 확인 기반",
    noConnector: "실시간 연동 없음",
    substituteHold: "이 상품으로 예약하기",
    substitutePending: "확인 중…",
    kept: "유지",
    relaxed: "변경",
  },
  en: {
    quantity: "Quantity",
    decrease: "Decrease quantity",
    increase: "Increase quantity",
    maxUnits: (max: number) => `up to ${max} available`,
    hold: "Reserve at this store",
    holdMany: (qty: number) => `Reserve ${qty} at this store`,
    holdPending: "Asking the shop agent…",
    holdBlocked: "Not reservable right now.",
    walk: (minutes: number) => `${minutes} min walk`,
    openNow: (closesAt: string) => `Open now · closes ${closesAt}`,
    closed: (opensAt: string) => `Closed · opens ${opensAt}`,
    noSync: "No live sync — needs a store check",
    livePos: "Live POS connection",
    degraded: "Unstable sync · merchant-confirmed",
    noConnector: "No live connection",
    substituteHold: "Reserve this instead",
    substitutePending: "Checking…",
    kept: "kept",
    relaxed: "changed",
  },
  zh: {
    quantity: "数量",
    decrease: "减少数量",
    increase: "增加数量",
    maxUnits: (max: number) => `最多 ${max} 件`,
    hold: "在这家店预留",
    holdMany: (qty: number) => `在这家店预留 ${qty} 件`,
    holdPending: "正在询问店铺代理…",
    holdBlocked: "目前无法预留。",
    walk: (minutes: number) => `步行 ${minutes} 分钟`,
    openNow: (closesAt: string) => `营业中 · ${closesAt} 打烊`,
    closed: (opensAt: string) => `休息中 · ${opensAt} 开门`,
    noSync: "无实时同步 — 需店铺确认",
    livePos: "POS 实时连接",
    degraded: "同步不稳定 · 店主确认",
    noConnector: "无实时连接",
    substituteHold: "改为预留这个",
    substitutePending: "确认中…",
    kept: "保持",
    relaxed: "已调整",
  },
} satisfies Record<Lang, Record<string, unknown>>;

/**
 * Match reasons that describe *what kind of gift this is* get the pink treatment —
 * they are the constraints the customer cared about ("uniquely Seongsu, easy to pack").
 * Everything else (walking time, price band) stays a quiet chip.
 */
const GIFT_TAG_CHIPS = new Set([
  "로컬 제작",
  "수제",
  "핸드메이드",
  "기내 반입 가능",
  "작고 가벼움",
  "선물 포장 가능",
  "Locally made",
  "Handmade",
  "Carry-on friendly",
  "Carry-on safe",
  "Small & packable",
]);

export function OfferCard({
  offer,
  rank,
  onHold,
  pending = false,
  disabled = false,
  language = "ko",
}: {
  offer: Offer;
  /** 0-based position, shown so "1번" / "첫 번째" selection commands make sense. */
  rank: number;
  onHold: HoldHandler;
  pending?: boolean;
  disabled?: boolean;
  /** Reply in the language the customer wrote in. */
  language?: Lang;
}) {
  const { store, product, inventory } = offer;
  const t = CARD_COPY[language];
  const leading = rank === 0;

  const maxQuantity = Math.max(1, Math.min(MAX_HOLD_QUANTITY, inventory.availableQuantity));
  const [quantity, setQuantity] = useState(1);
  // A stale render can never push the request above what the server said is free.
  const safeQuantity = Math.min(Math.max(1, quantity), maxQuantity);

  return (
    <article
      data-testid="offer-card"
      data-offer-id={offer.offerId}
      className="animate-rise min-w-0"
    >
      <Card
        className={cx(
          "overflow-hidden transition-colors",
          leading
            ? "border-[color-mix(in_srgb,var(--color-pink)_38%,transparent)] shadow-[0_18px_60px_-40px_var(--color-pink)]"
            : "hover:border-[var(--color-line)]",
        )}
      >
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="flex min-w-0 items-start gap-2">
              <span
                className={cx(
                  "tnum mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md text-[11px] font-bold",
                  leading
                    ? "bg-[var(--color-pink)] text-white"
                    : "bg-[var(--color-surface-3)] text-[var(--color-muted)]",
                )}
              >
                {rank + 1}
              </span>
              <h3 className="min-w-0 text-[17px] font-semibold leading-snug tracking-tight text-[var(--color-ink)]">
                {product.name}
              </h3>
            </div>
            <p className="shrink-0 text-[11px] leading-5 text-[var(--color-muted)]">
              {product.brand} · {colorLabel(language, product.color)} · {product.size}
            </p>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:gap-5">
            {/* price — deliberately quieter than the probability block */}
            <div className="min-w-0 sm:col-start-1 sm:row-start-1">
              <p
                data-testid="offer-price"
                className="tnum text-2xl font-semibold leading-none text-[var(--color-ink-dim)]"
              >
                {priceLabel(product.price, language)}
              </p>
              {safeQuantity > 1 ? (
                <p className="tnum mt-1 text-[11px] text-[var(--color-muted)]">
                  × {safeQuantity} = {priceLabel(product.price * safeQuantity, language)}
                </p>
              ) : null}
            </div>

            {/* the trust column: probability, freshness, stock, action */}
            <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] p-3 sm:col-start-2 sm:row-span-2 sm:row-start-1">
              {/* The shop agent's live answer leads; the estimate only appears when
                  nobody could answer. */}
              <div data-testid="offer-verification" data-status={offer.verification?.status ?? "UNVERIFIED"}>
                <VerificationBadge
                  verification={offer.verification}
                  availableQuantity={inventory.availableQuantity}
                  probability={inventory.pAvailable}
                  bucket={inventory.bucket}
                  language={language}
                />
              </div>

              <div className="border-t border-[var(--color-line-soft)] pt-2">
                <p
                  data-testid="offer-freshness"
                  className="text-[13px] font-semibold leading-tight text-[var(--color-ink)]"
                >
                  {freshnessLabel(language, inventory.source, inventory.confidence.ageMinutes)}
                </p>
                <StockLine
                  locale={language}
                  onHand={inventory.quantityOnHand}
                  reserved={inventory.reservedQuantity}
                  available={inventory.availableQuantity}
                />
              </div>

              {offer.canHold ? (
                <>
                  <div
                    data-testid="qty-stepper"
                    data-offer-id={offer.offerId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--color-line-soft)] bg-[var(--color-surface)] px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[var(--color-ink-dim)]">
                        {t.quantity}
                      </p>
                      <p className="tnum text-[10px] text-[var(--color-muted)]">
                        {t.maxUnits(maxQuantity)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <StepperButton
                        testId="qty-decrease"
                        offerId={offer.offerId}
                        label={t.decrease}
                        symbol="−"
                        disabled={safeQuantity <= 1 || pending || disabled}
                        onClick={() => setQuantity((prev) => Math.max(1, Math.min(prev, maxQuantity) - 1))}
                      />
                      <span
                        data-testid="qty-value"
                        data-offer-id={offer.offerId}
                        className="tnum w-6 text-center text-[15px] font-semibold text-[var(--color-ink)]"
                      >
                        {safeQuantity}
                      </span>
                      <StepperButton
                        testId="qty-increase"
                        offerId={offer.offerId}
                        label={t.increase}
                        symbol="+"
                        disabled={safeQuantity >= maxQuantity || pending || disabled}
                        onClick={() =>
                          setQuantity((prev) => Math.min(maxQuantity, Math.max(1, prev) + 1))
                        }
                      />
                    </div>
                  </div>

                  <Button
                    data-testid="hold-button"
                    data-offer-id={offer.offerId}
                    onClick={() => onHold(offer, safeQuantity)}
                    disabled={pending || disabled}
                    className="w-full"
                  >
                    {pending
                      ? t.holdPending
                      : safeQuantity > 1
                        ? t.holdMany(safeQuantity)
                        : t.hold}
                  </Button>
                </>
              ) : (
                <p className="rounded-lg border border-[color-mix(in_srgb,var(--color-low)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-low)_10%,transparent)] px-2.5 py-2 text-[11px] leading-relaxed text-[var(--color-low)]">
                  {offer.holdBlockReason ?? t.holdBlocked}
                </p>
              )}
            </div>

            {/* store, constraints, and the opened-up probability */}
            <div className="min-w-0 space-y-2 sm:col-start-1 sm:row-start-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[var(--color-ink)]">
                  {store.name}
                  <span className="tnum ml-1.5 font-normal text-[var(--color-ink-dim)]">
                    · {t.walk(offer.walkingMinutes)} · {formatDistanceKo(offer.distanceKm)}
                  </span>
                </p>
                <p className="mt-0.5 truncate text-xs text-[var(--color-muted)]">{store.address}</p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {offer.matchReasons.map((reason) =>
                  GIFT_TAG_CHIPS.has(reason) ? (
                    <Badge key={reason} tone="pink">
                      {reason}
                    </Badge>
                  ) : (
                    <Chip key={reason}>{reason}</Chip>
                  ),
                )}
                {offer.isOpenNow ? (
                  <Badge tone="high">{t.openNow(clockLabel(offer.closesAtIso, language))}</Badge>
                ) : (
                  <Badge tone="neutral">{t.closed(store.openTime)}</Badge>
                )}
                {store.connectorStatus === "HEALTHY" ? null : (
                  <Badge tone="medium">{t.noSync}</Badge>
                )}
              </div>

              {/* hugs its summary line when closed, expands to the card when open */}
              <div className="w-fit max-w-full">
                <ConfidenceBreakdown
                  locale={language}
                  factors={inventory.confidence.factors}
                  score={inventory.confidence.score}
                  sourceLabel={sourceLabel(language, inventory.source)}
                  observedAtLabel={stampLabel(inventory.observedAt, language)}
                />
              </div>
            </div>
          </div>
        </div>
      </Card>
    </article>
  );
}

function StepperButton({
  testId,
  offerId,
  label,
  symbol,
  disabled,
  onClick,
}: {
  testId: string;
  offerId: string;
  label: string;
  symbol: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      data-offer-id={offerId}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-2)] text-[15px] font-semibold leading-none text-[var(--color-ink)] transition-colors hover:border-[var(--color-pink)] disabled:cursor-not-allowed disabled:opacity-40"
    >
      {symbol}
    </button>
  );
}

/**
 * A rejected hold's alternative. Same evidence discipline as a normal offer — a
 * substitute without its own live P(available) would just be a guess.
 */
export function SubstituteCard({
  offer,
  onHold,
  pending = false,
  disabled = false,
  language = "ko",
}: {
  offer: SubstituteOffer;
  onHold: HoldHandler;
  pending?: boolean;
  disabled?: boolean;
  language?: Lang;
}) {
  const { store, product, inventory } = offer;
  const t = CARD_COPY[language];

  return (
    <article
      data-testid="substitute-card"
      data-offer-id={offer.offerId}
      className="animate-rise min-w-0"
    >
      <Card className="h-full">
        <div className="flex h-full flex-col gap-3 p-4">
          <div className="min-w-0">
            <h4 className="text-sm font-semibold leading-snug text-[var(--color-ink)]">
              {product.name}
            </h4>
            <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
              {product.brand} · {colorLabel(language, product.color)} · {product.size} · {store.name}
            </p>
          </div>

          <div className="flex items-end justify-between gap-3">
            <p className="tnum text-lg font-semibold text-[var(--color-ink-dim)]">
              {priceLabel(product.price, language)}
            </p>
            <div className="w-[12rem] shrink-0">
              <VerificationBadge
                verification={offer.verification}
                availableQuantity={inventory.availableQuantity}
                probability={inventory.pAvailable}
                bucket={inventory.bucket}
                language={language}
                size="sm"
              />
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[var(--color-ink-dim)]">
            {offer.substituteReason}
          </p>

          <div className="flex flex-wrap gap-1.5">
            {offer.keptConstraints.map((kept) => (
              <Badge key={kept} tone="high">
                {t.kept} {kept}
              </Badge>
            ))}
            {offer.relaxedConstraints.map((relaxed) => (
              <Badge key={relaxed} tone="medium">
                {t.relaxed} {relaxed}
              </Badge>
            ))}
          </div>

          <div className="mt-auto pt-1">
            {offer.canHold ? (
              <Button
                data-testid="hold-button"
                data-offer-id={offer.offerId}
                variant="secondary"
                onClick={() => onHold(offer, 1)}
                disabled={pending || disabled}
                className="w-full"
              >
                {pending ? t.substitutePending : t.substituteHold}
              </Button>
            ) : (
              <p className="text-[11px] text-[var(--color-low)]">
                {offer.holdBlockReason ?? t.holdBlocked}
              </p>
            )}
          </div>
        </div>
      </Card>
    </article>
  );
}

/** "오후 8시 00분" → "오후 8시": deadlines read better without the empty minutes. */
export function clockKo(iso: string): string {
  return formatClockKo(iso).replace(/\s*00분$/, "");
}

/** The same clock in the customer's language: "오후 8시" / "20:00" (Seoul time either way). */
/** 39,000원 for a Korean reader, ₩39,000 for everyone else. Same integer either way. */
/** A full timestamp for a Korean reader, a bare clock for everyone else. */
function stampLabel(iso: string, language: Lang): string {
  return language === "ko" ? formatDateTimeKo(iso) : seoulHhMm(iso);
}

export function priceLabel(value: number, language: Lang = "ko"): string {
  return language === "ko" ? formatKrw(value) : `₩${Math.round(value).toLocaleString("en-US")}`;
}

export function clockLabel(iso: string, language: Lang = "ko"): string {
  return language === "ko" ? clockKo(iso) : seoulHhMm(iso);
}

