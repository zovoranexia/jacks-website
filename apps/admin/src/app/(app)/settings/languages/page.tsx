"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { QueryBoundary, useRole } from "@/components/settings/common";
import { Alert, Badge, Card, EmptyState, PageHeader, Table, TBody, TD, TH, THead, TR } from "@/components/ui/data";
import { Switch } from "@/components/ui/form";
import { get, patch, reportError } from "@/lib/client-api";
import { toast } from "@/lib/stores";

interface Language { code: string; englishName: string; nativeName: string; isActive: boolean; isDefault: boolean; sortOrder: number }

export default function LanguagesPage() {
  const qc = useQueryClient();
  const canEdit = useRole() === "SUPER_ADMIN";
  const [pending, setPending] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["languages"], queryFn: () => get<Language[]>("/admin/languages") });

  const toggle = useMutation({
    mutationFn: ({ code, isActive }: { code: string; isActive: boolean }) => patch(`/admin/languages/${code}`, { isActive }),
    onMutate: ({ code }) => setPending(code),
    onSuccess: (_r, v) => {
      toast.success(`${v.code.toUpperCase()} ${v.isActive ? "enabled" : "disabled"} on the storefront`);
      void qc.invalidateQueries({ queryKey: ["languages"] });
    },
    onError: (e) => {
      reportError(e); // e.g. 409 DEFAULT_LANGUAGE
      void qc.invalidateQueries({ queryKey: ["languages"] });
    },
    onSettled: () => setPending(null),
  });

  return (
    <div className="space-y-4">
      <PageHeader title="Languages" description="Which of the 11 ASEAN languages customers can pick on the storefront." />
      <Alert kind="info" title="What disabling does">
        A disabled language disappears from the storefront language switcher. Translations you already wrote are kept, and you can switch it back on any time. English is the default and fallback, so it always stays on.
      </Alert>
      {!canEdit && <Alert kind="warning" title="Read only">Only a super admin can enable or disable languages.</Alert>}
      <Card>
        <QueryBoundary q={list} isEmpty={(d) => d.length === 0} empty={<EmptyState title="No languages configured" />} rows={8}>
          {(rows) => (
            <Table>
              <THead><TR><TH>Code</TH><TH>English name</TH><TH>Native name</TH><TH>Default</TH><TH>Active</TH></TR></THead>
              <TBody>
                {rows.map((l) => (
                  <TR key={l.code}>
                    <TD className="font-mono text-xs font-semibold uppercase">{l.code}</TD>
                    <TD className="font-medium">{l.englishName}</TD>
                    <TD lang={l.code}>{l.nativeName}</TD>
                    <TD>{l.isDefault ? <Badge tone="dark">Default</Badge> : "—"}</TD>
                    <TD>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={l.isActive} aria-label={`${l.englishName} active on the storefront`}
                          disabled={!canEdit || l.isDefault || pending === l.code}
                          onCheckedChange={(v) => toggle.mutate({ code: l.code, isActive: v })}
                        />
                        <span className="text-xs text-muted-foreground">{l.isDefault ? "Always on" : l.isActive ? "On" : "Off"}</span>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </QueryBoundary>
      </Card>
    </div>
  );
}
