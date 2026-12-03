"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { ApiError, get, post } from "@/lib/client-api";
import { diliTime } from "@/lib/format";
import { toast } from "@/lib/stores";
import { FormDialog, QueryBoundary, SearchInput, useDebounced } from "../settings/common";
import { Button } from "../ui/button";
import { Badge, EmptyState, Pagination, Table, TBody, TD, TH, THead, TR } from "../ui/data";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { Field, Input } from "../ui/form";

interface Member { userId: string; memberNumber: string; name: string; email: string; pointsBalance: number; lifetimePoints: number; tier: string | null; joinedAt: string }
interface Meta { total: number; page: number; pageSize: number; totalPages: number }
interface HistoryRow { id: string; type: string; points: number; balanceAfter: number; description: string | null; createdAt: string; orderNumber: string | null }

const n = (v: number) => v.toLocaleString("en-US");
const signed = (v: number) => (v > 0 ? `+${n(v)}` : n(v));

export function MembersPanel() {
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [adjusting, setAdjusting] = useState<Member | null>(null);
  const [history, setHistory] = useState<Member | null>(null);
  const list = useQuery({
    queryKey: ["reward-accounts", { q, page }],
    queryFn: () => get<{ items: Member[]; meta: Meta }>(`/admin/rewards/accounts?page=${page}&pageSize=20${q ? `&q=${encodeURIComponent(q)}` : ""}`),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <div className="p-4"><SearchInput label="Search members" placeholder="Search name, email or member number" value={search} onChange={(v) => { setSearch(v); setPage(1); }} className="w-full sm:w-80" /></div>
      <QueryBoundary q={list} isEmpty={(d) => d.items.length === 0} empty={<EmptyState title={q ? "No members match your search" : "No members yet"} hint={q ? "Try a name, email or JR-number." : "Customers join the Rewards Club automatically."} />}>
        {(d) => (
          <>
            <Table>
              <THead><TR><TH>Member</TH><TH>Name</TH><TH>Email</TH><TH className="text-right">Balance</TH><TH className="text-right">Lifetime</TH><TH>Tier</TH><TH><span className="sr-only">Actions</span></TH></TR></THead>
              <TBody>
                {d.items.map((m) => (
                  <TR key={m.userId}>
                    <TD className="font-mono text-xs">{m.memberNumber}</TD>
                    <TD className="font-medium">{m.name}</TD>
                    <TD className="text-muted-foreground">{m.email}</TD>
                    <TD className="tnum text-right font-semibold">{n(m.pointsBalance)}</TD>
                    <TD className="tnum text-right">{n(m.lifetimePoints)}</TD>
                    <TD>{m.tier ? <Badge tone="green">{m.tier}</Badge> : "—"}</TD>
                    <TD>
                      <div className="flex justify-end gap-1">
                        <Button variant="outline" size="sm" onClick={() => setAdjusting(m)}><SlidersHorizontal /> Adjust points</Button>
                        <Button variant="ghost" size="sm" onClick={() => setHistory(m)}><History /> History</Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination page={d.meta.page} totalPages={d.meta.totalPages} total={d.meta.total} onPage={setPage} />
          </>
        )}
      </QueryBoundary>
      {adjusting && <AdjustDialog member={adjusting} onClose={() => setAdjusting(null)} />}
      {history && <HistoryDialog member={history} onClose={() => setHistory(null)} />}
    </div>
  );
}

function AdjustDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const qc = useQueryClient();
  const [points, setPoints] = useState("");
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (body: { userId: string; points: number; description: string }) => post<{ pointsBalance: number }>("/admin/rewards/adjust", body),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["reward-accounts"] });
      void qc.invalidateQueries({ queryKey: ["reward-history", member.userId] });
      toast.success(`Points adjusted. New balance: ${n(r.pointsBalance)}`);
      onClose();
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't adjust the points"),
  });

  const parsed = /^[+-]?\d+$/.test(points.trim()) ? Number(points.trim()) : null;
  const after = parsed !== null ? member.pointsBalance + parsed : null;

  const submit = () => {
    const err: Record<string, string> = {};
    if (parsed === null || parsed === 0) err.points = "Enter a whole number that isn't 0, e.g. 100 or -50";
    else if (after! < 0) err.points = `That would make the balance negative (current: ${n(member.pointsBalance)})`;
    if (description.trim().length < 3) err.description = "Give a reason (at least 3 characters)";
    setErrors(err);
    setServerError(null);
    if (Object.keys(err).length) return;
    save.mutate({ userId: member.userId, points: parsed!, description: description.trim() });
  };

  return (
    <FormDialog title={`Adjust points: ${member.name}`} description={`${member.memberNumber} · current balance ${n(member.pointsBalance)} points. The adjustment is recorded in the audit log.`} saving={save.isPending} error={serverError} onClose={onClose} onSubmit={submit} submitLabel="Apply adjustment">
      <Field label="Points (+ to add, − to remove)" required htmlFor="adj-points" error={errors.points} hint={after !== null && after >= 0 && parsed !== 0 ? `New balance: ${n(after)} points` : undefined}>
        <Input id="adj-points" inputMode="numeric" value={points} onChange={(e) => setPoints(e.target.value)} placeholder="+100" aria-invalid={!!errors.points} autoFocus />
      </Field>
      <Field label="Reason" required htmlFor="adj-desc" error={errors.description} hint="Shown in the member's history. 3–200 characters.">
        <Input id="adj-desc" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} placeholder="Goodwill credit for a delayed order" aria-invalid={!!errors.description} />
      </Field>
    </FormDialog>
  );
}

const TYPE_TONE: Record<string, string> = { EARN: "green", REDEEM: "blue", ADJUSTMENT: "amber", REVERSAL: "red" };

function HistoryDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const hist = useQuery({
    queryKey: ["reward-history", member.userId, page],
    queryFn: () => get<{ items: HistoryRow[]; meta: Meta }>(`/admin/rewards/accounts/${member.userId}/history?page=${page}&pageSize=10`),
    placeholderData: keepPreviousData,
  });
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle>Points history: {member.name}</DialogTitle>
          <DialogDescription>{member.memberNumber} · balance {n(member.pointsBalance)} · lifetime {n(member.lifetimePoints)}</DialogDescription>
        </DialogHeader>
        <div className="rounded-md border">
          <QueryBoundary q={hist} isEmpty={(d) => d.items.length === 0} rows={4} empty={<EmptyState title="No point activity yet" />}>
            {(d) => (
              <>
                <Table>
                  <THead><TR><TH>When (Dili)</TH><TH>Type</TH><TH className="text-right">Points</TH><TH className="text-right">Balance</TH><TH>Note</TH></TR></THead>
                  <TBody>
                    {d.items.map((h) => (
                      <TR key={h.id}>
                        <TD className="whitespace-nowrap text-xs">{diliTime(h.createdAt)}</TD>
                        <TD><Badge tone={TYPE_TONE[h.type] ?? "neutral"}>{h.type.charAt(0) + h.type.slice(1).toLowerCase()}</Badge></TD>
                        <TD className={`tnum text-right font-semibold ${h.points < 0 ? "text-red-700" : ""}`}>{signed(h.points)}</TD>
                        <TD className="tnum text-right">{n(h.balanceAfter)}</TD>
                        <TD className="text-xs text-muted-foreground">{h.description ?? "—"}{h.orderNumber && ` (${h.orderNumber})`}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
                <Pagination page={d.meta.page} totalPages={d.meta.totalPages} total={d.meta.total} onPage={setPage} />
              </>
            )}
          </QueryBoundary>
        </div>
        <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Close</Button></div>
      </DialogContent>
    </Dialog>
  );
}
