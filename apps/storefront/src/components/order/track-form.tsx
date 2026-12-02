"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { useRouter } from "@/i18n/navigation";
import { ApiError, post } from "@/lib/client-api";
import { useOrderTokens } from "@/lib/stores";
import type { OrderResponse } from "@/lib/types";
import { Alert, Button, Card, Field, Input } from "../ui";

export function TrackForm() {
  const t = useTranslations("track");
  const router = useRouter();
  const remember = useOrderTokens((s) => s.remember);
  const [orderNumber, setOrderNumber] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await post<OrderResponse>("/orders/track", { orderNumber: orderNumber.trim().toUpperCase(), email: email.trim() }, { skipAuth: true });
      if (res.orderToken) remember(res.order.orderNumber, res.orderToken);
      router.push(`/order/${res.order.orderNumber}`);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t("tooMany") : t("notFound"));
      setBusy(false);
    }
  };
  return (
    <Card className="mx-auto max-w-md space-y-4 p-6">
      <p className="text-sm text-muted">{t("intro")}</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t("orderNumber")} htmlFor="t-num"><Input id="t-num" value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="JCK-20261202-AB12" autoCapitalize="characters" /></Field>
        <Field label={t("email")} htmlFor="t-email"><Input id="t-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {error && <Alert kind="error">{error}</Alert>}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!orderNumber || !email}>{t("submit")}</Button>
      </form>
    </Card>
  );
}
