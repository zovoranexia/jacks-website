"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, get, post } from "@/lib/client-api";
import { diliTime, titleCase } from "@/lib/format";
import { toast } from "@/lib/stores";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Table, TableSkeleton, TBody, TD, TH, THead, TR } from "@/components/ui/data";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { invalidateStock, qk } from "./hooks";
import { QueryError } from "./query-error";
import { INT_RE, SIGNED_INT_RE, type StockMovement, type StockTarget } from "./types";

const MAX = 1_000_000;

// ====================================================================== adjust
export function AdjustStockDialog({ target, onClose }: { target: StockTarget | null; onClose: () => void }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>{target && <AdjustForm key={target.id} target={target} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function AdjustForm({ target, onClose }: { target: StockTarget; onClose: () => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"delta" | "set">("delta");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);
  const [apiError, setApiError] = useState<ApiError | null>(null);

  const trimmed = value.trim();
  const numberOk = mode === "delta" ? SIGNED_INT_RE.test(trimmed) && Number(trimmed) !== 0 && Math.abs(Number(trimmed)) <= MAX : INT_RE.test(trimmed) && Number(trimmed) <= MAX;
  const reasonOk = reason.trim().length >= 3 && reason.trim().length <= 200;
  const numberError = !numberOk ? (mode === "delta" ? "Enter a whole number other than 0 (e.g. 24 or -2)" : `Enter a whole number from 0 to ${MAX.toLocaleString("en-US")}`) : undefined;
  const reasonError = !reasonOk ? "A reason of at least 3 characters is required (it goes into the audit trail)" : undefined;

  const next = numberOk ? (mode === "delta" ? target.stockOnHand + Number(trimmed) : Number(trimmed)) : null;
  const belowReserved = next !== null && next < target.stockReserved;

  const m = useMutation({
    mutationFn: () => post<{ stockOnHand: number; stockReserved: number }>(`/admin/inventory/variants/${target.id}/adjust`, { [mode]: Number(trimmed), reason: reason.trim() }),
    onSuccess: (r) => {
      toast.success(`Stock for ${target.sku} is now ${r.stockOnHand} on hand`);
      invalidateStock(qc);
      onClose();
    },
    onError: (e) => setApiError(e instanceof ApiError ? e : new ApiError(0, "UNKNOWN", "Something went wrong")),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setApiError(null);
    if (numberOk && reasonOk) m.mutate();
  };

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>Adjust stock</DialogTitle>
        <DialogDescription>
          <span className="font-mono text-foreground">{target.sku}</span>{target.title ? ` · ${target.title}` : ""}
        </DialogDescription>
      </DialogHeader>

      <dl className="grid grid-cols-3 gap-3 rounded-lg bg-muted/60 p-3 text-center text-sm">
        <Stat label="On hand" value={target.stockOnHand} />
        <Stat label="Reserved" value={target.stockReserved} />
        <Stat label="Available" value={target.stockOnHand - target.stockReserved} />
      </dl>

      <div role="radiogroup" aria-label="Adjustment type" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {([["delta", "Add / remove"], ["set", "Set to count (stock-take)"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => { setMode(k); setValue(""); setApiError(null); }}
            className={cn("h-8 rounded-md px-2 text-xs font-semibold transition-colors", mode === k ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {label}
          </button>
        ))}
      </div>

      <Field
        label={mode === "delta" ? "Change in units" : "Counted units on the shelf"} htmlFor="adj-value" required
        hint={mode === "delta" ? "Positive adds stock (delivery), negative removes it (damage, loss)." : "Replaces the on-hand number with what you counted."}
        error={touched ? numberError : undefined}
      >
        <Input id="adj-value" inputMode="numeric" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={touched && !!numberError} placeholder={mode === "delta" ? "+24 or -2" : "e.g. 18"} />
      </Field>

      {next !== null && (
        <p className="text-sm text-muted-foreground">
          New on-hand: <strong className="tnum text-foreground">{next}</strong> (was {target.stockOnHand})
          {belowReserved && <span className="block text-amber-700">That is below the {target.stockReserved} units reserved for open orders — the API will refuse it unless backorders are allowed.</span>}
        </p>
      )}

      <Field label="Reason" htmlFor="adj-reason" required error={touched ? reasonError : undefined} hint='e.g. "Delivery received from supplier", "Damaged in storage", "Monthly stock-take"'>
        <Input id="adj-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} aria-invalid={touched && !!reasonError} />
      </Field>

      {apiError && (
        <Alert kind="error" title={apiError.code === "BELOW_RESERVED" ? "Can't go below reserved stock" : "Couldn't adjust stock"}>
          {apiError.message}
          {apiError.code === "BELOW_RESERVED" && <p className="mt-1">Those units are held for open orders. Cancel or fulfil the orders first, or enable backorders on the variant.</p>}
        </Alert>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" loading={m.isPending}>Apply adjustment</Button>
      </DialogFooter>
    </form>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="tnum text-lg font-bold">{value}</dd>
    </div>
  );
}

// ====================================================================== history
const MOVEMENT_TONE: Record<string, string> = { RECEIPT: "green", RETURN: "green", ADJUSTMENT: "blue", SALE: "dark", RESERVATION: "amber", RESERVATION_RELEASE: "neutral" };
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function MovementsDialog({ target, onClose }: { target: StockTarget | null; onClose: () => void }) {
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide>{target && <MovementsBody target={target} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function MovementsBody({ target, onClose }: { target: StockTarget; onClose: () => void }) {
  const q = useQuery({ queryKey: qk.movements(target.id), queryFn: () => get<StockMovement[]>(`/admin/inventory/variants/${target.id}/movements`) });
  return (
    <div className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Stock history</DialogTitle>
        <DialogDescription><span className="font-mono text-foreground">{target.sku}</span>{target.title ? ` · ${target.title}` : ""} — the latest 100 movements, newest first.</DialogDescription>
      </DialogHeader>
      {q.isPending ? <TableSkeleton rows={5} /> : q.isError ? <QueryError error={q.error} onRetry={() => q.refetch()} /> : q.data.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">No stock movements recorded yet.</p>
      ) : (
        <div className="max-h-[55vh] overflow-y-auto rounded-lg border">
          <Table>
            <THead className="sticky top-0 bg-background">
              <TR className="hover:bg-transparent">
                <TH scope="col">When (Dili)</TH><TH scope="col">Type</TH>
                <TH scope="col" className="text-right">Δ On hand</TH><TH scope="col" className="text-right">Δ Reserved</TH>
                <TH scope="col" className="text-right">Balance</TH><TH scope="col">Reason</TH>
              </TR>
            </THead>
            <TBody>
              {q.data.map((m) => (
                <TR key={m.id}>
                  <TD className="whitespace-nowrap text-xs">{diliTime(m.createdAt)}</TD>
                  <TD><Badge tone={MOVEMENT_TONE[m.type] ?? "neutral"}>{titleCase(m.type)}</Badge></TD>
                  <TD className={cn("tnum text-right font-medium", m.deltaOnHand < 0 && "text-destructive")}>{m.deltaOnHand === 0 ? "—" : signed(m.deltaOnHand)}</TD>
                  <TD className="tnum text-right">{m.deltaReserved === 0 ? "—" : signed(m.deltaReserved)}</TD>
                  <TD className="tnum whitespace-nowrap text-right text-xs text-muted-foreground">{m.onHandAfter} on hand · {m.reservedAfter} reserved</TD>
                  <TD className="max-w-[16rem] text-xs">{m.reason ?? (m.orderId ? "Order" : "—")}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
      <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
    </div>
  );
}
