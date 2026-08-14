import type { ConfidenceBucket, ConfidenceFactor } from "@/lib/inventory/confidence";
import { Badge, cx } from "@/components/ui";
import type { Locale } from "@/lib/types";

const BUCKET_TONE: Record<ConfidenceBucket, "high" | "medium" | "low"> = {
  HIGH: "high",
  MEDIUM: "medium",
  LOW: "low",
};

const BUCKET_TEXT: Record<ConfidenceBucket, string> = {
  HIGH: "text-[var(--color-high)]",
  MEDIUM: "text-[var(--color-medium)]",
  LOW: "text-[var(--color-low)]",
};

const BUCKET_BAR: Record<ConfidenceBucket, string> = {
  HIGH: "bg-[var(--color-high)]",
  MEDIUM: "bg-[var(--color-medium)]",
  LOW: "bg-[var(--color-low)]",
};

/** The bucket, named in the reader's language. Korean pairs it with the English word. */
const BUCKET_LABELS: Record<Locale, Record<ConfidenceBucket, string>> = {
  ko: { HIGH: "High · 높음", MEDIUM: "Medium · 보통", LOW: "Low · 낮음" },
  en: { HIGH: "High", MEDIUM: "Medium", LOW: "Low" },
  zh: { HIGH: "高", MEDIUM: "中", LOW: "低" },
};

/**
 * The single most important thing on a result card: how likely the item is really
 * there, where that belief came from, and when it was last checked.
 */
export function ConfidenceMeter({
  probability,
  bucket,
  freshnessLabel,
  live = false,
  size = "md",
  className,
  locale = "ko",
}: {
  probability: number;
  bucket: ConfidenceBucket;
  freshnessLabel: string;
  locale?: Locale;
  /** POS-connected stores get a pulsing dot. */
  live?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const pct = Math.round(probability * 100);
  return (
    <div className={cx("min-w-0", className)}>
      <div className="flex items-baseline gap-2">
        <span
          className={cx(
            "tnum font-semibold leading-none tracking-tight",
            BUCKET_TEXT[bucket],
            size === "lg" && "text-4xl",
            size === "md" && "text-3xl",
            size === "sm" && "text-xl",
          )}
        >
          {pct}%
        </span>
        <span className="text-[11px] font-medium text-[var(--color-muted)]">P(available)</span>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <div className="h-1.5 w-full max-w-[9rem] overflow-hidden rounded-full bg-[var(--color-surface-3)]">
          <div
            className={cx("h-full rounded-full transition-all", BUCKET_BAR[bucket])}
            style={{ width: `${Math.max(3, pct)}%` }}
          />
        </div>
        <Badge tone={BUCKET_TONE[bucket]}>{BUCKET_LABELS[locale][bucket]}</Badge>
      </div>

      <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--color-ink-dim)]">
        {live ? (
          <span className="relative flex h-1.5 w-1.5 shrink-0">
            <span className="animate-live absolute inline-flex h-full w-full rounded-full bg-[var(--color-high)]" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--color-high)]" />
          </span>
        ) : (
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-muted)]" />
        )}
        <span className="truncate">{freshnessLabel}</span>
      </p>
    </div>
  );
}

/** "왜 이 확률인가요?" — the rule engine, opened up. */
export function ConfidenceBreakdown({
  factors,
  score,
  sourceLabel,
  observedAtLabel,
  locale = "ko",
}: {
  factors: ConfidenceFactor[];
  score: number;
  sourceLabel: string;
  observedAtLabel: string;
  locale?: Locale;
}) {
  const t = BREAKDOWN_COPY[locale];
  return (
    <details className="group rounded-lg border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] px-3 py-2 text-xs">
      <summary className="cursor-pointer list-none text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink-dim)]">
        <span className="group-open:hidden">{t.open}</span>
        <span className="hidden group-open:inline">{t.close}</span>
      </summary>
      <dl className="mt-2 space-y-1">
        {factors.map((factor, i) => (
          <div key={`${factor.label}-${i}`} className="flex items-baseline justify-between gap-3">
            <dt className="text-[var(--color-ink-dim)]">{factor.label}</dt>
            <dd
              className={cx(
                "tnum shrink-0 font-mono",
                factor.kind === "PENALTY" ? "text-[var(--color-low)]" : "text-[var(--color-ink)]",
              )}
            >
              {factor.kind === "PENALTY" ? "" : t.base}
              {factor.delta > 0 ? factor.delta.toFixed(2) : factor.delta.toFixed(2)}
            </dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 border-t border-[var(--color-line-soft)] pt-1.5">
          <dt className="font-medium text-[var(--color-ink)]">{t.estimate}</dt>
          <dd className="tnum shrink-0 font-mono font-medium text-[var(--color-ink)]">
            {score.toFixed(2)}
          </dd>
        </div>
      </dl>
      <p className="mt-2 leading-relaxed text-[var(--color-muted)]">
        {t.footer(sourceLabel, observedAtLabel)}
      </p>
    </details>
  );
}

const BREAKDOWN_COPY: Record<
  Locale,
  {
    open: string;
    close: string;
    base: string;
    estimate: string;
    footer: (source: string, observed: string) => string;
  }
> = {
  ko: {
    open: "어떻게 확인했나요?",
    close: "확인 근거 접기",
    base: "기준 ",
    estimate: "확인 불가 시 추정치",
    footer: (source, observed) =>
      `출처 ${source} · 마지막 확인 ${observed}. 상점 에이전트가 그 자리에서 답할 수 있으면 이 추정치 대신 실제 확인 결과를 보여 줍니다. 어느 쪽이든 AI가 만들어낸 숫자는 아닙니다.`,
  },
  en: {
    open: "How was this checked?",
    close: "Hide the working",
    base: "base ",
    estimate: "Estimate, used only when no one answers",
    footer: (source, observed) =>
      `Source ${source} · last checked ${observed}. When the shop's agent can answer on the spot you see that answer instead of this estimate. Either way, no number here was invented by a model.`,
  },
  zh: {
    open: "这是怎么确认的？",
    close: "收起依据",
    base: "基准 ",
    estimate: "无法确认时的估算值",
    footer: (source, observed) =>
      `来源 ${source} · 最后确认 ${observed}。当店铺代理能当场回复时，显示的是真实查询结果而非这个估算值。无论哪种情况，这里的数字都不是模型编造的。`,
  },
};

/** Compact inline version for dense merchant tables. */
export function ConfidencePill({
  probability,
  bucket,
}: {
  probability: number;
  bucket: ConfidenceBucket;
}) {
  return (
    <Badge tone={BUCKET_TONE[bucket]}>
      <span className="tnum font-semibold">{Math.round(probability * 100)}%</span>
      <span className="opacity-70">{bucket === "HIGH" ? "High" : bucket === "MEDIUM" ? "Med" : "Low"}</span>
    </Badge>
  );
}

export function StockLine({
  onHand,
  reserved,
  available,
  locale = "ko",
}: {
  onHand: number;
  reserved: number;
  available: number;
  locale?: Locale;
}) {
  const t = STOCK_LINE_COPY[locale];
  return (
    <p className="tnum text-xs text-[var(--color-muted)]">
      {t.onHand(onHand)}
      {reserved > 0 ? (
        <span className="text-[var(--color-medium)]"> · {t.reserved(reserved)}</span>
      ) : null}
      <span className="text-[var(--color-ink-dim)]"> · {t.available(available)}</span>
    </p>
  );
}

const STOCK_LINE_COPY: Record<
  Locale,
  { onHand: (n: number) => string; reserved: (n: number) => string; available: (n: number) => string }
> = {
  ko: {
    onHand: (n) => `실물 ${n}개`,
    reserved: (n) => `예약 ${n}개`,
    available: (n) => `구매 가능 ${n}개`,
  },
  en: {
    onHand: (n) => `${n} on the shelf`,
    reserved: (n) => `${n} held`,
    available: (n) => `${n} you can buy`,
  },
  zh: {
    onHand: (n) => `实物 ${n} 件`,
    reserved: (n) => `已预留 ${n} 件`,
    available: (n) => `可购 ${n} 件`,
  },
};
