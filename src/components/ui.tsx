import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* ───────────────────────────────── surfaces ──────────────────────────────── */

export function Card({
  className,
  children,
  as: As = "div",
}: {
  className?: string;
  children: ReactNode;
  as?: "div" | "section" | "article" | "li";
}) {
  return (
    <As
      className={cx(
        "rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)]",
        className,
      )}
    >
      {children}
    </As>
  );
}

export function SectionHeading({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-wrap items-end justify-between gap-3", className)}>
      <div className="min-w-0">
        <h2 className="font-display text-lg font-bold tracking-tight text-[var(--color-magenta-deep)]">
          {title}
        </h2>
        {subtitle ? (
          <p className="mt-1 text-sm text-[var(--color-ink-soft)]">{subtitle}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon = "◇",
  title,
  detail,
  action,
}: {
  icon?: ReactNode;
  title: string;
  detail?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-[var(--color-line)] px-6 py-12 text-center">
      <div className="text-2xl text-[var(--color-muted)]">{icon}</div>
      <p className="text-sm font-semibold text-[var(--color-ink-soft)]">{title}</p>
      {detail ? <p className="max-w-sm text-xs text-[var(--color-muted)]">{detail}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/* ───────────────────────────────── controls ──────────────────────────────── */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
type ButtonSize = "sm" | "md" | "lg";

/** Pill buttons throughout — the reference has no square corners on an action. */
const BUTTON_BASE =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-45";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--color-magenta)] text-white hover:bg-[var(--color-magenta-deep)] shadow-[0_10px_24px_-14px_var(--color-magenta)]",
  secondary:
    "border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-magenta-deep)] hover:border-[var(--color-magenta)] hover:bg-[var(--color-surface-tint)]",
  ghost:
    "text-[var(--color-ink-soft)] hover:text-[var(--color-magenta-deep)] hover:bg-[var(--color-surface-tint)]",
  danger:
    "border border-[color-mix(in_srgb,var(--color-rose)_45%,transparent)] text-[var(--color-rose-deep)] hover:bg-[color-mix(in_srgb,var(--color-rose)_10%,transparent)]",
  success:
    "border border-[color-mix(in_srgb,var(--color-olive)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-olive)_10%,transparent)] text-[var(--color-olive-deep)] hover:bg-[color-mix(in_srgb,var(--color-olive)_18%,transparent)]",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3.5 text-xs",
  md: "h-10 px-5 text-sm",
  lg: "h-12 px-7 text-base",
};

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md") {
  return cx(BUTTON_BASE, BUTTON_VARIANTS[variant], BUTTON_SIZES[size]);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button className={cx(buttonClass(variant, size), className)} {...props} />;
}

export function LinkButton({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <Link className={cx(buttonClass(variant, size), className)} {...props} />;
}

/**
 * The reference's cart button: label on the left, the number that matters on the right.
 * Used wherever an action carries a price or a count.
 */
export function ValueButton({
  label,
  value,
  className,
  variant = "primary",
  ...props
}: ComponentProps<"button"> & { label: ReactNode; value: ReactNode; variant?: ButtonVariant }) {
  return (
    <button
      className={cx(
        buttonClass(variant, "md"),
        "w-full justify-between gap-4 px-5",
        className,
      )}
      {...props}
    >
      <span>{label}</span>
      <span className="tnum font-bold">{value}</span>
    </button>
  );
}

/* ───────────────────────────────── labels ────────────────────────────────── */

type Tone = "neutral" | "pink" | "high" | "medium" | "low" | "info";

const TONES: Record<Tone, string> = {
  neutral: "border-[var(--color-line)] bg-[var(--color-surface-tint)] text-[var(--color-ink-soft)]",
  pink: "border-[color-mix(in_srgb,var(--color-magenta)_35%,transparent)] bg-[color-mix(in_srgb,var(--color-magenta)_9%,transparent)] text-[var(--color-magenta-deep)]",
  high: "border-[color-mix(in_srgb,var(--color-olive)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-olive)_10%,transparent)] text-[var(--color-olive-deep)]",
  medium:
    "border-[color-mix(in_srgb,var(--color-amber)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-amber)_10%,transparent)] text-[var(--color-amber-deep)]",
  low: "border-[color-mix(in_srgb,var(--color-rose)_40%,transparent)] bg-[color-mix(in_srgb,var(--color-rose)_10%,transparent)] text-[var(--color-rose-deep)]",
  info: "border-[color-mix(in_srgb,var(--color-magenta)_25%,transparent)] bg-[var(--color-surface-tint)] text-[var(--color-ink-soft)]",
};

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-5",
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full border border-[var(--color-line-soft)] bg-[var(--color-surface-tint)] px-2.5 py-0.5 text-[11px] text-[var(--color-ink-soft)]",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "neutral",
  href,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  href?: string;
}) {
  const body = (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-muted)]">
        {label}
      </p>
      <p
        className={cx(
          "tnum font-display mt-1 text-2xl font-bold",
          tone === "pink" && "text-[var(--color-magenta)]",
          tone === "high" && "text-[var(--color-high)]",
          tone === "medium" && "text-[var(--color-medium)]",
          tone === "low" && "text-[var(--color-low)]",
          tone === "neutral" && "text-[var(--color-ink)]",
          tone === "info" && "text-[var(--color-magenta-deep)]",
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[11px] text-[var(--color-muted)]">{hint}</p> : null}
    </>
  );
  const className =
    "block rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-3 transition-colors";
  return href ? (
    <Link href={href} className={cx(className, "hover:border-[var(--color-magenta)]")}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

/** Fine print that keeps the prototype honest about mock data. */
export function MockNote({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] leading-relaxed text-[var(--color-muted)]">
      <span className="mr-1.5 rounded-full border border-[var(--color-line-soft)] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide">
        mock
      </span>
      {children}
    </p>
  );
}

/** Thin rule with a dot at each end — the reference's accordion separator. */
export function KeyValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="shrink-0 text-xs text-[var(--color-muted)]">{label}</dt>
      <dd className="min-w-0 text-right text-sm text-[var(--color-ink-soft)]">{children}</dd>
    </div>
  );
}

export function formatKrw(value: number): string {
  return `${value.toLocaleString("ko-KR")}원`;
}
