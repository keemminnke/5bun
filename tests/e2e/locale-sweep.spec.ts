import { expect, test } from "@playwright/test";
import { db } from "@/db";
import {
  customerConversations,
  customerMessages,
  agentActions,
  customerServiceCases,
  holdEvents,
  holds,
  merchantUsers,
  preferenceProfiles,
  storePolicies,
  products,
  purchaseOrderEvents,
  stores,
  suppliers,
} from "@/db/schema";

/**
 * The unit coverage test proves every `t("…")` key has a translation. It cannot see the
 * other half of the problem: a date formatter hard-wired to Korean, a status pill that
 * was never handed the locale, or a sentence the server composed. Those only show up on
 * a rendered page, so this sweeps the real screens.
 *
 * Names are not translated — shops, products, addresses and people keep the spelling on
 * their own sign — so the sweep strips the demo's proper nouns before looking for Hangul.
 */

/**
 * Everything a person wrote or named: shop and product names, addresses, customer names
 * and the customers' own messages. These are read from the database rather than listed
 * by hand, so the sweep keeps telling the truth as the seed data changes.
 */
function untranslatable(): string[] {
  const rows = [
    ...db.select().from(stores).all().flatMap((s) => [s.name, s.address]),
    ...db.select().from(products).all().flatMap((p) => [p.name, p.brand, p.color]),
    ...db.select().from(suppliers).all().map((s) => s.name),
    ...db
      .select()
      .from(customerServiceCases)
      .all()
      .flatMap((c) => [c.customerName, c.summary, c.handoffReason]),
    ...db.select().from(customerMessages).all().map((m) => m.content),
    ...db.select().from(holds).all().map((h) => h.customerName),
    ...db.select().from(merchantUsers).all().map((u) => u.name),
    ...db
      .select()
      .from(customerConversations)
      .all()
      .map((c) => c.customerName),
    ...db.select().from(preferenceProfiles).all().map((p) => p.personName),
    // wording the owner approved: translating it would change what the shop promised
    ...db.select().from(storePolicies).all().map((p) => p.approvedText),
    // Audit records: what was said, by whom, at that moment. A hold's event note and a
    // purchase order's history are written once and never rewritten — restating them in
    // the reader's language later would falsify the record rather than translate a screen.
    ...db.select().from(holdEvents).all().map((e) => e.note),
    ...db.select().from(purchaseOrderEvents).all().map((e) => e.note),
    ...db.select().from(agentActions).all().map((a) => a.summary),
  ];
  return rows
    .filter((value): value is string => typeof value === "string" && /[가-힣]/.test(value))
    // longest first, so "베이직 성수 플래그십" is removed before the bare "성수"
    .sort((a, b) => b.length - a.length);
}

const PAGES = [
  "/",
  "/gift",
  "/reservations",
  "/merchant",
  "/merchant/operations",
  "/merchant/inbox",
  "/merchant/purchase-orders",
  "/merchant/onboarding",
];

for (const locale of ["en", "zh"] as const) {
  test(`${locale} 화면에는 한국어 문장이 남지 않는다`, async ({ page, context }) => {
    await context.addCookies([
      { name: "fivebun_locale", value: locale, url: "http://127.0.0.1:3100" },
    ]);

    const names = untranslatable();
    const leaks: string[] = [];
    for (const path of PAGES) {
      await page.goto(path, { waitUntil: "networkidle" });
      const text = await page.locator("body").innerText();
      const stripped = names.reduce((acc, noun) => acc.split(noun).join(""), text);
      for (const line of stripped.split("\n")) {
        if (/[가-힣]/.test(line)) leaks.push(`${path} → ${line.trim()}`);
      }
    }
    expect(leaks).toEqual([]);
  });
}
