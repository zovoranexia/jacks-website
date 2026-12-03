"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Boxes, CircleDollarSign, Minus, PackageCheck, ReceiptText, Store, Truck, Webhook } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, Skeleton, TBody, TD, TH, THead, TR, Table } from "@/components/ui/data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { get } from "@/lib/client-api";
import { addDays, diliToday, METHOD_LABEL, titleCase, usd } from "@/lib/format";
import { useAuth } from "@/lib/stores";
import type { Overview, Queues } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ChartCard, FULFIL_COLOR, HBars, METHOD_COLOR, monthLabel, RevenueBars, shortDate, SplitBar } from "./charts";

// ---------------------------------------------------------------- date range (always Dili calendar days)
type Preset = "today" | "7d" | "30d" | "month" | "lastmonth" | "custom";
function rangeFor(p: Exclude<Preset, "custom">): { from: string; to: string } {
  const to = diliToday();
  const [y, m] = to.split("-").map(Number) as [number, number];
  if (p === "today") return { from: to, to };
  if (p === "7d") return { from: addDays(to, -6), to };
  if (p === "30d") return { from: addDays(to, -29), to };
  if (p === "month") return { from: `${y}-${String(m).padStart(2, "0")}-01`, to };
  const first = new Date(Date.UTC(y, m - 2, 1));
  const last = new Date(Date.UTC(y, m - 1, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}
const PRESETS: { id: Exclude<Preset, "custom">; label: string }[] = [
  { id: "today", label: "Today" }, { id: "7d", label: "7 days" }, { id: "30d", label: "30 days" }, { id: "month", label: "This month" }, { id: "lastmonth", label: "Last month" },
];

function Delta({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-xs text-muted-foreground">no prior sales</span>;
  if (pct === 0) return <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground"><Minus className="h-3 w-3" /> 0% vs previous</span>;
  const up = pct > 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-semibold", up ? "text-brand-ink" : "text-destructive")}>
      {up ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}{up ? "+" : ""}{pct}% <span className="font-normal text-muted-foreground">vs previous</span>
    </span>
  );
}

function Kpi({ label, value, sub, loading }: { label: string; value: string; sub?: React.ReactNode; loading?: boolean }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      {loading ? <Skeleton className="mt-2 h-8 w-28" /> : <p className="tnum mt-1 text-2xl font-bold tracking-tight">{value}</p>}
      <div className="mt-1 min-h-4">{!loading && sub}</div>
    </Card>
  );
}

// ---------------------------------------------------------------- "what needs doing now"
function QueueGrid({ q, role }: { q: Queues; role: string }) {
  const finance = role === "SUPER_ADMIN" || role === "FINANCE_STAFF";
  const manage = role === "SUPER_ADMIN" || role === "STORE_MANAGER";
  const items = [
    finance && { label: "Slips to verify", n: q.slipsAwaitingVerification, href: "/payments", icon: ReceiptText, urgent: q.slipsAwaitingVerification > 0, hint: "BNCTL transfers waiting for Finance" },
    { label: "Orders to pack", n: q.ordersToPack, href: "/orders?status=PAID", icon: PackageCheck, urgent: q.ordersToPack > 0, hint: "Paid, not yet shipped or ready" },
    { label: "Ready for pickup", n: q.readyForPickup, href: "/orders?status=READY_FOR_PICKUP", icon: Store, hint: "Waiting at Timor Plaza" },
    { label: "In transit", n: q.inTransit, href: "/orders?status=SHIPPED", icon: Truck, hint: "Shipped, not yet delivered" },
    { label: "Awaiting payment", n: q.awaitingPayment, href: "/orders?status=PENDING", icon: CircleDollarSign, hint: "Unpaid orders (auto-cancel after 24 h)" },
    finance && { label: "Needs refund", n: q.needsRefund, href: "/orders?status=CANCELLED&paymentStatus=PAID", icon: AlertTriangle, urgent: q.needsRefund > 0, hint: "Cancelled after payment" },
    finance && { label: "Webhook failures (24 h)", n: q.webhookFailures24h, href: "/payments?tab=webhooks", icon: Webhook, urgent: q.webhookFailures24h > 0, hint: "Mosan / T-Pay callbacks that failed" },
    (manage || role === "FULFILLMENT_STAFF") && { label: "Low stock", n: q.lowStockCount, href: "/catalog/inventory", icon: Boxes, urgent: q.lowStockCount > 0, hint: "At or below the reorder level" },
  ].filter(Boolean) as { label: string; n: number; href: string; icon: typeof Boxes; urgent?: boolean; hint: string }[];

  return (
    <section aria-labelledby="queues-h">
      <h2 id="queues-h" className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Needs your attention</h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {items.map(({ label, n, href, icon: Icon, urgent, hint }) => (
          <li key={label}>
            <Link href={href} className={cn("group flex h-full items-center gap-3 rounded-xl border bg-card p-4 shadow-sm transition-colors hover:border-ink", urgent && "border-amber-300 bg-amber-50/60")}>
              <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", urgent ? "bg-amber-100 text-amber-900" : "bg-secondary text-muted-foreground")}><Icon className="h-5 w-5" aria-hidden /></span>
              <span className="min-w-0 flex-1"><span className="tnum block text-2xl font-bold leading-none">{n}</span><span className="mt-1 block truncate text-sm font-medium">{label}</span><span className="block truncate text-xs text-muted-foreground">{hint}</span></span>
              <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------- page
export function Dashboard() {
  const role = useAuth((s) => s.user!.role);
  const canSeeMoney = role !== "FULFILLMENT_STAFF";
  const [preset, setPreset] = useState<Preset>("30d");
  const [custom, setCustom] = useState(rangeFor("30d"));
  const range = preset === "custom" ? custom : rangeFor(preset);
  const validRange = range.from <= range.to && range.to <= diliToday();

  const queues = useQuery({ queryKey: ["analytics", "queues"], queryFn: () => get<Queues>("/admin/analytics/queues"), refetchInterval: 60_000 });
  const overview = useQuery({
    queryKey: ["analytics", "overview", range.from, range.to],
    queryFn: () => get<Overview>(`/admin/analytics/overview?from=${range.from}&to=${range.to}`),
    enabled: canSeeMoney && validRange,
  });
  const o = overview.data;
  const days = o?.range.days ?? 0;

  const methodData = useMemo(() => (o?.paymentMethods ?? []).map((m) => ({ name: METHOD_LABEL[m.method] ?? m.method, value: Number(m.amount), key: m.method, sub: `${m.payments} payment${m.payments === 1 ? "" : "s"}` })), [o]);
  const statusData = useMemo(() => [...(o?.ordersByStatus ?? [])].sort((a, b) => b.count - a.count).map((s) => ({ name: titleCase(s.status), value: s.count })), [o]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">{canSeeMoney ? <>All figures in <b>USD</b> · days and months follow <b>Dili time</b> (UTC+9)</> : "Your work queue"}</p>
        </div>
        {canSeeMoney && (
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Date range" className="inline-flex rounded-lg bg-muted p-1">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" aria-pressed={preset === p.id} onClick={() => setPreset(p.id)}
                  className={cn("h-8 rounded-md px-3 text-sm font-medium transition-colors", preset === p.id ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>{p.label}</button>
              ))}
              <button type="button" aria-pressed={preset === "custom"} onClick={() => { setCustom(range); setPreset("custom"); }}
                className={cn("h-8 rounded-md px-3 text-sm font-medium transition-colors", preset === "custom" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>Custom</button>
            </div>
            {preset === "custom" && (
              <div className="flex items-center gap-2">
                <Input type="date" aria-label="From" className="w-36" value={custom.from} max={custom.to} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
                <span className="text-muted-foreground">–</span>
                <Input type="date" aria-label="To" className="w-36" value={custom.to} min={custom.from} max={diliToday()} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
              </div>
            )}
          </div>
        )}
      </div>

      {queues.data && <QueueGrid q={queues.data} role={role} />}
      {queues.isError && <Alert kind="error">Couldn&apos;t load the work queues. <Button variant="link" className="h-auto p-0" onClick={() => queues.refetch()}>Retry</Button></Alert>}

      {canSeeMoney && (
        <>
          {!validRange && <Alert kind="warning">Choose a valid range (From must be on or before To, and not in the future).</Alert>}
          {overview.isError && <Alert kind="error">{(overview.error as Error).message} <Button variant="link" className="h-auto p-0" onClick={() => overview.refetch()}>Retry</Button></Alert>}

          <section aria-label="Key figures" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <Kpi loading={overview.isLoading} label="Revenue" value={usd(o?.totals.revenue)} sub={o && <Delta pct={o.totals.change.revenuePct} />} />
            <Kpi loading={overview.isLoading} label="Orders" value={String(o?.totals.orders ?? 0)} sub={o && <Delta pct={o.totals.change.ordersPct} />} />
            <Kpi loading={overview.isLoading} label="Avg order value" value={usd(o?.totals.averageOrderValue)} />
            <Kpi loading={overview.isLoading} label="Items sold" value={String(o?.totals.itemsSold ?? 0)} />
            <Kpi loading={overview.isLoading} label="New customers" value={String(o?.totals.newCustomers ?? 0)} />
            <Kpi loading={overview.isLoading} label="Refunds" value={usd(o?.totals.refunds)} sub={<span className="text-xs text-muted-foreground">recorded in period</span>} />
          </section>

          {o && (
            <p className="-mt-4 text-sm text-muted-foreground" data-testid="today-line">
              Today in Dili ({o.today.date}): <b className="tnum text-foreground">{usd(o.today.revenue)}</b> from <b className="tnum text-foreground">{o.today.orders}</b> paid order{o.today.orders === 1 ? "" : "s"}.
              {" "}Revenue counts paid orders that weren&apos;t cancelled afterwards.
            </p>
          )}

          <div className="grid gap-6 xl:grid-cols-3">
            <ChartCard className="xl:col-span-2" title="Revenue by day" description={o ? `${shortDate(o.range.from)} – ${shortDate(o.range.to)} · ${days} day${days === 1 ? "" : "s"}` : undefined}
              table={{ head: ["Date (Dili)", "Orders", "Revenue"], rows: (o?.revenueByDay ?? []).map((d) => [d.date, d.orders, usd(d.revenue)]) }}>
              {overview.isLoading ? <Skeleton className="h-full" /> : o && <RevenueBars data={o.revenueByDay} xKey="date" xFormat={shortDate} tooltipTitle={shortDate} />}
            </ChartCard>

            <ChartCard title="Payment methods" description="Paid amount by method"
              table={{ head: ["Method", "Payments", "Amount"], rows: (o?.paymentMethods ?? []).map((m) => [METHOD_LABEL[m.method] ?? m.method, m.payments, usd(m.amount)]) }}>
              {overview.isLoading ? <Skeleton className="h-full" /> : <HBars data={methodData} format={(v) => usd(v)} colorFor={(k) => METHOD_COLOR[k] ?? "#4E7A00"} />}
            </ChartCard>

            <ChartCard className="xl:col-span-2" title="Revenue by month" description="Last 12 months (Dili calendar months)"
              table={{ head: ["Month", "Orders", "Revenue"], rows: (o?.revenueByMonth ?? []).map((m) => [m.month, m.orders, usd(m.revenue)]) }}>
              {overview.isLoading ? <Skeleton className="h-full" /> : o && <RevenueBars data={o.revenueByMonth} xKey="month" xFormat={monthLabel} tooltipTitle={monthLabel} />}
            </ChartCard>

            <ChartCard title="Orders by status" description="Orders placed in the period"
              table={{ head: ["Status", "Orders"], rows: statusData.map((s) => [s.name, s.value]) }}>
              {overview.isLoading ? <Skeleton className="h-full" /> : <HBars data={statusData} format={(v) => String(v)} />}
            </ChartCard>

            <ChartCard title="Pickup vs delivery" description="Revenue by fulfilment method" height={120}
              table={{ head: ["Method", "Orders", "Revenue"], rows: (o?.fulfillment ?? []).map((f) => [titleCase(f.method), f.orders, usd(f.revenue)]) }}>
              {overview.isLoading ? <Skeleton className="h-full" /> : <SplitBar format={(v) => usd(v)} parts={(o?.fulfillment ?? []).map((f) => ({ key: f.method, label: titleCase(f.method), value: Number(f.revenue), color: FULFIL_COLOR[f.method] ?? "#4E7A00" }))} />}
            </ChartCard>

            <Card className="xl:col-span-2">
              <CardHeader><div><CardTitle>Top products</CardTitle><CardDescription>By revenue in the period</CardDescription></div><Button asChild variant="ghost" size="sm"><Link href="/catalog/products">All products <ArrowRight /></Link></Button></CardHeader>
              <CardContent className="px-0 pb-2">
                {overview.isLoading ? <div className="space-y-2 px-5"><Skeleton className="h-9" /><Skeleton className="h-9" /><Skeleton className="h-9" /></div> : !o?.topProducts.length ? <EmptyState title="No sales in this period" /> : (
                  <Table>
                    <THead><TR><TH className="w-8">#</TH><TH>Product</TH><TH className="text-right">Units</TH><TH className="text-right">Revenue</TH></TR></THead>
                    <TBody>{o.topProducts.map((p, i) => {
                      const max = Number(o.topProducts[0]!.revenue) || 1;
                      return (
                        <TR key={p.productId}>
                          <TD className="tnum text-muted-foreground">{i + 1}</TD>
                          <TD><div className="font-medium">{p.title}</div><div className="mt-1 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full" style={{ width: `${(Number(p.revenue) / max) * 100}%`, background: "#4E7A00" }} /></div></TD>
                          <TD className="tnum text-right">{p.units}</TD><TD className="tnum text-right font-semibold">{usd(p.revenue)}</TD>
                        </TR>
                      );
                    })}</TBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><div><CardTitle>Low stock</CardTitle><CardDescription>Lowest first</CardDescription></div><Button asChild variant="ghost" size="sm"><Link href="/catalog/inventory">Manage <ArrowRight /></Link></Button></CardHeader>
              <CardContent>
                {!queues.data ? <Skeleton className="h-32" /> : !queues.data.lowStock.length ? <EmptyState title="Everything is well stocked" /> : (
                  <ul className="divide-y">
                    {queues.data.lowStock.map((v) => (
                      <li key={v.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <span className="min-w-0"><span className="block truncate font-medium">{v.productTitle ?? v.sku}</span><span className="block truncate text-xs text-muted-foreground">{v.sku}</span></span>
                        <span className={cn("tnum shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold", v.available <= 0 ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-900")}>{v.available <= 0 ? "Out" : `${v.available} left`}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
