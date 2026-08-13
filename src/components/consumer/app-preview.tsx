"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { LineIcon } from "@/components/deco";
import { cx } from "@/components/ui";
import type { Locale } from "@/lib/types";

/**
 * The app, running — not a picture of it.
 *
 * The frame holds a same-origin iframe of the real site at a phone viewport, so every
 * screen inside is the live product: search really searches, a hold really reserves,
 * and navigation stays inside the phone. A screenshot would drift from the code the
 * first time either changed; this cannot.
 *
 * On a phone there is no point framing a phone — the visitor is already holding one, so
 * they get a link into the app itself.
 */

/** Height of the handset status strip that carries the notch, above the live viewport. */
const STATUS_BAR = 22;

const DEVICES = [
  { id: "iphone", label: "iPhone 14", width: 390, height: 844 },
  { id: "compact", label: "Compact", width: 360, height: 780 },
  { id: "tall", label: "Pro Max", width: 430, height: 900 },
] as const;

const COPY: Record<
  Locale,
  {
    liveNow: string;
    device: string;
    reload: string;
    newTab: string;
    onPhone: string;
    onPhoneBody: string;
    openApp: string;
    caption: string;
  }
> = {
  ko: {
    liveNow: "실제 동작 중",
    device: "화면 크기",
    reload: "새로고침",
    newTab: "새 탭에서 열기",
    onPhone: "이미 앱 화면입니다",
    onPhoneBody: "휴대폰에서는 아래 화면이 곧 앱입니다. 그대로 사용해 보세요.",
    openApp: "앱 열기",
    caption:
      "목업이 아니라 같은 서버에서 돌아가는 실제 화면입니다. 안에서 검색·예약이 그대로 동작합니다.",
  },
  en: {
    liveNow: "Running live",
    device: "Screen size",
    reload: "Reload",
    newTab: "Open in a new tab",
    onPhone: "You're already in the app",
    onPhoneBody: "On a phone this is the app. Go ahead and use it.",
    openApp: "Open the app",
    caption:
      "Not a mockup — the real screens from the same server. Search and reservations work inside the frame.",
  },
  zh: {
    liveNow: "实时运行中",
    device: "屏幕尺寸",
    reload: "刷新",
    newTab: "在新标签页打开",
    onPhone: "这已经是应用界面",
    onPhoneBody: "在手机上，下面就是应用本身，可以直接使用。",
    openApp: "打开应用",
    caption: "这不是效果图，而是同一服务器上的真实界面。搜索与预留都可在框内直接使用。",
  },
};

export function AppPreview({ locale = "ko" }: { locale?: Locale }) {
  const t = COPY[locale];
  const [device, setDevice] = useState<(typeof DEVICES)[number]>(DEVICES[0]);
  const [nonce, setNonce] = useState(0);
  const frameRef = useRef<HTMLIFrameElement>(null);

  return (
    <div>
      {/* phone-sized visitors get the app itself, not a phone inside a phone */}
      <div className="rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 text-center sm:hidden">
        <LineIcon name="check" className="mx-auto h-6 w-6 text-[var(--color-high)]" />
        <p className="font-display mt-2 text-[15px] font-bold text-[var(--color-magenta-deep)]">
          {t.onPhone}
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--color-ink-soft)]">
          {t.onPhoneBody}
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--color-magenta)] px-5 py-2.5 text-[13px] font-semibold text-white"
        >
          {t.openApp}
          <LineIcon name="arrow" className="h-4 w-4" />
        </Link>
      </div>

      <div className="hidden sm:block">
        <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--color-olive)_45%,transparent)] bg-[color-mix(in_srgb,var(--color-olive)_10%,transparent)] px-3 py-1 text-[11px] font-bold text-[var(--color-olive-deep)]">
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-live absolute inline-flex h-full w-full rounded-full bg-[var(--color-high)]" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--color-high)]" />
            </span>
            {t.liveNow}
          </span>

          <div className="flex items-center rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5">
            {DEVICES.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setDevice(option)}
                aria-pressed={option.id === device.id}
                className={cx(
                  "rounded-full px-3 py-1 text-[11px] font-semibold transition-colors",
                  option.id === device.id
                    ? "bg-[var(--color-magenta)] text-white"
                    : "text-[var(--color-muted)] hover:text-[var(--color-magenta-deep)]",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setNonce((n) => n + 1)}
            className="rounded-full border border-[var(--color-line)] px-3 py-1 text-[11px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:border-[var(--color-magenta)]"
          >
            {t.reload}
          </button>
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="rounded-full border border-[var(--color-line)] px-3 py-1 text-[11px] font-semibold text-[var(--color-ink-soft)] transition-colors hover:border-[var(--color-magenta)]"
          >
            {t.newTab}
          </a>
        </div>

        <div className="flex justify-center">
          <div
            className="device-frame"
            style={{ width: device.width + 20, height: device.height + STATUS_BAR + 20 }}
          >
            {/* A real status bar, not an overlay: the notch sits in its own strip so it
                never covers the app's own header the way an absolute badge would. */}
            <div
              className="relative flex items-center justify-end gap-1 bg-[var(--color-magenta-deep)] px-4"
              style={{ height: STATUS_BAR }}
            >
              <span className="absolute left-1/2 top-0 h-full w-24 -translate-x-1/2 rounded-b-xl bg-[var(--color-magenta-deep)]" />
              <span className="h-1 w-1 rounded-full bg-white/45" />
              <span className="h-1 w-1 rounded-full bg-white/45" />
              <span className="h-1.5 w-3 rounded-[2px] border border-white/45" />
            </div>
            <iframe
              key={`${device.id}-${nonce}`}
              ref={frameRef}
              src="/"
              title="5BUN"
              data-testid="app-frame"
              className="block border-0 bg-[var(--color-cream)]"
              style={{ width: device.width, height: device.height }}
            />
          </div>
        </div>

        <p className="mx-auto mt-4 max-w-md text-center text-[11.5px] leading-relaxed text-[var(--color-muted)]">
          {t.caption}
        </p>
      </div>
    </div>
  );
}
