"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Info, Star, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { del, patch, reportError, upload } from "@/lib/client-api";
import { assetUrl } from "@/lib/format";
import { toast } from "@/lib/stores";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, Input, Select, ToggleField } from "@/components/ui/form";
import { qk } from "./hooks";
import type { ProductDetail, ProductImage } from "./types";

const MAX_BYTES = 5 * 1024 * 1024;

/** Shown on the "new product" screen: images need a saved product to attach to. */
export function ImagesHint() {
  return (
    <Card>
      <CardHeader><CardTitle>Images</CardTitle></CardHeader>
      <CardContent>
        <Alert kind="info" title="Add images after saving">Product images are uploaded once the product has been created. Save it first, then you'll land on the editor where you can upload photos.</Alert>
      </CardContent>
    </Card>
  );
}

export function ProductImages({ product }: { product: ProductDetail }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [alt, setAlt] = useState("");
  const [variantId, setVariantId] = useState("");
  const [primary, setPrimary] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ProductImage | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: qk.product(product.id) });

  const uploadFiles = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    let ok = 0;
    for (const [i, file] of list.entries()) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { reportError(null, `${file.name}: only JPEG, PNG or WebP images are allowed`); continue; }
      if (file.size > MAX_BYTES) { reportError(null, `${file.name}: image is too large (max 5 MB)`); continue; }
      setProgress(`Uploading ${i + 1} of ${list.length}…`);
      const form = new FormData();
      form.append("file", file);
      if (alt.trim()) form.append("alt", alt.trim());
      if (variantId) form.append("variantId", variantId);
      if (primary && ok === 0) form.append("isPrimary", "true");
      try {
        await upload(`/admin/products/${product.id}/images`, form);
        ok++;
      } catch (e) {
        reportError(e, `Couldn't upload ${file.name}`);
      }
    }
    setProgress(null);
    if (input.current) input.current.value = "";
    if (ok) {
      toast.success(ok === 1 ? "Image uploaded" : `${ok} images uploaded`);
      setAlt("");
      setPrimary(false);
      await refresh();
    }
  };

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { alt?: string; isPrimary?: boolean } }) => patch(`/admin/images/${id}`, body),
    onSuccess: () => { toast.success("Image updated"); void refresh(); },
    onError: (e) => reportError(e),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/admin/images/${id}`),
    onSuccess: () => { toast.success("Image deleted"); setToDelete(null); void refresh(); },
    onError: (e) => reportError(e),
  });

  const variantName = (id: string | null) => product.variants.find((v) => v.id === id)?.sku;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Images</CardTitle>
          <CardDescription>JPEG, PNG or WebP, up to 5 MB each. The primary image is the one shown in listings.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 rounded-lg border bg-muted/30 p-4 md:grid-cols-2">
          <Field label="Alt text" htmlFor="img-alt" hint="Describe the photo for screen readers (applies to the files you pick next).">
            <Input id="img-alt" value={alt} maxLength={200} onChange={(e) => setAlt(e.target.value)} />
          </Field>
          <Field label="Belongs to variant" htmlFor="img-variant" hint="Optional — tie a photo to one colour/size.">
            <Select id="img-variant" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
              <option value="">Whole product</option>
              {product.variants.map((v) => <option key={v.id} value={v.id}>{v.sku}</option>)}
            </Select>
          </Field>
          <div className="md:col-span-2"><ToggleField id="img-primary" label="Make the first uploaded image primary" checked={primary} onCheckedChange={setPrimary} /></div>
          <div className="flex items-center gap-3 md:col-span-2">
            <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Choose image files" onChange={(e) => void uploadFiles(e.target.files)} />
            <Button onClick={() => input.current?.click()} loading={progress !== null}><ImagePlus /> Upload images</Button>
            {progress && <span role="status" className="text-sm text-muted-foreground">{progress}</span>}
          </div>
        </div>

        {product.images.length === 0 ? (
          <EmptyState title="No images yet" hint="Upload at least one photo so the product looks right in the shop." />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {product.images.map((img) => (
              <ImageCard key={`${img.id}:${img.alt ?? ""}`} img={img} variantSku={variantName(img.variantId)} busy={update.isPending && update.variables?.id === img.id}
                onAlt={(a) => update.mutate({ id: img.id, body: { alt: a } })} onPrimary={() => update.mutate({ id: img.id, body: { isPrimary: true } })} onDelete={() => setToDelete(img)} />
            ))}
          </ul>
        )}
        <p className="flex items-start gap-2 text-xs text-muted-foreground"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />Deleting the primary image promotes the next one automatically.</p>
      </CardContent>

      <ConfirmDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)} destructive title="Delete this image?" confirmLabel="Delete image" loading={remove.isPending}
        description="The file is removed from the shop and can't be recovered." onConfirm={() => { if (toDelete) remove.mutate(toDelete.id); }}>
        {toDelete && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={assetUrl(toDelete.url) ?? ""} alt={toDelete.alt ?? "Image to delete"} className="mx-auto max-h-48 rounded-md border object-contain" />
        )}
      </ConfirmDialog>
    </Card>
  );
}

function ImageCard({ img, variantSku, busy, onAlt, onPrimary, onDelete }: { img: ProductImage; variantSku?: string; busy: boolean; onAlt: (a: string) => void; onPrimary: () => void; onDelete: () => void }) {
  const [alt, setAlt] = useState(img.alt ?? "");
  const changed = alt.trim() !== (img.alt ?? "");
  return (
    <li className="overflow-hidden rounded-lg border bg-background">
      <div className="relative aspect-square bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={assetUrl(img.url) ?? ""} alt={img.alt ?? ""} className="h-full w-full object-cover" loading="lazy" />
        <div className="absolute left-2 top-2 flex gap-1">
          {img.isPrimary && <Badge tone="dark">Primary</Badge>}
          {variantSku && <Badge tone="blue">{variantSku}</Badge>}
        </div>
      </div>
      <div className="space-y-2 p-3">
        <Field label="Alt text" htmlFor={`alt-${img.id}`}>
          <Input id={`alt-${img.id}`} value={alt} maxLength={200} onChange={(e) => setAlt(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          {changed && <Button size="sm" onClick={() => onAlt(alt.trim())} loading={busy}>Save alt</Button>}
          {!img.isPrimary && <Button size="sm" variant="outline" onClick={onPrimary} disabled={busy}><Star /> Make primary</Button>}
          <Button size="icon" variant="ghost" className="ml-auto h-8 w-8 text-destructive hover:text-destructive" onClick={onDelete} aria-label="Delete image"><Trash2 /></Button>
        </div>
      </div>
    </li>
  );
}
