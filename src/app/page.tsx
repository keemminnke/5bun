import Link from "next/link";
import { SearchExperience } from "@/components/consumer/search-experience";
import { PageShell } from "@/components/site-header";
import { DecoFrame, LineIcon, NodeDivider, Ribbon, StepDot } from "@/components/deco";
import { Badge, Card, MockNote } from "@/components/ui";
import { listStorefronts } from "@/lib/search/service";
import { StoreMap } from "@/components/consumer/store-map";
import { dict } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";

const STEP_ICONS = ["chat", "shield", "bag"] as const;
/** The three answers a shop agent can give, in the order the copy lists them. */
const TIER_META = [
  { tone: "high" as const, icon: "check" as const },
  { tone: "medium" as const, icon: "clock" as const },
  { tone: "low" as const, icon: "shield" as const },
];

export default async function HomePage() {
  const locale = await getLocale();
  const t = dict(locale).home;
  const storefronts = listStorefronts();

  return (
    <PageShell variant="consumer" className="max-w-5xl">
      {/* ── hero ──────────────────────────────────────────────────────────── */}
      <DecoFrame className="rounded-[2rem] bg-[var(--color-surface)] px-4 py-10 sm:px-10 sm:py-14">
        <div className="mx-auto max-w-3xl text-center">
          <Ribbon className="mx-auto max-w-sm">
            <span className="text-[11px] font-semibold tracking-[0.2em] text-[var(--color-magenta-deep)]">
              {t.ribbon}
            </span>
          </Ribbon>

          <h1 className="font-display mt-7 text-[2rem] font-bold leading-[1.15] tracking-tight sm:text-[2.9rem]">
            <span className="text-[var(--color-magenta-deep)]">{t.titleTop}</span>
            <br />
            <span className="text-[var(--color-olive-deep)]">{t.titleBottom}</span>
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-[13px] leading-relaxed text-[var(--color-ink-soft)] sm:text-[15px]">
            {t.sub}
          </p>
        </div>

        <SearchExperience locale={locale} />
      </DecoFrame>

      {/* ── where the shops are ───────────────────────────────────────────── */}
      <section className="mt-10">
        <StoreMap stores={storefronts} locale={locale} />
      </section>

      {/* ── how it works ──────────────────────────────────────────────────── */}
      <section className="mt-14">
        <NodeDivider>{t.stepsLabel}</NodeDivider>
        <div className="mt-7 grid gap-4 sm:grid-cols-3">
          {t.steps.map((step, index) => (
            <Card key={step.title} className="p-5">
              <div className="flex items-center gap-2.5">
                <StepDot n={index + 1} />
                <LineIcon name={STEP_ICONS[index]} className="h-5 w-5 text-[var(--color-magenta)]" />
              </div>
              <h3 className="font-display mt-3.5 text-[15px] font-bold text-[var(--color-magenta-deep)]">
                {step.title}
              </h3>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--color-ink-soft)]">
                {step.detail}
              </p>
            </Card>
          ))}
        </div>
      </section>

      {/* ── the honest bit ────────────────────────────────────────────────── */}
      <section className="mt-14 overflow-hidden rounded-[2rem] bg-[var(--color-blush)]">
        <div className="grid gap-8 p-7 sm:p-10 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <Badge tone="pink">{t.honestBadge}</Badge>
            <h2 className="font-display mt-3 whitespace-pre-line text-2xl font-bold leading-snug text-[var(--color-magenta-deep)] sm:text-[1.75rem]">
              {t.honestTitle}
            </h2>
            <p className="mt-3 max-w-md text-[13px] leading-relaxed text-[var(--color-ink-soft)]">
              {t.honestBody}
            </p>
          </div>

          <div className="space-y-2.5">
            {t.tiers.map((tier, index) => (
              <div
                key={tier.label}
                className="flex items-center gap-4 rounded-2xl border border-[var(--color-line-soft)] bg-[var(--color-surface)] px-4 py-3"
              >
                <span
                  className={
                    TIER_META[index].tone === "high"
                      ? "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--color-olive)_14%,transparent)] text-[var(--color-high)]"
                      : TIER_META[index].tone === "medium"
                        ? "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--color-amber)_14%,transparent)] text-[var(--color-medium)]"
                        : "grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--color-rose)_14%,transparent)] text-[var(--color-low)]"
                  }
                >
                  <LineIcon name={TIER_META[index].icon} className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold text-[var(--color-ink)]">{tier.label}</p>
                  <p className="text-[11.5px] leading-relaxed text-[var(--color-ink-soft)]">
                    {tier.note}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── storefronts ───────────────────────────────────────────────────── */}
      <section className="mt-14">
        <NodeDivider tone="olive">{t.storesLabel}</NodeDivider>
        <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {storefronts.map((store) => (
            <Card key={store.id} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-display text-[14px] font-bold text-[var(--color-magenta-deep)]">
                    {store.name}
                  </p>
                  <p className="mt-0.5 truncate text-[11.5px] text-[var(--color-muted)]">
                    {store.address}
                  </p>
                </div>
                <LineIcon name="shop" className="h-5 w-5 shrink-0 text-[var(--color-olive)]" />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="tnum inline-flex items-center gap-1 text-[var(--color-ink-soft)]">
                  <LineIcon name="pin" className="h-3.5 w-3.5" />
                  {t.walk(store.walkingMinutes)}
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--color-ink-soft)]">
                  <LineIcon name="clock" className="h-3.5 w-3.5" />
                  {store.openTime}–{store.closeTime}
                </span>
                <span
                  className={
                    store.connectorStatus === "HEALTHY"
                      ? "ml-auto rounded-full border border-[color-mix(in_srgb,var(--color-olive)_40%,transparent)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-olive-deep)]"
                      : "ml-auto rounded-full border border-[var(--color-line)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-muted)]"
                  }
                >
                  {store.connectorStatus === "HEALTHY" ? t.realtime : t.manual}
                </span>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* ── two calls to action, in the reference's solid bands ───────────── */}
      <section className="mt-14 grid gap-4 lg:grid-cols-2">
        <Link
          href="/gift"
          className="group relative overflow-hidden rounded-[2rem] bg-[var(--color-magenta)] p-7 text-white transition-transform hover:-translate-y-0.5 sm:p-8"
        >
          <LineIcon name="gift" className="h-7 w-7 opacity-80" />
          <h3 className="font-display mt-4 text-xl font-bold">{t.giftTitle}</h3>
          <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-white/85">
            {t.giftBody}
          </p>
          <span className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-semibold">
            {t.giftCta}
            <LineIcon name="arrow" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>

        <Link
          href="/merchant"
          className="group relative overflow-hidden rounded-[2rem] bg-[var(--color-olive)] p-7 text-white transition-transform hover:-translate-y-0.5 sm:p-8"
        >
          <LineIcon name="shop" className="h-7 w-7 opacity-80" />
          <h3 className="font-display mt-4 text-xl font-bold">{t.merchantTitle}</h3>
          <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-white/85">
            {t.merchantBody}
          </p>
          <span className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-semibold">
            {t.merchantCta}
            <LineIcon name="arrow" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
      </section>

      <div className="mt-10">
        <MockNote>
          {t.mockNote}
        </MockNote>
      </div>
    </PageShell>
  );
}
