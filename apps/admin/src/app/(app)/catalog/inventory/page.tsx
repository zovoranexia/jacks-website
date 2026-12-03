"use client";

import { useQuery } from "@tanstack/react-query";
import { History, Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { get } from "@/lib/client-api";
import { usd } from "@/lib/format";
import { useAuth } from "@/lib/stores";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader, Table, TableSkeleton, TBody, TD, TH, THead, TR } from "@/components/ui/data";
import { Input } from "@/components/ui/form";
import { qk } from "@/components/catalog/hooks";
import { QueryError } from "@/components/catalog/query-error";
import { AdjustStockDialog, MovementsDialog } from "@/components/catalog/stock-dialogs";
import type { StockTarget } from "@/components/catalog/types";

interface LowStockRow {
  id: string;
  sku: string;
  productId: string;
  productTitle: string | null;
  stockOnHand: number;
  stockReserved: number;
  lowStockThreshold: number;
  available: number;
}
interface SearchRow {
  id: string;
  sku: string;
  productSlug: string;
  productTitle: string;
  options: string;
  price: string;
  stockOnHand: number;
  stockReserved: number;
}

function RowActions({ onAdjust, onHistory, sku }: { onAdjust: () => void; onHistory: () => void; sku: string }) {
  return (
    <div className="flex justify-end gap-1">
      <Button variant="outline" size="sm" onClick={onAdjust} aria-label={`Adjust stock for ${sku}`}><SlidersHorizontal /> Adjust</Button>
      <Button variant="ghost" size="sm" onClick={onHistory} aria-label={`Stock history for ${sku}`}><History /> History</Button>
    </div>
  );
}

const Num = ({ n, bad }: { n: number; bad?: boolean }) => <TD className={cn("tnum text-right", bad && "font-semibold text-destructive")}>{n}</TD>;

export default function InventoryPage() {
  const role = useAuth((s) => s.user?.role);
  // GET /admin/variants/search is limited to managers by the API; fulfilment staff get the low-stock report only
  const canSearch = role === "SUPER_ADMIN" || role === "STORE_MANAGER";

  const [adjust, setAdjust] = useState<StockTarget | null>(null);
  const [history, setHistory] = useState<StockTarget | null>(null);

  return (
    <>
      <PageHeader title="Inventory" description="Spot what's running low, correct counts after a delivery or stock-take, and see every stock movement." />
      <div className="space-y-6">
        <LowStock onAdjust={setAdjust} onHistory={setHistory} />
        {canSearch ? <VariantSearch onAdjust={setAdjust} onHistory={setHistory} /> : (
          <Alert kind="info" title="Looking for a specific item?">Use the filter above to find a variant in the low-stock report. Searching the whole catalogue is available to store managers.</Alert>
        )}
      </div>
      <AdjustStockDialog target={adjust} onClose={() => setAdjust(null)} />
      <MovementsDialog target={history} onClose={() => setHistory(null)} />
    </>
  );
}

// ====================================================================== (a) low-stock report
function LowStock({ onAdjust, onHistory }: { onAdjust: (t: StockTarget) => void; onHistory: (t: StockTarget) => void }) {
  const q = useQuery({ queryKey: qk.lowStock, queryFn: () => get<LowStockRow[]>("/admin/inventory/low-stock") });
  const [filter, setFilter] = useState("");
  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (q.data ?? []).filter((r) => !f || r.sku.toLowerCase().includes(f) || (r.productTitle ?? "").toLowerCase().includes(f));
  }, [q.data, filter]);

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Low stock</CardTitle>
          <CardDescription>Live, tracked variants whose available units (on hand minus reserved) are at or below their alert level — lowest first.</CardDescription>
        </div>
        {q.data && q.data.length > 0 && (
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input aria-label="Filter the low-stock report" placeholder="Filter by SKU or product…" className="pl-9" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
        )}
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {q.isPending ? <TableSkeleton rows={5} /> : q.isError ? (
          <QueryError error={q.error} onRetry={() => q.refetch()} title="Couldn't load the low-stock report" />
        ) : q.data.length === 0 ? (
          <EmptyState title="Nothing is running low" hint="Every tracked variant is above its alert level." />
        ) : rows.length === 0 ? (
          <EmptyState title="No matches" hint="No low-stock variant matches that filter." />
        ) : (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH scope="col">Product</TH><TH scope="col">SKU</TH>
                <TH scope="col" className="text-right">Available</TH><TH scope="col" className="text-right">On hand</TH>
                <TH scope="col" className="text-right">Reserved</TH><TH scope="col" className="text-right">Alert at</TH>
                <TH scope="col"><span className="sr-only">Actions</span></TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((r) => {
                const target: StockTarget = { id: r.id, sku: r.sku, title: r.productTitle ?? undefined, stockOnHand: r.stockOnHand, stockReserved: r.stockReserved };
                return (
                  <TR key={r.id}>
                    <TD className="font-medium">{r.productTitle ?? "—"}</TD>
                    <TD className="font-mono text-xs">{r.sku}</TD>
                    <TD className="tnum text-right"><Badge tone={r.available <= 0 ? "red" : "amber"}>{r.available <= 0 ? `${r.available} · out` : r.available}</Badge></TD>
                    <Num n={r.stockOnHand} /><Num n={r.stockReserved} /><Num n={r.lowStockThreshold} />
                    <TD><RowActions sku={r.sku} onAdjust={() => onAdjust(target)} onHistory={() => onHistory(target)} /></TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

// ====================================================================== (b) variant search
function VariantSearch({ onAdjust, onHistory }: { onAdjust: (t: StockTarget) => void; onHistory: (t: StockTarget) => void }) {
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setTerm(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);
  const enabled = term.length >= 2;
  const q = useQuery({ queryKey: qk.variantSearch(term), queryFn: () => get<SearchRow[]>(`/admin/variants/search?q=${encodeURIComponent(term)}`), enabled });

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Find a variant</CardTitle>
          <CardDescription>Search by SKU or product name (at least 2 characters). Shows up to 20 active variants.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 px-0 pb-0">
        <div className="relative px-5">
          <Search className="pointer-events-none absolute left-8 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input aria-label="Search variants by SKU or product name" placeholder="e.g. JK-HCC or Cushion" className="pl-9" value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
        {!enabled ? (
          <p className="px-5 pb-5 text-sm text-muted-foreground">{input.trim().length === 1 ? "Keep typing — at least 2 characters." : "Type a SKU or product name to see its stock."}</p>
        ) : q.isPending ? <TableSkeleton rows={3} /> : q.isError ? (
          <QueryError error={q.error} onRetry={() => q.refetch()} title="Search failed" />
        ) : q.data.length === 0 ? (
          <EmptyState title={`Nothing found for “${term}”`} hint="Check the spelling, or try part of the SKU." />
        ) : (
          <Table>
            <THead>
              <TR className="hover:bg-transparent">
                <TH scope="col">Product</TH><TH scope="col">SKU</TH><TH scope="col">Options</TH><TH scope="col" className="text-right">Price</TH>
                <TH scope="col" className="text-right">On hand</TH><TH scope="col" className="text-right">Reserved</TH><TH scope="col" className="text-right">Available</TH>
                <TH scope="col"><span className="sr-only">Actions</span></TH>
              </TR>
            </THead>
            <TBody>
              {q.data.map((r) => {
                const available = r.stockOnHand - r.stockReserved;
                const target: StockTarget = { id: r.id, sku: r.sku, title: r.productTitle, stockOnHand: r.stockOnHand, stockReserved: r.stockReserved };
                return (
                  <TR key={r.id}>
                    <TD className="font-medium">{r.productTitle}</TD>
                    <TD className="font-mono text-xs">{r.sku}</TD>
                    <TD className="text-muted-foreground">{r.options || "—"}</TD>
                    <TD className="tnum text-right">{usd(r.price)}</TD>
                    <Num n={r.stockOnHand} /><Num n={r.stockReserved} /><Num n={available} bad={available <= 0} />
                    <TD><RowActions sku={r.sku} onAdjust={() => onAdjust(target)} onHistory={() => onHistory(target)} /></TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
