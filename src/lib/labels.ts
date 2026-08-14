import type { Locale } from "@/lib/types";

/**
 * Names the catalogue stores in Korean, rendered in the reader's language.
 *
 * Colours and neighbourhoods are keys elsewhere in the system — the catalogue is keyed
 * on the Korean colour spelling and `@/lib/geo` on the Korean place name — so they are
 * never translated at the data layer, only here at the moment of display. Anything
 * unmapped falls through as the Korean, which is at least the word written on the
 * shop's own sign.
 *
 * This module deliberately has no dependencies beyond the `Locale` type: it is imported
 * by client components, and must not drag the agent or database layers into the browser
 * bundle behind it.
 */

const COLOR_LABELS: Record<Locale, Record<string, string>> = {
  ko: {},
  en: {
    화이트: "White",
    아이보리: "Ivory",
    크림: "Cream",
    블랙: "Black",
    네이비: "Navy",
    그레이: "Grey",
    베이지: "Beige",
    라이트블루: "Light blue",
    인디고: "Indigo",
    브라운: "Brown",
  },
  zh: {
    화이트: "白色",
    아이보리: "象牙白",
    크림: "奶油色",
    블랙: "黑色",
    네이비: "藏青",
    그레이: "灰色",
    베이지: "米色",
    라이트블루: "浅蓝",
    인디고: "靛蓝",
    브라운: "棕色",
  },
};

const PLACE_LABELS: Record<Locale, Record<string, string>> = {
  ko: {},
  en: {
    성수: "Seongsu",
    성수역: "Seongsu Station",
    서울숲: "Seoul Forest",
    뚝섬: "Ttukseom",
    건대: "Konkuk Univ.",
    왕십리: "Wangsimni",
    강남: "Gangnam",
    한강: "Han River",
  },
  zh: {
    성수: "圣水",
    성수역: "圣水站",
    서울숲: "首尔林",
    뚝섬: "纛岛",
    건대: "建国大学",
    왕십리: "往十里",
    강남: "江南",
    한강: "汉江",
  },
};

export function colorLabel(locale: Locale, color: string): string {
  return COLOR_LABELS[locale][color] ?? color;
}

export function placeLabel(locale: Locale, place: string): string {
  return PLACE_LABELS[locale][place] ?? place;
}
