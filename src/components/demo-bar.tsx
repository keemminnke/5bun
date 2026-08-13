"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cx } from "@/components/ui";
import type { Locale, ProviderStatus } from "@/lib/types";
import { dict } from "@/lib/i18n";
import { mt } from "@/lib/i18n-merchant";

/**
 * Always-visible strip: which agent provider is live, and that the data is mock.
 * The reset button re-seeds so `observed_at` values are fresh right before recording.
 */
export function DemoBar({ locale = "ko" }: { locale?: Locale }) {
  const t = dict(locale).demo;
  const router = useRouter();
  const [status, setStatus] = useState<ProviderStatus | null>(null);
  const [resetAt, setResetAt] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/provider")
      .then((r) => r.json())
      .then((data) => {
        if (alive) setStatus(data.status ?? null);
      })
      .catch(() => {
        // The badge must never sit on "확인 중" forever — say what we actually know.
        if (alive) {
          setStatus({
            provider: "DEMO",
            model: "demo-agent",
            configured: false,
            label: "Demo Agent · 결정적 규칙 엔진",
            detail: "provider 상태를 불러오지 못했습니다.",
          });
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  async function reset() {
    setResetting(true);
    try {
      const res = await fetch("/api/demo/reset", { method: "POST" });
      const data = await res.json();
      setResetAt(data.seededAt ?? new Date().toISOString());
      startTransition(() => router.refresh());
    } finally {
      setResetting(false);
    }
  }

  const isXai = status?.provider === "XAI";

  return (
    <div className="border-t border-[var(--color-line-soft)] bg-[var(--color-bg)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-surface-2)] px-2 py-0.5 font-mono uppercase tracking-wide text-[var(--color-muted)]">
          {t.mode}
        </span>
        <span className="text-[var(--color-muted)]">{t.note}</span>

        <span
          className={cx(
            "ml-auto inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-medium",
            isXai
              ? "border-[color-mix(in_srgb,var(--color-pink)_45%,transparent)] text-[var(--color-pink-bright)]"
              : "border-[var(--color-line)] text-[var(--color-ink-dim)]",
          )}
          title={status?.detail ?? ""}
        >
          <span
            className={cx(
              "h-1.5 w-1.5 rounded-full",
              isXai ? "bg-[var(--color-pink)]" : "bg-[var(--color-muted)]",
            )}
          />
          {status ? mt(locale, status.label) : t.checking}
        </span>

        <button
          type="button"
          onClick={reset}
          disabled={resetting || pending}
          className="rounded-md border border-[var(--color-line)] px-2 py-0.5 font-medium text-[var(--color-ink-dim)] transition-colors hover:border-[var(--color-pink)] hover:text-[var(--color-ink)] disabled:opacity-50"
          title={t.resetTitle}
        >
          {resetting || pending ? t.resetting : t.reset}
        </button>
        {resetAt ? <span className="text-[var(--color-high)]">{t.done}</span> : null}
      </div>
    </div>
  );
}
