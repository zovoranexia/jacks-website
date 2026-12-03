"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { History, PackagePlus, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { del, patch, post } from "@/lib/client-api";
import { toast } from "@/lib/stores";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { invalidateStock, qk } from "./hooks";
import { errorMessage } from "./query-error";
import type { Attribute, ProductDetail, ProductVariant, StockTarget } from "./types";
import { createBody, draftFromVariant, emptyDraft, fingerprint, hasErrors, updateBody, validateDraft, type DraftErrors, type VariantDraft } from "./variant-draft";
import { VariantFields, type DraftUpdater, type RequestNewValue } from "./variant-fields";

// ====================================================================== create mode (nothing saved yet)
export function VariantDraftList({ drafts, onChange, errors, attributes, requestNewValue }: {
  drafts: VariantDraft[]; onChange: (d: VariantDraft[]) => void; errors: Record<string, DraftErrors>; attributes: Attribute[]; requestNewValue: RequestNewValue;
}) {
  const update = (key: string): DraftUpdater => (fn) => onChange(drafts.map((d) => (d.key === key ? fn(d) : d)));
  return (
    <div className="space-y-3">
      {drafts.map((d, i) => (
        <div key={d.key} className="rounded-lg border bg-background p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Variant {i + 1}{d.sku.trim() && <span className="ml-2 font-mono text-xs font-normal text-muted-foreground">{d.sku.trim()}</span>}</h3>
            <Button variant="ghost" size="sm" disabled={drafts.length === 1} onClick={() => onChange(drafts.filter((x) => x.key !== d.key))} aria-label={`Remove variant ${i + 1}`}>
              <Trash2 /> Remove
            </Button>
          </div>
          <VariantFields id={`nv-${d.key}`} draft={d} onChange={update(d.key)} errors={errors[d.key] ?? {}} attributes={attributes} requestNewValue={requestNewValue} showStock />
        </div>
      ))}
      <Button variant="outline" onClick={() => onChange([...drafts, { ...emptyDraft(), price: drafts[drafts.length - 1]?.price ?? "" }])}><Plus /> Add another variant</Button>
    </div>
  );
}

// ====================================================================== edit mode
export function VariantsPanel({ product, attributes, requestNewValue, onAdjust, onHistory }: {
  product: ProductDetail; attributes: Attribute[]; requestNewValue: RequestNewValue; onAdjust: (t: StockTarget) => void; onHistory: (t: StockTarget) => void;
}) {
  const [adding, setAdding] = useState(false);
  const title = product.translations.find((t) => t.locale === "en")?.title;
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Variants &amp; stock</CardTitle>
          <CardDescription>Each size/colour combination is a variant with its own SKU, price and stock. Variants save individually.</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => setAdding(true)} disabled={adding}><Plus /> Add variant</Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {product.variants.map((v) => (
          // keyed on the saved fields so a successful save (or another editor's change) resets the draft, but a stock adjustment doesn't
          <VariantCard key={`${v.id}:${fingerprint(draftFromVariant(v))}`} variant={v} product={product} attributes={attributes} requestNewValue={requestNewValue}
            onAdjust={() => onAdjust({ id: v.id, sku: v.sku, title, stockOnHand: v.stockOnHand, stockReserved: v.stockReserved })}
            onHistory={() => onHistory({ id: v.id, sku: v.sku, title, stockOnHand: v.stockOnHand, stockReserved: v.stockReserved })} />
        ))}
        {adding && <NewVariantCard product={product} attributes={attributes} requestNewValue={requestNewValue} onDone={() => setAdding(false)} />}
        {product.variants.length === 0 && !adding && <Alert kind="warning" title="No variants">A product needs at least one active variant before it can go live.</Alert>}
      </CardContent>
    </Card>
  );
}

function StockSummary({ v }: { v: ProductVariant }) {
  const low = v.trackInventory && v.available <= v.lowStockThreshold;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
      <span><span className="text-muted-foreground">Available </span><strong className={cn("tnum", low && "text-destructive")}>{v.available}</strong></span>
      <span><span className="text-muted-foreground">On hand </span><strong className="tnum">{v.stockOnHand}</strong></span>
      <span><span className="text-muted-foreground">Reserved </span><strong className="tnum">{v.stockReserved}</strong></span>
      {low && <Badge tone="red">Low stock</Badge>}
      {!v.isActive && <Badge>Inactive</Badge>}
    </div>
  );
}

function VariantCard({ variant, product, attributes, requestNewValue, onAdjust, onHistory }: {
  variant: ProductVariant; product: ProductDetail; attributes: Attribute[]; requestNewValue: RequestNewValue; onAdjust: () => void; onHistory: () => void;
}) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState(() => draftFromVariant(variant));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dirty = fingerprint(draft) !== fingerprint(draftFromVariant(variant));
  const otherSkus = product.variants.filter((x) => x.id !== variant.id).map((x) => x.sku);

  const save = useMutation({
    mutationFn: () => patch<ProductDetail>(`/admin/variants/${variant.id}`, updateBody(draft, attributes)),
    onSuccess: (p) => {
      toast.success(`Saved ${draft.sku.trim()}`);
      qc.setQueryData(qk.product(product.id), p);
      void qc.invalidateQueries({ queryKey: ["admin", "products"] });
    },
    onError: (e) => setApiError(errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => del(`/admin/variants/${variant.id}`),
    onSuccess: () => {
      toast.success(`Deleted ${variant.sku}`);
      setConfirmDelete(false);
      void qc.invalidateQueries({ queryKey: qk.product(product.id) });
      invalidateStock(qc);
    },
    onError: (e) => setApiError(errorMessage(e)),
  });

  const onSave = () => {
    setApiError(null);
    const e = validateDraft(draft, { creating: false, otherSkus });
    setErrors(e);
    if (!hasErrors(e)) save.mutate();
  };

  return (
    <div className="rounded-lg border bg-background p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="font-mono text-sm font-semibold">{variant.sku}</h3>
          <StockSummary v={variant} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onAdjust}><SlidersHorizontal /> Adjust stock</Button>
          <Button variant="ghost" size="sm" onClick={onHistory}><History /> History</Button>
        </div>
      </div>

      <VariantFields id={`v-${variant.id}`} draft={draft} onChange={(fn) => setDraft(fn)} errors={errors} attributes={attributes} requestNewValue={requestNewValue} />

      {apiError && <Alert kind="error" className="mt-3" title="Couldn't save this variant">{apiError}</Alert>}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)} aria-label={`Delete variant ${variant.sku}`}><Trash2 /> Delete</Button>
        <div className="flex items-center gap-3">
          {dirty && <span className="text-xs text-amber-700">Unsaved changes</span>}
          {dirty && <Button variant="ghost" size="sm" onClick={() => { setDraft(draftFromVariant(variant)); setErrors({}); setApiError(null); }}>Discard</Button>}
          <Button size="sm" onClick={onSave} loading={save.isPending} disabled={!dirty}>Save variant</Button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete} onOpenChange={setConfirmDelete} destructive loading={remove.isPending} confirmLabel="Delete variant" title={`Delete ${variant.sku}?`}
        description={<>
          <p>The variant disappears from the shop and from customers' carts. Past orders keep their record of it.</p>
          {product.variants.length <= 1 && <p className="mt-2 font-medium text-amber-700">This is the product's only variant — a product with no variants can't be sold.</p>}
        </>}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}

function NewVariantCard({ product, attributes, requestNewValue, onDone }: { product: ProductDetail; attributes: Attribute[]; requestNewValue: RequestNewValue; onDone: () => void }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<VariantDraft>(() => ({ ...emptyDraft(), price: product.variants[0]?.price ?? "" }));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [apiError, setApiError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => post<ProductDetail>(`/admin/products/${product.id}/variants`, createBody(draft, attributes)),
    onSuccess: (p) => {
      toast.success(`Added ${draft.sku.trim()}`);
      qc.setQueryData(qk.product(product.id), p);
      invalidateStock(qc);
      onDone();
    },
    onError: (e) => setApiError(errorMessage(e)),
  });

  const onCreate = () => {
    setApiError(null);
    const e = validateDraft(draft, { creating: true, otherSkus: product.variants.map((v) => v.sku) });
    setErrors(e);
    if (!hasErrors(e)) create.mutate();
  };

  return (
    <div className="rounded-lg border-2 border-dashed border-brand bg-brand-soft/30 p-4">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><PackagePlus className="h-4 w-4" aria-hidden /> New variant</h3>
      <VariantFields id="new-variant" draft={draft} onChange={(fn) => setDraft(fn)} errors={errors} attributes={attributes} requestNewValue={requestNewValue} showStock />
      {apiError && <Alert kind="error" className="mt-3" title="Couldn't add this variant">{apiError}</Alert>}
      <div className="mt-4 flex justify-end gap-2 border-t pt-3">
        <Button variant="outline" size="sm" onClick={onDone}>Cancel</Button>
        <Button size="sm" onClick={onCreate} loading={create.isPending}>Add variant</Button>
      </div>
    </div>
  );
}
