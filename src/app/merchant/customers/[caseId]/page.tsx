import Link from "next/link";
import { notFound } from "next/navigation";
import { CaseResolveForm, CaseThread, type ThreadGroundingChip, type ThreadMessage } from "@/components/merchant/case-thread";
import { PageShell } from "@/components/site-header";
import { CaseStatusPill, HoldStatusPill, PriorityPill } from "@/components/status";
import { Badge, Card, KeyValue, LinkButton, MockNote, SectionHeading, cx } from "@/components/ui";
import { getCaseView } from "@/lib/customer/service";
import { DEMO_MERCHANT_USER_ID, DEMO_MERCHANT_USER_NAME } from "@/lib/session";
import { formatAge, formatStamp, nowIso } from "@/lib/time";
import { mt, statusDict } from "@/lib/i18n-merchant";
import { colorLabel } from "@/lib/labels";
import { getLocale } from "@/lib/locale";
import type { CaseView, Locale } from "@/lib/types";

export const dynamic = "force-dynamic";

type Tone = "neutral" | "pink" | "high" | "medium" | "low" | "info";

const POLICY_TYPE_LABELS: Record<string, string> = {
  HOLD_EXTENSION: "예약 연장",
  CANCELLATION: "예약 취소",
  REFUND: "환불",
  PICKUP: "픽업",
  HOURS: "영업 시간",
  EXCHANGE: "교환",
};

const ACTION_TYPE_LABELS: Record<string, string> = {
  READ_CONTEXT: "고객 컨텍스트 조회",
  READ_HOLD: "예약 조회",
  READ_INVENTORY: "재고 조회",
  READ_POLICY: "매장 정책 조회",
  EXTEND_HOLD: "예약 연장 실행",
  CANCEL_HOLD: "예약 취소 실행",
  SUGGEST_SUBSTITUTES: "대체 상품 제안",
  HANDOFF_TO_MERCHANT: "점주 인계",
  RESOLVE_CASE: "점주 처리 완료",
};

const ACTION_STATUS_META: Record<string, { label: string; tone: Tone; accent: string }> = {
  EXECUTED: {
    label: "실행됨",
    tone: "high",
    accent: "border-l-[var(--color-high)]",
  },
  BLOCKED: {
    label: "안전 장치 작동",
    tone: "pink",
    accent: "border-l-[var(--color-pink)]",
  },
  PENDING_APPROVAL: {
    label: "점주 승인 대기",
    tone: "medium",
    accent: "border-l-[var(--color-medium)]",
  },
  FAILED: {
    label: "실패",
    tone: "low",
    accent: "border-l-[var(--color-low)]",
  },
};

export default async function CaseDetailPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const { caseId } = await params;
  const locale = await getLocale();
  const t = (korean: string) => mt(locale, korean);
  const view = getCaseView(caseId);
  if (!view) notFound();

  const now = nowIso();
  const messages = view.messages.map((message) => toThreadMessage(message, locale));
  const usedPolicyIds = collectUsedPolicyIds(view);
  const policies = [...view.policies].sort(
    (a, b) => Number(usedPolicyIds.has(b.id)) - Number(usedPolicyIds.has(a.id)),
  );
  const isResolved = view.resolutionStatus === "RESOLVED_BY_HUMAN";
  const blockedCount = view.actions.filter((action) => action.status === "BLOCKED").length;

  return (
    <PageShell variant="merchant" className="space-y-4">
      <div className="min-w-0">
        <Link
          href="/merchant/inbox"
          className="text-[11px] text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink-dim)]"
        >
          ← {t("고객 문의 목록")}
        </Link>
        <SectionHeading
          className="mt-2"
          title={statusDict(locale).category[view.category] ?? view.category}
          subtitle={t("고객 대화, 인용된 매장 정책, 에이전트가 실행하거나 차단한 액션이 모두 기록됩니다.")}
        />
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span data-testid="case-status" data-status={view.resolutionStatus}>
            <CaseStatusPill status={view.resolutionStatus} locale={locale} />
          </span>
          <PriorityPill priority={view.priority} locale={locale} />
          <Badge tone="neutral">
            {view.customerName ?? t("익명 고객")}
          </Badge>
          <span className="tnum text-[11px] text-[var(--color-muted)]">
            {t("접수")} {formatStamp(locale, view.createdAt)} · {formatAge(locale, view.createdAt, now)}
          </span>
          <span className="font-mono text-[10px] text-[var(--color-muted)]">{view.id}</span>
        </div>
      </div>

      {view.handoffReason && !isResolved ? (
        <div className="rounded-xl border border-[color-mix(in_srgb,var(--color-pink)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_10%,transparent)] px-3 py-2.5">
          <p className="text-xs font-semibold text-[var(--color-pink-bright)]">
            {t("AI가 자동으로 처리하지 않았습니다")}
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-[var(--color-ink-dim)]">
            {view.handoffReason}
          </p>
          <p className="mt-1 text-[11px] text-[var(--color-muted)]">
            {t("환불·분쟁처럼 되돌리기 어려운 요청은 에이전트가 실행하지 않고 점주에게 넘깁니다.")}
          </p>
        </div>
      ) : null}

      <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Card className="min-w-0 self-start px-3 py-3 sm:px-4">
          <SectionHeading
            title={<span className="text-base">{t("대화 내역")}</span>}
            subtitle={`${view.messages.length} ${t("메시지")} · ${t("채널")} ${view.channel}`}
          />
          <div className="mt-3">
            <CaseThread
              messages={messages}
              customerName={view.customerName}
              locale={locale}
            />
          </div>
        </Card>

        <div className="min-w-0 space-y-4">
          <Card className="min-w-0 px-3 py-3 sm:px-4">
            <SectionHeading title={<span className="text-base">{t("문의 요약")}</span>} />
            <dl className="mt-2 divide-y divide-[var(--color-line-soft)]">
              <KeyValue label={t("분류")}>
                {statusDict(locale).category[view.category] ?? view.category}
              </KeyValue>
              <KeyValue label={t("우선순위")}>
                <PriorityPill priority={view.priority} locale={locale} />
              </KeyValue>
              <KeyValue label={t("상태")}>
                <CaseStatusPill status={view.resolutionStatus} locale={locale} />
              </KeyValue>
              <KeyValue label={t("담당")}>
                {view.assignedTo
                  ? view.assignedTo === DEMO_MERCHANT_USER_ID
                    ? DEMO_MERCHANT_USER_NAME
                    : view.assignedTo
                  : t("미배정")}
              </KeyValue>
              <KeyValue label={t("첫 응답")}>
                <span className="tnum">
                  {view.firstResponseSeconds === null
                    ? t("기록 없음")
                    : `${view.firstResponseSeconds}${t("초")}`}
                </span>
              </KeyValue>
              <KeyValue label={t("접수 시각")}>
                <span className="tnum">{formatStamp(locale, view.createdAt)}</span>
              </KeyValue>
              {view.resolvedAt ? (
                <KeyValue label={t("처리 완료")}>
                  <span className="tnum">{formatStamp(locale, view.resolvedAt)}</span>
                </KeyValue>
              ) : null}
              <KeyValue label={t("매장")}>{view.storeName}</KeyValue>
            </dl>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--color-ink-dim)]">
              {view.summary}
            </p>
          </Card>

          <Card className="min-w-0 px-3 py-3 sm:px-4">
            <SectionHeading title={<span className="text-base">{t("연결된 예약")}</span>} />
            <div className="mt-2">
              {view.relatedHold ? (
                <RelatedHold hold={view.relatedHold} locale={locale} />
              ) : (
                <p className="rounded-xl border border-dashed border-[var(--color-line)] px-3 py-4 text-center text-xs text-[var(--color-muted)]">
                  {t("이 문의에 연결된 예약이 없습니다.")}
                </p>
              )}
            </div>
          </Card>

          <Card className="min-w-0 px-3 py-3 sm:px-4">
            <SectionHeading
              title={<span className="text-base">{t("사용된 정책")}</span>}
              subtitle={t("에이전트는 점주가 승인한 문구만 인용합니다.")}
            />
            <ul className="mt-2 space-y-2">
              {policies.map((policy) => {
                const used = usedPolicyIds.has(policy.id);
                return (
                  <li
                    key={policy.id}
                    data-testid="policy-card"
                    data-policy-id={policy.id}
                    className={cx(
                      "min-w-0 rounded-xl border px-3 py-2",
                      used
                        ? "border-[color-mix(in_srgb,var(--color-pink)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_8%,transparent)]"
                        : "border-[var(--color-line-soft)] bg-[var(--color-bg-soft)]",
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[11px] break-all text-[var(--color-pink-bright)]">
                        {policy.id}
                      </span>
                      <Badge tone="neutral">
                        {POLICY_TYPE_LABELS[policy.policyType] ?? policy.policyType}
                      </Badge>
                      {used ? <Badge tone="pink">{t("이 문의에 인용됨")}</Badge> : null}
                    </div>
                    <blockquote className="mt-1.5 border-l-2 border-[var(--color-line)] pl-2 text-xs leading-relaxed break-words text-[var(--color-ink-dim)]">
                      “{policy.approvedText}”
                    </blockquote>
                  </li>
                );
              })}
              {policies.length === 0 ? (
                <li className="rounded-xl border border-dashed border-[var(--color-line)] px-3 py-4 text-center text-xs text-[var(--color-muted)]">
                  {t("등록된 매장 정책이 없습니다.")}
                </li>
              ) : null}
            </ul>
          </Card>

          <Card className="min-w-0 px-3 py-3 sm:px-4">
            <SectionHeading
              title={<span className="text-base">{t("에이전트 액션 감사 로그")}</span>}
              subtitle={`${view.actions.length}${
                blockedCount > 0 ? ` · ${t("자동 실행 차단")} ${blockedCount}` : ""
              }`}
            />
            <ul className="mt-2 space-y-2">
              {view.actions.map((action) => (
                <AgentActionRow key={action.id} action={action} now={now} locale={locale} />
              ))}
              {view.actions.length === 0 ? (
                <li className="rounded-xl border border-dashed border-[var(--color-line)] px-3 py-4 text-center text-xs text-[var(--color-muted)]">
                  {t("기록된 에이전트 액션이 없습니다.")}
                </li>
              ) : null}
            </ul>
            <MockNote>
              {t("모든 도구 호출은 입력·출력 그대로 저장됩니다. BLOCKED는 오류가 아니라 정책상 자동 실행이 막힌 정상 동작입니다.")}
            </MockNote>
          </Card>

          <Card className="min-w-0 px-3 py-3 sm:px-4">
            <SectionHeading
              title={<span className="text-base">{t("점주 처리")}</span>}
              subtitle={
                isResolved
                  ? t("이미 점주가 처리한 문의입니다.")
                  : t("확인 후 처리 내용을 남기면 고객 대화와 감사 로그에 함께 기록됩니다.")
              }
            />
            <div className="mt-3">
              {isResolved ? (
                <div className="rounded-xl border border-[color-mix(in_srgb,var(--color-info)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-info)_10%,transparent)] px-3 py-2.5 text-xs leading-relaxed text-[var(--color-info)]">
                  {view.assignedTo === DEMO_MERCHANT_USER_ID
                    ? DEMO_MERCHANT_USER_NAME
                    : (view.assignedTo ?? t("점주"))}
                  {view.resolvedAt ? ` · ${formatStamp(locale, view.resolvedAt)}` : ""} {t("처리 완료")}
                </div>
              ) : (
                <CaseResolveForm
                  caseId={view.id}
                  merchantUserId={DEMO_MERCHANT_USER_ID}
                  merchantUserName={DEMO_MERCHANT_USER_NAME}
                  locale={locale}
                />
              )}
            </div>
          </Card>
        </div>
      </div>
    </PageShell>
  );
}

/* ──────────────────────────────── related hold ──────────────────────────────── */

function RelatedHold({
  hold,
  locale,
}: {
  hold: NonNullable<CaseView["relatedHold"]>;
  locale: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <HoldStatusPill status={hold.status} locale={locale} />
        <span className="tnum text-[11px] text-[var(--color-muted)]">
          {t("마감")} {formatStamp(locale, hold.expiresAt)}
        </span>
      </div>
      <p className="text-sm font-semibold break-words text-[var(--color-ink)]">
        {hold.product.name}
        <span className="ml-2 text-[11px] font-normal text-[var(--color-muted)]">
          {colorLabel(locale, hold.product.color)} · {hold.product.size} · {hold.quantity}
        </span>
      </p>
      <p className="text-[11px] text-[var(--color-muted)]">
        {hold.store.name} · {t("도보")} {hold.walkingMinutes}{t("분")}
      </p>
      <p className="tnum rounded-lg border border-[color-mix(in_srgb,var(--color-pink)_45%,transparent)] bg-[var(--color-bg-soft)] px-3 py-2 text-center font-mono text-base tracking-[0.2em] text-[var(--color-ink)]">
        {hold.pickupCode}
      </p>
      <LinkButton href={`/reservation/${hold.id}`} variant="secondary" size="sm" className="w-full">
        {t("예약 상세 보기")}
      </LinkButton>
    </div>
  );
}

/* ─────────────────────────────── agent audit log ─────────────────────────────── */

function AgentActionRow({
  action,
  now,
  locale,
}: {
  action: CaseView["actions"][number];
  now: string;
  locale: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const meta = ACTION_STATUS_META[action.status] ?? {
    label: action.status,
    tone: "neutral" as Tone,
    accent: "border-l-[var(--color-line)]",
  };
  const isBlocked = action.status === "BLOCKED";

  return (
    <li
      data-testid="agent-action-row"
      data-status={action.status}
      className={cx(
        "min-w-0 rounded-xl border border-[var(--color-line-soft)] border-l-2 bg-[var(--color-bg-soft)] px-3 py-2.5",
        meta.accent,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-mono text-xs break-all text-[var(--color-ink)]">
          {action.toolName}
        </span>
        <Badge tone={meta.tone}>{meta.label}</Badge>
        <span className="tnum ml-auto shrink-0 text-[11px] text-[var(--color-muted)]">
          {formatAge(locale, action.createdAt, now)}
        </span>
      </div>

      <p className="mt-1 text-[11px] text-[var(--color-muted)]">
        {ACTION_TYPE_LABELS[action.actionType] ?? action.actionType}
        <span className="ml-1.5 font-mono text-[10px] opacity-70">{action.actionType}</span>
      </p>

      {isBlocked ? (
        <p className="mt-2 rounded-lg border border-[color-mix(in_srgb,var(--color-pink)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_10%,transparent)] px-2 py-1.5 text-[11px] leading-relaxed text-[var(--color-ink-dim)]">
          <span className="font-semibold text-[var(--color-pink-bright)]">{t("안전 장치 작동")}</span>{" "}
          — {t("에이전트가 임의로 실행하지 않고 점주 승인 대기로 넘겼습니다. 의도된 동작입니다.")}
        </p>
      ) : null}

      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        <div className="min-w-0">
          <dt className="text-[var(--color-muted)]">{t("승인 필요")}</dt>
          <dd className={action.approvalRequired ? "text-[var(--color-medium)]" : "text-[var(--color-ink-dim)]"}>
            {action.approvalRequired ? t("예 (점주 권한)") : t("아니오")}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[var(--color-muted)]">{t("승인자")}</dt>
          <dd className="break-all text-[var(--color-ink-dim)]">
            {action.approvedBy
              ? action.approvedBy === DEMO_MERCHANT_USER_ID
                ? DEMO_MERCHANT_USER_NAME
                : action.approvedBy
              : t("없음")}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[var(--color-muted)]">{t("기록 시각")}</dt>
          <dd className="tnum text-[var(--color-ink-dim)]">{formatStamp(locale, action.createdAt)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[var(--color-muted)]">{t("인용 정책")}</dt>
          <dd className="font-mono text-[10px] break-all text-[var(--color-ink-dim)]">
            {action.policyIds.length > 0 ? action.policyIds.join(", ") : t("없음")}
          </dd>
        </div>
      </dl>

      <details className="group mt-2 rounded-lg border border-[var(--color-line-soft)] bg-[var(--color-surface)] px-2 py-1.5">
        <summary className="cursor-pointer list-none text-[11px] text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink-dim)]">
          <span className="group-open:hidden">{t("입력 · 출력 JSON 보기")}</span>
          <span className="hidden group-open:inline">{t("JSON 접기")}</span>
        </summary>
        <JsonBlock label="input" value={action.input} />
        <JsonBlock label="output" value={action.output} />
      </details>
    </li>
  );
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="mt-2 min-w-0">
      <p className="font-mono text-[9px] uppercase tracking-wider text-[var(--color-muted)]">
        {label}
      </p>
      <pre className="mt-1 max-w-full overflow-x-auto rounded-md bg-[var(--color-bg)] p-2 font-mono text-[10px] leading-relaxed text-[var(--color-ink-dim)]">
        {safeStringify(value)}
      </pre>
    </div>
  );
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value ?? null, null, 2) ?? "null";
  } catch {
    return "직렬화할 수 없는 값";
  }
}

/* ───────────────────────────── message → thread props ───────────────────────────── */

function toThreadMessage(message: CaseView["messages"][number], locale: Locale): ThreadMessage {
  const meta = message.meta;
  return {
    id: message.id,
    senderType: message.senderType,
    content: message.content,
    timeLabel: formatStamp(locale, message.createdAt),
    outcome: readString(meta, "outcome"),
    provider: readString(meta, "provider"),
    handoffReason: readString(meta, "handoffReason"),
    grounding: readGrounding(meta, locale),
  };
}

function readString(meta: Record<string, unknown> | null, key: string): string | null {
  const value = meta?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}

function readPolicyIds(meta: Record<string, unknown> | null): string[] {
  const value = meta?.policyIds;
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/**
 * Agent messages carry their grounding in `meta_json`. Older rows only kept the policy
 * ids, so those are lifted into policy chips rather than dropped.
 */
function readGrounding(meta: Record<string, unknown> | null, locale: Locale): ThreadGroundingChip[] {
  const raw = meta?.grounding;
  const chips: ThreadGroundingChip[] = [];

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      const kind = typeof record.kind === "string" ? record.kind : "STORE";
      const label = typeof record.label === "string" ? record.label : kind;
      chips.push({
        kind,
        label,
        detail: typeof record.detail === "string" ? record.detail : "",
        id: typeof record.id === "string" ? record.id : null,
        observedAtLabel:
          typeof record.observedAt === "string" ? formatAge(locale, record.observedAt) : null,
      });
    }
  }

  if (chips.length === 0) {
    for (const policyId of readPolicyIds(meta)) {
      chips.push({
        kind: "POLICY",
        label: "매장 정책",
        detail: "이 답변에 인용된 매장 승인 정책",
        id: policyId,
        observedAtLabel: null,
      });
    }
  }

  return chips;
}

function collectUsedPolicyIds(view: CaseView): Set<string> {
  const ids = new Set<string>();
  for (const action of view.actions) {
    for (const id of action.policyIds) ids.add(id);
  }
  for (const message of view.messages) {
    for (const id of readPolicyIds(message.meta)) ids.add(id);
  }
  return ids;
}
