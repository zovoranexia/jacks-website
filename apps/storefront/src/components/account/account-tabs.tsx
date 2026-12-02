"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Link } from "@/i18n/navigation";
import { ApiError, del, patch, post } from "@/lib/client-api";
import { dili, formatUsd } from "@/lib/format";
import { useAddresses, useConfig, useMyOrders, useRewards, useRewardsHistory } from "@/lib/queries";
import { useAuthStore, useToasts } from "@/lib/stores";
import type { Address, OrderStatus } from "@/lib/types";
import { RewardsCard } from "../home/rewards-promo";
import { Alert, Badge, Button, Card, Field, Input, Select, Skeleton, buttonClass, cn } from "../ui";

const TONE: Record<OrderStatus, "amber" | "green" | "blue" | "red" | "dark"> = { PENDING: "amber", PAID: "green", PACKING: "blue", READY_FOR_PICKUP: "green", SHIPPED: "blue", DELIVERED: "dark", CANCELLED: "red" };

// ------------------------------------------------------------------ orders
export function OrdersList({ page, onPage, pageSize = 10 }: { page: number; onPage?: (p: number) => void; pageSize?: number }) {
  const t = useTranslations("account");
  const to = useTranslations("order");
  const locale = useLocale();
  const { data, isLoading } = useMyOrders(page, pageSize);
  if (isLoading) return <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
  if (!data || data.items.length === 0)
    return (
      <Card className="py-12 text-center">
        <p className="text-sm text-muted">{t("noOrders")}</p>
        <Link href="/shop" className={buttonClass("primary", "md", "mt-4")}>{t("startShopping")}</Link>
      </Card>
    );
  return (
    <div className="space-y-3">
      {data.items.map((o) => (
        <Card key={o.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div>
            <p className="font-display font-bold tracking-wide">{o.orderNumber}</p>
            <p className="text-xs text-muted">{t("placed")} {dili(o.placedAt, locale)}</p>
            <p className="mt-1 text-xs text-muted">{o.items.reduce((s, i) => s + i.quantity, 0)} × · {o.items[0]?.title}{o.items.length > 1 ? ` +${o.items.length - 1}` : ""}</p>
          </div>
          <div className="flex items-center gap-4">
            <Badge tone={TONE[o.status]}>{to(`status.${o.status}`)}</Badge>
            <span className="text-sm font-bold tabular-nums">{formatUsd(o.totals.grandTotal)}</span>
            <Link href={`/order/${o.orderNumber}`} className={buttonClass("outline", "sm")}>{t("viewOrder")}</Link>
          </div>
        </Card>
      ))}
      {onPage && data.meta.totalPages > 1 && (
        <div className="flex justify-center gap-2 pt-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</Button>
          <span className="flex items-center text-sm text-muted">{page} / {data.meta.totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= data.meta.totalPages} onClick={() => onPage(page + 1)}>›</Button>
        </div>
      )}
    </div>
  );
}

export function OrdersTab() {
  const [page, setPage] = useState(1);
  return <OrdersList page={page} onPage={setPage} />;
}

// ------------------------------------------------------------------ rewards
export function RewardsSnapshot({ withHistory }: { withHistory?: boolean }) {
  const t = useTranslations("rewards");
  const locale = useLocale();
  const user = useAuthStore((s) => s.user);
  const { data, isLoading } = useRewards();
  const [page, setPage] = useState(1);
  const history = useRewardsHistory(page);
  if (isLoading || !data) return <Skeleton className="h-56" />;
  const pct = data.nextTier ? Math.min(100, Math.round((data.lifetimePoints / data.nextTier.minLifetimePoints) * 100)) : 100;
  return (
    <div className="space-y-6">
      <div className="grid items-center gap-8 md:grid-cols-[320px_1fr]">
        <RewardsCard number={data.memberNumber} name={user ? `${user.firstName} ${user.lastName}` : undefined} />
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Card className="p-4"><dt className="text-xs uppercase tracking-wide text-muted">{t("balance")}</dt><dd className="mt-1 text-2xl font-extrabold tabular-nums">{data.pointsBalance.toLocaleString("en-US")}</dd><dd className="text-xs font-semibold text-brand-ink">{t("worth", { value: formatUsd(data.redeemableValueUsd) })}</dd></Card>
            <Card className="p-4"><dt className="text-xs uppercase tracking-wide text-muted">{t("lifetime")}</dt><dd className="mt-1 text-2xl font-extrabold tabular-nums">{data.lifetimePoints.toLocaleString("en-US")}</dd></Card>
            <Card className="p-4"><dt className="text-xs uppercase tracking-wide text-muted">{t("tier")}</dt><dd className="mt-1 text-2xl font-extrabold">{data.tier?.name ?? "—"}</dd><dd className="text-xs text-muted">{data.tier && t("tierMultiplier", { multiplier: data.tier.earnMultiplier })}</dd></Card>
          </dl>
          {data.nextTier && (
            <div>
              <p className="mb-1.5 text-sm font-semibold">{t("nextTier", { points: data.nextTier.pointsToGo.toLocaleString("en-US"), tier: data.nextTier.name })}</p>
              <div className="h-2.5 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
            </div>
          )}
        </div>
      </div>

      {withHistory && (
        <Card>
          <h2 className="section-title mb-4">{t("history")}</h2>
          {history.isLoading ? <Skeleton className="h-24" /> : !history.data || history.data.items.length === 0 ? <p className="text-sm text-muted">{t("noHistory")}</p> : (
            <>
              <ul className="divide-y">
                {history.data.items.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="text-sm"><p className="font-semibold">{t(`type.${h.type}`)}{h.orderNumber && <span className="font-normal text-muted"> · {t("orderRef", { number: h.orderNumber })}</span>}</p><p className="text-xs text-muted">{dili(h.createdAt, locale)}</p></div>
                    <span className={cn("text-sm font-bold tabular-nums", h.points >= 0 ? "text-brand-ink" : "text-red-700")}>{h.points > 0 ? "+" : ""}{h.points.toLocaleString("en-US")}</span>
                  </li>
                ))}
              </ul>
              {history.data.meta.totalPages > 1 && (
                <div className="flex justify-center gap-2 pt-4"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</Button><span className="flex items-center text-sm text-muted">{page} / {history.data.meta.totalPages}</span><Button variant="outline" size="sm" disabled={page >= history.data.meta.totalPages} onClick={() => setPage(page + 1)}>›</Button></div>
              )}
            </>
          )}
        </Card>
      )}
    </div>
  );
}

export function OverviewTab() {
  const t = useTranslations("account");
  return (
    <div className="space-y-10">
      <RewardsSnapshot />
      <section>
        <div className="mb-4 flex items-baseline justify-between"><h2 className="section-title">{t("recentOrders")}</h2><Link href="/account/orders" className="text-sm font-semibold text-brand-ink hover:underline">{t("tabs.orders")} →</Link></div>
        <OrdersList page={1} pageSize={3} />
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ addresses
function AddressForm({ initial, onDone }: { initial?: Address; onDone: () => void }) {
  const t = useTranslations("account.address");
  const tc = useTranslations("checkout.delivery");
  const tCommon = useTranslations("common");
  const { data: config } = useConfig();
  const qc = useQueryClient();
  const toast = useToasts((s) => s.push);
  const [f, setF] = useState({ label: initial?.label ?? "", recipientName: initial?.recipientName ?? "", phone: initial?.phone ?? "", municipalityId: initial?.municipalityId ?? "", addressLine: initial?.addressLine ?? "", landmark: initial?.landmark ?? "", isDefault: initial?.isDefault ?? false });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, label: f.label || undefined, landmark: f.landmark || undefined };
      return initial ? patch(`/users/me/addresses/${initial.id}`, body) : post("/users/me/addresses", body);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["addresses"] });
      toast("success", t("saved"));
      onDone();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : tCommon("somethingWrong")),
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const ok = f.recipientName && f.phone.length >= 6 && f.municipalityId && f.addressLine.length >= 3;
  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("label")} htmlFor="a-label" optional={tCommon("optional")}><Input id="a-label" value={f.label} onChange={set("label")} maxLength={40} /></Field>
      <Field label={tc("recipientName")} htmlFor="a-name"><Input id="a-name" value={f.recipientName} onChange={set("recipientName")} /></Field>
      <Field label={tc("recipientPhone")} htmlFor="a-phone"><Input id="a-phone" type="tel" value={f.phone} onChange={set("phone")} /></Field>
      <Field label={tc("municipality")} htmlFor="a-muni">
        <Select id="a-muni" value={f.municipalityId} onChange={set("municipalityId")}><option value="">{tc("selectMunicipality")}</option>{config?.municipalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
      </Field>
      <Field label={tc("address")} htmlFor="a-line" className="sm:col-span-2"><Input id="a-line" value={f.addressLine} onChange={set("addressLine")} /></Field>
      <Field label={tc("landmark")} htmlFor="a-land" className="sm:col-span-2"><Input id="a-land" value={f.landmark} onChange={set("landmark")} /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} className="h-4 w-4 accent-[#4E7A00]" />{t("default")}</label>
      {error && <Alert kind="error" className="sm:col-span-2">{error}</Alert>}
      <div className="flex gap-2 sm:col-span-2"><Button type="submit" loading={save.isPending} disabled={!ok}>{tCommon("save")}</Button><Button variant="ghost" onClick={onDone}>{tCommon("cancel")}</Button></div>
    </form>
  );
}

export function AddressesTab() {
  const t = useTranslations("account.address");
  const tCommon = useTranslations("common");
  const { data, isLoading } = useAddresses();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Address | "new" | null>(null);
  const remove = useMutation({ mutationFn: (id: string) => del(`/users/me/addresses/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["addresses"] }) });
  const makeDefault = useMutation({
    mutationFn: (a: Address) => patch(`/users/me/addresses/${a.id}`, { label: a.label ?? undefined, recipientName: a.recipientName, phone: a.phone, municipalityId: a.municipalityId, addressLine: a.addressLine, landmark: a.landmark ?? undefined, isDefault: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["addresses"] }),
  });
  if (isLoading) return <Skeleton className="h-40" />;
  return (
    <div className="space-y-4">
      {editing ? (
        <Card><h2 className="section-title mb-4">{editing === "new" ? t("add") : t("edit")}</h2><AddressForm initial={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} /></Card>
      ) : (
        <Button onClick={() => setEditing("new")}>{t("add")}</Button>
      )}
      {!data?.length && !editing && <p className="text-sm text-muted">{t("none")}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {data?.map((a) => (
          <Card key={a.id} className="space-y-2">
            <div className="flex items-center gap-2"><p className="font-bold">{a.label || a.recipientName}</p>{a.isDefault && <Badge tone="green">{t("default")}</Badge>}</div>
            <address className="text-sm not-italic text-muted">{a.recipientName}<br />{a.addressLine}{a.landmark && <><br />{a.landmark}</>}<br />{a.municipality.name} · {a.phone}</address>
            <div className="flex flex-wrap gap-3 pt-1 text-sm font-semibold">
              <button className="underline" onClick={() => setEditing(a)}>{tCommon("edit")}</button>
              {!a.isDefault && <button className="underline" onClick={() => makeDefault.mutate(a)}>{t("setDefault")}</button>}
              <button className="text-red-700 underline" onClick={() => confirm(t("confirmDelete")) && remove.mutate(a.id)}>{tCommon("delete")}</button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ profile
export function ProfileTab() {
  const t = useTranslations("account.profileForm");
  const ta = useTranslations("auth");
  const tCommon = useTranslations("common");
  const user = useAuthStore((s) => s.user)!;
  const { data: config } = useConfig();
  const toast = useToasts((s) => s.push);
  const [f, setF] = useState({ firstName: user.firstName, lastName: user.lastName, phone: user.phone ?? "", preferredLocale: user.preferredLocale });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [err, setErr] = useState({ profile: "", pw: "" });
  const [busy, setBusy] = useState<"profile" | "pw" | null>(null);
  const weak = pw.newPassword.length > 0 && !(pw.newPassword.length >= 8 && /[A-Za-z]/.test(pw.newPassword) && /\d/.test(pw.newPassword));

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("profile");
    setErr({ ...err, profile: "" });
    try {
      const updated = await patch<typeof user>("/users/me", { firstName: f.firstName, lastName: f.lastName, phone: f.phone || undefined, preferredLocale: f.preferredLocale });
      const s = useAuthStore.getState();
      if (s.accessToken) s.setSession({ ...user, ...updated }, s.accessToken);
      toast("success", t("saved"));
    } catch (e2) {
      setErr({ ...err, profile: e2 instanceof ApiError ? e2.message : tCommon("somethingWrong") });
    } finally {
      setBusy(null);
    }
  };
  const changePw = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("pw");
    setErr({ ...err, pw: "" });
    try {
      await post("/auth/change-password", pw);
      setPw({ currentPassword: "", newPassword: "" });
      toast("success", t("changed"));
    } catch (e2) {
      setErr({ ...err, pw: e2 instanceof ApiError ? e2.message : tCommon("somethingWrong") });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="space-y-4">
        <h2 className="section-title">{t("details")}</h2>
        <form onSubmit={saveProfile} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={ta("firstName")} htmlFor="p-fn"><Input id="p-fn" value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} /></Field>
            <Field label={ta("lastName")} htmlFor="p-ln"><Input id="p-ln" value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} /></Field>
          </div>
          <Field label={ta("email")} htmlFor="p-em"><Input id="p-em" value={user.email} disabled /></Field>
          <Field label={ta("phone")} htmlFor="p-ph"><Input id="p-ph" type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label={t("language")} htmlFor="p-lang">
            <Select id="p-lang" value={f.preferredLocale} onChange={(e) => setF({ ...f, preferredLocale: e.target.value })}>{config?.languages.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.nativeName}</option>)}</Select>
          </Field>
          {err.profile && <Alert kind="error">{err.profile}</Alert>}
          <Button type="submit" loading={busy === "profile"}>{tCommon("save")}</Button>
        </form>
      </Card>
      <Card className="space-y-4">
        <h2 className="section-title">{t("security")}</h2>
        <form onSubmit={changePw} className="space-y-4">
          <Field label={t("currentPassword")} htmlFor="p-cur"><Input id="p-cur" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
          <Field label={t("newPassword")} htmlFor="p-new" hint={ta("passwordHint")} error={weak ? ta("errors.weak") : undefined}><Input id="p-new" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} invalid={weak} /></Field>
          {err.pw && <Alert kind="error">{err.pw}</Alert>}
          <Button type="submit" variant="dark" loading={busy === "pw"} disabled={!pw.currentPassword || !pw.newPassword || weak}>{t("security")}</Button>
        </form>
      </Card>
    </div>
  );
}
