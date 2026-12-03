"use client";

import { useQuery } from "@tanstack/react-query";
import { Search, Store, Truck, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { MethodLabel, OrderStatusBadge, PaymentStatusBadge } from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, EmptyState, PageHeader, Pagination, TableSkeleton, TBody, TD, TH, THead, TR, Table } from "@/components/ui/data";
import { Input, Select } from "@/components/ui/form";
import { get } from "@/lib/client-api";
import { diliTime, usd } from "@/lib/format";
import type { OrderRow, Paged } from "@/lib/types";

const STATUSES = ["PENDING", "PAID", "PACKING", "READY_FOR_PICKUP", "SHIPPED", "DELIVERED", "CANCELLED"];
const PAY_STATUSES = ["PENDING", "AWAITING_VERIFICATION", "PAID", "FAILED", "REJECTED", "EXPIRED", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"];
const label = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const KEYS = ["status", "paymentStatus", "paymentMethod", "fulfillment", "from", "to", "q", "page"] as const;

/** Filters live in the URL so dashboard cards (and browser back) deep-link into the right slice. */
export function OrdersList() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const f = Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? ""])) as Record<(typeof KEYS)[number], string>;
  const [search, setSearch] = useState(f.q);

  const set = (changes: Partial<Record<(typeof KEYS)[number], string>>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
    if (!("page" in changes)) next.delete("page");
    router.replace(`${pathname}${next.toString() ? `?${next}` : ""}`);
  };
  // debounce the search box
  useEffect(() => {
    if (search === f.q) return;
    const t = setTimeout(() => set({ q: search.trim() }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const qs = new URLSearchParams({ pageSize: "20", ...Object.fromEntries(KEYS.filter((k) => f[k]).map((k) => [k, f[k]])) });
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({ queryKey: ["orders", qs.toString()], queryFn: () => get<Paged<OrderRow>>(`/admin/orders?${qs}`), placeholderData: (p) => p });
  const anyFilter = KEYS.some((k) => k !== "page" && f[k]);

  return (
    <>
      <PageHeader title="Orders" description="Search by order number, customer, phone — or type a customer's pickup code at the counter." />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          <div className="relative sm:col-span-2 lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input aria-label="Search orders" className="pl-9" placeholder="Order #, name, email, phone, pickup code" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select aria-label="Order status" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select>
          <Select aria-label="Payment status" value={f.paymentStatus} onChange={(e) => set({ paymentStatus: e.target.value })}><option value="">Any payment</option>{PAY_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select>
          <Select aria-label="Payment method" value={f.paymentMethod} onChange={(e) => set({ paymentMethod: e.target.value })}><option value="">Any method</option><option value="BANK_TRANSFER_BNCTL">Bank transfer</option><option value="MOSAN">Mosan</option><option value="TPAY">T-Pay</option></Select>
          <Select aria-label="Fulfilment" value={f.fulfillment} onChange={(e) => set({ fulfillment: e.target.value })}><option value="">Pickup & delivery</option><option value="PICKUP">Pickup</option><option value="DELIVERY">Delivery</option></Select>
          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-2">
            <Input type="date" aria-label="Placed from (Dili date)" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} />
            <span className="text-muted-foreground">–</span>
            <Input type="date" aria-label="Placed to (Dili date)" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} />
          </div>
        </div>
        {anyFilter && <div className="mt-3"><Button variant="ghost" size="sm" onClick={() => { setSearch(""); router.replace(pathname); }}><X /> Clear filters</Button></div>}
      </Card>

      <Card className="overflow-hidden">
        {isError && <div className="p-4"><Alert kind="error">{(error as Error).message} <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Retry</Button></Alert></div>}
        {isLoading ? <TableSkeleton /> : data && data.items.length === 0 ? (
          <EmptyState title="No orders match" hint={anyFilter ? "Try removing a filter." : "Orders will appear here as customers check out."} />
        ) : data && (
          <>
            <Table aria-busy={isFetching}>
              <THead><TR><TH>Order</TH><TH>Placed (Dili)</TH><TH>Customer</TH><TH>Fulfilment</TH><TH>Payment</TH><TH>Status</TH><TH className="text-right">Total</TH></TR></THead>
              <TBody>
                {data.items.map((o) => (
                  <TR key={o.id}>
                    <TD><Link href={`/orders/${o.id}`} className="font-semibold text-brand-ink hover:underline">{o.orderNumber}</Link><div className="text-xs text-muted-foreground">{o.itemCount} item{o.itemCount === 1 ? "" : "s"}</div></TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{diliTime(o.placedAt)}</TD>
                    <TD><div className="font-medium">{o.customerName}</div><div className="text-xs text-muted-foreground">{o.customerEmail}</div></TD>
                    <TD><span className="inline-flex items-center gap-1.5">{o.fulfillmentMethod === "PICKUP" ? <Store className="h-4 w-4 text-muted-foreground" aria-hidden /> : <Truck className="h-4 w-4 text-muted-foreground" aria-hidden />}{o.fulfillmentMethod === "PICKUP" ? "Pickup" : o.municipality ?? "Delivery"}</span></TD>
                    <TD><div className="text-xs text-muted-foreground"><MethodLabel method={o.paymentMethod} /></div><PaymentStatusBadge status={o.paymentStatus} /></TD>
                    <TD><div className="flex flex-col items-start gap-1"><OrderStatusBadge status={o.status} />{o.needsRefund && <Badge tone="red">Refund due</Badge>}</div></TD>
                    <TD className="tnum text-right font-semibold">{usd(o.grandTotal)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onPage={(p) => set({ page: String(p) })} />
          </>
        )}
      </Card>
    </>
  );
}
