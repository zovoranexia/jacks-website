"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImageIcon, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { del, reportError } from "@/lib/client-api";
import { assetUrl } from "@/lib/format";
import { toast } from "@/lib/stores";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader, Table, TableSkeleton, TBody, TD, TH, THead, TR } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/dialog";
import { BrandDialog, type BrandDialogState } from "@/components/catalog/brand-dialog";
import { qk, useBrands } from "@/components/catalog/hooks";
import { QueryError } from "@/components/catalog/query-error";
import type { AdminBrand } from "@/components/catalog/types";

export default function BrandsPage() {
  const qc = useQueryClient();
  const q = useBrands();
  const [dialog, setDialog] = useState<BrandDialogState>({ mode: "closed" });
  const [toDelete, setToDelete] = useState<AdminBrand | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) => del(`/admin/brands/${id}`),
    onSuccess: () => {
      toast.success("Brand deleted");
      setToDelete(null);
      void qc.invalidateQueries({ queryKey: qk.brands });
      void qc.invalidateQueries({ queryKey: ["admin", "products"] });
    },
    onError: (e) => reportError(e),
  });

  return (
    <>
      <PageHeader title="Brands" description="Makers and labels you stock. Pick a brand on each product to enable brand filters in the shop." actions={<Button onClick={() => setDialog({ mode: "create" })}><Plus /> New brand</Button>} />

      <Card>
        {q.isPending ? <TableSkeleton rows={5} /> : q.isError ? (
          <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn't load brands" />
        ) : q.data.length === 0 ? (
          <EmptyState title="No brands yet" hint="Brands are optional — add one if you stock labelled products." action={<Button onClick={() => setDialog({ mode: "create" })}><Plus /> New brand</Button>} />
        ) : (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH scope="col">Brand</TH>
                <TH scope="col">Slug</TH>
                <TH scope="col">Languages</TH>
                <TH scope="col">Status</TH>
                <TH scope="col" className="text-right"><span className="sr-only">Actions</span></TH>
              </TR>
            </THead>
            <TBody>
              {q.data.map((b) => (
                <TR key={b.id}>
                  <TD>
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
                        {b.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={assetUrl(b.logoUrl) ?? ""} alt="" className="h-full w-full object-contain" loading="lazy" />
                        ) : <ImageIcon className="h-4 w-4 text-muted-foreground" aria-hidden />}
                      </span>
                      <button type="button" className="text-left font-semibold hover:underline" onClick={() => setDialog({ mode: "edit", brand: b })}>{b.name}</button>
                    </div>
                  </TD>
                  <TD className="font-mono text-xs text-muted-foreground">{b.slug}</TD>
                  <TD className="tnum text-muted-foreground">{b.translations.filter((t) => t.description).length} with description</TD>
                  <TD><Badge tone={b.isActive ? "green" : "neutral"}>{b.isActive ? "Active" : "Inactive"}</Badge></TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => setDialog({ mode: "edit", brand: b })} aria-label={`Edit ${b.name}`}><Pencil /></Button>
                      <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => setToDelete(b)} aria-label={`Delete ${b.name}`}><Trash2 /></Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <BrandDialog state={dialog} onClose={() => setDialog({ mode: "closed" })} />

      <ConfirmDialog
        open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)} destructive loading={remove.isPending} confirmLabel="Delete brand" title={`Delete “${toDelete?.name ?? ""}”?`}
        description="The brand is removed from this list and the shop's filters. Products that use it are not changed — reassign them from their own pages if needed."
        onConfirm={() => { if (toDelete) remove.mutate(toDelete.id); }}
      />
    </>
  );
}
