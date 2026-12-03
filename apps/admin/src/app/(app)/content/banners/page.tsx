"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageOff, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { BannerDialog, PLACEMENT_LABEL, type Banner } from "@/components/content/banner-dialog";
import { DeleteConfirm, QueryBoundary, StatusBadge } from "@/components/settings/common";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader, Table, TBody, TD, TH, THead, TR } from "@/components/ui/data";
import { del, get } from "@/lib/client-api";
import { assetUrl, diliTime } from "@/lib/format";
import { toast } from "@/lib/stores";

export default function BannersPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Banner | "new" | null>(null);
  const [deleting, setDeleting] = useState<Banner | null>(null);
  const list = useQuery({ queryKey: ["banners"], queryFn: () => get<Banner[]>("/admin/banners") });

  return (
    <div>
      <PageHeader
        title="Hero banners"
        description="Large images on the storefront home page. Banners rotate in order; schedule them to run for a campaign."
        actions={<Button onClick={() => setEditing("new")}><Plus /> New banner</Button>}
      />
      <Card>
        <QueryBoundary
          q={list} isEmpty={(d) => d.length === 0}
          empty={<EmptyState title="No banners yet" hint="Upload an image and a headline to create the first banner." action={<Button onClick={() => setEditing("new")}><Plus /> New banner</Button>} />}
        >
          {(items) => (
            <Table>
              <THead><TR><TH>Image</TH><TH>Headline (English)</TH><TH>Placement</TH><TH>Order</TH><TH>Schedule (Dili time)</TH><TH>Status</TH><TH><span className="sr-only">Actions</span></TH></TR></THead>
              <TBody>
                {items.map((b) => {
                  const src = assetUrl(b.imageUrl);
                  return (
                    <TR key={b.id}>
                      <TD>
                        <div className="flex h-14 w-28 items-center justify-center overflow-hidden rounded-md border bg-muted">
                          {src ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={src} alt="" className="h-full w-full object-cover" /> : <ImageOff className="h-5 w-5 text-muted-foreground" aria-label="No image" />}
                        </div>
                      </TD>
                      <TD className="max-w-xs"><p className="line-clamp-2 font-medium">{b.headline || "—"}</p></TD>
                      <TD><Badge>{PLACEMENT_LABEL[b.placement] ?? b.placement}</Badge></TD>
                      <TD className="tnum">{b.sortOrder}</TD>
                      <TD className="whitespace-nowrap text-xs">{b.startsAt || b.endsAt ? `${b.startsAt ? diliTime(b.startsAt) : "Now"} → ${b.endsAt ? diliTime(b.endsAt) : "No end"}` : "Always"}</TD>
                      <TD><StatusBadge status={b.status} /></TD>
                      <TD>
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" aria-label={`Edit banner ${b.headline}`} onClick={() => setEditing(b)}><Pencil /></Button>
                          <Button variant="ghost" size="icon" aria-label={`Delete banner ${b.headline}`} onClick={() => setDeleting(b)}><Trash2 /></Button>
                        </div>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </QueryBoundary>
      </Card>

      {editing && <BannerDialog item={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <DeleteConfirm
        target={deleting} onClose={() => setDeleting(null)} title="Delete this banner?"
        description={<>&quot;{deleting?.headline}&quot; will be removed from the storefront. The uploaded image file is kept.</>}
        run={() => del(`/admin/banners/${deleting!.id}`)}
        done={() => { void qc.invalidateQueries({ queryKey: ["banners"] }); toast.success("Banner deleted"); }}
      />
    </div>
  );
}
