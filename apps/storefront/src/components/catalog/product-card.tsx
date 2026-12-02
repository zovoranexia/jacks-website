import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { formatUsd } from "@/lib/format";
import type { ProductCard as Card } from "@/lib/types";
import { SafeImg } from "../safe-img";
import { Badge, Price } from "../ui";

/** Product tile used by every listing. Server component: pure markup + links. */
export async function ProductCard({ p, priority }: { p: Card; priority?: boolean }) {
  const t = await getTranslations("catalog");
  const range = p.minPrice !== p.maxPrice;
  return (
    <article className="group relative">
      <Link href={`/p/${p.slug}`} className="block" aria-label={p.title}>
        <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-surface">
          <SafeImg src={p.image} alt={p.title} eager={priority} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
          {p.hoverImage && <SafeImg src={p.hoverImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100" />}
          <div className="absolute left-2 top-2 flex flex-col gap-1">
            {p.compareAtPrice && <Badge tone="red">{t("sale")}</Badge>}
          </div>
          {!p.inStock && (
            <div className="absolute inset-0 flex items-end bg-white/55 p-2">
              <Badge tone="dark">{t("soldOut")}</Badge>
            </div>
          )}
        </div>
        <div className="mt-3 space-y-1">
          {p.brand && <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{p.brand.name}</p>}
          <h3 className="line-clamp-2 text-sm font-semibold leading-snug group-hover:text-brand-ink">{p.title}</h3>
          {range ? <p className="text-sm font-bold tabular-nums">{t("from", { price: formatUsd(p.minPrice) })}</p> : <Price amount={p.minPrice} compareAt={p.compareAtPrice} size="sm" />}
        </div>
      </Link>
      {p.colors.length > 1 && (
        <ul className="mt-2 flex gap-1.5" aria-label={p.colors.map((c) => c.label).join(", ")}>
          {p.colors.slice(0, 6).map((c) => (
            <li key={c.code} title={c.label} className="h-3.5 w-3.5 rounded-full border border-neutral-300" style={{ background: c.hex ?? "#ddd" }} />
          ))}
        </ul>
      )}
    </article>
  );
}
