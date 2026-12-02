"use client";

import { SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import type { Facets } from "@/lib/types";
import { Button, cn } from "../ui";

const csv = (v: string | null) => (v ? v.split(",").filter(Boolean) : []);

/** Filters live in the URL (shareable, back-button friendly, server-rendered results). */
function useUrlState() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) (v === null || v === "" ? next.delete(k) : next.set(k, v));
    next.delete("page");
    const qs = next.toString();
    router.push(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
  };
  const toggle = (key: string, value: string) => {
    const cur = csv(params.get(key));
    update({ [key]: (cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value]).join(",") || null });
  };
  return { params, update, toggle, pathname, router };
}

export function SortSelect() {
  const t = useTranslations("catalog");
  const { params, update } = useUrlState();
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="hidden text-muted sm:inline">{t("sortBy")}</span>
      <select value={params.get("sort") ?? "newest"} onChange={(e) => update({ sort: e.target.value === "newest" ? null : e.target.value })} className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm focus:border-ink focus:outline-none focus:ring-2 focus:ring-brand/60" aria-label={t("sortBy")}>
        {(["newest", "featured", "price_asc", "price_desc"] as const).map((s) => (
          <option key={s} value={s}>{t(`sort.${s}`)}</option>
        ))}
      </select>
    </label>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="border-b border-neutral-200 py-5 first:pt-0">
      <legend className="mb-3 text-xs font-bold uppercase tracking-widest">{title}</legend>
      {children}
    </fieldset>
  );
}

function Panel({ facets }: { facets: Facets }) {
  const t = useTranslations("catalog");
  const { params, update, toggle } = useUrlState();
  const brands = csv(params.get("brand"));
  const sizes = csv(params.get("size"));
  const colors = csv(params.get("color"));
  const [min, setMin] = useState(params.get("minPrice") ?? "");
  const [max, setMax] = useState(params.get("maxPrice") ?? "");
  useEffect(() => {
    setMin(params.get("minPrice") ?? "");
    setMax(params.get("maxPrice") ?? "");
  }, [params]);
  const active = ["brand", "size", "color", "minPrice", "maxPrice", "inStock"].some((k) => params.get(k));

  return (
    <div>
      {active && (
        <button type="button" onClick={() => update({ brand: null, size: null, color: null, minPrice: null, maxPrice: null, inStock: null })} className="mb-4 text-sm font-semibold text-brand-ink underline underline-offset-2">
          {t("clearFilters")}
        </button>
      )}

      {facets.brands.length > 0 && (
        <Group title={t("brand")}>
          <ul className="space-y-2">
            {facets.brands.map((b) => (
              <li key={b.slug}>
                <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <input type="checkbox" checked={brands.includes(b.slug)} onChange={() => toggle("brand", b.slug)} className="h-4 w-4 rounded border-neutral-400 accent-[#4E7A00]" />
                  <span className="flex-1">{b.name}</span>
                  <span className="text-xs text-muted">{b.count}</span>
                </label>
              </li>
            ))}
          </ul>
        </Group>
      )}

      {facets.sizes.length > 0 && (
        <Group title={t("size")}>
          <div className="flex flex-wrap gap-2">
            {facets.sizes.map((s) => (
              <button key={s.code} type="button" aria-pressed={sizes.includes(s.code)} onClick={() => toggle("size", s.code)} className={cn("h-9 min-w-10 rounded-md border px-3 text-sm font-semibold", sizes.includes(s.code) ? "border-ink bg-ink text-white" : "border-neutral-300 hover:border-ink")}>
                {s.label}
              </button>
            ))}
          </div>
        </Group>
      )}

      {facets.colors.length > 0 && (
        <Group title={t("color")}>
          <div className="flex flex-wrap gap-2.5">
            {facets.colors.map((c) => (
              <button key={c.code} type="button" title={c.label} aria-label={c.label} aria-pressed={colors.includes(c.code)} onClick={() => toggle("color", c.code)} className={cn("h-8 w-8 rounded-full border-2 p-0.5", colors.includes(c.code) ? "border-ink" : "border-transparent hover:border-neutral-400")}>
                <span className="block h-full w-full rounded-full border border-neutral-300" style={{ background: c.hex ?? "#ddd" }} />
              </button>
            ))}
          </div>
        </Group>
      )}

      <Group title={t("price")}>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            update({ minPrice: min || null, maxPrice: max || null });
          }}
        >
          <input inputMode="decimal" aria-label={t("min")} placeholder={`${t("min")} ${Math.floor(Number(facets.priceRange.min))}`} value={min} onChange={(e) => setMin(e.target.value.replace(/[^\d.]/g, ""))} className="h-9 w-full rounded-md border border-neutral-300 px-2 text-sm" />
          <span aria-hidden>–</span>
          <input inputMode="decimal" aria-label={t("max")} placeholder={`${t("max")} ${Math.ceil(Number(facets.priceRange.max))}`} value={max} onChange={(e) => setMax(e.target.value.replace(/[^\d.]/g, ""))} className="h-9 w-full rounded-md border border-neutral-300 px-2 text-sm" />
          <Button type="submit" size="sm" variant="dark">OK</Button>
        </form>
      </Group>

      <Group title={t("inStockOnly")}>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm">
          <input type="checkbox" checked={params.get("inStock") === "true"} onChange={(e) => update({ inStock: e.target.checked ? "true" : null })} className="h-4 w-4 rounded border-neutral-400 accent-[#4E7A00]" />
          {t("inStockOnly")}
        </label>
      </Group>
    </div>
  );
}

/** Desktop: sticky sidebar. Mobile: a button that opens the same panel as a slide-over. */
export function FilterPanel({ facets, total }: { facets: Facets; total: number }) {
  const t = useTranslations("catalog");
  const a11y = useTranslations("a11y");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <aside className="sticky top-24 hidden self-start lg:block" aria-label={t("filters")}>
        <h2 className="mb-4 text-sm font-bold uppercase tracking-widest">{t("filters")}</h2>
        <Panel facets={facets} />
      </aside>

      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-10 items-center gap-2 rounded-md border border-neutral-300 px-3 text-sm font-semibold lg:hidden">
        <SlidersHorizontal className="h-4 w-4" aria-hidden /> {t("showFilters")}
      </button>
      {open && (
        <div className="fixed inset-0 z-[70] lg:hidden" role="dialog" aria-modal="true" aria-label={t("filters")}>
          <button className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} aria-label={a11y("closeMenu")} tabIndex={-1} />
          <div className="absolute inset-y-0 left-0 flex w-[88%] max-w-sm animate-slideInLeft flex-col bg-white">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h2 className="font-display text-lg font-bold uppercase">{t("filters")}</h2>
              <button onClick={() => setOpen(false)} aria-label={a11y("closeMenu")} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-surface">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <Panel facets={facets} />
            </div>
            <div className="border-t p-4">
              <Button className="w-full" size="lg" onClick={() => setOpen(false)}>{t("viewResults", { count: total })}</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
