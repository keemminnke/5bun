import type { HoldStatus, PurchaseOrderStatus } from "@/db/schema";
import { Badge } from "@/components/ui";
import { statusDict } from "@/lib/i18n-merchant";
import type { Locale } from "@/lib/types";

type Tone = "neutral" | "pink" | "high" | "medium" | "low" | "info";

export const HOLD_STATUS_LABELS: Record<HoldStatus, string> = {
  REQUESTED: "요청됨",
  PENDING_MERCHANT: "점주 확인 대기",
  CONFIRMED: "예약 확정",
  READY: "준비 완료",
  PICKED_UP: "픽업 완료",
  REJECTED: "거절됨",
  CANCELLED: "취소됨",
  EXPIRED: "만료됨",
};

const HOLD_STATUS_TONES: Record<HoldStatus, Tone> = {
  REQUESTED: "neutral",
  PENDING_MERCHANT: "medium",
  CONFIRMED: "pink",
  READY: "info",
  PICKED_UP: "high",
  REJECTED: "low",
  CANCELLED: "neutral",
  EXPIRED: "neutral",
};

export function HoldStatusPill({
  status,
  locale = "ko",
}: {
  status: HoldStatus;
  locale?: Locale;
}) {
  return (
    <Badge tone={HOLD_STATUS_TONES[status]}>
      {statusDict(locale).hold[status]}
      <span className="font-mono text-[9px] uppercase opacity-50">{status}</span>
    </Badge>
  );
}

export const PO_STATUS_LABELS: Record<PurchaseOrderStatus, string> = {
  DRAFT: "발주 초안",
  APPROVED: "승인됨",
  SENT: "발송됨",
  RECEIVED: "입고 완료",
  CANCELLED: "취소됨",
};

const PO_STATUS_TONES: Record<PurchaseOrderStatus, Tone> = {
  DRAFT: "medium",
  APPROVED: "info",
  SENT: "pink",
  RECEIVED: "high",
  CANCELLED: "neutral",
};

export function PoStatusPill({
  status,
  locale = "ko",
}: {
  status: PurchaseOrderStatus;
  locale?: Locale;
}) {
  return (
    <Badge tone={PO_STATUS_TONES[status]}>
      {statusDict(locale).po[status]}
      <span className="font-mono text-[9px] uppercase opacity-50">{status}</span>
    </Badge>
  );
}

export const CASE_STATUS_LABELS: Record<string, string> = {
  OPEN: "처리 중",
  AUTO_RESOLVED: "AI 자동 처리",
  NEEDS_HUMAN: "점주 확인 필요",
  RESOLVED_BY_HUMAN: "점주 처리 완료",
};

const CASE_STATUS_TONES: Record<string, Tone> = {
  OPEN: "neutral",
  AUTO_RESOLVED: "high",
  NEEDS_HUMAN: "low",
  RESOLVED_BY_HUMAN: "info",
};

export function CaseStatusPill({ status, locale = "ko" }: { status: string; locale?: Locale }) {
  return (
    <Badge tone={CASE_STATUS_TONES[status] ?? "neutral"}>
      {statusDict(locale).case[status] ?? status}
    </Badge>
  );
}

/** Prefer `statusDict(locale).category`; this stays for Korean-only call sites. */
export const CASE_CATEGORY_LABELS: Record<string, string> = {
  PRE_PURCHASE: "구매 전 문의",
  HOLD_STATUS: "예약 상태",
  PICKUP: "픽업 안내",
  EXTENSION: "예약 연장",
  CANCELLATION: "예약 취소",
  REFUND: "환불",
  COMPLAINT: "불만·분쟁",
  POLICY: "정책 문의",
  OTHER: "기타",
};

const PRIORITY_TONES: Record<string, Tone> = {
  LOW: "neutral",
  NORMAL: "neutral",
  HIGH: "medium",
  URGENT: "low",
};

export const PRIORITY_LABELS: Record<string, string> = {
  LOW: "낮음",
  NORMAL: "보통",
  HIGH: "높음",
  URGENT: "긴급",
};

export function PriorityPill({ priority, locale = "ko" }: { priority: string; locale?: Locale }) {
  return (
    <Badge tone={PRIORITY_TONES[priority] ?? "neutral"}>
      {statusDict(locale).priority[priority] ?? priority}
    </Badge>
  );
}

const RISK_TONES: Record<string, Tone> = {
  CRITICAL: "low",
  HIGH: "low",
  MEDIUM: "medium",
  LOW: "neutral",
};

export const RISK_LABELS: Record<string, string> = {
  CRITICAL: "품절",
  HIGH: "품절 임박",
  MEDIUM: "재고 주의",
  LOW: "안정",
};

export function RiskPill({ level, locale = "ko" }: { level: string; locale?: Locale }) {
  return <Badge tone={RISK_TONES[level] ?? "neutral"}>{statusDict(locale).risk[level] ?? level}</Badge>;
}

/** Marks anything the prototype only pretends to do (supplier email, receiving). */
export function SimulatedTag() {
  return (
    <Badge tone="info" className="uppercase">
      <span className="font-mono text-[9px]">simulated</span>
    </Badge>
  );
}
