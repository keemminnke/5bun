import Link from "next/link";
import { PageShell } from "@/components/site-header";
import { BrandMark, DecoFrame, LineIcon, NodeDivider, Ribbon } from "@/components/deco";
import { Badge, MockNote } from "@/components/ui";
import { AppPreview } from "@/components/consumer/app-preview";
import { dict } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "모바일 앱 — 5BUN",
};

/**
 * The app screen at its real size and fully usable — the frame below runs the live site
 * at a phone viewport rather than showing pictures of it.
 */
export default async function AppShowcasePage() {
  const locale = await getLocale();
  const t = dict(locale).app;

  return (
    <PageShell variant="consumer" className="max-w-5xl">
      <DecoFrame className="rounded-[2rem] bg-[var(--color-surface)] px-4 py-10 sm:px-10 sm:py-12">
        <div className="mx-auto max-w-2xl text-center">
          <Ribbon className="mx-auto max-w-[18rem]">
            <span className="text-[11px] font-semibold tracking-[0.2em] text-[var(--color-magenta-deep)]">
              {t.ribbon}
            </span>
          </Ribbon>

          <h1 className="font-display mt-7 text-[1.9rem] font-bold leading-tight tracking-tight sm:text-[2.5rem]">
            <span className="text-[var(--color-magenta-deep)]">{t.titleTop}</span>{" "}
            <span className="text-[var(--color-olive-deep)]">{t.titleBottom}</span>
          </h1>
          <p className="mx-auto mt-3 max-w-lg text-[13px] leading-relaxed text-[var(--color-ink-soft)] sm:text-[14.5px]">
            {t.sub}
          </p>
        </div>

        <div className="mt-9">
          <AppPreview locale={locale} />
        </div>
      </DecoFrame>

      <section className="mt-12">
        <NodeDivider>{t.liveLabel}</NodeDivider>
        <p className="mx-auto mt-6 max-w-lg text-center text-[13px] leading-relaxed text-[var(--color-ink-soft)]">
          {t.liveBody}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full bg-[var(--color-magenta)] px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--color-magenta-deep)]"
          >
            {t.ctaSearch}
            <LineIcon name="arrow" className="h-4 w-4" />
          </Link>
          <Link
            href="/gift"
            className="inline-flex items-center gap-2 rounded-full border border-[var(--color-line)] px-5 py-2.5 text-[13px] font-semibold text-[var(--color-magenta-deep)] transition-colors hover:border-[var(--color-magenta)]"
          >
            <LineIcon name="gift" className="h-4 w-4" />
            {t.ctaGift}
          </Link>
        </div>
      </section>

      <section className="mt-14 overflow-hidden rounded-[2rem] bg-[var(--color-olive)] px-7 py-9 text-center text-white sm:px-10">
        <BrandMark className="mx-auto h-9 w-8 opacity-90" />
        <h2 className="font-display mt-4 text-xl font-bold sm:text-2xl">
          {t.closingTitle}
        </h2>
        <p className="mx-auto mt-2.5 max-w-md text-[13px] leading-relaxed text-white/85">
          {t.closingBody}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Badge tone="neutral" className="border-white/35 bg-white/12 text-white">
            {t.badgeStores}
          </Badge>
          <Badge tone="neutral" className="border-white/35 bg-white/12 text-white">
            {t.badgeWeb}
          </Badge>
        </div>
      </section>

      <div className="mt-10">
        <MockNote>
          {t.mockNote}
        </MockNote>
      </div>
    </PageShell>
  );
}

