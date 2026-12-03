"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, patch, post } from "@/lib/client-api";
import { diliLocalToIso, isoToDiliLocal } from "@/lib/format";
import { toast } from "@/lib/stores";
import { ImageUpload } from "../image-upload";
import { FormDialog, linkError, ScheduleFields, TranslationNote } from "../settings/common";
import { englishError, fromTValue, toTValue, TranslationTabs, type TField, type TValue } from "../translation-tabs";
import { Field, Input, Select, ToggleField } from "../ui/form";

export type Placement = "HERO" | "PROMO_STRIP" | "CATEGORY_SPOTLIGHT";
export interface Banner {
  id: string; placement: Placement; imageUrl: string; mobileImageUrl: string | null; primaryCtaUrl: string | null; secondaryCtaUrl: string | null;
  sortOrder: number; isActive: boolean; startsAt: string | null; endsAt: string | null; status: "LIVE" | "SCHEDULED" | "EXPIRED" | "DISABLED"; headline: string;
  translations: { locale: string; headline: string; subtitle: string | null; primaryCtaLabel: string | null; secondaryCtaLabel: string | null; imageAlt: string | null }[];
}

export const PLACEMENT_LABEL: Record<Placement, string> = { HERO: "Hero", PROMO_STRIP: "Promo strip", CATEGORY_SPOTLIGHT: "Category spotlight" };

const FIELDS: TField[] = [
  { key: "headline", label: "Headline", required: true, maxLength: 160 },
  { key: "subtitle", label: "Subtitle", type: "textarea", rows: 2, maxLength: 300 },
  { key: "primaryCtaLabel", label: "Primary button label", maxLength: 40 },
  { key: "secondaryCtaLabel", label: "Secondary button label", maxLength: 40 },
  { key: "imageAlt", label: "Image description (alt text)", maxLength: 200, hint: "Read aloud by screen readers." },
];

export function BannerDialog({ item, onClose }: { item: Banner | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [imageUrl, setImageUrl] = useState<string | null>(item?.imageUrl ?? null);
  const [mobileUrl, setMobileUrl] = useState<string | null>(item?.mobileImageUrl ?? null);
  const [tr, setTr] = useState<TValue>(() => toTValue(item?.translations, FIELDS));
  const [primaryUrl, setPrimaryUrl] = useState(item?.primaryCtaUrl ?? "");
  const [secondaryUrl, setSecondaryUrl] = useState(item?.secondaryCtaUrl ?? "");
  const [placement, setPlacement] = useState<Placement>(item?.placement ?? "HERO");
  const [sort, setSort] = useState(item?.sortOrder.toString() ?? "0");
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [sched, setSched] = useState({ startsAt: isoToDiliLocal(item?.startsAt), endsAt: isoToDiliLocal(item?.endsAt) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => (item ? patch(`/admin/banners/${item.id}`, body) : post("/admin/banners", body)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["banners"] });
      toast.success(item ? "Banner updated" : "Banner created");
      onClose();
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't save the banner"),
  });

  const submit = () => {
    const err: Record<string, string> = {};
    if (!imageUrl) err.image = "Upload the banner image";
    const en = englishError(tr, FIELDS);
    if (en) err.tr = en;
    const l1 = linkError(primaryUrl);
    if (l1) err.primary = l1;
    const l2 = linkError(secondaryUrl);
    if (l2) err.secondary = l2;
    if (!/^-?\d+$/.test(sort.trim())) err.sort = "Whole number";
    if (sched.startsAt && sched.endsAt && sched.endsAt <= sched.startsAt) err.sched = "The end must be after the start";
    setErrors(err);
    setServerError(null);
    if (Object.keys(err).length) return;
    const body: Record<string, unknown> = {
      imageUrl, mobileImageUrl: mobileUrl, primaryCtaUrl: primaryUrl.trim() || null, secondaryCtaUrl: secondaryUrl.trim() || null,
      sortOrder: Number(sort), isActive, startsAt: diliLocalToIso(sched.startsAt), endsAt: diliLocalToIso(sched.endsAt), translations: fromTValue(tr, FIELDS),
    };
    if (!item) body.placement = placement; // the API doesn't accept a placement change on update
    save.mutate(body);
  };

  return (
    <FormDialog title={item ? "Edit banner" : "New banner"} wide saving={save.isPending} error={serverError} onClose={onClose} onSubmit={submit} submitLabel={item ? "Save changes" : "Create banner"}>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5 sm:col-span-2">
          <p className="text-sm font-medium">Banner image <span className="text-destructive" aria-hidden>*</span></p>
          <ImageUpload value={imageUrl} onChange={setImageUrl} label="Upload banner image" aspect="aspect-[16/6]" />
          {errors.image ? <p role="alert" className="text-xs font-medium text-destructive">{errors.image}</p> : <p className="text-xs text-muted-foreground">Wide image (about 1920×720). JPEG, PNG or WebP, max 5 MB.</p>}
        </div>
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Mobile image (optional)</p>
          <ImageUpload value={mobileUrl} onChange={setMobileUrl} label="Upload mobile image" aspect="aspect-[3/4]" />
          <p className="text-xs text-muted-foreground">Used on phones instead of the main image.</p>
        </div>
      </div>

      <div className="space-y-1.5">
        <TranslationTabs idPrefix="bn" value={tr} onChange={setTr} fields={FIELDS} />
        {errors.tr && <p role="alert" className="text-xs font-medium text-destructive">{errors.tr}</p>}
        <TranslationNote />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Primary button link" htmlFor="bn-url1" error={errors.primary} hint="Internal path (/shop) or https:// URL.">
          <Input id="bn-url1" value={primaryUrl} maxLength={300} onChange={(e) => setPrimaryUrl(e.target.value)} placeholder="/shop" aria-invalid={!!errors.primary} />
        </Field>
        <Field label="Secondary button link" htmlFor="bn-url2" error={errors.secondary} hint="Internal path (/c/women) or https:// URL.">
          <Input id="bn-url2" value={secondaryUrl} maxLength={300} onChange={(e) => setSecondaryUrl(e.target.value)} placeholder="/c/women" aria-invalid={!!errors.secondary} />
        </Field>
        <Field label="Placement" htmlFor="bn-place" hint={item ? "Placement can't be changed after creation." : undefined}>
          <Select id="bn-place" value={placement} disabled={!!item} onChange={(e) => setPlacement(e.target.value as Placement)}>
            {(Object.keys(PLACEMENT_LABEL) as Placement[]).map((p) => <option key={p} value={p}>{PLACEMENT_LABEL[p]}</option>)}
          </Select>
        </Field>
        <Field label="Order" htmlFor="bn-sort" error={errors.sort} hint="Lowest number first.">
          <Input id="bn-sort" inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} aria-invalid={!!errors.sort} />
        </Field>
      </div>
      <ScheduleFields idPrefix="bn" startsAt={sched.startsAt} endsAt={sched.endsAt} onChange={setSched} error={errors.sched} />
      <ToggleField id="bn-active" label="Active" hint="Switch off to hide the banner without deleting it." checked={isActive} onCheckedChange={setIsActive} />
    </FormDialog>
  );
}
