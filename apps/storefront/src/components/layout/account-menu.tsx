"use client";

import { LogOut, Package, Star, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { useSessionActions } from "@/lib/queries";
import { useAuthStore } from "@/lib/stores";

export function AccountMenu() {
  const t = useTranslations("nav");
  const a11y = useTranslations("a11y");
  const user = useAuthStore((s) => s.user);
  const status = useAuthStore((s) => s.status);
  const { logout } = useSessionActions();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  if (status !== "authed" || !user) {
    return (
      <Link href="/login" aria-label={t("signIn")} title={t("signIn")} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-surface">
        <User className="h-5 w-5" aria-hidden />
      </Link>
    );
  }
  const item = "flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm hover:bg-surface";
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={a11y("account")} className="flex h-10 w-10 items-center justify-center rounded-full bg-brand text-sm font-bold text-ink">
        {user.firstName.slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-[90] mt-2 w-60 overflow-hidden rounded-lg border border-neutral-200 bg-white py-1 shadow-card">
          <div className="border-b px-4 py-3">
            <p className="truncate text-sm font-semibold">{user.firstName} {user.lastName}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <Link role="menuitem" href="/account" className={item} onClick={() => setOpen(false)}>
            <User className="h-4 w-4" aria-hidden /> {t("myAccount")}
          </Link>
          <Link role="menuitem" href="/account/orders" className={item} onClick={() => setOpen(false)}>
            <Package className="h-4 w-4" aria-hidden /> {t("myOrders")}
          </Link>
          <Link role="menuitem" href="/account/rewards" className={item} onClick={() => setOpen(false)}>
            <Star className="h-4 w-4" aria-hidden /> {t("rewards")}
          </Link>
          <button
            role="menuitem"
            className={`${item} border-t`}
            onClick={async () => {
              setOpen(false);
              await logout();
              router.push("/");
            }}
          >
            <LogOut className="h-4 w-4" aria-hidden /> {t("signOut")}
          </button>
        </div>
      )}
    </div>
  );
}
