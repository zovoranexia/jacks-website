"use client";

import { ImageOff } from "lucide-react";
import { useState } from "react";
import { assetUrl } from "@/lib/format";
import { cn } from "./ui";

/** <img> with a graceful placeholder when the source is missing or fails to load. */
export function SafeImg({ src, alt, className, eager }: { src: string | null | undefined; alt: string; className?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  const url = assetUrl(src);
  if (!url || failed) {
    return (
      <div className={cn("flex items-center justify-center bg-gradient-to-br from-brand-soft to-surface text-brand-ink/40", className)} role="img" aria-label={alt}>
        <ImageOff className="h-8 w-8" aria-hidden />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setFailed(true)} />;
}
