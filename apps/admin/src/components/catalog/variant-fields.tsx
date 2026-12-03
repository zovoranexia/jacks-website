"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, ToggleField } from "@/components/ui/form";
import { attrName, valueLabel, type Attribute } from "./types";
import type { DraftErrors, VariantDraft } from "./variant-draft";

export type DraftUpdater = (fn: (d: VariantDraft) => VariantDraft) => void;
/** Ask the page to open the "new attribute value" dialog; `done` receives the new value's code. */
export type RequestNewValue = (attribute: Attribute, done: (valueCode: string) => void) => void;

/** The editable fields of one variant. Shared by the create form, the edit cards and the "add variant" card. */
export function VariantFields({ id, draft, onChange, errors, attributes, requestNewValue, showStock }: {
  id: string; draft: VariantDraft; onChange: DraftUpdater; errors: DraftErrors; attributes: Attribute[]; requestNewValue: RequestNewValue; showStock?: boolean;
}) {
  const set = <K extends keyof VariantDraft>(k: K, v: VariantDraft[K]) => onChange((d) => ({ ...d, [k]: v }));
  const setAttr = (code: string, value: string) => onChange((d) => ({ ...d, attrs: { ...d.attrs, [code]: value } }));

  return (
    <div className="space-y-4">
      {attributes.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {attributes.map((a) => {
            const selected = a.values.find((v) => v.code === draft.attrs[a.code]);
            return (
              <Field key={a.code} label={attrName(a)} htmlFor={`${id}-attr-${a.code}`}>
                <div className="flex items-center gap-2">
                  {a.type === "COLOR" && (
                    <span aria-hidden className="h-6 w-6 shrink-0 rounded-full border" style={{ background: selected?.hex ?? "transparent" }} />
                  )}
                  <Select id={`${id}-attr-${a.code}`} value={draft.attrs[a.code] ?? ""} onChange={(e) => setAttr(a.code, e.target.value)}>
                    <option value="">— none —</option>
                    {a.values.map((v) => <option key={v.code} value={v.code}>{valueLabel(v)}</option>)}
                  </Select>
                  <Button size="icon" variant="outline" aria-label={`Add a new ${attrName(a).toLowerCase()} option`} title={`New ${attrName(a).toLowerCase()} option`}
                    onClick={() => requestNewValue(a, (code) => setAttr(a.code, code))}><Plus /></Button>
                </div>
              </Field>
            );
          })}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="SKU" htmlFor={`${id}-sku`} required error={errors.sku} className="lg:col-span-2">
          <Input id={`${id}-sku`} value={draft.sku} maxLength={64} onChange={(e) => set("sku", e.target.value)} aria-invalid={!!errors.sku} className="font-mono" />
        </Field>
        <Field label="Barcode" htmlFor={`${id}-barcode`} error={errors.barcode}>
          <Input id={`${id}-barcode`} value={draft.barcode} maxLength={64} onChange={(e) => set("barcode", e.target.value)} aria-invalid={!!errors.barcode} />
        </Field>
        <Field label="Weight (g)" htmlFor={`${id}-weight`} error={errors.weightGrams}>
          <Input id={`${id}-weight`} inputMode="numeric" value={draft.weightGrams} onChange={(e) => set("weightGrams", e.target.value)} aria-invalid={!!errors.weightGrams} />
        </Field>
        <Field label="Price (USD)" htmlFor={`${id}-price`} required error={errors.price}>
          <Input id={`${id}-price`} inputMode="decimal" placeholder="29.90" value={draft.price} onChange={(e) => set("price", e.target.value)} aria-invalid={!!errors.price} />
        </Field>
        <Field label="Compare-at price" htmlFor={`${id}-compare`} error={errors.compareAtPrice} hint="Optional “was” price, shown crossed out.">
          <Input id={`${id}-compare`} inputMode="decimal" value={draft.compareAtPrice} onChange={(e) => set("compareAtPrice", e.target.value)} aria-invalid={!!errors.compareAtPrice} />
        </Field>
        <Field label="Cost price" htmlFor={`${id}-cost`} error={errors.costPrice} hint="Internal only.">
          <Input id={`${id}-cost`} inputMode="decimal" value={draft.costPrice} onChange={(e) => set("costPrice", e.target.value)} aria-invalid={!!errors.costPrice} />
        </Field>
        <Field label="Low-stock alert at" htmlFor={`${id}-low`} required error={errors.lowStockThreshold} hint="Units available.">
          <Input id={`${id}-low`} inputMode="numeric" value={draft.lowStockThreshold} onChange={(e) => set("lowStockThreshold", e.target.value)} aria-invalid={!!errors.lowStockThreshold} />
        </Field>
        {showStock && (
          <Field label="Initial stock" htmlFor={`${id}-stock`} required error={errors.stockOnHand} hint="Units on hand now.">
            <Input id={`${id}-stock`} inputMode="numeric" value={draft.stockOnHand} onChange={(e) => set("stockOnHand", e.target.value)} aria-invalid={!!errors.stockOnHand} />
          </Field>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <ToggleField id={`${id}-track`} label="Track inventory" hint="Stop selling at zero." checked={draft.trackInventory} onCheckedChange={(v) => set("trackInventory", v)} />
        <ToggleField id={`${id}-backorder`} label="Allow backorder" hint="Keep selling at zero." checked={draft.allowBackorder} onCheckedChange={(v) => set("allowBackorder", v)} />
        <ToggleField id={`${id}-active`} label="Active" hint="Hidden from the shop when off." checked={draft.isActive} onCheckedChange={(v) => set("isActive", v)} />
      </div>
    </div>
  );
}
