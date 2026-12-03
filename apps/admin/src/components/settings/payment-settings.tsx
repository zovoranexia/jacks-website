"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Landmark } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader, Skeleton } from "@/components/ui/data";
import { Field, Input, Select, Textarea, ToggleField } from "@/components/ui/form";
import { get, patch, put, reportError } from "@/lib/client-api";
import { toast, useAuth } from "@/lib/stores";
import type { BankAccount, Gateway } from "@/lib/types";

const MODE_HELP: Record<string, string> = {
  MOCK: "Test mode — customers get a fake approval screen. Never use on the live shop.",
  SANDBOX: "Provider's test environment. Needs sandbox credentials in the server environment.",
  LIVE: "Real money. Needs production credentials and a verified webhook secret.",
  MANUAL: "Verified by Finance from the uploaded slip.",
};

function BankAccountCard({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient();
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ["bank-account"], queryFn: () => get<BankAccount>("/admin/bank-account") });
  const [f, setF] = useState({ bankName: "", accountName: "", accountNumber: "", swiftCode: "", instructions: "" });
  useEffect(() => { if (data) setF({ bankName: data.bankName, accountName: data.accountName, accountNumber: data.accountNumber, swiftCode: data.swiftCode ?? "", instructions: data.instructions ?? "" }); }, [data]);
  const save = useMutation({
    mutationFn: () => put<BankAccount>("/admin/bank-account", { bankName: f.bankName.trim(), accountName: f.accountName.trim(), accountNumber: f.accountNumber.trim(), swiftCode: f.swiftCode.trim() || undefined, instructions: f.instructions.trim() || undefined }),
    onSuccess: () => { toast.success("Bank details saved — customers see them at checkout right away"); qc.invalidateQueries({ queryKey: ["bank-account"] }); },
    onError: (e) => reportError(e),
  });
  const valid = f.bankName.trim().length >= 2 && f.accountName.trim().length >= 2 && /^[0-9A-Za-z -]{4,40}$/.test(f.accountNumber.trim());
  const dirty = !!data && (f.bankName !== data.bankName || f.accountName !== data.accountName || f.accountNumber !== data.accountNumber || f.swiftCode !== (data.swiftCode ?? "") || f.instructions !== (data.instructions ?? ""));
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <Card>
      <CardHeader><div><CardTitle className="flex items-center gap-2"><Landmark className="h-4 w-4" aria-hidden /> Bank transfer account (BNCTL)</CardTitle><CardDescription>Shown to customers who choose bank transfer at checkout. Double-check the account number — a typo sends customers&apos; money to the wrong place.</CardDescription></div></CardHeader>
      <CardContent>
        {isLoading ? <Skeleton className="h-56" /> : isError ? <Alert kind="error">{(error as Error).message} <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Retry</Button></Alert> : (
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (valid && canEdit) save.mutate(); }}>
            <Field label="Bank" htmlFor="bk-name" required><Input id="bk-name" value={f.bankName} maxLength={120} disabled={!canEdit} onChange={set("bankName")} /></Field>
            <Field label="Account name" htmlFor="bk-acc-name" required><Input id="bk-acc-name" value={f.accountName} maxLength={120} disabled={!canEdit} onChange={set("accountName")} /></Field>
            <Field label="Account number" htmlFor="bk-acc-no" required hint="Letters, digits, spaces and dashes (4–40 characters)."><Input id="bk-acc-no" className="font-mono" value={f.accountNumber} maxLength={40} disabled={!canEdit} onChange={set("accountNumber")} aria-invalid={!!f.accountNumber && !/^[0-9A-Za-z -]{4,40}$/.test(f.accountNumber.trim())} /></Field>
            <Field label="SWIFT / BIC" htmlFor="bk-swift" hint="Optional — for transfers from abroad."><Input id="bk-swift" className="font-mono" value={f.swiftCode} maxLength={20} disabled={!canEdit} onChange={set("swiftCode")} /></Field>
            <Field label="Instructions for customers" htmlFor="bk-ins" className="sm:col-span-2" hint="e.g. “Use your order number as the transfer reference.” Shown under the account details."><Textarea id="bk-ins" rows={3} maxLength={500} value={f.instructions} disabled={!canEdit} onChange={set("instructions")} /></Field>
            <div className="flex items-center gap-3 sm:col-span-2">
              <Button type="submit" loading={save.isPending} disabled={!canEdit || !valid || !dirty}>Save bank details</Button>
              {!canEdit && <span className="text-sm text-muted-foreground">Only Super Admins can change these.</span>}
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function GatewayRow({ g, canEdit }: { g: Gateway; canEdit: boolean }) {
  const qc = useQueryClient();
  const bank = g.method === "BANK_TRANSFER_BNCTL";
  const modes = bank ? ["MANUAL"] : ["MOCK", "SANDBOX", "LIVE"];
  const upd = useMutation({
    mutationFn: (body: { mode?: string; isEnabled?: boolean }) => patch(`/admin/payment-gateways/${g.method}`, body),
    onSuccess: () => { toast.success(`${g.displayName} updated`); qc.invalidateQueries({ queryKey: ["gateways"] }); },
    onError: (e) => { reportError(e); qc.invalidateQueries({ queryKey: ["gateways"] }); },
  });
  const copy = () => { if (g.webhookUrl) navigator.clipboard?.writeText(g.webhookUrl).then(() => toast.success("Webhook URL copied"), () => toast.error("Couldn't copy")); };
  return (
    <li className="space-y-4 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold">{g.displayName}</h3>
          <Badge tone={g.mode === "LIVE" ? "green" : g.mode === "MANUAL" ? "neutral" : "amber"}>{g.mode}</Badge>
          {!bank && <Badge tone={g.credentialsConfigured ? "green" : "red"}><KeyRound className="mr-1 h-3 w-3" aria-hidden />{g.credentialsConfigured ? "Credentials set" : "No credentials"}</Badge>}
        </div>
      </div>
      <ToggleField id={`en-${g.method}`} label="Offer at checkout" hint={g.isEnabled ? "Customers can choose this method." : "Hidden from customers."} checked={g.isEnabled} disabled={!canEdit || upd.isPending} onCheckedChange={(v) => upd.mutate({ isEnabled: v })} />
      <Field label="Mode" htmlFor={`mode-${g.method}`} hint={MODE_HELP[g.mode]}>
        <Select id={`mode-${g.method}`} value={g.mode} disabled={!canEdit || bank || upd.isPending} onChange={(e) => upd.mutate({ mode: e.target.value })}>
          {modes.map((m) => <option key={m} value={m} disabled={(m === "SANDBOX" || m === "LIVE") && !g.credentialsConfigured}>{m}{(m === "SANDBOX" || m === "LIVE") && !g.credentialsConfigured ? " (credentials missing)" : ""}</option>)}
        </Select>
      </Field>
      {g.mode === "MOCK" && !bank && <Alert kind="warning">This method is in <b>MOCK</b> mode: payments are simulated and no real money moves.</Alert>}
      {g.webhookUrl && (
        <Field label="Webhook URL to give the provider" htmlFor={`wh-${g.method}`}>
          <div className="flex gap-2"><Input id={`wh-${g.method}`} readOnly className="font-mono text-xs" value={g.webhookUrl} onFocus={(e) => e.currentTarget.select()} /><Button type="button" variant="outline" onClick={copy} aria-label="Copy webhook URL"><Copy /></Button></div>
        </Field>
      )}
    </li>
  );
}

export function PaymentSettings() {
  const role = useAuth((s) => s.user?.role);
  const canEdit = role === "SUPER_ADMIN";
  const { data, isLoading, isError, error, refetch } = useQuery({ queryKey: ["gateways"], queryFn: () => get<Gateway[]>("/admin/payment-gateways") });
  return (
    <div className="space-y-6">
      <PageHeader title="Payments & bank" description="Where customers send money, and how each payment method behaves. Secrets (API keys, webhook secrets) live in the server environment, never here." />
      <BankAccountCard canEdit={canEdit} />
      <Card>
        <CardHeader><div><CardTitle>Payment methods</CardTitle><CardDescription>Switching to SANDBOX or LIVE is refused until that provider&apos;s credentials are configured on the server.</CardDescription></div></CardHeader>
        <CardContent>
          {!canEdit && <Alert kind="info" className="mb-4">You can view these settings. Only Super Admins can change them.</Alert>}
          {isLoading ? <div className="space-y-3"><Skeleton className="h-40" /><Skeleton className="h-40" /></div> : isError ? <Alert kind="error">{(error as Error).message} <Button variant="link" className="h-auto p-0" onClick={() => refetch()}>Retry</Button></Alert> : (
            <ul className="grid gap-4 xl:grid-cols-3">{data?.map((g) => <GatewayRow key={g.method} g={g} canEdit={canEdit} />)}</ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
