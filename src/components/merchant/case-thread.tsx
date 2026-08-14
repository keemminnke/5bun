"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Chip, cx } from "@/components/ui";
import { mt } from "@/lib/i18n-merchant";
import type { Locale } from "@/lib/types";

/**
 * The case detail surface is an audit view, not a chat app: every message keeps its
 * sender, its timestamp and the grounding the agent used, side by side. Timestamps are
 * formatted on the server and passed in as labels so nothing here depends on the
 * viewer's clock.
 */

export type ThreadGroundingChip = {
  kind: string;
  label: string;
  detail: string;
  id: string | null;
  observedAtLabel: string | null;
};

export type ThreadMessage = {
  id: string;
  senderType: "CUSTOMER" | "AGENT" | "MERCHANT_USER" | "SYSTEM";
  content: string;
  timeLabel: string;
  /** From the agent message meta: AUTO_RESOLVED | NEEDS_HUMAN | INFO_ONLY. */
  outcome: string | null;
  provider: string | null;
  handoffReason: string | null;
  grounding: ThreadGroundingChip[];
};

const KIND_LABELS: Record<string, string> = {
  POLICY: "정책",
  INVENTORY: "재고",
  HOLD: "예약",
  ORDER: "주문",
  STORE: "매장",
};

const OUTCOME_LABELS: Record<string, string> = {
  AUTO_RESOLVED: "자동 처리 완료",
  NEEDS_HUMAN: "점주에게 인계",
  INFO_ONLY: "정보 안내",
};

const OUTCOME_TONES: Record<string, "high" | "pink" | "info"> = {
  AUTO_RESOLVED: "high",
  NEEDS_HUMAN: "pink",
  INFO_ONLY: "info",
};

export function CaseThread({
  messages,
  customerName,
  locale = "ko",
}: {
  messages: ThreadMessage[];
  customerName: string | null;
  locale?: Locale;
}) {
  if (messages.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--color-line)] px-3 py-6 text-center text-xs text-[var(--color-muted)]">
        {mt(locale, "아직 대화 내역이 없습니다.")}
      </p>
    );
  }

  return (
    <ol className="space-y-3">
      {messages.map((message) => (
        <ThreadRow
          key={message.id}
          message={message}
          customerName={customerName}
          locale={locale}
        />
      ))}
    </ol>
  );
}

function ThreadRow({
  message,
  customerName,
  locale,
}: {
  message: ThreadMessage;
  customerName: string | null;
  locale: Locale;
}) {
  const isAgent = message.senderType === "AGENT";
  const isMerchant = message.senderType === "MERCHANT_USER";
  const isSystem = message.senderType === "SYSTEM";

  const t = (korean: string) => mt(locale, korean);
  const senderLabel = isAgent
    ? t("고객응대 에이전트")
    : isMerchant
      ? t("점주")
      : isSystem
        ? t("시스템")
        : `${t("고객")}${customerName ? ` · ${customerName}` : ""}`;

  return (
    <li
      className={cx(
        "min-w-0 rounded-xl border px-3 py-2.5",
        isAgent &&
          "border-[var(--color-line)] border-l-2 border-l-[var(--color-pink)] bg-[color-mix(in_srgb,var(--color-pink)_7%,var(--color-surface))]",
        isMerchant &&
          "border-[var(--color-line)] border-l-2 border-l-[var(--color-info)] bg-[var(--color-surface-2)]",
        isSystem && "border-dashed border-[var(--color-line-soft)] bg-transparent",
        !isAgent && !isMerchant && !isSystem &&
          "border-[var(--color-line-soft)] bg-[var(--color-surface)] sm:mr-8",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {isAgent ? (
          <span className="rounded bg-[var(--color-pink)] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white">
            AI
          </span>
        ) : null}
        <span
          className={cx(
            "text-[11px] font-semibold",
            isAgent ? "text-[var(--color-pink-bright)]" : "text-[var(--color-ink-dim)]",
          )}
        >
          {senderLabel}
        </span>
        {isAgent && message.outcome ? (
          <Badge tone={OUTCOME_TONES[message.outcome] ?? "neutral"}>
            {t(OUTCOME_LABELS[message.outcome] ?? message.outcome)}
          </Badge>
        ) : null}
        {isAgent && message.provider ? (
          <span className="font-mono text-[9px] uppercase text-[var(--color-muted)]">
            {message.provider === "XAI" ? "grok" : "demo agent"}
          </span>
        ) : null}
        <span className="tnum ml-auto shrink-0 text-[11px] text-[var(--color-muted)]">
          {message.timeLabel}
        </span>
      </div>

      <p className="mt-1.5 text-sm leading-relaxed break-words text-[var(--color-ink)]">
        {message.content}
      </p>

      {message.handoffReason ? (
        <p className="mt-2 rounded-lg border border-[color-mix(in_srgb,var(--color-medium)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-medium)_10%,transparent)] px-2 py-1.5 text-[11px] leading-relaxed text-[var(--color-medium)]">
          {t("점주 인계 사유")} · {message.handoffReason}
        </p>
      ) : null}

      {message.grounding.length > 0 ? (
        <div className="mt-2">
          <p className="text-[10px] uppercase tracking-wider text-[var(--color-muted)]">
            {t("이 답변의 근거")}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {message.grounding.map((chip, index) => (
              <Chip
                key={`${message.id}-${chip.id ?? chip.label}-${index}`}
                className="font-mono text-[10px] text-[var(--color-ink-dim)]"
              >
                <span title={chip.detail || chip.label}>
                  [{t(KIND_LABELS[chip.kind] ?? chip.kind)} {chip.id ?? chip.label}
                  {chip.observedAtLabel ? ` · ${chip.observedAtLabel}` : ""}]
                </span>
              </Chip>
            ))}
          </div>
        </div>
      ) : null}
    </li>
  );
}

/* ─────────────────────────── merchant resolution action ─────────────────────────── */

const DEFAULT_NOTE = "점주가 직접 확인하고 고객에게 안내했습니다.";

const QUICK_NOTES = [
  "고객에게 연락해 매장 방문 시 처리하기로 안내했습니다.",
  "정책 범위 내에서 확인 후 환불 처리했습니다.",
  "추가 확인이 필요해 고객에게 다시 연락하기로 했습니다.",
];

export function CaseResolveForm({
  caseId,
  merchantUserId,
  merchantUserName,
  locale = "ko",
}: {
  caseId: string;
  merchantUserId: string;
  merchantUserName: string;
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const router = useRouter();
  const [note, setNote] = useState(mt(locale, DEFAULT_NOTE));
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (pending) return;
    const trimmed = note.trim();
    if (!trimmed) {
      setError(t("처리 내용을 입력해 주세요."));
      return;
    }
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/customer-service/cases/${caseId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ merchantUserId, note: trimmed }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? t("처리에 실패했습니다."));
        return;
      }
      setDone(true);
      router.refresh();
    } catch {
      setError(t("네트워크 오류로 처리하지 못했습니다. 잠시 후 다시 시도해 주세요."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor="case-resolve-note" className="block text-[11px] text-[var(--color-muted)]">
        {t("처리 내용 (고객 대화에 점주 메시지로 남습니다)")}
      </label>
      <textarea
        id="case-resolve-note"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        rows={3}
        disabled={pending}
        className="w-full resize-y rounded-xl border border-[var(--color-line)] bg-[var(--color-bg-soft)] px-3 py-2 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] disabled:opacity-60"
        placeholder={t("예: 고객에게 연락해 환불 절차를 안내했습니다.")}
      />

      <div className="flex flex-wrap gap-1">
        {QUICK_NOTES.map((quick) => (
          <button
            key={quick}
            type="button"
            disabled={pending}
            onClick={() => setNote(t(quick))}
            className="max-w-full truncate rounded-md border border-[var(--color-line-soft)] bg-[var(--color-surface-2)] px-2 py-1 text-[11px] text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink-dim)] disabled:opacity-50"
          >
            {t(quick)}
          </button>
        ))}
      </div>

      <Button
        type="button"
        onClick={submit}
        disabled={pending}
        className="w-full"
        aria-busy={pending}
      >
        {pending ? t("처리 중…") : t("점주 처리 완료")}
      </Button>

      <p className="text-[11px] text-[var(--color-muted)]">
        {t("처리자")} {merchantUserName} ·{" "}
        <span className="font-mono text-[10px]">{merchantUserId}</span>
      </p>

      {error ? (
        <p className="rounded-lg border border-[color-mix(in_srgb,var(--color-low)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-low)_10%,transparent)] px-2 py-1.5 text-[11px] text-[var(--color-low)]">
          {error}
        </p>
      ) : null}

      {done ? (
        <p className="rounded-lg border border-[color-mix(in_srgb,var(--color-high)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-high)_10%,transparent)] px-2 py-1.5 text-[11px] text-[var(--color-high)]">
          {t("점주 처리 완료로 기록했습니다. 대화와 감사 로그에 반영되었습니다.")}
        </p>
      ) : null}
    </div>
  );
}
