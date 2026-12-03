"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, patch, post } from "@/lib/client-api";
import { toast, useAuth } from "@/lib/stores";
import { FormDialog } from "../settings/common";
import { Alert, Badge } from "../ui/data";
import { Field, Input, Select, ToggleField } from "../ui/form";

export type UserRole = "SUPER_ADMIN" | "STORE_MANAGER" | "FINANCE_STAFF" | "FULFILLMENT_STAFF" | "CUSTOMER";
export interface AdminUser {
  id: string; email: string; firstName: string; lastName: string; phone: string | null; role: UserRole; isActive: boolean; lastLoginAt: string | null; createdAt: string;
}

export const STAFF_ROLE_LIST = ["SUPER_ADMIN", "STORE_MANAGER", "FINANCE_STAFF", "FULFILLMENT_STAFF"] as const;
export const ROLE_LABEL: Record<UserRole, string> = {
  SUPER_ADMIN: "Super admin", STORE_MANAGER: "Store manager", FINANCE_STAFF: "Finance staff", FULFILLMENT_STAFF: "Fulfilment staff", CUSTOMER: "Customer",
};
const ROLE_HINT: Record<string, string> = {
  SUPER_ADMIN: "Full access, including users, settings and the audit log.",
  STORE_MANAGER: "Catalog, orders, payments, marketing and storefront content.",
  FINANCE_STAFF: "Payments, bank details and revenue reports.",
  FULFILLMENT_STAFF: "Orders, packing and inventory.",
};
export const ROLE_TONE: Record<UserRole, string> = { SUPER_ADMIN: "dark", STORE_MANAGER: "green", FINANCE_STAFF: "blue", FULFILLMENT_STAFF: "amber", CUSTOMER: "neutral" };
export const RoleBadge = ({ role }: { role: UserRole | string }) => <Badge tone={ROLE_TONE[role as UserRole] ?? "neutral"}>{ROLE_LABEL[role as UserRole] ?? role}</Badge>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CreateStaffDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ email: "", password: "", firstName: "", lastName: "", role: "STORE_MANAGER" as string });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  const save = useMutation({
    mutationFn: (body: typeof f) => post("/admin/users", body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Staff account created. Share the password with them securely.");
      onClose();
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't create the account"),
  });

  const submit = () => {
    const err: Record<string, string> = {};
    if (!EMAIL_RE.test(f.email.trim())) err.email = "Enter a valid email address";
    if (f.password.length < 10 || f.password.length > 128 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) err.password = "At least 10 characters, with a letter and a number";
    if (!f.firstName.trim()) err.firstName = "Required";
    if (!f.lastName.trim()) err.lastName = "Required";
    setErrors(err);
    setServerError(null);
    if (Object.keys(err).length) return;
    save.mutate({ ...f, email: f.email.trim(), firstName: f.firstName.trim(), lastName: f.lastName.trim() });
  };

  return (
    <FormDialog title="New staff account" saving={save.isPending} error={serverError} onClose={onClose} onSubmit={submit} submitLabel="Create account">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" required htmlFor="nu-first" error={errors.firstName}><Input id="nu-first" value={f.firstName} maxLength={80} onChange={set("firstName")} autoComplete="off" aria-invalid={!!errors.firstName} /></Field>
        <Field label="Last name" required htmlFor="nu-last" error={errors.lastName}><Input id="nu-last" value={f.lastName} maxLength={80} onChange={set("lastName")} autoComplete="off" aria-invalid={!!errors.lastName} /></Field>
      </div>
      <Field label="Email" required htmlFor="nu-email" error={errors.email}><Input id="nu-email" type="email" value={f.email} onChange={set("email")} autoComplete="off" aria-invalid={!!errors.email} /></Field>
      <Field label="Temporary password" required htmlFor="nu-pass" error={errors.password} hint="At least 10 characters, with a letter and a number. Pass it on securely and ask them to change it.">
        <Input id="nu-pass" type="password" value={f.password} maxLength={128} onChange={set("password")} autoComplete="new-password" aria-invalid={!!errors.password} />
      </Field>
      <Field label="Role" required htmlFor="nu-role" hint={ROLE_HINT[f.role]}>
        <Select id="nu-role" value={f.role} onChange={set("role")}>{STAFF_ROLE_LIST.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>
      </Field>
    </FormDialog>
  );
}

export function EditUserDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const qc = useQueryClient();
  const me = useAuth((s) => s.user);
  const isMe = me?.id === user.id;
  const isStaff = user.role !== "CUSTOMER";
  const [first, setFirst] = useState(user.firstName);
  const [last, setLast] = useState(user.lastName);
  const [role, setRole] = useState<string>(user.role);
  const [active, setActive] = useState(user.isActive);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => patch(`/admin/users/${user.id}`, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("User updated");
      onClose();
    },
    onError: (e) => setServerError(e instanceof ApiError ? e.message : "Couldn't update the user"),
  });

  const submit = () => {
    const err: Record<string, string> = {};
    if (!first.trim()) err.first = "Required";
    if (!last.trim()) err.last = "Required";
    setErrors(err);
    setServerError(null);
    if (Object.keys(err).length) return;
    const body: Record<string, unknown> = {};
    if (first.trim() !== user.firstName) body.firstName = first.trim();
    if (last.trim() !== user.lastName) body.lastName = last.trim();
    if (isStaff && role !== user.role) body.role = role;
    if (active !== user.isActive) body.isActive = active;
    if (!Object.keys(body).length) return onClose();
    save.mutate(body);
  };

  const roleChanged = isStaff && role !== user.role;
  return (
    <FormDialog title={`Edit ${user.firstName} ${user.lastName}`} description={user.email} saving={save.isPending} error={serverError} onClose={onClose} onSubmit={submit} submitLabel="Save changes">
      {isMe && <Alert kind="info">This is your own account. You can edit your name, but you can&apos;t change your own role or deactivate yourself.</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" required htmlFor="eu-first" error={errors.first}><Input id="eu-first" value={first} maxLength={80} onChange={(e) => setFirst(e.target.value)} aria-invalid={!!errors.first} /></Field>
        <Field label="Last name" required htmlFor="eu-last" error={errors.last}><Input id="eu-last" value={last} maxLength={80} onChange={(e) => setLast(e.target.value)} aria-invalid={!!errors.last} /></Field>
      </div>
      {isStaff ? (
        <Field label="Role" htmlFor="eu-role" hint={ROLE_HINT[role]}>
          <Select id="eu-role" value={role} disabled={isMe} onChange={(e) => setRole(e.target.value)}>{STAFF_ROLE_LIST.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>
        </Field>
      ) : (
        <p className="text-sm text-muted-foreground">Customer account. Deactivating blocks them from signing in; their orders are kept.</p>
      )}
      <ToggleField id="eu-active" label="Account active" hint="Inactive users can't sign in, and their current sessions end." checked={active} disabled={isMe} onCheckedChange={setActive} />
      {(roleChanged || !active) && user.isActive && <Alert kind="warning">{roleChanged ? "Changing the role" : "Deactivating"} signs this person out everywhere. The server keeps at least one active super admin and will refuse a change that would remove the last one.</Alert>}
    </FormDialog>
  );
}
