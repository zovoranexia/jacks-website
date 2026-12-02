"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { isMosanNumber, isTPayNumber, normalizeTlPhone } from "@jackstl/shared";
import { ApiError, api, post } from "@/lib/client-api";
import { dili, formatUsd } from "@/lib/format";
import { useConfig } from "@/lib/queries";
import type { OrderView, PaymentMethodCode, PaymentView } from "@/lib/types";
import { Alert, Button, Card, Field, Input, Select, Spinner, cn } from "../ui";

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

function CopyRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const t = useTranslations("common");
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 border-b border-neutral-200 py-2.5 last:border-0">
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="flex items-center gap-2">
        <span className={cn("select-all text-sm tabular-nums", strong ? "font-extrabold" : "font-semibold")}>{value}</span>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setDone(true);
              setTimeout(() => setDone(false), 1500);
            } catch {
              /* clipboard blocked */
            }
          }}
          aria-label={`${t("copy")}: ${label}`}
          className="rounded p-1 text-neutral-500 hover:bg-surface hover:text-ink"
        >
          {done ? <Check className="h-4 w-4 text-brand-ink" /> : <Copy className="h-4 w-4" />}
        </button>
      </dd>
    </div>
  );
}

// ---------------------------------------------------------------------------------- BNCTL slip upload
function ProofUpload({ payment, orderToken, onDone }: { payment: PaymentView; orderToken?: string; onDone: () => void }) {
  const t = useTranslations("order.bank");
  const tc = useTranslations("common");
  const [file, setFile] = useState<File | null>(null);
  const [fields, setFields] = useState({ senderName: "", senderBankRef: "", amountClaimed: "", note: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const choose = (f: File | undefined) => {
    setError("");
    if (!f) return setFile(null);
    if (!TYPES.includes(f.type)) return setError(t("fileType"));
    if (f.size > MAX_BYTES) return setError(t("fileTooBig"));
    setFile(f);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError("");
    const form = new FormData();
    form.append("file", file);
    if (fields.senderName) form.append("senderName", fields.senderName);
    if (fields.senderBankRef) form.append("senderBankRef", fields.senderBankRef);
    if (/^\d{1,8}(\.\d{1,2})?$/.test(fields.amountClaimed)) form.append("amountClaimed", fields.amountClaimed);
    if (fields.note) form.append("note", fields.note);
    try {
      await api("POST", `/payments/${payment.id}/proof`, { form, orderToken });
      setFile(null);
      onDone();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.code === "DUPLICATE_SLIP" ? t("duplicate") : err.status === 400 ? t("fileType") : err.message
          : tc("somethingWrong"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4 rounded-lg border border-dashed border-neutral-400 bg-white p-4">
      <div>
        <h4 className="text-sm font-bold">{t("uploadTitle")}</h4>
        <p className="text-xs text-muted">{t("uploadHint")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} type="file" accept={TYPES.join(",")} className="sr-only" id="slip" onChange={(e) => choose(e.target.files?.[0])} />
        <Button variant="outline" onClick={() => input.current?.click()}><Upload className="h-4 w-4" aria-hidden />{t("chooseFile")}</Button>
        <span className="min-w-0 truncate text-sm text-muted">{file ? file.name : t("noFile")}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("senderName")} htmlFor="s-name"><Input id="s-name" value={fields.senderName} onChange={(e) => setFields({ ...fields, senderName: e.target.value })} maxLength={120} /></Field>
        <Field label={t("amountPaid")} htmlFor="s-amt"><Input id="s-amt" inputMode="decimal" value={fields.amountClaimed} onChange={(e) => setFields({ ...fields, amountClaimed: e.target.value.replace(/[^\d.]/g, "") })} placeholder={payment.amount} /></Field>
        <Field label={t("senderRef")} htmlFor="s-ref"><Input id="s-ref" value={fields.senderBankRef} onChange={(e) => setFields({ ...fields, senderBankRef: e.target.value })} maxLength={120} /></Field>
        <Field label={t("note")} htmlFor="s-note"><Input id="s-note" value={fields.note} onChange={(e) => setFields({ ...fields, note: e.target.value })} maxLength={500} /></Field>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      <Button type="submit" loading={busy} disabled={!file}>{busy ? t("uploading") : t("submit")}</Button>
    </form>
  );
}

function BankPanel({ payment, orderToken, onChange }: { payment: PaymentView; orderToken?: string; onChange: () => void }) {
  const t = useTranslations("order.bank");
  const i = payment.instructions;
  if (i.type !== "BANK_TRANSFER") return null;
  const lastRejected = payment.proofs?.find((p) => p.status === "REJECTED");
  return (
    <div className="space-y-5">
      <p className="text-sm">{t("intro", { amount: formatUsd(i.amount) })}</p>
      <dl className="rounded-lg bg-surface px-4">
        <CopyRow label={t("bankName")} value={i.bankName} />
        <CopyRow label={t("accountName")} value={i.accountName} />
        <CopyRow label={t("accountNumber")} value={i.accountNumber} strong />
        {i.swiftCode && <CopyRow label={t("swift")} value={i.swiftCode} />}
        <CopyRow label={t("reference")} value={i.reference} strong />
        <CopyRow label={t("amount")} value={formatUsd(i.amount)} strong />
      </dl>
      {payment.status === "AWAITING_VERIFICATION" && <Alert kind="info">{t("underReview")}</Alert>}
      {payment.status === "REJECTED" && (
        <Alert kind="error">
          {t("rejected")} {lastRejected?.reviewNote && <span className="block font-semibold">{t("rejectedNote", { note: lastRejected.reviewNote })}</span>}
        </Alert>
      )}
      {i.canUploadProof && <ProofUpload payment={payment} orderToken={orderToken} onDone={onChange} />}
    </div>
  );
}

// ---------------------------------------------------------------------------------- Mosan / T-Pay
function MobilePanel({ payment, orderToken, onChange }: { payment: PaymentView; orderToken?: string; onChange: () => void }) {
  const t = useTranslations("order.mobile");
  const [txn, setTxn] = useState("");
  const [busy, setBusy] = useState<"confirm" | "check" | null>(null);
  const [error, setError] = useState("");
  const i = payment.instructions;
  if (i.type !== "MOBILE_MONEY") return null;
  const provider = i.provider === "MOSAN" ? "Mosan" : "T-Pay";

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("confirm");
    setError("");
    try {
      await post(`/payments/${payment.id}/confirm-mock`, { transactionId: txn.trim() }, { orderToken });
      onChange();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 409 ? t("usedTxn") : t("badTxn"));
    } finally {
      setBusy(null);
    }
  };
  const check = async () => {
    setBusy("check");
    try {
      await post(`/payments/${payment.id}/refresh`, {}, { orderToken });
      onChange();
    } finally {
      setBusy(null);
    }
  };

  if (payment.status === "AWAITING_VERIFICATION") return <Alert kind="info">{t("underReview")}</Alert>;
  if (payment.status === "FAILED") return <Alert kind="error">{t("failed")} {payment.failureReason && <span className="block text-xs">{payment.failureReason}</span>}</Alert>;
  if (payment.status === "EXPIRED") return <Alert kind="warning">{t("expired")}</Alert>;
  if (payment.status !== "PENDING") return null;

  return (
    <div className="space-y-4">
      {i.mock ? (
        <div className="space-y-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-bold text-amber-900">{t("testTitle")}</p>
          <p className="text-sm text-amber-900">{t("testHint")}</p>
          {i.qrDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={i.qrDataUrl} alt="QR" width={180} height={180} className="mx-auto rounded-lg border bg-white p-2" />
          )}
          {i.canConfirmManually && (
            <form onSubmit={confirm} className="space-y-3">
              <Field label={t("txnId")} htmlFor="txn" error={error}>
                <Input id="txn" value={txn} onChange={(e) => setTxn(e.target.value)} autoComplete="off" maxLength={64} invalid={!!error} />
              </Field>
              <Button type="submit" loading={busy === "confirm"} disabled={txn.trim().length < 4}>{busy === "confirm" ? t("confirming") : t("confirm")}</Button>
            </form>
          )}
        </div>
      ) : (
        <>
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            <li>{t("step1", { provider, phone: i.phone?.slice(-4) ?? "" })}</li>
            <li>{t("step2", { amount: formatUsd(payment.amount) })}</li>
            <li>{t("step3")}</li>
          </ol>
          <p className="flex items-center gap-2 text-sm font-semibold text-brand-ink"><Spinner className="h-4 w-4" /> {t("waiting")}</p>
          <Button variant="outline" onClick={check} loading={busy === "check"}>{busy === "check" ? t("checking") : t("checkNow")}</Button>
        </>
      )}
      {payment.expiresAt && <ExpiryNote iso={payment.expiresAt} />}
    </div>
  );
}

function ExpiryNote({ iso }: { iso: string }) {
  const t = useTranslations("order");
  const locale = useLocale();
  return <p className="text-xs text-muted">{t("expiresAt", { date: dili(iso, locale) })}</p>;
}

// ---------------------------------------------------------------------------------- pay again / switch method
export function RetryPayment({ order, orderToken, onChange }: { order: OrderView; orderToken?: string; onChange: () => void }) {
  const t = useTranslations("order.retry");
  const tp = useTranslations("checkout.payment");
  const tm = useTranslations("order.mobile");
  const { data: config } = useConfig();
  const methods = (config?.paymentMethods ?? []).filter((m) => m.enabled);
  const [method, setMethod] = useState<PaymentMethodCode | "">("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const pm = methods.find((m) => m.method === method);

  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pm) return;
    setError("");
    if (pm.requiresPhone) {
      const n = normalizeTlPhone(phone);
      if (!n || !(method === "MOSAN" ? isMosanNumber(n) : isTPayNumber(n))) return setError(tp("walletHint", { prefixes: pm.phonePrefixes.join(" / ") }));
    }
    setBusy(true);
    try {
      await post(`/orders/${order.orderNumber}/payments`, { method, phone: pm.requiresPhone ? phone : undefined }, { orderToken });
      await qc.invalidateQueries({ queryKey: ["order", order.orderNumber] });
      onChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tm("failed"));
    } finally {
      setBusy(false);
    }
  };
  const label = (m: PaymentMethodCode) => (m === "BANK_TRANSFER_BNCTL" ? tp("bank") : m === "MOSAN" ? tp("mosan") : tp("tpay"));

  return (
    <form onSubmit={go} className="space-y-3">
      <h4 className="text-sm font-bold">{t("title")}</h4>
      <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethodCode)} aria-label={t("title")}>
        <option value="" disabled>—</option>
        {methods.map((m) => <option key={m.method} value={m.method}>{label(m.method)}</option>)}
      </Select>
      {pm?.requiresPhone && (
        <Field label={tp("walletNumber")} htmlFor="r-wallet" hint={tp("walletHint", { prefixes: pm.phonePrefixes.join(" / ") })}>
          <Input id="r-wallet" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
      )}
      {error && <Alert kind="error">{error}</Alert>}
      <Button type="submit" loading={busy} disabled={!pm}>{t("start")}</Button>
    </form>
  );
}

// ---------------------------------------------------------------------------------- container
export function PaymentPanel({ order, payment, orderToken, onChange }: { order: OrderView; payment: PaymentView | null; orderToken?: string; onChange: () => void }) {
  const t = useTranslations("order");
  const [switching, setSwitching] = useState(false);
  const underReview = payment?.status === "AWAITING_VERIFICATION";
  if (order.status === "CANCELLED" || (!order.canPay && !underReview)) return null;
  if (payment?.status === "PAID") return null;

  const dead = !payment || ["FAILED", "EXPIRED", "CANCELLED"].includes(payment.status);
  return (
    <Card className="space-y-5 border-ink">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-bold uppercase">{payment?.instructions.type === "BANK_TRANSFER" ? t("bank.title") : t("payNow")}</h2>
        {payment && order.expiresAt && payment.instructions.type === "BANK_TRANSFER" && <ExpiryNote iso={order.expiresAt} />}
      </div>

      {payment?.instructions.type === "BANK_TRANSFER" && <BankPanel payment={payment} orderToken={orderToken} onChange={onChange} />}
      {payment?.instructions.type === "MOBILE_MONEY" && <MobilePanel payment={payment} orderToken={orderToken} onChange={onChange} />}

      {order.canPay && (dead || payment?.status === "REJECTED") && <RetryPayment order={order} orderToken={orderToken} onChange={onChange} />}
      {order.canPay && !dead && payment?.status !== "REJECTED" && (
        <div className="border-t pt-4">
          {switching ? <RetryPayment order={order} orderToken={orderToken} onChange={() => { setSwitching(false); onChange(); }} /> : (
            <button type="button" onClick={() => setSwitching(true)} className="text-sm font-semibold text-brand-ink underline underline-offset-2">{t("retry.title")}</button>
          )}
        </div>
      )}
    </Card>
  );
}
