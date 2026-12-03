"use client";

import { ImagePlus, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { reportError, upload } from "@/lib/client-api";
import { assetUrl } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

const MAX = 5 * 1024 * 1024;

/** Uploads an image to the public bucket via POST /admin/uploads and hands back its URL. */
export function ImageUpload({ value, onChange, label = "Upload image", aspect = "aspect-video", className }: { value: string | null | undefined; onChange: (url: string | null) => void; label?: string; aspect?: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const src = assetUrl(value);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return reportError(new Error("x"), "Only JPEG, PNG or WebP images are allowed");
    if (file.size > MAX) return reportError(new Error("x"), "Image is too large (max 5 MB)");
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const r = await upload<{ url: string }>("/admin/uploads", form);
      onChange(r.url);
    } catch (e) {
      reportError(e);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className={cn("relative flex items-center justify-center overflow-hidden rounded-lg border border-dashed bg-muted/50", aspect)}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex flex-col items-center gap-1 text-xs text-muted-foreground"><ImagePlus className="h-6 w-6" aria-hidden />No image</div>
        )}
        {busy && <div className="absolute inset-0 flex items-center justify-center bg-background/70"><Loader2 className="h-6 w-6 animate-spin" /></div>}
      </div>
      <div className="flex gap-2">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} aria-label={label} />
        <Button variant="outline" size="sm" onClick={() => input.current?.click()} disabled={busy}><ImagePlus /> {src ? "Replace" : label}</Button>
        {src && <Button variant="ghost" size="sm" onClick={() => onChange(null)}><X /> Remove</Button>}
      </div>
    </div>
  );
}
