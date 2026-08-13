import type { Metadata, Viewport } from "next";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { getLocale } from "@/lib/locale";

export const metadata: Metadata = {
  title: "5BUN — 오분 거리의 실시간 재고",
  description:
    "자연어로 찾고, 재고 확률을 확인하고, 상점 에이전트와 예약까지. 5BUN 프로토타입.",
};

export const viewport: Viewport = {
  themeColor: "#fdf4ea",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();

  return (
    <html lang={locale}>
      <body className="min-h-screen bg-[var(--color-cream)] text-[var(--color-ink)] antialiased">
        <SiteHeader locale={locale} />
        <main>{children}</main>
      </body>
    </html>
  );
}
