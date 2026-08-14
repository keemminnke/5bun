import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { stores } from "@/db/schema";
import type { ConnectorStatus, InventorySource } from "@/db/schema";
import { ConfidencePill } from "@/components/confidence";
import {
  CsvUploadForm,
  ProductRegisterForm,
  StoreDetailsForm,
} from "@/components/merchant/onboarding-forms";
import { PageShell } from "@/components/site-header";
import { Badge, Card, Chip, KeyValue, MockNote, SectionHeading, Stat } from "@/components/ui";
import { computeConfidence } from "@/lib/inventory/confidence";
import { getInventoryHealth } from "@/lib/merchant/operations";
import { DEMO_STORE_ID } from "@/lib/session";
import { formatAge, nowIso } from "@/lib/time";
import type { InventoryHealthRow } from "@/lib/types";

import { mt } from "@/lib/i18n-merchant";
import { getLocale } from "@/lib/locale";

export const dynamic = "force-dynamic";

const CONNECTOR_LABELS: Record<ConnectorStatus, string> = {
  HEALTHY: "실시간 연동 정상",
  DEGRADED: "연동 불안정",
  NONE: "실시간 연동 없음",
};

const CONNECTOR_TONES: Record<ConnectorStatus, "high" | "medium" | "low"> = {
  HEALTHY: "high",
  DEGRADED: "medium",
  NONE: "low",
};

/** Same quantity, same instant — only the source differs. This is the trust ladder. */
const SOURCE_LADDER: Array<{ source: InventorySource; label: string; detail: string }> = [
  { source: "POS", label: "POS 실시간 연동", detail: "판매 시점마다 자동 갱신" },
  { source: "MERCHANT_CONFIRMED", label: "점주 직접 확인", detail: "상품 등록 · 재고 수정" },
  { source: "CSV_UPLOAD", label: "CSV 업로드", detail: "파일을 올린 시점의 스냅샷" },
];

export default async function MerchantOnboardingPage() {
  const locale = await getLocale();
  const t = (korean: string) => mt(locale, korean);
  const store = db.select().from(stores).where(eq(stores.id, DEMO_STORE_ID)).get();
  if (!store) notFound();

  const now = nowIso();
  const rows = getInventoryHealth(store.id, { now });
  const sampleCsv = buildSampleCsv(rows);
  const totalOnHand = rows.reduce((sum, row) => sum + row.onHand, 0);
  const latestObservedAt = rows.reduce<string | null>(
    (latest, row) => (latest === null || row.observedAt > latest ? row.observedAt : latest),
    null,
  );

  const ladder = SOURCE_LADDER.map((entry) => ({
    ...entry,
    confidence: computeConfidence({
      source: entry.source,
      observedAt: now,
      quantity: 3,
      connectorStatus: store.connectorStatus,
      now,
    }),
  }));

  return (
    <PageShell variant="merchant" className="space-y-5">
      <header className="space-y-3">
        <SectionHeading
          title={t("상점 · 상품 등록")}
          subtitle={t("여기서 저장한 내용은 실제 데이터베이스에 기록되고, 재고 신뢰도는 서버 규칙 엔진이 다시 계산합니다.")}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={CONNECTOR_TONES[store.connectorStatus]}>
            {store.connectorKind} · {t(CONNECTOR_LABELS[store.connectorStatus])}
          </Badge>
          <Chip>{store.id}</Chip>
          <Chip>
            {t("영업")} {store.openTime}–{store.closeTime}
          </Chip>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label={t("취급 상품")} value={rows.length} hint={t("재고 스냅샷이 있는 상품")} />
          <Stat label={t("실물 재고 합계")} value={totalOnHand} hint={t("최신 스냅샷 기준")} />
          <Stat
            label={t("마지막 재고 확인")}
            value={latestObservedAt ? formatAge(locale, latestObservedAt, now) : "—"}
            hint={t("가장 최근 관측 시각")}
          />
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card as="section" className="p-4">
          <SectionHeading title={t("상점 정보")} subtitle={t("이름과 영업시간을 수정합니다.")} />
          <dl className="mt-3 divide-y divide-[var(--color-line-soft)] border-y border-[var(--color-line-soft)]">
            <KeyValue label={t("주소")}>{store.address}</KeyValue>
            <KeyValue label={t("현재 영업시간")}>
              <span className="tnum">
                {store.openTime} – {store.closeTime}
              </span>
            </KeyValue>
            <KeyValue label={t("연동")}>
              {store.connectorKind} · {t(CONNECTOR_LABELS[store.connectorStatus])}
            </KeyValue>
            <KeyValue label={t("전화")}>{store.phone ?? t("미등록")}</KeyValue>
          </dl>
          <StoreDetailsForm
            store={{
              id: store.id,
              name: store.name,
              address: store.address,
              openTime: store.openTime,
              closeTime: store.closeTime,
              connectorKind: store.connectorKind,
              connectorStatus: store.connectorStatus,
            }}
            locale={locale}
          />
        </Card>

        <Card as="section" className="p-4">
          <SectionHeading
            title={t("상품 등록")}
            subtitle={t("등록과 동시에 점주 확인 재고 스냅샷이 기록됩니다.")}
          />
          <ProductRegisterForm storeId={store.id} locale={locale} />
        </Card>
      </div>

      <Card as="section" className="p-4">
        <SectionHeading
          title={t("CSV 업로드 시뮬레이션")}
          subtitle={t("sku 또는 상품명으로 카탈로그와 대조해 재고를 반영하고, 행마다 결과를 보여줍니다.")}
        />

        <div className="mt-3 rounded-xl border border-[var(--color-line-soft)] bg-[var(--color-bg-soft)] p-3">
          <p className="text-xs font-medium text-[var(--color-ink-dim)]">
            {t("같은 수량·같은 시각이어도 출처에 따라 신뢰도가 다릅니다")}
          </p>
          <ul className="mt-2 space-y-1.5">
            {ladder.map((entry) => (
              <li key={entry.source} className="flex flex-wrap items-center gap-2">
                <span className="w-32 shrink-0 text-xs text-[var(--color-ink)]">{t(entry.label)}</span>
                <ConfidencePill
                  probability={entry.confidence.score}
                  bucket={entry.confidence.bucket}
                />
                <span className="text-[11px] text-[var(--color-muted)]">{t(entry.detail)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-muted)]">
            {t("그래서 CSV로 올린 재고는 POS 연동 재고보다 항상 낮은 확률로 소비자에게 표시됩니다.")}
          </p>
        </div>

        <CsvUploadForm storeId={store.id} sampleCsv={sampleCsv} locale={locale} />

        <div className="mt-3">
          <MockNote>
            {t("공급사 POS 연동 대신 CSV 파일 업로드로 시뮬레이션합니다. 수량은 파일 그대로 기록되고, 확률은 서버가 계산합니다.")}
          </MockNote>
        </div>
      </Card>
    </PageShell>
  );
}

/**
 * A pre-filled, genuinely valid sample. Shirts are skipped on purpose: the consumer
 * demo depends on the hero shirt keeping its live POS reading.
 */
function buildSampleCsv(rows: InventoryHealthRow[]): string {
  const preferred = rows.filter((row) => row.product.category !== "SHIRT");
  const fallback = rows.filter((row) => row.product.category === "SHIRT");
  const picked = [...preferred, ...fallback].slice(0, 3);
  const lines = picked.map((row) => `${row.product.sku},${row.product.name},${row.onHand}`);
  if (lines.length === 0) lines.push("5B-0001,코튼 옥스퍼드 셔츠,2");
  return ["sku,상품명,수량", ...lines].join("\n");
}
