"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AuditTable, type AuditEntry } from "@/components/audit/audit-table";
import { QueryBoundary, useDebounced, useRole } from "@/components/settings/common";
import { Button } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, Pagination } from "@/components/ui/data";
import { Field, Input } from "@/components/ui/form";
import { get } from "@/lib/client-api";

interface Result { items: AuditEntry[]; meta: { total: number; page: number; pageSize: number; totalPages: number } }

/** Suggestions only: the field accepts any entity type the API has recorded. */
const ENTITY_TYPES = ["User", "Order", "Payment", "Product", "Category", "Brand", "DiscountCode", "FlashSale", "Banner", "Announcement", "StoreLocation", "CmsPage", "RewardAccount", "RewardTier", "ShippingRate", "Language", "Setting", "Upload"];

export default function AuditPage() {
  const role = useRole();
  if (role && role !== "SUPER_ADMIN") {
    return (
      <div>
        <PageHeader title="Audit log" />
        <Alert kind="warning" title="Super admins only">You don&apos;t have permission to view the audit log.</Alert>
      </div>
    );
  }
  return <AuditScreen />;
}

function AuditScreen() {
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const a = useDebounced(action.trim());
  const e = useDebounced(entityType.trim());
  const badRange = !!from && !!to && from > to;

  const params = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (a) params.set("action", a);
  if (e) params.set("entityType", e);
  if (from) params.set("from", from);
  if (to) params.set("to", to);

  const list = useQuery({
    queryKey: ["audit", params.toString()],
    queryFn: () => get<Result>(`/admin/audit-logs?${params.toString()}`),
    placeholderData: keepPreviousData,
    enabled: !badRange,
  });
  const reset = () => setPage(1);
  const filtered = !!(a || e || from || to);

  return (
    <div>
      <PageHeader title="Audit log" description="Every sensitive change made in the Backoffice: who did it, when (Dili time), and what changed." />
      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Action contains" htmlFor="au-action"><Input id="au-action" value={action} onChange={(ev) => { setAction(ev.target.value); reset(); }} placeholder="e.g. discount" maxLength={80} /></Field>
          <Field label="Entity type" htmlFor="au-entity">
            <Input id="au-entity" list="au-entity-list" value={entityType} onChange={(ev) => { setEntityType(ev.target.value); reset(); }} placeholder="e.g. Order" maxLength={60} />
            <datalist id="au-entity-list">{ENTITY_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
          </Field>
          <Field label="From (Dili date)" htmlFor="au-from"><Input id="au-from" type="date" value={from} max={to || undefined} onChange={(ev) => { setFrom(ev.target.value); reset(); }} /></Field>
          <Field label="To (Dili date)" htmlFor="au-to" error={badRange ? "The end date is before the start date" : undefined}><Input id="au-to" type="date" value={to} min={from || undefined} onChange={(ev) => { setTo(ev.target.value); reset(); }} aria-invalid={badRange} /></Field>
          <div className="flex items-end">
            <Button variant="outline" disabled={!filtered && !action && !entityType} onClick={() => { setAction(""); setEntityType(""); setFrom(""); setTo(""); reset(); }}>Clear filters</Button>
          </div>
        </div>
        {badRange ? (
          <EmptyState title="Fix the date range" hint="The start date must be on or before the end date." />
        ) : (
          <QueryBoundary q={list} isEmpty={(d) => d.items.length === 0} rows={8} empty={<EmptyState title={filtered ? "No entries match these filters" : "No audit entries yet"} hint={filtered ? "Widen the dates or clear a filter." : undefined} />}>
            {(d) => (
              <>
                <AuditTable rows={d.items} />
                <Pagination page={d.meta.page} totalPages={d.meta.totalPages} total={d.meta.total} onPage={setPage} />
              </>
            )}
          </QueryBoundary>
        )}
      </Card>
    </div>
  );
}
