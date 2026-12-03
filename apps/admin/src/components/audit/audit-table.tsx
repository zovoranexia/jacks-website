"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { Fragment, useState } from "react";
import { diliTime } from "@/lib/format";
import { Button } from "../ui/button";
import { Table, TBody, TD, TH, THead, TR } from "../ui/data";
import { RoleBadge } from "../users/user-dialogs";

export interface AuditEntry {
  id: string; createdAt: string; action: string; entityType: string; entityId: string | null; actorRole: string | null; actor: string | null; actorEmail: string | null;
  before: unknown; after: unknown; ipAddress: string | null; requestId: string | null;
}

const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v, null, 2));

export function AuditTable({ rows }: { rows: AuditEntry[] }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <Table>
      <THead>
        <TR><TH><span className="sr-only">Details</span></TH><TH>When (Dili time)</TH><TH>Actor</TH><TH>Action</TH><TH>Entity</TH><TH>Entity ID</TH></TR>
      </THead>
      <TBody>
        {rows.map((r) => {
          const isOpen = open.has(r.id);
          return (
            <Fragment key={r.id}>
              <TR>
                <TD className="w-10 pr-0">
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-expanded={isOpen} aria-controls={`audit-${r.id}`} aria-label={`${isOpen ? "Hide" : "Show"} details for ${r.action}`} onClick={() => toggle(r.id)}>
                    {isOpen ? <ChevronDown /> : <ChevronRight />}
                  </Button>
                </TD>
                <TD className="whitespace-nowrap text-xs">{diliTime(r.createdAt)}</TD>
                <TD>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium">{r.actor ?? "System"}</span>
                    {r.actorRole && <RoleBadge role={r.actorRole} />}
                  </div>
                  {r.actorEmail && <div className="text-xs text-muted-foreground">{r.actorEmail}</div>}
                </TD>
                <TD className="font-mono text-xs">{r.action}</TD>
                <TD>{r.entityType}</TD>
                <TD className="max-w-[12rem] truncate font-mono text-xs text-muted-foreground" title={r.entityId ?? undefined}>{r.entityId ?? "—"}</TD>
              </TR>
              {isOpen && (
                <TR className="bg-muted/30 hover:bg-muted/30">
                  <TD colSpan={6} className="py-4">
                    <div id={`audit-${r.id}`} className="space-y-3">
                      <div className="grid gap-3 md:grid-cols-2">
                        <JsonBox title="Before" value={json(r.before)} />
                        <JsonBox title="After" value={json(r.after)} />
                      </div>
                      <dl className="flex flex-wrap gap-x-8 gap-y-1 text-xs text-muted-foreground">
                        <div className="flex gap-1.5"><dt>IP address:</dt><dd className="font-mono text-foreground">{r.ipAddress ?? "—"}</dd></div>
                        <div className="flex gap-1.5"><dt>Request ID:</dt><dd className="font-mono text-foreground">{r.requestId ?? "—"}</dd></div>
                      </dl>
                    </div>
                  </TD>
                </TR>
              )}
            </Fragment>
          );
        })}
      </TBody>
    </Table>
  );
}

function JsonBox({ title, value }: { title: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      {value ? <pre className="max-h-72 overflow-auto rounded-md border bg-background p-3 text-xs leading-relaxed">{value}</pre> : <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">Nothing recorded</p>}
    </div>
  );
}
