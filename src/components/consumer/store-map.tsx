"use client";

import { useMemo, useState } from "react";
import { LineIcon } from "@/components/deco";
import { Badge, cx } from "@/components/ui";
import { placeLabel } from "@/lib/labels";
import type { Locale } from "@/lib/types";

/**
 * A neighbourhood map of the connected shops.
 *
 * Positions are projected from the real latitude/longitude in the database, so the
 * relative geometry — which shop is nearer, which direction it lies in — is true. The
 * streets are drawn schematically rather than traced from a survey: this prototype has
 * no map tiles and no network access, and inventing a street layout that *looks*
 * authoritative would be worse than an honest diagram. The walking rings are computed
 * from the same 4.5 km/h the offer cards quote.
 */

export type MapStore = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  walkingMinutes: number;
  distanceKm: number;
  openTime: string;
  closeTime: string;
  connectorStatus: "HEALTHY" | "DEGRADED" | "NONE";
  liveChecks: number;
};

const COPY: Record<
  Locale,
  {
    title: string;
    subtitle: string;
    origin: string;
    rings: string;
    live: string;
    manual: string;
    walk: (m: number) => string;
    hours: string;
    checks: (n: number) => string;
    schematic: string;
    ringLabel: (m: number) => string;
  }
> = {
  ko: {
    title: "근처 가게",
    subtitle: "성수역 기준 도보 거리. 핀을 누르면 가게 정보를 봅니다.",
    origin: "성수역",
    rings: "도보 거리",
    live: "실시간 확인 가능",
    manual: "실시간 확인 불가",
    walk: (m) => `도보 ${m}분`,
    hours: "영업",
    checks: (n) => `오늘 실시간 확인 ${n}건`,
    schematic:
      "실제 좌표로 배치한 개념도입니다. 도로는 실제 지도를 그대로 옮긴 것이 아닙니다.",
    ringLabel: (m) => `${m}분`,
  },
  en: {
    title: "Shops nearby",
    subtitle: "Walking distance from Seongsu station. Tap a pin for details.",
    origin: "Seongsu stn.",
    rings: "walking time",
    live: "Can be checked live",
    manual: "No live check",
    walk: (m) => `${m} min walk`,
    hours: "Open",
    checks: (n) => `${n} live checks today`,
    schematic:
      "Positions come from real coordinates; the streets are schematic, not a surveyed map.",
    ringLabel: (m) => `${m}m`,
  },
  zh: {
    title: "附近的店",
    subtitle: "以圣水站为基准的步行距离。点击图钉查看详情。",
    origin: "圣水站",
    rings: "步行时间",
    live: "可实时确认",
    manual: "无法实时确认",
    walk: (m) => `步行 ${m} 分钟`,
    hours: "营业",
    checks: (n) => `今日实时确认 ${n} 次`,
    schematic: "位置按真实坐标排布；道路为示意，并非实测地图。",
    ringLabel: (m) => `${m}分`,
  },
};

/** Seongsu station — the origin every distance in the app is measured from. */
const ORIGIN = { latitude: 37.5447, longitude: 127.0557 };

const VIEW = 400;
const CENTER = VIEW / 2;
/** Metres per pixel, chosen so a 20-minute walk still fits inside the frame. */
const METRES_PER_PX = 8.2;

function project(store: { latitude: number; longitude: number }) {
  // Equirectangular around the origin: fine at neighbourhood scale.
  const latMetres = (store.latitude - ORIGIN.latitude) * 111_320;
  const lonMetres =
    (store.longitude - ORIGIN.longitude) * 111_320 * Math.cos((ORIGIN.latitude * Math.PI) / 180);
  return {
    x: CENTER + lonMetres / METRES_PER_PX,
    // Screen y grows downward; north should be up.
    y: CENTER - latMetres / METRES_PER_PX,
  };
}

/** Metres covered in `minutes` of walking at the app's 4.5 km/h. */
function ringRadius(minutes: number): number {
  return ((4.5 * 1000 * minutes) / 60) / METRES_PER_PX;
}

export function StoreMap({
  stores,
  locale = "ko",
  className,
}: {
  stores: MapStore[];
  locale?: Locale;
  className?: string;
}) {
  const t = COPY[locale];
  const [selectedId, setSelectedId] = useState<string | null>(stores[0]?.id ?? null);
  const points = useMemo(() => {
    // Shops sit close together, so their names collide. Place labels top-to-bottom and
    // nudge each one clear of the labels already placed near it.
    const placed: Array<{ x: number; y: number }> = [];
    return stores
      .map((store) => ({ store, ...project(store) }))
      .sort((a, b) => a.y - b.y)
      .map((point) => {
        let labelY = point.y + 18;
        for (let guard = 0; guard < 8; guard += 1) {
          const clash = placed.some(
            (other) => Math.abs(other.y - labelY) < 12 && Math.abs(other.x - point.x) < 74,
          );
          if (!clash) break;
          labelY += 12;
        }
        placed.push({ x: point.x, y: labelY });
        return { ...point, labelY };
      });
  }, [stores]);
  const selected = stores.find((store) => store.id === selectedId) ?? null;

  return (
    <div className={cx("overflow-hidden rounded-[2rem] border border-[var(--color-line)] bg-[var(--color-surface)]", className)}>
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--color-line-soft)] px-5 py-4">
        <div>
          <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--color-magenta-deep)]">
            <LineIcon name="pin" className="h-5 w-5" />
            {t.title}
          </h2>
          <p className="mt-0.5 text-[12px] text-[var(--color-ink-soft)]">{t.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="high">{t.live}</Badge>
          <Badge tone="neutral">{t.manual}</Badge>
        </div>
      </div>

      <div className="grid gap-0 lg:grid-cols-[1.35fr_1fr]">
        <div className="relative bg-[#f4efe6]">
          <svg viewBox={`0 0 ${VIEW} ${VIEW}`} className="h-auto w-full" role="img" aria-label={t.title}>
            <defs>
              <pattern id="map-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M20 0H0V20" fill="none" stroke="rgba(76,21,51,0.05)" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width={VIEW} height={VIEW} fill="url(#map-grid)" />

            {/* the river band along the south, the way local maps orient you */}
            <path
              d={`M0 ${VIEW - 34} Q ${VIEW * 0.35} ${VIEW - 58} ${VIEW} ${VIEW - 26} L${VIEW} ${VIEW} L0 ${VIEW} Z`}
              fill="#cfe3ef"
              opacity="0.75"
            />
            <text x="14" y={VIEW - 10} className="fill-[#6b93a8]" fontSize="9">
              {placeLabel(locale, "한강")}
            </text>

            {/* the park block to the west */}
            <rect x="18" y="120" width="76" height="86" rx="14" fill="#dbe7cd" opacity="0.8" />
            <text x="26" y="166" className="fill-[#7d9159]" fontSize="9">
              {placeLabel(locale, "서울숲")}
            </text>

            {/* schematic arterials */}
            {[
              "M0 214 H400",
              "M212 0 V400",
              "M0 96 Q 180 118 400 92",
              "M96 0 Q 120 200 78 400",
              "M330 0 Q 300 190 340 400",
            ].map((d) => (
              <path key={d} d={d} fill="none" stroke="#ffffff" strokeWidth="9" strokeLinecap="round" />
            ))}
            {["M0 214 H400", "M212 0 V400"].map((d) => (
              <path
                key={`${d}-c`}
                d={d}
                fill="none"
                stroke="rgba(76,21,51,0.10)"
                strokeWidth="1"
                strokeDasharray="6 7"
              />
            ))}

            {/* walking rings */}
            {[5, 10, 15].map((minutes) => (
              <g key={minutes}>
                <circle
                  cx={CENTER}
                  cy={CENTER}
                  r={ringRadius(minutes)}
                  fill="none"
                  stroke="var(--color-magenta)"
                  strokeOpacity="0.22"
                  strokeDasharray="4 6"
                />
                <text
                  x={CENTER + 3}
                  y={CENTER - ringRadius(minutes) - 4}
                  fontSize="9"
                  className="fill-[var(--color-magenta)]"
                  opacity="0.75"
                >
                  {t.ringLabel(minutes)}
                </text>
              </g>
            ))}

            {/* origin */}
            <g>
              <circle cx={CENTER} cy={CENTER} r="7" fill="var(--color-magenta)" opacity="0.18" />
              <circle cx={CENTER} cy={CENTER} r="3.4" fill="var(--color-magenta)" />
              <text
                x={CENTER + 9}
                y={CENTER - 6}
                fontSize="10"
                className="fill-[var(--color-magenta-deep)]"
                fontWeight="700"
              >
                {t.origin}
              </text>
            </g>

            {/* shops */}
            {points.map(({ store, x, y, labelY }) => {
              const isLive = store.connectorStatus === "HEALTHY";
              const active = store.id === selectedId;
              return (
                <g
                  key={store.id}
                  transform={`translate(${x} ${y})`}
                  className="cursor-pointer"
                  onClick={() => setSelectedId(store.id)}
                  role="button"
                  tabIndex={0}
                  aria-label={store.name}
                >
                  {active ? (
                    <circle r="16" fill="var(--color-magenta)" opacity="0.12" />
                  ) : null}
                  {/* teardrop pin */}
                  <path
                    d="M0 2 C -7 -6 -10 -10 -10 -14 A 10 10 0 1 1 10 -14 C 10 -10 7 -6 0 2 Z"
                    fill={isLive ? "var(--color-olive)" : "var(--color-muted)"}
                    stroke={active ? "var(--color-magenta)" : "#ffffff"}
                    strokeWidth={active ? 2 : 1.4}
                  />
                  <circle cy="-14" r="3.6" fill="#ffffff" />
                  <text
                    y={labelY - y}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight={active ? 700 : 500}
                    stroke="#f4efe6"
                    strokeWidth="2.6"
                    paintOrder="stroke"
                    className={
                      active
                        ? "fill-[var(--color-magenta-deep)]"
                        : "fill-[var(--color-ink-soft)]"
                    }
                  >
                    {store.name}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* the list, kept in step with the pins */}
        <div className="border-t border-[var(--color-line-soft)] lg:border-l lg:border-t-0">
          <ul className="max-h-[34rem] divide-y divide-[var(--color-line-soft)] overflow-y-auto">
            {stores.map((store) => {
              const isLive = store.connectorStatus === "HEALTHY";
              const active = store.id === selectedId;
              return (
                <li key={store.id}>
                  <button
                    type="button"
                    data-testid="map-store"
                    data-store-id={store.id}
                    onClick={() => setSelectedId(store.id)}
                    className={cx(
                      "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors",
                      active
                        ? "bg-[color-mix(in_srgb,var(--color-magenta)_7%,transparent)]"
                        : "hover:bg-[var(--color-surface-tint)]",
                    )}
                  >
                    <span
                      className={cx(
                        "mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white",
                        isLive ? "bg-[var(--color-olive)]" : "bg-[var(--color-muted)]",
                      )}
                    >
                      {store.walkingMinutes}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-bold text-[var(--color-ink)]">
                          {store.name}
                        </span>
                        {isLive ? (
                          <span className="relative flex h-1.5 w-1.5 shrink-0">
                            <span className="animate-live absolute inline-flex h-full w-full rounded-full bg-[var(--color-high)]" />
                            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--color-high)]" />
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 block truncate text-[11.5px] text-[var(--color-muted)]">
                        {store.address}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[var(--color-ink-soft)]">
                        <span className="tnum">{t.walk(store.walkingMinutes)}</span>
                        <span className="tnum">
                          {store.openTime}–{store.closeTime}
                        </span>
                        {isLive && store.liveChecks > 0 ? (
                          <span className="tnum text-[var(--color-olive-deep)]">
                            {t.checks(store.liveChecks)}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <p className="border-t border-[var(--color-line-soft)] px-5 py-2.5 text-[10.5px] leading-relaxed text-[var(--color-muted)]">
        {t.schematic}
        {selected ? ` · ${selected.name} ${t.walk(selected.walkingMinutes)}` : ""}
      </p>
    </div>
  );
}
