"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { cn } from "../ui";

export function SearchBox({ className, autoFocus }: { className?: string; autoFocus?: boolean }) {
  const t = useTranslations("nav");
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  return (
    <form
      role="search"
      className={cn("relative", className)}
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim();
        router.push(term ? `/shop?q=${encodeURIComponent(term)}` : "/shop");
      }}
    >
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" aria-hidden />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("searchPlaceholder")}
        aria-label={t("searchPlaceholder")}
        autoFocus={autoFocus}
        maxLength={100}
        className="h-10 w-full rounded-md border border-neutral-200 bg-surface pl-9 pr-3 text-sm placeholder:text-neutral-500 focus:border-ink focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/60"
      />
    </form>
  );
}
