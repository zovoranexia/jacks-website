"use client";

import { useQuery } from "@tanstack/react-query";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, EmptyState, Pagination, Skeleton, TableSkeleton, TBody, TD, TH, THead, TR, Table } from "@/components/ui/data";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/form";
import { get } from "@/lib/client-api";
import { diliTime, titleCase } from "@/lib/format";
import type { Paged, WebhookRow } from "@/lib/types";

const TONE: Record<string, string> = { PROCESSED: "green", FAILED: "red", IGNORED: "neutral", RECEIVED: "amber" };
const pretty = (v: unknown) => { if (v === null || v === undefined) return "—"; if (typeof v === "string") { try { return JSON.stringify(JSON.parse(v), null, 2); } catch { return v; } } return JSON.stringify(v, null, 2); };

function LogDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["webhook-log", id], queryFn: () => get<Record<string, unknown>>(`/admin/webhook-logs/${id}`), enabled: !!id });
  const raw = data?.rawBody ?? data?.body ?? data?.payload;
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide>
        <DialogHeader><DialogTitle>Webhook delivery</DialogTitle><DialogDescription>Exactly what the provider sent. Signature secrets are never stored.</DialogDescription></DialogHeader>
        {isLoading && <Skeleton className="h-64" />}
        {isError && <Alert kind="error">{(error as Error).message}</Alert>}
        {data && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge>{String(data.provider)}</Badge><Badge tone={TONE[String(data.processingStatus)]}>{titleCase(String(data.processingStatus))}</Badge>
              <Badge tone={data.signatureValid ? "green" : "red"}>{data.signatureValid ? "Signature valid" : "Signature INVALID"}</Badge>
              {typeof data.payment === "object" && data.payment ? <Badge tone="blue">{(data.payment as { reference: string }).reference}</Badge> : null}
            </div>
            {typeof data.processingError === "string" && data.processingError && <Alert kind="error" title="Processing error">{data.processingError}</Alert>}
            <p className="text-muted-foreground">Received {diliTime(String(data.receivedAt))} (Dili){data.ipAddress ? <> from <span className="font-mono">{String(data.ipAddress)}</span></> : null}</p>
            <section><h3 className="mb-1 font-semibold">Body</h3><pre className="max-h-72 overflow-auto rounded-md bg-ink p-3 text-xs text-white">{pretty(raw)}</pre></section>
            {data.headers ? <section><h3 className="mb-1 font-semibold">Headers</h3><pre className="max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs">{pretty(data.headers)}</pre></section> : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Mosan / T-Pay webhook deliveries — first stop when a customer "paid but order is still unpaid". */
export function WebhookLogs({ initialStatus = "" }: { initialStatus?: string }) {
  const [f, setF] = useState({ provider: "", status: initialStatus, signatureValid: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
  for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ["webhooks", qs.toString()], queryFn: () => get<Paged<WebhookRow>>(`/admin/webhook-logs?${qs}`), placeholderData: (p) => p });
  const set = (c: Partial<typeof f>) => { setF({ ...f, ...c }); setPage(1); };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Select aria-label="Provider" value={f.provider} onChange={(e) => set({ provider: e.target.value })}><option value="">Mosan & T-Pay</option><option value="MOSAN">Mosan</option><option value="TPAY">T-Pay</option></Select>
          <Select aria-label="Processing status" value={f.status} onChange={(e) => set({ status: e.target.value })}><option value="">Any result</option><option value="PROCESSED">Processed</option><option value="FAILED">Failed</option><option value="IGNORED">Ignored</option><option value="RECEIVED">Received</option></Select>
          <Select aria-label="Signature" value={f.signatureValid} onChange={(e) => set({ signatureValid: e.target.value })}><option value="">Any signature</option><option value="true">Valid</option><option value="false">Invalid</option></Select>
          <Input type="date" aria-label="From (Dili date)" value={f.from} onChange={(e) => set({ from: e.target.value })} />
          <Input type="date" aria-label="To (Dili date)" value={f.to} onChange={(e) => set({ to: e.target.value })} />
        </div>
      </Card>
      <Card className="overflow-hidden">
        {isError && <div className="p-4"><Alert kind="error">{(error as Error).message} <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Retry</Button></Alert></div>}
        {isLoading ? <TableSkeleton /> : !data || data.items.length === 0 ? <EmptyState title="No webhook deliveries" hint="Deliveries from Mosan and T-Pay show up here as they arrive." /> : (
          <>
            <Table>
              <THead><TR><TH>Received (Dili)</TH><TH>Provider</TH><TH>Payment</TH><TH>Event id</TH><TH>Signature</TH><TH>Result</TH></TR></THead>
              <TBody>
                {data.items.map((w) => (
                  <TR key={w.id} className="cursor-pointer" onClick={() => setOpen(w.id)}>
                    <TD className="whitespace-nowrap"><button className="text-brand-ink hover:underline" onClick={(e) => { e.stopPropagation(); setOpen(w.id); }}>{diliTime(w.receivedAt)}</button></TD>
                    <TD>{w.provider === "TPAY" ? "T-Pay" : "Mosan"}</TD>
                    <TD className="font-mono text-xs">{w.paymentReference ?? "—"}</TD>
                    <TD className="max-w-40 truncate font-mono text-xs" title={w.externalEventId ?? ""}>{w.externalEventId ?? "—"}</TD>
                    <TD>{w.signatureValid ? <span className="inline-flex items-center gap-1 text-brand-ink"><ShieldCheck className="h-4 w-4" aria-hidden />Valid</span> : <span className="inline-flex items-center gap-1 font-semibold text-red-700"><ShieldAlert className="h-4 w-4" aria-hidden />Invalid</span>}</TD>
                    <TD><Badge tone={TONE[w.processingStatus]}>{titleCase(w.processingStatus)}</Badge>{w.processingError && <div className="mt-0.5 max-w-56 truncate text-xs text-red-700" title={w.processingError}>{w.processingError}</div>}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onPage={setPage} />
          </>
        )}
      </Card>
      <LogDialog id={open} onClose={() => setOpen(null)} />
    </div>
  );
}
