"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Ban, CheckCircle2, Circle, ExternalLink, PackageCheck, Save, Send, Store, Truck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PaymentActions } from "@/components/payments/payment-actions";
import { MethodLabel, OrderStatusBadge, PaymentStatusBadge } from "@/components/status-badges";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, CardContent, CardHeader, CardTitle, DL, Skeleton, TBody, TD, TH, THead, TR, Table } from "@/components/ui/data";
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/form";
import { get, patch, reportError } from "@/lib/client-api";
import { assetUrl, diliTime, usd } from "@/lib/format";
import { toast, useAuth } from "@/lib/stores";
import type { OrderDetail } from "@/lib/types";

const label = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const ACTION: Record<string, { text: string; icon: typeof Send }> = {
  PACKING: { text: "Start packing", icon: PackageCheck },
  READY_FOR_PICKUP: { text: "Ready for pickup", icon: Store },
  SHIPPED: { text: "Mark shipped", icon: Truck },
  DELIVERED: { text: "Mark delivered", icon: CheckCircle2 },
};

export function OrderDetailView({ id }: { id: string }) {
  const qc = useQueryClient();
  const role = useAuth((s) => s.user?.role);
  const canFulfil = role === "SUPER_ADMIN" || role === "STORE_MANAGER" || role === "FULFILLMENT_STAFF";
  const canCancelPaid = role === "SUPER_ADMIN" || role === "STORE_MANAGER";
  const { data: o, isLoading, isError, error, refetch } = useQuery({ queryKey: ["order", id], queryFn: () => get<OrderDetail>(`/admin/orders/${id}`) });

  const [ship, setShip] = useState(false);
  const [shipForm, setShipForm] = useState({ carrier: "", trackingNumber: "" });
  const [cancel, setCancel] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => { if (o) setNote(o.internalNote ?? ""); }, [o?.internalNote]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = () => { qc.invalidateQueries({ queryKey: ["order", id] }); qc.invalidateQueries({ queryKey: ["orders"] }); qc.invalidateQueries({ queryKey: ["analytics"] }); };
  const move = useMutation({
    mutationFn: (v: { status: string; note?: string; carrier?: string; trackingNumber?: string }) => patch(`/admin/orders/${id}/status`, v),
    onSuccess: (_, v) => { toast.success(`Order moved to "${label(v.status)}"`); setShip(false); setCancel(false); refresh(); },
    onError: (e) => reportError(e),
  });
  const saveNote = useMutation({ mutationFn: () => patch(`/admin/orders/${id}/note`, { internalNote: note }), onSuccess: () => { toast.success("Note saved"); refresh(); }, onError: (e) => reportError(e) });

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-24" /><Skeleton className="h-72" /></div>;
  if (isError || !o) return <Alert kind="error" title="Couldn't load this order">{(error as Error)?.message} <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Retry</Button></Alert>;

  const forward = o.nextStatuses.filter((s) => s !== "CANCELLED");
  const canCancel = o.nextStatuses.includes("CANCELLED") && (o.status === "PENDING" ? canFulfil : canCancelPaid);
  const paid = o.status !== "PENDING";

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href="/orders"><ArrowLeft /> All orders</Link></Button>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3"><h1 className="text-2xl font-bold tracking-tight">{o.orderNumber}</h1><OrderStatusBadge status={o.status} /><PaymentStatusBadge status={o.paymentStatus} /></div>
          <p className="mt-1 text-sm text-muted-foreground">Placed {diliTime(o.placedAt)} (Dili){o.paidAt && <> · paid {diliTime(o.paidAt)}</>}</p>
        </div>
        {canFulfil && (
          <div className="flex flex-wrap gap-2">
            {forward.map((s) => {
              const A = ACTION[s]; const Icon = A?.icon ?? Send;
              return <Button key={s} onClick={() => (s === "SHIPPED" ? setShip(true) : move.mutate({ status: s }))} loading={move.isPending && move.variables?.status === s}><Icon /> {A?.text ?? label(s)}</Button>;
            })}
            {canCancel && <Button variant="outline" onClick={() => setCancel(true)}><Ban /> Cancel order</Button>}
          </div>
        )}
      </div>

      {o.needsRefund && (
        <Alert kind="warning" title="Refund due">
          This order was cancelled after the customer paid. Finance must send the money back and record it on the payment below.
        </Alert>
      )}
      {o.status === "PENDING" && o.expiresAt && <Alert kind="info">Awaiting payment — unpaid orders are cancelled automatically at {diliTime(o.expiresAt)} (Dili) and their stock is released.</Alert>}
      {o.cancelReason && <Alert kind="error" title="Cancelled">{o.cancelReason}</Alert>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Items</CardTitle></CardHeader>
            <CardContent className="px-0 pb-2">
              <Table>
                <THead><TR><TH>Product</TH><TH className="text-right">Price</TH><TH className="text-right">Qty</TH><TH className="text-right">Total</TH></TR></THead>
                <TBody>
                  {o.items.map((i) => (
                    <TR key={i.id}>
                      <TD><div className="flex items-center gap-3">
                        {assetUrl(i.imageUrl) ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={assetUrl(i.imageUrl)!} alt="" className="h-12 w-10 rounded object-cover" /> : <div className="h-12 w-10 rounded bg-muted" aria-hidden />}
                        <div><div className="font-medium">{i.title}</div><div className="text-xs text-muted-foreground">{i.variantLabel ? `${i.variantLabel} · ` : ""}{i.sku}</div></div>
                      </div></TD>
                      <TD className="tnum text-right">{usd(i.unitPrice)}</TD><TD className="tnum text-right">{i.quantity}</TD><TD className="tnum text-right font-semibold">{usd(i.lineTotal)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Payments</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {o.payments.length === 0 && <p className="text-sm text-muted-foreground">No payment was needed (fully covered by Rewards points / discount).</p>}
              {o.payments.map((p) => (
                <div key={p.id} className="space-y-3 rounded-lg border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-semibold"><MethodLabel method={p.method} /></span><PaymentStatusBadge status={p.status} /><Badge>{p.mode}</Badge></div>
                    <span className="tnum text-lg font-bold">{usd(p.amount)}</span>
                  </div>
                  <DL rows={[["Reference", <span key="r" className="font-mono text-xs">{p.reference}</span>], ["Provider txn", p.providerTransactionId ? <span key="t" className="font-mono text-xs">{p.providerTransactionId}</span> : null], ["Created", diliTime(p.createdAt)], ["Paid", p.paidAt ? diliTime(p.paidAt) : null]]} />
                  <div className="flex flex-wrap items-center gap-2">
                    {p.proofs.length > 0 && <Button asChild size="sm" variant="outline"><Link href={`/payments?tab=slips&q=${o.orderNumber}`}><ExternalLink /> {p.proofs.length} slip{p.proofs.length === 1 ? "" : "s"} · {p.proofs.map((x) => label(x.status)).join(", ")}</Link></Button>}
                    <PaymentActions payment={p} onDone={refresh} />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Timeline</CardTitle></CardHeader>
            <CardContent>
              <ol className="space-y-4">
                {o.timeline.map((t, i) => (
                  <li key={i} className="flex gap-3">
                    {t.internal ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden /> : i === o.timeline.length - 1 ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-ink" aria-hidden /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/60" aria-hidden />}
                    <div className="text-sm"><p className="font-semibold">{label(t.to)}{t.internal && <span className="ml-2 text-xs font-normal text-amber-700">internal</span>}</p>{t.note && <p className="text-muted-foreground">{t.note}</p>}<p className="text-xs text-muted-foreground">{diliTime(t.at)}</p></div>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Customer</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <DL rows={[["Name", o.contact.name], ["Email", <a key="e" className="text-brand-ink hover:underline" href={`mailto:${o.contact.email}`}>{o.contact.email}</a>], ["Phone", <a key="p" className="hover:underline" href={`tel:${o.contact.phone}`}>{o.contact.phone}</a>], ["Account", o.customerAccount ? `${o.customerAccount.firstName} ${o.customerAccount.lastName}` : <Badge key="g">Guest</Badge>]]} />
              {o.customerNote && <div className="rounded-md bg-muted p-3 text-sm"><p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Customer note</p>{o.customerNote}</div>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>{o.fulfillmentMethod === "PICKUP" ? "Pickup" : "Delivery"}</CardTitle></CardHeader>
            <CardContent>
              {o.pickup && (
                <div className="space-y-3">
                  <p className="text-sm">{o.pickup.store?.name}<br /><span className="text-muted-foreground">{o.pickup.store?.addressLine}</span></p>
                  <div className="rounded-lg bg-ink p-4 text-center text-white"><p className="text-xs uppercase tracking-widest text-white/60">Pickup code</p><p className="font-mono text-3xl font-extrabold tracking-[0.25em] text-brand">{o.pickup.pickupCode}</p></div>
                  <p className="text-xs text-muted-foreground">Ask for the code (and a photo ID) at the counter. {o.pickup.ready ? "Customer has been told it's ready." : "Mark the order ready to notify the customer."}</p>
                </div>
              )}
              {o.delivery && (
                <div className="space-y-2">
                  <DL rows={[["Recipient", o.delivery.recipientName], ["Phone", o.delivery.phone], ["Address", o.delivery.addressLine], ["Landmark", o.delivery.landmark], ["Municipality", o.delivery.municipality?.name], ["Carrier", o.delivery.carrier], ["Tracking", o.delivery.trackingNumber]]} />
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Totals</CardTitle></CardHeader>
            <CardContent>
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="tnum">{usd(o.totals.subtotal)}</dd></div>
                {Number(o.totals.discount) > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Promo {o.discountCode && <Badge className="ml-1">{o.discountCode}</Badge>}</dt><dd className="tnum text-brand-ink">−{usd(o.totals.discount)}</dd></div>}
                {Number(o.totals.rewardDiscount) > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Rewards ({o.points.redeemed} pts)</dt><dd className="tnum text-brand-ink">−{usd(o.totals.rewardDiscount)}</dd></div>}
                <div className="flex justify-between"><dt className="text-muted-foreground">{o.delivery ? "Delivery" : "Pickup"}</dt><dd className="tnum">{usd(o.totals.shipping)}</dd></div>
                <div className="flex items-baseline justify-between border-t pt-2 text-base"><dt className="font-semibold">Total (USD)</dt><dd className="tnum text-xl font-bold">{usd(o.totals.grandTotal)}</dd></div>
              </dl>
              {o.points.earned > 0 && <p className="mt-3 text-xs text-muted-foreground">Customer earns {o.points.earned} Rewards points when paid.</p>}
            </CardContent>
          </Card>

          {canFulfil && (
            <Card>
              <CardHeader><CardTitle>Internal note</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Textarea aria-label="Internal note" rows={4} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Only visible to staff" />
                <Button size="sm" variant="outline" loading={saveNote.isPending} disabled={note === (o.internalNote ?? "")} onClick={() => saveNote.mutate()}><Save /> Save note</Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Dialog open={ship} onOpenChange={setShip}>
        <DialogContent>
          <DialogHeader><DialogTitle>Mark as shipped</DialogTitle><DialogDescription>The customer is emailed with the tracking number if you add one.</DialogDescription></DialogHeader>
          <Field label="Carrier" htmlFor="carrier"><Input id="carrier" value={shipForm.carrier} maxLength={80} onChange={(e) => setShipForm({ ...shipForm, carrier: e.target.value })} placeholder="e.g. local courier" /></Field>
          <Field label="Tracking number" htmlFor="tracking"><Input id="tracking" value={shipForm.trackingNumber} maxLength={120} onChange={(e) => setShipForm({ ...shipForm, trackingNumber: e.target.value })} /></Field>
          <DialogFooter><Button variant="outline" onClick={() => setShip(false)}>Cancel</Button><Button loading={move.isPending} onClick={() => move.mutate({ status: "SHIPPED", carrier: shipForm.carrier.trim() || undefined, trackingNumber: shipForm.trackingNumber.trim() || undefined })}>Mark shipped</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog open={cancel} onOpenChange={setCancel} destructive title={`Cancel ${o.orderNumber}?`} confirmLabel="Cancel order" loading={move.isPending}
        description={paid ? <>This order is <b>paid</b>. Stock goes back on the shelf, Rewards points are reversed, and Finance must refund <b>{usd(o.totals.grandTotal)}</b> and record it. This can&apos;t be undone.</> : "Reserved stock and any Rewards points / promo code used are released. This can't be undone."}
        reason={{ label: "Reason (shown to the customer on their order page)", minLength: 3 }} onConfirm={(reason) => move.mutate({ status: "CANCELLED", note: reason })} />
    </div>
  );
}
