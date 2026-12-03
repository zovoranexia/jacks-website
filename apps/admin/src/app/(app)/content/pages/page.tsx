"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { PageDialog, type CmsPageRow } from "@/components/content/page-dialog";
import { DeleteConfirm, QueryBoundary } from "@/components/settings/common";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader, Table, TBody, TD, TH, THead, TR } from "@/components/ui/data";
import { del, get } from "@/lib/client-api";
import { diliTime } from "@/lib/format";
import { toast } from "@/lib/stores";

export default function PagesPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<CmsPageRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<CmsPageRow | null>(null);
  const list = useQuery({ queryKey: ["cms-pages"], queryFn: () => get<CmsPageRow[]>("/admin/cms-pages") });

  return (
    <div>
      <PageHeader
        title="Pages"
        description="Static storefront pages such as terms, privacy and delivery information. Content is plain text."
        actions={<Button onClick={() => setEditing("new")}><Plus /> New page</Button>}
      />
      <Card>
        <QueryBoundary
          q={list} isEmpty={(d) => d.length === 0}
          empty={<EmptyState title="No pages yet" hint="Create a page for your terms, privacy policy or delivery info." action={<Button onClick={() => setEditing("new")}><Plus /> New page</Button>} />}
        >
          {(items) => (
            <Table>
              <THead><TR><TH>Title</TH><TH>Slug</TH><TH>Status</TH><TH>Languages</TH><TH>Updated (Dili time)</TH><TH><span className="sr-only">Actions</span></TH></TR></THead>
              <TBody>
                {items.map((p) => (
                  <TR key={p.id}>
                    <TD className="font-medium">{p.title}</TD>
                    <TD className="font-mono text-xs">/{p.slug}</TD>
                    <TD><Badge tone={p.isPublished ? "green" : "neutral"}>{p.isPublished ? "Published" : "Draft"}</Badge></TD>
                    <TD>
                      <div className="flex flex-wrap gap-1" aria-label={`Available in ${p.locales.length} language${p.locales.length === 1 ? "" : "s"}`}>
                        {p.locales.map((l) => <span key={l} className="rounded bg-secondary px-1.5 py-0.5 text-xs font-semibold uppercase">{l}</span>)}
                      </div>
                    </TD>
                    <TD className="whitespace-nowrap text-xs">{diliTime(p.updatedAt)}</TD>
                    <TD>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={`Edit ${p.title}`} onClick={() => setEditing(p)}><Pencil /></Button>
                        <Button variant="ghost" size="icon" aria-label={`Delete ${p.title}`} onClick={() => setDeleting(p)}><Trash2 /></Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </QueryBoundary>
      </Card>

      {editing && <PageDialog page={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <DeleteConfirm
        target={deleting} onClose={() => setDeleting(null)} title={`Delete "${deleting?.title ?? "page"}"?`}
        description="The page disappears from the storefront and any links to it will show a not-found page. This can't be undone."
        run={() => del(`/admin/cms-pages/${deleting!.id}`)}
        done={() => { void qc.invalidateQueries({ queryKey: ["cms-pages"] }); toast.success("Page deleted"); }}
      />
    </div>
  );
}
