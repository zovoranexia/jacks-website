"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, patch, post } from "@/lib/client-api";
import { diliLocalToIso, isoToDiliLocal } from "@/lib/format";
import { toast } from "@/lib/stores";
import { FormDialog, INT_RE, MONEY_RE, ScheduleFields, toCents } from "../settings/common";
import { Field, Input, Select, ToggleField } from "../ui/form";

export interface DiscountCode {
  id: string; code: string; description: string | null; type: "PERCENTAGE" | "FIXED_AMOUNT" | "FREE_SHIPPING";
  value: string | null; minOrderAmount: string | null; maxDiscountAmount: string | null; usageLimit: number | null; usageLimitPerUser: number | null;
  usedCount: number; startsAt: string | null; endsAt: string | null; isActive: boolean; status: "ACTIVE" | "SCHEDULED" | "EXPIRED" | "EXHAUSTED" | "DISABLED";
}

type Type = DiscountCode["type"];
const CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;
/** "15.00" → "15" for the form */
const plain = (v: string | null | undefined) => (v === null || v === undefined ? "" : v);

export function DiscountDialog({ item, onClose }: { item: DiscountCode | null; onClose: () => void }) {
  const qc = useQueryClient();
  const editing = !!item;
  const [code, setCode] = useState(item?.code ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [type, setType] = useState<Type>(item?.type ?? "PERCENTAGE");
  const [value, setValue] = useState(item && item.type !== "FREE_SHIPPING" ? plain(item.value) : "");
  const [minOrder, setMinOrder] = useState(plain(item?.minOrderAmount));
  const [maxDiscount, setMaxDiscount] = useState(plain(item?.maxDiscountAmount));
  const [usageLimit, setUsageLimit] = useState(item?.usageLimit?.toString() ?? "");
  const [perUser, setPerUser] = useState(item?.usageLimitPerUser?.toString() ?? "");
  const [sched, setSched] = useState({ startsAt: isoToDiliLocal(item?.startsAt), endsAt: isoToDiliLocal(item?.endsAt) });
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => (item ? patch(`/admin/discount-codes/${item.id}`, body) : post("/admin/discount-codes", body)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["discount-codes"] });
      toast.success(item ? "Discount code updated" : "Discount code created");
      onClose();
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't save the discount code"),
  });

  const submit = () => {
    const err: Record<string, string> = {};
    const c = code.trim().toUpperCase();
    if (!editing && !CODE_RE.test(c)) err.code = "3–32 characters: letters, digits, - or _";
    const v = value.trim();
    if (type === "PERCENTAGE") {
      if (!MONEY_RE.test(v) || parseFloat(v) < 1 || parseFloat(v) > 100) err.value = "Enter a percentage between 1 and 100";
    } else if (type === "FIXED_AMOUNT") {
      if (!MONEY_RE.test(v) || toCents(v) <= 0) err.value = "Enter an amount greater than $0 (up to 2 decimals)";
    }
    if (minOrder.trim() && !MONEY_RE.test(minOrder.trim())) err.minOrder = "Enter a USD amount like 25 or 25.50";
    if (type === "PERCENTAGE" && maxDiscount.trim() && !MONEY_RE.test(maxDiscount.trim())) err.maxDiscount = "Enter a USD amount like 10 or 10.50";
    if (usageLimit.trim() && (!INT_RE.test(usageLimit.trim()) || Number(usageLimit) < 1)) err.usageLimit = "Whole number, at least 1";
    if (perUser.trim() && (!INT_RE.test(perUser.trim()) || Number(perUser) < 1)) err.perUser = "Whole number, at least 1";
    if (sched.startsAt && sched.endsAt && sched.endsAt <= sched.startsAt) err.sched = "The end must be after the start";
    setErrors(err);
    setServerError(null);
    if (Object.keys(err).length) return;

    const body: Record<string, unknown> = {
      description: description.trim() || (editing ? "" : undefined),
      type,
      minOrderAmount: minOrder.trim() || null,
      maxDiscountAmount: type === "PERCENTAGE" ? maxDiscount.trim() || null : null,
      usageLimit: usageLimit.trim() ? Number(usageLimit) : null,
      usageLimitPerUser: perUser.trim() ? Number(perUser) : null,
      startsAt: diliLocalToIso(sched.startsAt),
      endsAt: diliLocalToIso(sched.endsAt),
      isActive,
    };
    if (type !== "FREE_SHIPPING") body.value = v;
    if (!editing) body.code = c;
    save.mutate(body);
  };

  return (
    <FormDialog title={editing ? `Edit ${item!.code}` : "New discount code"} wide saving={save.isPending} error={serverError} onClose={onClose} onSubmit={submit} submitLabel={editing ? "Save changes" : "Create code"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" required htmlFor="dc-code" error={errors.code} hint={editing ? "A code can't be renamed; create a new one instead." : "Customers type this at checkout. Saved in upper case."}>
          <Input id="dc-code" value={code} disabled={editing} maxLength={32} autoComplete="off" onChange={(e) => setCode(e.target.value.toUpperCase())} aria-invalid={!!errors.code} className="font-mono uppercase" />
        </Field>
        <Field label="Type" required htmlFor="dc-type">
          <Select id="dc-type" value={type} onChange={(e) => setType(e.target.value as Type)}>
            <option value="PERCENTAGE">Percentage off</option>
            <option value="FIXED_AMOUNT">Fixed amount off (USD)</option>
            <option value="FREE_SHIPPING">Free shipping</option>
          </Select>
        </Field>
      </div>

      <Field label="Description" htmlFor="dc-desc" hint="Internal note, up to 200 characters." >
        <Input id="dc-desc" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        {type !== "FREE_SHIPPING" && (
          <Field label={type === "PERCENTAGE" ? "Percentage (1–100)" : "Amount off (USD)"} required htmlFor="dc-value" error={errors.value}>
            <Input id="dc-value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={type === "PERCENTAGE" ? "10" : "5.00"} aria-invalid={!!errors.value} />
          </Field>
        )}
        <Field label="Minimum order (USD)" htmlFor="dc-min" error={errors.minOrder} hint="Blank = no minimum.">
          <Input id="dc-min" inputMode="decimal" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} placeholder="25.00" aria-invalid={!!errors.minOrder} />
        </Field>
        {type === "PERCENTAGE" && (
          <Field label="Maximum discount (USD)" htmlFor="dc-max" error={errors.maxDiscount} hint="Caps the percentage discount. Blank = no cap.">
            <Input id="dc-max" inputMode="decimal" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} placeholder="20.00" aria-invalid={!!errors.maxDiscount} />
          </Field>
        )}
        <Field label="Total usage limit" htmlFor="dc-limit" error={errors.usageLimit} hint={`Blank = unlimited.${editing ? ` Used so far: ${item!.usedCount}.` : ""}`}>
          <Input id="dc-limit" inputMode="numeric" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} aria-invalid={!!errors.usageLimit} />
        </Field>
        <Field label="Limit per customer" htmlFor="dc-peruser" error={errors.perUser} hint="Blank = unlimited.">
          <Input id="dc-peruser" inputMode="numeric" value={perUser} onChange={(e) => setPerUser(e.target.value)} aria-invalid={!!errors.perUser} />
        </Field>
      </div>

      <ScheduleFields idPrefix="dc" startsAt={sched.startsAt} endsAt={sched.endsAt} onChange={setSched} error={errors.sched} />
      <ToggleField id="dc-active" label="Active" hint="Switch off to stop customers using this code without deleting it." checked={isActive} onCheckedChange={setIsActive} />
    </FormDialog>
  );
}
