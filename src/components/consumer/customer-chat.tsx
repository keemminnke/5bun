"use client";

import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import type { HoldStatus } from "@/db/schema";
import type { Locale } from "@/lib/types";
import { ConfidenceMeter } from "@/components/confidence";
import { freshnessLabel, mt, statusDict } from "@/lib/i18n-merchant";
import { Badge, Button, Card, Chip, SectionHeading, cx, formatKrw } from "@/components/ui";
import { formatAge, formatClock } from "@/lib/time";
import type { CustomerServiceReply } from "@/lib/types";

/**
 * The customer-service thread (brief steps 14–16).
 *
 * The agent answer is never shown on its own: every reply carries the grounding strip it
 * was assembled from (policy id, stock snapshot with its observed_at, hold status) and the
 * tools it ran. A `NEEDS_HUMAN` outcome is a designed outcome — an amber handoff block,
 * never an error state.
 */

type Grounding = CustomerServiceReply["grounding"][number];
type AgentAction = CustomerServiceReply["actions"][number];

type ChatItem =
  | { id: string; kind: "CUSTOMER"; text: string; at: string }
  | {
      id: string;
      kind: "AGENT";
      reply: CustomerServiceReply;
      holdStatusAtSend: HoldStatus;
      at: string;
    };

/** The first chip is the demo script's step 14 sentence, verbatim. */
const QUICK_REPLIES = [
  "면접이 늦어져서 8시 30분에 갈 것 같아요. 예약을 30분 연장할 수 있나요?",
  "픽업 코드랑 매장 위치를 다시 알려주세요.",
  "같은 사이즈로 다른 색상도 지금 살 수 있나요?",
];

const GROUNDING_LABELS: Record<Grounding["kind"], string> = {
  INVENTORY: "재고",
  HOLD: "예약",
  POLICY: "정책",
  ORDER: "주문",
  STORE: "매장",
};

/** "3분 전 확인" for a stock snapshot, "4분 전 적용" for a policy — same timestamp, different verb. */
const OBSERVED_SUFFIX: Record<Grounding["kind"], string> = {
  INVENTORY: "확인",
  HOLD: "기준",
  POLICY: "적용",
  ORDER: "기준",
  STORE: "기준",
};

const ACTION_LABELS: Record<AgentAction["status"], string> = {
  EXECUTED: "실행됨",
  BLOCKED: "안전 장치 작동",
  PENDING_APPROVAL: "점주 승인 대기",
  FAILED: "실패",
};

const ACTION_TONES: Record<AgentAction["status"], "high" | "medium" | "info" | "low"> = {
  EXECUTED: "high",
  BLOCKED: "medium",
  PENDING_APPROVAL: "info",
  FAILED: "low",
};

export function CustomerChat({
  storeId,
  holdId,
  holdStatus,
  customerName,
  locale = "ko",
}: {
  storeId: string;
  holdId: string;
  holdStatus: HoldStatus;
  customerName: string | null;
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const router = useRouter();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sequence = useRef(0);

  const [items, setItems] = useState<ChatItem[]>([]);
  const [input, setInput] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(raw: string) {
    const message = raw.trim();
    if (!message || pending) return;

    const seq = ++sequence.current;
    const statusAtSend = holdStatus;
    setItems((prev) => [
      ...prev,
      { id: `q${seq}`, kind: "CUSTOMER", text: message, at: new Date().toISOString() },
    ]);
    setInput("");
    setPending(true);
    setError(null);

    try {
      const res = await fetch("/api/customer-service/message", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeId, holdId, message, conversationId, customerName }),
      });
      const payload: unknown = await res.json();

      if (!res.ok) {
        const detail = payload as { error?: string };
        setError(detail.error ?? t("답변을 받지 못했습니다. 다시 시도해 주세요."));
        return;
      }

      const reply = payload as CustomerServiceReply;
      setConversationId(reply.conversationId);
      setItems((prev) => [
        ...prev,
        {
          id: `a${seq}`,
          kind: "AGENT",
          reply,
          holdStatusAtSend: statusAtSend,
          at: new Date().toISOString(),
        },
      ]);
      // The reply may have moved the deadline — re-render the server data behind it.
      router.refresh();
    } catch {
      setError(t("네트워크 오류로 메시지를 보내지 못했습니다."));
    } finally {
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(input);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter breaks — and never while a Korean IME is composing.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(input);
    }
  }

  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <SectionHeading
        title={t("고객응대 에이전트")}
        subtitle={t("예약·재고·매장 정책을 직접 확인한 뒤 답변합니다.")}
        action={<Badge tone="pink">{t("AI 응대")}</Badge>}
      />

      <div className="mt-4 space-y-3">
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--color-line)] p-3.5 text-xs leading-relaxed text-[var(--color-muted)]">
            {t("픽업 시간 변경, 예약 상태, 재고 문의를 남겨보세요. 모든 답변에는 어떤 근거로 답했는지 함께 표시됩니다.")}
          </p>
        ) : null}

        {items.map((item) =>
          item.kind === "CUSTOMER" ? (
            <div
              key={item.id}
              className="ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-[color-mix(in_srgb,var(--color-pink)_18%,var(--color-surface-2))] px-3.5 py-2.5"
            >
              <p className="whitespace-pre-line break-words text-sm leading-relaxed text-[var(--color-ink)]">
                {item.text}
              </p>
              <p className="tnum mt-1 text-right text-[10px] text-[var(--color-muted)]">
                {formatClock(locale, item.at)}
              </p>
            </div>
          ) : (
            <AgentReply
              key={item.id}
              reply={item.reply}
              holdStatusAtSend={item.holdStatusAtSend}
              at={item.at}
              locale={locale}
            />
          ),
        )}

        {pending ? <PendingTrace locale={locale} /> : null}
        {error ? (
          <p className="rounded-xl border border-[color-mix(in_srgb,var(--color-low)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-low)_10%,transparent)] px-3 py-2 text-xs text-[var(--color-low)]">
            {error}
          </p>
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {QUICK_REPLIES.map((text, index) => (
          <button
            key={text}
            type="button"
            data-testid={`cs-quick-${index}`}
            disabled={pending}
            onClick={() => {
              setInput(t(text));
              inputRef.current?.focus();
            }}
            className="max-w-full rounded-full border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 py-1.5 text-left text-[11px] leading-snug text-[var(--color-ink-dim)] transition-colors hover:border-[var(--color-pink)] hover:text-[var(--color-ink)] disabled:opacity-45"
          >
            {t(text)}
          </button>
        ))}
      </div>

      <form onSubmit={onSubmit} className="mt-3">
        <textarea
          ref={inputRef}
          data-testid="cs-input"
          rows={2}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("예: 8시 30분에 도착할 것 같아요. 예약을 연장할 수 있나요?")}
          className="w-full resize-none rounded-xl border border-[var(--color-line)] bg-[var(--color-bg-soft)] px-3 py-2.5 text-sm leading-relaxed text-[var(--color-ink)] transition-colors placeholder:text-[var(--color-muted)] focus:border-[var(--color-pink)]"
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10px] text-[var(--color-muted)]">{t("Enter 전송 · Shift+Enter 줄바꿈")}</p>
          <Button
            type="submit"
            data-testid="cs-send"
            disabled={pending || input.trim().length === 0}
          >
            {pending ? t("근거 확인 중…") : t("보내기")}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/* ───────────────────────────────── agent reply ──────────────────────────────── */

function AgentReply({
  reply,
  holdStatusAtSend,
  at,
  locale,
}: {
  reply: CustomerServiceReply;
  holdStatusAtSend: HoldStatus;
  at: string;
  locale: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const needsHuman = reply.outcome === "NEEDS_HUMAN";

  return (
    <div
      data-testid="cs-reply"
      data-outcome={reply.outcome}
      className={cx(
        "min-w-0 rounded-2xl rounded-bl-md border border-l-2 bg-[var(--color-surface)] p-3.5",
        needsHuman
          ? "border-[var(--color-line)] border-l-[var(--color-medium)]"
          : "border-[var(--color-line)] border-l-[var(--color-pink)]",
      )}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="pink">
          {t("고객응대 에이전트")}
          <span className="font-mono text-[9px] uppercase opacity-60">AI</span>
        </Badge>
        <Chip>{statusDict(locale).category[reply.category] ?? reply.category}</Chip>
        <Chip>{reply.provider === "XAI" ? t("Grok 작성") : t("Demo Agent 작성")}</Chip>
        <span className="tnum ml-auto text-[10px] text-[var(--color-muted)]">
          {formatClock(locale, at)}
        </span>
      </div>

      <p className="mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-[var(--color-ink)]">
        {reply.message}
      </p>

      {needsHuman ? <HandoffBlock reason={reply.handoffReason} locale={locale} /> : null}

      {reply.grounding.length > 0 ? (
        <div className="mt-3">
          <p className="text-[10px] uppercase tracking-wider text-[var(--color-muted)]">{t("답변 근거")}</p>
          <ul data-testid="cs-grounding" className="mt-1.5 flex flex-col gap-1.5">
            {reply.grounding.map((item, index) => (
              <li
                key={`${item.kind}-${item.id ?? index}`}
                data-kind={item.kind}
                className="min-w-0 rounded-lg border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] px-2.5 py-1.5"
              >
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  <span className="rounded bg-[var(--color-surface-3)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-ink-dim)]">
                    {GROUNDING_LABELS[item.kind]}
                  </span>
                  <span className="min-w-0 break-all font-mono text-[10px] text-[var(--color-pink-bright)]">
                    {groundingToken(item, holdStatusAtSend)}
                  </span>
                  {item.observedAt ? (
                    <span className="tnum ml-auto shrink-0 text-[10px] text-[var(--color-muted)]">
                      {formatAge(locale, item.observedAt)} {OBSERVED_SUFFIX[item.kind]}
                    </span>
                  ) : null}
                </p>
                <p className="mt-1 break-words text-[11px] leading-relaxed text-[var(--color-muted)]">
                  {item.detail}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {reply.actions.length > 0 ? <ActionLog actions={reply.actions} locale={locale} /> : null}

      {reply.substitutes && reply.substitutes.length > 0 ? (
        <div className="mt-3">
          <p className="text-[11px] font-medium text-[var(--color-ink-dim)]">{t("대체 상품 제안")}</p>
          <ul className="mt-1.5 space-y-2">
            {reply.substitutes.map((substitute) => (
              <li
                key={substitute.offerId}
                data-testid="substitute-card"
                data-offer-id={substitute.offerId}
                className="min-w-0 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg-soft)] p-3"
              >
                <p className="break-words text-sm font-medium text-[var(--color-ink)]">
                  {substitute.product.name}
                </p>
                <p className="tnum mt-0.5 text-xs text-[var(--color-muted)]">
                  {substitute.store.name} · {t("도보")} {substitute.walkingMinutes}
                  {t("분")} ·{" "}
                  {formatKrw(substitute.product.price)}
                </p>
                <div className="mt-2">
                  <ConfidenceMeter
                    size="sm"
                    probability={substitute.inventory.pAvailable}
                    bucket={substitute.inventory.bucket}
                    freshnessLabel={freshnessLabel(
                      locale,
                      substitute.inventory.source,
                      substitute.inventory.confidence.ageMinutes,
                    )}
                    locale={locale}
                    live={
                      substitute.store.connectorKind === "POS" &&
                      substitute.store.connectorStatus === "HEALTHY"
                    }
                  />
                </div>
                <p className="mt-2 break-words text-[11px] leading-relaxed text-[var(--color-ink-dim)]">
                  {substitute.substituteReason}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Escalation is a feature: amber, calm, and explicit about what happens next. */
function HandoffBlock({ reason, locale }: { reason: string | null; locale: Locale }) {
  const t = (korean: string) => mt(locale, korean);
  return (
    <div className="mt-3 rounded-xl border border-[color-mix(in_srgb,var(--color-medium)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-medium)_12%,transparent)] p-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--color-medium)]">
        <span aria-hidden="true">↗</span>
        {t("점주에게 전달됨")}
      </p>
      {reason ? (
        <p className="mt-1 break-words text-xs leading-relaxed text-[var(--color-ink-dim)]">
          {reason}
        </p>
      ) : null}
      <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--color-muted)]">
        {t("정책 범위를 벗어난 요청은 에이전트가 임의로 처리하지 않고 점주 확인을 받습니다. 기존 예약은 그대로 유지됩니다.")}
      </p>
    </div>
  );
}

function ActionLog({ actions, locale }: { actions: AgentAction[]; locale: Locale }) {
  const t = (korean: string) => mt(locale, korean);
  return (
    <details className="group mt-3 rounded-lg border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] px-2.5 py-1.5">
      <summary className="cursor-pointer list-none text-[11px] text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink-dim)]">
        <span className="group-open:hidden">
          {t("에이전트가 사용한 도구 보기")} ({actions.length})
        </span>
        <span className="hidden group-open:inline">{t("도구 기록 접기")}</span>
      </summary>
      <ul className="mt-1.5 space-y-1.5">
        {actions.map((action, index) => (
          <li key={`${action.toolName}-${index}`} className="flex flex-wrap items-center gap-1.5">
            <Badge tone={ACTION_TONES[action.status]}>{ACTION_LABELS[action.status]}</Badge>
            <span className="break-all font-mono text-[10px] text-[var(--color-ink-dim)]">
              {action.toolName}
            </span>
            <span className="w-full break-words text-[11px] leading-relaxed text-[var(--color-muted)]">
              {action.summary}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function PendingTrace({ locale }: { locale: Locale }) {
  const t = (korean: string) => mt(locale, korean);
  return (
    <div className="min-w-0 rounded-2xl rounded-bl-md border border-[var(--color-line)] border-l-2 border-l-[var(--color-pink)] bg-[var(--color-surface)] p-3.5">
      <p className="text-xs text-[var(--color-muted)]">
        {t("근거 확인 중 · 예약 상태 → 재고 스냅샷 → 매장 정책")}
      </p>
      <div className="relative mt-2 h-1 overflow-hidden rounded-full bg-[var(--color-surface-3)]">
        <div className="animate-sweep absolute inset-y-0 w-1/3 rounded-full bg-[var(--color-pink)]" />
      </div>
    </div>
  );
}

/** The short, quotable token for a chip: `정책 pol_store_1_extension`, `예약 CONFIRMED`. */
function groundingToken(item: Grounding, holdStatusAtSend: HoldStatus): string {
  if (item.kind === "HOLD") return holdStatusAtSend;
  return item.id ?? item.label;
}
