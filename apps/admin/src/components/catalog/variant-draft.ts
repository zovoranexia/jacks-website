import { INT_RE, MONEY_MSG, MONEY_RE, SKU_RE, toCents, type Attribute, type ProductVariant } from "./types";

/** Editable (string-typed) state of one variant row. Money is always kept as a string — never a float. */
export interface VariantDraft {
  key: string;
  sku: string;
  barcode: string;
  price: string;
  compareAtPrice: string;
  costPrice: string;
  weightGrams: string;
  lowStockThreshold: string;
  trackInventory: boolean;
  allowBackorder: boolean;
  isActive: boolean;
  /** only used when creating a variant */
  stockOnHand: string;
  /** attribute code → value code ("" = none) */
  attrs: Record<string, string>;
}

export type DraftErrors = Partial<Record<"sku" | "barcode" | "price" | "compareAtPrice" | "costPrice" | "weightGrams" | "lowStockThreshold" | "stockOnHand", string>>;

let counter = 0;
export const newKey = () => `v${++counter}-${Math.random().toString(36).slice(2, 7)}`;

export const emptyDraft = (): VariantDraft => ({
  key: newKey(), sku: "", barcode: "", price: "", compareAtPrice: "", costPrice: "", weightGrams: "", lowStockThreshold: "5",
  trackInventory: true, allowBackorder: false, isActive: true, stockOnHand: "0", attrs: {},
});

export const draftFromVariant = (v: ProductVariant): VariantDraft => ({
  key: v.id, sku: v.sku, barcode: v.barcode ?? "", price: v.price, compareAtPrice: v.compareAtPrice ?? "", costPrice: v.costPrice ?? "",
  weightGrams: v.weightGrams === null ? "" : String(v.weightGrams), lowStockThreshold: String(v.lowStockThreshold),
  trackInventory: v.trackInventory, allowBackorder: v.allowBackorder, isActive: v.isActive, stockOnHand: "0",
  attrs: Object.fromEntries(v.attributes.map((a) => [a.attribute, a.value])),
});

/** Stable fingerprint of the saveable fields: lets a row know whether it has unsaved edits. */
export const fingerprint = (d: VariantDraft) =>
  JSON.stringify([d.sku, d.barcode, d.price, d.compareAtPrice, d.costPrice, d.weightGrams, d.lowStockThreshold, d.trackInventory, d.allowBackorder, d.isActive, Object.entries(d.attrs).filter(([, v]) => v).sort()]);

export function validateDraft(d: VariantDraft, { creating, otherSkus }: { creating: boolean; otherSkus: string[] }): DraftErrors {
  const e: DraftErrors = {};
  const sku = d.sku.trim();
  if (!SKU_RE.test(sku)) e.sku = "2–64 characters: letters, numbers, . _ - (must start with a letter or number)";
  else if (otherSkus.some((s) => s.toLowerCase() === sku.toLowerCase())) e.sku = "Another variant already uses this SKU";
  if (d.barcode.length > 64) e.barcode = "Max 64 characters";
  if (!MONEY_RE.test(d.price.trim())) e.price = MONEY_MSG;
  if (d.compareAtPrice.trim()) {
    if (!MONEY_RE.test(d.compareAtPrice.trim())) e.compareAtPrice = MONEY_MSG;
    else if (!e.price && toCents(d.compareAtPrice) < toCents(d.price)) e.compareAtPrice = "Must be at least the price (it's the crossed-out “was” price)";
  }
  if (d.costPrice.trim() && !MONEY_RE.test(d.costPrice.trim())) e.costPrice = MONEY_MSG;
  if (d.weightGrams.trim() && !INT_RE.test(d.weightGrams.trim())) e.weightGrams = "Whole grams, 0 or more";
  if (!INT_RE.test(d.lowStockThreshold.trim())) e.lowStockThreshold = "Whole number, 0 or more";
  if (creating && (!INT_RE.test(d.stockOnHand.trim()) || Number(d.stockOnHand) > 1_000_000)) e.stockOnHand = "Whole number from 0 to 1,000,000";
  return e;
}

export const hasErrors = (e: DraftErrors) => Object.keys(e).length > 0;

const attributeRefs = (d: VariantDraft, attributes: Attribute[]) =>
  attributes.filter((a) => d.attrs[a.code]).map((a) => ({ attribute: a.code, value: d.attrs[a.code]! }));

/** Body for POST /admin/products (variants[]) and POST /admin/products/:id/variants. */
export function createBody(d: VariantDraft, attributes: Attribute[]) {
  return {
    sku: d.sku.trim(),
    ...(d.barcode.trim() ? { barcode: d.barcode.trim() } : {}),
    price: d.price.trim(),
    ...(d.compareAtPrice.trim() ? { compareAtPrice: d.compareAtPrice.trim() } : {}),
    ...(d.costPrice.trim() ? { costPrice: d.costPrice.trim() } : {}),
    ...(d.weightGrams.trim() ? { weightGrams: Number(d.weightGrams) } : {}),
    stockOnHand: Number(d.stockOnHand || 0),
    lowStockThreshold: Number(d.lowStockThreshold),
    trackInventory: d.trackInventory,
    allowBackorder: d.allowBackorder,
    isActive: d.isActive,
    attributes: attributeRefs(d, attributes),
  };
}

/** Body for PATCH /admin/variants/:id. Optional prices are sent as null to clear them. */
export function updateBody(d: VariantDraft, attributes: Attribute[]) {
  return {
    sku: d.sku.trim(),
    barcode: d.barcode.trim(),
    price: d.price.trim(),
    compareAtPrice: d.compareAtPrice.trim() || null,
    costPrice: d.costPrice.trim() || null,
    // the API can't clear a weight once set (null fails validation), so an emptied field is simply not sent
    ...(d.weightGrams.trim() ? { weightGrams: Number(d.weightGrams) } : {}),
    lowStockThreshold: Number(d.lowStockThreshold),
    trackInventory: d.trackInventory,
    allowBackorder: d.allowBackorder,
    isActive: d.isActive,
    attributes: attributeRefs(d, attributes),
  };
}
