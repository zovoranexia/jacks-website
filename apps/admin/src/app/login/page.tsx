"use client";

import { Lock } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/data";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { ApiError, login } from "@/lib/client-api";
import { useAuth } from "@/lib/stores";

/** Only same-site relative paths are valid post-login destinations (no open redirects). */
const safeNext = (raw: string | null) => (raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") ? raw : "/");

function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const status = useAuth((s) => s.status);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (status === "authed") router.replace(next); }, [status, next, router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email.trim(), password);
      router.replace(next);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.code === "NOT_STAFF" ? err.message : err.status === 429 ? "Too many attempts. Wait a minute and try again." : err.code === "ACCOUNT_LOCKED" ? "Account locked for a few minutes after too many failed attempts." : err.status === 401 ? "Incorrect email or password." : err.message
          : "Something went wrong.",
      );
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-ink p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center text-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Jack's of Timor-Leste" className="h-20 w-20 rounded-xl" />
          <div><h1 className="text-xl font-bold">Backoffice</h1><p className="text-sm text-white/60">Staff sign in</p></div>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-xl bg-background p-6 shadow-xl" noValidate>
          <Field label="Email" htmlFor="email"><Input id="email" type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Password" htmlFor="password"><Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          {error && <Alert kind="error">{error}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!email || !password}><Lock /> Sign in</Button>
        </form>
        <p className="text-center text-xs text-white/50">Authorised staff only. Activity is logged.</p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
