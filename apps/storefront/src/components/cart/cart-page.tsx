"use client";

import { ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { formatUsd } from "@/lib/format";
import { useCart, useCartActions } from "@/lib/queries";
import { Alert, Card, Skeleton, buttonClass } from "../ui";
import { CartLines } from "./cart-lines";

export function CartPage() {
  const t = useTranslations("cart");
  const { data, isLoading, isError, refetch } = useCart();
  const { clear } = useCartActions();

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>;
  if (isError) return <Alert kind="error">{t("loadError")} <button className="font-bold underline" onClick={() => refetch()}>↻</button></Alert>;
  if (!data || data.lines.length === 0)
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-neutral-300 py-20 text-center">
        <ShoppingBag className="h-14 w-14 text-neutral-300" aria-hidden />
        <p className="text-lg font-bold">{t("empty")}</p>
        <p className="text-sm text-muted">{t("emptyHint")}</p>
        <Link href="/shop" className={buttonClass("primary", "lg", "mt-3")}>{t("continueShopping")}</Link>
      </div>
    );

  const blocked = data.issues.length > 0;
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div>
        <CartLines lines={data.lines} />
        <button type="button" onClick={() => clear.mutate()} className="mt-4 text-sm font-semibold text-muted underline underline-offset-2 hover:text-red-700">{t("clear")}</button>
      </div>
      <Card className="h-fit space-y-4 lg:sticky lg:top-28">
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-bold uppercase tracking-wide">{t("subtotal")} <span className="font-normal normal-case text-muted">({t("items", { count: data.itemCount })})</span></span>
          <span className="text-xl font-bold tabular-nums">{formatUsd(data.subtotal)}</span>
        </div>
        <p className="text-xs text-muted">{t("shippingNote")}</p>
        {data.pointsToEarn > 0 && <p className="rounded-md bg-brand-soft px-3 py-2 text-xs font-semibold text-brand-ink">{t("willEarn", { points: data.pointsToEarn })}</p>}
        {blocked && <Alert kind="error">{t("fixIssues")}</Alert>}
        <Link href="/checkout" aria-disabled={blocked} className={buttonClass("primary", "lg", `w-full ${blocked ? "pointer-events-none opacity-50" : ""}`)}>{t("checkout")}</Link>
        <Link href="/shop" className={buttonClass("ghost", "md", "w-full")}>{t("continueShopping")}</Link>
      </Card>
    </div>
  );
}
