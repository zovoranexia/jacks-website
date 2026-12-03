"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { StoreEditor, type StoreLocation } from "@/components/content/store-editor";
import { ErrorState } from "@/components/settings/common";
import { Card, EmptyState, PageHeader, Skeleton } from "@/components/ui/data";
import { Select } from "@/components/ui/form";
import { get } from "@/lib/client-api";

export default function StorePage() {
  const stores = useQuery({ queryKey: ["store-locations"], queryFn: () => get<StoreLocation[]>("/admin/store-locations") });
  const [picked, setPicked] = useState<string | null>(null);

  let body;
  if (stores.isPending) {
    body = <div className="space-y-4"><Skeleton className="h-64" /><Skeleton className="h-40" /><Skeleton className="h-72" /></div>;
  } else if (stores.isError) {
    body = <Card><ErrorState error={stores.error} onRetry={() => void stores.refetch()} /></Card>;
  } else if (stores.data.length === 0) {
    body = <Card><EmptyState title="No store locations" hint="Store locations are created by the platform seed; none exist yet." /></Card>;
  } else {
    const list = stores.data;
    const current = list.find((s) => s.id === picked) ?? list.find((s) => s.isPickupPoint) ?? list[0]!;
    body = (
      <div className="space-y-4">
        {list.length > 1 && (
          <div className="max-w-sm space-y-1.5">
            <label htmlFor="store-pick" className="text-sm font-medium">Store</label>
            <Select id="store-pick" value={current.id} onChange={(e) => setPicked(e.target.value)}>
              {list.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isActive ? "" : " (inactive)"}</option>)}
            </Select>
          </div>
        )}
        {/* keyed by id: a refetch after saving keeps the form as typed; switching stores resets it */}
        <StoreEditor key={current.id} store={current} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Store & hours" description="Address, contact details and weekly opening hours shown on the storefront. Hours are in Dili time." />
      {body}
    </div>
  );
}
