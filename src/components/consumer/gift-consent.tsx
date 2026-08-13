"use client";

import { useCallback, useEffect, useState } from "react";
import { OfferCard } from "@/components/consumer/offer-card";
import { Badge, Button, Card, Chip, cx, formatKrw, SectionHeading } from "@/components/ui";
import type { ConsentField, ConsentRequestView, Locale, Offer, SharedSignals } from "@/lib/types";
import { mt } from "@/lib/i18n-merchant";

type ProfileSummary = {
  id: string;
  personName: string;
  optInSharing: boolean;
  note: string | null;
};

const FIELD_LABELS: Record<ConsentField, string> = {
  style_preference: "선호 스타일",
  color_preference: "선호 색감",
  category_preference: "선호 카테고리",
  allergy_constraints: "알레르기 · 회피 항목",
  budget_comfort: "편안한 예산대",
};

const NEVER_SHARED: Array<[string, string]> = [
  ["purchase_history", "구매 이력"],
  ["messages", "대화 내용"],
  ["photos", "사진"],
  ["precise_location", "정확한 위치"],
  ["health_data", "건강 데이터"],
];

/** The three fields the scenario asks for. */
const REQUESTED_FIELDS: ConsentField[] = [
  "color_preference",
  "category_preference",
  "style_preference",
];

const DEFAULT_ASK =
  "We've only been dating for three weeks. I want something thoughtful from Seongsu under ₩80,000, but I don't know what she likes.";
const PURPOSE = "8만원 이하 선물 후보 추천 (1회)";
const MAX_PRICE = 80000;

export function GiftConsentFlow({
  profiles,
  locale = "ko",
}: {
  profiles: ProfileSummary[];
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const [ask, setAsk] = useState(DEFAULT_ASK);
  const [subjectId, setSubjectId] = useState(profiles[0]?.id ?? "");
  const [consent, setConsent] = useState<ConsentRequestView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<null | "send" | "decide" | "search" | "revoke">(null);
  const [approvedFields, setApprovedFields] = useState<ConsentField[]>(REQUESTED_FIELDS);
  const [note, setNote] = useState("향수는 제외하고, 실용적인 디자인 소품과 차분한 색상을 좋아한다고 공유해줘.");
  const [signals, setSignals] = useState<SharedSignals | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const subject = profiles.find((p) => p.id === subjectId) ?? null;

  // Drives the countdown so an expiring consent visibly runs down on camera.
  useEffect(() => {
    if (!consent || consent.status !== "APPROVED") return;
    const expiresAt = Date.parse(consent.expiresAt);
    const update = () => setSecondsLeft(Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [consent]);

  const reset = () => {
    setConsent(null);
    setSignals(null);
    setOffers([]);
    setError(null);
    setApprovedFields(REQUESTED_FIELDS);
  };

  async function sendRequest() {
    setPending("send");
    setError(null);
    setConsent(null);
    setSignals(null);
    setOffers([]);
    try {
      const res = await fetch("/api/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectProfileId: subjectId,
          requesterName: "Alex",
          purpose: PURPOSE,
          requestedFields: REQUESTED_FIELDS,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "연결 요청을 보내지 못했습니다.");
        return;
      }
      setConsent(data.request);
    } finally {
      setPending(null);
    }
  }

  async function decide(approve: boolean) {
    if (!consent) return;
    setPending("decide");
    setError(null);
    try {
      const res = await fetch(`/api/consent/${consent.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: approve ? "approve" : "deny",
          approvedFields: approve ? approvedFields : undefined,
          note: note.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        setError(data.error ?? "처리하지 못했습니다.");
        return;
      }
      setConsent(data.request);
      setSignals(data.request?.sharedSignals ?? null);
      // The scenario ends with candidates, not with a second button to press.
      if (approve && data.request?.status === "APPROVED") {
        await findCandidates(data.request.id);
      }
    } finally {
      setPending(null);
    }
  }

  const findCandidates = useCallback(
    async (consentRequestId?: string) => {
    const id = consentRequestId ?? consent?.id;
    if (!id) return;
    setPending("search");
    setError(null);
    try {
      const res = await fetch("/api/gift/candidates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consentRequestId: id, maxPrice: MAX_PRICE, query: ask }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "후보를 찾지 못했습니다.");
        setOffers([]);
        return;
      }
      setOffers(data.offers ?? []);
      setSignals(data.signals ?? null);
    } finally {
      setPending(null);
    }
    },
    [consent, ask],
  );

  async function revoke() {
    if (!consent) return;
    setPending("revoke");
    try {
      const res = await fetch(`/api/consent/${consent.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke" }),
      });
      const data = await res.json();
      if (res.ok && data.request) setConsent(data.request);
      // Whatever the server says, the candidates go away with the consent.
      setOffers([]);
      setSignals(null);
    } finally {
      setPending(null);
    }
  }

  const approved = consent?.status === "APPROVED";
  const revoked = consent?.status === "REVOKED" || consent?.status === "EXPIRED";

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {/* ─── buyer's agent ─────────────────────────────────────────────── */}
        <Card className="p-4 sm:p-5">
          <SectionHeading
            title={
              <span className="flex items-center gap-2">
                {t("Alex의 에이전트")}
                <Badge tone="pink">{t("구매자")}</Badge>
              </span>
            }
            subtitle={t("상대의 취향을 모를 때, 추측하지 않고 물어봅니다.")}
          />

          <label className="mt-4 block text-xs text-[var(--color-muted)]" htmlFor="gift-ask">
            {t("Alex의 요청")}
          </label>
          <textarea
            id="gift-ask"
            data-testid="gift-ask"
            value={ask}
            onChange={(event) => setAsk(event.target.value)}
            rows={3}
            className="mt-1.5 w-full resize-none rounded-xl border border-[var(--color-line)] bg-[var(--color-bg-soft)] px-3 py-2.5 text-sm leading-relaxed text-[var(--color-ink)] outline-none focus:border-[var(--color-pink)]"
          />

          <div className="mt-3 rounded-xl border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] p-3">
            <p className="text-sm leading-relaxed text-[var(--color-ink-dim)]">
              <span className="mr-1.5 rounded bg-[var(--color-surface-3)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-pink-bright)]">
                AI
              </span>
              {t("지원 님의 취향 정보를 제가 가지고 있지 않습니다. 지원 님이 선호 공유를 허용해 두었다면, 이번 추천에 필요한 항목만 1회 요청할 수 있어요. 연결 요청을 보낼까요?")}
            </p>
          </div>

          <p className="mt-4 text-xs text-[var(--color-muted)]">{t("받는 사람")}</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {profiles.map((profile) => (
              <button
                key={profile.id}
                type="button"
                data-testid={`subject-${profile.id}`}
                onClick={() => {
                  setSubjectId(profile.id);
                  reset();
                }}
                className={cx(
                  "rounded-xl border px-3 py-2 text-left text-sm transition-colors",
                  subjectId === profile.id
                    ? "border-[var(--color-pink)] bg-[color-mix(in_srgb,var(--color-pink)_12%,transparent)] text-[var(--color-ink)]"
                    : "border-[var(--color-line)] text-[var(--color-ink-dim)] hover:border-[var(--color-line)]",
                )}
              >
                <span className="font-medium">{profile.personName}</span>
                <span className="ml-2 text-[11px] text-[var(--color-muted)]">
                  {profile.optInSharing ? t("공유 허용됨") : t("공유 꺼짐")}
                </span>
              </button>
            ))}
          </div>

          <Button
            className="mt-3 w-full"
            onClick={sendRequest}
            disabled={pending !== null || !subjectId}
            data-testid="consent-send"
          >
            {pending === "send"
              ? t("요청 보내는 중…")
              : locale === "ko"
                ? `${subject?.personName ?? ""} 님 에이전트에 연결 요청`
                : locale === "en"
                  ? `Ask ${subject?.personName ?? ""}'s agent`
                  : `向 ${subject?.personName ?? ""} 的代理请求`}
          </Button>

          {error ? (
            <p
              data-testid="consent-error"
              className="mt-3 rounded-lg border border-[color-mix(in_srgb,var(--color-low)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-low)_10%,transparent)] px-3 py-2 text-xs leading-relaxed text-[var(--color-low)]"
            >
              {error}
            </p>
          ) : null}

          {signals && approved ? (
            <div
              data-testid="shared-signals"
              className="mt-4 rounded-xl border border-[color-mix(in_srgb,var(--color-high)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-high)_8%,transparent)] p-3"
            >
              <p className="text-xs font-medium text-[var(--color-high)]">
                {t("전달받은 선호 신호")}
              </p>
              <dl className="mt-2 space-y-1 font-mono text-[11px] text-[var(--color-ink-dim)]">
                <SignalRow label="style" value={signals.style.join(" / ") || "—"} />
                <SignalRow label="color" value={signals.colorTone ?? "—"} />
                <SignalRow label="category" value={signals.categories.join(" | ") || "—"} />
                <SignalRow
                  label="excludes"
                  value={signals.excludes.length ? signals.excludes.join(", ") : "—"}
                />
              </dl>
            </div>
          ) : null}

          {consent && consent.status !== "PENDING" ? (
            // Always visible, even when every requested field was approved: what the buyer
            // did *not* receive is as much a part of the answer as what they did.
            <div
              data-testid="withheld-signals"
              className="mt-2 rounded-lg border border-[var(--color-line-soft)] px-3 py-2 text-[11px] leading-relaxed text-[var(--color-muted)]"
            >
              <span className="text-[var(--color-ink-dim)]">{t("전달되지 않은 항목")}</span>{" "}
              {consent.withheldFields.length > 0
                ? `· ${consent.withheldFields.map((f) => FIELD_LABELS[f] ?? f).join(" · ")}`
                : null}
              <span className="block">
                · {NEVER_SHARED.map(([, label]) => t(label)).join(" · ")} ({t("공유 불가 항목")})
              </span>
            </div>
          ) : null}

          {approved ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button onClick={() => findCandidates()} disabled={pending !== null}>
                {pending === "search" ? t("찾는 중…") : t("후보 다시 찾기")}
              </Button>
              <Button variant="danger" onClick={revoke} disabled={pending !== null} data-testid="consent-revoke">
                {t("동의 철회")}
              </Button>
              <span
                data-testid="consent-countdown"
                className="tnum text-[11px] text-[var(--color-muted)]"
              >
                {t("남은 시간")} {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
              </span>
            </div>
          ) : null}

          {revoked ? (
            <p
              data-testid="consent-revoked"
              className="mt-4 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 py-2 text-xs text-[var(--color-ink-dim)]"
            >
              동의가 {consent?.status === "EXPIRED" ? "만료" : "철회"}되어 더 이상 사용할 수 없습니다.
              후보 목록도 함께 사라집니다.
            </p>
          ) : null}
        </Card>

        {/* ─── subject's agent ───────────────────────────────────────────── */}
        <Card className="p-4 sm:p-5">
          <SectionHeading
            title={
              <span className="flex items-center gap-2">
                {locale === "ko"
                  ? `${subject?.personName ?? "상대"} 님의 에이전트`
                  : locale === "en"
                    ? `${subject?.personName ?? "Their"}'s agent`
                    : `${subject?.personName ?? "对方"} 的代理`}
                <Badge tone="neutral">{t("받는 사람")}</Badge>
              </span>
            }
            subtitle={t("요청 내용을 본인이 먼저 확인하고, 항목별로 고릅니다.")}
          />

          {!consent ? (
            <p className="mt-6 rounded-xl border border-dashed border-[var(--color-line)] px-4 py-8 text-center text-xs text-[var(--color-muted)]">
              {t("아직 받은 요청이 없습니다.")}
              <br />
              {t("왼쪽에서 연결 요청을 보내면 여기에 표시됩니다.")}
            </p>
          ) : (
            <div data-testid="consent-request" className="mt-4 space-y-3">
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg-soft)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[var(--color-ink)]">
                    {locale === "ko"
                      ? `${consent.requesterName} 님의 에이전트가 요청했습니다`
                      : locale === "en"
                        ? `${consent.requesterName}'s agent is asking`
                        : `${consent.requesterName} 的代理提出了请求`}
                  </span>
                  <Badge tone={approved ? "high" : revoked ? "neutral" : "medium"}>
                    {consent.status}
                  </Badge>
                </div>
                <p className="mt-1.5 text-xs text-[var(--color-ink-dim)]">
                  {t("목적")} · {consent.purpose}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">
                  {t("유효 시간")} · {new Date(consent.expiresAt).toLocaleTimeString("ko-KR")}
                </p>
              </div>

              <div>
                <p className="text-xs text-[var(--color-muted)]">
                  {t("요청된 항목 — 원하는 것만 고르세요")}
                </p>
                <div className="mt-1.5 space-y-1.5">
                  {consent.requestedFields.map((field) => {
                    const checked = approvedFields.includes(field);
                    return (
                      <label
                        key={field}
                        data-testid={`consent-field-${field}`}
                        className={cx(
                          "flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors",
                          checked
                            ? "border-[color-mix(in_srgb,var(--color-pink)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_8%,transparent)]"
                            : "border-[var(--color-line)]",
                        )}
                      >
                        <input
                          type="checkbox"
                          data-testid={`consent-field-toggle-${field}`}
                          checked={checked}
                          disabled={consent.status !== "PENDING"}
                          onChange={(event) =>
                            setApprovedFields((current) =>
                              event.target.checked
                                ? [...current, field]
                                : current.filter((f) => f !== field),
                            )
                          }
                          className="h-4 w-4 accent-[var(--color-pink)]"
                        />
                        <span className="text-[var(--color-ink-dim)]">
                          {t(FIELD_LABELS[field] ?? field)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div
                data-testid="never-shared"
                className="rounded-xl border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] p-3"
              >
                <p className="text-[11px] font-medium text-[var(--color-ink-dim)]">
                  {t("이 항목들은 어떤 경우에도 공유되지 않습니다")}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {NEVER_SHARED.map(([key, label]) => (
                    <Chip key={key}>
                      <span className="line-through opacity-70">{t(label)}</span>
                    </Chip>
                  ))}
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-[var(--color-muted)]">
                  {t("기본값이 꺼져 있는 게 아니라, 교환 형식에 아예 없는 항목입니다.")}
                </p>
              </div>

              {consent.status === "PENDING" ? (
                <>
                  <label className="block text-xs text-[var(--color-muted)]" htmlFor="consent-note">
                    {t("덧붙일 메모 (선택)")}
                  </label>
                  <textarea
                    id="consent-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    rows={2}
                    className="w-full resize-none rounded-xl border border-[var(--color-line)] bg-[var(--color-bg-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--color-ink)] outline-none focus:border-[var(--color-pink)]"
                  />
                  <div className="flex gap-2">
                    <Button
                      onClick={() => decide(true)}
                      disabled={pending !== null || approvedFields.length === 0}
                      data-testid="consent-approve"
                      className="flex-1"
                    >
                      {pending === "decide" ? t("처리 중…") : t("선택한 항목만 공유")}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => decide(false)}
                      disabled={pending !== null}
                      data-testid="consent-deny"
                    >
                      {t("거절")}
                    </Button>
                  </div>
                </>
              ) : null}

              {consent.subjectNote && consent.status !== "PENDING" ? (
                <p className="rounded-lg bg-[var(--color-surface-2)] px-3 py-2 text-xs text-[var(--color-ink-dim)]">
                  “{consent.subjectNote}”
                </p>
              ) : null}

              <details className="rounded-lg border border-[var(--color-line-soft)] px-3 py-2 text-[11px]">
                <summary className="cursor-pointer list-none text-[var(--color-muted)]">
                  {t("동의 감사 기록")} · {consent.events.length}
                </summary>
                <ul className="mt-2 space-y-1">
                  {consent.events.map((event) => (
                    <li key={event.id} className="flex justify-between gap-3 text-[var(--color-muted)]">
                      <span className="font-mono">{event.action}</span>
                      <span>{new Date(event.createdAt).toLocaleTimeString("ko-KR")}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}
        </Card>
      </div>

      {offers.length > 0 ? (
        <section className="space-y-3">
          <SectionHeading
            title={t("동의받은 신호로 좁힌 후보")}
            subtitle={`${formatKrw(MAX_PRICE)} 이하 · 재고가 확인된 상품만 표시합니다. 예약과 결제는 구매자가 최종 승인합니다.`}
          />
          <div className="space-y-3">
            {offers.map((offer, index) => (
              <div key={offer.offerId} data-testid="gift-candidate" data-offer-id={offer.offerId}>
                <OfferCard offer={offer} rank={index} onHold={async () => undefined} disabled />
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function SignalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[var(--color-muted)]">{label}</dt>
      <dd className="text-right text-[var(--color-ink)]">{value}</dd>
    </div>
  );
}
