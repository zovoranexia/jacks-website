import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { first } from "@/lib/format";
import { apiGet, apiGetOr, getFilters, getProducts, ServerApiError } from "@/lib/server-api";
import type { CategoryNode, Facets, Paged, ProductCard as Card } from "@/lib/types";
import { Alert, Container, PageTitle, buttonClass, cn } from "../ui";
import { Breadcrumbs } from "../breadcrumbs";
import { FilterPanel, SortSelect } from "./filter-panel";
import { ProductCard } from "./product-card";

type SP = Record<string, string | string[] | undefined>;
const PAGE_SIZE = 12;
const EMPTY: Facets = { brands: [], sizes: [], colors: [], priceRange: { min: "0", max: "0" } };

function pageHref(basePath: string, sp: SP, page: number) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (k !== "page" && v !== undefined) qs.set(k, Array.isArray(v) ? v.join(",") : v);
  if (page > 1) qs.set("page", String(page));
  const s = qs.toString();
  return `${basePath}${s ? `?${s}` : ""}`;
}

function pageWindow(page: number, total: number): (number | "…")[] {
  const set = new Set([1, total, page - 1, page, page + 1].filter((n) => n >= 1 && n <= total));
  const sorted = [...set].sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  sorted.forEach((n, i) => {
    if (i && n - sorted[i - 1]! > 1) out.push("…");
    out.push(n);
  });
  return out;
}

/** Shared by /shop (all products + search) and /c/[slug]. Everything is rendered on the server from URL state. */
export async function CatalogView({ locale, slug, searchParams, basePath }: { locale: string; slug?: string; searchParams: SP; basePath: string }) {
  const t = await getTranslations("catalog");
  const nav = await getTranslations("nav");
  const common = await getTranslations("common");
  const q = first(searchParams.q)?.trim();
  const page = Math.max(1, Number(first(searchParams.page)) || 1);

  const categories = await apiGetOr<CategoryNode[]>("/categories", locale, [], 60);
  const category = slug ? categories.find((c) => c.slug === slug) : undefined;
  if (slug && !category) {
    // categories are cached: confirm with the API before declaring 404
    try {
      await apiGet(`/products?category=${encodeURIComponent(slug)}&pageSize=1`, locale);
    } catch (e) {
      if (e instanceof ServerApiError && e.status === 404) return null;
    }
  }

  const query = {
    category: slug, q, page, pageSize: PAGE_SIZE, sort: first(searchParams.sort) ?? "newest",
    brand: first(searchParams.brand), size: first(searchParams.size), color: first(searchParams.color),
    minPrice: first(searchParams.minPrice), maxPrice: first(searchParams.maxPrice), inStock: first(searchParams.inStock) === "true",
  };
  let result: Paged<Card> | null = null;
  let failed = false;
  try {
    result = await getProducts(query, locale);
  } catch (e) {
    if (e instanceof ServerApiError && e.status === 404) return null;
    failed = true;
  }
  const facets = await getFilters(locale, slug).catch(() => EMPTY);

  const name = category ? (nav.has(`categories.${category.slug}`) ? nav(`categories.${category.slug}`) : category.name) : q ? t("searchTitle", { q }) : t("allProducts");
  const crumbs = [{ label: common("home"), href: "/" }, ...(category ? [{ label: name }] : [{ label: q ? t("searchTitle", { q }) : t("title") }])];
  const total = result?.meta.total ?? 0;
  const totalPages = result?.meta.totalPages ?? 1;

  return (
    <Container className="py-6 md:py-8">
      <Breadcrumbs items={crumbs} />
      <PageTitle sub={category?.description ?? undefined}>{name}</PageTitle>

      {/* department pills */}
      {categories.length > 0 && (
        <nav className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0" aria-label={t("category")}>
          <Link href="/shop" className={cn("shrink-0 rounded-full border px-4 py-1.5 text-xs font-bold uppercase tracking-wide", !slug ? "border-ink bg-ink text-white" : "border-neutral-300 hover:border-ink")}>{t("allCategories")}</Link>
          {categories.map((c) => (
            <Link key={c.id} href={`/c/${c.slug}`} className={cn("shrink-0 rounded-full border px-4 py-1.5 text-xs font-bold uppercase tracking-wide", slug === c.slug ? "border-ink bg-ink text-white" : "border-neutral-300 hover:border-ink")}>
              {nav.has(`categories.${c.slug}`) ? nav(`categories.${c.slug}`) : c.name}
            </Link>
          ))}
        </nav>
      )}

      <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        <FilterPanel facets={facets} total={total} />

        <div>
          <div className="mb-5 flex items-center justify-between gap-3" aria-live="polite">
            <p className="text-sm text-muted">{result ? t("results", { count: total }) : ""}</p>
            <SortSelect />
          </div>

          {failed && <Alert kind="error">{t("loadError")}</Alert>}

          {result && result.items.length === 0 && (
            <div className="rounded-xl border border-dashed border-neutral-300 py-16 text-center">
              <p className="text-lg font-semibold">{t("noResults")}</p>
              <p className="mt-1 text-sm text-muted">{t("noResultsHint")}</p>
              <Link href={basePath} className={buttonClass("outline", "md", "mt-5")}>{t("clearFilters")}</Link>
            </div>
          )}

          {result && result.items.length > 0 && (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3">
              {result.items.map((p, i) => (
                <li key={p.id}><ProductCard p={p} priority={i < 3} /></li>
              ))}
            </ul>
          )}

          {totalPages > 1 && (
            <nav className="mt-10 flex flex-wrap items-center justify-center gap-1.5" aria-label={t("page", { page, total: totalPages })}>
              {page > 1 && <Link href={pageHref(basePath, searchParams, page - 1)} className={buttonClass("outline", "sm")} rel="prev">{t("prev")}</Link>}
              {pageWindow(page, totalPages).map((n, i) =>
                n === "…" ? <span key={`e${i}`} className="px-1 text-muted">…</span> : (
                  <Link key={n} href={pageHref(basePath, searchParams, n)} aria-current={n === page ? "page" : undefined} className={cn("flex h-9 min-w-9 items-center justify-center rounded-md border px-2 text-sm font-semibold", n === page ? "border-ink bg-ink text-white" : "border-neutral-300 hover:border-ink")}>{n}</Link>
                ),
              )}
              {page < totalPages && <Link href={pageHref(basePath, searchParams, page + 1)} className={buttonClass("outline", "sm")} rel="next">{t("next")}</Link>}
            </nav>
          )}
        </div>
      </div>
    </Container>
  );
}
