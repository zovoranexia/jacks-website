"use client";

import { useQuery } from "@tanstack/react-query";
import { ShippingTable, type ShippingRow } from "@/components/settings/shipping-table";
import { QueryBoundary } from "@/components/settings/common";
import { Alert, Card, EmptyState, PageHeader } from "@/components/ui/data";
import { get } from "@/lib/client-api";

export default function ShippingPage() {
  const rows = useQuery({ queryKey: ["shipping"], queryFn: () => get<ShippingRow[]>("/admin/shipping") });
  const missing = rows.data?.filter((r) => !r.configured).length ?? 0;
  return (
    <div className="space-y-4">
      <PageHeader title="Delivery fees" description="Flat delivery fee per municipality, with an optional order total above which delivery is free." />
      <Alert kind="warning" title="Changes go live immediately">Customers see these fees at checkout as soon as you save a row (within about a minute for people already on the page). Orders already placed keep the fee they were charged.</Alert>
      {missing > 0 && <Alert kind="info">{missing} municipalit{missing === 1 ? "y has" : "ies have"} no delivery rate yet and can&apos;t be delivered to. Fill in the highlighted rows and save them.</Alert>}
      <Card>
        <QueryBoundary q={rows} isEmpty={(d) => d.length === 0} empty={<EmptyState title="No municipalities found" hint="Municipalities are part of the platform seed data." />} rows={8}>
          {(d) => <ShippingTable rows={d} />}
        </QueryBoundary>
      </Card>
    </div>
  );
}
