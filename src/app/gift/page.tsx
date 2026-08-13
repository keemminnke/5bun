import { listProfiles } from "@/lib/consent/service";
import { PageShell } from "@/components/site-header";
import { Badge, MockNote } from "@/components/ui";
import { GiftConsentFlow } from "@/components/consumer/gift-consent";
import { mt } from "@/lib/i18n-merchant";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "선물 추천 · 에이전트 연결 — 5BUN",
};

/**
 * 시나리오 3 — 상대방의 에이전트에게 선호를 물어보고 후보를 좁힙니다.
 * MVP 이후 비전 화면이며, 프로필은 전부 합성 데이터입니다.
 */
export default async function GiftPage() {
  const locale = await getLocale();
  const profiles = listProfiles();

  return (
    <PageShell variant="consumer">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 rounded-2xl border border-[color-mix(in_srgb,var(--color-medium)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-medium)_8%,transparent)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="medium">{mt(locale, 'MVP 이후 비전 시나리오')}</Badge>
            <span className="text-sm font-medium text-[var(--color-ink)]">
              {mt(locale, '이 화면의 선호 프로필은 합성 데이터입니다.')}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-ink-dim)]">
            {mt(locale, "상대방이 선호 공유를 미리 허용하고, 이번 요청에 대해 다시 한 번 동의해야만 어떤 정보도 오가지 않습니다. 구매 내역·메시지·사진·정확한 위치·건강 정보는 교환 형식에 아예 없습니다.")}
          </p>
        </div>

        <header className="mb-6">
          <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[var(--color-pink)]">
            AGENT · TO · AGENT
          </p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl">
            {mt(locale, "취향을 모를 때,")}{" "}
            <span className="text-[var(--color-pink)]">{mt(locale, "물어볼 수 있게")}</span>
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--color-ink-dim)]">
            {mt(locale, "상대에게 직접 묻지 않고도, 상대의 에이전트에게 이번 선물에 필요한 만큼만 요청합니다. 무엇을 왜 언제까지 쓰는지 상대가 먼저 확인하고, 언제든 철회할 수 있습니다.")}
          </p>
        </header>

        <GiftConsentFlow profiles={profiles} locale={locale} />

        <div className="mt-8">
          <MockNote>
            {mt(locale, "선호 프로필·상점·재고는 모두 데모용 가상 데이터입니다. 결제와 예약은 항상 구매자가 최종 승인하며, 에이전트는 후보를 좁혀 줄 뿐입니다.")}
          </MockNote>
        </div>
      </div>
    </PageShell>
  );
}
