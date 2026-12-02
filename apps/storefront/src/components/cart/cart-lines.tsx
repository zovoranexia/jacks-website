"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useCartActions } from "@/lib/queries";
import type { PricedLine } from "@/lib/types";
import { SafeImg } from "../safe-img";
import { Badge, Price, cn } from "../ui";

const MAX_QTY = 20;

/** Line items with quantity steppers — shared by the cart drawer and the /cart page. */
export function CartLines({ lines, onNavigate, compact }: { lines: PricedLine[]; onNavigate?: () => void; compact?: boolean }) {
  const t = useTranslations("cart");
  const a11y = useTranslations("a11y");
  const { setQuantity, remove } = useCartActions();
  const busy = setQuantity.isPending || remove.isPending;

  return (
    <ul className="divide-y divide-neutral-200">
      {lines.map((l) => {
        const maxQty = Math.min(MAX_QTY, l.available > 0 ? l.available : MAX_QTY);
        return (
          <li key={l.variantId} className={cn("flex gap-3 py-4", l.issue && "bg-red-50/60")}>
            <Link href={`/p/${l.productSlug}`} onClick={onNavigate} className="block shrink-0">
              <SafeImg src={l.imageUrl} alt={l.title} className={cn("rounded-md bg-surface object-cover", compact ? "h-20 w-16" : "h-28 w-24")} />
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/p/${l.productSlug}`} onClick={onNavigate} className="line-clamp-2 text-sm font-semibold hover:text-brand-ink">
                    {l.title}
                  </Link>
                  {l.variantLabel && <p className="mt-0.5 text-xs text-muted">{l.variantLabel}</p>}
                </div>
                <button type="button" disabled={busy} onClick={() => remove.mutate(l.variantId)} aria-label={`${t("remove")}: ${l.title}`} className="-m-1 rounded p-1 text-neutral-500 hover:bg-surface hover:text-red-700 disabled:opacity-50">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Price amount={l.unitPrice} compareAt={l.compareAtPrice} size="sm" />
                {l.onFlashSale && <Badge tone="red">⚡</Badge>}
              </div>

              {l.issue && (
                <p role="alert" className="mt-1.5 text-xs font-semibold text-red-700">
                  {t(`issue.${l.issue}`, { count: l.available })}
                </p>
              )}

              <div className="mt-3 flex items-center justify-between">
                <div className="inline-flex items-center rounded-md border border-neutral-300">
                  <button type="button" disabled={busy} onClick={() => setQuantity.mutate({ variantId: l.variantId, quantity: l.quantity - 1 })} aria-label={a11y("decrease")} className="flex h-8 w-8 items-center justify-center hover:bg-surface disabled:opacity-40">
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-8 text-center text-sm font-semibold tabular-nums" aria-live="polite">{l.quantity}</span>
                  <button type="button" disabled={busy || l.quantity >= maxQty} onClick={() => setQuantity.mutate({ variantId: l.variantId, quantity: l.quantity + 1 })} aria-label={a11y("increase")} className="flex h-8 w-8 items-center justify-center hover:bg-surface disabled:opacity-40">
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <Price amount={l.lineTotal} />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
