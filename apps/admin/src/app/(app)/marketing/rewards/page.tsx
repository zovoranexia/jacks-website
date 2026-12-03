"use client";

import { MembersPanel } from "@/components/marketing/rewards-members";
import { RulesPanel } from "@/components/marketing/rewards-rules";
import { TiersPanel } from "@/components/marketing/rewards-tiers";
import { Card, PageHeader } from "@/components/ui/data";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function RewardsPage() {
  return (
    <div>
      <PageHeader title="Rewards Club" description="Tiers, earn and redeem rules, and member balances." />
      <Tabs defaultValue="tiers">
        <TabsList aria-label="Rewards sections">
          <TabsTrigger value="tiers">Tiers</TabsTrigger>
          <TabsTrigger value="rules">Rules</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
        </TabsList>
        <TabsContent value="tiers"><Card><TiersPanel /></Card></TabsContent>
        <TabsContent value="rules"><Card><RulesPanel /></Card></TabsContent>
        <TabsContent value="members"><Card><MembersPanel /></Card></TabsContent>
      </Tabs>
    </div>
  );
}
