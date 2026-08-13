"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { LOCALE_COOKIE, LOCALE_LABELS } from "@/lib/i18n";
import { LOCALES, type Locale } from "@/lib/types";
import { cx } from "@/components/ui";

/**
 * KO / EN / 中 switch.
 *
 * Writes a cookie and refreshes so server-rendered copy re-renders in the new language.
 * The choice is also the default the agent answers in, though a message typed in another
 * language still wins — a Korean sentence gets a Korean reply even in English mode.
 */
export function LocaleToggle({ locale, className }: { locale: Locale; className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(next: Locale) {
    if (next === locale) return;
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    startTransition(() => router.refresh());
  }

  return (
    <div
      className={cx(
        "flex items-center rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5",
        pending && "opacity-70",
        className,
      )}
      role="group"
      aria-label="Language"
    >
      {LOCALES.map((code) => (
        <button
          key={code}
          type="button"
          data-testid={`locale-${code}`}
          aria-pressed={code === locale}
          title={LOCALE_LABELS[code].name}
          onClick={() => choose(code)}
          className={cx(
            "rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors",
            code === locale
              ? "bg-[var(--color-magenta)] text-white"
              : "text-[var(--color-muted)] hover:text-[var(--color-magenta-deep)]",
          )}
        >
          {LOCALE_LABELS[code].short}
        </button>
      ))}
    </div>
  );
}
