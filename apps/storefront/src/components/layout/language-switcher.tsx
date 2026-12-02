"use client";

import { Check, ChevronDown, Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";

interface Lang {
  code: string;
  nativeName: string;
  englishName: string;
}

export function LanguageSwitcher({ languages, dark = true, className }: { languages: Lang[]; dark?: boolean; className?: string }) {
  const locale = useLocale();
  const t = useTranslations("a11y");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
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

  const current = languages.find((l) => l.code === locale);
  const choose = (code: string) => {
    setOpen(false);
    const qs = search.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { locale: code });
  };

  return (
    <div ref={ref} className={`relative shrink-0 ${className ?? ""}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("language")}
        className={`flex h-8 items-center gap-1.5 rounded px-2 text-xs font-semibold ${dark ? "text-white hover:bg-white/10" : "text-ink hover:bg-surface"}`}
      >
        <Globe className="h-3.5 w-3.5" aria-hidden />
        <span className="max-w-[7rem] truncate">{current?.nativeName ?? locale.toUpperCase()}</span>
        <ChevronDown className="h-3 w-3" aria-hidden />
      </button>
      {open && (
        <ul role="listbox" aria-label={t("language")} className="absolute right-0 z-[90] mt-1 max-h-80 w-56 overflow-auto rounded-lg border border-neutral-200 bg-white py-1 text-ink shadow-card">
          {languages.map((l) => (
            <li key={l.code} role="option" aria-selected={l.code === locale}>
              <button type="button" lang={l.code} onClick={() => choose(l.code)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-surface">
                <span>
                  <span className="font-medium">{l.nativeName}</span>
                  {l.nativeName !== l.englishName && <span className="ml-2 text-xs text-muted">{l.englishName}</span>}
                </span>
                {l.code === locale && <Check className="h-4 w-4 text-brand-ink" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
