import type { AppConfig, CategoryNode, Facets, HomeContent, Paged, ProductCard, ProductDetail, RewardTierInfo, StoreLocation } from "./types";

const BASE = process.env.API_INTERNAL_URL ?? "http://localhost:4000/api/v1";

export class ServerApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * Server-side GET against the API (Server Components). Responses are cached by the Next data cache
 * per URL — and the locale is part of the URL, so each language gets its own entry.
 */
export async function apiGet<T>(path: string, locale: string, revalidate = 30): Promise<T> {
  const url = `${BASE}${path}${path.includes("?") ? "&" : "?"}locale=${locale}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { "accept-language": locale }, next: { revalidate } });
  } catch {
    throw new ServerApiError(0, "API unreachable");
  }
  if (!res.ok) throw new ServerApiError(res.status, `API ${res.status} for ${path}`);
  return (await res.json()) as T;
}

/** Like apiGet, but resolves to a fallback instead of throwing (used where the page can degrade gracefully). */
export async function apiGetOr<T>(path: string, locale: string, fallback: T, revalidate = 30): Promise<T> {
  try {
    return await apiGet<T>(path, locale, revalidate);
  } catch {
    return fallback;
  }
}

export const getConfig = (locale: string) => apiGet<AppConfig>("/config", locale, 60);
export const getHome = (locale: string) => apiGet<HomeContent>("/cms/home", locale, 30);
export const getCategories = (locale: string) => apiGet<CategoryNode[]>("/categories", locale, 60);
export const getBrands = (locale: string) => apiGet<{ slug: string; name: string }[]>("/brands", locale, 60);
export const getFilters = (locale: string, category?: string) => apiGet<Facets>(`/catalog/filters${category ? `?category=${encodeURIComponent(category)}` : ""}`, locale, 30);
export const getProduct = (slug: string, locale: string) => apiGet<ProductDetail>(`/products/${encodeURIComponent(slug)}`, locale, 30);
export const getTiers = (locale: string) => apiGet<RewardTierInfo[]>("/rewards/tiers", locale, 120);
export const getStores = (locale: string) => apiGet<StoreLocation[]>("/geo/store-locations", locale, 60);
export const getPage = (slug: string, locale: string) =>
  apiGet<{ slug: string; title: string; body: string; seoDescription: string | null }>(`/cms/pages/${encodeURIComponent(slug)}`, locale, 120);

export function getProducts(params: Record<string, string | number | boolean | string[] | undefined>, locale: string) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "" || v === false) continue;
    qs.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const q = qs.toString();
  return apiGet<Paged<ProductCard>>(`/products${q ? `?${q}` : ""}`, locale, 30);
}
