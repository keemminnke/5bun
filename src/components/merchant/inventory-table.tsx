"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ConfidencePill } from "@/components/confidence";
import { RiskPill } from "@/components/status";
import { Badge, Button, Chip, EmptyState, SectionHeading, cx } from "@/components/ui";
import { freshnessLabel, mt, sourceLabel } from "@/lib/i18n-merchant";
import { colorLabel } from "@/lib/labels";
import type { Locale } from "@/lib/types";
import { formatStamp } from "@/lib/time";
import type { InventoryHealthRow } from "@/lib/types";

/**
 * 재고 현황 — one row per product, with the evidence the confidence score was built
 * from and an inline correction control.
 *
 * Saving posts to `/api/merchant/inventory`, which writes a `MERCHANT_CONFIRMED`
 * snapshot; after `router.refresh()` the row comes back with 출처 = 점주 직접 확인 and a
 * fresh timestamp. Rows are rendered straight from the server props (never mirrored
 * into state) so a stock change made anywhere else — a pickup, a receiving — shows up
 * on the next refresh.
 */

/** One grid definition, shared by the header and the rows so the columns line up. */
const GRID =
  "md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto_auto]";

/** Below this age a row is flagged as just-updated, which is the pickup demo beat. */
const JUST_UPDATED_MINUTES = 2;

export function InventoryTable({
  rows,
  storeId,
  locale = "ko",
}: {
  rows: InventoryHealthRow[];
  storeId: string;
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Server data wins: whenever a quantity or timestamp changes underneath us, drop the
  // half-typed drafts so the inputs show what the database actually holds.
  const signature = rows.map((row) => `${row.product.id}:${row.onHand}:${row.observedAt}`).join("|");
  const [syncedSignature, setSyncedSignature] = useState(signature);
  if (signature !== syncedSignature) {
    setSyncedSignature(signature);
    if (Object.keys(drafts).length > 0) setDrafts({});
  }

  const busy = savingId !== null || refreshing;

  async function save(row: InventoryHealthRow) {
    const productId = row.product.id;
    const raw = drafts[productId] ?? String(row.onHand);
    const quantity = Number(raw);
    if (!Number.isInteger(quantity) || quantity < 0) {
      setError(`${row.product.name}: 수량은 0 이상의 정수여야 합니다.`);
      return;
    }
    setSavingId(productId);
    setError(null);
    try {
      const res = await fetch("/api/merchant/inventory", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ storeId, productId, quantity, note: t("점주 직접 확인") }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? t("재고를 저장하지 못했습니다."));
        return;
      }
      startTransition(() => router.refresh());
    } catch {
      setError(t("네트워크 오류로 재고를 저장하지 못했습니다. 다시 시도해 주세요."));
    } finally {
      setSavingId(null);
    }
  }

  const lowStock = rows.filter((row) => row.isLowStock).length;
  const stale = rows.filter((row) => row.isStale).length;

  return (
    <section className="space-y-3">
      <SectionHeading
        title={t("재고 현황")}
        subtitle={t("수량을 저장하면 출처가 점주 직접 확인으로 바뀌고 마지막 확인 시각이 갱신됩니다.")}
        action={
          <Chip className="tnum">
            {`${t("총")} ${rows.length} · ${t("저재고")} ${lowStock} · ${t("오래된 정보")} ${stale}`}
          </Chip>
        }
      />

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-[color-mix(in_srgb,var(--color-low)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-low)_10%,transparent)] px-3 py-2 text-xs text-[var(--color-low)]"
        >
          {error}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title={t("등록된 재고가 없습니다")}
          detail={t("상품 등록 화면에서 상품과 수량을 추가하면 이곳에 표시됩니다.")}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]">
          <div
            className={cx(
              "hidden gap-3 border-b border-[var(--color-line)] bg-[var(--color-bg-soft)] px-3 py-2 text-[11px] uppercase tracking-wider text-[var(--color-muted)] md:grid",
              GRID,
            )}
          >
            <span>{t("상품")}</span>
            <span>{t("실물 · 예약 · 가능")}</span>
            <span>{t("출처")}</span>
            <span>{t("마지막 확인")}</span>
            <span>{t("신뢰도")}</span>
            <span className="text-right">{t("수정")}</span>
          </div>

          <ul className="divide-y divide-[var(--color-line-soft)]">
            {rows.map((row) => (
              <InventoryRow
                locale={locale}
                key={row.product.id}
                row={row}
                draft={drafts[row.product.id]}
                busy={busy}
                saving={savingId === row.product.id}
                onDraftChange={(value) =>
                  setDrafts((prev) => ({ ...prev, [row.product.id]: value }))
                }
                onSave={() => save(row)}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function InventoryRow({
  locale,
  row,
  draft,
  busy,
  saving,
  onDraftChange,
  onSave,
}: {
  locale: Locale;
  row: InventoryHealthRow;
  draft: string | undefined;
  busy: boolean;
  saving: boolean;
  onDraftChange: (value: string) => void;
  onSave: () => void;
}) {
  const t = (korean: string) => mt(locale, korean);
  const productId = row.product.id;
  const justUpdated = row.confidence.ageMinutes < JUST_UPDATED_MINUTES;
  const alert = row.isOutOfStock || row.isLowStock;

  return (
    <li
      data-testid="inventory-row"
      data-product-id={productId}
      className={cx(
        "grid gap-2 border-l-2 px-3 py-3 md:items-center md:gap-3",
        GRID,
        alert
          ? "border-l-[var(--color-pink)]"
          : row.isStale
            ? "border-l-[var(--color-medium)]"
            : "border-l-transparent",
        justUpdated && "bg-[color-mix(in_srgb,var(--color-pink)_7%,transparent)]",
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-[13px] font-medium text-[var(--color-ink)]">
          {row.product.name}
        </p>
        <p className="truncate text-[11px] text-[var(--color-muted)]">
          {row.product.brand} · {colorLabel(locale, row.product.color)} · {row.product.size} ·{" "}
          <span className="font-mono">{row.product.sku}</span>
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {row.isOutOfStock ? <RiskPill level="CRITICAL" locale={locale} /> : null}
          {!row.isOutOfStock && row.isLowStock ? <RiskPill level="MEDIUM" locale={locale} /> : null}
          {row.isStale ? <Badge tone="medium">{t("재고 정보 오래됨")}</Badge> : null}
          {justUpdated ? <Badge tone="pink">{t("방금 갱신")}</Badge> : null}
          {row.reorderPoint !== null ? (
            <span className="tnum text-[11px] text-[var(--color-muted)]">
              {locale === "ko"
                ? `재주문점 ${row.reorderPoint}개`
                : locale === "en"
                  ? `reorder at ${row.reorderPoint}`
                  : `再订货点 ${row.reorderPoint}`}
            </span>
          ) : null}
        </div>
      </div>

      <p className="tnum text-[13px] text-[var(--color-ink-dim)]">
        <span className="mr-1 text-[11px] text-[var(--color-muted)] md:hidden">{t("재고")}</span>
        {locale === "ko" ? `실물 ${row.onHand}개` : locale === "en" ? `${row.onHand} on hand` : `实物 ${row.onHand} 件`}
        {row.reserved > 0 ? (
          <span className="text-[var(--color-medium)]">
            {locale === "ko"
              ? ` · 예약 ${row.reserved}개`
              : locale === "en"
                ? ` · ${row.reserved} held`
                : ` · 预留 ${row.reserved} 件`}
          </span>
        ) : null}
        <span className="text-[var(--color-muted)]">
          {locale === "ko"
            ? ` · 가능 ${row.available}개`
            : locale === "en"
              ? ` · ${row.available} free`
              : ` · 可售 ${row.available} 件`}
        </span>
      </p>

      <p className="text-[12px] text-[var(--color-ink-dim)]">
        <span className="mr-1 text-[11px] text-[var(--color-muted)] md:hidden">{t("출처")}</span>
        {sourceLabel(locale, row.source)}
      </p>

      <p className="tnum text-[12px] text-[var(--color-ink-dim)]">
        <span className="mr-1 text-[11px] text-[var(--color-muted)] md:hidden">{t("마지막 확인")}</span>
        {freshnessLabel(locale, row.source, row.confidence.ageMinutes)}
        <span className="ml-1 text-[11px] text-[var(--color-muted)]">
          ({formatStamp(locale, row.observedAt)})
        </span>
      </p>

      <div>
        <ConfidencePill probability={row.confidence.score} bucket={row.confidence.bucket} />
      </div>

      <form
        className="flex items-center gap-2 md:justify-end"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy) onSave();
        }}
      >
        <label className="sr-only" htmlFor={`qty-${productId}`}>
          {row.product.name} · {t("실물 수량")}
        </label>
        <input
          id={`qty-${productId}`}
          data-testid="inventory-qty-input"
          data-product-id={productId}
          type="number"
          min={0}
          step={1}
          inputMode="numeric"
          value={draft ?? String(row.onHand)}
          onChange={(event) => onDraftChange(event.target.value)}
          disabled={busy}
          className="tnum h-8 w-20 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg-soft)] px-2 text-right text-[13px] text-[var(--color-ink)] disabled:opacity-45"
        />
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          data-testid="inventory-save"
          data-product-id={productId}
          disabled={busy}
        >
          {saving ? t("저장 중…") : t("저장")}
        </Button>
      </form>
    </li>
  );
}
