"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, patch } from "@/lib/client-api";
import { toast } from "@/lib/stores";
import { Button } from "../ui/button";
import { Badge, Table, TBody, TD, TH, THead, TR } from "../ui/data";
import { Input, Switch } from "../ui/form";
import { INT_RE, MONEY_RE } from "./common";

export interface ShippingRow {
  municipalityId: string; code: string; name: string; municipalityActive: boolean; fee: string | null; freeShippingThreshold: string | null;
  estimatedDaysMin: number | null; estimatedDaysMax: number | null; isActive: boolean; configured: boolean;
}

export function ShippingTable({ rows }: { rows: ShippingRow[] }) {
  return (
    <Table>
      <THead>
        <TR>
          <TH>Municipality</TH><TH>Fee (USD)</TH><TH>Free above (USD)</TH><TH>Days (min–max)</TH><TH>Delivery available</TH><TH><span className="sr-only">Save</span></TH>
        </TR>
      </THead>
      <TBody>
        {/* keyed by server values so a saved row re-initialises from what the API stored */}
        {rows.map((r) => <Row key={`${r.municipalityId}|${r.fee}|${r.freeShippingThreshold}|${r.estimatedDaysMin}|${r.estimatedDaysMax}|${r.isActive}|${r.configured}`} row={r} />)}
      </TBody>
    </Table>
  );
}

function Row({ row }: { row: ShippingRow }) {
  const qc = useQueryClient();
  const [fee, setFee] = useState(row.fee ?? "");
  const [free, setFree] = useState(row.freeShippingThreshold ?? "");
  const [min, setMin] = useState(row.estimatedDaysMin?.toString() ?? "");
  const [max, setMax] = useState(row.estimatedDaysMax?.toString() ?? "");
  const [active, setActive] = useState(row.isActive);
  const [error, setError] = useState<string | null>(null);

  const dirty = fee !== (row.fee ?? "") || free !== (row.freeShippingThreshold ?? "") || min !== (row.estimatedDaysMin?.toString() ?? "") || max !== (row.estimatedDaysMax?.toString() ?? "") || active !== row.isActive;

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => patch(`/admin/shipping-rates/${row.municipalityId}`, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["shipping"] });
      toast.success(`${row.name}: delivery fee saved. Customers see it at checkout now.`);
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Couldn't save"),
  });

  const submit = () => {
    setError(null);
    if (!MONEY_RE.test(fee.trim())) return setError("Enter the fee, e.g. 4 or 4.50");
    if (free.trim() && !MONEY_RE.test(free.trim())) return setError("Free-shipping threshold must be a USD amount, or blank");
    if (!INT_RE.test(min.trim()) || !INT_RE.test(max.trim())) return setError("Enter whole days for min and max");
    const a = Number(min), b = Number(max);
    if (a > 60 || b > 60) return setError("Days can't exceed 60");
    if (a > b) return setError("Minimum days can't exceed maximum days");
    save.mutate({ fee: fee.trim(), freeShippingThreshold: free.trim() || null, estimatedDaysMin: a, estimatedDaysMax: b, isActive: active });
  };

  return (
    <>
      <TR className={!row.configured ? "bg-amber-50/60" : undefined}>
        <TD>
          <div className="font-medium">{row.name}</div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="font-mono">{row.code}</span>
            {!row.configured && <Badge tone="amber">Not configured</Badge>}
            {!row.municipalityActive && <Badge tone="red">Municipality hidden</Badge>}
          </div>
        </TD>
        <TD className="w-32"><Input aria-label={`${row.name} delivery fee`} inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="0.00" /></TD>
        <TD className="w-40"><Input aria-label={`${row.name} free shipping threshold`} inputMode="decimal" value={free} onChange={(e) => setFree(e.target.value)} placeholder="Never free" /></TD>
        <TD>
          <div className="flex items-center gap-1.5">
            <Input aria-label={`${row.name} minimum days`} inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} className="w-16" />
            <span aria-hidden>–</span>
            <Input aria-label={`${row.name} maximum days`} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} className="w-16" />
          </div>
        </TD>
        <TD><Switch checked={active} onCheckedChange={setActive} aria-label={`Delivery to ${row.name} available`} /></TD>
        <TD className="text-right"><Button size="sm" onClick={submit} loading={save.isPending} disabled={!dirty && row.configured} aria-label={`Save ${row.name}`}>Save</Button></TD>
      </TR>
      {error && (
        <TR className="bg-red-50/50 hover:bg-red-50/50"><TD colSpan={6} className="py-1.5"><p role="alert" className="text-xs font-medium text-destructive">{row.name}: {error}</p></TD></TR>
      )}
    </>
  );
}
