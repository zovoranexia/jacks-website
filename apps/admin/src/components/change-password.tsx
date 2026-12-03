"use client";

import { useMutation } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/form";
import { logout, post, reportError } from "@/lib/client-api";
import { toast } from "@/lib/stores";

/** A staff member changes their own password. The API signs every session out afterwards, so we go back to the login page. */
export function ChangePasswordButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const reset = () => setF({ current: "", next: "", again: "" });

  const errors = {
    next: f.next && (f.next.length < 10 || !/[A-Za-z]/.test(f.next) || !/\d/.test(f.next)) ? "At least 10 characters, with a letter and a number" : f.next && f.next === f.current ? "Choose a password you haven't used here before" : "",
    again: f.again && f.again !== f.next ? "The two passwords don't match" : "",
  };
  const valid = !!f.current && !!f.next && !!f.again && !errors.next && !errors.again;

  const change = useMutation({
    mutationFn: () => post("/auth/change-password", { currentPassword: f.current, newPassword: f.next }),
    onSuccess: async () => {
      toast.success("Password changed — please sign in again");
      setOpen(false);
      reset();
      await logout().catch(() => undefined);
      router.replace("/login");
    },
    onError: (e) => reportError(e, "Couldn't change the password"),
  });

  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} aria-label="Change password"><KeyRound /> <span className="hidden md:inline">Password</span></Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change your password</DialogTitle>
            <DialogDescription>You&apos;ll be signed out everywhere and asked to sign in again with the new password.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (valid) change.mutate(); }}>
            <Field label="Current password" htmlFor="cp-current" required><Input id="cp-current" type="password" autoComplete="current-password" value={f.current} maxLength={128} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
            <Field label="New password" htmlFor="cp-new" required error={errors.next} hint="At least 10 characters, with a letter and a number."><Input id="cp-new" type="password" autoComplete="new-password" value={f.next} maxLength={128} onChange={(e) => setF({ ...f, next: e.target.value })} aria-invalid={!!errors.next} /></Field>
            <Field label="New password again" htmlFor="cp-again" required error={errors.again}><Input id="cp-again" type="password" autoComplete="new-password" value={f.again} maxLength={128} onChange={(e) => setF({ ...f, again: e.target.value })} aria-invalid={!!errors.again} /></Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" loading={change.isPending} disabled={!valid}>Change password</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
