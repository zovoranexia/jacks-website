"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, get, patch, post } from "@/lib/client-api";
import { toast } from "@/lib/stores";
import { ErrorState, FormDialog, TranslationNote } from "../settings/common";
import { englishError, fromTValue, toTValue, TranslationTabs, type TField, type TValue } from "../translation-tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { Skeleton } from "../ui/data";
import { Field, Input, ToggleField } from "../ui/form";

export interface CmsPageRow { id: string; slug: string; isPublished: boolean; title: string; locales: string[]; updatedAt: string }
interface CmsPageFull { id: string; slug: string; isPublished: boolean; translations: { locale: string; title: string; body: string; seoDescription: string | null }[] }

const FIELDS: TField[] = [
  { key: "title", label: "Title", required: true, maxLength: 160 },
  { key: "body", label: "Body", type: "textarea", rows: 10, required: true, maxLength: 50_000, hint: "Plain text. It is never rendered as HTML, so tags or markup will show up literally. Use blank lines between paragraphs." },
  { key: "seoDescription", label: "Search engine description", type: "textarea", rows: 2, maxLength: 320, hint: "Optional. Up to 320 characters." },
];
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Create (page = null) or edit; edit loads the full page (all translations) first. */
export function PageDialog({ page, onClose }: { page: CmsPageRow | null; onClose: () => void }) {
  const full = useQuery({ queryKey: ["cms-page", page?.id], enabled: !!page, queryFn: () => get<CmsPageFull>(`/admin/cms-pages/${page!.id}`), staleTime: 0, gcTime: 0 });

  if (page && (full.isPending || full.isError)) {
    return (
      <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
        <DialogContent wide>
          <DialogHeader><DialogTitle>Edit page: {page.title}</DialogTitle><DialogDescription>Loading the page content…</DialogDescription></DialogHeader>
          {full.isError ? <ErrorState error={full.error} onRetry={() => void full.refetch()} /> : <div className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-64" /></div>}
        </DialogContent>
      </Dialog>
    );
  }
  return <PageForm page={page ? full.data! : null} onClose={onClose} />;
}

function PageForm({ page, onClose }: { page: CmsPageFull | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [slug, setSlug] = useState(page?.slug ?? "");
  const [published, setPublished] = useState(page?.isPublished ?? false);
  const [tr, setTr] = useState<TValue>(() => toTValue(page?.translations, FIELDS));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => (page ? patch(`/admin/cms-pages/${page.id}`, body) : post("/admin/cms-pages", body)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cms-pages"] });
      void qc.invalidateQueries({ queryKey: ["cms-page"] });
      toast.success(page ? "Page updated" : "Page created");
      onClose();
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't save the page"),
  });

  const submit = () => {
    const err: Record<string, string> = {};
    if (!page && (!SLUG_RE.test(slug.trim()) || slug.trim().length > 60)) err.slug = "Lower-case letters, digits and single hyphens, e.g. returns-policy (max 60)";
    const en = englishError(tr, FIELDS);
    if (en) err.tr = en;
    setErrors(err);
    setServerError(null);
    if (Object.keys(err).length) return;
    const body: Record<string, unknown> = { isPublished: published, translations: fromTValue(tr, FIELDS) };
    if (!page) body.slug = slug.trim();
    save.mutate(body);
  };

  return (
    <FormDialog title={page ? `Edit page: /${page.slug}` : "New page"} wide saving={save.isPending} error={serverError} onClose={onClose} onSubmit={submit} submitLabel={page ? "Save changes" : "Create page"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Slug (web address)" required htmlFor="pg-slug" error={errors.slug} hint={page ? "A page's address can't be changed." : "The page will live at /page/<slug> on the storefront."}>
          <Input id="pg-slug" value={slug} disabled={!!page} maxLength={60} onChange={(e) => setSlug(e.target.value.toLowerCase())} aria-invalid={!!errors.slug} className="font-mono" />
        </Field>
        <ToggleField id="pg-pub" label="Published" hint="Unpublished pages are hidden from customers." checked={published} onCheckedChange={setPublished} />
      </div>
      <div className="space-y-1.5">
        <TranslationTabs idPrefix="pg" value={tr} onChange={setTr} fields={FIELDS} />
        {errors.tr && <p role="alert" className="text-xs font-medium text-destructive">{errors.tr}</p>}
        <TranslationNote />
      </div>
    </FormDialog>
  );
}
