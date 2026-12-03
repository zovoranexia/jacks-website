"use client";

import { ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { Flag } from "./flags";

interface Lang {
  code: string;
  nativeName: string;
  englishName: string;
}

/**
 * Language menu: a button showing the current flag + language, opening a two-column panel of flags and native names
 * with the active language highlighted. Arrow keys / Home / End move between languages, Escape closes and returns focus.
 */
export function LanguageSwitcher({ languages, dark = true, className }: { languages: Lang[]; dark?: boolean; className?: string }) {
  const locale = useLocale();
  const t = useTranslations("a11y");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  // close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // move focus to the active language when the panel opens
  useEffect(() => {
    if (!open) return;
    const i = Math.max(0, languages.findIndex((l) => l.code === locale));
    items.current[i]?.focus();
  }, [open, languages, locale]);

  const current = languages.find((l) => l.code === locale);
  const choose = (code: string) => {
    setOpen(false);
    if (code === locale) return trigger.current?.focus();
    const qs = search.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { locale: code });
  };

  const onListKey = (e: React.KeyboardEvent) => {
    const n = languages.length;
    const at = items.current.findIndex((b) => b === document.activeElement);
    const go = (i: number) => {
      e.preventDefault();
      items.current[(i + n) % n]?.focus();
    };
    if (e.key === "ArrowDown") go(at + 2); // the grid has two columns
    else if (e.key === "ArrowUp") go(at - 2);
    else if (e.key === "ArrowRight") go(at + 1);
    else if (e.key === "ArrowLeft") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(n - 1);
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div ref={ref} className={`relative shrink-0 ${className ?? ""}`}>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t("language")}: ${current?.nativeName ?? locale}`}
        className={`flex h-8 items-center gap-2 rounded px-2 text-xs font-semibold ${dark ? "text-white hover:bg-white/10" : "text-ink hover:bg-surface"}`}
      >
        <Flag code={locale} className="!h-[15px] !w-5" />
        <span className="max-w-[7rem] truncate" lang={locale}>{current?.nativeName ?? locale.toUpperCase()}</span>
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-[90] mt-2 max-h-[75vh] w-[min(23rem,calc(100vw-1.5rem))] overflow-auto rounded-2xl border border-neutral-200 bg-white p-2 text-ink shadow-card">
          <ul role="listbox" aria-label={t("language")} onKeyDown={onListKey} className="grid grid-cols-2 gap-1">
            {languages.map((l, i) => {
              const active = l.code === locale;
              return (
                <li key={l.code} role="option" aria-selected={active}>
                  <button
                    ref={(el) => {
                      items.current[i] = el;
                    }}
                    type="button"
                    lang={l.code}
                    title={l.englishName}
                    onClick={() => choose(l.code)}
                    className={`flex min-h-[2.75rem] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:gap-3 sm:px-3 ${active ? "bg-ink font-semibold text-white" : "hover:bg-surface"}`}
                  >
                    <Flag code={l.code} />
                    <span className="min-w-0 break-words">{l.nativeName}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
