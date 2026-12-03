"use client";

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { DiscountDialog, type DiscountCode } from "@/components/marketing/discount-dialog";
import { DeleteConfirm, QueryBoundary, SearchInput, StatusBadge, useDebounced } from "@/components/settings/common";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Pagination, Table, TBody, TD, TH, THead, TR } from "@/components/ui/data";
import { del, get } from "@/lib/client-api";
import { diliTime, usd } from "@/lib/format";
import { toast } from "@/lib/stores";

interface Page { items: DiscountCode[]; meta: { total: number; page: number; pageSize: number; totalPages: number } }

const amount = (c: DiscountCode) => (c.type === "PERCENTAGE" ? `${Number(c.value)}% off` : c.type === "FIXED_AMOUNT" ? `${usd(c.value)} off` : "Free shipping");

function validity(c: DiscountCode) {
  if (!c.startsAt && !c.endsAt) return "Always";
  return `${c.startsAt ? diliTime(c.startsAt) : "Now"} → ${c.endsAt ? diliTime(c.endsAt) : "No end"}`;
}

export default function DiscountsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<DiscountCode | "new" | null>(null);
  const [deleting, setDeleting] = useState<DiscountCode | null>(null);

  const list = useQuery({
    queryKey: ["discount-codes", { q, page }],
    queryFn: () => get<Page>(`/admin/discount-codes?page=${page}&pageSize=20${q ? `&q=${encodeURIComponent(q)}` : ""}`),
    placeholderData: keepPreviousData,
  });

  return (
    <div>
      <PageHeader
        title="Discount codes"
        description="Codes customers enter at checkout. Used codes can't be deleted; disable them instead."
        actions={<Button onClick={() => setEditing("new")}><Plus /> New code</Button>}
      />
      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <SearchInput label="Search codes" placeholder="Search code or description" value={search} onChange={(v) => { setSearch(v); setPage(1); }} />
        </div>
        <QueryBoundary
          q={list} isEmpty={(d) => d.items.length === 0}
          empty={<EmptyState title={q ? "No codes match your search" : "No discount codes yet"} hint={q ? "Try a different search." : "Create a code to run a promotion."} action={!q && <Button onClick={() => setEditing("new")}><Plus /> New code</Button>} />}
        >
          {(d) => (
            <>
              <Table>
                <THead>
                  <TR>
                    <TH>Code</TH><TH>Discount</TH><TH>Min. order</TH><TH>Used</TH><TH>Validity (Dili time)</TH><TH>Status</TH><TH><span className="sr-only">Actions</span></TH>
                  </TR>
                </THead>
                <TBody>
                  {d.items.map((c) => (
                    <TR key={c.id}>
                      <TD>
                        <div className="font-mono font-semibold">{c.code}</div>
                        {c.description && <div className="max-w-xs truncate text-xs text-muted-foreground">{c.description}</div>}
                      </TD>
                      <TD>
                        {amount(c)}
                        {c.type === "PERCENTAGE" && c.maxDiscountAmount && <div className="text-xs text-muted-foreground">max {usd(c.maxDiscountAmount)}</div>}
                      </TD>
                      <TD className="tnum">{c.minOrderAmount ? usd(c.minOrderAmount) : "—"}</TD>
                      <TD className="tnum">{c.usedCount} / {c.usageLimit ?? "∞"}</TD>
                      <TD className="whitespace-nowrap text-xs">{validity(c)}</TD>
                      <TD><StatusBadge status={c.status} /></TD>
                      <TD>
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" aria-label={`Edit ${c.code}`} onClick={() => setEditing(c)}><Pencil /></Button>
                          <Button variant="ghost" size="icon" aria-label={`Delete ${c.code}`} onClick={() => setDeleting(c)}><Trash2 /></Button>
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
      </Card>

      {editing && <DiscountDialog item={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <DeleteConfirm
        target={deleting} onClose={() => setDeleting(null)} title={`Delete ${deleting?.code ?? "code"}?`}
        description={deleting && deleting.usedCount > 0 ? "This code has been used, so the server will refuse to delete it. Disable it instead (edit the code and switch Active off)." : "This permanently removes the code. Customers will no longer be able to use it."}
        run={() => del(`/admin/discount-codes/${deleting!.id}`)}
        done={() => { void qc.invalidateQueries({ queryKey: ["discount-codes"] }); toast.success("Discount code deleted"); }}
      />
    </div>
  );
}
