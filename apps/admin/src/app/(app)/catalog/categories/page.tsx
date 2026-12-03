"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CornerDownRight, ImageIcon, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { del, reportError } from "@/lib/client-api";
import { assetUrl } from "@/lib/format";
import { toast } from "@/lib/stores";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, EmptyState, PageHeader, Table, TableSkeleton, TBody, TD, TH, THead, TR } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/dialog";
import { CategoryDialog, type CategoryDialogState } from "@/components/catalog/category-dialog";
import { qk, useCategories } from "@/components/catalog/hooks";
import { QueryError, errorMessage } from "@/components/catalog/query-error";
import { flattenCategories, type AdminCategory } from "@/components/catalog/types";

export default function CategoriesPage() {
  const qc = useQueryClient();
  const q = useCategories();
  const rows = useMemo(() => flattenCategories(q.data ?? []), [q.data]);
  const [dialog, setDialog] = useState<CategoryDialogState>({ mode: "closed" });
  const [toDelete, setToDelete] = useState<AdminCategory | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const childCount = (id: string) => (q.data ?? []).filter((c) => c.parentId === id).length;

  const remove = useMutation({
    mutationFn: (id: string) => del(`/admin/categories/${id}`),
    onSuccess: () => {
      toast.success("Category deleted");
      setToDelete(null);
      void qc.invalidateQueries({ queryKey: qk.categories });
    },
    // e.g. 409 "Move or delete the sub-categories first" — keep the dialog open and show it
    onError: (e) => { setDeleteError(errorMessage(e)); reportError(e); },
  });

  return (
    <>
      <PageHeader
        title="Categories"
        description="The shop's navigation tree. Featured categories become the “Popular categories” cards on the home page."
        actions={<Button onClick={() => setDialog({ mode: "create" })}><Plus /> New category</Button>}
      />

      <Card>
        {q.isPending ? <TableSkeleton /> : q.isError ? (
          <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn't load categories" />
        ) : rows.length === 0 ? (
          <EmptyState title="No categories yet" hint="Products must belong to at least one category." action={<Button onClick={() => setDialog({ mode: "create" })}><Plus /> New category</Button>} />
        ) : (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH scope="col">Category</TH>
                <TH scope="col">Slug</TH>
                <TH scope="col" className="text-right">Products</TH>
                <TH scope="col" className="text-right">Order</TH>
                <TH scope="col">Visibility</TH>
                <TH scope="col" className="text-right"><span className="sr-only">Actions</span></TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((r) => {
                const c = r.category;
                return (
                  <TR key={c.id}>
                    <TD>
                      <div className="flex items-center gap-3" style={{ paddingLeft: `${r.depth * 1.5}rem` }}>
                        {r.depth > 0 && <CornerDownRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
                          {c.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={assetUrl(c.imageUrl) ?? ""} alt="" className="h-full w-full object-cover" loading="lazy" />
                          ) : <ImageIcon className="h-4 w-4 text-muted-foreground" aria-hidden />}
                        </span>
                        <button type="button" className="text-left font-semibold hover:underline" onClick={() => setDialog({ mode: "edit", category: c })}>{c.name}</button>
                      </div>
                    </TD>
                    <TD className="font-mono text-xs text-muted-foreground">{c.slug}</TD>
                    <TD className="tnum text-right">{c.productCount}</TD>
                    <TD className="tnum text-right">{c.sortOrder}</TD>
                    <TD>
                      <div className="flex flex-wrap gap-1">
                        <Badge tone={c.isActive ? "green" : "neutral"}>{c.isActive ? "Active" : "Hidden"}</Badge>
                        {c.isFeatured && <Badge tone="blue"><Star className="mr-1 h-3 w-3" aria-hidden />Home #{c.featuredSortOrder}</Badge>}
                      </div>
                    </TD>
                    <TD>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setDialog({ mode: "create", parentId: c.id })} aria-label={`Add a sub-category under ${c.name}`}><Plus /> Sub</Button>
                        <Button variant="ghost" size="icon" onClick={() => setDialog({ mode: "edit", category: c })} aria-label={`Edit ${c.name}`}><Pencil /></Button>
                        <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" onClick={() => { setDeleteError(null); setToDelete(c); }} aria-label={`Delete ${c.name}`}><Trash2 /></Button>
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>

      <CategoryDialog state={dialog} categories={q.data ?? []} onClose={() => setDialog({ mode: "closed" })} />

      <ConfirmDialog
        open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)} destructive loading={remove.isPending} confirmLabel="Delete category"
        title={`Delete “${toDelete?.name ?? ""}”?`}
        description={<p>It disappears from the shop's menus. {toDelete && toDelete.productCount > 0 ? `${toDelete.productCount} product(s) are listed in it — review their categories afterwards.` : ""}</p>}
        onConfirm={() => { if (toDelete) remove.mutate(toDelete.id); }}
      >
        {toDelete && childCount(toDelete.id) > 0 && !deleteError && <Alert kind="warning">This category has {childCount(toDelete.id)} sub-categor{childCount(toDelete.id) === 1 ? "y" : "ies"}. Move or delete them first — the server will refuse otherwise.</Alert>}
        {deleteError && <Alert kind="error" title="Couldn't delete">{deleteError}</Alert>}
      </ConfirmDialog>
    </>
  );
}
