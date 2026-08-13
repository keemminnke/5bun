import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, inWriteTransaction } from "@/db";
import { inventorySnapshots, products, stores } from "@/db/schema";
import type { ConnectorStatus, Product, Store } from "@/db/schema";
import { fail, handleError, ok, readJson } from "@/lib/api";
import { newId } from "@/lib/ids";
import { getAvailability, recordSnapshot } from "@/lib/inventory/availability";
import { computeConfidence, type ConfidenceBucket } from "@/lib/inventory/confidence";
import { DEMO_STORE_ID } from "@/lib/session";
import { nowIso } from "@/lib/time";

/**
 * U8 온보딩 — 상점 정보 수정 / 상품 등록 / CSV 재고 업로드.
 *
 * Everything here really writes to the database. Confidence is never supplied by the
 * caller: `recordSnapshot` re-runs the rule engine, which is exactly why a CSV upload
 * lands visibly below a live POS reading.
 */

export const dynamic = "force-dynamic";

/* ─────────────────────────────── wire types ─────────────────────────────── */

export type OnboardingFieldErrors = Record<string, string>;

export type CsvRowStatus = "APPLIED" | "NOT_FOUND" | "INVALID_QUANTITY" | "AMBIGUOUS";

export type CsvResultRow = {
  line: number;
  sku: string;
  name: string;
  quantityText: string;
  quantity: number | null;
  status: CsvRowStatus;
  statusLabel: string;
  detail: string;
  productId: string | null;
  productName: string | null;
  matchedBy: "SKU" | "NAME" | null;
  onHand: number | null;
  reserved: number | null;
  available: number | null;
  confidenceScore: number | null;
  bucket: ConfidenceBucket | null;
  sourceLabel: string | null;
  freshnessLabel: string | null;
  /** Same quantity, same instant, but read from a live POS — the trust gap, in numbers. */
  posEquivalentScore: number | null;
};

const CSV_STATUS_LABELS: Record<CsvRowStatus, string> = {
  APPLIED: "적용됨",
  NOT_FOUND: "상품 없음",
  INVALID_QUANTITY: "수량 오류",
  AMBIGUOUS: "중복 일치",
};

const MAX_CSV_ROWS = 200;

/* ──────────────────────────────── validation ────────────────────────────── */

function toNumber(value: unknown): unknown {
  if (typeof value === "string") {
    const cleaned = value.replace(/[,\s원개]/g, "");
    if (cleaned === "") return Number.NaN;
    return Number(cleaned);
  }
  return value;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const storeSchema = z
  .object({
    kind: z.literal("STORE"),
    storeId: z.string().trim().min(1).default(DEMO_STORE_ID),
    name: z
      .string({ invalid_type_error: "상점명을 입력해 주세요." })
      .trim()
      .min(2, "상점명은 2자 이상이어야 합니다.")
      .max(40, "상점명은 40자 이하로 입력해 주세요."),
    openTime: z
      .string({ invalid_type_error: "오픈 시간을 입력해 주세요." })
      .trim()
      .regex(HHMM, "오픈 시간은 HH:MM 형식으로 입력해 주세요."),
    closeTime: z
      .string({ invalid_type_error: "마감 시간을 입력해 주세요." })
      .trim()
      .regex(HHMM, "마감 시간은 HH:MM 형식으로 입력해 주세요."),
  })
  .refine((value) => value.openTime < value.closeTime, {
    message: "마감 시간은 오픈 시간보다 늦어야 합니다.",
    path: ["closeTime"],
  });

const productSchema = z
  .object({
    kind: z.literal("PRODUCT"),
    storeId: z.string().trim().min(1).default(DEMO_STORE_ID),
    name: z
      .string({ invalid_type_error: "상품명을 입력해 주세요." })
      .trim()
      .min(1, "상품명을 입력해 주세요.")
      .max(60, "상품명은 60자 이하로 입력해 주세요."),
    brand: z
      .string({ invalid_type_error: "브랜드를 입력해 주세요." })
      .trim()
      .min(1, "브랜드를 입력해 주세요.")
      .max(40, "브랜드는 40자 이하로 입력해 주세요."),
    category: z
      .string({ invalid_type_error: "카테고리를 선택해 주세요." })
      .trim()
      .min(1, "카테고리를 선택해 주세요.")
      .max(24, "카테고리 값이 너무 깁니다."),
    color: z
      .string({ invalid_type_error: "색상을 입력해 주세요." })
      .trim()
      .min(1, "색상을 입력해 주세요.")
      .max(24, "색상은 24자 이하로 입력해 주세요."),
    size: z
      .string({ invalid_type_error: "사이즈를 입력해 주세요." })
      .trim()
      .min(1, "사이즈를 입력해 주세요.")
      .max(12, "사이즈는 12자 이하로 입력해 주세요."),
    gender: z.enum(["MEN", "WOMEN", "UNISEX"], {
      errorMap: () => ({ message: "성별은 남성 · 여성 · 공용 중에서 선택해 주세요." }),
    }),
    price: z.preprocess(
      toNumber,
      z
        .number({ invalid_type_error: "판매가는 숫자로 입력해 주세요." })
        .int("판매가는 원 단위 정수로 입력해 주세요.")
        .min(0, "판매가는 0원 이상이어야 합니다.")
        .max(50_000_000, "판매가가 너무 큽니다."),
    ),
    unitCost: z.preprocess(
      toNumber,
      z
        .number({ invalid_type_error: "원가는 숫자로 입력해 주세요." })
        .int("원가는 원 단위 정수로 입력해 주세요.")
        .min(0, "원가는 0원 이상이어야 합니다.")
        .max(50_000_000, "원가가 너무 큽니다."),
    ),
    quantity: z.preprocess(
      toNumber,
      z
        .number({ invalid_type_error: "수량은 숫자로 입력해 주세요." })
        .int("수량은 정수로 입력해 주세요.")
        .min(0, "수량은 0개 이상이어야 합니다.")
        .max(9_999, "수량은 9,999개 이하로 입력해 주세요."),
    ),
  })
  .refine((value) => value.unitCost <= value.price, {
    message: "원가는 판매가보다 클 수 없습니다.",
    path: ["unitCost"],
  });

const csvSchema = z.object({
  kind: z.literal("CSV"),
  storeId: z.string().trim().min(1).default(DEMO_STORE_ID),
  csv: z
    .string({ invalid_type_error: "CSV 내용을 입력해 주세요." })
    .trim()
    .min(1, "CSV 내용을 입력해 주세요.")
    .max(20_000, "CSV가 너무 큽니다. 200행 이하로 나눠서 올려 주세요."),
});

function invalid(error: z.ZodError, message = "입력값을 확인해 주세요.") {
  const flattened = error.flatten().fieldErrors;
  const fieldErrors: OnboardingFieldErrors = {};
  for (const [field, messages] of Object.entries(flattened)) {
    const first = messages?.[0];
    if (first) fieldErrors[field] = first;
  }
  const formError = error.flatten().formErrors[0];
  return ok(
    { error: formError ?? message, code: "VALIDATION_ERROR", fieldErrors },
    400,
  );
}

/* ──────────────────────────────── handlers ──────────────────────────────── */

export async function POST(request: Request) {
  try {
    const body = await readJson<{ kind?: string }>(request);
    switch (body.kind) {
      case "STORE":
        return handleStore(body);
      case "PRODUCT":
        return handleProduct(body);
      case "CSV":
        return handleCsv(body);
      default:
        return fail("kind는 STORE · PRODUCT · CSV 중 하나여야 합니다.", 400, "INVALID_KIND");
    }
  } catch (error) {
    return handleError(error);
  }
}

function handleStore(input: unknown) {
  const parsed = storeSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { storeId, name, openTime, closeTime } = parsed.data;

  const store = db.select().from(stores).where(eq(stores.id, storeId)).get();
  if (!store) return fail("상점을 찾을 수 없습니다.", 404, "STORE_NOT_FOUND");

  db.update(stores).set({ name, openTime, closeTime }).where(eq(stores.id, storeId)).run();
  const updated = db.select().from(stores).where(eq(stores.id, storeId)).get() ?? store;

  return ok({
    kind: "STORE" as const,
    message: `상점 정보를 저장했습니다. 영업 ${updated.openTime}–${updated.closeTime}.`,
    store: {
      id: updated.id,
      name: updated.name,
      address: updated.address,
      openTime: updated.openTime,
      closeTime: updated.closeTime,
      connectorKind: updated.connectorKind,
      connectorStatus: updated.connectorStatus,
    },
  });
}

function handleProduct(input: unknown) {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const data = parsed.data;

  const store = db.select().from(stores).where(eq(stores.id, data.storeId)).get();
  if (!store) return fail("상점을 찾을 수 없습니다.", 404, "STORE_NOT_FOUND");

  const now = nowIso();
  const existingSkus = new Set(
    db.select({ sku: products.sku }).from(products).all().map((row) => row.sku),
  );

  const created = inWriteTransaction(() => {
    const id = newId("p");
    const sku = nextSku(existingSkus);
    db.insert(products)
      .values({
        id,
        name: data.name,
        brand: data.brand,
        category: data.category.toUpperCase(),
        color: data.color,
        size: data.size,
        gender: data.gender,
        price: data.price,
        unitCost: data.unitCost,
        sku,
        description: null,
        createdAt: now,
      })
      .run();

    // Initial stock is a merchant-confirmed observation — the rule engine scores it.
    recordSnapshot({
      storeId: data.storeId,
      productId: id,
      quantity: data.quantity,
      source: "MERCHANT_CONFIRMED",
      observedAt: now,
      note: "상품 등록 시 초기 재고",
    });

    const view = getAvailability(data.storeId, id, { now, skipExpiry: true });
    return { id, sku, view };
  });

  return ok({
    kind: "PRODUCT" as const,
    message: `${data.name} 상품을 등록하고 초기 재고 ${data.quantity}개를 기록했습니다.`,
    product: {
      id: created.id,
      sku: created.sku,
      name: data.name,
      brand: data.brand,
      category: data.category.toUpperCase(),
      color: data.color,
      size: data.size,
      gender: data.gender,
      price: data.price,
      unitCost: data.unitCost,
    },
    inventory: {
      onHand: created.view.onHand,
      reserved: created.view.reserved,
      available: created.view.available,
      observedAt: created.view.observedAt,
      sourceLabel: created.view.confidence.sourceLabel,
      freshnessLabel: created.view.confidence.freshnessLabel,
      confidenceScore: created.view.confidence.score,
      bucket: created.view.confidence.bucket,
      pAvailable: created.view.pAvailable,
    },
  });
}

function handleCsv(input: unknown) {
  const parsed = csvSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const { storeId, csv } = parsed.data;

  const store = db.select().from(stores).where(eq(stores.id, storeId)).get();
  if (!store) return fail("상점을 찾을 수 없습니다.", 404, "STORE_NOT_FOUND");

  const parsedCsv = parseCsv(csv);
  if (parsedCsv.rows.length === 0) {
    return fail(
      "적용할 행이 없습니다. `sku,상품명,수량` 형식으로 한 줄에 한 상품씩 입력해 주세요.",
      400,
      "EMPTY_CSV",
    );
  }
  if (parsedCsv.rows.length > MAX_CSV_ROWS) {
    return fail(`한 번에 ${MAX_CSV_ROWS}행까지 업로드할 수 있습니다.`, 400, "TOO_MANY_ROWS");
  }

  const catalogue = db.select().from(products).all();
  const bySku = new Map<string, Product>();
  const byName = new Map<string, Product[]>();
  for (const product of catalogue) {
    bySku.set(normalise(product.sku), product);
    const nameKey = normalise(product.name);
    const bucket = byName.get(nameKey);
    if (bucket) bucket.push(product);
    else byName.set(nameKey, [product]);
  }
  const stockedHere = new Set(
    db
      .select({ productId: inventorySnapshots.productId })
      .from(inventorySnapshots)
      .where(eq(inventorySnapshots.storeId, storeId))
      .all()
      .map((row) => row.productId),
  );

  const now = nowIso();
  const rows = inWriteTransaction(() =>
    parsedCsv.rows.map((row) =>
      applyCsvRow({ row, storeId, now, store, bySku, byName, stockedHere }),
    ),
  );

  const summary = {
    total: rows.length,
    applied: rows.filter((row) => row.status === "APPLIED").length,
    notFound: rows.filter((row) => row.status === "NOT_FOUND").length,
    invalidQuantity: rows.filter((row) => row.status === "INVALID_QUANTITY").length,
    ambiguous: rows.filter((row) => row.status === "AMBIGUOUS").length,
  };

  return ok({
    kind: "CSV" as const,
    storeId,
    uploadedAt: now,
    rows,
    summary,
    message: `${summary.total}행 중 ${summary.applied}행을 재고에 반영했습니다.`,
    note: "CSV 업로드는 POS 실시간 연동보다 낮은 신뢰도로 기록됩니다. 확률은 서버 규칙 엔진이 계산합니다.",
  });
}

/* ───────────────────────────────── helpers ──────────────────────────────── */

function applyCsvRow(args: {
  row: ParsedCsvRow;
  storeId: string;
  now: string;
  store: Store;
  bySku: Map<string, Product>;
  byName: Map<string, Product[]>;
  stockedHere: Set<string>;
}): CsvResultRow {
  const { row, storeId, now, store, bySku, byName, stockedHere } = args;
  const base: CsvResultRow = {
    line: row.line,
    sku: row.sku,
    name: row.name,
    quantityText: row.quantityText,
    quantity: null,
    status: "NOT_FOUND",
    statusLabel: CSV_STATUS_LABELS.NOT_FOUND,
    detail: "",
    productId: null,
    productName: null,
    matchedBy: null,
    onHand: null,
    reserved: null,
    available: null,
    confidenceScore: null,
    bucket: null,
    sourceLabel: null,
    freshnessLabel: null,
    posEquivalentScore: null,
  };

  const quantity = parseQuantity(row.quantityText);
  if (quantity === null) {
    return {
      ...base,
      status: "INVALID_QUANTITY",
      statusLabel: CSV_STATUS_LABELS.INVALID_QUANTITY,
      detail: `수량 "${row.quantityText}"을(를) 읽지 못했습니다. 0 이상의 정수로 입력해 주세요.`,
    };
  }

  const match = matchProduct({ row, bySku, byName, stockedHere });
  if (match.kind === "AMBIGUOUS") {
    return {
      ...base,
      quantity,
      status: "AMBIGUOUS",
      statusLabel: CSV_STATUS_LABELS.AMBIGUOUS,
      detail: `"${row.name}" 이름의 상품이 ${match.count}건입니다. sku 열로 구분해 주세요.`,
    };
  }
  if (match.kind === "NONE") {
    return {
      ...base,
      quantity,
      detail: "카탈로그에서 sku · 상품명이 일치하는 상품을 찾지 못했습니다.",
    };
  }

  const product = match.product;
  recordSnapshot({
    storeId,
    productId: product.id,
    quantity,
    source: "CSV_UPLOAD",
    observedAt: now,
    note: `CSV 업로드 (${row.line}행)`,
  });
  const view = getAvailability(storeId, product.id, { now, skipExpiry: true });
  const posEquivalent = computeConfidence({
    source: "POS",
    observedAt: now,
    quantity: view.available,
    connectorStatus: store.connectorStatus as ConnectorStatus,
    now,
  });

  return {
    ...base,
    quantity,
    status: "APPLIED",
    statusLabel: CSV_STATUS_LABELS.APPLIED,
    detail:
      match.matchedBy === "SKU"
        ? `sku ${product.sku} 일치 · 재고 ${quantity}개로 기록했습니다.`
        : `상품명 일치 (sku ${product.sku}) · 재고 ${quantity}개로 기록했습니다.`,
    productId: product.id,
    productName: `${product.name} · ${product.color} · ${product.size}`,
    matchedBy: match.matchedBy,
    onHand: view.onHand,
    reserved: view.reserved,
    available: view.available,
    confidenceScore: view.confidence.score,
    bucket: view.confidence.bucket,
    sourceLabel: view.confidence.sourceLabel,
    freshnessLabel: view.confidence.freshnessLabel,
    posEquivalentScore: posEquivalent.score,
  };
}

type ProductMatch =
  | { kind: "ONE"; product: Product; matchedBy: "SKU" | "NAME" }
  | { kind: "AMBIGUOUS"; count: number }
  | { kind: "NONE" };

function matchProduct(args: {
  row: ParsedCsvRow;
  bySku: Map<string, Product>;
  byName: Map<string, Product[]>;
  stockedHere: Set<string>;
}): ProductMatch {
  const { row, bySku, byName, stockedHere } = args;

  const skuKey = normalise(row.sku);
  if (skuKey) {
    const product = bySku.get(skuKey);
    if (product) return { kind: "ONE", product, matchedBy: "SKU" };
  }

  const nameKey = normalise(row.name);
  if (!nameKey) return { kind: "NONE" };
  const candidates = byName.get(nameKey);
  if (!candidates || candidates.length === 0) return { kind: "NONE" };
  if (candidates.length === 1) return { kind: "ONE", product: candidates[0], matchedBy: "NAME" };

  // Same name, several variants: prefer one this store already carries.
  const here = candidates.filter((product) => stockedHere.has(product.id));
  if (here.length === 1) return { kind: "ONE", product: here[0], matchedBy: "NAME" };
  return { kind: "AMBIGUOUS", count: candidates.length };
}

type ParsedCsvRow = { line: number; sku: string; name: string; quantityText: string };

const HEADER_ALIASES: Record<string, "sku" | "name" | "quantity"> = {
  sku: "sku",
  barcode: "sku",
  바코드: "sku",
  상품코드: "sku",
  품번: "sku",
  name: "name",
  product: "name",
  상품명: "name",
  품명: "name",
  quantity: "quantity",
  qty: "quantity",
  수량: "quantity",
  재고: "quantity",
  재고수량: "quantity",
};

function parseCsv(csv: string): { rows: ParsedCsvRow[]; hasHeader: boolean } {
  const lines = csv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
  if (lines.length === 0) return { rows: [], hasHeader: false };

  const columns: Record<"sku" | "name" | "quantity", number> = { sku: 0, name: 1, quantity: 2 };
  const headerCells = splitCells(lines[0]);
  const mapped = headerCells.map((cell) => HEADER_ALIASES[normalise(cell)]);
  const hasHeader = mapped.some(Boolean);
  if (hasHeader) {
    columns.sku = -1;
    columns.name = -1;
    columns.quantity = -1;
    mapped.forEach((column, index) => {
      if (column && columns[column] === -1) columns[column] = index;
    });
  }

  const body = hasHeader ? lines.slice(1) : lines;
  const rows = body.map((line, index) => {
    const cells = splitCells(line);
    const at = (column: number) => (column >= 0 ? (cells[column] ?? "") : "");
    return {
      line: hasHeader ? index + 2 : index + 1,
      sku: at(columns.sku),
      name: at(columns.name),
      quantityText: at(columns.quantity),
    };
  });
  return { rows, hasHeader };
}

function splitCells(line: string): string[] {
  return line.split(",").map((cell) => cell.trim().replace(/^"(.*)"$/, "$1").trim());
}

function parseQuantity(text: string): number | null {
  const cleaned = text.replace(/[,\s개]/g, "");
  if (cleaned === "") return null;
  const value = Number(cleaned);
  if (!Number.isInteger(value) || value < 0 || value > 99_999) return null;
  return value;
}

function normalise(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

function nextSku(existing: Set<string>): string {
  let n = existing.size + 1;
  let sku = `5B-${String(n).padStart(4, "0")}`;
  while (existing.has(sku)) {
    n += 1;
    sku = `5B-${String(n).padStart(4, "0")}`;
  }
  existing.add(sku);
  return sku;
}
