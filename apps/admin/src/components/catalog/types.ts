// Shared types, validation rules and small helpers for the Catalog & Inventory screens.
// Validation mirrors apps/api/src/catalog/catalog.dto.ts — keep them in sync.

export const MONEY_RE = /^\d{1,10}(\.\d{1,2})?$/;
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;
export const CODE_RE = /^[a-z0-9][a-z0-9_-]*$/;
export const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
export const INT_RE = /^\d+$/;
export const SIGNED_INT_RE = /^-?\d+$/;

export const MONEY_MSG = "Enter a USD amount like 29.90 (max 2 decimals)";

export interface Paged<T> {
  items: T[];
  meta: { total: number; page: number; pageSize: number; totalPages: number };
}

export type ProductStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";
export const STATUS_TONE: Record<ProductStatus, string> = { DRAFT: "amber", ACTIVE: "green", ARCHIVED: "neutral" };

export interface ProductListItem {
  id: string;
  slug: string;
  title: string;
  status: ProductStatus;
  isFeatured: boolean;
  brand: string | null;
  minPrice: string;
  maxPrice: string;
  image: string | null;
  variantCount: number;
  stock: number;
}

export interface AdminCategory {
  id: string;
  slug: string;
  parentId: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  isFeatured: boolean;
  featuredSortOrder: number;
  translations: { locale: string; name: string; description: string | null; seoTitle: string | null; seoDescription: string | null }[];
  name: string;
  productCount: number;
}

export interface AdminBrand {
  id: string;
  slug: string;
  name: string;
  logoUrl: string | null;
  isActive: boolean;
  translations: { locale: string; description: string | null }[];
}

export interface AttributeValue {
  id: string;
  code: string;
  hex: string | null;
  sortOrder: number;
  translations: { locale: string; label: string }[];
}
export interface Attribute {
  id: string;
  code: string;
  type: "SIZE" | "COLOR" | "TEXT";
  sortOrder: number;
  translations: { locale: string; name: string }[];
  values: AttributeValue[];
}

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  price: string;
  compareAtPrice: string | null;
  costPrice: string | null;
  weightGrams: number | null;
  isActive: boolean;
  sortOrder: number;
  trackInventory: boolean;
  allowBackorder: boolean;
  stockOnHand: number;
  stockReserved: number;
  lowStockThreshold: number;
  available: number;
  attributes: { attribute: string; value: string }[];
}

export interface ProductImage {
  id: string;
  productId: string;
  variantId: string | null;
  url: string;
  alt: string | null;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ProductDetail {
  id: string;
  slug: string;
  styleCode: string | null;
  brandId: string | null;
  status: ProductStatus;
  isFeatured: boolean;
  minPrice: string;
  maxPrice: string;
  translations: { locale: string; title: string; shortDescription: string | null; description: string | null; seoTitle: string | null; seoDescription: string | null }[];
  images: ProductImage[];
  categories: { categoryId: string; isPrimary: boolean }[];
  variants: ProductVariant[];
}

/** What the stock dialogs need to know about a variant, wherever it came from. */
export interface StockTarget {
  id: string;
  sku: string;
  title?: string;
  stockOnHand: number;
  stockReserved: number;
}

export interface StockMovement {
  id: string;
  type: string;
  deltaOnHand: number;
  deltaReserved: number;
  onHandAfter: number;
  reservedAfter: number;
  reason: string | null;
  orderId: string | null;
  createdAt: string;
}

// ------------------------------------------------------------------ helpers
export const attrName = (a: Attribute) => a.translations.find((t) => t.locale === "en")?.name ?? a.translations[0]?.name ?? a.code;
export const valueLabel = (v: AttributeValue) => v.translations.find((t) => t.locale === "en")?.label ?? v.translations[0]?.label ?? v.code;

export function slugify(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** USD string → integer cents (for comparisons only; never for display). Assumes MONEY_RE already passed. */
export function toCents(s: string): number {
  const [i, f = ""] = s.trim().split(".");
  return Number(i) * 100 + Number((f + "00").slice(0, 2));
}

export interface FlatCategory {
  id: string;
  label: string; // "Women › Dresses"
  name: string;
  depth: number;
  parentId: string | null;
  category: AdminCategory;
}

/** Tree order (parents before their children), orphans treated as roots, cycle-safe. */
export function flattenCategories(cats: AdminCategory[]): FlatCategory[] {
  const byId = new Map(cats.map((c) => [c.id, c]));
  const children = new Map<string | null, AdminCategory[]>();
  for (const c of cats) {
    const key = c.parentId && byId.has(c.parentId) ? c.parentId : null;
    children.set(key, [...(children.get(key) ?? []), c]);
  }
  const cmp = (a: AdminCategory, b: AdminCategory) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
  const out: FlatCategory[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number, trail: string[]) => {
    for (const c of (children.get(parent) ?? []).sort(cmp)) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push({ id: c.id, label: [...trail, c.name].join(" › "), name: c.name, depth, parentId: c.parentId, category: c });
      walk(c.id, depth + 1, [...trail, c.name]);
    }
  };
  walk(null, 0, []);
  // anything unreachable (a parent cycle) is still listed so it can be fixed
  for (const c of cats) if (!seen.has(c.id)) out.push({ id: c.id, label: c.name, name: c.name, depth: 0, parentId: c.parentId, category: c });
  return out;
}

/** The category and all of its descendants (ids). */
export function descendantIds(cats: AdminCategory[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const c of cats) if (c.parentId && out.has(c.parentId) && !out.has(c.id)) { out.add(c.id); grew = true; }
  }
  return out;
}

export const priceRange = (min: string, max: string, fmt: (v: string) => string) => (min === max ? fmt(min) : `${fmt(min)} – ${fmt(max)}`);
