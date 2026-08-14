import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { stores } from "@/db/schema";
import { HoldQueue } from "@/components/merchant/hold-queue";
import { InventoryTable } from "@/components/merchant/inventory-table";
import { PageShell } from "@/components/site-header";
import { Badge, MockNote, Stat } from "@/components/ui";
import { listHoldsForStore } from "@/lib/holds/service";
import { countLiveChecksToday } from "@/lib/inventory/verification";
import { getInventoryHealth } from "@/lib/merchant/operations";
import { DEMO_MERCHANT_USER_ID, DEMO_MERCHANT_USER_NAME, DEMO_STORE_ID } from "@/lib/session";
import { nowIso, seoulDateKey } from "@/lib/time";
import { merchantDict, mt } from "@/lib/i18n-merchant";
import { getLocale } from "@/lib/locale";

/**
 * U3 — the merchant console for `store_1`.
 *
 * Server component: it reads the store, its hold queue and its inventory health
 * synchronously through the services, then hands plain data to the two client
 * components that own the mutations.
 */

export const dynamic = "force-dynamic";

const CONNECTOR_TONES: Record<string, "high" | "medium" | "low"> = {
  HEALTHY: "high",
  DEGRADED: "medium",
  NONE: "low",
};

const ACTIVE_HOLD_STATUSES = ["REQUESTED", "PENDING_MERCHANT", "CONFIRMED", "READY"];

export default async function MerchantDashboardPage() {
  const now = nowIso();
  const locale = await getLocale();
  const t = merchantDict(locale);
  const store = db.select().from(stores).where(eq(stores.id, DEMO_STORE_ID)).get();
  if (!store) notFound();

  const holds = listHoldsForStore(DEMO_STORE_ID, { now });
  const inventory = getInventoryHealth(DEMO_STORE_ID, { now });

  const today = seoulDateKey(now);
  const holdsToday = holds.filter((hold) => seoulDateKey(hold.createdAt) === today).length;
  const toPrepare = holds.filter((hold) => ACTIVE_HOLD_STATUSES.includes(hold.status)).length;
  const lowStock = inventory.filter((row) => row.isLowStock).length;
  const liveChecks = countLiveChecksToday(DEMO_STORE_ID);
  const staleItems = inventory.filter((row) => row.isStale).length;

  return (
    <PageShell variant="merchant" className="space-y-6">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
              {t.console}
            </p>
            <h1 className="truncate text-xl font-semibold tracking-tight text-[var(--color-ink)]">
              {store.name}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={CONNECTOR_TONES[store.connectorStatus] ?? "neutral"}>
              {store.connectorKind} · {t.connector[store.connectorStatus] ?? store.connectorStatus}
            </Badge>
            <Badge tone="neutral">
              {store.openTime}–{store.closeTime}
            </Badge>
          </div>
          <p className="ml-auto text-[11px] text-[var(--color-muted)]">
            {t.signedInAs} · {DEMO_MERCHANT_USER_NAME}
          </p>
        </div>
        <p className="text-[12px] text-[var(--color-muted)]">{store.address}</p>

        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
          <Stat
            label={t.stats.liveChecks}
            value={liveChecks}
            hint={t.stats.liveChecksHint}
            tone={liveChecks > 0 ? "high" : "neutral"}
          />
          <Stat label={t.stats.holdsToday} value={holdsToday} hint={t.stats.holdsTodayHint} />
          <Stat
            label={t.stats.toPrepare}
            value={toPrepare}
            hint={t.stats.toPrepareHint}
            tone={toPrepare > 0 ? "pink" : "neutral"}
          />
          <Stat
            label={t.stats.lowStock}
            value={lowStock}
            hint={t.stats.lowStockHint}
            tone={lowStock > 0 ? "low" : "neutral"}
            href="/merchant/operations"
          />
          <Stat
            label={t.stats.stale}
            value={staleItems}
            hint={t.stats.staleHint}
            tone={staleItems > 0 ? "medium" : "neutral"}
            href="/merchant/operations"
          />
        </div>
      </header>

      <HoldQueue
        locale={locale}
        holds={holds}
        storeId={DEMO_STORE_ID}
        merchantUserId={DEMO_MERCHANT_USER_ID}
      />

      <InventoryTable rows={inventory} storeId={DEMO_STORE_ID} locale={locale} />

      <MockNote>
        {mt(locale, "상점·재고·예약 데이터는 프로토타입용 가상 데이터입니다. 재고 수량과 확인 시각은 매장 시스템 조회 결과 그대로이며 AI가 만들어내지 않습니다.")}
      </MockNote>
    </PageShell>
  );
}
