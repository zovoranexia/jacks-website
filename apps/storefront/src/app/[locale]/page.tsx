import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { apiGetOr } from "@/lib/server-api";
import type { CategoryNode, HomeContent, Paged, ProductCard as Card } from "@/lib/types";
import { CategoryGrid } from "@/components/home/category-grid";
import { Hero, type HeroSlide } from "@/components/home/hero";
import { RewardsPromo } from "@/components/home/rewards-promo";
import { TrustStrip } from "@/components/home/trust-strip";
import { ProductCard } from "@/components/catalog/product-card";
import { buttonClass } from "@/components/ui";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");

  const [home, categories, newest, featured] = await Promise.all([
    apiGetOr<HomeContent | null>("/cms/home", locale, null),
    apiGetOr<CategoryNode[]>("/categories", locale, [], 60),
    apiGetOr<Paged<Card> | null>("/products?sort=newest&pageSize=8", locale, null),
    apiGetOr<Paged<Card> | null>("/products?sort=featured&featured=true&pageSize=4", locale, null),
  ]);

  // Hero: CMS banners when present, otherwise the translated built-in slides.
  const fallbackArt = ["/hero/hero-1.webp", "/hero/hero-2.webp", "/hero/hero-3.webp"];
  const builtIn = (t.raw("hero.slides") as { headline: string; subtitle: string }[]).map<HeroSlide>((s, i) => ({
    id: `builtin-${i}`, headline: s.headline, subtitle: s.subtitle, imageUrl: fallbackArt[i % 3]!, imageAlt: null,
    primary: { label: t("hero.shopNow"), url: "/shop" }, secondary: { label: t("hero.explore"), url: "/shop?sort=featured" },
  }));
  const slides: HeroSlide[] = home?.heroBanners.length
    ? home.heroBanners.map((b) => ({ id: b.id, headline: b.headline, subtitle: b.subtitle, imageUrl: b.imageUrl, imageAlt: b.imageAlt, primary: b.primaryCta, secondary: b.secondaryCta }))
    : builtIn;

  const cards = home?.featuredCategories.length ? home.featuredCategories : categories.slice(0, 4).map((c) => ({ id: c.id, slug: c.slug, name: c.name, imageUrl: c.imageUrl }));

  return (
    <>
      <Hero slides={slides} />

      <div className="container mt-10 grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
        <CategoryGrid categories={cards} />
        <RewardsPromo />
      </div>

      {newest && newest.items.length > 0 && (
        <section className="container mt-14" aria-labelledby="new-arrivals">
          <div className="flex items-end justify-between gap-4">
            <h2 id="new-arrivals" className="section-title">{t("newArrivals")}</h2>
            <Link href="/shop" className="text-sm font-semibold text-brand-ink hover:underline">{t("shopAll")} →</Link>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4">
            {newest.items.map((p, i) => <ProductCard key={p.id} p={p} priority={i < 4} />)}
          </div>
        </section>
      )}

      {featured && featured.items.length > 0 && (
        <section className="container mt-14" aria-labelledby="featured-picks">
          <h2 id="featured-picks" className="section-title">{t("featured")}</h2>
          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4">
            {featured.items.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
          <div className="mt-8 text-center">
            <Link href="/shop" className={buttonClass("outline", "lg")}>{t("shopAll")}</Link>
          </div>
        </section>
      )}

      <TrustStrip />
    </>
  );
}
