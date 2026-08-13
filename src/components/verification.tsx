import type { Locale, OfferVerification } from "@/lib/types";
import type { ConfidenceBucket } from "@/lib/inventory/confidence";
import { cx } from "@/components/ui";
import { LineIcon } from "@/components/deco";

/**
 * What the shop's agent answered when we asked, a moment ago.
 *
 * This replaces the probability as the headline. A number like "88%" is an estimate;
 * "checked 3 seconds ago at the till" is an answer. The estimate is still shown — but
 * only where nobody could answer, which is exactly where an estimate is all there is.
 */

type Status = OfferVerification["status"];

const COPY: Record<
  Locale,
  {
    verified: string;
    verifiedDetail: (latency: number) => string;
    pending: string;
    pendingDetail: string;
    unverified: string;
    unverifiedDetail: string;
    asOf: (age: string) => string;
    estimate: (pct: number) => string;
    justNow: string;
    minutesAgo: (n: number) => string;
    hoursAgo: (n: number) => string;
    daysAgo: (n: number) => string;
    stock: (n: number) => string;
  }
> = {
  ko: {
    verified: "재고 확인됨",
    verifiedDetail: (latency) => `방금 매장 POS 조회 · ${latency}ms`,
    pending: "점주 확인 필요",
    pendingDetail: "실시간 연동이 불안정해 지금 바로 확인하지 못했습니다",
    unverified: "실시간 확인 불가",
    unverifiedDetail: "이 매장은 실시간 연동이 없습니다",
    asOf: (age) => `${age} 기준`,
    estimate: (pct) => `추정 ${pct}%`,
    justNow: "방금",
    minutesAgo: (n) => `${n}분 전`,
    hoursAgo: (n) => `${n}시간 전`,
    daysAgo: (n) => `${n}일 전`,
    stock: (n) => `구매 가능 ${n}개`,
  },
  en: {
    verified: "Confirmed in stock",
    verifiedDetail: (latency) => `read from the till just now · ${latency}ms`,
    pending: "Needs a staff check",
    pendingDetail: "the live connection is unreliable, so we could not ask just now",
    unverified: "Cannot check live",
    unverifiedDetail: "this shop has no live connection",
    asOf: (age) => `as of ${age}`,
    estimate: (pct) => `est. ${pct}%`,
    justNow: "just now",
    minutesAgo: (n) => `${n} min ago`,
    hoursAgo: (n) => `${n}h ago`,
    daysAgo: (n) => `${n}d ago`,
    stock: (n) => `${n} available`,
  },
  zh: {
    verified: "已确认有货",
    verifiedDetail: (latency) => `刚刚查询门店 POS · ${latency}ms`,
    pending: "需店主确认",
    pendingDetail: "实时连接不稳定，暂时无法即时确认",
    unverified: "无法实时确认",
    unverifiedDetail: "该店铺没有实时连接",
    asOf: (age) => `截至${age}`,
    estimate: (pct) => `估计 ${pct}%`,
    justNow: "刚刚",
    minutesAgo: (n) => `${n} 分钟前`,
    hoursAgo: (n) => `${n} 小时前`,
    daysAgo: (n) => `${n} 天前`,
    stock: (n) => `可购 ${n} 件`,
  },
};

const TONE: Record<Status, { text: string; dot: string; ring: string }> = {
  VERIFIED: {
    text: "text-[var(--color-high)]",
    dot: "bg-[var(--color-high)]",
    ring: "border-[color-mix(in_srgb,var(--color-olive)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-olive)_9%,transparent)]",
  },
  MERCHANT_PENDING: {
    text: "text-[var(--color-medium)]",
    dot: "bg-[var(--color-medium)]",
    ring: "border-[color-mix(in_srgb,var(--color-amber)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-amber)_9%,transparent)]",
  },
  UNVERIFIED: {
    text: "text-[var(--color-low)]",
    dot: "bg-[var(--color-low)]",
    ring: "border-[color-mix(in_srgb,var(--color-rose)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-rose)_9%,transparent)]",
  },
};

function ageLabel(minutes: number, t: (typeof COPY)["ko"]): string {
  if (minutes < 1) return t.justNow;
  if (minutes < 60) return t.minutesAgo(minutes);
  if (minutes < 60 * 24) return t.hoursAgo(Math.floor(minutes / 60));
  return t.daysAgo(Math.floor(minutes / (60 * 24)));
}

export function VerificationBadge({
  verification,
  availableQuantity,
  probability,
  bucket,
  language = "ko",
  size = "md",
}: {
  verification: OfferVerification | null;
  availableQuantity: number;
  /** Only surfaced when nobody could answer — an estimate is the fallback, not the lead. */
  probability: number;
  bucket: ConfidenceBucket;
  language?: Locale;
  size?: "sm" | "md";
}) {
  const t = COPY[language];
  const status: Status = verification?.status ?? "UNVERIFIED";
  const tone = TONE[status];
  const headline =
    status === "VERIFIED" ? t.verified : status === "MERCHANT_PENDING" ? t.pending : t.unverified;

  return (
    <div className={cx("rounded-xl border px-3 py-2.5", tone.ring)}>
      <div className="flex items-center gap-1.5">
        <span className="relative flex h-2 w-2 shrink-0">
          {status === "VERIFIED" ? (
            <span className={cx("animate-live absolute inline-flex h-full w-full rounded-full", tone.dot)} />
          ) : null}
          <span className={cx("relative inline-flex h-2 w-2 rounded-full", tone.dot)} />
        </span>
        <span
          className={cx(
            "font-display font-bold leading-tight",
            tone.text,
            size === "md" ? "text-[15px]" : "text-[13px]",
          )}
        >
          {headline}
        </span>
        {status === "VERIFIED" ? (
          <LineIcon name="check" className={cx("ml-auto h-4 w-4", tone.text)} strokeWidth={2} />
        ) : null}
      </div>

      <p className="mt-1 text-[11px] leading-relaxed text-[var(--color-ink-soft)]">
        {status === "VERIFIED"
          ? t.verifiedDetail(verification?.latencyMs ?? 0)
          : status === "MERCHANT_PENDING"
            ? t.pendingDetail
            : t.unverifiedDetail}
      </p>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
        <span className="tnum font-semibold text-[var(--color-ink)]">
          {t.stock(availableQuantity)}
        </span>
        <span className="text-[var(--color-muted)]">
          {t.asOf(ageLabel(verification?.ageMinutes ?? 0, t))}
        </span>
        {/* An estimate is only worth showing where no one could give an answer. */}
        {status !== "VERIFIED" ? (
          <span
            className={cx(
              "rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
              bucket === "HIGH"
                ? "border-[color-mix(in_srgb,var(--color-olive)_40%,transparent)] text-[var(--color-olive-deep)]"
                : bucket === "MEDIUM"
                  ? "border-[color-mix(in_srgb,var(--color-amber)_40%,transparent)] text-[var(--color-amber-deep)]"
                  : "border-[color-mix(in_srgb,var(--color-rose)_40%,transparent)] text-[var(--color-rose-deep)]",
            )}
          >
            {t.estimate(Math.round(probability * 100))}
          </span>
        ) : null}
      </div>
    </div>
  );
}
