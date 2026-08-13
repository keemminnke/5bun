import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { storePolicies, stores } from "@/db/schema";
import type { StorePolicy } from "@/db/schema";
import type { HoldView, PolicyDecision } from "@/lib/types";
import {
  formatClockKo,
  isoMinusMinutes,
  minutesBetween,
  nowIso,
  seoulTodayAt,
} from "@/lib/time";

/**
 * Policy is a *decision function over `structured_rules`*, never over the approved
 * prose. The prose (`approved_text`) is what the agent is allowed to quote back to a
 * customer; the JSON rules are what the code checks. Nothing here asks a model.
 */

type PolicyType = StorePolicy["policyType"];

const EXTENDABLE_HOLD_STATUSES = ["CONFIRMED", "READY"] as const;
const CANCELLABLE_HOLD_STATUSES = [
  "REQUESTED",
  "PENDING_MERCHANT",
  "CONFIRMED",
  "READY",
] as const;

export type HoldExtensionRules = {
  autoApprove: boolean;
  requiresHuman: boolean;
  maxExtensionMinutes: number;
  maxExtensions: number;
  mustEndBeforeClosing: boolean;
  closingBufferMinutes: number;
  requiresStockRecheck: boolean;
};

export type CancellationRules = {
  autoApprove: boolean;
  requiresHuman: boolean;
  freeUntilPickupTime: boolean;
};

export function getStorePolicy(storeId: string, policyType: string): StorePolicy | null {
  const rows = db
    .select()
    .from(storePolicies)
    .where(
      and(
        eq(storePolicies.storeId, storeId),
        eq(storePolicies.policyType, policyType as PolicyType),
      ),
    )
    .orderBy(desc(storePolicies.version), desc(storePolicies.effectiveAt))
    .all();
  return rows[0] ?? null;
}

export function listStorePolicies(storeId: string): StorePolicy[] {
  return db
    .select()
    .from(storePolicies)
    .where(eq(storePolicies.storeId, storeId))
    .orderBy(asc(storePolicies.policyType), desc(storePolicies.version))
    .all();
}

export function evaluateHoldExtension(input: {
  storeId: string;
  hold: HoldView;
  requestedUntil: string;
  now?: string;
}): PolicyDecision {
  const now = input.now ?? nowIso();
  const policy = getStorePolicy(input.storeId, "HOLD_EXTENSION");
  const rules = extensionRules(policy);
  const currentUntil = input.hold.expiresAt;
  const deltaMinutes = Math.round(minutesBetween(currentUntil, input.requestedUntil));
  const closingIso = closingIsoFor(input.storeId, input.requestedUntil);
  const latestAllowedIso = closingIso
    ? isoMinusMinutes(rules.closingBufferMinutes, closingIso)
    : null;

  const limits: Record<string, unknown> = {
    autoApprove: rules.autoApprove,
    maxExtensionMinutes: rules.maxExtensionMinutes,
    maxExtensions: rules.maxExtensions,
    mustEndBeforeClosing: rules.mustEndBeforeClosing,
    closingBufferMinutes: rules.closingBufferMinutes,
    requiresStockRecheck: rules.requiresStockRecheck,
    currentUntil,
    requestedUntil: input.requestedUntil,
    deltaMinutes,
    extensionCount: input.hold.extensionCount,
    closingIso,
    latestAllowedIso,
  };

  const deny = (reason: string): PolicyDecision => ({
    allowed: false,
    policyId: policy?.id ?? null,
    policyType: "HOLD_EXTENSION",
    approvedText: policy?.approvedText ?? null,
    reason,
    limits,
  });

  if (!policy) {
    return deny("이 매장에는 예약 연장 정책이 등록되어 있지 않아 점주 확인이 필요합니다.");
  }
  if (!EXTENDABLE_HOLD_STATUSES.some((s) => s === input.hold.status)) {
    return deny(
      `현재 예약 상태(${input.hold.statusLabel})에서는 연장할 수 없어 점주 확인이 필요합니다.`,
    );
  }
  if (!rules.autoApprove || rules.requiresHuman) {
    return deny("이 매장은 예약 연장을 점주가 직접 확인한 뒤 안내합니다.");
  }
  if (deltaMinutes <= 0) {
    return deny(
      `요청하신 시각(${formatClockKo(input.requestedUntil)})이 현재 예약 마감 시각(${formatClockKo(currentUntil)})보다 늦지 않습니다.`,
    );
  }
  if (new Date(input.requestedUntil).getTime() <= new Date(now).getTime()) {
    return deny(`요청하신 시각(${formatClockKo(input.requestedUntil)})이 이미 지났습니다.`);
  }
  if (deltaMinutes > rules.maxExtensionMinutes) {
    return deny(
      `요청하신 ${deltaMinutes}분 연장은 매장 한도(최대 ${rules.maxExtensionMinutes}분)를 넘습니다.`,
    );
  }
  if (input.hold.extensionCount >= rules.maxExtensions) {
    return deny(
      `예약 연장은 ${rules.maxExtensions}회까지 가능하며, 이미 ${input.hold.extensionCount}회 연장했습니다.`,
    );
  }
  if (
    rules.mustEndBeforeClosing &&
    latestAllowedIso &&
    new Date(input.requestedUntil).getTime() > new Date(latestAllowedIso).getTime()
  ) {
    return deny(
      `영업 종료 시각 기준으로 ${formatClockKo(latestAllowedIso)}까지만 연장할 수 있습니다.`,
    );
  }

  return {
    allowed: true,
    policyId: policy.id,
    policyType: "HOLD_EXTENSION",
    approvedText: policy.approvedText,
    reason: `매장 정책상 ${rules.maxExtensions}회, 최대 ${rules.maxExtensionMinutes}분까지 연장할 수 있어 ${deltaMinutes}분 연장(${formatClockKo(input.requestedUntil)}까지)이 가능합니다.`,
    limits,
  };
}

export function evaluateCancellation(input: {
  storeId: string;
  hold: HoldView;
  now?: string;
}): PolicyDecision {
  const now = input.now ?? nowIso();
  const policy = getStorePolicy(input.storeId, "CANCELLATION");
  const rules = cancellationRules(policy);

  const limits: Record<string, unknown> = {
    autoApprove: rules.autoApprove,
    requiresHuman: rules.requiresHuman,
    freeUntilPickupTime: rules.freeUntilPickupTime,
    holdStatus: input.hold.status,
    pickupUntil: input.hold.expiresAt,
    minutesLeft: input.hold.minutesLeft,
  };

  const deny = (reason: string): PolicyDecision => ({
    allowed: false,
    policyId: policy?.id ?? null,
    policyType: "CANCELLATION",
    approvedText: policy?.approvedText ?? null,
    reason,
    limits,
  });

  if (!policy) {
    return deny("이 매장에는 예약 취소 정책이 등록되어 있지 않아 점주 확인이 필요합니다.");
  }
  if (!CANCELLABLE_HOLD_STATUSES.some((s) => s === input.hold.status)) {
    return deny(`현재 예약 상태(${input.hold.statusLabel})에서는 취소할 수 없습니다.`);
  }
  if (!rules.autoApprove || rules.requiresHuman) {
    return deny("이 매장은 예약 취소를 점주가 직접 확인한 뒤 처리합니다.");
  }
  if (
    rules.freeUntilPickupTime &&
    new Date(input.hold.expiresAt).getTime() <= new Date(now).getTime()
  ) {
    return deny("픽업 예정 시각이 지나 자동 취소를 적용할 수 없습니다.");
  }

  return {
    allowed: true,
    policyId: policy.id,
    policyType: "CANCELLATION",
    approvedText: policy.approvedText,
    reason: `픽업 예정 시각(${formatClockKo(input.hold.expiresAt)}) 이전이라 매장 정책에 따라 무료로 취소할 수 있습니다.`,
    limits,
  };
}

/** True when this policy type may never be auto-executed by the agent. */
export function requiresHuman(storeId: string, policyType: string): boolean {
  const policy = getStorePolicy(storeId, policyType);
  if (!policy) return true;
  const rules = parseRules(policy);
  if (bool(rules.requiresHuman, false)) return true;
  return !bool(rules.autoApprove, false);
}

export function extensionRules(policy: StorePolicy | null): HoldExtensionRules {
  const raw = parseRules(policy);
  return {
    autoApprove: bool(raw.autoApprove, false),
    requiresHuman: bool(raw.requiresHuman, false),
    maxExtensionMinutes: int(raw.maxExtensionMinutes, 60),
    maxExtensions: int(raw.maxExtensions, 1),
    mustEndBeforeClosing: bool(raw.mustEndBeforeClosing, true),
    closingBufferMinutes: int(raw.closingBufferMinutes, 0),
    requiresStockRecheck: bool(raw.requiresStockRecheck, true),
  };
}

export function cancellationRules(policy: StorePolicy | null): CancellationRules {
  const raw = parseRules(policy);
  return {
    autoApprove: bool(raw.autoApprove, false),
    requiresHuman: bool(raw.requiresHuman, false),
    freeUntilPickupTime: bool(raw.freeUntilPickupTime, true),
  };
}

/**
 * Closing time is anchored on the *requested* day, not on "now": a hold that runs to
 * tomorrow evening must be checked against tomorrow's closing time.
 */
function closingIsoFor(storeId: string, ref: string): string | null {
  const store = db
    .select({ closeTime: stores.closeTime })
    .from(stores)
    .where(eq(stores.id, storeId))
    .get();
  if (!store) return null;
  return seoulTodayAt(store.closeTime, ref);
}

function parseRules(policy: StorePolicy | null): Record<string, unknown> {
  if (!policy) return {};
  try {
    const parsed: unknown = JSON.parse(policy.structuredRules);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function int(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
