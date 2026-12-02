"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError, post } from "@/lib/client-api";
import { useSessionActions } from "@/lib/queries";
import { safeNext } from "@/lib/safe-next";
import { Alert, Button, Card, Field, Input } from "../ui";

function errorKey(e: unknown): "invalid" | "locked" | "disabled" | "exists" | "weak" | "tooMany" | "badLink" | "generic" {
  if (!(e instanceof ApiError)) return "generic";
  if (e.status === 429) return "tooMany";
  if (e.code === "ACCOUNT_LOCKED") return "locked";
  if (e.code === "ACCOUNT_DISABLED") return "disabled";
  if (e.status === 401) return "invalid";
  if (e.status === 409) return "exists";
  if (e.status === 400 && /password/i.test(e.message)) return "weak";
  if (e.status === 400) return "badLink";
  return "generic";
}

function Shell({ title, children, footer }: { title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-md">
      <Card className="space-y-5 p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold uppercase tracking-tight">{title}</h1>
        {children}
      </Card>
      {footer && <p className="mt-4 text-center text-sm text-muted">{footer}</p>}
    </div>
  );
}

export function LoginForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const { login } = useSessionActions();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(email.trim(), password);
      router.replace(next);
    } catch (err) {
      setError(t(`errors.${errorKey(err)}`));
      setBusy(false);
    }
  };
  return (
    <Shell title={t("signInTitle")} footer={<>{t("noAccount")} <Link className="font-bold text-brand-ink underline" href={`/register${next !== "/account" ? `?next=${encodeURIComponent(next)}` : ""}`}>{t("registerTitle")}</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t("email")} htmlFor="l-email"><Input id="l-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label={t("password")} htmlFor="l-pw"><Input id="l-pw" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!email || !password}>{t("submitSignIn")}</Button>
        <p className="text-center text-sm"><Link href="/forgot-password" className="font-semibold text-brand-ink underline">{t("forgot")}</Link></p>
      </form>
    </Shell>
  );
}

export function RegisterForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const { register } = useSessionActions();
  const [f, setF] = useState({ firstName: "", lastName: "", email: "", phone: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await register({ firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim(), phone: f.phone.trim() || undefined, password: f.password, preferredLocale: locale });
      router.replace(next);
    } catch (err) {
      setError(t(`errors.${errorKey(err)}`));
      setBusy(false);
    }
  };
  const weak = f.password.length > 0 && !(f.password.length >= 8 && /[A-Za-z]/.test(f.password) && /\d/.test(f.password));
  return (
    <Shell title={t("registerTitle")} footer={<>{t("haveAccount")} <Link className="font-bold text-brand-ink underline" href="/login">{t("signInTitle")}</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("firstName")} htmlFor="r-fn"><Input id="r-fn" autoComplete="given-name" required value={f.firstName} onChange={set("firstName")} /></Field>
          <Field label={t("lastName")} htmlFor="r-ln"><Input id="r-ln" autoComplete="family-name" required value={f.lastName} onChange={set("lastName")} /></Field>
        </div>
        <Field label={t("email")} htmlFor="r-email"><Input id="r-email" type="email" autoComplete="email" required value={f.email} onChange={set("email")} /></Field>
        <Field label={t("phone")} htmlFor="r-phone"><Input id="r-phone" type="tel" autoComplete="tel" value={f.phone} onChange={set("phone")} /></Field>
        <Field label={t("password")} htmlFor="r-pw" hint={t("passwordHint")} error={weak ? t("errors.weak") : undefined}><Input id="r-pw" type="password" autoComplete="new-password" required value={f.password} onChange={set("password")} invalid={weak} /></Field>
        <p className="text-xs text-muted">{t("joinNote")}</p>
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!f.firstName || !f.lastName || !f.email || weak || !f.password}>{t("submitRegister")}</Button>
      </form>
    </Shell>
  );
}

export function ForgotForm() {
  const t = useTranslations("auth");
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState("busy");
    try {
      await post("/auth/forgot-password", { email: email.trim() }, { skipAuth: true });
      setState("sent");
    } catch {
      setState("error");
    }
  };
  return (
    <Shell title={t("forgotTitle")} footer={<Link className="font-bold text-brand-ink underline" href="/login">{t("backToSignIn")}</Link>}>
      {state === "sent" ? <Alert kind="success">{t("forgotSent")}</Alert> : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <p className="text-sm text-muted">{t("forgotIntro")}</p>
          <Field label={t("email")} htmlFor="f-email"><Input id="f-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          {state === "error" && <Alert kind="error">{t("errors.generic")}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={state === "busy"} disabled={!email}>{t("forgotSubmit")}</Button>
        </form>
      )}
    </Shell>
  );
}

export function ResetForm() {
  const t = useTranslations("auth");
  const token = useSearchParams().get("token") ?? "";
  const [pw, setPw] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");
  const weak = pw.length > 0 && !(pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState("busy");
    setError("");
    try {
      await post("/auth/reset-password", { token, password: pw }, { skipAuth: true });
      setState("done");
    } catch (err) {
      setError(t(`errors.${err instanceof ApiError && err.status === 400 && !/password/i.test(err.message) ? "badLink" : errorKey(err)}`));
      setState("idle");
    }
  };
  return (
    <Shell title={t("resetTitle")} footer={<Link className="font-bold text-brand-ink underline" href="/login">{t("backToSignIn")}</Link>}>
      {state === "done" ? <Alert kind="success">{t("resetDone")}</Alert> : !token ? <Alert kind="error">{t("errors.badLink")}</Alert> : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label={t("newPassword")} htmlFor="n-pw" hint={t("passwordHint")} error={weak ? t("errors.weak") : undefined}><Input id="n-pw" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} invalid={weak} /></Field>
          {error && <Alert kind="error">{error}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={state === "busy"} disabled={!pw || weak}>{t("resetSubmit")}</Button>
        </form>
      )}
    </Shell>
  );
}
