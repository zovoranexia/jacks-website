"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, get, put } from "@/lib/client-api";
import { usd } from "@/lib/format";
import { toast } from "@/lib/stores";
import { Button } from "../ui/button";
import { Alert } from "../ui/data";
import { Field, Input } from "../ui/form";
import { QueryBoundary, useRole } from "../settings/common";

interface Rules { pointsPerUsd: number; pointsPerUsdRedeemed: number; minRedeemPoints: number }

export function RulesPanel() {
  const rules = useQuery({ queryKey: ["reward-settings"], queryFn: () => get<Rules>("/admin/rewards/settings") });
  return (
    <div className="p-4 sm:p-5">
      <QueryBoundary q={rules} empty={null} rows={3}>{(r) => <RulesForm rules={r} />}</QueryBoundary>
    </div>
  );
}

const NUM = /^\d+(\.\d+)?$/;

function RulesForm({ rules }: { rules: Rules }) {
  const qc = useQueryClient();
  const canEdit = useRole() === "SUPER_ADMIN";
  const [earn, setEarn] = useState(String(rules.pointsPerUsd));
  const [redeem, setRedeem] = useState(String(rules.pointsPerUsdRedeemed));
  const [minRedeem, setMinRedeem] = useState(String(rules.minRedeemPoints));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: Rules) => put<Rules>("/admin/rewards/settings", body),
    onSuccess: (r) => {
      qc.setQueryData(["reward-settings"], r);
      toast.success("Rewards rules saved");
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't save the rules"),
  });

  const submit = () => {
    const err: Record<string, string> = {};
    if (!NUM.test(earn.trim()) || Number(earn) > 1000) err.earn = "A number from 0 to 1000";
    if (!NUM.test(redeem.trim()) || Number(redeem) < 1 || Number(redeem) > 100000) err.redeem = "A number from 1 to 100,000";
    if (!/^\d+$/.test(minRedeem.trim()) || Number(minRedeem) > 10_000_000) err.minRedeem = "A whole number from 0 to 10,000,000";
    setErrors(err);
    setServerError(null);
    if (Object.keys(err).length) return;
    save.mutate({ pointsPerUsd: Number(earn), pointsPerUsdRedeemed: Number(redeem), minRedeemPoints: Number(minRedeem) });
  };

  // live example (base tier, multiplier 1.00)
  const e = Number(earn), r = Number(redeem), m = Number(minRedeem);
  const valid = NUM.test(earn.trim()) && NUM.test(redeem.trim()) && r > 0;
  const earned = valid ? Math.floor(25 * e) : null;
  const hundred = valid ? (Math.floor((100 / r) * 100) / 100).toFixed(2) : null;
  const minValue = valid && /^\d+$/.test(minRedeem.trim()) ? Math.floor((m / r) * 100) / 100 : null;

  return (
    <form noValidate onSubmit={(ev) => { ev.preventDefault(); submit(); }} className="max-w-2xl space-y-4">
      {!canEdit && <Alert kind="info" title="Read only">Only a super admin can change the earn and redeem rules. Ask one to update them; tiers and member adjustments are still available to you.</Alert>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Points earned per $1" htmlFor="rr-earn" error={errors.earn} hint="On net merchandise, before the tier multiplier.">
          <Input id="rr-earn" inputMode="decimal" value={earn} disabled={!canEdit} onChange={(ev) => setEarn(ev.target.value)} aria-invalid={!!errors.earn} />
        </Field>
        <Field label="Points worth $1 at checkout" htmlFor="rr-redeem" error={errors.redeem} hint="Higher = each point is worth less.">
          <Input id="rr-redeem" inputMode="decimal" value={redeem} disabled={!canEdit} onChange={(ev) => setRedeem(ev.target.value)} aria-invalid={!!errors.redeem} />
        </Field>
        <Field label="Minimum points to redeem" htmlFor="rr-min" error={errors.minRedeem} hint="Members need at least this many.">
          <Input id="rr-min" inputMode="numeric" value={minRedeem} disabled={!canEdit} onChange={(ev) => setMinRedeem(ev.target.value)} aria-invalid={!!errors.minRedeem} />
        </Field>
      </div>

      <div className="rounded-lg border bg-muted/40 p-4 text-sm" aria-live="polite">
        <p className="font-semibold">Live example</p>
        {valid ? (
          <ul className="mt-1.5 space-y-1 text-muted-foreground">
            <li>Spend {usd(25)} (base tier) → <span className="font-semibold text-foreground tnum">{earned!.toLocaleString("en-US")} points</span></li>
            <li><span className="font-semibold text-foreground tnum">100 points</span> = <span className="font-semibold text-foreground tnum">{usd(hundred!)}</span></li>
            {minValue !== null && <li>Minimum redemption: <span className="tnum">{m.toLocaleString("en-US")}</span> points ({usd(minValue.toFixed(2))})</li>}
          </ul>
        ) : (
          <p className="mt-1.5 text-muted-foreground">Enter valid numbers to preview.</p>
        )}
      </div>

      {serverError && <Alert kind="error">{serverError}</Alert>}
      {canEdit && <Button type="submit" loading={save.isPending}>Save rules</Button>}
    </form>
  );
}
