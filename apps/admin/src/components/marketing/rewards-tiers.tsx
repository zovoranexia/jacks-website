"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { ApiError, get, patch, post } from "@/lib/client-api";
import { toast } from "@/lib/stores";
import { englishError, fromTValue, toTValue, TranslationTabs, type TField, type TValue } from "../translation-tabs";
import { FormDialog, QueryBoundary, TranslationNote } from "../settings/common";
import { Button } from "../ui/button";
import { Badge, EmptyState, Table, TBody, TD, TH, THead, TR } from "../ui/data";
import { Field, Input, ToggleField } from "../ui/form";

export interface Tier {
  id: string; code: string; name: string; minLifetimePoints: number; earnMultiplier: string; sortOrder: number; isActive: boolean; members: number;
  translations: { locale: string; name: string; description: string | null }[];
}

const FIELDS: TField[] = [
  { key: "name", label: "Name", required: true, maxLength: 60 },
  { key: "description", label: "Description", type: "textarea", rows: 3, maxLength: 300 },
];
const CODE_RE = /^[A-Z][A-Z0-9_]{1,19}$/;
const MULT_RE = /^\d(\.\d{1,2})?$/;

export function TiersPanel() {
  const [editing, setEditing] = useState<Tier | "new" | null>(null);
  const tiers = useQuery({ queryKey: ["reward-tiers"], queryFn: () => get<Tier[]>("/admin/rewards/tiers") });
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="max-w-xl text-sm text-muted-foreground">Members move up a tier as their lifetime points grow. Higher tiers earn points faster through the multiplier.</p>
        <Button onClick={() => setEditing("new")}><Plus /> New tier</Button>
      </div>
      <QueryBoundary q={tiers} isEmpty={(d) => d.length === 0} rows={4} empty={<EmptyState title="No tiers yet" hint="Create the first tier (usually starting at 0 points)." />}>
        {(d) => (
          <Table>
            <THead><TR><TH>Tier</TH><TH>From lifetime points</TH><TH>Earn multiplier</TH><TH>Order</TH><TH>Members</TH><TH>Status</TH><TH><span className="sr-only">Actions</span></TH></TR></THead>
            <TBody>
              {d.map((t) => (
                <TR key={t.id}>
                  <TD><div className="font-semibold">{t.name}</div><div className="font-mono text-xs text-muted-foreground">{t.code}</div></TD>
                  <TD className="tnum">{t.minLifetimePoints.toLocaleString("en-US")}</TD>
                  <TD className="tnum">×{t.earnMultiplier}</TD>
                  <TD className="tnum">{t.sortOrder}</TD>
                  <TD className="tnum">{t.members}</TD>
                  <TD><Badge tone={t.isActive ? "green" : "red"}>{t.isActive ? "Active" : "Inactive"}</Badge></TD>
                  <TD><div className="flex justify-end"><Button variant="ghost" size="icon" aria-label={`Edit ${t.name}`} onClick={() => setEditing(t)}><Pencil /></Button></div></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </QueryBoundary>
      {editing && <TierDialog tier={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function TierDialog({ tier, onClose }: { tier: Tier | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState(tier?.code ?? "");
  const [min, setMin] = useState(tier?.minLifetimePoints.toString() ?? "0");
  const [mult, setMult] = useState(tier?.earnMultiplier ?? "1.00");
  const [sort, setSort] = useState(tier?.sortOrder.toString() ?? "0");
  const [isActive, setIsActive] = useState(tier?.isActive ?? true);
  const [tr, setTr] = useState<TValue>(() => toTValue(tier?.translations, FIELDS));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => (tier ? patch(`/admin/rewards/tiers/${tier.id}`, body) : post("/admin/rewards/tiers", body)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["reward-tiers"] });
      toast.success(tier ? "Tier updated" : "Tier created");
      onClose();
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't save the tier"),
  });

  const submit = () => {
    const err: Record<string, string> = {};
    if (!tier && !CODE_RE.test(code.trim())) err.code = "2–20 characters: capital letters, digits or _, starting with a letter";
    if (!/^\d+$/.test(min.trim())) err.min = "Whole number, 0 or more";
    const m = mult.trim();
    if (!MULT_RE.test(m) || parseFloat(m) <= 0) err.mult = "Use a number like 1, 1.25 or 2.5 (above 0, below 10)";
    if (!/^-?\d+$/.test(sort.trim())) err.sort = "Whole number";
    const en = englishError(tr, FIELDS);
    if (en) err.tr = en;
    setErrors(err);
    setServerError(null);
    if (Object.keys(err).length) return;
    const body: Record<string, unknown> = {
      minLifetimePoints: Number(min), earnMultiplier: m, sortOrder: Number(sort), isActive, translations: fromTValue(tr, FIELDS),
    };
    if (!tier) body.code = code.trim();
    save.mutate(body);
  };

  return (
    <FormDialog title={tier ? `Edit tier: ${tier.name}` : "New reward tier"} wide saving={save.isPending} error={serverError} onClose={onClose} onSubmit={submit} submitLabel={tier ? "Save changes" : "Create tier"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" required htmlFor="rt-code" error={errors.code} hint={tier ? "A tier code can't be changed." : "e.g. SILVER. Capital letters, digits and _."}>
          <Input id="rt-code" value={code} disabled={!!tier} maxLength={20} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-invalid={!!errors.code} className="font-mono" />
        </Field>
        <Field label="Display order" htmlFor="rt-sort" error={errors.sort}>
          <Input id="rt-sort" inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} aria-invalid={!!errors.sort} />
        </Field>
        <Field label="Lifetime points needed" required htmlFor="rt-min" error={errors.min} hint="Members reach this tier once their lifetime points hit this number.">
          <Input id="rt-min" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} aria-invalid={!!errors.min} />
        </Field>
        <Field label="Earn multiplier" required htmlFor="rt-mult" error={errors.mult} hint='"1.25" means 25% more points on every order.'>
          <Input id="rt-mult" inputMode="decimal" value={mult} onChange={(e) => setMult(e.target.value)} aria-invalid={!!errors.mult} />
        </Field>
      </div>
      <ToggleField id="rt-active" label="Active" hint="Inactive tiers are not shown to customers or assigned to members." checked={isActive} onCheckedChange={setIsActive} />
      <div className="space-y-1.5">
        <TranslationTabs idPrefix="rt" value={tr} onChange={setTr} fields={FIELDS} />
        {errors.tr && <p role="alert" className="text-xs font-medium text-destructive">{errors.tr}</p>}
        <TranslationNote />
      </div>
    </FormDialog>
  );
}
