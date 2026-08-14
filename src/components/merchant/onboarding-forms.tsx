"use client";

import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { ConfidencePill } from "@/components/confidence";
import { Badge, Button, Chip, cx, formatKrw } from "@/components/ui";
import { mt } from "@/lib/i18n-merchant";
import type { Locale } from "@/lib/types";

/**
 * U8 온보딩 폼 (client). 서버 라우트 `/api/merchant/onboarding` 만 호출하고,
 * 성공하면 `router.refresh()` 로 서버 데이터를 다시 그린다.
 */

const ENDPOINT = "/api/merchant/onboarding";

export type OnboardingStore = {
  id: string;
  name: string;
  address: string;
  openTime: string;
  closeTime: string;
  connectorKind: string;
  connectorStatus: string;
};

type FieldErrors = Record<string, string>;

type PostResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors: FieldErrors };

async function postOnboarding<T>(payload: Record<string, unknown>): Promise<PostResult<T>> {
  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const failure = (json ?? {}) as { error?: string; fieldErrors?: FieldErrors };
      return {
        ok: false,
        error: failure.error ?? "요청을 처리하지 못했습니다.",
        fieldErrors: failure.fieldErrors ?? {},
      };
    }
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, error: "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.", fieldErrors: {} };
  }
}

/* ─────────────────────────────── shared bits ─────────────────────────────── */

function inputClass(invalid?: boolean): string {
  return cx(
    "h-10 w-full min-w-0 rounded-lg border bg-[var(--color-bg-soft)] px-3 text-sm text-[var(--color-ink)] transition-colors placeholder:text-[var(--color-muted)]",
    invalid
      ? "border-[color-mix(in_srgb,var(--color-low)_60%,transparent)]"
      : "border-[var(--color-line)] hover:border-[var(--color-line)]",
  );
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={htmlFor}
        className="mb-1 block text-[11px] uppercase tracking-wider text-[var(--color-muted)]"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-[11px] text-[var(--color-low)]">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[11px] text-[var(--color-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

function Notice({ tone, children }: { tone: "ok" | "error"; children: ReactNode }) {
  return (
    <p
      className={cx(
        "rounded-lg border px-3 py-2 text-xs leading-relaxed",
        tone === "ok"
          ? "border-[color-mix(in_srgb,var(--color-high)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-high)_10%,transparent)] text-[var(--color-high)]"
          : "border-[color-mix(in_srgb,var(--color-low)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-low)_10%,transparent)] text-[var(--color-low)]",
      )}
    >
      {children}
    </p>
  );
}

/* ───────────────────────────────── 상점 정보 ──────────────────────────────── */

type StoreResponse = {
  message: string;
  store: { name: string; openTime: string; closeTime: string };
};

export function StoreDetailsForm({
  store,
  locale = "ko",
}: {
  store: OnboardingStore;
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const router = useRouter();
  const [name, setName] = useState(store.name);
  const [openTime, setOpenTime] = useState(store.openTime);
  const [closeTime, setCloseTime] = useState(store.closeTime);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setErrors({});
    setFormError(null);
    setSaved(null);

    const result = await postOnboarding<StoreResponse>({
      kind: "STORE",
      storeId: store.id,
      name,
      openTime,
      closeTime,
    });

    if (result.ok) {
      setSaved(result.data.message);
      router.refresh();
    } else {
      setFormError(result.error);
      setErrors(result.fieldErrors);
    }
    setPending(false);
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-3">
      <Field label={t("상점명")} htmlFor="store-name" error={errors.name}>
        <input
          id="store-name"
          name="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={inputClass(Boolean(errors.name))}
          placeholder="베이직 성수 플래그십"
          autoComplete="off"
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label={t("오픈")} htmlFor="store-open" error={errors.openTime}>
          <input
            id="store-open"
            name="openTime"
            type="time"
            value={openTime}
            onChange={(event) => setOpenTime(event.target.value)}
            className={cx(inputClass(Boolean(errors.openTime)), "tnum")}
          />
        </Field>
        <Field label={t("마감")} htmlFor="store-close" error={errors.closeTime}>
          <input
            id="store-close"
            name="closeTime"
            type="time"
            value={closeTime}
            onChange={(event) => setCloseTime(event.target.value)}
            className={cx(inputClass(Boolean(errors.closeTime)), "tnum")}
          />
        </Field>
      </div>

      {formError ? <Notice tone="error">{formError}</Notice> : null}
      {saved ? <Notice tone="ok">{saved}</Notice> : null}

      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-[var(--color-muted)]">
          {t("마감 시간은 예약 종료 시각의 상한으로 쓰입니다.")}
        </p>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? t("저장 중…") : t("상점 정보 저장")}
        </Button>
      </div>
    </form>
  );
}

/* ───────────────────────────────── 상품 등록 ──────────────────────────────── */

const CATEGORY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "SHIRT", label: "셔츠" },
  { value: "TSHIRT", label: "티셔츠" },
  { value: "KNIT", label: "니트" },
  { value: "JACKET", label: "자켓·아우터" },
  { value: "PANTS", label: "바지" },
  { value: "SHOES", label: "신발" },
  { value: "DRESS", label: "원피스" },
  { value: "ACCESSORY", label: "액세서리" },
];

const GENDER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "MEN", label: "남성" },
  { value: "WOMEN", label: "여성" },
  { value: "UNISEX", label: "공용" },
];

type ProductResponse = {
  message: string;
  product: {
    id: string;
    sku: string;
    name: string;
    brand: string;
    color: string;
    size: string;
    price: number;
  };
  inventory: {
    onHand: number;
    reserved: number;
    available: number;
    sourceLabel: string;
    freshnessLabel: string;
    confidenceScore: number;
    bucket: "HIGH" | "MEDIUM" | "LOW";
  };
};

const EMPTY_PRODUCT = {
  name: "",
  brand: "",
  category: "SHIRT",
  color: "",
  size: "",
  gender: "MEN",
  price: "",
  unitCost: "",
  quantity: "",
};

export function ProductRegisterForm({
  storeId,
  locale = "ko",
}: {
  storeId: string;
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const router = useRouter();
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<ProductResponse | null>(null);

  function update(key: keyof typeof EMPTY_PRODUCT, value: string) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setErrors({});
    setFormError(null);

    const result = await postOnboarding<ProductResponse>({
      kind: "PRODUCT",
      storeId,
      ...form,
    });

    if (result.ok) {
      setCreated(result.data);
      setForm(EMPTY_PRODUCT);
      router.refresh();
    } else {
      setFormError(result.error);
      setErrors(result.fieldErrors);
    }
    setPending(false);
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t("상품명")} htmlFor="product-name" error={errors.name}>
          <input
            id="product-name"
            value={form.name}
            onChange={(event) => update("name", event.target.value)}
            className={inputClass(Boolean(errors.name))}
            placeholder="코튼 옥스퍼드 셔츠"
            autoComplete="off"
          />
        </Field>
        <Field label={t("브랜드")} htmlFor="product-brand" error={errors.brand}>
          <input
            id="product-brand"
            value={form.brand}
            onChange={(event) => update("brand", event.target.value)}
            className={inputClass(Boolean(errors.brand))}
            placeholder="BASIC EDIT"
            autoComplete="off"
          />
        </Field>
        <Field label={t("카테고리")} htmlFor="product-category" error={errors.category}>
          <select
            id="product-category"
            value={form.category}
            onChange={(event) => update("category", event.target.value)}
            className={inputClass(Boolean(errors.category))}
          >
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.label)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("성별")} htmlFor="product-gender" error={errors.gender}>
          <select
            id="product-gender"
            value={form.gender}
            onChange={(event) => update("gender", event.target.value)}
            className={inputClass(Boolean(errors.gender))}
          >
            {GENDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.label)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("색상")} htmlFor="product-color" error={errors.color}>
          <input
            id="product-color"
            value={form.color}
            onChange={(event) => update("color", event.target.value)}
            className={inputClass(Boolean(errors.color))}
            placeholder="화이트"
            autoComplete="off"
          />
        </Field>
        <Field label={t("사이즈")} htmlFor="product-size" error={errors.size}>
          <input
            id="product-size"
            value={form.size}
            onChange={(event) => update("size", event.target.value)}
            className={inputClass(Boolean(errors.size))}
            placeholder="M"
            autoComplete="off"
          />
        </Field>
        <Field label={t("판매가 (원)")} htmlFor="product-price" error={errors.price}>
          <input
            id="product-price"
            inputMode="numeric"
            value={form.price}
            onChange={(event) => update("price", event.target.value)}
            className={cx(inputClass(Boolean(errors.price)), "tnum")}
            placeholder="39000"
            autoComplete="off"
          />
        </Field>
        <Field label={t("원가 (원)")} htmlFor="product-cost" error={errors.unitCost}>
          <input
            id="product-cost"
            inputMode="numeric"
            value={form.unitCost}
            onChange={(event) => update("unitCost", event.target.value)}
            className={cx(inputClass(Boolean(errors.unitCost)), "tnum")}
            placeholder="21000"
            autoComplete="off"
          />
        </Field>
        <Field
          label={t("초기 수량 (개)")}
          htmlFor="product-quantity"
          error={errors.quantity}
          hint={t("점주 직접 확인 스냅샷으로 기록됩니다.")}
        >
          <input
            id="product-quantity"
            inputMode="numeric"
            value={form.quantity}
            onChange={(event) => update("quantity", event.target.value)}
            className={cx(inputClass(Boolean(errors.quantity)), "tnum")}
            placeholder="3"
            autoComplete="off"
          />
        </Field>
      </div>

      {formError ? <Notice tone="error">{formError}</Notice> : null}

      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? t("등록 중…") : t("상품 등록")}
        </Button>
      </div>

      {created ? (
        <div className="rounded-xl border border-[color-mix(in_srgb,var(--color-pink)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-pink)_8%,transparent)] p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--color-ink)]">
                {created.product.name}
              </p>
              <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                {created.product.brand} · {created.product.color} · {created.product.size} ·{" "}
                <span className="font-mono">{created.product.sku}</span>
              </p>
            </div>
            <ConfidencePill
              probability={created.inventory.confidenceScore}
              bucket={created.inventory.bucket}
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Chip>{formatKrw(created.product.price)}</Chip>
            <Chip>{`${t("실물")} ${created.inventory.onHand}`}</Chip>
            <Chip>{`${t("구매 가능")} ${created.inventory.available}`}</Chip>
            <Chip>{created.inventory.freshnessLabel}</Chip>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--color-ink-dim)]">
            {created.message}{" "}
            {t("확인 시각과 출처는 서버가 기록한 값 그대로입니다.")} ({created.inventory.sourceLabel})
          </p>
        </div>
      ) : null}
    </form>
  );
}

/* ──────────────────────────────── CSV 업로드 ──────────────────────────────── */

type CsvRowStatus = "APPLIED" | "NOT_FOUND" | "INVALID_QUANTITY" | "AMBIGUOUS";

type CsvResultRow = {
  line: number;
  sku: string;
  name: string;
  quantityText: string;
  quantity: number | null;
  status: CsvRowStatus;
  statusLabel: string;
  detail: string;
  productName: string | null;
  onHand: number | null;
  available: number | null;
  confidenceScore: number | null;
  bucket: "HIGH" | "MEDIUM" | "LOW" | null;
  freshnessLabel: string | null;
  posEquivalentScore: number | null;
};

type CsvResponse = {
  message: string;
  note: string;
  uploadedAt: string;
  rows: CsvResultRow[];
  summary: {
    total: number;
    applied: number;
    notFound: number;
    invalidQuantity: number;
    ambiguous: number;
  };
};

const STATUS_TONE: Record<CsvRowStatus, "high" | "low" | "medium"> = {
  APPLIED: "high",
  NOT_FOUND: "low",
  INVALID_QUANTITY: "medium",
  AMBIGUOUS: "medium",
};

export function CsvUploadForm({
  storeId,
  sampleCsv,
  locale = "ko",
}: {
  storeId: string;
  sampleCsv: string;
  locale?: Locale;
}) {
  const t = (korean: string) => mt(locale, korean);
  const router = useRouter();
  const [csv, setCsv] = useState(sampleCsv);
  const [fileName, setFileName] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<CsvResponse | null>(null);

  async function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsv(text.trim());
    setFileName(file.name);
    event.target.value = "";
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setErrors({});
    setFormError(null);

    const uploaded = await postOnboarding<CsvResponse>({ kind: "CSV", storeId, csv });

    if (uploaded.ok) {
      setResult(uploaded.data);
      router.refresh();
    } else {
      setFormError(uploaded.error);
      setErrors(uploaded.fieldErrors);
      setResult(null);
    }
    setPending(false);
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-3">
      <div>
        <label
          htmlFor="onboarding-csv"
          className="mb-1 block text-[11px] uppercase tracking-wider text-[var(--color-muted)]"
        >
          {t("재고 CSV (sku, 상품명, 수량)")}
        </label>
        <textarea
          id="onboarding-csv"
          data-testid="onboarding-csv"
          value={csv}
          onChange={(event) => setCsv(event.target.value)}
          rows={6}
          spellCheck={false}
          className={cx(
            "block w-full min-w-0 resize-y rounded-lg border bg-[var(--color-bg-soft)] p-3 font-mono text-xs leading-relaxed text-[var(--color-ink)]",
            errors.csv
              ? "border-[color-mix(in_srgb,var(--color-low)_60%,transparent)]"
              : "border-[var(--color-line)]",
          )}
        />
        {errors.csv ? <p className="mt-1 text-[11px] text-[var(--color-low)]">{errors.csv}</p> : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label
          className={cx(
            "inline-flex h-8 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface-2)] px-3 text-xs font-semibold text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-3)]",
            pending && "pointer-events-none opacity-45",
          )}
        >
          {t("파일 선택 (.csv)")}
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            onChange={onFileChange}
            disabled={pending}
          />
        </label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() => {
            setCsv(sampleCsv);
            setFileName(null);
          }}
        >
          {t("샘플 다시 채우기")}
        </Button>
        {fileName ? (
          <Chip>
            <span className="max-w-[10rem] truncate">{fileName}</span>
          </Chip>
        ) : null}
        <Button
          type="submit"
          size="sm"
          className="ml-auto"
          data-testid="onboarding-csv-submit"
          disabled={pending}
        >
          {pending ? t("업로드 중…") : t("CSV 업로드")}
        </Button>
      </div>

      {formError ? <Notice tone="error">{formError}</Notice> : null}

      {result ? (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-[var(--color-ink)]">{result.message}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip>{`${t("총")} ${result.summary.total}`}</Chip>
            <Chip>{`${t("적용됨")} ${result.summary.applied}`}</Chip>
            <Chip>{`${t("상품 없음")} ${result.summary.notFound}`}</Chip>
            {result.summary.invalidQuantity > 0 ? (
              <Chip>{`${t("수량 오류")} ${result.summary.invalidQuantity}`}</Chip>
            ) : null}
            {result.summary.ambiguous > 0 ? (
              <Chip>{`${t("중복 일치")} ${result.summary.ambiguous}`}</Chip>
            ) : null}
          </div>

          <p className="text-[11px] text-[var(--color-muted)] sm:hidden">
            {t("표를 옆으로 밀면 결과와 신뢰도가 보입니다.")}
          </p>

          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[36rem] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-line)] text-[10px] uppercase tracking-wider text-[var(--color-muted)]">
                  <th className="py-1.5 pr-2 font-medium">{t("행")}</th>
                  <th className="py-1.5 pr-2 font-medium">sku</th>
                  <th className="py-1.5 pr-2 font-medium">{t("상품")}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{t("수량")}</th>
                  <th className="py-1.5 pr-2 font-medium">{t("결과")}</th>
                  <th className="py-1.5 font-medium">{t("신뢰도")}</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr
                    key={`${row.line}-${row.sku}-${row.name}`}
                    data-testid="csv-result-row"
                    data-sku={row.sku || row.name}
                    className="border-b border-[var(--color-line-soft)] align-top"
                  >
                    <td className="tnum py-2 pr-2 text-[var(--color-muted)]">{row.line}</td>
                    <td className="py-2 pr-2 font-mono text-[11px] text-[var(--color-ink-dim)]">
                      {row.sku || "—"}
                    </td>
                    <td className="py-2 pr-2 text-[var(--color-ink)]">
                      <span className="block max-w-[14rem] truncate">
                        {row.productName ?? (row.name || "—")}
                      </span>
                      <span className="mt-0.5 block max-w-[16rem] text-[11px] leading-relaxed text-[var(--color-muted)]">
                        {row.detail}
                      </span>
                    </td>
                    <td className="tnum py-2 pr-2 text-right text-[var(--color-ink)]">
                      {row.quantity ?? (row.quantityText || "—")}
                    </td>
                    <td className="py-2 pr-2">
                      <Badge tone={STATUS_TONE[row.status]}>{row.statusLabel}</Badge>
                    </td>
                    <td className="py-2">
                      {row.confidenceScore !== null && row.bucket ? (
                        <div className="space-y-1">
                          <ConfidencePill probability={row.confidenceScore} bucket={row.bucket} />
                          <p className="tnum text-[10px] text-[var(--color-muted)]">
                            {row.freshnessLabel}
                            {row.posEquivalentScore !== null ? (
                              <>
                                {` · ${t("POS 연동이면")} `}
                                {Math.round(row.posEquivalentScore * 100)}%
                              </>
                            ) : null}
                          </p>
                        </div>
                      ) : (
                        <span className="text-[var(--color-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">{result.note}</p>
        </div>
      ) : null}
    </form>
  );
}
