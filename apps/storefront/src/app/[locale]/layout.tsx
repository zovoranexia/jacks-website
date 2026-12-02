import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Khmer, Noto_Sans_Lao, Noto_Sans_Myanmar, Noto_Sans_Thai, Poppins } from "next/font/google";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { LOCALE_CODES } from "@jackstl/shared";
import { routing } from "@/i18n/routing";
import { apiGetOr, getCategories, getConfig, getHome } from "@/lib/server-api";
import type { AppConfig, CategoryNode, HomeContent } from "@/lib/types";
import { Providers } from "@/components/providers";
import { AnnouncementBar } from "@/components/layout/announcement-bar";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { CartDrawer } from "@/components/cart/cart-drawer";
import { BackToTop } from "@/components/layout/back-to-top";
import "../globals.css";

// Latin faces are preloaded; the four Noto families are subsetted by unicode-range, so a visitor only
// downloads the script(s) that actually appear on the page (all are in the same font stack).
const inter = Inter({ subsets: ["latin", "latin-ext", "vietnamese"], variable: "--font-inter", display: "swap" });
const poppins = Poppins({ subsets: ["latin", "latin-ext"], weight: ["500", "600", "700", "800"], variable: "--font-poppins", display: "swap" });
const thai = Noto_Sans_Thai({ subsets: ["thai"], variable: "--font-noto-thai", display: "swap", preload: false });
const myanmar = Noto_Sans_Myanmar({ subsets: ["myanmar"], weight: ["400", "500", "600", "700"], variable: "--font-noto-myanmar", display: "swap", preload: false });
const khmer = Noto_Sans_Khmer({ subsets: ["khmer"], variable: "--font-noto-khmer", display: "swap", preload: false });
const lao = Noto_Sans_Lao({ subsets: ["lao"], variable: "--font-noto-lao", display: "swap", preload: false });

// Pages read live catalogue data; never prerender at build time (the API may not be up then).
export const dynamic = "force-dynamic";

const SITE = process.env.NEXT_PUBLIC_STOREFRONT_URL ?? "http://localhost:3000";

export const viewport: Viewport = { themeColor: "#9AC92B", width: "device-width", initialScale: 1 };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  const languages = Object.fromEntries(LOCALE_CODES.map((l) => [l, l === routing.defaultLocale ? SITE : `${SITE}/${l}`]));
  return {
    metadataBase: new URL(SITE),
    title: { default: t("title"), template: t("titleTemplate") },
    description: t("description"),
    alternates: { languages: { ...languages, "x-default": SITE } },
    openGraph: { type: "website", siteName: "Jack's of Timor-Leste", title: t("title"), description: t("description"), locale, images: [{ url: "/logo.png", width: 300, height: 300 }] },
    icons: { icon: "/logo.png", apple: "/logo.png" },
  };
}

export default async function LocaleLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [messages, config, categories, home] = await Promise.all([
    getMessages(),
    apiGetOr<AppConfig | null>("/config", locale, null, 60),
    apiGetOr<CategoryNode[]>("/categories", locale, [], 60),
    apiGetOr<HomeContent | null>("/cms/home", locale, null, 30),
  ]);
  // Language list: from the API (admin can disable languages) with the built-in list as a safety net.
  const languages = config?.languages ?? LOCALE_CODES.map((code) => ({ code, englishName: code, nativeName: code, fontFamily: null }));
  const t = await getTranslations({ locale, namespace: "a11y" });

  return (
    <html lang={locale} className={`${inter.variable} ${poppins.variable} ${thai.variable} ${myanmar.variable} ${khmer.variable} ${lao.variable}`}>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Providers>
            <a href="#content" className="sr-only z-[200] rounded bg-ink px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
              {t("skipToContent")}
            </a>
            <AnnouncementBar text={home?.announcements?.[0]?.text} languages={languages} />
            <Header categories={categories} />
            <main id="content" className="min-h-[60vh]">
              {children}
            </main>
            <Footer categories={categories} store={config?.pickupStore ?? null} />
            <CartDrawer />
            <BackToTop />
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
