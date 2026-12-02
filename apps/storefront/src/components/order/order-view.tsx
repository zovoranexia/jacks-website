"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, PartyPopper } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { ApiError, get, post } from "@/lib/client-api";
import { dili, formatUsd } from "@/lib/format";
import { useAuthStore, useOrderTokens } from "@/lib/stores";
import type { OrderResponse, OrderStatus, PaymentStatus } from "@/lib/types";
import { SafeImg } from "../safe-img";
import { Alert, Badge, Button, Card, Field, Input, Skeleton, buttonClass, cn } from "../ui";
import { PaymentPanel } from "./payment-panel";

const STATUS_TONE: Record<OrderStatus, "amber" | "green" | "blue" | "red" | "dark"> = { PENDING: "amber", PAID: "green", PACKING: "blue", READY_FOR_PICKUP: "green", SHIPPED: "blue", DELIVERED: "dark", CANCELLED: "red" };
const PAY_TONE: Record<PaymentStatus, "amber" | "green" | "blue" | "red" | "neutral"> = { PENDING: "amber", AWAITING_VERIFICATION: "blue", PAID: "green", FAILED: "red", REJECTED: "red", EXPIRED: "red", CANCELLED: "neutral", REFUNDED: "neutral", PARTIALLY_REFUNDED: "neutral" };
const STEPS_PICKUP: OrderStatus[] = ["PENDING", "PAID", "PACKING", "READY_FOR_PICKUP", "DELIVERED"];
const STEPS_DELIVERY: OrderStatus[] = ["PENDING", "PAID", "PACKING", "SHIPPED", "DELIVERED"];

export function OrderView({ orderNumber }: { orderNumber: string }) {
  const t = useTranslations("order");
  const locale = useLocale();
  const qc = useQueryClient();
  const placed = useSearchParams().get("placed") === "1";
  const token = useOrderTokens((s) => s.tokens[orderNumber]);
  const authStatus = useAuthStore((s) => s.status);
  const userId = useAuthStore((s) => s.user?.id);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ["order", orderNumber, !!token, userId ?? "guest"],
    queryFn: () => get<OrderResponse>(`/orders/${orderNumber}`, { orderToken: token }),
    enabled: authStatus !== "loading",
    retry: (n, e) => !(e instanceof ApiError && (e.status === 404 || e.status === 401)) && n < 2,
    // keep checking while we're waiting on money (webhook / staff approval) so the page updates by itself
    refetchInterval: (q) => {
      const d = q.state.data;
      return d && d.order.status === "PENDING" && d.payment && ["PENDING", "AWAITING_VERIFICATION"].includes(d.payment.status) ? 6000 : false;
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["order", orderNumber] });

  if (isLoading || authStatus === "loading") return <div className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-64" /></div>;
  if (error || !data)
    return (
      <Card className="py-12 text-center">
        <p className="text-lg font-bold">{t("notFound")}</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted">{t("accessDenied")}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link href="/track-order" className={buttonClass("primary")}>{t("trackLink")}</Link>
          <Link href={`/login?next=/order/${orderNumber}`} className={buttonClass("outline")}>{t("signInLink")}</Link>
        </div>
        <button onClick={() => refetch()} className="mt-4 text-xs underline">↻</button>
      </Card>
    );

  const { order, payment } = data;
  const steps = order.fulfillmentMethod === "PICKUP" ? STEPS_PICKUP : STEPS_DELIVERY;
  const stepIndex = steps.indexOf(order.status);
  const at = (s: OrderStatus) => order.timeline.find((x) => x.to === s)?.at;

  const cancel = async () => {
    setBusy(true);
    setErr("");
    try {
      await post(`/orders/${orderNumber}/cancel`, { reason: reason.trim() || undefined }, { orderToken: token });
      setCancelling(false);
      await refresh();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {placed && order.status !== "CANCELLED" && (
        <Alert kind="success" className="flex items-start gap-3">
          <PartyPopper className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div>
            <p className="font-bold">{t("thanks")}</p>
            {order.status !== "PENDING" && <p>{t("thanksPaid")}</p>}
          </div>
        </Alert>
      )}

      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-widest text-muted">{t("title", { number: "" }).replace(/\s+$/, "")}</p>
          <p className="font-display text-2xl font-extrabold tracking-wide">{order.orderNumber}</p>
          <p className="mt-1 text-xs text-muted">{t("placedOn", { date: dili(order.placedAt, locale) })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={STATUS_TONE[order.status]} className="px-3 py-1 text-sm">{t(`status.${order.status}`)}</Badge>
          {order.status !== "CANCELLED" && order.paymentStatus !== "PAID" && !(order.status === "PENDING" && order.paymentStatus === "PENDING") && <Badge tone={PAY_TONE[order.paymentStatus]} className="px-3 py-1 text-sm">{t(`paymentStatus.${order.paymentStatus}`)}</Badge>}
        </div>
      </Card>

      <PaymentPanel order={order} payment={payment} orderToken={token} onChange={refresh} />

      {order.pickup && order.status !== "CANCELLED" && (
        <Card className="space-y-2 !border-ink !bg-ink !text-white">
          <h2 className="text-xs font-bold uppercase tracking-widest text-brand">{t("pickup")}</h2>
          <p className="text-sm text-white/80">{order.pickup.store?.name} — {order.pickup.store?.addressLine}</p>
          <p className="text-xs uppercase tracking-widest text-white/60">{t("pickupCode")}</p>
          <p className="font-display text-4xl font-extrabold tracking-[0.25em] text-brand" aria-label={order.pickup.pickupCode ?? ""}>{order.pickup.pickupCode}</p>
          <p className="text-sm text-white/80">{order.pickup.ready ? t("pickupShow") : t("pickupNotReady")}</p>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Card>
            <h2 className="section-title mb-4">{t("items")}</h2>
            <ul className="divide-y">
              {order.items.map((i) => (
                <li key={i.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                  <SafeImg src={i.imageUrl} alt="" className="h-20 w-16 shrink-0 rounded-md bg-surface object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{i.title}</p>
                    {i.variantLabel && <p className="text-xs text-muted">{i.variantLabel}</p>}
                    <p className="mt-1 text-xs text-muted">{formatUsd(i.unitPrice)} × {i.quantity}</p>
                  </div>
                  <span className="text-sm font-bold tabular-nums">{formatUsd(i.lineTotal)}</span>
                </li>
              ))}
            </ul>
          </Card>

          {order.delivery && (
            <Card>
              <h2 className="section-title mb-3">{t("deliveryTo")}</h2>
              <address className="space-y-0.5 text-sm not-italic">
                <p className="font-semibold">{order.delivery.recipientName}</p>
                <p>{order.delivery.addressLine}</p>
                {order.delivery.landmark && <p className="text-muted">{order.delivery.landmark}</p>}
                <p>{order.delivery.municipality?.name}</p>
                <p className="text-muted">{order.delivery.phone}</p>
              </address>
              {(order.delivery.trackingNumber || order.delivery.carrier) && (
                <p className="mt-3 text-sm"><span className="text-muted">{t("tracking")}:</span> <span className="font-semibold">{order.delivery.trackingNumber}</span>{order.delivery.carrier && ` · ${order.delivery.carrier}`}</p>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <h2 className="section-title mb-4">{t("totals")}</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">{t("subtotal")}</dt><dd className="tabular-nums">{formatUsd(order.totals.subtotal)}</dd></div>
              {Number(order.totals.discount) > 0 && <div className="flex justify-between text-brand-ink"><dt>{order.discountCode ?? "−"}</dt><dd className="tabular-nums">−{formatUsd(order.totals.discount)}</dd></div>}
              {Number(order.totals.rewardDiscount) > 0 && <div className="flex justify-between text-brand-ink"><dt>{t("rewardsLabel")} ({order.points.redeemed})</dt><dd className="tabular-nums">−{formatUsd(order.totals.rewardDiscount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">{order.delivery ? t("deliveryFee") : t("pickup")}</dt><dd className="tabular-nums">{formatUsd(order.totals.shipping)}</dd></div>
              <div className="flex items-baseline justify-between border-t pt-3 text-base"><dt className="font-bold uppercase">{t("total")}</dt><dd className="text-xl font-extrabold tabular-nums">{formatUsd(order.totals.grandTotal)}</dd></div>
            </dl>
          </Card>

          <Card>
            <h2 className="section-title mb-4">{t("timeline")}</h2>
            {order.status === "CANCELLED" ? (
              <p className="flex items-center gap-2 text-sm font-semibold text-red-700"><Circle className="h-4 w-4" /> {t("status.CANCELLED")}{order.cancelReason && <span className="font-normal text-muted"> — {order.cancelReason}</span>}</p>
            ) : (
              <ol className="space-y-4">
                {steps.map((s, i) => {
                  const done = i <= stepIndex;
                  const when = at(s);
                  return (
                    <li key={s} className="flex gap-3">
                      {done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-brand-ink" aria-hidden /> : <Circle className="h-5 w-5 shrink-0 text-neutral-300" aria-hidden />}
                      <div className={cn("text-sm", !done && "text-muted")}>
                        <p className={cn(done && "font-semibold")}>{t(`status.${s}`)}</p>
                        {when && <p className="text-xs text-muted">{dili(when, locale)}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>

          {order.canCancel && (
            <Card className="space-y-3">
              {cancelling ? (
                <>
                  <p className="text-sm">{t("cancelConfirm")}</p>
                  <Field label={t("cancelReason")} htmlFor="why"><Input id="why" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>
                  {err && <Alert kind="error">{err}</Alert>}
                  <div className="flex gap-2"><Button variant="danger" loading={busy} onClick={cancel}>{t("cancelOrder")}</Button><Button variant="ghost" onClick={() => setCancelling(false)}>{t("keepOrder")}</Button></div>
                </>
              ) : (
                <Button variant="danger" size="sm" onClick={() => setCancelling(true)}>{t("cancelOrder")}</Button>
              )}
            </Card>
          )}
          {!token && <p className="text-xs text-muted">{t("saveLink")}</p>}
        </div>
      </div>
    </div>
  );
}
