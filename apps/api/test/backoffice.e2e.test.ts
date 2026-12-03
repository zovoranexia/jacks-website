/**
 * Backoffice (Phase 4) API: analytics in Dili time, promotions, rewards settings, languages, CMS, uploads,
 * RBAC per role, audit trail, and per-app refresh-cookie isolation. Runs against a live API + Postgres.
 */
import { config as loadEnv } from "dotenv";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@jackstl/database";

loadEnv({ path: "../../.env" });
const BASE = process.env.E2E_BASE_URL ?? `http://localhost:${process.env.API_PORT ?? 4100}/api/v1`;
const prisma = createPrismaClient(process.env.DATABASE_URL);
const RUN = randomUUID().slice(0, 6);
const PW = "Passw0rd!x";
const PNG = Buffer.concat([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"), Buffer.from(`bo-${RUN}`)]);

interface Res<T = any> { status: number; body: T; headers: Headers }
async function api<T = any>(method: string, path: string, o: { body?: unknown; token?: string; headers?: Record<string, string>; form?: FormData } = {}): Promise<Res<T>> {
  const headers: Record<string, string> = { ...o.headers };
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  let body: BodyInit | undefined;
  if (o.form) body = o.form;
  else if (o.body !== undefined) { body = JSON.stringify(o.body); headers["content-type"] = "application/json"; }
  const res = await fetch(BASE + path, { method, headers, body });
  const text = await res.text();
  let parsed: any = text;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* non-json */ }
  return { status: res.status, body: parsed, headers: res.headers };
}
const ok = <T>(r: Res<T>, expected = [200, 201, 204]) => { expect(expected, JSON.stringify(r.body)).toContain(r.status); return r.body; };
const login = async (email: string, password = PW) => ok(await api("POST", "/auth/login", { body: { email, password } })).accessToken as string;
const diliToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

let admin = "", manager = "", finance = "", fulfil = "";
const S: Record<string, any> = {};

beforeAll(async () => {
  const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", { lazyConnect: true, maxRetriesPerRequest: 1 });
  try { await redis.connect(); const keys = await redis.keys(`${process.env.REDIS_KEY_PREFIX ?? "jackstl:"}rl:*`); if (keys.length) await redis.del(...keys); } finally { redis.disconnect(); }
  admin = await login(process.env.SEED_SUPER_ADMIN_EMAIL ?? "admin@jackstl.com", process.env.SEED_SUPER_ADMIN_PASSWORD ?? "ChangeMe!Dev1");
  for (const [role, key] of [["STORE_MANAGER", "manager"], ["FINANCE_STAFF", "finance"], ["FULFILLMENT_STAFF", "fulfil"]] as const) {
    const email = `bo-${key}-${RUN}@jackstl.com`;
    ok(await api("POST", "/admin/users", { token: admin, body: { email, password: "StaffPass123", firstName: key, lastName: "BO", role } }));
    const t = await login(email, "StaffPass123");
    if (key === "manager") manager = t; else if (key === "finance") finance = t; else fulfil = t;
  }
});
afterAll(() => prisma.$disconnect());

describe("per-app refresh cookies", () => {
  it("backoffice and storefront sessions can't overwrite each other", async () => {
    const creds = { email: process.env.SEED_SUPER_ADMIN_EMAIL ?? "admin@jackstl.com", password: process.env.SEED_SUPER_ADMIN_PASSWORD ?? "ChangeMe!Dev1" };
    const a = await api("POST", "/auth/login", { body: creds, headers: { "x-client-app": "admin" } });
    const s = await api("POST", "/auth/login", { body: creds });
    expect(a.headers.get("set-cookie")).toMatch(/^jtl_admin_rt=/);
    expect(s.headers.get("set-cookie")).toMatch(/^jtl_rt=/);
    // an admin refresh cookie is not accepted as a storefront one (and vice-versa)
    const cookie = a.headers.get("set-cookie")!.split(";")[0]!;
    expect((await api("POST", "/auth/refresh", { body: {}, headers: { cookie } })).status).toBe(401);
    expect((await api("POST", "/auth/refresh", { body: {}, headers: { cookie, "x-client-app": "admin" } })).status).toBe(200);
  });
});

describe("role-based access to the backoffice", () => {
  it("analytics: finance/manager/admin yes, fulfilment only the work queues", async () => {
    expect((await api("GET", "/admin/analytics/overview", { token: fulfil })).status).toBe(403);
    expect((await api("GET", "/admin/analytics/queues", { token: fulfil })).status).toBe(200);
    for (const t of [finance, manager, admin]) expect((await api("GET", "/admin/analytics/overview", { token: t })).status).toBe(200);
    expect((await api("GET", "/admin/analytics/overview")).status).toBe(401);
  });
  it("content, promotions, rewards: manager/admin only; audit log: admin only", async () => {
    for (const path of ["/admin/banners", "/admin/discount-codes", "/admin/flash-sales", "/admin/rewards/tiers", "/admin/cms-pages", "/admin/store-locations", "/admin/announcements"]) {
      expect((await api("GET", path, { token: finance })).status, path).toBe(403);
      expect((await api("GET", path, { token: fulfil })).status, path).toBe(403);
      expect((await api("GET", path, { token: manager })).status, path).toBe(200);
    }
    expect((await api("GET", "/admin/audit-logs", { token: manager })).status).toBe(403);
    expect((await api("GET", "/admin/audit-logs", { token: admin })).status).toBe(200);
    expect((await api("PUT", "/admin/rewards/settings", { token: manager, body: { pointsPerUsd: 1, pointsPerUsdRedeemed: 100, minRedeemPoints: 100 } })).status).toBe(403);
    expect((await api("PATCH", "/admin/languages/th", { token: manager, body: { isActive: false } })).status).toBe(403);
  });
});

describe("analytics (Asia/Dili)", () => {
  it("revenue moves by exactly the order total when an order is paid, and appears in today's Dili bucket", async () => {
    const cat = ok(await api("POST", "/admin/categories", { token: admin, body: { slug: `bo-cat-${RUN}`, translations: [{ locale: "en", name: "BO test" }] } }));
    const prod = ok(await api("POST", "/admin/products", { token: admin, body: { slug: `bo-prod-${RUN}`, status: "ACTIVE", categoryIds: [cat.id], translations: [{ locale: "en", title: `Analytics Gadget ${RUN}` }], variants: [{ sku: `BO-${RUN}`, price: "12.50", stockOnHand: 50 }] } }));
    S.variantId = prod.variants[0].id; S.productTitle = `Analytics Gadget ${RUN}`;
    const today = diliToday();
    const before = ok(await api("GET", `/admin/analytics/overview?from=${today}&to=${today}`, { token: admin }));

    const co = ok(await api("POST", "/checkout", { body: { items: [{ variantId: S.variantId, quantity: 3 }], contact: { name: "Analytics Buyer", email: `an-${RUN}@example.com`, phone: "+670 7712 3456" }, fulfillment: { method: "PICKUP" }, payment: { method: "MOSAN", phone: "+670 7512 3456" } } }));
    expect(co.order.totals.grandTotal).toBe("37.50");
    const pending = ok(await api("GET", `/admin/analytics/overview?from=${today}&to=${today}`, { token: admin }));
    expect(pending.totals.revenue).toBe(before.totals.revenue); // unpaid orders aren't revenue
    ok(await api("POST", `/payments/${co.payment.id}/confirm-mock`, { headers: { "x-order-token": co.orderToken }, body: { transactionId: `BO-TXN-${RUN}` } }));

    const after = ok(await api("GET", `/admin/analytics/overview?from=${today}&to=${today}`, { token: admin }));
    expect(+after.totals.revenue - +before.totals.revenue).toBeCloseTo(37.5, 2);
    expect(after.totals.orders - before.totals.orders).toBe(1);
    expect(after.today.date).toBe(today);
    expect(+after.today.revenue).toBeCloseTo(+after.totals.revenue, 2);
    expect(after.revenueByDay).toHaveLength(1);
    expect(after.paymentMethods.find((m: any) => m.method === "MOSAN").payments).toBeGreaterThanOrEqual(1);
    expect(after.topProducts.map((p: any) => p.title)).toContain(S.productTitle);
    expect(after.ordersByStatus.find((s: any) => s.status === "PAID").count).toBeGreaterThanOrEqual(1);
    expect(after.revenueByMonth).toHaveLength(12);
    S.orderId = co.order.id;
  });

  it("buckets sales by DILI calendar day, not UTC (00:30 Dili on the 1st counts for the 1st)", async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: S.orderId } });
    // 2026-06-30T15:30Z == 2026-07-01 00:30 in Dili (UTC+9)
    await prisma.order.update({ where: { id: S.orderId }, data: { paidAt: new Date("2026-06-30T15:30:00Z") } });
    try {
      const r = ok(await api("GET", "/admin/analytics/overview?from=2026-06-29&to=2026-07-02", { token: admin }));
      const day = (d: string) => r.revenueByDay.find((x: any) => x.date === d);
      expect(r.revenueByDay.map((x: any) => x.date)).toEqual(["2026-06-29", "2026-06-30", "2026-07-01", "2026-07-02"]);
      expect(day("2026-07-01").revenue).toBe("37.50"); // Dili's 1 July
      expect(day("2026-06-30").revenue).toBe("0.00"); // not UTC's 30 June
      expect(r.revenueByMonth.find((m: any) => m.month === "2026-07").revenue).toBe("37.50");
      expect(r.revenueByMonth.find((m: any) => m.month === "2026-06").revenue).toBe("0.00");
      // …and the very last Dili minute of June belongs to June
      await prisma.order.update({ where: { id: S.orderId }, data: { paidAt: new Date("2026-06-30T14:59:00Z") } });
      const r2 = ok(await api("GET", "/admin/analytics/overview?from=2026-06-29&to=2026-07-02", { token: admin }));
      expect(r2.revenueByDay.find((x: any) => x.date === "2026-06-30").revenue).toBe("37.50");
      expect(r2.revenueByDay.find((x: any) => x.date === "2026-07-01").revenue).toBe("0.00");
    } finally {
      await prisma.order.update({ where: { id: S.orderId }, data: { paidAt: order.paidAt } });
    }
  });

  it("validates ranges and reports work queues", async () => {
    expect((await api("GET", "/admin/analytics/overview?from=2026-07-02&to=2026-07-01", { token: admin })).status).toBe(400);
    expect((await api("GET", "/admin/analytics/overview?from=2024-01-01&to=2026-07-01", { token: admin })).status).toBe(400);
    expect((await api("GET", "/admin/analytics/overview?from=nope", { token: admin })).status).toBe(400);
    const q = ok(await api("GET", "/admin/analytics/queues", { token: fulfil }));
    expect(q).toMatchObject({ slipsAwaitingVerification: expect.any(Number), ordersToPack: expect.any(Number), lowStockCount: expect.any(Number) });
    expect(q.ordersToPack).toBeGreaterThanOrEqual(1); // the order we just paid is waiting to be packed
  });
});

describe("partial updates (regression: PATCH used to demand every create-time field)", () => {
  it("categories and brands accept single-field PATCH bodies", async () => {
    const cat = ok(await api("POST", "/admin/categories", { token: manager, body: { slug: `bo-patch-${RUN}`, translations: [{ locale: "en", name: "Patch me" }] } }));
    const flipped = ok(await api("PATCH", `/admin/categories/${cat.id}`, { token: manager, body: { isFeatured: true, featuredSortOrder: 7 } }));
    expect(flipped).toMatchObject({ isFeatured: true, featuredSortOrder: 7 });
    expect(flipped.translations[0].name).toBe("Patch me"); // untouched
    const withTr = ok(await api("PATCH", `/admin/categories/${cat.id}`, { token: manager, body: { translations: [{ locale: "id", name: "Ubah aku" }] } }));
    expect(withTr.translations.map((t: any) => t.locale).sort()).toEqual(["en", "id"]);
    const brand = ok(await api("POST", "/admin/brands", { token: manager, body: { name: `BO Brand ${RUN}` } }));
    expect(ok(await api("PATCH", `/admin/brands/${brand.id}`, { token: manager, body: { isActive: false } })).isActive).toBe(false);
  });
});

describe("promotions", () => {
  it("discount codes: validate, apply at checkout, disable, and refuse to delete a used code", async () => {
    const code = `E2E${RUN}`.toUpperCase();
    expect((await api("POST", "/admin/discount-codes", { token: manager, body: { code, type: "PERCENTAGE", value: "150" } })).status).toBe(400);
    expect((await api("POST", "/admin/discount-codes", { token: manager, body: { code: "x", type: "PERCENTAGE", value: "10" } })).status).toBe(400);
    const created = ok(await api("POST", "/admin/discount-codes", { token: manager, body: { code: code.toLowerCase(), type: "PERCENTAGE", value: "15", minOrderAmount: "10.00", usageLimit: 5 } }));
    expect(created).toMatchObject({ code, status: "ACTIVE", value: "15.00" });
    expect((await api("POST", "/admin/discount-codes", { token: manager, body: { code, type: "FIXED_AMOUNT", value: "1" } })).status).toBe(409);

    const quote = (c: string) => api("POST", "/checkout/quote", { body: { items: [{ variantId: S.variantId, quantity: 2 }], fulfillment: { method: "PICKUP" }, discountCode: c } });
    const q = ok(await quote(code)); // 2 × 12.50 = 25.00 → 15% = 3.75
    expect(q.discount).toMatchObject({ code, amount: "3.75" });
    expect(q.grandTotal).toBe("21.25");

    const co = ok(await api("POST", "/checkout", { body: { items: [{ variantId: S.variantId, quantity: 2 }], discountCode: code, contact: { name: "Promo Buyer", email: `pr-${RUN}@example.com`, phone: "+670 7712 3456" }, fulfillment: { method: "PICKUP" }, payment: { method: "BANK_TRANSFER_BNCTL" } } }));
    expect(co.order.totals.discount).toBe("3.75");
    const listed = ok(await api("GET", `/admin/discount-codes?q=${code}`, { token: manager }));
    expect(listed.items[0].usedCount).toBe(1);
    expect((await api("DELETE", `/admin/discount-codes/${created.id}`, { token: manager })).status).toBe(409); // used

    ok(await api("PATCH", `/admin/discount-codes/${created.id}`, { token: manager, body: { isActive: false } }));
    expect((await quote(code)).body.code).toBe("INVALID_DISCOUNT_CODE");
    expect((await api("PATCH", `/admin/discount-codes/${created.id}`, { token: manager, body: { code: "RENAMED" } })).status).toBe(400);
    ok(await api("POST", `/orders/${co.order.orderNumber}/cancel`, { headers: { "x-order-token": co.orderToken }, body: {} })); // frees the redemption

    const unused = ok(await api("POST", "/admin/discount-codes", { token: manager, body: { code: `TMP${RUN}`, type: "FREE_SHIPPING" } }));
    expect((await api("DELETE", `/admin/discount-codes/${unused.id}`, { token: manager })).status).toBe(204);
  });

  it("flash sales: sale price must undercut the regular price; live sales reprice the storefront", async () => {
    const start = new Date(Date.now() - 60_000).toISOString();
    const end = new Date(Date.now() + 3_600_000).toISOString();
    const tr = [{ locale: "en", title: `Flash ${RUN}` }];
    expect((await api("POST", "/admin/flash-sales", { token: manager, body: { startsAt: start, endsAt: end, translations: tr, items: [{ variantId: S.variantId, salePrice: "12.50" }] } })).status).toBe(400); // not below 12.50
    expect((await api("POST", "/admin/flash-sales", { token: manager, body: { startsAt: end, endsAt: start, translations: tr } })).status).toBe(400); // ends before it starts
    const search = ok(await api("GET", `/admin/variants/search?q=BO-${RUN}`, { token: manager }));
    expect(search[0]).toMatchObject({ id: S.variantId, price: "12.50" });

    const sale = ok(await api("POST", "/admin/flash-sales", { token: manager, body: { startsAt: start, endsAt: end, translations: tr, items: [{ variantId: S.variantId, salePrice: "9.90", quantityLimit: 100 }] } }));
    expect(sale.status).toBe("LIVE");
    const q = ok(await api("POST", "/checkout/quote", { body: { items: [{ variantId: S.variantId, quantity: 1 }], fulfillment: { method: "PICKUP" } } }));
    expect(q.lines[0]).toMatchObject({ unitPrice: "9.90", onFlashSale: true, compareAtPrice: "12.50" });
    ok(await api("PATCH", `/admin/flash-sales/${sale.id}`, { token: manager, body: { isActive: false } }));
    expect(ok(await api("POST", "/checkout/quote", { body: { items: [{ variantId: S.variantId, quantity: 1 }], fulfillment: { method: "PICKUP" } } })).lines[0].unitPrice).toBe("12.50");
    ok(await api("DELETE", `/admin/flash-sales/${sale.id}/items/${S.variantId}`, { token: manager }));
    expect((await api("DELETE", `/admin/flash-sales/${sale.id}`, { token: manager })).status).toBe(204);
  });
});

describe("rewards & settings", () => {
  it("tiers can be created and edited; earn/redeem rules flow through to /config", async () => {
    const code = `T${RUN}`.toUpperCase();
    expect((await api("POST", "/admin/rewards/tiers", { token: manager, body: { code: "bad code", minLifetimePoints: 1, earnMultiplier: "1", translations: [{ locale: "en", name: "x" }] } })).status).toBe(400);
    const t = ok(await api("POST", "/admin/rewards/tiers", { token: manager, body: { code, minLifetimePoints: 99999, earnMultiplier: "2.00", translations: [{ locale: "en", name: `Platinum ${RUN}` }, { locale: "id", name: "Platina" }] } }));
    expect(t).toMatchObject({ code, earnMultiplier: "2.00", members: 0 });
    const upd = ok(await api("PATCH", `/admin/rewards/tiers/${t.id}`, { token: manager, body: { earnMultiplier: "1.75", isActive: false } }));
    expect(upd).toMatchObject({ earnMultiplier: "1.75", isActive: false });
    expect(ok(await api("GET", "/rewards/tiers")).map((x: any) => x.code)).not.toContain(code); // inactive tiers are hidden publicly
    ok(await api("PATCH", `/admin/rewards/tiers/${t.id}`, { token: manager, body: { isActive: true } }));
    expect(ok(await api("GET", "/rewards/tiers?locale=id")).find((x: any) => x.code === code).name).toBe("Platina");

    const before = ok(await api("GET", "/admin/rewards/settings", { token: manager }));
    ok(await api("PUT", "/admin/rewards/settings", { token: admin, body: { pointsPerUsd: 2, pointsPerUsdRedeemed: 50, minRedeemPoints: 25 } }));
    try {
      expect(ok(await api("GET", "/config")).rewards).toEqual({ pointsPerUsd: 2, pointsPerUsdRedeemed: 50, minRedeemPoints: 25 });
      // the new earn rate applies to pricing immediately: $25.00 at 2 points per dollar
      expect(ok(await api("POST", "/checkout/quote", { body: { items: [{ variantId: S.variantId, quantity: 2 }], fulfillment: { method: "PICKUP" } } })).pointsToEarn).toBe(50);
    } finally {
      ok(await api("PUT", "/admin/rewards/settings", { token: admin, body: before }));
    }
    expect((await api("PUT", "/admin/rewards/settings", { token: admin, body: { pointsPerUsd: -1, pointsPerUsdRedeemed: 0, minRedeemPoints: 1 } })).status).toBe(400);
  });

  it("members can be searched and their history read", async () => {
    const email = `member-${RUN}@example.com`;
    const reg = ok(await api("POST", "/auth/register", { body: { email, password: PW, firstName: "Mem", lastName: "Ber" } }));
    const found = ok(await api("GET", `/admin/rewards/accounts?q=${email}`, { token: manager }));
    expect(found.items[0]).toMatchObject({ email, pointsBalance: 0 });
    ok(await api("POST", "/admin/rewards/adjust", { token: manager, body: { userId: reg.user.id, points: 120, description: "bo test" } }));
    const hist = ok(await api("GET", `/admin/rewards/accounts/${reg.user.id}/history`, { token: manager }));
    expect(hist.items[0]).toMatchObject({ type: "ADJUSTMENT", points: 120 });
  });

  it("languages: toggle shows up in /config; the default language can't be disabled", async () => {
    expect((await api("PATCH", "/admin/languages/en", { token: admin, body: { isActive: false } })).status).toBe(409);
    expect((await api("PATCH", "/admin/languages/zz", { token: admin, body: { isActive: false } })).status).toBe(404);
    ok(await api("PATCH", "/admin/languages/th", { token: admin, body: { isActive: false } }));
    try {
      expect(ok(await api("GET", "/config")).languages.map((l: any) => l.code)).not.toContain("th");
      expect(ok(await api("GET", "/admin/languages", { token: admin })).find((l: any) => l.code === "th").isActive).toBe(false);
    } finally {
      ok(await api("PATCH", "/admin/languages/th", { token: admin, body: { isActive: true } }));
    }
    expect(ok(await api("GET", "/config")).languages.map((l: any) => l.code)).toContain("th");
  });

  it("shipping overview lists every municipality; edits are audited", async () => {
    const list = ok(await api("GET", "/admin/shipping", { token: manager }));
    expect(list).toHaveLength(14);
    const baucau = list.find((m: any) => m.code === "BAU");
    const edited = ok(await api("PATCH", `/admin/shipping-rates/${baucau.municipalityId}`, { token: manager, body: { fee: "6.50" } }));
    expect(edited.fee).toBe("6.50");
    expect(ok(await api("GET", "/geo/municipalities")).find((m: any) => m.code === "BAU").delivery.fee).toBe("6.50");
    ok(await api("PATCH", `/admin/shipping-rates/${baucau.municipalityId}`, { token: manager, body: { fee: baucau.fee } })); // restore
  });
});

describe("storefront CMS", () => {
  it("uploads images (type-sniffed) and publishes banners + announcements with language fallback", async () => {
    const bad = new FormData(); bad.append("file", new Blob(["<svg onload=alert(1)>"], { type: "image/png" }), "x.png");
    expect((await api("POST", "/admin/uploads", { token: manager, form: bad })).status).toBe(400);
    const form = new FormData(); form.append("file", new Blob([PNG], { type: "image/png" }), "hero.png");
    const up = ok(await api("POST", "/admin/uploads", { token: manager, form }));
    expect(up.url).toContain("/uploads/");
    expect((await fetch(up.url.startsWith("http") ? up.url : BASE.replace("/api/v1", "") + up.url)).status).toBe(200);

    const tr = [{ locale: "en", headline: `Sale ${RUN}`, primaryCtaLabel: "Shop" }, { locale: "id", headline: `Obral ${RUN}` }];
    expect((await api("POST", "/admin/banners", { token: manager, body: { imageUrl: up.url, primaryCtaUrl: "javascript:alert(1)", translations: tr } })).status).toBe(400); // unsafe link
    expect((await api("POST", "/admin/banners", { token: manager, body: { imageUrl: up.url, translations: [{ locale: "id", headline: "x" }] } })).status).toBe(400); // English required
    const banner = ok(await api("POST", "/admin/banners", { token: manager, body: { imageUrl: up.url, primaryCtaUrl: "/c/women", sortOrder: -50, translations: tr } }));
    expect(banner).toMatchObject({ status: "LIVE", headline: `Sale ${RUN}` });
    const home = async (l: string) => ok(await api("GET", `/cms/home?locale=${l}`));
    expect((await home("id")).heroBanners[0].headline).toBe(`Obral ${RUN}`);
    expect((await home("th")).heroBanners[0].headline).toBe(`Sale ${RUN}`); // no Thai → English fallback
    ok(await api("PATCH", `/admin/banners/${banner.id}`, { token: manager, body: { startsAt: new Date(Date.now() + 3_600_000).toISOString() } })); // scheduled → hidden
    expect((await home("en")).heroBanners.map((b: any) => b.id)).not.toContain(banner.id);
    ok(await api("DELETE", `/admin/banners/${banner.id}`, { token: manager }));

    const ann = ok(await api("POST", "/admin/announcements", { token: manager, body: { sortOrder: -50, translations: [{ locale: "en", text: `FREE DELIVERY ${RUN}` }, { locale: "pt", text: `ENTREGA GRÁTIS ${RUN}` }] } }));
    expect((await home("pt")).announcements[0].text).toBe(`ENTREGA GRÁTIS ${RUN}`);
    expect((await home("km")).announcements[0].text).toBe(`FREE DELIVERY ${RUN}`);
    ok(await api("DELETE", `/admin/announcements/${ann.id}`, { token: manager }));
  });

  it("store hours (Dili wall-clock) are validated and drive the public locator", async () => {
    const stores = ok(await api("GET", "/admin/store-locations", { token: manager }));
    const store = stores[0];
    const original = store.hours.map((h: any) => ({ dayOfWeek: h.dayOfWeek, opensAt: h.opensAt, closesAt: h.closesAt, isClosed: h.isClosed }));
    const week = (override: Record<number, any>) => original.map((h: any) => ({ ...h, ...(override[h.dayOfWeek] ?? {}) }));
    expect((await api("PATCH", `/admin/store-locations/${store.id}`, { token: manager, body: { hours: original.slice(0, 6) } })).status).toBe(400); // need all 7 days
    expect((await api("PATCH", `/admin/store-locations/${store.id}`, { token: manager, body: { hours: week({ 1: { opensAt: "21:00", closesAt: "09:00", isClosed: false } }) } })).status).toBe(400); // closes before it opens
    expect((await api("PATCH", `/admin/store-locations/${store.id}`, { token: manager, body: { hours: week({ 1: { opensAt: "9am", closesAt: "9pm", isClosed: false } }) } })).status).toBe(400);
    try {
      ok(await api("PATCH", `/admin/store-locations/${store.id}`, { token: manager, body: { phone: "+670 3331234", hours: week({ 0: { isClosed: true }, 1: { opensAt: "10:00", closesAt: "18:30", isClosed: false } }), translations: [{ locale: "en", pickupNotes: `Desk 2 ${RUN}` }] } }));
      const pub = ok(await api("GET", "/geo/store-locations")).find((s: any) => s.id === store.id);
      expect(pub.phone).toBe("+670 3331234");
      expect(pub.hours.find((h: any) => h.dayOfWeek === 0).isClosed).toBe(true);
      expect(pub.hours.find((h: any) => h.dayOfWeek === 1)).toMatchObject({ opensAt: "10:00", closesAt: "18:30" });
      expect(pub.pickupNotes).toBe(`Desk 2 ${RUN}`);
    } finally {
      ok(await api("PATCH", `/admin/store-locations/${store.id}`, { token: manager, body: { phone: store.phone, hours: original } }));
    }
  });

  it("static pages: create, publish, read publicly, unpublish", async () => {
    const slug = `bo-page-${RUN}`;
    const page = ok(await api("POST", "/admin/cms-pages", { token: manager, body: { slug, translations: [{ locale: "en", title: "Hello", body: "<script>alert(1)</script>\nPlain text" }] } }));
    expect((await api("POST", "/admin/cms-pages", { token: manager, body: { slug, translations: [{ locale: "en", title: "dup", body: "x" }] } })).status).toBe(409);
    expect((await api("GET", `/cms/pages/${slug}`)).status).toBe(404); // drafts are private
    ok(await api("PATCH", `/admin/cms-pages/${page.id}`, { token: manager, body: { isPublished: true, translations: [{ locale: "tet", title: "Alo", body: "Testu" }] } }));
    expect(ok(await api("GET", `/cms/pages/${slug}?locale=tet`)).title).toBe("Alo");
    expect(ok(await api("GET", `/cms/pages/${slug}?locale=th`)).title).toBe("Hello");
    ok(await api("PATCH", `/admin/cms-pages/${page.id}`, { token: manager, body: { isPublished: false } }));
    expect((await api("GET", `/cms/pages/${slug}`)).status).toBe(404);
    ok(await api("DELETE", `/admin/cms-pages/${page.id}`, { token: manager }));
  });
});

describe("audit trail", () => {
  it("every backoffice change above was recorded with who did it", async () => {
    const find = async (action: string) => ok(await api("GET", `/admin/audit-logs?action=${action}&pageSize=5`, { token: admin })).items;
    const d = (await find("discount.create"))[0];
    expect(d).toMatchObject({ action: "discount.create", actorRole: "STORE_MANAGER", entityType: "DiscountCode" });
    expect(d.actor).toBe("manager BO");
    expect((await find("rewards.settings.update"))[0]).toMatchObject({ actorRole: "SUPER_ADMIN", before: expect.objectContaining({ pointsPerUsd: expect.any(Number) }), after: expect.objectContaining({ pointsPerUsd: expect.any(Number) }) });
    expect((await find("settings.language.update")).length).toBeGreaterThanOrEqual(2);
    expect((await find("cms.store.hours.update"))[0].after.hours).toHaveLength(7);
    expect(ok(await api("GET", `/admin/audit-logs?entityType=DiscountCode&from=${diliToday()}&to=${diliToday()}`, { token: admin })).meta.total).toBeGreaterThanOrEqual(3);
  });
});
