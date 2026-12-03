"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { ApiError, del, patch, post, reportError } from "@/lib/client-api";
import { diliLocalToIso, isoToDiliLocal, usd } from "@/lib/format";
import { toast } from "@/lib/stores";
import { englishError, fromTValue, toTValue, TranslationTabs, type TField, type TValue } from "../translation-tabs";
import { FormDialog, INT_RE, MONEY_RE, toCents, TranslationNote } from "../settings/common";
import { Button } from "../ui/button";
import { Table, TBody, TD, TH, THead, TR } from "../ui/data";
import { ConfirmDialog } from "../ui/dialog";
import { Field, Input, ToggleField } from "../ui/form";
import { VariantPicker, type VariantHit } from "./variant-picker";

export interface FlashSale {
  id: string; slug: string; startsAt: string; endsAt: string; isActive: boolean; status: "LIVE" | "SCHEDULED" | "ENDED" | "DISABLED"; title: string;
  translations: { locale: string; title: string; description: string | null }[];
  items: { id: string; variantId: string; sku: string; productSlug: string; productTitle: string; regularPrice: string; salePrice: string; quantityLimit: number | null; quantitySold: number }[];
}

const FIELDS: TField[] = [
  { key: "title", label: "Title", required: true, maxLength: 120 },
  { key: "description", label: "Description", type: "textarea", rows: 3, maxLength: 500 },
];

interface Row { variantId: string; sku: string; title: string; options: string; regularPrice: string; salePrice: string; quantityLimit: string; sold: number; saved: boolean }

export function FlashSaleDialog({ sale, onClose }: { sale: FlashSale | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [tr, setTr] = useState<TValue>(() => toTValue(sale?.translations, FIELDS));
  const [sched, setSched] = useState({ startsAt: isoToDiliLocal(sale?.startsAt), endsAt: isoToDiliLocal(sale?.endsAt) });
  const [isActive, setIsActive] = useState(sale?.isActive ?? true);
  const [rows, setRows] = useState<Row[]>(() =>
    (sale?.items ?? []).map((i) => ({ variantId: i.variantId, sku: i.sku, title: i.productTitle, options: "", regularPrice: i.regularPrice, salePrice: i.salePrice, quantityLimit: i.quantityLimit?.toString() ?? "", sold: i.quantitySold, saved: true })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Row | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const taken = useMemo(() => new Set(rows.map((r) => r.variantId)), [rows]);

  const setRow = (id: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.variantId === id ? { ...r, ...p } : r)));
  const add = (v: VariantHit) =>
    setRows((rs) => [...rs, { variantId: v.id, sku: v.sku, title: v.productTitle, options: v.options, regularPrice: v.price, salePrice: "", quantityLimit: "", sold: 0, saved: false }]);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => (sale ? patch(`/admin/flash-sales/${sale.id}`, body) : post("/admin/flash-sales", body)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["flash-sales"] });
      toast.success(sale ? "Flash sale updated" : "Flash sale created");
      onClose();
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't save the flash sale"),
  });

  const removeNow = async () => {
    if (!removing || !sale) return;
    setRemoveBusy(true);
    try {
      await del(`/admin/flash-sales/${sale.id}/items/${removing.variantId}`);
      setRows((rs) => rs.filter((r) => r.variantId !== removing.variantId));
      void qc.invalidateQueries({ queryKey: ["flash-sales"] });
      toast.success("Item removed from the sale");
    } catch (e) {
      reportError(e); // 409 when units were already sold at this price
    } finally {
      setRemoveBusy(false);
      setRemoving(null);
    }
  };

  const submit = () => {
    const err: Record<string, string> = {};
    const en = englishError(tr, FIELDS);
    if (en) err.tr = en;
    if (!sched.startsAt || !sched.endsAt) err.sched = "Start and end are required";
    else if (sched.endsAt <= sched.startsAt) err.sched = "The end must be after the start";
    for (const r of rows) {
      const sp = r.salePrice.trim();
      if (!MONEY_RE.test(sp) || toCents(sp) <= 0) err[`p-${r.variantId}`] = "Enter a sale price";
      else if (toCents(sp) >= toCents(r.regularPrice)) err[`p-${r.variantId}`] = `Must be below ${usd(r.regularPrice)}`;
      const ql = r.quantityLimit.trim();
      if (ql && (!INT_RE.test(ql) || Number(ql) < 1)) err[`q-${r.variantId}`] = "Whole number ≥ 1";
      else if (ql && Number(ql) < r.sold) err[`q-${r.variantId}`] = `Below units sold (${r.sold})`;
    }
    setErrors(err);
    setServerError(null);
    if (Object.keys(err).length) return;
    const body: Record<string, unknown> = {
      startsAt: diliLocalToIso(sched.startsAt), endsAt: diliLocalToIso(sched.endsAt), isActive,
      translations: fromTValue(tr, FIELDS),
      items: rows.map((r) => ({ variantId: r.variantId, salePrice: r.salePrice.trim(), quantityLimit: r.quantityLimit.trim() ? Number(r.quantityLimit) : null })),
    };
    save.mutate(body);
  };

  return (
    <>
      <FormDialog title={sale ? "Edit flash sale" : "New flash sale"} wide saving={save.isPending} error={serverError} onClose={onClose} onSubmit={submit} submitLabel={sale ? "Save changes" : "Create flash sale"}>
        <div className="space-y-1.5">
          <TranslationTabs idPrefix="fs" value={tr} onChange={setTr} fields={FIELDS} />
          {err(errors.tr)}
          <TranslationNote />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starts (Dili time)" required htmlFor="fs-starts">
            <Input id="fs-starts" type="datetime-local" value={sched.startsAt} onChange={(e) => setSched({ ...sched, startsAt: e.target.value })} />
          </Field>
          <Field label="Ends (Dili time)" required htmlFor="fs-ends" error={errors.sched}>
            <Input id="fs-ends" type="datetime-local" value={sched.endsAt} onChange={(e) => setSched({ ...sched, endsAt: e.target.value })} aria-invalid={!!errors.sched} />
          </Field>
        </div>
        <ToggleField id="fs-active" label="Active" hint="Switch off to hide the sale without deleting it." checked={isActive} onCheckedChange={setIsActive} />

        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Items on sale</h3>
          <VariantPicker taken={taken} onPick={add} />
          {rows.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">No items yet. Search above to add product variants.</p>
          ) : (
            <div className="rounded-md border">
              <Table>
                <THead>
                  <TR><TH>Product</TH><TH>Regular</TH><TH>Sale price</TH><TH>Qty limit</TH><TH>Sold</TH><TH><span className="sr-only">Remove</span></TH></TR>
                </THead>
                <TBody>
                  {rows.map((r) => (
                    <TR key={r.variantId}>
                      <TD>
                        <div className="max-w-[14rem] truncate font-medium">{r.title}</div>
                        <div className="text-xs text-muted-foreground"><span className="font-mono">{r.sku}</span>{r.options && ` · ${r.options}`}{!r.saved && " · not saved yet"}</div>
                      </TD>
                      <TD className="tnum">{usd(r.regularPrice)}</TD>
                      <TD className="min-w-[8rem]">
                        <Input aria-label={`Sale price for ${r.sku}`} inputMode="decimal" value={r.salePrice} onChange={(e) => setRow(r.variantId, { salePrice: e.target.value })} aria-invalid={!!errors[`p-${r.variantId}`]} placeholder="0.00" />
                        {errors[`p-${r.variantId}`] && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{errors[`p-${r.variantId}`]}</p>}
                      </TD>
                      <TD className="min-w-[6rem]">
                        <Input aria-label={`Quantity limit for ${r.sku}`} inputMode="numeric" value={r.quantityLimit} onChange={(e) => setRow(r.variantId, { quantityLimit: e.target.value })} aria-invalid={!!errors[`q-${r.variantId}`]} placeholder="None" />
                        {errors[`q-${r.variantId}`] && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{errors[`q-${r.variantId}`]}</p>}
                      </TD>
                      <TD className="tnum">{r.sold}</TD>
                      <TD>
                        <Button variant="ghost" size="icon" aria-label={`Remove ${r.sku} from the sale`}
                          onClick={() => (r.saved ? setRemoving(r) : setRows((rs) => rs.filter((x) => x.variantId !== r.variantId)))}><Trash2 /></Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
          <p className="text-xs text-muted-foreground">Sale prices must be below the variant&apos;s regular price. Items that already sold units can&apos;t be removed.</p>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={!!removing} onOpenChange={(v) => { if (!v && !removeBusy) setRemoving(null); }} title="Remove item from the sale?"
        description={removing && <>Remove <span className="font-mono">{removing.sku}</span> now. This takes effect immediately, separately from the Save button below.</>}
        confirmLabel="Remove" destructive loading={removeBusy} onConfirm={removeNow}
      />
    </>
  );
}

const err = (m?: string) => (m ? <p role="alert" className="text-xs font-medium text-destructive">{m}</p> : null);
