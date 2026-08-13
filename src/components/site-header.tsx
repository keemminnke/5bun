"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";
import { BrandMark, LineIcon } from "@/components/deco";
import { DemoBar } from "@/components/demo-bar";
import { LocaleToggle } from "@/components/locale-toggle";
import { dict } from "@/lib/i18n";
import { merchantDict } from "@/lib/i18n-merchant";
import type { Locale } from "@/lib/types";

export function SiteHeader({ locale }: { locale: Locale }) {
  const pathname = usePathname() ?? "/";
  const isMerchant = pathname.startsWith("/merchant");
  const t = dict(locale);
  const m = merchantDict(locale);
  const merchantTabs = [
    { href: "/merchant", label: m.tabs.inventory },
    { href: "/merchant/operations", label: m.tabs.operations },
    { href: "/merchant/inbox", label: m.tabs.inbox },
    { href: "/merchant/purchase-orders", label: m.tabs.orders },
    { href: "/merchant/onboarding", label: m.tabs.onboarding },
  ];
  const consumerLinks = [
    { href: "/", label: t.nav.find },
    { href: "/gift", label: t.nav.gift },
    { href: "/app", label: t.nav.app },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--color-line-soft)] bg-[color-mix(in_srgb,var(--color-cream)_92%,transparent)] backdrop-blur-xl">
      <div className="mx-auto grid h-16 max-w-6xl grid-cols-[1fr_auto_1fr] items-center px-4">
        {/* left — the mark sits centre in the reference, so nav goes to the sides */}
        <nav className="flex items-center gap-1">
          {!isMerchant
            ? consumerLinks.map((link) => {
                const active =
                  link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={cx(
                      "rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors",
                      active
                        ? "bg-[color-mix(in_srgb,var(--color-magenta)_10%,transparent)] text-[var(--color-magenta-deep)]"
                        : "text-[var(--color-ink-soft)] hover:text-[var(--color-magenta-deep)]",
                    )}
                  >
                    {link.label}
                  </Link>
                );
              })
            : (
                <span className="text-[13px] font-semibold text-[var(--color-ink-soft)]">
                  {m.console}
                </span>
              )}
        </nav>

        <Link href="/" className="flex flex-col items-center text-[var(--color-magenta)]">
          <BrandMark className="h-7 w-6" />
          <span className="font-display text-[13px] font-bold tracking-[0.28em] text-[var(--color-magenta-deep)]">
            5BUN
          </span>
        </Link>

        <div className="flex items-center justify-end gap-1.5">
          {/* Shoppers switch language; the console is Korean-only by design. */}
          <LocaleToggle locale={locale} />
          <Link
            href="/reservations"
            className="rounded-full p-2 text-[var(--color-magenta)] transition-colors hover:bg-[var(--color-surface-tint)]"
            aria-label={t.nav.myReservations}
            title={t.nav.myReservations}
          >
            <LineIcon name="bag" />
          </Link>
          <Link
            href={isMerchant ? "/" : "/merchant"}
            className={cx(
              // On a phone the language switch matters more than the merchant door.
              "hidden rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors sm:inline-flex",
              isMerchant
                ? "border-[var(--color-line)] text-[var(--color-ink-soft)] hover:border-[var(--color-magenta)]"
                : "border-[color-mix(in_srgb,var(--color-magenta)_35%,transparent)] text-[var(--color-magenta-deep)] hover:bg-[var(--color-surface-tint)]",
            )}
          >
            {isMerchant ? t.nav.consumerView : t.nav.merchantLogin}
          </Link>
        </div>
      </div>

      {isMerchant ? (
        <div className="border-t border-[var(--color-line-soft)] bg-[var(--color-surface-tint)]">
          <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 py-1.5">
            {merchantTabs.map((tab) => {
              const active =
                tab.href === "/merchant" ? pathname === "/merchant" : pathname.startsWith(tab.href);
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className={cx(
                    "shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors",
                    active
                      ? "bg-[var(--color-magenta)] text-white"
                      : "text-[var(--color-ink-soft)] hover:text-[var(--color-magenta-deep)]",
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}

      <DemoBar locale={locale} />
    </header>
  );
}

/** Page ground. Consumer screens sit on cream; the merchant console on a cooler grey. */
export function PageShell({
  variant = "consumer",
  className,
  children,
}: {
  variant?: "consumer" | "merchant";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cx(
        "relative min-h-[calc(100vh-4rem)]",
        variant === "consumer" ? "bg-[var(--color-cream)]" : "ground-console",
      )}
    >
      <div className={cx("relative z-10 mx-auto w-full max-w-6xl px-4 py-6 sm:py-8", className)}>
        {children}
      </div>
    </div>
  );
}
