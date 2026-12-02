"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Smartphone, Store, Tag, Truck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { isMosanNumber, isTPayNumber, normalizeTlPhone } from "@jackstl/shared";
import { Link, useRouter } from "@/i18n/navigation";
import { ApiError, post } from "@/lib/client-api";
import { formatUsd } from "@/lib/format";
import { useAddresses, useCart, useConfig, useRewards } from "@/lib/queries";
import { useAuthStore, useOrderTokens, useToasts } from "@/lib/stores";
import type { OrderResponse, PaymentMethodCode, Quote } from "@/lib/types";
import { SafeImg } from "../safe-img";
import { Alert, Badge, Button, Card, Field, Input, Select, Skeleton, Textarea, buttonClass, cn } from "../ui";

type Fulfillment = "PICKUP" | "DELIVERY";

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <Card className="space-y-4">
      <h2 className="flex items-center gap-3 font-display text-base font-bold uppercase tracking-tight">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink text-xs text-white">{n}</span>
        {title}
      </h2>
      {children}
    </Card>
  );
}

function Choice({ checked, onSelect, icon, title, desc, right }: { checked: boolean; onSelect: () => void; icon: ReactNode; title: string; desc?: string; right?: ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors", checked ? "border-ink bg-brand-soft/60 ring-1 ring-ink" : "border-neutral-300 hover:border-neutral-500")}>
      <input type="radio" checked={checked} onChange={onSelect} className="mt-1 h-4 w-4 accent-[#111]" />
      <span className="mt-0.5 text-ink/70" aria-hidden>{icon}</span>
      <span className="flex-1">
        <span className="block text-sm font-bold">{title}</span>
        {desc && <span className="block text-xs text-muted">{desc}</span>}
      </span>
      {right}
    </label>
  );
}

const ICONS: Record<PaymentMethodCode, ReactNode> = { BANK_TRANSFER_BNCTL: <Banknote className="h-5 w-5" />, MOSAN: <Smartphone className="h-5 w-5" />, TPAY: <Smartphone className="h-5 w-5" /> };

export function CheckoutForm() {
  const t = useTranslations("checkout");
  const tc = useTranslations("cart");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToasts((s) => s.push);
  const remember = useOrderTokens((s) => s.remember);
  const user = useAuthStore((s) => s.user);
  const authStatus = useAuthStore((s) => s.status);
  const { data: cart, isLoading: cartLoading } = useCart();
  const { data: config } = useConfig();
  const { data: rewards } = useRewards();
  const { data: addresses } = useAddresses();

  // ---- form state
  const [contact, setContact] = useState({ name: "", email: "", phone: "" });
  const [method, setMethod] = useState<Fulfillment>("PICKUP");
  const [deliv, setDeliv] = useState({ savedId: "", municipalityId: "", addressLine: "", landmark: "", recipientName: "", recipientPhone: "" });
  const [payMethod, setPayMethod] = useState<PaymentMethodCode | null>(null);
  const [wallet, setWallet] = useState("");
  const [promoInput, setPromoInput] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [promoError, setPromoError] = useState("");
  const [pointsInput, setPointsInput] = useState("");
  const [points, setPoints] = useState(0);
  const [pointsError, setPointsError] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const idem = useRef<string | null>(null);

  // prefill from the account (once)
  const prefilled = useRef(false);
  useEffect(() => {
    if (user && !prefilled.current) {
      prefilled.current = true;
      setContact({ name: `${user.firstName} ${user.lastName}`, email: user.email, phone: user.phone ?? "" });
    }
  }, [user]);
  const methods = useMemo(() => (config?.paymentMethods ?? []).filter((m) => m.enabled), [config]);
  useEffect(() => {
    if (!payMethod && methods.length) setPayMethod(methods[0]!.method);
  }, [methods, payMethod]);
  useEffect(() => {
    const def = addresses?.find((a) => a.isDefault);
    if (def && !deliv.savedId && !deliv.addressLine) setDeliv((d) => ({ ...d, savedId: def.id }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addresses]);

  const saved = addresses?.find((a) => a.id === deliv.savedId);
  const municipalityId = method === "DELIVERY" ? (saved?.municipalityId ?? deliv.municipalityId) : "";
  const municipality = config?.municipalities.find((m) => m.id === municipalityId);

  // ---- live, server-side pricing (the API is the single source of truth for totals)
  const lineKey = cart?.lines.map((l) => `${l.variantId}:${l.quantity}`).join(",") ?? "";
  const quoteBody = { fulfillment: method === "PICKUP" ? { method } : municipalityId ? { method, municipalityId } : undefined, discountCode: promoCode || undefined, redeemPoints: points || undefined };
  const quote = useQuery({
    queryKey: ["quote", lineKey, method, municipalityId, promoCode, points, user?.id ?? "guest"],
    queryFn: () => post<Quote>("/checkout/quote", quoteBody),
    enabled: !!cart && cart.lines.length > 0 && authStatus !== "loading",
    staleTime: 5_000,
    retry: false,
  });
  const q = quote.data ?? cart;

  const probe = (body: object) => post<Quote>("/checkout/quote", { ...quoteBody, ...body });
  const applyPromo = async () => {
    setPromoError("");
    const code = promoInput.trim();
    if (!code) return;
    try {
      await probe({ discountCode: code });
      setPromoCode(code.toUpperCase());
    } catch (e) {
      setPromoError(e instanceof ApiError && e.code === "INVALID_DISCOUNT_CODE" ? e.message : t("errors.INVALID_DISCOUNT_CODE"));
    }
  };
  const applyPoints = async (value: number) => {
    setPointsError("");
    if (!value) return setPoints(0);
    try {
      const res = await probe({ redeemPoints: value });
      setPoints(res.rewards.pointsRedeemed);
      setPointsInput(String(res.rewards.pointsRedeemed));
    } catch (e) {
      const k = e instanceof ApiError ? e.code : "generic";
      setPointsError(t.has(`errors.${k}` as never) ? t(`errors.${k}` as never) : (e as Error).message);
    }
  };

  const grandTotal = Number(q?.grandTotal ?? 0);
  const needsPayment = grandTotal > 0;
  const issues = (q?.issues.length ?? 0) > 0 || (cart?.issues.length ?? 0) > 0;
  const pm = methods.find((m) => m.method === payMethod);

  // ---- submit
  const validate = () => {
    const e: Record<string, string> = {};
    if (contact.name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(contact.email) || contact.phone.replace(/\D/g, "").length < 7) e.contact = t("errors.contact");
    if (method === "DELIVERY") {
      if (!municipalityId) e.municipality = t("errors.municipality");
      else if (municipality && !municipality.delivery.available) e.municipality = t("delivery.unavailable");
      if (!saved && !deliv.addressLine.trim()) e.address = t("errors.address");
    }
    if (needsPayment && pm?.requiresPhone) {
      const n = normalizeTlPhone(wallet);
      const okPrefix = n && (payMethod === "MOSAN" ? isMosanNumber(n) : isTPayNumber(n));
      if (!okPrefix) e.wallet = t("errors.wallet");
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError("");
    if (!validate() || submitting) return;
    setSubmitting(true);
    idem.current ??= crypto.randomUUID();
    try {
      const res = await post<OrderResponse>(
        "/checkout",
        {
          contact: { name: contact.name.trim(), email: contact.email.trim(), phone: contact.phone.trim() },
          fulfillment:
            method === "PICKUP"
              ? { method }
              : saved
                ? { method, addressId: saved.id }
                : { method, municipalityId, addressLine: deliv.addressLine.trim(), landmark: deliv.landmark.trim() || undefined, recipientName: deliv.recipientName.trim() || undefined, phone: deliv.recipientPhone.trim() || undefined },
          payment: { method: payMethod ?? "BANK_TRANSFER_BNCTL", phone: pm?.requiresPhone ? wallet : undefined },
          discountCode: promoCode || undefined,
          redeemPoints: points || undefined,
          customerNote: note.trim() || undefined,
        },
        { idempotencyKey: idem.current },
      );
      if (res.orderToken) remember(res.order.orderNumber, res.orderToken);
      await qc.invalidateQueries({ queryKey: ["cart"] });
      qc.invalidateQueries({ queryKey: ["rewards"] });
      router.replace(`/order/${res.order.orderNumber}?placed=1`);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "generic";
      if (code === "OUT_OF_STOCK" || code === "CART_ISSUES" || code === "VARIANT_UNAVAILABLE") qc.invalidateQueries({ queryKey: ["cart"] });
      setFormError(t.has(`errors.${code}` as never) ? t(`errors.${code}` as never) : t("errors.generic"));
      toast("error", t("errors.generic"));
      setSubmitting(false);
    }
  };

  if (cartLoading || authStatus === "loading") return <div className="grid gap-8 lg:grid-cols-[1fr_380px]"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>;
  if (!cart || cart.lines.length === 0)
    return (
      <Card className="py-14 text-center">
        <p className="font-semibold">{t("emptyCart")}</p>
        <Link href="/shop" className={buttonClass("primary", "md", "mt-4")}>{tc("continueShopping")}</Link>
      </Card>
    );

  return (
    <form onSubmit={submit} noValidate className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-6">
        {/* 1 · contact */}
        <Section n={1} title={t("contact.title")}>
          {user ? <p className="text-sm text-muted">{t("contact.signedInAs", { email: user.email })}</p> : (
            <p className="text-sm text-muted">{t("contact.guestNote")} <Link href="/login?next=/checkout" className="font-bold text-brand-ink underline">{t("contact.haveAccount")} {t("contact.signIn")}</Link></p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("contact.name")} htmlFor="c-name" className="sm:col-span-2"><Input id="c-name" autoComplete="name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} invalid={!!errors.contact} /></Field>
            <Field label={t("contact.email")} htmlFor="c-email"><Input id="c-email" type="email" autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} invalid={!!errors.contact} /></Field>
            <Field label={t("contact.phone")} htmlFor="c-phone" hint={t("contact.phoneHint")}><Input id="c-phone" type="tel" autoComplete="tel" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} invalid={!!errors.contact} /></Field>
          </div>
          {errors.contact && <p role="alert" className="text-xs font-medium text-red-700">{errors.contact}</p>}
        </Section>

        {/* 2 · delivery */}
        <Section n={2} title={t("delivery.title")}>
          <div className="space-y-3">
            <Choice checked={method === "PICKUP"} onSelect={() => setMethod("PICKUP")} icon={<Store className="h-5 w-5" />} title={t("delivery.pickup")} desc={t("delivery.pickupDesc")} right={<Badge tone="green">{tCommon("free")}</Badge>} />
            <Choice checked={method === "DELIVERY"} onSelect={() => setMethod("DELIVERY")} icon={<Truck className="h-5 w-5" />} title={t("delivery.delivery")} desc={t("delivery.deliveryDesc")} />
          </div>

          {method === "PICKUP" && <Alert kind="info">{t("delivery.pickupInfo")}</Alert>}

          {method === "DELIVERY" && (
            <div className="space-y-4">
              {addresses && addresses.length > 0 && (
                <Field label={t("delivery.savedAddresses")} htmlFor="d-saved">
                  <Select id="d-saved" value={deliv.savedId} onChange={(e) => setDeliv({ ...deliv, savedId: e.target.value })}>
                    <option value="">{t("delivery.newAddress")}</option>
                    {addresses.map((a) => <option key={a.id} value={a.id}>{(a.label ? `${a.label} — ` : "") + `${a.addressLine}, ${a.municipality.name}`}</option>)}
                  </Select>
                </Field>
              )}
              {!saved && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("delivery.municipality")} htmlFor="d-muni" error={errors.municipality} className="sm:col-span-2">
                    <Select id="d-muni" value={deliv.municipalityId} onChange={(e) => setDeliv({ ...deliv, municipalityId: e.target.value })}>
                      <option value="">{t("delivery.selectMunicipality")}</option>
                      {config?.municipalities.map((m) => (
                        <option key={m.id} value={m.id} disabled={!m.delivery.available}>{m.name}{m.delivery.available ? ` — ${formatUsd(m.delivery.fee!)}` : ""}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label={t("delivery.address")} htmlFor="d-addr" error={errors.address} className="sm:col-span-2"><Input id="d-addr" autoComplete="street-address" value={deliv.addressLine} onChange={(e) => setDeliv({ ...deliv, addressLine: e.target.value })} invalid={!!errors.address} /></Field>
                  <Field label={t("delivery.landmark")} htmlFor="d-land" className="sm:col-span-2"><Input id="d-land" value={deliv.landmark} onChange={(e) => setDeliv({ ...deliv, landmark: e.target.value })} /></Field>
                  <Field label={t("delivery.recipientName")} htmlFor="d-rname" optional={tCommon("optional")}><Input id="d-rname" value={deliv.recipientName} onChange={(e) => setDeliv({ ...deliv, recipientName: e.target.value })} placeholder={contact.name} /></Field>
                  <Field label={t("delivery.recipientPhone")} htmlFor="d-rphone" optional={tCommon("optional")}><Input id="d-rphone" type="tel" value={deliv.recipientPhone} onChange={(e) => setDeliv({ ...deliv, recipientPhone: e.target.value })} placeholder={contact.phone} /></Field>
                </div>
              )}
              {municipality?.delivery.available && (
                <p className="text-sm text-muted">
                  {t("delivery.fee", { fee: q?.shipping.free ? tCommon("free") : formatUsd(municipality.delivery.fee!) })}
                  {municipality.delivery.estimatedDaysMin !== null && ` · ${t("delivery.estimate", { min: municipality.delivery.estimatedDaysMin!, max: municipality.delivery.estimatedDaysMax! })}`}
                  {municipality.delivery.freeShippingThreshold && ` · ${t("delivery.freeOver", { amount: formatUsd(municipality.delivery.freeShippingThreshold) })}`}
                </p>
              )}
            </div>
          )}
        </Section>

        {/* 3 · payment */}
        {needsPayment && (
          <Section n={3} title={t("payment.title")}>
            {methods.length === 0 && config && <Alert kind="warning">{t("payment.noMethods")}</Alert>}
            <div className="space-y-3">
              {methods.map((m) => (
                <Choice key={m.method} checked={payMethod === m.method} onSelect={() => setPayMethod(m.method)} icon={ICONS[m.method]}
                  title={m.method === "BANK_TRANSFER_BNCTL" ? t("payment.bank") : m.method === "MOSAN" ? t("payment.mosan") : t("payment.tpay")}
                  desc={m.method === "BANK_TRANSFER_BNCTL" ? t("payment.bankDesc") : m.method === "MOSAN" ? t("payment.mosanDesc") : t("payment.tpayDesc")}
                  right={m.mock ? <Badge tone="amber">TEST</Badge> : undefined} />
              ))}
            </div>
            {pm?.requiresPhone && (
              <Field label={t("payment.walletNumber")} htmlFor="p-wallet" hint={t("payment.walletHint", { prefixes: pm.phonePrefixes.join(" / ") })} error={errors.wallet}>
                <Input id="p-wallet" type="tel" inputMode="tel" autoComplete="tel" value={wallet} onChange={(e) => setWallet(e.target.value)} invalid={!!errors.wallet} placeholder={`+670 ${pm.phonePrefixes[0]}12 3456`} />
              </Field>
            )}
            {pm?.mock && <Alert kind="warning">{t("payment.testMode")}</Alert>}
          </Section>
        )}

        {/* 4 · promo + points */}
        <Section n={needsPayment ? 4 : 3} title={t("promo.label")}>
          {promoCode ? (
            <div className="flex items-center justify-between rounded-md bg-brand-soft px-4 py-3 text-sm font-semibold">
              <span className="flex items-center gap-2"><Tag className="h-4 w-4" aria-hidden /> {t("promo.applied", { code: promoCode })}</span>
              <button type="button" className="text-xs font-bold underline" onClick={() => { setPromoCode(""); setPromoInput(""); }}>{t("promo.remove")}</button>
            </div>
          ) : (
            <Field label={t("promo.label")} htmlFor="promo" error={promoError}>
              <div className="flex gap-2">
                <Input id="promo" value={promoInput} onChange={(e) => setPromoInput(e.target.value.toUpperCase())} placeholder={t("promo.placeholder")} maxLength={40} invalid={!!promoError} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyPromo(); } }} />
                <Button variant="dark" onClick={applyPromo} disabled={!promoInput.trim()}>{t("promo.apply")}</Button>
              </div>
            </Field>
          )}

          <div className="border-t pt-4">
            <h3 className="mb-2 text-sm font-bold">{t("rewards.title")}</h3>
            {!user ? (
              <p className="text-sm text-muted"><Link href="/login?next=/checkout" className="font-semibold text-brand-ink underline">{t("rewards.signInPrompt")}</Link></p>
            ) : rewards && config ? (
              <div className="space-y-3">
                <p className="text-sm">{t("rewards.balance", { points: rewards.pointsBalance.toLocaleString("en-US"), value: formatUsd(rewards.redeemableValueUsd) })}</p>
                {rewards.pointsBalance >= rewards.rules.minRedeemPoints ? (
                  <Field label={t("rewards.use")} htmlFor="pts" hint={t("rewards.min", { points: rewards.rules.minRedeemPoints })} error={pointsError}>
                    <div className="flex gap-2">
                      <Input id="pts" inputMode="numeric" value={pointsInput} onChange={(e) => setPointsInput(e.target.value.replace(/\D/g, ""))} placeholder="0" invalid={!!pointsError} />
                      <Button variant="dark" onClick={() => applyPoints(Number(pointsInput) || 0)}>{t("promo.apply")}</Button>
                      <Button variant="outline" onClick={() => applyPoints(rewards.pointsBalance)}>{t("rewards.useMax")}</Button>
                    </div>
                  </Field>
                ) : <p className="text-xs text-muted">{t("rewards.min", { points: rewards.rules.minRedeemPoints })}</p>}
                {points > 0 && <p className="text-sm font-semibold text-brand-ink">{t("rewards.applied", { points })} <button type="button" className="ml-2 text-xs underline" onClick={() => { setPoints(0); setPointsInput(""); }}>{t("promo.remove")}</button></p>}
              </div>
            ) : <Skeleton className="h-10" />}
          </div>
        </Section>

        <Card className="space-y-2">
          <Field label={t("notes")} htmlFor="note"><Textarea id="note" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </Card>
      </div>

      {/* summary */}
      <aside className="lg:sticky lg:top-28 lg:self-start">
        <Card className="space-y-4">
          <h2 className="font-display text-base font-bold uppercase">{t("summary.title")}</h2>
          <ul className="max-h-64 space-y-3 overflow-y-auto pr-1">
            {cart.lines.map((l) => (
              <li key={l.variantId} className="flex gap-3">
                <div className="relative"><SafeImg src={l.imageUrl} alt="" className="h-16 w-14 rounded-md bg-surface object-cover" /><span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-[10px] font-bold text-white">{l.quantity}</span></div>
                <div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-semibold">{l.title}</p>{l.variantLabel && <p className="text-xs text-muted">{l.variantLabel}</p>}{l.issue && <p className="text-xs font-semibold text-red-700">{tc(`issue.${l.issue}`, { count: l.available })}</p>}</div>
                <span className="text-sm font-semibold tabular-nums">{formatUsd(l.lineTotal)}</span>
              </li>
            ))}
          </ul>

          <dl className="space-y-2 border-t pt-4 text-sm">
            <Row label={t("summary.subtotal")} value={formatUsd(q?.subtotal ?? "0")} />
            {q?.discount && <Row label={`${t("summary.discount")} (${q.discount.code})`} value={`−${formatUsd(q.discount.amount)}`} good />}
            {q && q.rewards.pointsRedeemed > 0 && <Row label={t("summary.rewards")} value={`−${formatUsd(q.rewards.discount)}`} good />}
            <Row label={t("summary.shipping")} value={method === "DELIVERY" && !municipalityId ? "—" : q && Number(q.shipping.fee) === 0 ? tCommon("free") : formatUsd(q?.shipping.fee ?? "0")} />
            <div className="flex items-baseline justify-between border-t pt-3 text-base">
              <dt className="font-bold uppercase tracking-wide">{t("summary.total")}</dt>
              <dd className="text-xl font-extrabold tabular-nums">{quote.isFetching && !quote.data ? "…" : formatUsd(q?.grandTotal ?? "0")}</dd>
            </div>
          </dl>
          <p className="text-[11px] text-muted">{t("summary.currency")}</p>
          {q && q.pointsToEarn > 0 && <p className="rounded-md bg-brand-soft px-3 py-2 text-xs font-semibold text-brand-ink">{t("summary.earn", { points: q.pointsToEarn })}</p>}

          {issues && <Alert kind="error">{tc("fixIssues")} <Link href="/cart" className="font-bold underline">{tc("viewCart")}</Link></Alert>}
          {quote.isError && !issues && <Alert kind="error">{(quote.error as Error).message}</Alert>}
          {formError && <Alert kind="error">{formError}</Alert>}

          <Button type="submit" size="lg" className="w-full" loading={submitting} disabled={issues || quote.isError}>{submitting ? t("placing") : t("placeOrder")}</Button>
          <TermsNote />
        </Card>
      </aside>
    </form>
  );
}

/** "By placing your order you agree to our {terms}." with {terms} turned into a link, whatever the word order of the language. */
function TermsNote() {
  const t = useTranslations("checkout");
  const MARK = "";
  const [before = "", after = ""] = t("terms", { terms: MARK }).split(MARK);
  return (
    <p className="text-center text-xs text-muted">
      {before}
      <Link href="/page/terms" className="underline">{t("termsLink")}</Link>
      {after}
    </p>
  );
}

function Row({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className={cn("font-semibold tabular-nums", good && "text-brand-ink")}>{value}</dd>
    </div>
  );
}
