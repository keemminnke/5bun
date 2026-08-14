import { notFound } from "next/navigation";
import { CustomerChat } from "@/components/consumer/customer-chat";
import { ReservationView } from "@/components/consumer/reservation-view";
import { PageShell } from "@/components/site-header";
import { getHoldView } from "@/lib/holds/service";
import { getAvailability } from "@/lib/inventory/availability";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";

/**
 * U2 — the customer's reservation.
 *
 * Everything on this page is server-computed: the hold row, its event history and the
 * stock snapshot the merchant agent decided on. The stock evidence is read with
 * `excludeHoldId`, so the numbers show the belief this hold was granted on rather than
 * the belief *after* it took units off the shelf.
 */
export default async function ReservationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const locale = await getLocale();
  const hold = getHoldView(id);
  if (!hold) notFound();

  const evidence = getAvailability(hold.store.id, hold.product.id, {
    excludeHoldId: hold.id,
  });

  return (
    <PageShell variant="consumer">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-5">
        <ReservationView hold={hold} evidence={evidence} locale={locale} />
        <CustomerChat
          storeId={hold.store.id}
          holdId={hold.id}
          holdStatus={hold.status}
          customerName={hold.customerName}
          locale={locale}
        />
      </div>
    </PageShell>
  );
}
