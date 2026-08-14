/** ISO-8601 UTC strings everywhere; formatting for humans happens here. */

export function nowIso(): string {
  return new Date().toISOString();
}

export function isoPlusMinutes(minutes: number, from: Date | string = new Date()): string {
  const base = typeof from === "string" ? new Date(from) : from;
  return new Date(base.getTime() + minutes * 60_000).toISOString();
}

export function isoMinusMinutes(minutes: number, from: Date | string = new Date()): string {
  return isoPlusMinutes(-minutes, from);
}

export function minutesBetween(a: string, b: string = nowIso()): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 60_000;
}

export function ageMinutes(observedAt: string, now: string = nowIso()): number {
  return Math.max(0, minutesBetween(observedAt, now));
}

export function isPast(iso: string, now: string = nowIso()): boolean {
  return new Date(iso).getTime() <= new Date(now).getTime();
}

/** "방금", "3분 전", "1시간 20분 전", "2일 전" */
export function formatAgeKo(observedAt: string, now: string = nowIso()): string {
  const mins = Math.floor(ageMinutes(observedAt, now));
  if (mins < 1) return "방금";
  if (mins < 60) return `${mins}분 전`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours < 24) return rem === 0 ? `${hours}시간 전` : `${hours}시간 ${rem}분 전`;
  const days = Math.floor(hours / 24);
  return `${days}일 전`;
}

/** "오후 8시 00분" — used for pickup deadlines. */
export function formatClockKo(iso: string, timeZone = "Asia/Seoul"): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("ko-KR", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(d);
  return parts;
}

export function formatDateTimeKo(iso: string, timeZone = "Asia/Seoul"): string {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(new Date(iso));
}

/** Seoul-local "HH:MM" for store-hours math. */
export function seoulHhMm(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(new Date(iso));
}

export function seoulDateKey(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Seoul",
  }).format(new Date(iso));
}

/** Compare "HH:MM" strings. */
export function hhmmLte(a: string, b: string): boolean {
  return a.localeCompare(b) <= 0;
}

/** Today (Seoul) at HH:MM, as a UTC ISO string. */
export function seoulTodayAt(hhmm: string, ref: string = nowIso()): string {
  const dateKey = seoulDateKey(ref); // YYYY-MM-DD in Seoul
  // Seoul is UTC+9 with no DST.
  return new Date(`${dateKey}T${hhmm}:00.000+09:00`).toISOString();
}

/* ───────────────── the same instant, read in the reader's language ──────────────
 * Seoul is always the clock — only the words around it change. The `*Ko` functions
 * above stay as the Korean default so existing call sites keep working unchanged.
 * ────────────────────────────────────────────────────────────────────────────── */

type TimeLocale = "ko" | "en" | "zh";

const TAG: Record<TimeLocale, string> = { ko: "ko-KR", en: "en-GB", zh: "zh-CN" };

/** "오후 8시 00분" / "20:00" / "20:00" — used for pickup deadlines. */
export function formatClock(locale: TimeLocale, iso: string, timeZone = "Asia/Seoul"): string {
  if (locale === "ko") return formatClockKo(iso, timeZone);
  return new Intl.DateTimeFormat(TAG[locale], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

/** "8. 14. 오후 10:57" / "14 Aug, 22:57" / "8月14日 22:57". */
export function formatStamp(locale: TimeLocale, iso: string, timeZone = "Asia/Seoul"): string {
  if (locale === "ko") return formatDateTimeKo(iso, timeZone);
  return new Intl.DateTimeFormat(TAG[locale], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

/** "3분 전" / "3 min ago" / "3 分钟前". */
export function formatAge(locale: TimeLocale, observedAt: string, now: string = nowIso()): string {
  if (locale === "ko") return formatAgeKo(observedAt, now);
  const mins = Math.floor(ageMinutes(observedAt, now));
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (locale === "zh") {
    if (mins < 1) return "刚刚";
    if (mins < 60) return `${mins} 分钟前`;
    if (hours < 24) return `${hours} 小时前`;
    return `${days} 天前`;
  }
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (hours < 24) return `${hours}h ago`;
  return `${days}d ago`;
}

/** "2시간 12분" / "2h 12m" / "2 小时 12 分" — a countdown, not a clock. */
export function formatDuration(locale: TimeLocale, minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const hours = Math.floor(m / 60);
  const rest = m % 60;
  if (locale === "en") {
    if (hours === 0) return `${rest}m`;
    return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
  }
  if (locale === "zh") {
    if (hours === 0) return `${rest} 分`;
    return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分`;
  }
  if (hours === 0) return `${rest}분`;
  return rest === 0 ? `${hours}시간` : `${hours}시간 ${rest}분`;
}
