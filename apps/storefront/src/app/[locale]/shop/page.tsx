import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CatalogView } from "@/components/catalog/catalog-view";
import { first } from "@/lib/format";

type Params = Promise<{ locale: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: SP }): Promise<Metadata> {
  const { locale } = await params;
  const q = first((await searchParams).q)?.trim();
  const t = await getTranslations({ locale, namespace: "catalog" });
  // search-result pages are thin/duplicate content: keep them out of the index
  return q ? { title: t("searchTitle", { q }), robots: { index: false } } : { title: t("allProducts") };
}

export default async function ShopPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <CatalogView locale={locale} searchParams={await searchParams} basePath="/shop" />;
}
