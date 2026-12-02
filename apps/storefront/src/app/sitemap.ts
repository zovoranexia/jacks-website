import type { MetadataRoute } from "next";
import { LOCALE_CODES } from "@jackstl/shared";
import { apiGetOr } from "@/lib/server-api";
import type { CategoryNode, Paged, ProductCard } from "@/lib/types";

export const dynamic = "force-dynamic";
const SITE = process.env.NEXT_PUBLIC_STOREFRONT_URL ?? "http://localhost:3000";

const url = (locale: string, path: string) => {
  const prefix = locale === "en" ? "" : `/${locale}`;
  return path === "/" ? `${SITE}${prefix || "/"}` : `${SITE}${prefix}${path}`;
};

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [cats, products] = await Promise.all([
    apiGetOr<CategoryNode[]>("/categories", "en", [], 300),
    apiGetOr<Paged<ProductCard> | null>("/products?pageSize=100", "en", null, 300),
  ]);
  const paths = ["/", "/shop", "/rewards", "/store-locator", ...cats.map((c) => `/c/${c.slug}`), ...(products?.items.map((p) => `/p/${p.slug}`) ?? [])];
  // each URL is listed once per language, every entry pointing at its siblings (hreflang)
  return paths.flatMap((p) =>
    LOCALE_CODES.map((l) => ({
      url: url(l, p),
      changeFrequency: p === "/" ? ("daily" as const) : ("weekly" as const),
      alternates: { languages: Object.fromEntries(LOCALE_CODES.map((x) => [x, url(x, p)])) },
    })),
  );
}
