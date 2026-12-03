"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, patch, post } from "@/lib/client-api";
import { diliLocalToIso, isoToDiliLocal } from "@/lib/format";
import { toast } from "@/lib/stores";
import { FormDialog, linkError, ScheduleFields, TranslationNote } from "../settings/common";
import { englishError, fromTValue, toTValue, TranslationTabs, type TField, type TValue } from "../translation-tabs";
import { Field, Input, ToggleField } from "../ui/form";

export interface Announcement {
  id: string; linkUrl: string | null; sortOrder: number; isActive: boolean; startsAt: string | null; endsAt: string | null;
  status: "LIVE" | "SCHEDULED" | "EXPIRED" | "DISABLED"; text: string; translations: { locale: string; text: string }[];
}

const FIELDS: TField[] = [{ key: "text", label: "Message", required: true, maxLength: 240, hint: "Up to 240 characters. Shown in the strip at the very top of the storefront." }];

export function AnnouncementDialog({ item, onClose }: { item: Announcement | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [tr, setTr] = useState<TValue>(() => toTValue(item?.translations, FIELDS));
  const [link, setLink] = useState(item?.linkUrl ?? "");
  const [sort, setSort] = useState(item?.sortOrder.toString() ?? "0");
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [sched, setSched] = useState({ startsAt: isoToDiliLocal(item?.startsAt), endsAt: isoToDiliLocal(item?.endsAt) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => (item ? patch(`/admin/announcements/${item.id}`, body) : post("/admin/announcements", body)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["announcements"] });
      toast.success(item ? "Announcement updated" : "Announcement created");
      onClose();
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't save the announcement"),
  });

  const submit = () => {
    const err: Record<string, string> = {};
    const en = englishError(tr, FIELDS);
    if (en) err.tr = en;
    const le = linkError(link);
    if (le) err.link = le;
    if (!/^-?\d+$/.test(sort.trim())) err.sort = "Whole number";
    if (sched.startsAt && sched.endsAt && sched.endsAt <= sched.startsAt) err.sched = "The end must be after the start";
    setErrors(err);
    setServerError(null);
    if (Object.keys(err).length) return;
    save.mutate({
      translations: fromTValue(tr, FIELDS), linkUrl: link.trim() || null, sortOrder: Number(sort), isActive,
      startsAt: diliLocalToIso(sched.startsAt), endsAt: diliLocalToIso(sched.endsAt),
    });
  };

  return (
    <FormDialog title={item ? "Edit announcement" : "New announcement"} wide saving={save.isPending} error={serverError} onClose={onClose} onSubmit={submit} submitLabel={item ? "Save changes" : "Create announcement"}>
      <div className="space-y-1.5">
        <TranslationTabs idPrefix="an" value={tr} onChange={setTr} fields={FIELDS} />
        {errors.tr && <p role="alert" className="text-xs font-medium text-destructive">{errors.tr}</p>}
        <TranslationNote />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Link (optional)" htmlFor="an-link" error={errors.link} hint="An internal path like /shop, or a full https:// URL.">
          <Input id="an-link" value={link} maxLength={300} onChange={(e) => setLink(e.target.value)} placeholder="/shop" aria-invalid={!!errors.link} />
        </Field>
        <Field label="Order" htmlFor="an-sort" error={errors.sort} hint="Lowest number shows first. Only the first live announcement is displayed.">
          <Input id="an-sort" inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} aria-invalid={!!errors.sort} />
        </Field>
      </div>
      <ScheduleFields idPrefix="an" startsAt={sched.startsAt} endsAt={sched.endsAt} onChange={setSched} error={errors.sched} />
      <ToggleField id="an-active" label="Active" hint="Switch off to hide it without deleting." checked={isActive} onCheckedChange={setIsActive} />
    </FormDialog>
  );
}
