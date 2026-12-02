"use client";

import { useState } from "react";
import { SafeImg } from "../safe-img";
import { cn } from "../ui";

export function Gallery({ images, title }: { images: { id: string; url: string; alt: string | null }[]; title: string }) {
  const [active, setActive] = useState(0);
  const current = images[active];
  return (
    <div className="grid gap-3 md:grid-cols-[72px_1fr]">
      {images.length > 1 && (
        <ul className="order-2 flex gap-2 overflow-x-auto md:order-1 md:flex-col" aria-label={title}>
          {images.map((img, i) => (
            <li key={img.id} className="shrink-0">
              <button type="button" onClick={() => setActive(i)} aria-label={`${title} ${i + 1}`} aria-current={i === active} className={cn("block h-[72px] w-[60px] overflow-hidden rounded-md border-2", i === active ? "border-ink" : "border-transparent hover:border-neutral-300")}>
                <SafeImg src={img.url} alt="" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="order-1 aspect-[4/5] overflow-hidden rounded-xl bg-surface md:order-2">
        <SafeImg src={current?.url} alt={current?.alt ?? title} eager className="h-full w-full object-cover" />
      </div>
    </div>
  );
}
