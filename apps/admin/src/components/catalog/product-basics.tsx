"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/data";
import { Field, Input, Select, ToggleField } from "@/components/ui/form";
import { CategoryPicker } from "./category-picker";
import type { AdminBrand, FlatCategory, ProductStatus } from "./types";

export interface BasicsState {
  status: ProductStatus;
  slug: string;
  styleCode: string;
  brandId: string;
  categoryIds: string[];
  primaryCategoryId: string;
  isFeatured: boolean;
}
export type BasicsErrors = Partial<Record<"slug" | "styleCode" | "categories", string>>;

export function ProductBasics({ value, onChange, errors, brands, categories, slugPlaceholder, editing }: {
  value: BasicsState; onChange: (patch: Partial<BasicsState>) => void; errors: BasicsErrors; brands: AdminBrand[]; categories: FlatCategory[]; slugPlaceholder?: string; editing: boolean;
}) {
  return (
    <Card>
      <CardHeader><div><CardTitle>Basics</CardTitle><CardDescription>Status, identifiers and where the product is listed.</CardDescription></div></CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Status" htmlFor="p-status" hint="Draft and Archived products are hidden from the shop. Going live needs an English title and one active variant.">
            <Select id="p-status" value={value.status} onChange={(e) => onChange({ status: e.target.value as ProductStatus })}>
              <option value="DRAFT">Draft — not visible</option>
              <option value="ACTIVE">Active — live in the shop</option>
              <option value="ARCHIVED">Archived — hidden</option>
            </Select>
          </Field>
          <Field label="Brand" htmlFor="p-brand">
            <Select id="p-brand" value={value.brandId} onChange={(e) => onChange({ brandId: e.target.value })}>
              <option value="">No brand</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{b.name}{b.isActive ? "" : " (inactive)"}</option>)}
            </Select>
          </Field>
          <Field label="URL slug" htmlFor="p-slug" error={errors.slug}
            hint={editing ? "Used in the product's web address. Changing it breaks existing links to the product." : "Leave as is to generate it from the English title."}>
            <Input id="p-slug" value={value.slug} placeholder={slugPlaceholder} maxLength={100} onChange={(e) => onChange({ slug: e.target.value.toLowerCase() })} aria-invalid={!!errors.slug} className="font-mono" />
          </Field>
          <Field label="Style code" htmlFor="p-style" error={errors.styleCode} hint={editing ? "Must be unique. Once set it can't be cleared, only changed." : "Optional internal code, must be unique."}>
            <Input id="p-style" value={value.styleCode} maxLength={64} onChange={(e) => onChange({ styleCode: e.target.value })} aria-invalid={!!errors.styleCode} />
          </Field>
        </div>

        <div className="space-y-1.5">
          <p id="p-cats-label" className="text-sm font-medium">Categories<span className="ml-0.5 text-destructive" aria-hidden>*</span></p>
          <CategoryPicker id="p-cats" options={categories} selected={value.categoryIds} primary={value.primaryCategoryId} invalid={!!errors.categories}
            onChange={(categoryIds, primaryCategoryId) => onChange({ categoryIds, primaryCategoryId })} />
          {errors.categories ? <p role="alert" className="text-xs font-medium text-destructive">{errors.categories}</p>
            : <p className="text-xs text-muted-foreground">Pick one or more. When several are chosen, mark one as primary (used for breadcrumbs).</p>}
        </div>

        <ToggleField id="p-featured" label="Featured product" hint="Eligible for “featured” sections and sorting in the shop." checked={value.isFeatured} onCheckedChange={(isFeatured) => onChange({ isFeatured })} />
      </CardContent>
    </Card>
  );
}
