"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { patch, post } from "@/lib/client-api";
import { toast } from "@/lib/stores";
import { ImageUpload } from "@/components/image-upload";
import { TranslationTabs, englishError, fromTValue, toTValue, type TField, type TValue } from "@/components/translation-tabs";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/data";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Select, ToggleField } from "@/components/ui/form";
import { qk } from "./hooks";
import { errorMessage } from "./query-error";
import { SIGNED_INT_RE, SLUG_RE, descendantIds, flattenCategories, type AdminCategory } from "./types";

const FIELDS: TField[] = [
  { key: "name", label: "Name", required: true, maxLength: 120 },
  { key: "description", label: "Description", type: "textarea", rows: 3, maxLength: 2000 },
  { key: "seoTitle", label: "SEO title", maxLength: 160 },
  { key: "seoDescription", label: "SEO description", type: "textarea", rows: 2, maxLength: 320 },
];

export type CategoryDialogState = { mode: "closed" } | { mode: "create"; parentId?: string } | { mode: "edit"; category: AdminCategory };

export function CategoryDialog({ state, categories, onClose }: { state: CategoryDialogState; categories: AdminCategory[]; onClose: () => void }) {
  return (
    <Dialog open={state.mode !== "closed"} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide>
        {state.mode !== "closed" && <Body key={state.mode === "edit" ? state.category.id : `new-${state.parentId ?? ""}`} state={state} categories={categories} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ state, categories, onClose }: { state: Exclude<CategoryDialogState, { mode: "closed" }>; categories: AdminCategory[]; onClose: () => void }) {
  const qc = useQueryClient();
  const cat = state.mode === "edit" ? state.category : null;
  const [slug, setSlug] = useState(cat?.slug ?? "");
  const [parentId, setParentId] = useState(cat?.parentId ?? (state.mode === "create" ? (state.parentId ?? "") : ""));
  const [imageUrl, setImageUrl] = useState<string | null>(cat?.imageUrl ?? null);
  const [sortOrder, setSortOrder] = useState(String(cat?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(cat?.isActive ?? true);
  const [isFeatured, setIsFeatured] = useState(cat?.isFeatured ?? false);
  const [featuredSortOrder, setFeaturedSortOrder] = useState(String(cat?.featuredSortOrder ?? 0));
  const [tr, setTr] = useState<TValue>(() => (cat ? toTValue(cat.translations, FIELDS) : { en: {} }));
  const [touched, setTouched] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // a category can't be moved under itself or one of its own descendants
  const parentOptions = useMemo(() => {
    const banned = cat ? descendantIds(categories, cat.id) : new Set<string>();
    return flattenCategories(categories).filter((c) => !banned.has(c.id));
  }, [categories, cat]);

  const slugError = slug && !SLUG_RE.test(slug) ? "Lowercase letters, numbers and single hyphens only" : cat && !slug ? "A slug is required" : undefined;
  const sortError = !SIGNED_INT_RE.test(sortOrder.trim()) ? "Whole number" : undefined;
  const featuredError = isFeatured && !SIGNED_INT_RE.test(featuredSortOrder.trim()) ? "Whole number" : undefined;
  const nameError = englishError(tr, FIELDS);
  const valid = !slugError && !sortError && !featuredError && !nameError;

  const m = useMutation({
    mutationFn: () => {
      const body = {
        ...(slug ? { slug } : {}),
        parentId: parentId || null,
        imageUrl,
        sortOrder: Number(sortOrder),
        isActive,
        isFeatured,
        ...(isFeatured ? { featuredSortOrder: Number(featuredSortOrder) } : {}),
        translations: fromTValue(tr, FIELDS),
      };
      // POST requires translations (incl. English) and rejects null for the optional fields; PATCH accepts partial bodies
      return cat
        ? patch(`/admin/categories/${cat.id}`, body)
        : post("/admin/categories", { ...body, parentId: parentId || undefined, imageUrl: imageUrl ?? undefined });
    },
    onSuccess: () => {
      toast.success(cat ? "Category saved" : "Category created");
      void qc.invalidateQueries({ queryKey: qk.categories });
      void qc.invalidateQueries({ queryKey: ["admin", "products"] });
      onClose();
    },
    onError: (e) => setApiError(errorMessage(e)),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setApiError(null);
    if (valid) m.mutate();
  };

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      <DialogHeader>
        <DialogTitle>{cat ? `Edit ${cat.name}` : "New category"}</DialogTitle>
        <DialogDescription>{cat ? "Changes appear in the shop's menus right away." : "English is required; add other languages when you can."}</DialogDescription>
      </DialogHeader>

      <TranslationTabs value={tr} onChange={setTr} fields={FIELDS} idPrefix="cat" />
      {touched && nameError && <p role="alert" className="-mt-3 text-xs font-medium text-destructive">{nameError}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="URL slug" htmlFor="cat-slug" error={touched ? slugError : undefined} hint={cat ? "Changing it breaks existing links." : "Leave blank to generate from the English name."}>
          <Input id="cat-slug" value={slug} maxLength={80} className="font-mono" onChange={(e) => setSlug(e.target.value.toLowerCase())} aria-invalid={touched && !!slugError} />
        </Field>
        <Field label="Parent category" htmlFor="cat-parent">
          <Select id="cat-parent" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">None (top level)</option>
            {parentOptions.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </Field>
        <Field label="Sort order" htmlFor="cat-sort" error={touched ? sortError : undefined} hint="Lower numbers come first in menus.">
          <Input id="cat-sort" inputMode="numeric" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} aria-invalid={touched && !!sortError} />
        </Field>
        <div className="md:row-span-2">
          <p className="mb-1.5 text-sm font-medium">Image</p>
          <ImageUpload value={imageUrl} onChange={setImageUrl} label="Upload image" aspect="aspect-[16/9]" />
        </div>
        <ToggleField id="cat-active" label="Active" hint="Hidden from the shop when off." checked={isActive} onCheckedChange={setIsActive} />
      </div>

      <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
        <ToggleField id="cat-featured" label="Feature on the home page" hint="Featured categories become the “Popular categories” cards on the storefront home page (they use the image above)." checked={isFeatured} onCheckedChange={setIsFeatured} />
        {isFeatured && (
          <Field label="Featured order" htmlFor="cat-fsort" error={touched ? featuredError : undefined} hint="Lowest number appears first among the Popular categories cards.">
            <Input id="cat-fsort" inputMode="numeric" className="max-w-32" value={featuredSortOrder} onChange={(e) => setFeaturedSortOrder(e.target.value)} aria-invalid={touched && !!featuredError} />
          </Field>
        )}
        {isFeatured && !imageUrl && <Alert kind="warning">Featured categories look best with an image — this one has none yet.</Alert>}
      </div>

      {apiError && <Alert kind="error" title="Couldn't save the category">{apiError}</Alert>}

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={m.isPending}>{cat ? "Save changes" : "Create category"}</Button>
      </DialogFooter>
    </form>
  );
}
