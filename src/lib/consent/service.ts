import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, inWriteTransaction } from "@/db";
import { consentEvents, consentRequests, preferenceProfiles } from "@/db/schema";
import { newId } from "@/lib/ids";
import { isPast, isoPlusMinutes, minutesBetween, nowIso } from "@/lib/time";
import { NEVER_SHARED_FIELDS } from "@/lib/types";
import type {
  ConsentField,
  ConsentRequestView,
  ConsentStatus,
  SearchIntent,
  SharedSignals,
} from "@/lib/types";

/**
 * Consent-gated preference sharing (시나리오 3).
 *
 * The whole point of this module is what it refuses to do, so the guarantees are enforced
 * here rather than in the UI:
 *
 *   1. A profile with `optInSharing = false` cannot even be *asked*. `requestConsent`
 *      reads the switch and the display name, nothing else, and writes no row at all.
 *   2. A request may only name fields from `CONSENT_FIELDS`; an approval may only name a
 *      subset of what was requested. Anything else is refused, never silently trimmed.
 *   3. `signals_json` is not read until the subject has said yes, and then only the slice
 *      the approved fields reach. `NEVER_SHARED_FIELDS` has no column, no mapping and is
 *      filtered a second time on the way out.
 *   4. Consent is bound to one request and one purpose, and it is time-boxed
 *      (`DEFAULT_CONSENT_TTL_MINUTES`). Expiry and revocation wipe the stored payload and
 *      make `usableSignals` return null immediately.
 *   5. Every transition is written to `consent_events` together with its payload, so the
 *      exchange can be audited after the fact.
 */

type ConsentRequestRow = typeof consentRequests.$inferSelect;
type ConsentEventRow = typeof consentEvents.$inferSelect;

export type ConsentResult = {
  ok: boolean;
  request: ConsentRequestView | null;
  error?: string;
};

export type ProfileSummary = {
  id: string;
  personName: string;
  optInSharing: boolean;
  note: string | null;
};

/** The complete set of askable fields. Nothing outside this list is shareable at all. */
export const CONSENT_FIELDS: readonly ConsentField[] = [
  "style_preference",
  "color_preference",
  "category_preference",
  "allergy_constraints",
  "budget_comfort",
];

export const CONSENT_FIELD_LABELS: Record<ConsentField, string> = {
  style_preference: "선호 스타일",
  color_preference: "선호 색감",
  category_preference: "선호 카테고리",
  allergy_constraints: "알레르기 · 회피 항목",
  budget_comfort: "편안한 예산대",
};

export const CONSENT_STATUS_LABELS: Record<ConsentStatus, string> = {
  PENDING: "응답 대기",
  APPROVED: "공유 승인",
  DENIED: "공유 거절",
  REVOKED: "동의 철회",
  EXPIRED: "기한 만료",
};

/** Shown next to the request so the subject can see what was *not* asked for. */
export const NEVER_SHARED_FIELD_LABELS: Record<(typeof NEVER_SHARED_FIELDS)[number], string> = {
  purchase_history: "구매 이력",
  messages: "대화 내용",
  photos: "사진",
  precise_location: "정확한 위치",
  health_data: "건강 데이터",
};

export const DEFAULT_CONSENT_TTL_MINUTES = 30;
const MIN_CONSENT_TTL_MINUTES = 1;
const MAX_CONSENT_TTL_MINUTES = 24 * 60;

/** Statuses that can still change: everything else is a dead end. */
const LIVE_STATUSES: readonly ConsentStatus[] = ["PENDING", "APPROVED"];

/**
 * The subject's stored profile. This shape is the only thing ever parsed out of
 * `signals_json`; unknown keys (including anything resembling `NEVER_SHARED_FIELDS`) are
 * dropped at the parse boundary and can never reach a payload.
 */
type ProfileSignals = {
  style: string[];
  colorTone: string | null;
  categories: string[];
  excludes: string[];
  /** Free text such as "향료 알레르기 있음" — health data, so it never leaves this module. */
  allergyConstraints: string[];
  budgetComfort: number | null;
};

/**
 * How an allergy sentence becomes a product tag. Only the derived tag is shareable; the
 * sentence that explains *why* stays in the profile.
 */
const ALLERGY_EXCLUDE_TAGS: ReadonlyArray<{ match: RegExp; tag: string }> = [
  { match: /향료|향수|퍼퓸|fragrance|perfume/i, tag: "fragrance" },
  { match: /가죽|leather/i, tag: "leather" },
  { match: /견과|땅콩|nut/i, tag: "nut" },
  { match: /우유|유제품|dairy|milk/i, tag: "dairy" },
];

/* ─────────────────────────────────── reads ─────────────────────────────────── */

/**
 * Profile directory for the connect dialog. Deliberately returns the sharing switch and
 * nothing about the preferences themselves — the list is rendered before any consent
 * exists, so it must be safe to show for a profile that will refuse.
 */
export function listProfiles(): ProfileSummary[] {
  return db
    .select({
      id: preferenceProfiles.id,
      personName: preferenceProfiles.personName,
      optInSharing: preferenceProfiles.optInSharing,
      note: preferenceProfiles.note,
    })
    .from(preferenceProfiles)
    .orderBy(asc(preferenceProfiles.createdAt), asc(preferenceProfiles.id))
    .all();
}

export function getConsentView(consentRequestId: string): ConsentRequestView | null {
  const row = loadRequest(consentRequestId);
  if (!row) return null;
  const now = nowIso();
  return buildViews([expireIfDue(row, now)], now)[0] ?? null;
}

/** Every request this requester's agent has opened, newest first. */
export function listConsentRequests(requesterSessionId: string): ConsentRequestView[] {
  const now = nowIso();
  const rows = db
    .select()
    .from(consentRequests)
    .where(eq(consentRequests.requesterSessionId, requesterSessionId))
    .orderBy(desc(consentRequests.createdAt))
    .all()
    .map((row) => expireIfDue(row, now));
  return buildViews(rows, now);
}

/* ────────────────────────────────── writes ─────────────────────────────────── */

export function requestConsent(input: {
  requesterName: string;
  requesterSessionId: string;
  subjectProfileId: string;
  purpose: string;
  requestedFields: ConsentField[];
  ttlMinutes?: number;
}): ConsentResult {
  const requesterName = (input.requesterName ?? "").trim();
  const requesterSessionId = (input.requesterSessionId ?? "").trim();
  const subjectProfileId = (input.subjectProfileId ?? "").trim();
  const purpose = (input.purpose ?? "").trim();

  if (!requesterName) return refuse("요청자 이름이 필요합니다.");
  if (!requesterSessionId) return refuse("세션 정보가 없어 요청을 만들 수 없습니다.");
  if (!subjectProfileId) return refuse("연결할 상대를 선택해 주세요.");
  if (!purpose) return refuse("요청 목적을 적어야 합니다. 목적 없이는 어떤 항목도 요청할 수 없습니다.");

  const fields = normaliseFields(input.requestedFields);
  if (fields.invalid.length > 0) {
    return refuse(`공유할 수 없는 항목이 포함되어 있습니다: ${fields.invalid.join(", ")}`);
  }
  if (fields.value.length === 0) return refuse("요청할 항목을 최소 한 개 선택해 주세요.");

  // Only the switch and the display name. `signals_json` is not touched on this path —
  // a refused request must not have read anything worth refusing.
  const profile = db
    .select({
      id: preferenceProfiles.id,
      personName: preferenceProfiles.personName,
      optInSharing: preferenceProfiles.optInSharing,
    })
    .from(preferenceProfiles)
    .where(eq(preferenceProfiles.id, subjectProfileId))
    .get();
  if (!profile) return refuse("선호 프로필을 찾을 수 없습니다.");
  if (!profile.optInSharing) {
    // No row, no event, no read: the request never comes into existence.
    return refuse(`${profile.personName} 님은 선호 공유를 허용하지 않았습니다.`);
  }

  const now = nowIso();
  const ttlMinutes = clampTtl(input.ttlMinutes);
  const expiresAt = isoPlusMinutes(ttlMinutes, now);
  const id = newId("consent");

  inWriteTransaction(() => {
    db.insert(consentRequests)
      .values({
        id,
        requesterName,
        requesterSessionId,
        subjectProfileId: profile.id,
        purpose,
        requestedFieldsJson: JSON.stringify(fields.value),
        status: "PENDING",
        sharedFieldsJson: null,
        withheldFieldsJson: null,
        sharedSignalsJson: null,
        subjectNote: null,
        expiresAt,
        decidedAt: null,
        revokedAt: null,
        createdAt: now,
      })
      .run();
    writeEvent({
      consentRequestId: id,
      actor: "REQUESTER_AGENT",
      action: "REQUESTED",
      detail: `${requesterName} 님의 에이전트가 ${fields.value.length}개 항목을 요청했습니다.`,
      payload: {
        requesterName,
        purpose,
        requestedFields: fields.value,
        ttlMinutes,
        expiresAt,
      },
      now,
    });
  });

  return { ok: true, request: getConsentView(id) };
}

export function decideConsent(input: {
  consentRequestId: string;
  approve: boolean;
  approvedFields?: ConsentField[];
  note?: string | null;
}): ConsentResult {
  const row = loadRequest(input.consentRequestId);
  if (!row) return refuse("동의 요청을 찾을 수 없습니다.");

  const now = nowIso();
  const current = expireIfDue(row, now);
  if (current.status !== "PENDING") {
    return {
      ok: false,
      request: viewOf(current, now),
      error: `이미 ${CONSENT_STATUS_LABELS[current.status]} 상태인 요청이라 결정을 바꿀 수 없습니다.`,
    };
  }

  const requested = parseFields(current.requestedFieldsJson);
  const note = (input.note ?? "").trim() || null;

  if (!input.approve) {
    inWriteTransaction(() => {
      db.update(consentRequests)
        .set({
          status: "DENIED",
          sharedFieldsJson: JSON.stringify([]),
          withheldFieldsJson: JSON.stringify(requested),
          sharedSignalsJson: null,
          subjectNote: note,
          decidedAt: now,
        })
        .where(eq(consentRequests.id, current.id))
        .run();
      writeEvent({
        consentRequestId: current.id,
        actor: "SUBJECT",
        action: "DENIED",
        detail: "요청한 항목을 공유하지 않기로 했습니다.",
        payload: { withheldFields: requested, note },
        now,
      });
    });
    return { ok: true, request: getConsentView(current.id) };
  }

  const approved = normaliseFields(input.approvedFields ?? requested);
  if (approved.invalid.length > 0) {
    return {
      ok: false,
      request: viewOf(current, now),
      error: `공유할 수 없는 항목이 포함되어 있습니다: ${approved.invalid.join(", ")}`,
    };
  }
  // Subset check: the subject can only ever narrow what was asked for, never widen it.
  const outside = approved.value.filter((field) => !requested.includes(field));
  if (outside.length > 0) {
    const labels = outside.map((field) => CONSENT_FIELD_LABELS[field]).join(", ");
    inWriteTransaction(() => {
      writeEvent({
        consentRequestId: current.id,
        actor: "SYSTEM",
        action: "DECISION_REFUSED",
        detail: "요청 범위를 벗어난 항목이 승인에 포함되어 거부했습니다.",
        payload: { requestedFields: requested, attemptedFields: approved.value, outside },
        now,
      });
    });
    return {
      ok: false,
      request: viewOf(current, now),
      error: `요청하지 않은 항목은 승인할 수 없습니다: ${labels}`,
    };
  }
  if (approved.value.length === 0) {
    return {
      ok: false,
      request: viewOf(current, now),
      error: "공유할 항목을 최소 한 개 선택하거나 거절을 선택해 주세요.",
    };
  }

  // Consent exists now, so the profile may be read — and only the approved slice of it.
  const profile = db
    .select()
    .from(preferenceProfiles)
    .where(eq(preferenceProfiles.id, current.subjectProfileId))
    .get();
  if (!profile) {
    return { ok: false, request: viewOf(current, now), error: "선호 프로필을 찾을 수 없습니다." };
  }
  if (!profile.optInSharing) {
    // The switch can be turned off between request and decision; that wins.
    return {
      ok: false,
      request: viewOf(current, now),
      error: `${profile.personName} 님은 선호 공유를 허용하지 않았습니다.`,
    };
  }

  const signals = buildSignals(parseProfileSignals(profile.signalsJson), approved.value);
  const withheld = requested.filter((field) => !approved.value.includes(field));

  inWriteTransaction(() => {
    db.update(consentRequests)
      .set({
        status: "APPROVED",
        sharedFieldsJson: JSON.stringify(approved.value),
        withheldFieldsJson: JSON.stringify(withheld),
        sharedSignalsJson: JSON.stringify(signals),
        subjectNote: note,
        decidedAt: now,
      })
      .where(eq(consentRequests.id, current.id))
      .run();
    writeEvent({
      consentRequestId: current.id,
      actor: "SUBJECT",
      action: "APPROVED",
      detail: `${approved.value.length}개 항목을 ${formatExpiry(current.expiresAt, now)} 동안 공유합니다.`,
      payload: {
        sharedFields: approved.value,
        withheldFields: withheld,
        signals,
        note,
        expiresAt: current.expiresAt,
      },
      now,
    });
  });

  return { ok: true, request: getConsentView(current.id) };
}

/**
 * Withdrawal is always available and takes effect immediately: the stored payload is
 * deleted, not just flagged, so `usableSignals` has nothing left to hand over.
 */
export function revokeConsent(consentRequestId: string): ConsentResult {
  const row = loadRequest(consentRequestId);
  if (!row) return refuse("동의 요청을 찾을 수 없습니다.");

  const now = nowIso();
  const current = expireIfDue(row, now);
  if (current.status === "REVOKED") {
    return { ok: false, request: viewOf(current, now), error: "이미 철회된 요청입니다." };
  }
  if (!LIVE_STATUSES.includes(current.status)) {
    return {
      ok: false,
      request: viewOf(current, now),
      error: `${CONSENT_STATUS_LABELS[current.status]} 상태에서는 철회할 것이 남아 있지 않습니다.`,
    };
  }

  const sharedFields = parseFields(current.sharedFieldsJson);
  inWriteTransaction(() => {
    db.update(consentRequests)
      .set({ status: "REVOKED", sharedSignalsJson: null, revokedAt: now })
      .where(eq(consentRequests.id, current.id))
      .run();
    writeEvent({
      consentRequestId: current.id,
      actor: "SUBJECT",
      action: "REVOKED",
      detail: "동의가 철회되어 전달된 신호를 더 이상 사용할 수 없습니다.",
      payload: { revokedFields: sharedFields, previousStatus: current.status },
      now,
    });
  });

  return { ok: true, request: getConsentView(current.id) };
}

/**
 * The only door the requester's agent may use to read anything. Returns a payload solely
 * while the consent is approved, unrevoked and inside its window.
 */
export function usableSignals(consentRequestId: string, now: string = nowIso()): SharedSignals | null {
  const row = loadRequest(consentRequestId);
  if (!row) return null;

  const current = expireIfDue(row, now);
  if (current.status !== "APPROVED") return null;
  if (current.revokedAt) return null;
  if (isPast(current.expiresAt, now)) return null;

  const stored = parseSharedSignals(current.sharedSignalsJson);
  if (!stored) return null;
  // Second pass on the way out: even a hand-edited row cannot deliver a group the
  // subject did not approve.
  const signals = restrictSignals(stored, parseFields(current.sharedFieldsJson));
  recordDelivery(current, signals, now);
  return signals;
}

/**
 * Consented signals → search constraints. Exclusions become hard `excludeTags`; style and
 * colour tone stay soft (they rank, they do not filter), because a shared preference is a
 * hint about a person, not a specification of a product.
 */
export function signalsToIntent(
  signals: SharedSignals,
  maxPrice: number | null,
): Partial<SearchIntent> {
  const budget = maxPrice ?? signals.budgetComfort ?? null;
  const toneTag = signals.colorTone ? `${signals.colorTone}_tone` : null;
  const interests = [...signals.style, ...(toneTag ? [toneTag] : [])];

  return {
    maxPrice: budget,
    keywords: [...signals.style, ...signals.categories],
    gift: {
      isGift: true,
      recipient: null,
      recipientCount: null,
      interests,
      giftCategories: [...signals.categories],
      portability: null,
      localness: null,
      excludeTags: [...signals.excludes],
      requireTags: [],
      pickupDeadline: null,
    },
  };
}

/* ────────────────────────────────── internals ───────────────────────────────── */

function refuse(error: string): ConsentResult {
  return { ok: false, request: null, error };
}

function loadRequest(consentRequestId: string): ConsentRequestRow | null {
  const id = (consentRequestId ?? "").trim();
  if (!id) return null;
  return (
    db.select().from(consentRequests).where(eq(consentRequests.id, id)).get() ?? null
  );
}

/**
 * Time-boxing is enforced on read, not by a scheduler: the first look after the deadline
 * flips the row to EXPIRED, drops the payload and leaves an event behind.
 */
function expireIfDue(row: ConsentRequestRow, now: string): ConsentRequestRow {
  if (!LIVE_STATUSES.includes(row.status)) return row;
  if (!isPast(row.expiresAt, now)) return row;

  inWriteTransaction(() => {
    db.update(consentRequests)
      .set({ status: "EXPIRED", sharedSignalsJson: null })
      .where(
        and(
          eq(consentRequests.id, row.id),
          inArray(consentRequests.status, ["PENDING", "APPROVED"]),
        ),
      )
      .run();
    writeEvent({
      consentRequestId: row.id,
      actor: "SYSTEM",
      action: "EXPIRED",
      detail: "동의 유효 시간이 지나 전달된 신호를 폐기했습니다.",
      payload: { previousStatus: row.status, expiresAt: row.expiresAt },
      now,
    });
  });

  return { ...row, status: "EXPIRED", sharedSignalsJson: null };
}

/** One delivery event per request: the audit trail records that the payload was handed over. */
function recordDelivery(row: ConsentRequestRow, signals: SharedSignals, now: string): void {
  const already = db
    .select({ id: consentEvents.id })
    .from(consentEvents)
    .where(
      and(
        eq(consentEvents.consentRequestId, row.id),
        eq(consentEvents.action, "SIGNALS_DELIVERED"),
      ),
    )
    .get();
  if (already) return;

  inWriteTransaction(() => {
    writeEvent({
      consentRequestId: row.id,
      actor: "SYSTEM",
      action: "SIGNALS_DELIVERED",
      detail: `${row.requesterName} 님의 에이전트에게 동의된 신호를 전달했습니다.`,
      payload: { signals, sharedFields: parseFields(row.sharedFieldsJson) },
      now,
    });
  });
}

function writeEvent(input: {
  consentRequestId: string;
  actor: ConsentEventRow["actor"];
  action: string;
  detail: string | null;
  payload: unknown;
  now: string;
}): void {
  db.insert(consentEvents)
    .values({
      id: newId("cev"),
      consentRequestId: input.consentRequestId,
      actor: input.actor,
      action: input.action,
      detail: input.detail,
      payloadJson: JSON.stringify(input.payload ?? null),
      createdAt: input.now,
    })
    .run();
}

function viewOf(row: ConsentRequestRow, now: string): ConsentRequestView | null {
  return buildViews([row], now)[0] ?? null;
}

function buildViews(rows: ConsentRequestRow[], now: string): ConsentRequestView[] {
  if (rows.length === 0) return [];

  const profileIds = [...new Set(rows.map((row) => row.subjectProfileId))];
  const names = new Map(
    db
      .select({ id: preferenceProfiles.id, personName: preferenceProfiles.personName })
      .from(preferenceProfiles)
      .where(inArray(preferenceProfiles.id, profileIds))
      .all()
      .map((profile) => [profile.id, profile.personName] as const),
  );

  const eventsByRequest = new Map<string, ConsentEventRow[]>();
  const eventRows = db
    .select()
    .from(consentEvents)
    .where(
      inArray(
        consentEvents.consentRequestId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(consentEvents.createdAt))
    .all();
  for (const event of eventRows) {
    const list = eventsByRequest.get(event.consentRequestId) ?? [];
    list.push(event);
    eventsByRequest.set(event.consentRequestId, list);
  }

  return rows.map((row) => {
    const live = row.status === "APPROVED" && !row.revokedAt && !isPast(row.expiresAt, now);
    const sharedFields = parseFields(row.sharedFieldsJson);
    const stored = parseSharedSignals(row.sharedSignalsJson);
    return {
      id: row.id,
      requesterName: row.requesterName,
      subjectName: names.get(row.subjectProfileId) ?? row.subjectProfileId,
      subjectProfileId: row.subjectProfileId,
      purpose: row.purpose,
      requestedFields: parseFields(row.requestedFieldsJson),
      status: row.status,
      sharedFields,
      withheldFields: parseFields(row.withheldFieldsJson),
      // The payload disappears from the view the moment the consent stops being usable —
      // an expired or revoked request shows what was agreed, never the data itself.
      sharedSignals: live && stored ? restrictSignals(stored, sharedFields) : null,
      subjectNote: row.subjectNote,
      expiresAt: row.expiresAt,
      minutesLeft: LIVE_STATUSES.includes(row.status)
        ? Math.max(0, Math.round(minutesBetween(now, row.expiresAt)))
        : 0,
      decidedAt: row.decidedAt,
      revokedAt: row.revokedAt,
      createdAt: row.createdAt,
      events: (eventsByRequest.get(row.id) ?? []).map((event) => ({
        id: event.id,
        actor: event.actor,
        action: event.action,
        detail: event.detail,
        payload: parseJson(event.payloadJson),
        createdAt: event.createdAt,
      })),
    };
  });
}

/**
 * Field → signal mapping. This table *is* the disclosure policy:
 * - `style_preference` → style
 * - `color_preference` → colour tone
 * - `category_preference` → categories **and** the category-level exclusions ("이런 종류는 빼줘")
 * - `allergy_constraints` → exclusion tags derived from the allergy text, never the text
 * - `budget_comfort` → the comfortable budget
 * A group that no approved field reaches stays empty.
 */
function buildSignals(profile: ProfileSignals, fields: ConsentField[]): SharedSignals {
  const signals: SharedSignals = {
    style: [],
    colorTone: null,
    categories: [],
    excludes: [],
    budgetComfort: null,
  };

  for (const field of fields) {
    switch (field) {
      case "style_preference":
        signals.style = [...profile.style];
        break;
      case "color_preference":
        signals.colorTone = profile.colorTone;
        break;
      case "category_preference":
        signals.categories = [...profile.categories];
        signals.excludes = union(signals.excludes, profile.excludes);
        break;
      case "allergy_constraints":
        signals.excludes = union(
          signals.excludes,
          allergyExcludeTags(profile.allergyConstraints),
        );
        break;
      case "budget_comfort":
        signals.budgetComfort = profile.budgetComfort;
        break;
    }
  }

  return signals;
}

/** Drop any group the approved fields do not reach. Idempotent, and safe to run twice. */
function restrictSignals(signals: SharedSignals, fields: ConsentField[]): SharedSignals {
  const has = (field: ConsentField) => fields.includes(field);
  return {
    style: has("style_preference") ? [...signals.style] : [],
    colorTone: has("color_preference") ? signals.colorTone : null,
    categories: has("category_preference") ? [...signals.categories] : [],
    excludes:
      has("category_preference") || has("allergy_constraints") ? [...signals.excludes] : [],
    budgetComfort: has("budget_comfort") ? signals.budgetComfort : null,
  };
}

function allergyExcludeTags(constraints: string[]): string[] {
  const tags: string[] = [];
  for (const sentence of constraints) {
    for (const rule of ALLERGY_EXCLUDE_TAGS) {
      if (rule.match.test(sentence) && !tags.includes(rule.tag)) tags.push(rule.tag);
    }
  }
  return tags;
}

function normaliseFields(input: unknown): { value: ConsentField[]; invalid: string[] } {
  const raw = Array.isArray(input) ? input : [];
  const value: ConsentField[] = [];
  const invalid: string[] = [];

  for (const item of raw) {
    const name = typeof item === "string" ? item.trim().toLowerCase() : "";
    if (!name) continue;
    // Belt and braces: these categories are not `ConsentField`s, and if one is ever added
    // to that union by mistake this check still refuses it.
    if (NEVER_SHARED_FIELDS.some((never) => never === name)) {
      if (!invalid.includes(name)) invalid.push(name);
      continue;
    }
    const field = CONSENT_FIELDS.find((candidate) => candidate === name);
    if (field) {
      if (!value.includes(field)) value.push(field);
    } else if (!invalid.includes(name)) {
      invalid.push(name);
    }
  }

  return { value, invalid };
}

function parseFields(json: string | null): ConsentField[] {
  if (!json) return [];
  return normaliseFields(parseJson(json)).value;
}

function parseSharedSignals(json: string | null): SharedSignals | null {
  if (!json) return null;
  const raw = parseJson(json);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  return {
    style: toStrings(record.style),
    colorTone: toStringOrNull(record.colorTone),
    categories: toStrings(record.categories),
    excludes: toStrings(record.excludes),
    budgetComfort: toIntOrNull(record.budgetComfort),
  };
}

/** Whitelist parse: anything not named here never leaves `signals_json`. */
function parseProfileSignals(json: string): ProfileSignals {
  const raw = parseJson(json);
  const record =
    raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    style: toStrings(record.style),
    colorTone: toStringOrNull(record.colorTone),
    categories: toStrings(record.categories),
    excludes: toStrings(record.excludes),
    allergyConstraints: toStrings(record.allergyConstraints),
    budgetComfort: toIntOrNull(record.budgetComfort),
  };
}

function parseJson(json: string | null): unknown {
  if (!json) return null;
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return null;
  }
}

function clampTtl(minutes: number | undefined): number {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_CONSENT_TTL_MINUTES;
  return Math.min(MAX_CONSENT_TTL_MINUTES, Math.max(MIN_CONSENT_TTL_MINUTES, Math.round(value)));
}

function formatExpiry(expiresAt: string, now: string): string {
  const minutes = Math.max(0, Math.round(minutesBetween(now, expiresAt)));
  return `${minutes}분`;
}

function union(current: string[], incoming: string[]): string[] {
  const merged = [...current];
  for (const item of incoming) if (!merged.includes(item)) merged.push(item);
  return merged;
}

function toStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

function toStringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function toIntOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;
}
