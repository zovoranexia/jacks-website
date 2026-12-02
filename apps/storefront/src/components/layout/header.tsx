"use client";

import { Menu, Search, ShoppingCart, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { useCart } from "@/lib/queries";
import { useCartStore } from "@/lib/stores";
import type { CategoryNode } from "@/lib/types";
import { cn } from "../ui";
import { AccountMenu } from "./account-menu";
import { SearchBox } from "./search-box";

const FALLBACK_SLUGS = ["men", "women", "kids", "fragrances", "watches", "home-living"];

function useNavItems(categories: CategoryNode[]) {
  const t = useTranslations("nav");
  const slugs = categories.length ? categories.map((c) => ({ slug: c.slug, name: c.name })) : FALLBACK_SLUGS.map((s) => ({ slug: s, name: s }));
  return {
    t,
    items: slugs.map(({ slug, name }) => ({ href: `/c/${slug}`, slug, label: t.has(`categories.${slug}`) ? t(`categories.${slug}`) : name })),
  };
}

function CartButton() {
  const t = useTranslations("a11y");
  const { data } = useCart();
  const open = useCartStore((s) => s.openDrawer);
  const count = data?.itemCount ?? 0;
  return (
    <button type="button" onClick={open} aria-label={t("cart", { count })} className="relative flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface">
      <ShoppingCart className="h-5 w-5" aria-hidden />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-ink ring-2 ring-white" data-testid="cart-badge">
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  );
}

export function Header({ categories }: { categories: CategoryNode[] }) {
  const { t, items } = useNavItems(categories);
  const a11y = useTranslations("a11y");
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [pathname]);
  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white">
      <div className="container flex items-center gap-3 lg:gap-6">
        <Link href="/" className="-ml-4 block shrink-0 lg:-ml-6" aria-label="Jack's of Timor-Leste">
          {/* The brand's green tile sits flush with the header, as in the design */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Jack's of Timor-Leste" width={80} height={80} className="h-[60px] w-[60px] sm:h-[72px] sm:w-[72px]" />
        </Link>

        <nav aria-label={a11y("mainNav")} className="hidden min-w-0 flex-1 items-center gap-x-4 xl:flex 2xl:gap-x-6">
          {items.map((i) => (
            <Link key={i.slug} href={i.href} className="nav-link" aria-current={isActive(i.href) ? "page" : undefined}>
              {i.label}
            </Link>
          ))}
          <Link href="/rewards" className="nav-link !text-brand-ink" aria-current={isActive("/rewards") ? "page" : undefined}>
            {t("rewards")}
          </Link>
          <Link href="/store-locator" className="nav-link" aria-current={isActive("/store-locator") ? "page" : undefined}>
            {t("storeLocator")}
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-1 xl:ml-0">
          <SearchBox className="hidden w-52 lg:block xl:w-44 2xl:w-60" />
          <button type="button" onClick={() => setSearchOpen((o) => !o)} aria-label={t("searchPlaceholder")} aria-expanded={searchOpen} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface lg:hidden">
            <Search className="h-5 w-5" aria-hidden />
          </button>
          <CartButton />
          <AccountMenu />
          <button type="button" onClick={() => setMenuOpen(true)} aria-label={a11y("openMenu")} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface xl:hidden">
            <Menu className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>

      {searchOpen && (
        <div className="border-t border-neutral-100 bg-white px-4 py-3 lg:hidden">
          <SearchBox autoFocus />
        </div>
      )}

      {/* mobile drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 xl:hidden" role="dialog" aria-modal="true" aria-label={a11y("mainNav")}>
          <button className="absolute inset-0 bg-black/50 animate-fadeIn" onClick={() => setMenuOpen(false)} aria-label={a11y("closeMenu")} tabIndex={-1} />
          <div className="absolute inset-y-0 left-0 flex w-[85%] max-w-sm animate-slideInLeft flex-col overflow-y-auto bg-white shadow-xl">
            <div className="flex items-center justify-between border-b px-4 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="Jack's of Timor-Leste" className="h-12 w-12" />
              <button onClick={() => setMenuOpen(false)} aria-label={a11y("closeMenu")} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex flex-col py-2" aria-label={a11y("mainNav")}>
              {items.map((i) => (
                <Link key={i.slug} href={i.href} className={cn("border-b border-neutral-100 px-5 py-3.5 text-sm font-semibold uppercase tracking-wide", isActive(i.href) && "bg-brand-soft")}>
                  {i.label}
                </Link>
              ))}
              <Link href="/rewards" className="border-b border-neutral-100 px-5 py-3.5 text-sm font-semibold uppercase tracking-wide text-brand-ink">
                {t("rewards")}
              </Link>
              <Link href="/store-locator" className="border-b border-neutral-100 px-5 py-3.5 text-sm font-semibold uppercase tracking-wide">
                {t("storeLocator")}
              </Link>
              <Link href="/track-order" className="px-5 py-3.5 text-sm text-muted">
                {t("trackOrder")}
              </Link>
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}
