"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { FlashSaleDialog, type FlashSale } from "@/components/marketing/flash-sale-dialog";
import { DeleteConfirm, QueryBoundary, StatusBadge } from "@/components/settings/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader } from "@/components/ui/data";
import { del, get } from "@/lib/client-api";
import { diliTime, usd } from "@/lib/format";
import { toast } from "@/lib/stores";

export default function FlashSalesPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<FlashSale | "new" | null>(null);
  const [deleting, setDeleting] = useState<FlashSale | null>(null);
  const list = useQuery({ queryKey: ["flash-sales"], queryFn: () => get<FlashSale[]>("/admin/flash-sales") });

  return (
    <div>
      <PageHeader
        title="Flash sales"
        description="Time-limited sale prices on specific product variants. Prices apply automatically while a sale is live."
        actions={<Button onClick={() => setEditing("new")}><Plus /> New flash sale</Button>}
      />
      <QueryBoundary
        q={list} isEmpty={(d) => d.length === 0} rows={3}
        empty={<Card><EmptyState title="No flash sales yet" hint="Create a sale, pick variants and set their sale prices." action={<Button onClick={() => setEditing("new")}><Plus /> New flash sale</Button>} /></Card>}
      >
        {(sales) => (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sales.map((s) => {
              const sold = s.items.reduce((n, i) => n + i.quantitySold, 0);
              return (
                <Card key={s.id}>
                  <CardHeader>
                    <div className="min-w-0">
                      <CardTitle className="truncate">{s.title}</CardTitle>
                      <p className="mt-1.5 text-xs text-muted-foreground">{diliTime(s.startsAt)} → {diliTime(s.endsAt)}</p>
                    </div>
                    <StatusBadge status={s.status} />
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-sm"><span className="font-semibold tnum">{s.items.length}</span> item{s.items.length === 1 ? "" : "s"} · <span className="font-semibold tnum">{sold}</span> unit{sold === 1 ? "" : "s"} sold</p>
                    {s.items.length > 0 && (
                      <ul className="space-y-1 text-xs text-muted-foreground">
                        {s.items.slice(0, 3).map((i) => <li key={i.id} className="truncate">{i.productTitle} · <span className="line-through">{usd(i.regularPrice)}</span> <span className="font-semibold text-foreground">{usd(i.salePrice)}</span></li>)}
                        {s.items.length > 3 && <li>+ {s.items.length - 3} more</li>}
                      </ul>
                    )}
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditing(s)}><Pencil /> Edit</Button>
                      <Button variant="ghost" size="sm" onClick={() => setDeleting(s)} aria-label={`Delete ${s.title}`}><Trash2 /> Delete</Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </QueryBoundary>

      {editing && <FlashSaleDialog sale={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <DeleteConfirm
        target={deleting} onClose={() => setDeleting(null)} title={`Delete "${deleting?.title ?? "flash sale"}"?`}
        description="The sale and its prices are removed. If any units already sold at sale prices, the server refuses; disable the sale instead."
        run={() => del(`/admin/flash-sales/${deleting!.id}`)}
        done={() => { void qc.invalidateQueries({ queryKey: ["flash-sales"] }); toast.success("Flash sale deleted"); }}
      />
    </div>
  );
}
