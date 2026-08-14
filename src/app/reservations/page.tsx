import Link from "next/link";
import { PageShell } from "@/components/site-header";
import { LineIcon, NodeDivider } from "@/components/deco";
import { Card, EmptyState, LinkButton, MockNote } from "@/components/ui";
import { HoldStatusPill } from "@/components/status";
import { listHoldsForSession } from "@/lib/holds/service";
import { getSessionId } from "@/lib/session";
import { formatClock, formatStamp } from "@/lib/time";
import { dict } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";
import type { Locale } from "@/lib/types";
import { qty, won } from "@/lib/merchant/prose";

export const dynamic = "force-dynamic";

export const metadata = { title: "내 예약 — 5BUN" };

const LIVE = new Set(["REQUESTED", "PENDING_MERCHANT", "CONFIRMED", "READY"]);

export default async function ReservationsPage() {
  const locale = await getLocale();
  const t = dict(locale).reservations;
  const sessionId = await getSessionId();
  const holds = listHoldsForSession(sessionId);
  const live = holds.filter((hold) => LIVE.has(hold.status));
  const past = holds.filter((hold) => !LIVE.has(hold.status));

  return (
    <PageShell variant="consumer" className="max-w-3xl">
      <header className="text-center">
        <LineIcon name="bag" className="mx-auto h-7 w-7 text-[var(--color-magenta)]" />
        <h1 className="font-display mt-3 text-2xl font-bold text-[var(--color-magenta-deep)] sm:text-3xl">
          {t.title}
        </h1>
        <p className="mt-2 text-[13px] text-[var(--color-ink-soft)]">
          {t.sub}
        </p>
      </header>

      {holds.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon="◇"
            title={t.emptyTitle}
            detail={t.emptyDetail}
            action={<LinkButton href="/">{t.emptyCta}</LinkButton>}
          />
        </div>
      ) : null}

      {live.length > 0 ? (
        <section className="mt-9">
          <NodeDivider>{t.live}</NodeDivider>
          <div className="mt-6 space-y-3">
            {live.map((hold) => (
              <Link key={hold.id} href={`/reservation/${hold.id}`} className="block">
                <Card className="p-4 transition-colors hover:border-[var(--color-magenta)]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display truncate text-[15px] font-bold text-[var(--color-ink)]">
                        {hold.product.name}
                      </p>
                      <p className="mt-0.5 truncate text-[12px] text-[var(--color-ink-soft)]">
                        {hold.store.name} · {walk(locale, hold.walkingMinutes)}
                      </p>
                    </div>
                    <HoldStatusPill status={hold.status} locale={locale} />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]">
                    <span className="tnum inline-flex items-center gap-1.5 font-bold text-[var(--color-magenta)]">
                      <LineIcon name="check" className="h-3.5 w-3.5" />
                      {hold.pickupCode}
                    </span>
                    <span className="tnum inline-flex items-center gap-1.5 text-[var(--color-ink-soft)]">
                      <LineIcon name="clock" className="h-3.5 w-3.5" />
                      {t.until(formatClock(locale, hold.expiresAt))}
                    </span>
                    <span className="tnum text-[var(--color-muted)]">
                      {qty(locale, hold.quantity)} · {won(locale, hold.product.price * hold.quantity)}
                    </span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {past.length > 0 ? (
        <section className="mt-11">
          <NodeDivider tone="olive">{t.past}</NodeDivider>
          <div className="mt-6 space-y-2">
            {past.map((hold) => (
              <Link key={hold.id} href={`/reservation/${hold.id}`} className="block">
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--color-line-soft)] px-4 py-3 transition-colors hover:border-[var(--color-line)]">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-[var(--color-ink-soft)]">
                      {hold.product.name}
                    </p>
                    <p className="truncate text-[11px] text-[var(--color-muted)]">
                      {hold.store.name} · {formatStamp(locale, hold.createdAt)}
                    </p>
                  </div>
                  <HoldStatusPill status={hold.status} locale={locale} />
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-10">
        <MockNote>
          {t.mockNote}
        </MockNote>
      </div>
    </PageShell>
  );
}

/** "도보 7분" / "7 min walk" / "步行 7 分钟" — the same minutes, three ways to read them. */
function walk(locale: Locale, minutes: number): string {
  if (locale === "en") return `${minutes} min walk`;
  if (locale === "zh") return `步行 ${minutes} 分钟`;
  return `도보 ${minutes}분`;
}
