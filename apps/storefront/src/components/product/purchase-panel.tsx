"use client";

import { Check, Minus, Plus, ShoppingBag, Store, Truck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { ApiError } from "@/lib/client-api";
import { dili, formatUsd } from "@/lib/format";
import { useCartActions } from "@/lib/queries";
import { useToasts } from "@/lib/stores";
import type { ProductDetail, ProductVariant } from "@/lib/types";
import { Alert, Badge, Button, Price, cn } from "../ui";

const MAX_QTY = 10;

export function PurchasePanel({ product }: { product: ProductDetail }) {
  const t = useTranslations("product");
  const locale = useLocale();
  const toast = useToasts((s) => s.push);
  const { add } = useCartActions();
  const [selected, setSelected] = useState<Record<string, string>>(() => (product.variants.length === 1 ? Object.fromEntries(Object.entries(product.variants[0]!.attributes).map(([k, v]) => [k, v.code])) : {}));
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  const matches = (v: ProductVariant, sel: Record<string, string>) => Object.entries(sel).every(([k, code]) => v.attributes[k]?.code === code);
  const chosen = useMemo(() => {
    const complete = product.options.every((o) => selected[o.code]);
    return complete ? product.variants.find((v) => matches(v, selected)) : undefined;
  }, [product, selected]);

  /** a value is purchasable if some variant with it (and the other current picks) is in stock */
  const status = (optionCode: string, valueCode: string): "ok" | "out" | "none" => {
    const others = Object.fromEntries(Object.entries(selected).filter(([k]) => k !== optionCode));
    const candidates = product.variants.filter((v) => v.attributes[optionCode]?.code === valueCode && matches(v, others));
    if (!candidates.length) return "none";
    return candidates.some((v) => v.inStock) ? "ok" : "out";
  };

  const pick = (optionCode: string, valueCode: string) => {
    setAdded(false);
    setQty(1);
    setSelected((s) => (s[optionCode] === valueCode ? Object.fromEntries(Object.entries(s).filter(([k]) => k !== optionCode)) : { ...s, [optionCode]: valueCode }));
  };

  const max = Math.max(1, Math.min(MAX_QTY, chosen?.available ?? MAX_QTY));
  const needsChoice = product.options.length > 0 && !chosen;
  const canBuy = !!chosen && chosen.inStock;

  const onAdd = async () => {
    if (!chosen) return;
    try {
      await add.mutateAsync({ variantId: chosen.id, quantity: qty });
      setAdded(true);
    } catch (e) {
      toast("error", e instanceof ApiError && e.code === "INSUFFICIENT_STOCK" ? t("lowStock", { count: (e.details as { available?: number })?.available ?? 0 }) : t("outOfStock"));
    }
  };

  const range = product.minPrice !== product.maxPrice;
  return (
    <div className="space-y-6">
      <div>
        {product.brand && <p className="text-xs font-semibold uppercase tracking-widest text-muted">{product.brand.name}</p>}
        <h1 className="mt-1 font-display text-2xl font-bold leading-tight md:text-3xl">{product.title}</h1>
        {product.shortDescription && <p className="mt-2 text-sm text-muted">{product.shortDescription}</p>}
      </div>

      <div className="space-y-2">
        {chosen ? (
          <div className="flex flex-wrap items-center gap-3">
            <Price amount={chosen.effectivePrice} compareAt={chosen.flashSale ? chosen.price : chosen.compareAtPrice} size="lg" />
            {(chosen.flashSale || chosen.compareAtPrice) && <Badge tone="red">{t("sale")}</Badge>}
          </div>
        ) : (
          <p className="text-2xl font-bold tabular-nums">{range ? `${formatUsd(product.minPrice)} – ${formatUsd(product.maxPrice)}` : formatUsd(product.minPrice)}</p>
        )}
        {chosen?.flashSale && <p className="text-sm font-semibold text-red-700">⚡ {t("flashSale", { date: dili(chosen.flashSale.endsAt, locale, { hour: undefined, minute: undefined, hour12: undefined }) })}</p>}
      </div>

      {product.options.map((o) => (
        <fieldset key={o.code}>
          <legend className="mb-2 text-sm font-semibold">
            {o.name}
            {selected[o.code] && <span className="ml-2 font-normal text-muted">{o.values.find((v) => v.code === selected[o.code])?.label}</span>}
          </legend>
          <div className="flex flex-wrap gap-2">
            {o.values.map((v) => {
              const st = status(o.code, v.code);
              const on = selected[o.code] === v.code;
              const color = o.type === "COLOR";
              return (
                <button
                  key={v.code}
                  type="button"
                  disabled={st === "none"}
                  aria-pressed={on}
                  aria-label={st === "out" ? `${v.label} — ${t("outOfStock")}` : v.label}
                  title={st === "out" ? `${v.label} — ${t("outOfStock")}` : v.label}
                  onClick={() => pick(o.code, v.code)}
                  className={cn(
                    color ? "h-10 w-10 rounded-full border-2 p-1" : "h-10 min-w-12 rounded-md border px-3 text-sm font-semibold",
                    on ? "border-ink ring-1 ring-ink" : "border-neutral-300 hover:border-ink",
                    color && !on && "border-transparent hover:border-neutral-400",
                    st === "out" && "opacity-45",
                    st === "none" && "cursor-not-allowed opacity-25",
                    !color && st === "out" && "line-through",
                    !color && on && "bg-ink text-white",
                  )}
                >
                  {color ? <span className="block h-full w-full rounded-full border border-neutral-300" style={{ background: v.hex ?? "#ddd" }} /> : v.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      {chosen && (
        <p className={cn("text-sm font-semibold", chosen.inStock ? (chosen.lowStock ? "text-amber-700" : "text-brand-ink") : "text-red-700")}>
          {chosen.inStock ? (chosen.lowStock ? t("lowStock", { count: chosen.available }) : t("inStock")) : t("outOfStock")}
        </p>
      )}

      <div className="flex items-stretch gap-3">
        <div className="inline-flex items-center rounded-md border border-neutral-300">
          <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="−" className="flex h-12 w-10 items-center justify-center hover:bg-surface disabled:opacity-40"><Minus className="h-4 w-4" /></button>
          <span className="min-w-8 text-center text-sm font-bold tabular-nums" aria-label={t("quantity")}>{qty}</span>
          <button type="button" onClick={() => setQty((q) => Math.min(max, q + 1))} disabled={qty >= max} aria-label="+" className="flex h-12 w-10 items-center justify-center hover:bg-surface disabled:opacity-40"><Plus className="h-4 w-4" /></button>
        </div>
        <Button size="lg" className="flex-1" disabled={!canBuy} loading={add.isPending} onClick={onAdd}>
          <ShoppingBag className="h-4 w-4" aria-hidden />
          {needsChoice ? t("chooseOptions") : chosen && !chosen.inStock ? t("outOfStock") : t("addToCart")}
        </Button>
      </div>

      {added && (
        <Alert kind="success" className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 font-semibold"><Check className="h-4 w-4" aria-hidden /> {t("addedToCart")}</span>
          <Link href="/cart" className="font-bold underline">{t("viewCart")}</Link>
        </Alert>
      )}

      <ul className="space-y-2.5 border-t pt-5 text-sm text-ink/80">
        <li className="flex items-center gap-2.5"><Store className="h-4 w-4 shrink-0" aria-hidden /> {t("freePickup")}</li>
        <li className="flex items-center gap-2.5"><Truck className="h-4 w-4 shrink-0" aria-hidden /> {t("nationwide")}</li>
      </ul>
      {chosen && <p className="text-xs text-muted">{t("sku")}: {chosen.sku}</p>}
    </div>
  );
}
