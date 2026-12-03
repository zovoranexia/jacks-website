"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { useRole } from "@/components/settings/common";
import { CreateStaffDialog, EditUserDialog, type AdminUser } from "@/components/users/user-dialogs";
import { UsersPanel } from "@/components/users/users-panel";
import { Button } from "@/components/ui/button";
import { Alert, Card, PageHeader } from "@/components/ui/data";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function UsersPage() {
  const role = useRole();
  if (role && role !== "SUPER_ADMIN") {
    return (
      <div>
        <PageHeader title="Users" />
        <Alert kind="warning" title="Super admins only">You don&apos;t have permission to manage users.</Alert>
      </div>
    );
  }
  return <UsersScreen />;
}

function UsersScreen() {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  return (
    <div>
      <PageHeader
        title="Users"
        description="Staff accounts and customer accounts. Role and status changes sign the person out everywhere."
        actions={<Button onClick={() => setCreating(true)}><Plus /> New staff account</Button>}
      />
      <Tabs defaultValue="staff">
        <TabsList aria-label="User types">
          <TabsTrigger value="staff">Staff</TabsTrigger>
          <TabsTrigger value="customers">Customers</TabsTrigger>
        </TabsList>
        <TabsContent value="staff"><Card><UsersPanel kind="staff" onEdit={setEditing} /></Card></TabsContent>
        <TabsContent value="customers"><Card><UsersPanel kind="customers" onEdit={setEditing} /></Card></TabsContent>
      </Tabs>
      {creating && <CreateStaffDialog onClose={() => setCreating(false)} />}
      {editing && <EditUserDialog key={editing.id} user={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
