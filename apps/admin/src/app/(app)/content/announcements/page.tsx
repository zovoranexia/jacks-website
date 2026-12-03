"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { AnnouncementDialog, type Announcement } from "@/components/content/announcement-dialog";
import { DeleteConfirm, QueryBoundary, StatusBadge } from "@/components/settings/common";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader, Table, TBody, TD, TH, THead, TR } from "@/components/ui/data";
import { del, get } from "@/lib/client-api";
import { diliTime } from "@/lib/format";
import { toast } from "@/lib/stores";

export default function AnnouncementsPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Announcement | "new" | null>(null);
  const [deleting, setDeleting] = useState<Announcement | null>(null);
  const list = useQuery({ queryKey: ["announcements"], queryFn: () => get<Announcement[]>("/admin/announcements") });

  return (
    <div>
      <PageHeader
        title="Announcement bar"
        description="The thin strip above the storefront header. Only one message shows at a time: the live one with the lowest order number."
        actions={<Button onClick={() => setEditing("new")}><Plus /> New announcement</Button>}
      />
      <Card>
        <QueryBoundary
          q={list} isEmpty={(d) => d.length === 0}
          empty={<EmptyState title="No announcements yet" hint="Add a short message for the top of every storefront page." action={<Button onClick={() => setEditing("new")}><Plus /> New announcement</Button>} />}
        >
          {(items) => {
            const showing = [...items].filter((a) => a.status === "LIVE").sort((a, b) => a.sortOrder - b.sortOrder)[0]?.id;
            return (
              <Table>
                <THead><TR><TH>Message (English)</TH><TH>Link</TH><TH>Order</TH><TH>Schedule (Dili time)</TH><TH>Status</TH><TH><span className="sr-only">Actions</span></TH></TR></THead>
                <TBody>
                  {items.map((a) => (
                    <TR key={a.id}>
                      <TD className="max-w-md"><p className="line-clamp-2 font-medium">{a.text || "—"}</p></TD>
                      <TD className="max-w-[10rem] truncate text-xs text-muted-foreground">{a.linkUrl ?? "—"}</TD>
                      <TD className="tnum">{a.sortOrder}</TD>
                      <TD className="whitespace-nowrap text-xs">{a.startsAt || a.endsAt ? `${a.startsAt ? diliTime(a.startsAt) : "Now"} → ${a.endsAt ? diliTime(a.endsAt) : "No end"}` : "Always"}</TD>
                      <TD>
                        <div className="flex flex-wrap gap-1"><StatusBadge status={a.status} />{a.id === showing && <Badge tone="dark">Currently showing</Badge>}</div>
                      </TD>
                      <TD>
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" aria-label="Edit announcement" onClick={() => setEditing(a)}><Pencil /></Button>
                          <Button variant="ghost" size="icon" aria-label="Delete announcement" onClick={() => setDeleting(a)}><Trash2 /></Button>
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            );
          }}
        </QueryBoundary>
      </Card>

      {editing && <AnnouncementDialog item={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <DeleteConfirm
        target={deleting} onClose={() => setDeleting(null)} title="Delete this announcement?"
        description={<>&quot;{deleting?.text}&quot; will be removed from the storefront.</>}
        run={() => del(`/admin/announcements/${deleting!.id}`)}
        done={() => { void qc.invalidateQueries({ queryKey: ["announcements"] }); toast.success("Announcement deleted"); }}
      />
    </div>
  );
}
