"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { SafeImg } from "../safe-img";
import { SmartLink } from "../smart-link";
import { buttonClass, cn } from "../ui";

const HEADLINE = "font-display text-[26px] font-extrabold uppercase leading-[1.12] tracking-tight sm:text-3xl lg:text-[40px]";

export interface HeroSlide {
  id: string;
  headline: string;
  subtitle: string | null;
  imageUrl: string;
  imageAlt: string | null;
  primary: { label: string; url: string } | null;
  secondary: { label: string; url: string } | null;
}

/**
 * Split-banner carousel: copy on a light panel (left), imagery on a slanted panel (right).
 * Auto-advances, pauses on hover/focus, and is fully disabled for users who prefer reduced motion.
 */
export function Hero({ slides }: { slides: HeroSlide[] }) {
  const a11y = useTranslations("a11y");
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = useRef(false);
  const count = slides.length;

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);
  const go = useCallback((i: number) => setIndex(((i % count) + count) % count), [count]);
  useEffect(() => {
    if (count < 2 || paused) return;
    const id = setInterval(() => !reduced.current && setIndex((i) => (i + 1) % count), 6500);
    return () => clearInterval(id);
  }, [count, paused]);

  if (!count) return null;
  return (
    <section
      className="relative overflow-hidden bg-surface"
      aria-roledescription="carousel"
      aria-label="Jack's"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="relative">
        {slides.map((s, i) => (
          <div
            key={s.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} / ${count}`}
            aria-hidden={i !== index}
            className={cn("grid transition-[opacity,visibility] duration-300 md:min-h-[400px] md:grid-cols-[1fr_1.15fr]", i === index ? "visible relative opacity-100" : "pointer-events-none invisible absolute inset-0 opacity-0")}
          >
            <div className="order-2 flex flex-col justify-center bg-gradient-to-br from-[#F4F7FA] to-white px-6 py-8 md:order-1 md:px-10 lg:px-14">
              {/* only the first slide is the page's <h1>; the others are plain headings */}
              {i === 0 ? <h1 className={HEADLINE}>{s.headline}</h1> : <h2 className={HEADLINE}>{s.headline}</h2>}
              {s.subtitle && <p className="mt-4 max-w-md text-sm leading-relaxed text-ink/80 md:text-base">{s.subtitle}</p>}
              <div className="mt-6 flex flex-wrap gap-3">
                {s.primary && (
                  <SmartLink href={s.primary.url} className={buttonClass("primary", "lg")} tabIndex={i === index ? 0 : -1}>
                    {s.primary.label}
                  </SmartLink>
                )}
                {s.secondary && (
                  <SmartLink href={s.secondary.url} className={buttonClass("outline", "lg")} tabIndex={i === index ? 0 : -1}>
                    {s.secondary.label}
                  </SmartLink>
                )}
              </div>
            </div>
            <div className="order-1 h-52 overflow-hidden sm:h-64 md:order-2 md:h-auto md:[clip-path:polygon(9%_0,100%_0,100%_100%,0_100%)]">
              <SafeImg src={s.imageUrl} alt={s.imageAlt ?? ""} eager={i === 0} className="h-full w-full object-cover" />
            </div>
          </div>
        ))}
      </div>

      {count > 1 && (
        <>
          <button onClick={() => go(index - 1)} aria-label={a11y("prevSlide")} className="absolute left-2 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow hover:bg-white md:flex">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button onClick={() => go(index + 1)} aria-label={a11y("nextSlide")} className="absolute right-2 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow hover:bg-white md:flex">
            <ChevronRight className="h-5 w-5" />
          </button>
          <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2 md:left-[42%]">
            {slides.map((s, i) => (
              <button key={s.id} onClick={() => go(i)} aria-label={a11y("goToSlide", { n: i + 1 })} aria-current={i === index} className={cn("h-2 rounded-full transition-all", i === index ? "w-6 bg-brand" : "w-2 bg-neutral-400 hover:bg-neutral-500")} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
