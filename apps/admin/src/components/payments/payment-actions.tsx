"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/form";
import { post, reportError } from "@/lib/client-api";
import { toast, useAuth } from "@/lib/stores";
import { usd } from "@/lib/format";

/** Only these roles may decide on money (the API enforces the same list). */
export const canHandleMoney = (role: string | undefined) => role === "SUPER_ADMIN" || role === "FINANCE_STAFF";

interface P { id: string; method: string; status: string; amount: string; reference: string }

/**
 * Manual verification of a NON-bank payment that landed in "needs verification" (a typed wallet transaction id in MOCK
 * mode, or a gateway amount mismatch), and refunds of paid payments. Bank slips are handled in the slip queue.
 */
export function PaymentActions({ payment, refunded = "0.00", onDone }: { payment: P; refunded?: string; onDone?: () => void }) {
  const role = useAuth((s) => s.user?.role);
  const qc = useQueryClient();
  const [dlg, setDlg] = useState<"approve" | "reject" | "refund" | null>(null);
  const [refund, setRefund] = useState({ amount: "", reason: "" });

  const remaining = (Number(payment.amount) - Number(refunded)).toFixed(2);
  const done = () => {
    qc.invalidateQueries();
    setDlg(null);
    onDone?.();
  };
  const decide = useMutation({
    mutationFn: (v: { kind: "approve" | "reject"; note?: string }) => post(`/admin/payments/${payment.id}/${v.kind}`, { note: v.note }),
    onSuccess: (_, v) => { toast.success(v.kind === "approve" ? "Payment approved — order marked paid" : "Payment rejected"); done(); },
    onError: (e) => reportError(e),
  });
  const refunding = useMutation({
    mutationFn: () => post(`/admin/payments/${payment.id}/refund`, { amount: refund.amount, reason: refund.reason.trim() }),
    onSuccess: () => { toast.success(`Refund of ${usd(refund.amount)} recorded`); done(); },
    onError: (e) => reportError(e),
  });

  if (!canHandleMoney(role)) return null; // after all hooks (rules of hooks)
  const verifiable = payment.status === "AWAITING_VERIFICATION" && payment.method !== "BANK_TRANSFER_BNCTL";
  const refundable = (payment.status === "PAID" || payment.status === "PARTIALLY_REFUNDED") && Number(remaining) > 0;
  if (!verifiable && !refundable) return null;
  const validRefund = /^\d{1,8}(\.\d{1,2})?$/.test(refund.amount) && Number(refund.amount) > 0 && Number(refund.amount) <= Number(remaining) && refund.reason.trim().length >= 3;

  return (
    <div className="flex flex-wrap gap-2">
      {verifiable && (
        <>
          <Button size="sm" onClick={() => setDlg("approve")}><Check /> Approve</Button>
          <Button size="sm" variant="outline" onClick={() => setDlg("reject")}><X /> Reject</Button>
        </>
      )}
      {refundable && <Button size="sm" variant="outline" onClick={() => { setRefund({ amount: remaining, reason: "" }); setDlg("refund"); }}><RotateCcw /> Record refund</Button>}

      <ConfirmDialog open={dlg === "approve"} onOpenChange={(o) => !o && setDlg(null)} title="Approve this payment?" confirmLabel="Approve & mark paid" loading={decide.isPending}
        description={<>Confirm that <b>{usd(payment.amount)}</b> ({payment.reference}) has really been received. The order becomes <b>paid</b> and stock is committed.</>}
        reason={{ label: "Note (optional context for the audit log)", minLength: 0 }} onConfirm={(note) => decide.mutate({ kind: "approve", note })} />
      <ConfirmDialog open={dlg === "reject"} onOpenChange={(o) => !o && setDlg(null)} title="Reject this payment?" destructive confirmLabel="Reject payment" loading={decide.isPending}
        description="The payment is marked failed. The customer can still pay again by another method until the order expires."
        reason={{ label: "Reason", minLength: 3, placeholder: "e.g. transaction id not found at the provider" }} onConfirm={(note) => decide.mutate({ kind: "reject", note })} />

      <Dialog open={dlg === "refund"} onOpenChange={(o) => !o && setDlg(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record a refund</DialogTitle>
            <DialogDescription>Send the money back by bank transfer or wallet <b>first</b>, then record it here so the books and the order stay correct. This doesn&apos;t move any money.</DialogDescription>
          </DialogHeader>
          <Field label={`Amount (USD) — up to ${usd(remaining)}`} htmlFor="rf-amt"><Input id="rf-amt" inputMode="decimal" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value.replace(/[^\d.]/g, "") })} /></Field>
          <Field label="Reason" htmlFor="rf-why"><Textarea id="rf-why" rows={3} maxLength={500} value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} /></Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDlg(null)}>Cancel</Button>
            <Button loading={refunding.isPending} disabled={!validRefund} onClick={() => refunding.mutate()}>Record refund</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
