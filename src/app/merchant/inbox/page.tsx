import Link from "next/link";
import { PageShell } from "@/components/site-header";
import { CaseStatusPill, PriorityPill } from "@/components/status";
import { Badge, Card, MockNote, SectionHeading, Stat, cx } from "@/components/ui";
import { listCases, type CaseSummary } from "@/lib/customer/service";
import { DEMO_STORE_ID } from "@/lib/session";
import { formatAge, formatStamp, nowIso, seoulDateKey } from "@/lib/time";

import { mt, statusDict } from "@/lib/i18n-merchant";
import { getLocale } from "@/lib/locale";
import type { Locale } from "@/lib/types";

export const dynamic = "force-dynamic";

type FilterKey = "all" | "needs-human" | "auto" | "done";

const FILTERS: Array<{ key: FilterKey; label: string; match: (kase: CaseSummary) => boolean }> = [
  { key: "all", label: "전체", match: () => true },
  {
    key: "needs-human",
    label: "점주 확인 필요",
    match: (kase) => kase.resolutionStatus === "NEEDS_HUMAN",
  },
  {
    key: "auto",
    label: "AI 자동 처리",
    match: (kase) => kase.resolutionStatus === "AUTO_RESOLVED",
  },
  {
    key: "done",
    label: "완료",
    match: (kase) => kase.resolutionStatus === "RESOLVED_BY_HUMAN",
  },
];

/** NEEDS_HUMAN first — the merchant's queue is the reason this screen exists. */
const STATUS_RANK: Record<string, number> = {
  NEEDS_HUMAN: 0,
  OPEN: 1,
  AUTO_RESOLVED: 2,
  RESOLVED_BY_HUMAN: 3,
};

const PRIORITY_RANK: Record<string, number> = {
  URGENT: 0,
  HIGH: 1,
  NORMAL: 2,
  LOW: 3,
};

function isFilterKey(value: string | undefined): value is FilterKey {
  return FILTERS.some((filter) => filter.key === value);
}

export default async function MerchantInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { filter } = await searchParams;
  const locale = await getLocale();
  const t = (korean: string) => mt(locale, korean);
  const active: FilterKey = isFilterKey(filter) ? filter : "all";

  const cases = listCases(DEMO_STORE_ID);
  const now = nowIso();
  const todayKey = seoulDateKey(now);

  // Every number below is counted from the case list itself — nothing is invented.
  const todayCount = cases.filter((kase) => seoulDateKey(kase.createdAt) === todayKey).length;
  const autoCount = cases.filter((kase) => kase.resolutionStatus === "AUTO_RESOLVED").length;
  const autoRate = cases.length > 0 ? Math.round((autoCount / cases.length) * 100) : 0;
  const responded = cases.filter((kase) => kase.firstResponseSeconds !== null);
  const avgFirstResponse =
    responded.length > 0
      ? Math.round(
          responded.reduce((sum, kase) => sum + (kase.firstResponseSeconds ?? 0), 0) /
            responded.length,
        )
      : null;
  const needsHumanCount = cases.filter((kase) => kase.resolutionStatus === "NEEDS_HUMAN").length;
  const openCount = cases.filter((kase) => kase.resolutionStatus === "OPEN").length;
  const waitingCount = needsHumanCount + openCount;

  const activeFilter = FILTERS.find((entry) => entry.key === active) ?? FILTERS[0];
  const visible = cases.filter(activeFilter.match).sort(compareCases);

  return (
    <PageShell variant="merchant" className="space-y-5">
      <SectionHeading
        title={t("고객 문의")}
        subtitle={t("고객응대 에이전트가 처리한 내역과 점주 확인이 필요한 문의입니다. 자동 처리된 건도 모두 남습니다.")}
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat
          label={t("오늘 문의")}
          value={todayCount}
          hint={`${t("누적")} ${cases.length}`}
        />
        <Stat
          label={t("자동 처리율")}
          value={`${autoRate}%`}
          tone={autoCount > 0 ? "high" : "neutral"}
          hint={`${autoCount} / ${cases.length} ${t("자동 완료")}`}
        />
        <Stat
          label={t("평균 첫 응답")}
          value={avgFirstResponse === null ? "—" : secs(locale, avgFirstResponse)}
          hint={
            avgFirstResponse === null
              ? t("기록된 응답 없음")
              : `${responded.length} ${t("건 기준")}`
          }
        />
        <Stat
          label={t("대기 중")}
          value={waitingCount}
          tone={waitingCount > 0 ? "pink" : "neutral"}
          hint={`${t("점주 확인")} ${needsHumanCount} · ${t("처리 중")} ${openCount}`}
        />
      </div>

      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {FILTERS.map((entry) => {
          const count = cases.filter(entry.match).length;
          const isActive = entry.key === active;
          return (
            <Link
              key={entry.key}
              href={entry.key === "all" ? "/merchant/inbox" : `/merchant/inbox?filter=${entry.key}`}
              aria-current={isActive ? "page" : undefined}
              className={cx(
                "flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-medium transition-colors",
                isActive
                  ? "border-[var(--color-pink)] bg-[color-mix(in_srgb,var(--color-pink)_14%,transparent)] text-[var(--color-ink)]"
                  : "border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-muted)] hover:text-[var(--color-ink-dim)]",
              )}
            >
              {t(entry.label)}
              <span className="tnum text-[11px] text-[var(--color-muted)]">{count}</span>
            </Link>
          );
        })}
      </nav>

      {visible.length === 0 ? (
        <Card className="px-4 py-10 text-center">
          <p className="text-sm font-medium text-[var(--color-ink-dim)]">
            {t("이 조건에 해당하는 문의가 없습니다.")}
          </p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">
            {t("고객이 예약 화면에서 문의를 보내면 이 목록에 바로 쌓입니다.")}
          </p>
        </Card>
      ) : (
        <ul className="space-y-2">
          {visible.map((kase) => (
            <li key={kase.id} className="min-w-0">
              <CaseRow kase={kase} now={now} locale={locale} />
            </li>
          ))}
        </ul>
      )}

      <MockNote>
        {t("고객 문의는 웹 채팅 시뮬레이션이며, 자동 처리 여부와 첫 응답 시간은 서버에 기록된 값을 그대로 집계한 것입니다.")}
      </MockNote>
    </PageShell>
  );
}

function compareCases(a: CaseSummary, b: CaseSummary): number {
  const status = (STATUS_RANK[a.resolutionStatus] ?? 9) - (STATUS_RANK[b.resolutionStatus] ?? 9);
  if (status !== 0) return status;
  const priority = (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9);
  if (priority !== 0) return priority;
  return b.createdAt.localeCompare(a.createdAt);
}

function CaseRow({ kase, now, locale }: { kase: CaseSummary; now: string; locale: Locale }) {
  const t = (korean: string) => mt(locale, korean);
  const needsHuman = kase.resolutionStatus === "NEEDS_HUMAN";
  return (
    <Link
      href={`/merchant/customers/${kase.id}`}
      data-testid="case-row"
      data-case-id={kase.id}
      data-status={kase.resolutionStatus}
      className={cx(
        "block min-w-0 rounded-2xl border bg-[var(--color-surface)] px-3 py-3 transition-colors hover:border-[var(--color-pink)] sm:px-4",
        needsHuman
          ? "border-[var(--color-line)] border-l-2 border-l-[var(--color-pink)]"
          : "border-[var(--color-line)]",
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={needsHuman ? "pink" : "neutral"}>
          {statusDict(locale).category[kase.category] ?? kase.category}
        </Badge>
        <PriorityPill priority={kase.priority} locale={locale} />
        <CaseStatusPill status={kase.resolutionStatus} locale={locale} />
        <span
          className="tnum ml-auto shrink-0 text-[11px] text-[var(--color-muted)]"
          title={formatStamp(locale, kase.createdAt)}
        >
          {formatAge(locale, kase.createdAt, now)}
        </span>
      </div>

      <p className="mt-2 text-sm font-semibold text-[var(--color-ink)]">
        {kase.customerName ?? t("익명 고객")}
        <span className="ml-2 font-mono text-[10px] font-normal text-[var(--color-muted)]">
          {kase.customerSessionId}
        </span>
      </p>
      <p className="mt-0.5 line-clamp-2 text-[13px] leading-relaxed text-[var(--color-ink-dim)]">
        {kase.summary}
      </p>

      {kase.lastMessage ? (
        <p className="mt-1 truncate text-[11px] text-[var(--color-muted)]">
          {t("마지막 메시지")} · {kase.lastMessage}
        </p>
      ) : null}

      {kase.handoffReason ? (
        <p className="mt-2 rounded-lg border border-[color-mix(in_srgb,var(--color-medium)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-medium)_10%,transparent)] px-2 py-1.5 text-[11px] leading-relaxed text-[var(--color-medium)]">
          {t("점주 인계 사유")} · {kase.handoffReason}
        </p>
      ) : null}

      <p className="tnum mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--color-muted)]">
        <span>
          {t("첫 응답")}{" "}
          {kase.firstResponseSeconds === null
            ? t("기록 없음")
            : secs(locale, kase.firstResponseSeconds)}
        </span>
        <span>
          {t("메시지")} {kase.messageCount}
        </span>
        {kase.relatedHoldId ? <span>{t("예약 연결됨")}</span> : null}
        <span className="font-mono text-[10px]">{kase.id}</span>
      </p>
    </Link>
  );
}

/** "12초" / "12s" / "12 秒" — the measurement is one number either way. */
function secs(locale: Locale, seconds: number): string {
  if (locale === "en") return `${seconds}s`;
  if (locale === "zh") return `${seconds} 秒`;
  return `${seconds}초`;
}
