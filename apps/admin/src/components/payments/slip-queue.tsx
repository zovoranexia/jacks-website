"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, ExternalLink, FileText, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PaymentActions, canHandleMoney } from "@/components/payments/payment-actions";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, EmptyState, Pagination, Skeleton, DL } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { get, post, reportError } from "@/lib/client-api";
import { diliTime, usd } from "@/lib/format";
import { toast, useAuth } from "@/lib/stores";
import type { Paged, ProofItem } from "@/lib/types";

type Status = "SUBMITTED" | "APPROVED" | "REJECTED";
const TAB_LABEL: Record<Status, string> = { SUBMITTED: "Pending", APPROVED: "Approved", REJECTED: "Rejected" };
const kb = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function SlipPreview({ p }: { p: ProofItem }) {
  const isPdf = p.mimeType === "application/pdf";
  return (
    <div className="flex h-full min-h-64 flex-col overflow-hidden rounded-lg border bg-muted/40">
      {isPdf ? (
        <iframe title={`Slip ${p.originalFilename}`} src={p.url} className="h-96 w-full flex-1 bg-white" />
      ) : (
        <a href={p.url} target="_blank" rel="noreferrer" className="flex flex-1 items-center justify-center p-2" aria-label="Open slip full size">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.url} alt={`Payment slip from ${p.senderName ?? p.order.customerName}`} className="max-h-96 w-auto max-w-full rounded object-contain" />
        </a>
      )}
      <div className="flex items-center justify-between gap-2 border-t bg-background px-3 py-1.5 text-xs text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5"><FileText className="h-3.5 w-3.5 shrink-0" aria-hidden /><span className="truncate">{p.originalFilename}</span> · {kb(p.sizeBytes)}</span>
        <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 font-medium text-brand-ink hover:underline">Open <ExternalLink className="h-3 w-3" aria-hidden /></a>
      </div>
    </div>
  );
}

function SlipCard({ p, canReview, onDecide }: { p: ProofItem; canReview: boolean; onDecide: (p: ProofItem, kind: "approve" | "reject") => void }) {
  const expected = p.payment.amount;
  const mismatch = p.flags.amountMismatch;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-5 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/orders/${p.order.id}`} className="text-base font-bold text-brand-ink hover:underline">{p.order.orderNumber}</Link>
          <span className="text-sm text-muted-foreground">{p.order.customerName} · {p.order.itemCount} item{p.order.itemCount === 1 ? "" : "s"}</span>
        </div>
        <span className="text-xs text-muted-foreground">Submitted {diliTime(p.createdAt)} (Dili)</span>
      </div>
      <div className="grid gap-5 p-5 lg:grid-cols-2">
        <SlipPreview p={p} />
        <div className="flex flex-col gap-4">
          {(mismatch || p.flags.slipReusedElsewhere) && (
            <div className="space-y-2">
              {mismatch && <Alert kind="warning" title="Amount doesn't match">The customer typed <b>{usd(p.amountClaimed)}</b> but the order expects <b>{usd(expected)}</b>. Check the slip image itself before approving.</Alert>}
              {p.flags.slipReusedElsewhere && <Alert kind="error" title="Same image uploaded before">This exact file was already submitted for another payment. Make sure it isn&apos;t a reused slip.</Alert>}
            </div>
          )}
          <div className="rounded-lg bg-ink p-4 text-white">
            <p className="text-xs uppercase tracking-widest text-white/60">Must have received</p>
            <p className="tnum text-3xl font-extrabold text-brand">{usd(expected)}</p>
            <p className="mt-1 text-xs text-white/70">Reference to look for on the statement: <span className="font-mono text-white">{p.payment.reference}</span></p>
          </div>
          <DL rows={[
            ["Customer claims", p.amountClaimed ? <span key="a" className={mismatch ? "text-red-700" : ""}>{usd(p.amountClaimed)}</span> : "Not stated"],
            ["Sender name", p.senderName], ["Bank ref", p.senderBankRef ? <span key="r" className="font-mono text-xs">{p.senderBankRef}</span> : null],
            ["Transferred", p.transferredAt ? diliTime(p.transferredAt) : null], ["Customer note", p.customerNote],
            ["Phone", p.order.customerPhone], ["Email", p.order.customerEmail],
          ]} />
          {p.status === "SUBMITTED" ? (
            canReview ? (
              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                <Button onClick={() => onDecide(p, "approve")}><Check /> Approve payment</Button>
                <Button variant="outline" onClick={() => onDecide(p, "reject")}><X /> Reject</Button>
              </div>
            ) : <p className="mt-auto text-sm text-muted-foreground">Only Finance staff can approve or reject slips.</p>
          ) : (
            <div className="mt-auto rounded-md bg-muted p-3 text-sm">
              <Badge tone={p.status === "APPROVED" ? "green" : "red"}>{TAB_LABEL[p.status as Status]}</Badge>
              <p className="mt-1.5 text-muted-foreground">by {p.reviewedBy ?? "—"} · {diliTime(p.reviewedAt)}</p>
              {p.reviewNote && <p className="mt-1">{p.reviewNote}</p>}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

/** BNCTL slip verification queue: slip image next to what the order expects, then approve / reject (with note). */
export function SlipQueue({ search = "" }: { search?: string }) {
  const qc = useQueryClient();
  const role = useAuth((s) => s.user?.role);
  const canReview = canHandleMoney(role);
  const [status, setStatus] = useState<Status>("SUBMITTED");
  const [page, setPage] = useState(1);
  const [deciding, setDeciding] = useState<{ p: ProofItem; kind: "approve" | "reject" } | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["proofs", status, page],
    queryFn: () => get<Paged<ProofItem>>(`/admin/payments/proofs?status=${status}&page=${page}&pageSize=10`),
    refetchInterval: status === "SUBMITTED" ? 30_000 : false, // new slips appear without a manual refresh
  });
  const decide = useMutation({
    mutationFn: (v: { id: string; kind: "approve" | "reject"; note?: string }) => post(`/admin/payments/proofs/${v.id}/${v.kind}`, { note: v.note || undefined }),
    onSuccess: (_, v) => {
      toast.success(v.kind === "approve" ? "Slip approved — order marked paid" : "Slip rejected — customer notified");
      setDeciding(null);
      qc.invalidateQueries({ queryKey: ["proofs"] }); qc.invalidateQueries({ queryKey: ["orders"] }); qc.invalidateQueries({ queryKey: ["order"] }); qc.invalidateQueries({ queryKey: ["analytics"] });
    },
    onError: (e) => { reportError(e); qc.invalidateQueries({ queryKey: ["proofs"] }); },
  });

  const items = (data?.items ?? []).filter((i) => !search || i.order.orderNumber.toLowerCase().includes(search.toLowerCase()) || i.payment.reference.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-4">
      <Tabs value={status} onValueChange={(v) => { setStatus(v as Status); setPage(1); }}>
        <TabsList aria-label="Slip status">{(Object.keys(TAB_LABEL) as Status[]).map((s) => <TabsTrigger key={s} value={s}>{TAB_LABEL[s]}{s === "SUBMITTED" && data && status === s ? ` (${data.meta.total})` : ""}</TabsTrigger>)}</TabsList>
      </Tabs>

      {isError && <Alert kind="error">{(error as Error).message} <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Retry</Button></Alert>}
      {isLoading ? <div className="space-y-4"><Skeleton className="h-96" /><Skeleton className="h-96" /></div> : items.length === 0 ? (
        <Card><EmptyState title={status === "SUBMITTED" ? "Queue is clear" : "Nothing here"} hint={status === "SUBMITTED" ? "No bank-transfer slips are waiting for verification." : undefined} /></Card>
      ) : items.map((p) => <SlipCard key={p.id} p={p} canReview={canReview} onDecide={(proof, kind) => setDeciding({ p: proof, kind })} />)}
      {data && <Card><Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onPage={setPage} /></Card>}

      <ConfirmDialog open={deciding?.kind === "approve"} onOpenChange={(o) => !o && setDeciding(null)} title="Approve this slip?" confirmLabel="Approve & mark paid" loading={decide.isPending}
        description={deciding && <>Confirm you can see <b>{usd(deciding.p.payment.amount)}</b> in the BNCTL account for <b>{deciding.p.order.orderNumber}</b>. The order becomes <b>paid</b>, stock is committed and Rewards points are issued.</>}
        reason={{ label: "Note (optional, kept in the audit log)", minLength: 0 }} onConfirm={(note) => deciding && decide.mutate({ id: deciding.p.id, kind: "approve", note })} />
      <ConfirmDialog open={deciding?.kind === "reject"} onOpenChange={(o) => !o && setDeciding(null)} title="Reject this slip?" destructive confirmLabel="Reject slip" loading={decide.isPending}
        description={<>The customer is emailed your reason and can upload a new slip until the order expires. <span className="inline-flex items-center gap-1 text-amber-800"><AlertTriangle className="h-3.5 w-3.5" aria-hidden />Be specific.</span></>}
        reason={{ label: "Reason (shown to the customer)", minLength: 3, placeholder: "e.g. The transferred amount is $20.00 lower than the order total" }} onConfirm={(note) => deciding && decide.mutate({ id: deciding.p.id, kind: "reject", note })} />
    </div>
  );
}

export { PaymentActions };
