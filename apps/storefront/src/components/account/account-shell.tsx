"use client";

import { useTranslations } from "next-intl";
import { useEffect, type ReactNode } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/lib/stores";
import { Container, PageTitle, Skeleton, cn } from "../ui";

const TABS = [
  { key: "overview", href: "/account" },
  { key: "orders", href: "/account/orders" },
  { key: "addresses", href: "/account/addresses" },
  { key: "rewards", href: "/account/rewards" },
  { key: "profile", href: "/account/profile" },
] as const;

/** Guards every /account page: guests are sent to sign in and brought straight back. */
export function AccountShell({ children }: { children: ReactNode }) {
  const t = useTranslations("account");
  const router = useRouter();
  const pathname = usePathname();
  const status = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    if (status === "guest") router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, pathname, router]);

  if (status !== "authed" || !user)
    return (
      <Container className="py-10">
        <Skeleton className="mb-6 h-10 w-64" />
        <Skeleton className="h-64" />
      </Container>
    );

  return (
    <Container className="py-8">
      <PageTitle>{t("hello", { name: user.firstName })}</PageTitle>
      <nav aria-label={t("title")} className="-mx-4 mb-8 flex gap-1 overflow-x-auto border-b px-4 lg:mx-0 lg:px-0">
        {TABS.map((tab) => {
          const active = tab.href === "/account" ? pathname === "/account" : pathname.startsWith(tab.href);
          return (
            <Link key={tab.key} href={tab.href} aria-current={active ? "page" : undefined} className={cn("-mb-px whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold", active ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink")}>
              {t(`tabs.${tab.key}`)}
            </Link>
          );
        })}
      </nav>
      {children}
    </Container>
  );
}
