"use client";

import { ShoppingBag, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { formatUsd } from "@/lib/format";
import { useCart } from "@/lib/queries";
import { useCartStore } from "@/lib/stores";
import { CartLines } from "./cart-lines";
import { Skeleton, buttonClass } from "../ui";

export function CartDrawer() {
  const t = useTranslations("cart");
  const a11y = useTranslations("a11y");
  const open = useCartStore((s) => s.drawerOpen);
  const close = useCartStore((s) => s.closeDrawer);
  const pathname = usePathname();
  const { data, isLoading } = useCart();

  useEffect(() => {
    close();
  }, [pathname, close]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, close]);

  if (!open) return null;
  const empty = !isLoading && (!data || data.lines.length === 0);
  const blocked = (data?.issues.length ?? 0) > 0;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={t("drawerTitle")}>
      <button className="absolute inset-0 animate-fadeIn bg-black/50" onClick={close} aria-label={a11y("closeMenu")} tabIndex={-1} />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-md animate-slideIn flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <h2 className="font-display text-lg font-bold uppercase">
            {t("drawerTitle")} {data && data.itemCount > 0 && <span className="text-sm font-medium text-muted">({t("items", { count: data.itemCount })})</span>}
          </h2>
          <button onClick={close} aria-label={a11y("closeMenu")} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-surface">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5">
          {isLoading && (
            <div className="space-y-4 py-4">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          )}
          {empty && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <ShoppingBag className="h-12 w-12 text-neutral-300" aria-hidden />
              <p className="font-semibold">{t("empty")}</p>
              <p className="text-sm text-muted">{t("emptyHint")}</p>
              <Link href="/shop" onClick={close} className={buttonClass("primary", "md", "mt-2")}>
                {t("continueShopping")}
              </Link>
            </div>
          )}
          {data && data.lines.length > 0 && <CartLines lines={data.lines} onNavigate={close} compact />}
        </div>

        {data && data.lines.length > 0 && (
          <div className="space-y-3 border-t bg-surface px-5 py-4">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold uppercase tracking-wide">{t("subtotal")}</span>
              <span className="text-lg font-bold tabular-nums">{formatUsd(data.subtotal)}</span>
            </div>
            <p className="text-xs text-muted">{t("shippingNote")}</p>
            {data.pointsToEarn > 0 && <p className="text-xs font-semibold text-brand-ink">{t("willEarn", { points: data.pointsToEarn })}</p>}
            {blocked && <p role="alert" className="text-xs font-semibold text-red-700">{t("fixIssues")}</p>}
            <Link href="/checkout" onClick={close} aria-disabled={blocked} className={buttonClass("primary", "lg", `w-full ${blocked ? "pointer-events-none opacity-50" : ""}`)}>
              {t("checkout")}
            </Link>
            <Link href="/cart" onClick={close} className={buttonClass("outline", "md", "w-full")}>
              {t("viewCart")}
            </Link>
          </div>
        )}
      </aside>
    </div>
  );
}
