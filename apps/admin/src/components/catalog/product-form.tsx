"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { del, patch, post, reportError } from "@/lib/client-api";
import { toast } from "@/lib/stores";
import { TranslationTabs, englishError, fromTValue, toTValue, type TField, type TValue } from "@/components/translation-tabs";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader, Skeleton } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/dialog";
import { AttributeValueDialog } from "./attribute-value-dialog";
import { useAttributes, useBrands, useCategories, qk } from "./hooks";
import { ProductBasics, type BasicsErrors, type BasicsState } from "./product-basics";
import { ImagesHint, ProductImages } from "./product-images";
import { QueryError, errorMessage } from "./query-error";
import { AdjustStockDialog, MovementsDialog } from "./stock-dialogs";
import { SLUG_RE, STATUS_TONE, flattenCategories, slugify, type Attribute, type ProductDetail, type StockTarget } from "./types";
import { createBody, emptyDraft, hasErrors, validateDraft, type DraftErrors, type VariantDraft } from "./variant-draft";
import type { RequestNewValue } from "./variant-fields";
import { VariantDraftList, VariantsPanel } from "./variants-panel";

const FIELDS: TField[] = [
  { key: "title", label: "Title", required: true, maxLength: 200 },
  { key: "shortDescription", label: "Short description", type: "textarea", rows: 2, maxLength: 400, hint: "One or two lines shown on product cards." },
  { key: "description", label: "Description", type: "textarea", rows: 7, maxLength: 10000 },
  { key: "seoTitle", label: "SEO title", maxLength: 160, hint: "Shown in search results. Leave blank to use the title." },
  { key: "seoDescription", label: "SEO description", type: "textarea", rows: 2, maxLength: 320 },
];

const initialBasics = (p?: ProductDetail): BasicsState => ({
  status: p?.status ?? "DRAFT",
  slug: p?.slug ?? "",
  styleCode: p?.styleCode ?? "",
  brandId: p?.brandId ?? "",
  categoryIds: p?.categories.map((c) => c.categoryId) ?? [],
  primaryCategoryId: p?.categories.find((c) => c.isPrimary)?.categoryId ?? p?.categories[0]?.categoryId ?? "",
  isFeatured: p?.isFeatured ?? false,
});

/** One form for both /catalog/products/new (no `product`) and /catalog/products/[id]. */
export function ProductForm({ product }: { product?: ProductDetail }) {
  const editing = !!product;
  const router = useRouter();
  const qc = useQueryClient();
  const cats = useCategories();
  const brands = useBrands();
  const attrs = useAttributes();

  const [basics, setBasics] = useState<BasicsState>(() => initialBasics(product));
  const [slugTouched, setSlugTouched] = useState(editing);
  const [tr, setTr] = useState<TValue>(() => (product ? toTValue(product.translations, FIELDS) : { en: {} }));
  const [drafts, setDrafts] = useState<VariantDraft[]>(() => [emptyDraft()]);
  const [basicsErrors, setBasicsErrors] = useState<BasicsErrors>({});
  const [trError, setTrError] = useState<string | null>(null);
  const [variantErrors, setVariantErrors] = useState<Record<string, DraftErrors>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);

  const snapshot = (b: BasicsState, t: TValue) => JSON.stringify([b, t]);
  const baseline = useRef(snapshot(basics, tr));
  const dirty = editing && snapshot(basics, tr) !== baseline.current;

  const [valueDialog, setValueDialog] = useState<{ attribute: Attribute; done: (code: string) => void } | null>(null);
  const [adjust, setAdjust] = useState<StockTarget | null>(null);
  const [history, setHistory] = useState<StockTarget | null>(null);
  const [archiving, setArchiving] = useState(false);

  const requestNewValue: RequestNewValue = (attribute, done) => setValueDialog({ attribute, done });
  const categoryOptions = useMemo(() => flattenCategories(cats.data ?? []), [cats.data]);

  const title = tr.en?.title ?? "";
  const effectiveSlug = slugTouched ? basics.slug : slugify(title);
  const setBasic = (p: Partial<BasicsState>) => {
    if ("slug" in p) setSlugTouched(true);
    setBasics((b) => ({ ...b, ...p }));
  };

  // ---------------------------------------------------------------- mutations
  const create = useMutation({
    mutationFn: (body: unknown) => post<ProductDetail>("/admin/products", body),
    onSuccess: (p) => {
      toast.success("Product created — you can now add images");
      qc.setQueryData(qk.product(p.id), p);
      void qc.invalidateQueries({ queryKey: ["admin", "products"] });
      router.replace(`/catalog/products/${p.id}`);
    },
    onError: (e) => { setServerError(errorMessage(e)); reportError(e); },
  });
  const save = useMutation({
    mutationFn: (body: unknown) => patch<ProductDetail>(`/admin/products/${product!.id}`, body),
    onSuccess: (p) => {
      toast.success("Product saved");
      baseline.current = snapshot(basics, tr);
      qc.setQueryData(qk.product(p.id), p);
      void qc.invalidateQueries({ queryKey: ["admin", "products"] });
      void qc.invalidateQueries({ queryKey: qk.categories });
    },
    onError: (e) => { setServerError(errorMessage(e)); reportError(e); },
  });
  const archive = useMutation({
    mutationFn: () => del(`/admin/products/${product!.id}`),
    onSuccess: () => {
      toast.success("Product archived");
      qc.removeQueries({ queryKey: qk.product(product!.id) });
      void qc.invalidateQueries({ queryKey: ["admin", "products"] });
      router.replace("/catalog/products");
    },
    onError: (e) => { setArchiving(false); reportError(e); },
  });

  // ---------------------------------------------------------------- submit
  const validate = () => {
    const be: BasicsErrors = {};
    if (effectiveSlug && !SLUG_RE.test(effectiveSlug)) be.slug = "Lowercase letters, numbers and single hyphens only (e.g. linen-shirt)";
    if (editing && !effectiveSlug) be.slug = "A slug is required";
    if (basics.categoryIds.length === 0) be.categories = "Pick at least one category";
    setBasicsErrors(be);
    const te = englishError(tr, FIELDS);
    setTrError(te);

    let ve: Record<string, DraftErrors> = {};
    if (!editing) {
      drafts.forEach((d, i) => {
        const e = validateDraft(d, { creating: true, otherSkus: drafts.filter((_, j) => j < i).map((x) => x.sku.trim()) });
        if (hasErrors(e)) ve[d.key] = e;
      });
    }
    setVariantErrors(ve);
    const problems = [...Object.values(be), ...(te ? ["translations"] : []), ...(Object.keys(ve).length ? ["variants"] : [])];
    setSummary(problems.length ? "Some fields need attention — check the highlighted messages below." : null);
    return problems.length === 0;
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (!validate()) return;
    const common = {
      status: basics.status,
      isFeatured: basics.isFeatured,
      categoryIds: basics.categoryIds,
      primaryCategoryId: basics.primaryCategoryId || basics.categoryIds[0],
      translations: fromTValue(tr, FIELDS),
    };
    if (!editing) {
      create.mutate({
        ...common,
        ...(effectiveSlug ? { slug: effectiveSlug } : {}),
        ...(basics.styleCode.trim() ? { styleCode: basics.styleCode.trim() } : {}),
        ...(basics.brandId ? { brandId: basics.brandId } : {}),
        variants: drafts.map((d) => createBody(d, attrs.data ?? [])),
      });
    } else {
      save.mutate({
        ...common,
        slug: effectiveSlug,
        // the API can't unset a style code (an empty string would collide with other products), so only send it when set
        ...(basics.styleCode.trim() ? { styleCode: basics.styleCode.trim() } : {}),
        brandId: basics.brandId || null,
      });
    }
  };

  const saving = create.isPending || save.isPending;
  const loadError = cats.error ?? brands.error ?? attrs.error;
  const loading = cats.isPending || brands.isPending || attrs.isPending;
  const enTitle = product?.translations.find((t) => t.locale === "en")?.title;

  return (
    <>
      <PageHeader
        title={product ? (enTitle ?? product.slug) : "New product"}
        description={product ? <span className="flex flex-wrap items-center gap-2"><Badge tone={STATUS_TONE[product.status]}>{product.status.toLowerCase()}</Badge><span className="font-mono text-xs">{product.slug}</span></span> : "Fill in the basics, translations and at least one variant. Images are added after the first save."}
        actions={<>
          <Button variant="outline" asChild><Link href="/catalog/products"><ArrowLeft /> All products</Link></Button>
          {editing && <Button variant="outline" onClick={() => setArchiving(true)}><Archive /> Archive</Button>}
        </>}
      />

      {loadError ? (
        <Card><QueryError error={loadError} onRetry={() => { void cats.refetch(); void brands.refetch(); void attrs.refetch(); }} title="Couldn't load the categories, brands or attributes" /></Card>
      ) : loading ? (
        <div className="space-y-4"><Skeleton className="h-64" /><Skeleton className="h-96" /><Skeleton className="h-64" /></div>
      ) : (
        <div className="space-y-6">
          <form onSubmit={submit} noValidate className="space-y-6" aria-label={editing ? "Edit product" : "New product"}>
            {summary && <Alert kind="error" title="Can't save yet">{summary}</Alert>}
            {serverError && <Alert kind="error" title="The server rejected this">{serverError}</Alert>}

            <ProductBasics value={{ ...basics, slug: effectiveSlug }} onChange={setBasic} errors={basicsErrors} brands={brands.data!} categories={categoryOptions} slugPlaceholder="generated-from-title" editing={editing} />

            <Card>
              <CardHeader><div><CardTitle>Translations</CardTitle><CardDescription>English is required and is shown wherever a language has no translation. The dot on a tab shows whether that language has content.</CardDescription></div></CardHeader>
              <CardContent className="space-y-2">
                <TranslationTabs value={tr} onChange={setTr} fields={FIELDS} idPrefix="pt" />
                {trError && <p role="alert" className="text-xs font-medium text-destructive">{trError}</p>}
              </CardContent>
            </Card>

            {!editing && (
              <Card>
                <CardHeader><div><CardTitle>Variants</CardTitle><CardDescription>At least one. Variants are the sellable items — e.g. a T-shirt in Medium / Navy. Stock is set per variant.</CardDescription></div></CardHeader>
                <CardContent>
                  <VariantDraftList drafts={drafts} onChange={setDrafts} errors={variantErrors} attributes={attrs.data!} requestNewValue={requestNewValue} />
                </CardContent>
              </Card>
            )}

            <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-3 rounded-lg border bg-background/95 px-4 py-3 shadow-md backdrop-blur">
              {dirty && <span className="mr-auto text-sm text-amber-700">Unsaved changes to basics &amp; translations</span>}
              {!dirty && editing && <span className="mr-auto text-sm text-muted-foreground">Variants and images save separately, in their own sections.</span>}
              <Button type="submit" loading={saving} disabled={editing && !dirty}>{editing ? "Save product" : "Create product"}</Button>
            </div>
          </form>

          {product && (
            <>
              <VariantsPanel product={product} attributes={attrs.data!} requestNewValue={requestNewValue} onAdjust={setAdjust} onHistory={setHistory} />
              <ProductImages product={product} />
            </>
          )}
          {!product && <ImagesHint />}
        </div>
      )}

      <AttributeValueDialog attribute={valueDialog?.attribute ?? null} onClose={() => setValueDialog(null)} onCreated={(code) => valueDialog?.done(code)} />
      <AdjustStockDialog target={adjust} onClose={() => setAdjust(null)} />
      <MovementsDialog target={history} onClose={() => setHistory(null)} />
      <ConfirmDialog
        open={archiving} onOpenChange={setArchiving} destructive loading={archive.isPending} confirmLabel="Archive product" title={`Archive “${enTitle ?? product?.slug ?? "this product"}”?`}
        description="The product is hidden from the shop and removed from this list. Existing orders keep their record of it."
        onConfirm={() => archive.mutate()}
      />
    </>
  );
}
