"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ImageIcon, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { get } from "@/lib/client-api";
import { assetUrl, usd } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader, Pagination, Table, TableSkeleton, TBody, TD, TH, THead, TR } from "@/components/ui/data";
import { Input, Select } from "@/components/ui/form";
import { qk, useCategories } from "@/components/catalog/hooks";
import { QueryError } from "@/components/catalog/query-error";
import { STATUS_TONE, flattenCategories, priceRange, type Paged, type ProductListItem } from "@/components/catalog/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

export default function ProductsPage() {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [page, setPage] = useState(1);

  // debounce the search box so we don't query on every keystroke
  useEffect(() => {
    const t = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = { q, status, categoryId, page };
  const list = useQuery({
    queryKey: qk.products(params),
    queryFn: () => {
      const sp = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) sp.set("q", q);
      if (status) sp.set("status", status);
      if (categoryId) sp.set("categoryId", categoryId);
      return get<Paged<ProductListItem>>(`/admin/products?${sp}`);
    },
    placeholderData: keepPreviousData,
  });
  const cats = useCategories();
  const categoryOptions = useMemo(() => flattenCategories(cats.data ?? []), [cats.data]);
  const filtered = !!(q || status || categoryId);

  return (
    <>
      <PageHeader
        title="Products"
        description="Everything sold in the shop. Search by title, style code or SKU."
        actions={<Button asChild><Link href="/catalog/products/new"><Plus /> New product</Link></Button>}
      />

      <Card>
        <div className="grid gap-3 border-b p-4 md:grid-cols-[1fr_12rem_16rem]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input aria-label="Search products" placeholder="Search title, style code or SKU…" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="DRAFT">Draft</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
          <Select aria-label="Filter by category" value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }}>
            <option value="">All categories</option>
            {categoryOptions.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </div>

        {list.isPending ? <TableSkeleton /> : list.isError ? (
          <QueryError error={list.error} onRetry={() => list.refetch()} title="Couldn't load products" />
        ) : list.data.items.length === 0 ? (
          <EmptyState
            title={filtered ? "No products match your filters" : "No products yet"}
            hint={filtered ? "Try a different search or clear the filters." : "Create your first product to start selling."}
            action={filtered
              ? <Button variant="outline" onClick={() => { setSearch(""); setStatus(""); setCategoryId(""); }}>Clear filters</Button>
              : <Button asChild><Link href="/catalog/products/new"><Plus /> New product</Link></Button>}
          />
        ) : (
          <div className={cn("transition-opacity", list.isPlaceholderData && "opacity-60")} aria-busy={list.isPlaceholderData}>
            <Table>
              <THead>
                <TR className="hover:bg-transparent">
                  <TH scope="col" className="w-16"><span className="sr-only">Image</span></TH>
                  <TH scope="col">Product</TH>
                  <TH scope="col">Status</TH>
                  <TH scope="col">Brand</TH>
                  <TH scope="col">Price</TH>
                  <TH scope="col" className="text-right">Variants</TH>
                  <TH scope="col" className="text-right">Stock</TH>
                </TR>
              </THead>
              <TBody>
                {list.data.items.map((p) => (
                  <TR key={p.id}>
                    <TD>
                      <Link href={`/catalog/products/${p.id}`} tabIndex={-1} aria-hidden className="block h-12 w-12 overflow-hidden rounded-md border bg-muted">
                        {p.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={assetUrl(p.image) ?? ""} alt="" className="h-full w-full object-cover" loading="lazy" />
                        ) : <span className="flex h-full w-full items-center justify-center text-muted-foreground"><ImageIcon className="h-5 w-5" /></span>}
                      </Link>
                    </TD>
                    <TD className="max-w-[22rem]">
                      <Link href={`/catalog/products/${p.id}`} className="font-semibold hover:underline">{p.title}</Link>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground"><span className="truncate font-mono">{p.slug}</span>{p.isFeatured && <Badge tone="blue">Featured</Badge>}</div>
                    </TD>
                    <TD><Badge tone={STATUS_TONE[p.status]}>{p.status.charAt(0) + p.status.slice(1).toLowerCase()}</Badge></TD>
                    <TD className="text-muted-foreground">{p.brand ?? "—"}</TD>
                    <TD className="tnum whitespace-nowrap">{priceRange(p.minPrice, p.maxPrice, usd)}</TD>
                    <TD className="tnum text-right">{p.variantCount}</TD>
                    <TD className={cn("tnum text-right font-medium", p.stock === 0 && "text-destructive")}>{p.stock}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
          </div>
        )}
      </Card>
    </>
  );
}
