"use client";

import { Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PaymentsTable } from "@/components/payments/payments-table";
import { SlipQueue } from "@/components/payments/slip-queue";
import { WebhookLogs } from "@/components/payments/webhook-logs";
import { PageHeader } from "@/components/ui/data";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/lib/stores";

const TABS = ["slips", "mobile", "all", "webhooks"] as const;

function PaymentsView() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const role = useAuth((s) => s.user?.role);
  const requested = params.get("tab");
  const tab = (TABS as readonly string[]).includes(requested ?? "") ? (requested as (typeof TABS)[number]) : "slips";
  const q = params.get("q") ?? "";
  const finance = role === "SUPER_ADMIN" || role === "FINANCE_STAFF";

  return (
    <>
      <PageHeader title="Payments" description="Verify bank-transfer slips, follow up mobile-money payments and check what Mosan / T-Pay have sent us." />
      <Tabs value={tab} onValueChange={(v) => router.replace(`${pathname}?tab=${v}`)}>
        <TabsList aria-label="Payment views">
          <TabsTrigger value="slips">Bank slips (BNCTL)</TabsTrigger>
          <TabsTrigger value="mobile">Mobile money to verify</TabsTrigger>
          <TabsTrigger value="all">All payments</TabsTrigger>
          {finance && <TabsTrigger value="webhooks">Webhook logs</TabsTrigger>}
        </TabsList>
        <TabsContent value="slips"><SlipQueue search={q} /></TabsContent>
        <TabsContent value="mobile"><PaymentsTable lockedStatus="AWAITING_VERIFICATION" lockedMethods /></TabsContent>
        <TabsContent value="all"><PaymentsTable initialQuery={q} /></TabsContent>
        {finance && <TabsContent value="webhooks"><WebhookLogs /></TabsContent>}
      </Tabs>
    </>
  );
}

export default function PaymentsPage() {
  return <Suspense><PaymentsView /></Suspense>;
}
