/**
 * Capture every key screen, desktop and mobile.
 *
 *   npm run dev            # in another terminal
 *   npx tsx scripts/screenshots.ts [baseUrl]
 *
 * Writes to ./screenshots. Handy for the pitch deck and for eyeballing a change.
 */
import fs from "node:fs";
import path from "node:path";
import { chromium, type Page } from "@playwright/test";

const BASE = process.argv[2] ?? "http://127.0.0.1:3000";
const OUT = path.join(process.cwd(), "screenshots");

const ROUTES: Array<{ name: string; path: string; prepare?: (page: Page) => Promise<void> }> = [
  {
    name: "01-consumer-search",
    path: "/",
    prepare: async (page) => {
      const example = page.getByTestId("example-prompt-0");
      if (await example.count()) {
        // Clicking an example prompt fills *and* submits — don't press send again.
        await example.click();
        await page.getByTestId("offer-card").first().waitFor({ timeout: 30_000 });
        await page.waitForLoadState("networkidle");
        await page.waitForTimeout(800);
      }
    },
  },
  { name: "02-merchant-dashboard", path: "/merchant" },
  { name: "03-merchant-operations", path: "/merchant/operations" },
  { name: "04-merchant-inbox", path: "/merchant/inbox" },
  { name: "05-merchant-purchase-orders", path: "/merchant/purchase-orders" },
  { name: "06-merchant-onboarding", path: "/merchant/onboarding" },
];

/**
 * Walks search → hold → reservation → chat → case detail and shoots the screens that
 * only exist after the flow has run. Mutates the database, so reseed afterwards.
 */
async function captureFlow(browser: Awaited<ReturnType<typeof chromium.launch>>) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();

  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  await page.getByTestId("example-prompt-0").click();
  await page.getByTestId("offer-card").first().waitFor({ timeout: 30_000 });
  await page.getByTestId("hold-button").first().click();
  await page.getByTestId("hold-protocol").waitFor({ timeout: 30_000 });
  await page.screenshot({ path: path.join(OUT, "07-hold-protocol.desktop.png"), fullPage: true });
  console.log("✔ screenshots/07-hold-protocol.desktop.png");

  await page.waitForURL(/\/reservation\//, { timeout: 30_000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, "08-reservation.desktop.png"), fullPage: true });
  console.log("✔ screenshots/08-reservation.desktop.png");

  await page.getByTestId("cs-quick-0").click();
  await page.getByTestId("cs-send").click();
  await page.getByTestId("cs-reply").last().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, "09-customer-chat.desktop.png"), fullPage: true });
  console.log("✔ screenshots/09-customer-chat.desktop.png");

  await page.goto(`${BASE}/merchant/inbox`, { waitUntil: "networkidle" });
  await page.getByTestId("case-row").first().click();
  await page.waitForURL(/\/merchant\/customers\//, { timeout: 30_000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, "10-case-detail.desktop.png"), fullPage: true });
  console.log("✔ screenshots/10-case-detail.desktop.png");

  await context.close();
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();

  for (const [label, viewport] of [
    ["desktop", { width: 1280, height: 900 }],
    ["mobile", { width: 393, height: 852 }],
  ] as const) {
    const context = await browser.newContext({
      viewport,
      locale: "ko-KR",
      timezoneId: "Asia/Seoul",
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
    });
    const page = await context.newPage();

    for (const route of ROUTES) {
      try {
        await page.goto(`${BASE}${route.path}`, { waitUntil: "networkidle", timeout: 30_000 });
        await route.prepare?.(page);
        const file = path.join(OUT, `${route.name}.${label}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log("✔", path.relative(process.cwd(), file));
      } catch (error) {
        console.log("✘", route.path, error instanceof Error ? error.message.split("\n")[0] : error);
      }
    }
    await context.close();
  }

  if (process.argv.includes("--flow")) {
    await captureFlow(browser);
    console.log("\n※ 흐름 캡처는 데이터를 변경합니다. 촬영 전에 `npm run db:seed`를 실행하세요.");
  }

  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
