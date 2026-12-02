import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ProductCard } from "@/components/catalog/product-card";
import { Gallery } from "@/components/product/gallery";
import { PurchasePanel } from "@/components/product/purchase-panel";
import { Container } from "@/components/ui";
import { assetUrl } from "@/lib/format";
import { apiGetOr, getProduct, ServerApiError } from "@/lib/server-api";
import type { Paged, ProductCard as Card, ProductDetail } from "@/lib/types";

const SITE = process.env.NEXT_PUBLIC_STOREFRONT_URL ?? "http://localhost:3000";

async function load(slug: string, locale: string): Promise<ProductDetail | null> {
  try {
    return await getProduct(slug, locale);
  } catch (e) {
    if (e instanceof ServerApiError && e.status === 404) return null;
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await load(slug, locale).catch(() => null);
  if (!p) return {};
  const img = assetUrl(p.images[0]?.url);
  return {
    title: p.seo.title,
    description: p.seo.description ?? undefined,
    openGraph: { title: p.seo.title, description: p.seo.description ?? undefined, images: img ? [{ url: img.startsWith("http") ? img : `${SITE}${img}` }] : undefined },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("product");
  const common = await getTranslations("common");
  const nav = await getTranslations("nav");
  const product = await load(slug, locale);
  if (!product) notFound();

  const primary = product.categories.find((c) => c.isPrimary) ?? product.categories[0];
  const related = primary ? await apiGetOr<Paged<Card> | null>(`/products?category=${primary.slug}&pageSize=5`, locale, null) : null;
  const relatedItems = related?.items.filter((r) => r.id !== product.id).slice(0, 4) ?? [];
  const catLabel = primary ? (nav.has(`categories.${primary.slug}`) ? nav(`categories.${primary.slug}`) : primary.name) : null;

  // schema.org Product (price/availability are USD, straight from the live catalogue)
  const cheapest = [...product.variants].sort((a, b) => Number(a.effectivePrice) - Number(b.effectivePrice))[0];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.shortDescription ?? product.description ?? undefined,
    sku: cheapest?.sku,
    brand: product.brand ? { "@type": "Brand", name: product.brand.name } : undefined,
    image: product.images.map((i) => { const u = assetUrl(i.url)!; return u.startsWith("http") ? u : `${SITE}${u}`; }),
    offers: cheapest && {
      "@type": "AggregateOffer", priceCurrency: "USD", lowPrice: product.minPrice, highPrice: product.maxPrice,
      availability: product.variants.some((v) => v.inStock) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
  };

  return (
    <Container className="py-6 md:py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Breadcrumbs items={[{ label: common("home"), href: "/" }, ...(primary && catLabel ? [{ label: catLabel, href: `/c/${primary.slug}` }] : []), { label: product.title }]} />
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-14">
        <Gallery images={product.images} title={product.title} />
        <PurchasePanel product={product} />
      </div>

      {product.description && (
        <section className="mt-12 max-w-3xl" aria-labelledby="desc">
          <h2 id="desc" className="section-title">{t("description")}</h2>
          <div className="mt-3 space-y-3 whitespace-pre-line text-sm leading-relaxed text-ink/85">{product.description}</div>
        </section>
      )}

      {relatedItems.length > 0 && (
        <section className="mt-14" aria-labelledby="related">
          <h2 id="related" className="section-title">{t("related")}</h2>
          <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4">
            {relatedItems.map((p) => <ProductCard key={p.id} p={p} />)}
          </div>
        </section>
      )}
    </Container>
  );
}
