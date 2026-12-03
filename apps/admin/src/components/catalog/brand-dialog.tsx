"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { patch, post } from "@/lib/client-api";
import { toast } from "@/lib/stores";
import { ImageUpload } from "@/components/image-upload";
import { TranslationTabs, fromTValue, toTValue, type TField, type TValue } from "@/components/translation-tabs";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/data";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, ToggleField } from "@/components/ui/form";
import { qk } from "./hooks";
import { errorMessage } from "./query-error";
import { SLUG_RE, slugify, type AdminBrand } from "./types";

const FIELDS: TField[] = [{ key: "description", label: "Description", type: "textarea", rows: 4, maxLength: 2000 }];

export type BrandDialogState = { mode: "closed" } | { mode: "create" } | { mode: "edit"; brand: AdminBrand };

export function BrandDialog({ state, onClose }: { state: BrandDialogState; onClose: () => void }) {
  return (
    <Dialog open={state.mode !== "closed"} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide>{state.mode !== "closed" && <Body key={state.mode === "edit" ? state.brand.id : "new"} brand={state.mode === "edit" ? state.brand : null} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function Body({ brand, onClose }: { brand: AdminBrand | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(brand?.name ?? "");
  const [slug, setSlug] = useState(brand?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(!!brand);
  const [logoUrl, setLogoUrl] = useState<string | null>(brand?.logoUrl ?? null);
  const [isActive, setIsActive] = useState(brand?.isActive ?? true);
  const [tr, setTr] = useState<TValue>(() => toTValue(brand?.translations, FIELDS));
  const [touched, setTouched] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const effectiveSlug = slugTouched ? slug : slugify(name);
  const nameError = !name.trim() ? "Brand name is required" : name.length > 120 ? "Max 120 characters" : undefined;
  const slugError = effectiveSlug && !SLUG_RE.test(effectiveSlug) ? "Lowercase letters, numbers and single hyphens only" : brand && !effectiveSlug ? "A slug is required" : undefined;

  const m = useMutation({
    mutationFn: () => {
      const body = {
        name: name.trim(),
        ...(effectiveSlug ? { slug: effectiveSlug } : {}),
        isActive,
        translations: fromTValue(tr, FIELDS),
      };
      return brand
        ? patch(`/admin/brands/${brand.id}`, { ...body, logoUrl })
        : post("/admin/brands", { ...body, ...(logoUrl ? { logoUrl } : {}) });
    },
    onSuccess: () => {
      toast.success(brand ? "Brand saved" : "Brand created");
      void qc.invalidateQueries({ queryKey: qk.brands });
      onClose();
    },
    onError: (e) => setApiError(errorMessage(e)),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setApiError(null);
    if (!nameError && !slugError) m.mutate();
  };

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      <DialogHeader>
        <DialogTitle>{brand ? `Edit ${brand.name}` : "New brand"}</DialogTitle>
        <DialogDescription>Brands can be chosen on products and used as a shop filter.</DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 md:grid-cols-[1fr_12rem]">
        <div className="space-y-4">
          <Field label="Name" htmlFor="brand-name" required error={touched ? nameError : undefined}>
            <Input id="brand-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} aria-invalid={touched && !!nameError} />
          </Field>
          <Field label="URL slug" htmlFor="brand-slug" error={touched ? slugError : undefined} hint={brand ? "Changing it breaks existing links." : "Leave as is to generate from the name."}>
            <Input id="brand-slug" value={effectiveSlug} maxLength={80} className="font-mono" onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase()); }} aria-invalid={touched && !!slugError} />
          </Field>
          <ToggleField id="brand-active" label="Active" hint="Inactive brands are hidden from shop filters." checked={isActive} onCheckedChange={setIsActive} />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium">Logo</p>
          <ImageUpload value={logoUrl} onChange={setLogoUrl} label="Upload logo" aspect="aspect-square" />
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Descriptions by language</p>
        <TranslationTabs value={tr} onChange={setTr} fields={FIELDS} idPrefix="brand" />
      </div>

      {apiError && <Alert kind="error" title="Couldn't save the brand">{apiError}</Alert>}

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={m.isPending}>{brand ? "Save changes" : "Create brand"}</Button>
      </DialogFooter>
    </form>
  );
}
