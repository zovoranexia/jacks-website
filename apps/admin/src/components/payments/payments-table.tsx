"use client";

import { useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PaymentActions } from "@/components/payments/payment-actions";
import { MethodLabel, PaymentStatusBadge } from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, DL, EmptyState, Pagination, Skeleton, TableSkeleton, TBody, TD, TH, THead, TR, Table } from "@/components/ui/data";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/form";
import { get } from "@/lib/client-api";
import { diliTime, titleCase, usd } from "@/lib/format";
import type { Paged, PaymentDetail, PaymentRow } from "@/lib/types";

const STATUSES = ["PENDING", "AWAITING_VERIFICATION", "PAID", "FAILED", "REJECTED", "EXPIRED", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"];

function PaymentDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: p, isLoading, isError, error, refetch } = useQuery({ queryKey: ["payment", id], queryFn: () => get<PaymentDetail>(`/admin/payments/${id}`), enabled: !!id });
  const refunded = (p?.refunds ?? []).filter((r) => r.status !== "FAILED").reduce((s, r) => s + Number(r.amount), 0).toFixed(2);
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide>
        <DialogHeader><DialogTitle>Payment {p?.reference ?? ""}</DialogTitle><DialogDescription>Full status history, refunds and the order it belongs to.</DialogDescription></DialogHeader>
        {isLoading && <Skeleton className="h-64" />}
        {isError && <Alert kind="error">{(error as Error).message} <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Retry</Button></Alert>}
        {p && (
          <div className="space-y-5">
            <DL rows={[
              ["Order", <Link key="o" className="text-brand-ink hover:underline" href={`/orders/${p.order.id}`}>{p.order.orderNumber}</Link>], ["Customer", `${p.order.customerName} · ${p.order.customerEmail}`],
              ["Method", <MethodLabel key="m" method={p.method} />], ["Mode", <Badge key="md">{p.mode}</Badge>], ["Status", <PaymentStatusBadge key="s" status={p.status} />],
              ["Amount", <span key="a" className="tnum font-bold">{usd(p.amount)}</span>], ["Provider txn", p.providerTransactionId ? <span key="t" className="font-mono text-xs">{p.providerTransactionId}</span> : null],
              ["Customer phone", p.customerPhone], ["Created", diliTime(p.createdAt)], ["Paid", p.paidAt ? diliTime(p.paidAt) : null], ["Failure", p.failureReason],
            ]} />
            <PaymentActions payment={p} refunded={refunded} onDone={() => refetch()} />
            {p.refunds.length > 0 && (
              <section><h3 className="mb-2 text-sm font-semibold">Refunds</h3>
                <ul className="space-y-1 text-sm">{p.refunds.map((r) => <li key={r.id} className="flex justify-between gap-3 rounded-md bg-muted px-3 py-2"><span>{r.reason ?? "—"} <span className="text-xs text-muted-foreground">({diliTime(r.createdAt)})</span></span><span className="tnum font-semibold">{usd(r.amount)}</span></li>)}</ul>
              </section>
            )}
            <section><h3 className="mb-2 text-sm font-semibold">History</h3>
              <ol className="space-y-2 border-l pl-4 text-sm">
                {p.events.map((e) => <li key={e.id}><p className="font-medium">{e.fromStatus ? `${titleCase(e.fromStatus)} → ` : ""}{titleCase(e.toStatus)} <span className="ml-1 text-xs font-normal text-muted-foreground">{titleCase(e.source)}</span></p>{e.note && <p className="text-muted-foreground">{e.note}</p>}<p className="text-xs text-muted-foreground">{diliTime(e.createdAt)}</p></li>)}
              </ol>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** All payments, optionally locked to one status (the "mobile money awaiting verification" tab). */
export function PaymentsTable({ lockedStatus, lockedMethods, initialQuery = "" }: { lockedStatus?: string; lockedMethods?: boolean; initialQuery?: string }) {
  const [f, setF] = useState({ status: "", method: "", from: "", to: "", q: initialQuery });
  const [search, setSearch] = useState(initialQuery);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => { setF((x) => ({ ...x, q: search.trim() })); setPage(1); }, 350); return () => clearTimeout(t); }, [search]);

  const status = lockedStatus ?? f.status;
  const qs = new URLSearchParams({ page: String(page), pageSize: "20" });
  if (status) qs.set("status", status);
  if (f.method) qs.set("method", f.method);
  for (const k of ["from", "to", "q"] as const) if (f[k]) qs.set(k, f[k]);
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["payments", qs.toString()], queryFn: () => get<Paged<PaymentRow>>(`/admin/payments?${qs}`), placeholderData: (p) => p,
  });
  // mobile-money tab shows Mosan / T-Pay only (bank slips live in the slip queue)
  const items = lockedMethods ? (data?.items ?? []).filter((p) => p.method !== "BANK_TRANSFER_BNCTL") : (data?.items ?? []);
  const set = (c: Partial<typeof f>) => { setF({ ...f, ...c }); setPage(1); };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input aria-label="Search payments" className="pl-9" placeholder="Reference, provider txn id, customer email" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {!lockedStatus && <Select aria-label="Payment status" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">Any status</option>{STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select>}
          {!lockedMethods && <Select aria-label="Payment method" value={f.method} onChange={(e) => set({ method: e.target.value })}><option value="">Any method</option><option value="BANK_TRANSFER_BNCTL">Bank transfer</option><option value="MOSAN">Mosan</option><option value="TPAY">T-Pay</option></Select>}
          {lockedMethods && <Select aria-label="Payment method" value={f.method} onChange={(e) => set({ method: e.target.value })}><option value="">Mosan & T-Pay</option><option value="MOSAN">Mosan</option><option value="TPAY">T-Pay</option></Select>}
          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-1">
            <Input type="date" aria-label="From (Dili date)" value={f.from} onChange={(e) => set({ from: e.target.value })} /><span className="text-muted-foreground">–</span><Input type="date" aria-label="To (Dili date)" value={f.to} onChange={(e) => set({ to: e.target.value })} />
          </div>
        </div>
        {(f.status || f.method || f.from || f.to || search) && <div className="mt-3"><Button variant="ghost" size="sm" onClick={() => { setSearch(""); setF({ status: "", method: "", from: "", to: "", q: "" }); }}><X /> Clear filters</Button></div>}
      </Card>

      <Card className="overflow-hidden">
        {isError && <div className="p-4"><Alert kind="error">{(error as Error).message} <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Retry</Button></Alert></div>}
        {isLoading ? <TableSkeleton /> : items.length === 0 ? <EmptyState title="No payments found" hint={lockedStatus ? "Nothing is waiting for manual verification." : "Try changing the filters."} /> : (
          <>
            <Table>
              <THead><TR><TH>Reference</TH><TH>Order</TH><TH>Method</TH><TH>Status</TH><TH>Created (Dili)</TH><TH className="text-right">Amount</TH></TR></THead>
              <TBody>
                {items.map((p) => (
                  <TR key={p.id} className="cursor-pointer" onClick={() => setOpen(p.id)}>
                    <TD><button className="font-mono text-xs font-semibold text-brand-ink hover:underline" onClick={(e) => { e.stopPropagation(); setOpen(p.id); }}>{p.reference}</button>{p.providerTransactionId && <div className="font-mono text-[11px] text-muted-foreground">{p.providerTransactionId}</div>}</TD>
                    <TD><div className="font-medium">{p.order.orderNumber}</div><div className="text-xs text-muted-foreground">{p.order.customerName}</div></TD>
                    <TD><MethodLabel method={p.method} /> <Badge className="ml-1">{p.mode}</Badge></TD>
                    <TD><PaymentStatusBadge status={p.status} />{p.failureReason && <div className="mt-0.5 max-w-48 truncate text-xs text-muted-foreground" title={p.failureReason}>{p.failureReason}</div>}</TD>
                    <TD className="whitespace-nowrap text-muted-foreground">{diliTime(p.createdAt)}</TD>
                    <TD className="tnum text-right font-semibold">{usd(p.amount)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            {data && <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onPage={setPage} />}
          </>
        )}
      </Card>
      <PaymentDialog id={open} onClose={() => setOpen(null)} />
    </div>
  );
}
