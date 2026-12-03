"use client";

import { useQuery, type QueryClient } from "@tanstack/react-query";
import { get } from "@/lib/client-api";
import type { AdminBrand, AdminCategory, Attribute, ProductDetail } from "./types";

export const qk = {
  products: (params: unknown) => ["admin", "products", params] as const,
  product: (id: string) => ["admin", "product", id] as const,
  categories: ["admin", "categories"] as const,
  brands: ["admin", "brands"] as const,
  attributes: ["admin", "attributes"] as const,
  lowStock: ["admin", "low-stock"] as const,
  variantSearch: (q: string) => ["admin", "variant-search", q] as const,
  movements: (variantId: string) => ["admin", "movements", variantId] as const,
};

export const useCategories = () => useQuery({ queryKey: qk.categories, queryFn: () => get<AdminCategory[]>("/admin/categories") });
export const useBrands = () => useQuery({ queryKey: qk.brands, queryFn: () => get<AdminBrand[]>("/admin/brands") });
export const useAttributes = () => useQuery({ queryKey: qk.attributes, queryFn: () => get<Attribute[]>("/admin/attributes") });
export const useProduct = (id: string) => useQuery({ queryKey: qk.product(id), queryFn: () => get<ProductDetail>(`/admin/products/${id}`) });

/** After any stock change: every place that shows stock numbers must refetch. */
export function invalidateStock(qc: QueryClient) {
  for (const key of [["admin", "low-stock"], ["admin", "variant-search"], ["admin", "product"], ["admin", "products"], ["admin", "movements"]])
    void qc.invalidateQueries({ queryKey: key });
}
