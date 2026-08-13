import { cookies } from "next/headers";
import { LOCALE_COOKIE, normaliseLocale } from "@/lib/i18n";
import type { Locale } from "@/lib/types";

/** The shopper's chosen UI language. Korean until they pick otherwise. */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  return normaliseLocale(store.get(LOCALE_COOKIE)?.value);
}
