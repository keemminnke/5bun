import type { ReactNode } from "react";
import { cx } from "@/components/ui";

/**
 * The ornament kit: thin line work that frames the consumer screens.
 *
 * Everything here is stroke-only and inherits `currentColor`, so a section can
 * re-tint its whole decoration by setting one text colour.
 */

/* ─────────────────────────────── corner frame ───────────────────────────── */

function CornerBracket({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={cx("h-7 w-7", className)} aria-hidden="true">
      <path d="M1 27V9a8 8 0 0 1 8-8h18" stroke="currentColor" strokeWidth="1" />
      <path d="M6 27V13a7 7 0 0 1 7-7h14" stroke="currentColor" strokeWidth="1" opacity="0.55" />
      <circle cx="10.5" cy="10.5" r="1.6" fill="currentColor" opacity="0.7" />
    </svg>
  );
}

/** Inset hairline border with the reference's bracketed corners. */
export function DecoFrame({
  children,
  className,
  tone = "magenta",
}: {
  children: ReactNode;
  className?: string;
  tone?: "magenta" | "olive" | "amber";
}) {
  const color =
    tone === "olive"
      ? "text-[var(--color-olive)]"
      : tone === "amber"
        ? "text-[var(--color-amber)]"
        : "text-[var(--color-magenta)]";
  return (
    <div className={cx("relative", className)}>
      <div
        aria-hidden="true"
        className={cx("pointer-events-none absolute inset-0 z-0 opacity-45", color)}
      >
        <div className="absolute inset-x-3 inset-y-3 border border-current opacity-40 sm:inset-x-5 sm:inset-y-5" />
        <CornerBracket className="absolute left-1.5 top-1.5 sm:left-3 sm:top-3" />
        <CornerBracket className="absolute right-1.5 top-1.5 -scale-x-100 sm:right-3 sm:top-3" />
        <CornerBracket className="absolute bottom-1.5 left-1.5 -scale-y-100 sm:bottom-3 sm:left-3" />
        <CornerBracket className="absolute bottom-1.5 right-1.5 -scale-100 sm:bottom-3 sm:right-3" />
      </div>
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/* ─────────────────────────────── dividers ──────────────────────────────── */

/** A hairline with a badge sitting on it, like the reference's flavour divider. */
export function NodeDivider({
  children,
  className,
  tone = "magenta",
}: {
  children?: ReactNode;
  className?: string;
  tone?: "magenta" | "olive";
}) {
  const color = tone === "olive" ? "var(--color-olive)" : "var(--color-magenta)";
  return (
    <div className={cx("flex items-center gap-3", className)} aria-hidden={!children}>
      <span className="h-px flex-1" style={{ background: `color-mix(in srgb, ${color} 30%, transparent)` }} />
      {children ? (
        <span
          className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold tracking-wide"
          style={{
            borderColor: `color-mix(in srgb, ${color} 35%, transparent)`,
            color,
            background: `color-mix(in srgb, ${color} 7%, transparent)`,
          }}
        >
          {children}
        </span>
      ) : (
        <span
          className="h-2 w-2 rotate-45"
          style={{ background: `color-mix(in srgb, ${color} 45%, transparent)` }}
        />
      )}
      <span className="h-px flex-1" style={{ background: `color-mix(in srgb, ${color} 30%, transparent)` }} />
    </div>
  );
}

/** Arrow-ended band — the reference uses it to hold a row of choices. */
export function Ribbon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx("relative flex items-stretch text-[var(--color-magenta)]", className)}>
      <Chevrons side="left" />
      <div className="flex flex-1 items-center justify-center gap-2 border-y border-current/30 px-3 py-2">
        {children}
      </div>
      <Chevrons side="right" />
    </div>
  );
}

function Chevrons({ side }: { side: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 34 40"
      className={cx("h-auto w-6 shrink-0", side === "right" && "-scale-x-100")}
      fill="none"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <path d="M34 0H10L0 20l10 20h24" stroke="currentColor" strokeWidth="1" opacity="0.4" />
      <path d="M30 6H16L8 20l8 14h14" stroke="currentColor" strokeWidth="1" opacity="0.28" />
      <path d="M26 12h-8l-5 8 5 8h8" stroke="currentColor" strokeWidth="1" opacity="0.2" />
    </svg>
  );
}

/* ──────────────────────────────── line icons ───────────────────────────── */

export type IconName =
  | "user"
  | "bag"
  | "pin"
  | "clock"
  | "shop"
  | "gift"
  | "chat"
  | "spark"
  | "check"
  | "arrow"
  | "search"
  | "shield";

const PATHS: Record<IconName, ReactNode> = {
  user: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.5 20.5c1.2-4 4-6 7.5-6s6.3 2 7.5 6" />
    </>
  ),
  bag: (
    <>
      <path d="M5 8h14l-1.2 11.5a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3L5 8Z" />
      <path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21c4-4.6 6-7.8 6-10.4A6 6 0 0 0 6 10.6C6 13.2 8 16.4 12 21Z" />
      <circle cx="12" cy="10.4" r="2.2" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  shop: (
    <>
      <path d="M4 9.5 5.5 5h13L20 9.5" />
      <path d="M4 9.5a2.4 2.4 0 0 0 4 1.6 2.4 2.4 0 0 0 4 0 2.4 2.4 0 0 0 4 0 2.4 2.4 0 0 0 4-1.6" />
      <path d="M5.8 12v7.5h12.4V12" />
    </>
  ),
  gift: (
    <>
      <path d="M4 10.5h16V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9.5Z" />
      <path d="M3 7.5h18v3H3z" />
      <path d="M12 7.5V21" />
      <path d="M12 7.5S10.5 3 8 3.8 8.7 7.5 12 7.5Zm0 0S13.5 3 16 3.8 15.3 7.5 12 7.5Z" />
    </>
  ),
  chat: (
    <>
      <path d="M20 12.5c0 3.7-3.6 6.7-8 6.7-.9 0-1.8-.1-2.6-.4L4 20.5l1.4-3.4A6.4 6.4 0 0 1 4 12.5c0-3.7 3.6-6.7 8-6.7s8 3 8 6.7Z" />
    </>
  ),
  spark: (
    <>
      <path d="M12 3.5 13.7 9l5.8 1.7-5.8 1.7L12 18l-1.7-5.6L4.5 10.7 10.3 9 12 3.5Z" />
    </>
  ),
  check: <path d="M5 12.8 9.6 17.4 19 8" />,
  arrow: (
    <>
      <path d="M4 12h15" />
      <path d="m13.5 6.5 5.5 5.5-5.5 5.5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.5 19 6v6c0 4-3 7.2-7 8.5-4-1.3-7-4.5-7-8.5V6l7-2.5Z" />
      <path d="m9 12 2.2 2.2L15.2 10" />
    </>
  ),
};

export function LineIcon({
  name,
  className,
  strokeWidth = 1.3,
}: {
  name: IconName;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cx("h-5 w-5", className)}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

/** The 5BUN mark: a rounded arrow rising through a ring, echoing the reference's sigil. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 44" fill="none" className={cx("h-9 w-8", className)} aria-hidden="true">
      <circle cx="20" cy="15" r="10.5" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M20 41V5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="m13.5 12 6.5-7 6.5 7" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path
        d="M9.5 22a10.5 10.5 0 0 0 21 0"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Small emoji-scale glyphs — the only fully saturated marks on the page. */
export function StepDot({ n, tone = "magenta" }: { n: number; tone?: "magenta" | "olive" | "amber" }) {
  const color =
    tone === "olive"
      ? "var(--color-olive)"
      : tone === "amber"
        ? "var(--color-amber)"
        : "var(--color-magenta)";
  return (
    <span
      className="tnum inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[12px] font-bold"
      style={{
        borderColor: `color-mix(in srgb, ${color} 40%, transparent)`,
        color,
        background: `color-mix(in srgb, ${color} 8%, transparent)`,
      }}
    >
      {n}
    </span>
  );
}
