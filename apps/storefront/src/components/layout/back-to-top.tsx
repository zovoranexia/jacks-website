"use client";

import { ArrowUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { cn } from "../ui";

/** Show the button once the visitor has scrolled roughly one screen. */
const THRESHOLD = 600;

/**
 * Floating "back to top" button (bottom-right). Sits below the cart drawer / mobile menu (z-50+) and
 * away from the toast stack (bottom-centre). Hidden — and removed from the tab order — until needed.
 */
export function BackToTop() {
  const t = useTranslations("a11y");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setVisible(window.scrollY > THRESHOLD);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update); // one state update per frame at most
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const goTop = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    // The button disappears at the top, so hand keyboard focus to the first thing on the page
    // (the "skip to content" link) instead of letting it fall back to <body>.
    document.querySelector<HTMLAnchorElement>('a[href="#content"]')?.focus({ preventScroll: true });
  };

  return (
    <button
      type="button"
      onClick={goTop}
      aria-label={t("backToTop")}
      title={t("backToTop")}
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      className={cn(
        // Brand-green fill + white ring + green glow: stays clearly visible over the black footer AND on white pages.
        "fixed bottom-5 right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-brand text-ink shadow-glow transition-all duration-300 hover:scale-110 hover:bg-brand-hover focus-visible:outline-white sm:bottom-6 sm:right-6",
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0",
      )}
    >
      <ArrowUp className="h-5 w-5" aria-hidden />
    </button>
  );
}
