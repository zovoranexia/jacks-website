"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { get } from "@/lib/client-api";
import { usd } from "@/lib/format";
import { errMessage, useDebounced } from "../settings/common";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/data";
import { Input } from "../ui/form";

export interface VariantHit {
  id: string; sku: string; productSlug: string; productTitle: string; options: string; price: string; stockOnHand: number; stockReserved: number;
}

/** Type-ahead over GET /admin/variants/search (min. 2 characters). `taken` ids are shown as already added. */
export function VariantPicker({ taken, onPick }: { taken: Set<string>; onPick: (v: VariantHit) => void }) {
  const [text, setText] = useState("");
  const term = useDebounced(text.trim(), 300);
  const enabled = term.length >= 2;
  const res = useQuery({ queryKey: ["variant-search", term], enabled, queryFn: () => get<VariantHit[]>(`/admin/variants/search?q=${encodeURIComponent(term)}`) });

  return (
    <div className="space-y-2">
      <Input aria-label="Search products or SKUs to add" placeholder="Search by product name or SKU (min. 2 characters)…" value={text} onChange={(e) => setText(e.target.value)} />
      {enabled && (
        <div className="max-h-56 overflow-y-auto rounded-md border bg-background">
          {res.isFetching && !res.data ? (
            <div className="space-y-2 p-3"><Skeleton className="h-8" /><Skeleton className="h-8" /></div>
          ) : res.isError ? (
            <p role="alert" className="p-3 text-sm text-destructive">{errMessage(res.error)} <button type="button" className="underline" onClick={() => void res.refetch()}>Retry</button></p>
          ) : !res.data?.length ? (
            <p className="p-3 text-sm text-muted-foreground">No matching variants.</p>
          ) : (
            <ul>
              {res.data.map((v) => {
                const added = taken.has(v.id);
                return (
                  <li key={v.id} className="flex items-center justify-between gap-3 border-b px-3 py-2 last:border-0">
                    <div className="min-w-0 text-sm">
                      <p className="truncate font-medium">{v.productTitle}{v.options && <span className="font-normal text-muted-foreground"> · {v.options}</span>}</p>
                      <p className="text-xs text-muted-foreground"><span className="font-mono">{v.sku}</span> · {usd(v.price)} · {v.stockOnHand - v.stockReserved} available</p>
                    </div>
                    <Button variant="outline" size="sm" disabled={added} onClick={() => onPick(v)} aria-label={`Add ${v.productTitle} ${v.sku}`}>
                      <Plus /> {added ? "Added" : "Add"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
