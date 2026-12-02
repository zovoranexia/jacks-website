/**
 * End-to-end flow against a running API. Covers auth/RBAC, catalog + i18n fallback, cart, checkout,
 * stock reservation (incl. the oversell race), BNCTL slip approval, Mosan/T-Pay mock + signed webhooks,
 * rewards, promo codes, flash sales, idempotency, audit trail and Asia/Dili business dates.
 */
import { config as loadEnv } from "dotenv";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import Redis from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, Prisma } from "@jackstl/database";

loadEnv({ path: "../../.env" });
const BASE = process.env.E2E_BASE_URL ?? `http://localhost:${process.env.API_PORT ?? 4100}/api/v1`;
const prisma = createPrismaClient(process.env.DATABASE_URL);
const RUN = randomUUID().slice(0, 6); // makes slugs/emails unique per run
const PW = "Passw0rd!x";
// unique bytes per run: an APPROVED slip hash can never be reused, so a fixed file would collide with earlier runs
const PNG = Buffer.concat([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"), Buffer.from(`run-${RUN}`)]);

interface Res<T = any> { status: number; body: T; headers: Headers }
async function api<T = any>(method: string, path: string, o: { body?: unknown; token?: string; headers?: Record<string, string>; form?: FormData; raw?: string } = {}): Promise<Res<T>> {
  const headers: Record<string, string> = { ...o.headers };
  if (o.token) headers.authorization = `Bearer ${o.token}`;
  let body: BodyInit | undefined;
  if (o.form) body = o.form;
  else if (o.raw !== undefined) { body = o.raw; headers["content-type"] = "application/json"; }
  else if (o.body !== undefined) { body = JSON.stringify(o.body); headers["content-type"] = "application/json"; }
  const res = await fetch(BASE + path, { method, headers, body });
  const text = await res.text();
  let parsed: any = text;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* non-json */ }
  return { status: res.status, body: parsed, headers: res.headers };
}
const ok = <T>(r: Res<T>, expected = [200, 201]) => { expect(expected, JSON.stringify(r.body)).toContain(r.status); return r.body; };

const state: Record<string, any> = {};
let adminToken = "", financeToken = "", fulfilToken = "", customerToken = "";

async function login(email: string, password = PW) {
  return ok(await api("POST", "/auth/login", { body: { email, password } })).accessToken as string;
}
async function signed(provider: "tpay" | "mosan", payload: object, secret: string, opts: { ts?: number; tamper?: boolean } = {}) {
  const raw = JSON.stringify(payload);
  const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
  const sig = createHmac("sha256", secret).update(`${ts}.${raw}`).digest("hex");
  return api("POST", `/webhooks/${provider}`, { raw: opts.tamper ? raw.replace("PAID", "PAID ") : raw, headers: { [`x-${provider}-signature`]: sig, [`x-${provider}-timestamp`]: ts } });
}
async function checkout(items: { variantId: string; quantity: number }[], extra: Record<string, unknown> = {}, o: { token?: string; idem?: string } = {}) {
  return api("POST", "/checkout", {
    token: o.token, headers: o.idem ? { "idempotency-key": o.idem } : {},
    body: { items, contact: { name: "Maria Soares", email: `guest-${randomUUID().slice(0, 6)}@example.com`, phone: "+670 7712 3456" }, fulfillment: { method: "PICKUP" }, payment: { method: "BANK_TRANSFER_BNCTL" }, ...extra },
  });
}
const available = async (slug: string, variantId: string) => (ok(await api("GET", `/products/${slug}`)).variants as any[]).find((v) => v.id === variantId)!.available as number;

beforeAll(async () => {
  // Rate-limit counters live in Redis for up to 10 minutes; reset them so repeated runs start clean
  // (the limits themselves stay fully active — see the last test).
  const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", { lazyConnect: true, maxRetriesPerRequest: 1 });
  try {
    await redis.connect();
    const keys = await redis.keys(`${process.env.REDIS_KEY_PREFIX ?? "jackstl:"}rl:*`);
    if (keys.length) await redis.del(...keys);
  } finally { redis.disconnect(); }
  const h = await api("GET", "/health");
  if (h.status !== 200) throw new Error(`API not reachable at ${BASE} — start it first`);
  adminToken = await login(process.env.SEED_SUPER_ADMIN_EMAIL ?? "admin@jackstl.com", process.env.SEED_SUPER_ADMIN_PASSWORD ?? "ChangeMe!Dev1");
});
afterAll(() => prisma.$disconnect());

describe("config & reference data", () => {
  it("exposes 11 ASEAN languages, 14 municipalities, USD and Asia/Dili", async () => {
    const c = ok(await api("GET", "/config"));
    expect(c.languages.map((l: any) => l.code).sort()).toEqual(["en", "id", "km", "lo", "ms", "my", "pt", "tet", "th", "tl", "vi"]);
    expect(c.municipalities).toHaveLength(14);
    expect(c.currency).toBe("USD");
    expect(c.timezone).toBe("Asia/Dili");
    expect(c.paymentMethods.map((m: any) => m.method)).toEqual(["BANK_TRANSFER_BNCTL", "MOSAN", "TPAY"]);
    expect(c.pickupStore.code).toBe("TIMOR-PLAZA");
    const home = ok(await api("GET", "/cms/home"));
    expect(home.announcements[0].text).toContain("TIMOR PLAZA, DILI");
  });
});

describe("auth & RBAC", () => {
  it("registers, rejects duplicates and weak passwords, logs in", async () => {
    const email = `cust-${RUN}@example.com`;
    const reg = ok(await api("POST", "/auth/register", { body: { email, password: PW, firstName: "Ana", lastName: "Gomes", phone: `+670 7${randomInt(1000000, 9999999)}` } }));
    expect(reg.user.role).toBe("CUSTOMER");
    expect((await api("POST", "/auth/register", { body: { email: email.toUpperCase(), password: PW, firstName: "A", lastName: "B" } })).status).toBe(409);
    expect((await api("POST", "/auth/register", { body: { email: `x-${RUN}@example.com`, password: "short", firstName: "A", lastName: "B" } })).status).toBe(400);
    customerToken = await login(email);
    state.customerEmail = email;
    expect(ok(await api("GET", "/auth/me", { token: customerToken })).email).toBe(email);
  });

  it("rotates refresh tokens and revokes the family on reuse", async () => {
    const first = ok(await api("POST", "/auth/login", { body: { email: state.customerEmail, password: PW } }));
    const second = ok(await api("POST", "/auth/refresh", { body: { refreshToken: first.refreshToken } }));
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect((await api("POST", "/auth/refresh", { body: { refreshToken: first.refreshToken } })).body.code).toBe("TOKEN_REUSE");
    expect((await api("POST", "/auth/refresh", { body: { refreshToken: second.refreshToken } })).status).toBe(401); // family revoked
  });

  it("enforces roles: anonymous 401, customer 403, staff by role", async () => {
    expect((await api("GET", "/admin/products")).status).toBe(401);
    expect((await api("GET", "/admin/products", { token: customerToken })).status).toBe(403);
    for (const [role, key] of [["FINANCE_STAFF", "finance"], ["FULFILLMENT_STAFF", "fulfil"]] as const) {
      const email = `${key}-${RUN}@jackstl.com`;
      ok(await api("POST", "/admin/users", { token: adminToken, body: { email, password: "StaffPass123", firstName: key, lastName: "User", role } }));
      const t = await login(email, "StaffPass123");
      if (key === "finance") financeToken = t; else fulfilToken = t;
    }
    expect((await api("GET", "/admin/products", { token: financeToken })).status).toBe(403); // catalog is Manager/Admin only
    expect((await api("GET", "/admin/payments/proofs", { token: financeToken })).status).toBe(200);
    expect((await api("GET", "/admin/payments/proofs", { token: fulfilToken })).status).toBe(403);
    expect((await api("POST", "/admin/users", { token: financeToken, body: {} })).status).toBe(403);
  });
});

describe("catalog, i18n & inventory", () => {
  it("creates category + products via the admin API; storefront reads them with locale fallback", async () => {
    const cat = ok(await api("POST", "/admin/categories", { token: adminToken, body: { slug: `women-${RUN}`, isFeatured: true, translations: [{ locale: "en", name: "Women's Fashion" }, { locale: "id", name: "Busana Wanita" }] } }));
    state.cat = cat;
    // English translation is mandatory
    expect((await api("POST", "/admin/categories", { token: adminToken, body: { translations: [{ locale: "id", name: "Saja" }] } })).status).toBe(400);

    const mk = async (suffix: string, price: string, stock: number, extraTr: any[] = []) =>
      ok(await api("POST", "/admin/products", {
        token: adminToken,
        body: {
          slug: `shirt-${suffix.toLowerCase()}-${RUN}`, status: "ACTIVE", categoryIds: [cat.id],
          translations: [{ locale: "en", title: `Linen Shirt ${suffix}`, shortDescription: "Light and breathable" }, ...extraTr],
          variants: [{ sku: `LS-${suffix}-${RUN}`, price, stockOnHand: stock, attributes: [{ attribute: "size", value: "m" }, { attribute: "color", value: "black" }] }],
        },
      }));
    state.pA = await mk("A", "29.90", 10, [{ locale: "id", title: "Kemeja Linen A" }]);
    state.pRace = await mk("RACE", "10.00", 1);
    state.pFlash = await mk("FLASH", "40.00", 5);
    state.vA = state.pA.variants[0]; state.vRace = state.pRace.variants[0]; state.vFlash = state.pFlash.variants[0];
    expect(state.pA.minPrice).toBe("29.90");

    const list = ok(await api("GET", `/products?category=${cat.slug}&size=m&color=black&minPrice=20&maxPrice=35&sort=price_asc`));
    expect(list.items.map((p: any) => p.slug)).toContain(state.pA.slug);
    expect(list.items.map((p: any) => p.slug)).not.toContain(state.pFlash.slug); // $40 > maxPrice
    expect(ok(await api("GET", `/products?q=breathable&category=${cat.slug}`)).meta.total).toBeGreaterThanOrEqual(3);

    // regression: the storefront appends ?locale= to every list/filter call (strict validation once rejected it)
    expect((await api("GET", `/products?locale=th&pageSize=2&sort=newest`)).status).toBe(200);
    expect((await api("GET", `/catalog/filters?locale=id&category=${cat.slug}`)).status).toBe(200);

    // Indonesian title exists; Thai doesn't → falls back to English
    expect(ok(await api("GET", `/products/${state.pA.slug}?locale=id`)).title).toBe("Kemeja Linen A");
    expect(ok(await api("GET", `/products/${state.pA.slug}?locale=th`)).title).toBe("Linen Shirt A");
    expect(ok(await api("GET", `/products/${state.pA.slug}`, { headers: { "accept-language": "id-ID,id;q=0.9" } })).title).toBe("Kemeja Linen A");
    expect(ok(await api("GET", "/categories?locale=id")).find((c: any) => c.slug === cat.slug).name).toBe("Busana Wanita");
  });

  it("rejects bad input and duplicate SKUs", async () => {
    const bad = await api("POST", "/admin/products", { token: adminToken, body: { categoryIds: [state.cat.id], translations: [{ locale: "en", title: "X" }], variants: [{ sku: state.vA.sku, price: "1.234" }] } });
    expect(bad.status).toBe(400);
    const dup = await api("POST", "/admin/products", { token: adminToken, body: { categoryIds: [state.cat.id], translations: [{ locale: "en", title: "Dup" }], variants: [{ sku: state.vA.sku, price: "5.00" }] } });
    expect(dup.status).toBe(409);
  });
});

describe("cart & pricing", () => {
  it("guest cart: add, re-price, quote delivery to Baucau, merge on login", async () => {
    const add = await api("POST", "/cart/items", { body: { variantId: state.vA.id, quantity: 2 } });
    const token = ok(add).cartToken as string;
    expect(add.headers.get("x-cart-token")).toBe(token);
    expect(ok(add).subtotal).toBe("59.80");

    const baucau = ok(await api("GET", "/geo/municipalities")).find((m: any) => m.code === "BAU");
    state.baucau = baucau;
    const q = ok(await api("POST", "/checkout/quote", { headers: { "x-cart-token": token }, body: { fulfillment: { method: "DELIVERY", municipalityId: baucau.id } } }));
    expect(q.shipping.fee).toBe("6.00");
    expect(q.grandTotal).toBe("65.80");
    expect(q.pointsToEarn).toBe(59);
    const pickup = ok(await api("POST", "/checkout/quote", { headers: { "x-cart-token": token }, body: { fulfillment: { method: "PICKUP" } } }));
    expect(pickup.shipping).toMatchObject({ fee: "0.00", free: true, reason: "PICKUP" });

    const merged = ok(await api("POST", "/cart/merge", { token: customerToken, body: { cartToken: token } }));
    expect(merged.itemCount).toBe(2);
    expect(ok(await api("GET", "/cart", { headers: { "x-cart-token": token } })).itemCount).toBe(0); // guest cart consumed
    ok(await api("DELETE", "/cart", { token: customerToken }));
  });

  it("applies promo codes and flash-sale prices", async () => {
    await prisma.discountCode.upsert({ where: { code: `SAVE10${RUN}`.toUpperCase() }, create: { code: `SAVE10${RUN}`.toUpperCase(), type: "PERCENTAGE", value: 10, minOrderAmount: 20 }, update: {} });
    const code = `SAVE10${RUN}`.toUpperCase();
    const q = ok(await api("POST", "/checkout/quote", { body: { items: [{ variantId: state.vA.id, quantity: 2 }], fulfillment: { method: "PICKUP" }, discountCode: code.toLowerCase() } }));
    expect(q.discount).toMatchObject({ code, amount: "5.98" });
    expect(q.grandTotal).toBe("53.82");
    const bad = await api("POST", "/checkout/quote", { body: { items: [{ variantId: state.vA.id, quantity: 1 }], fulfillment: { method: "PICKUP" }, discountCode: "NOPE" } });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("INVALID_DISCOUNT_CODE");

    const sale = await prisma.flashSale.create({ data: { slug: `fs-${RUN}`, startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 3_600_000) } });
    await prisma.flashSaleItem.create({ data: { flashSaleId: sale.id, variantId: state.vFlash.id, salePrice: "19.90", quantityLimit: 1 } });
    const f = ok(await api("POST", "/checkout/quote", { body: { items: [{ variantId: state.vFlash.id, quantity: 1 }], fulfillment: { method: "PICKUP" } } }));
    expect(f.lines[0]).toMatchObject({ unitPrice: "19.90", onFlashSale: true, compareAtPrice: "40.00" });
    // limit of 1 unit: a quantity-2 line falls back to the regular price
    const f2 = ok(await api("POST", "/checkout/quote", { body: { items: [{ variantId: state.vFlash.id, quantity: 2 }], fulfillment: { method: "PICKUP" } } }));
    expect(f2.lines[0].unitPrice).toBe("40.00");
  });
});

describe("BNCTL bank transfer: reserve → slip → verification → fulfilment", () => {
  it("places an order, reserves stock, accepts a slip and lets Finance approve it", async () => {
    const before = await available(state.pA.slug, state.vA.id);
    const res = await checkout([{ variantId: state.vA.id, quantity: 2 }], { fulfillment: { method: "DELIVERY", municipalityId: state.baucau.id, addressLine: "Rua de Baucau 12", recipientName: "Maria" } });
    const co = ok(res);
    state.bank = co;
    expect(co.order.orderNumber).toMatch(/^JCK-\d{8}-[A-Z0-9]{4}$/);
    expect(co.order.totals).toMatchObject({ subtotal: "59.80", shipping: "6.00", grandTotal: "65.80", currency: "USD" });
    expect(co.order.status).toBe("PENDING");
    expect(co.payment.instructions).toMatchObject({ type: "BANK_TRANSFER", reference: co.order.orderNumber, amount: "65.80", canUploadProof: true });
    expect(co.orderToken).toBeTruthy();
    expect(await available(state.pA.slug, state.vA.id)).toBe(before - 2); // reserved

    // access control: guests need the order token
    expect((await api("GET", `/orders/${co.order.orderNumber}`)).status).toBe(404);
    expect(ok(await api("GET", `/orders/${co.order.orderNumber}`, { headers: { "x-order-token": co.orderToken } })).order.orderNumber).toBe(co.order.orderNumber);

    // slip validation: a text file renamed .png is rejected
    const fake = new FormData(); fake.append("file", new Blob(["not an image"], { type: "image/png" }), "slip.png");
    expect((await api("POST", `/payments/${co.payment.id}/proof`, { form: fake, headers: { "x-order-token": co.orderToken } })).status).toBe(400);

    const form = new FormData();
    form.append("file", new Blob([PNG], { type: "image/png" }), "slip.png");
    form.append("senderName", "Maria Soares"); form.append("amountClaimed", "65.80");
    const up = ok(await api("POST", `/payments/${co.payment.id}/proof`, { form, headers: { "x-order-token": co.orderToken } }));
    expect(up.payment.status).toBe("AWAITING_VERIFICATION");

    // Finance sees it in the queue with a signed URL + the order totals side by side
    const queue = ok(await api("GET", "/admin/payments/proofs", { token: financeToken }));
    const item = queue.items.find((i: any) => i.id === up.proofId);
    expect(item.order.grandTotal).toBe("65.80");
    expect(item.flags).toMatchObject({ amountMismatch: false });
    expect(item.url).toContain("/files/private/");
    const img = await fetch(item.url);
    expect(img.status).toBe(200);
    expect((await fetch(item.url.replace(/sig=[^&]+/, "sig=deadbeef"))).status).toBe(404); // bad signature

    // The customer cannot cancel while a slip is under review; fulfilment cannot approve
    expect((await api("POST", `/orders/${co.order.orderNumber}/cancel`, { headers: { "x-order-token": co.orderToken }, body: {} })).status).toBe(409);
    expect((await api("POST", `/admin/payments/proofs/${up.proofId}/approve`, { token: fulfilToken, body: {} })).status).toBe(403);
    expect((await api("POST", `/admin/payments/proofs/${up.proofId}/reject`, { token: financeToken, body: {} })).status).toBe(400); // reject needs a note

    const approved = ok(await api("POST", `/admin/payments/proofs/${up.proofId}/approve`, { token: financeToken, body: { note: "Matches BNCTL statement" } }));
    expect(approved.status).toBe("APPROVED");
    expect((await api("POST", `/admin/payments/proofs/${up.proofId}/approve`, { token: financeToken, body: {} })).body.code).toBe("ALREADY_REVIEWED");

    const order = ok(await api("GET", `/orders/${co.order.orderNumber}`, { headers: { "x-order-token": co.orderToken } })).order;
    expect(order).toMatchObject({ status: "PAID", paymentStatus: "PAID" });
    expect(await available(state.pA.slug, state.vA.id)).toBe(before - 2); // reservation converted to a sale
    const v = await prisma.productVariant.findUniqueOrThrow({ where: { id: state.vA.id } });
    expect(v.stockOnHand).toBe(8);
    expect(v.stockReserved).toBe(0);
    const audit = await prisma.auditLog.findFirst({ where: { action: "payment.proof.approve", entityType: "Payment", entityId: co.payment.id } });
    expect(audit?.actorRole).toBe("FINANCE_STAFF");
  });

  it("re-using the same slip file on another order is blocked", async () => {
    const co2 = ok(await checkout([{ variantId: state.vA.id, quantity: 1 }]));
    const form = new FormData(); form.append("file", new Blob([PNG], { type: "image/png" }), "slip.png");
    const r = await api("POST", `/payments/${co2.payment.id}/proof`, { form, headers: { "x-order-token": co2.orderToken } });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("DUPLICATE_SLIP");
    ok(await api("POST", `/orders/${co2.order.orderNumber}/cancel`, { headers: { "x-order-token": co2.orderToken }, body: {} })); // releases the unit
  });

  it("walks the delivery order through fulfilment; invalid jumps are refused", async () => {
    const id = state.bank.order.id;
    const bad = await api("PATCH", `/admin/orders/${id}/status`, { token: fulfilToken, body: { status: "DELIVERED" } });
    expect(bad.status).toBe(409);
    expect((await api("PATCH", `/admin/orders/${id}/status`, { token: fulfilToken, body: { status: "READY_FOR_PICKUP" } })).status).toBe(409); // delivery order
    ok(await api("PATCH", `/admin/orders/${id}/status`, { token: fulfilToken, body: { status: "PACKING" } }));
    ok(await api("PATCH", `/admin/orders/${id}/status`, { token: fulfilToken, body: { status: "SHIPPED", carrier: "Local courier", trackingNumber: "TL123" } }));
    const done = ok(await api("PATCH", `/admin/orders/${id}/status`, { token: fulfilToken, body: { status: "DELIVERED" } }));
    expect(done.status).toBe("DELIVERED");
    expect(done.timeline.map((t: any) => t.to)).toEqual(["PENDING", "PAID", "PACKING", "SHIPPED", "DELIVERED"]);
    expect((await api("PATCH", `/admin/orders/${id}/status`, { token: fulfilToken, body: { status: "CANCELLED" } })).status).toBe(409); // terminal
  });

  it("stores Dili business dates and orders are searchable by Dili day", async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: state.bank.order.id } });
    const dili = new Date(order.placedAt.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
    expect(order.businessDate.toISOString().slice(0, 10)).toBe(dili);
    expect(state.bank.order.orderNumber).toContain(dili.replaceAll("-", ""));
    const list = ok(await api("GET", `/admin/orders?from=${dili}&to=${dili}&paymentMethod=BANK_TRANSFER_BNCTL`, { token: financeToken }));
    expect(list.items.some((o: any) => o.id === order.id)).toBe(true);
  });
});

describe("rewards (Jack's Rewards Club)", () => {
  it("earns points on paid orders, redeems them as a checkout discount, reverses on cancel", async () => {
    // customer buys 2 × $29.90 for pickup and pays by Mosan (mock, auto-approve)
    const co = ok(await checkout([{ variantId: state.vA.id, quantity: 2 }], { contact: undefined, payment: { method: "MOSAN", phone: "+670 7512 3456" } }, { token: customerToken }));
    expect(co.payment.instructions).toMatchObject({ type: "MOBILE_MONEY", mock: true });
    expect(co.payment.instructions.qrDataUrl).toMatch(/^data:image\/png/);
    expect(ok(await api("GET", "/rewards/me", { token: customerToken })).pointsBalance).toBe(0); // not paid yet
    const paid = ok(await api("POST", `/payments/${co.payment.id}/confirm-mock`, { token: customerToken, body: { transactionId: `MOSAN-TXN-${RUN}` } }));
    expect(paid.status).toBe("PAID");
    const me = ok(await api("GET", "/rewards/me", { token: customerToken }));
    expect(me).toMatchObject({ pointsBalance: 59, lifetimePoints: 59, memberNumber: expect.stringMatching(/^JR-\d{6}$/) });
    expect(me.tier.code).toBe("MEMBER");

    // redeem 50 points? below the minimum (100) → rejected
    const tooLow = await api("POST", "/checkout/quote", { token: customerToken, body: { items: [{ variantId: state.vA.id, quantity: 1 }], fulfillment: { method: "PICKUP" }, redeemPoints: 50 } });
    expect(tooLow.body.code).toBe("BELOW_MIN_REDEEM");
    // give goodwill points via admin, then redeem 100 = $1.00
    const uid = (await prisma.user.findUniqueOrThrow({ where: { email: state.customerEmail } })).id;
    ok(await api("POST", `/admin/rewards/adjust`, { token: adminToken, body: { userId: uid, points: 141, description: "Welcome bonus" } }));
    expect(ok(await api("GET", "/rewards/me", { token: customerToken })).pointsBalance).toBe(200);
    const co2 = ok(await checkout([{ variantId: state.vA.id, quantity: 1 }], { contact: undefined, redeemPoints: 100 }, { token: customerToken }));
    expect(co2.order.totals).toMatchObject({ subtotal: "29.90", rewardDiscount: "1.00", grandTotal: "28.90" });
    expect(ok(await api("GET", "/rewards/me", { token: customerToken })).pointsBalance).toBe(100); // deducted at order time
    ok(await api("POST", `/orders/${co2.order.orderNumber}/cancel`, { token: customerToken, body: {} }));
    expect(ok(await api("GET", "/rewards/me", { token: customerToken })).pointsBalance).toBe(200); // returned
    const hist = ok(await api("GET", "/rewards/me/history", { token: customerToken }));
    expect(hist.items.map((h: any) => h.type)).toEqual(expect.arrayContaining(["EARN", "REDEEM", "REVERSAL", "ADJUSTMENT"]));
  });
});

describe("Mosan / T-Pay mock mode + signed webhooks", () => {
  const SECRET = process.env.TPAY_WEBHOOK_SECRET ?? "test-tpay-secret";

  it("validates wallet numbers per provider", async () => {
    const bad = await checkout([{ variantId: state.vA.id, quantity: 1 }], { payment: { method: "MOSAN", phone: "+670 7712 3456" } }); // 77 = T-Pay number
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("INVALID_WALLET_NUMBER");
    expect((await checkout([{ variantId: state.vA.id, quantity: 1 }], { payment: { method: "TPAY" } })).status).toBe(400);
  });

  it("accepts a correctly signed T-Pay callback, deduplicates replays and logs everything", async () => {
    const co = ok(await checkout([{ variantId: state.vA.id, quantity: 1 }], { payment: { method: "TPAY", phone: "+670 7812 3456" } }));
    const ref = co.payment.reference;
    const eventId = `evt-${RUN}-1`;
    const payload = { eventId, reference: ref, transactionId: `TP-${RUN}`, status: "PAID", amount: "29.90" };

    expect((await signed("tpay", payload, "wrong-secret")).status).toBe(401);
    expect((await signed("tpay", payload, SECRET, { tamper: true })).status).toBe(401);
    expect((await signed("tpay", payload, SECRET, { ts: Math.floor(Date.now() / 1000) - 3600 })).status).toBe(401); // replayed/old
    expect(ok(await api("GET", `/orders/${co.order.orderNumber}`, { headers: { "x-order-token": co.orderToken } })).order.status).toBe("PENDING");

    expect((await signed("tpay", payload, SECRET)).status).toBe(200);
    expect(ok(await api("GET", `/orders/${co.order.orderNumber}`, { headers: { "x-order-token": co.orderToken } })).order).toMatchObject({ status: "PAID", paymentStatus: "PAID" });
    expect((await signed("tpay", payload, SECRET)).status).toBe(200); // duplicate → acknowledged, ignored
    expect((await signed("tpay", { ...payload, eventId: `evt-${RUN}-unknown`, reference: "JCK-00000000-ZZZZ", transactionId: `UNKNOWN-${RUN}` }, SECRET)).status).toBe(200); // unknown ref acknowledged

    const sold = await prisma.stockMovement.count({ where: { orderId: co.order.id, type: "SALE" } });
    expect(sold).toBe(1); // idempotent: stock committed once only
    const logs = ok(await api("GET", `/admin/webhook-logs?provider=TPAY`, { token: financeToken }));
    expect(logs.items.filter((l: any) => !l.signatureValid).length).toBeGreaterThanOrEqual(3);
    expect(logs.items.some((l: any) => l.processingStatus === "PROCESSED" && l.paymentReference === ref)).toBe(true);
    expect(logs.items.some((l: any) => l.processingError === "Duplicate event id")).toBe(true);
    const detail = ok(await api("GET", `/admin/webhook-logs/${logs.items.find((l: any) => l.paymentReference === ref).id}`, { token: financeToken }));
    expect(detail.rawBody).toContain(eventId);
  });

  it("parks an amount mismatch for manual verification instead of crediting it", async () => {
    const co = ok(await checkout([{ variantId: state.vA.id, quantity: 1 }], { payment: { method: "TPAY", phone: "+670 7812 3456" } }));
    await signed("tpay", { eventId: `evt-${RUN}-2`, reference: co.payment.reference, status: "PAID", amount: "1.00" }, SECRET);
    const o = ok(await api("GET", `/orders/${co.order.orderNumber}`, { headers: { "x-order-token": co.orderToken } })).order;
    expect(o).toMatchObject({ status: "PENDING", paymentStatus: "AWAITING_VERIFICATION" });
    const approved = ok(await api("POST", `/admin/payments/${co.payment.id}/approve`, { token: financeToken, body: { note: "Checked with provider" } }));
    expect(approved.status).toBe("PAID");
  });

  it("a gateway-declined payment leaves the order payable by another method", async () => {
    const co = ok(await checkout([{ variantId: state.vA.id, quantity: 1 }], { payment: { method: "TPAY", phone: "+670 7812 3456" } }));
    await signed("tpay", { eventId: `evt-${RUN}-3`, reference: co.payment.reference, status: "FAILED", message: "Insufficient funds" }, SECRET);
    let o = ok(await api("GET", `/orders/${co.order.orderNumber}`, { headers: { "x-order-token": co.orderToken } })).order;
    expect(o).toMatchObject({ status: "PENDING", paymentStatus: "FAILED", canPay: true });
    const retry = ok(await api("POST", `/orders/${co.order.orderNumber}/payments`, { headers: { "x-order-token": co.orderToken }, body: { method: "BANK_TRANSFER_BNCTL" } }));
    expect(retry.payment.reference).toBe(`${co.order.orderNumber}-2`);
    o = ok(await api("GET", `/orders/${co.order.orderNumber}`, { headers: { "x-order-token": co.orderToken } })).order;
    expect(o).toMatchObject({ paymentMethod: "BANK_TRANSFER_BNCTL", paymentStatus: "PENDING" });
  });
});

describe("overselling, idempotency & expiry", () => {
  it("never oversells the last unit under concurrent checkouts", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => checkout([{ variantId: state.vRace.id, quantity: 1 }])));
    const wins = results.filter((r) => r.status === 201);
    const losses = results.filter((r) => r.status === 409);
    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(5);
    expect(losses[0]!.body.code).toBe("OUT_OF_STOCK");
    const v = await prisma.productVariant.findUniqueOrThrow({ where: { id: state.vRace.id } });
    expect(v).toMatchObject({ stockOnHand: 1, stockReserved: 1 });
    state.raceOrder = wins[0]!.body;
  });

  it("releases stock when the unpaid order is cancelled", async () => {
    ok(await api("POST", `/orders/${state.raceOrder.order.orderNumber}/cancel`, { headers: { "x-order-token": state.raceOrder.orderToken }, body: { reason: "changed my mind" } }));
    expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: state.vRace.id } })).toMatchObject({ stockOnHand: 1, stockReserved: 0 });
    expect(ok(await checkout([{ variantId: state.vRace.id, quantity: 1 }])).order.status).toBe("PENDING"); // available again
  });

  it("is idempotent with an Idempotency-Key", async () => {
    const key = `idem-${RUN}-abcdef`;
    const body = { token: customerToken };
    const a = ok(await checkout([{ variantId: state.vA.id, quantity: 1 }], { contact: undefined }, { ...body, idem: key }));
    const b = ok(await checkout([{ variantId: state.vA.id, quantity: 1 }], { contact: undefined }, { ...body, idem: key }));
    expect(b.order.orderNumber).toBe(a.order.orderNumber);
    expect(await prisma.order.count({ where: { payments: { some: { idempotencyKey: key } } } })).toBe(1);
  });

  it("the scheduler cancels unpaid orders past their window and frees their stock (cron)", async () => {
    const co = ok(await checkout([{ variantId: state.vFlash.id, quantity: 1 }]));
    expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: state.vFlash.id } })).toMatchObject({ stockReserved: 1 });
    await prisma.order.update({ where: { id: co.order.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const deadline = Date.now() + 80_000;
    let status = "PENDING";
    while (Date.now() < deadline && status === "PENDING") {
      await new Promise((r) => setTimeout(r, 3000));
      status = (await prisma.order.findUniqueOrThrow({ where: { id: co.order.id } })).status;
    }
    expect(status).toBe("CANCELLED");
    expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: state.vFlash.id } })).toMatchObject({ stockReserved: 0 });
    const flashItem = await prisma.flashSaleItem.findFirstOrThrow({ where: { variantId: state.vFlash.id } });
    expect(flashItem.quantitySold).toBe(0); // flash-sale counter restored
  }, 100_000);
});

describe("guest tracking, gateways & ledger integrity", () => {
  it("guest order lookup needs order number + matching email", async () => {
    const co = ok(await checkout([{ variantId: state.vA.id, quantity: 1 }], { contact: { name: "Jose", email: `jose-${RUN}@example.com`, phone: "77123456" } }));
    expect((await api("POST", "/orders/track", { body: { orderNumber: co.order.orderNumber, email: "someone@else.com" } })).status).toBe(401);
    const t = ok(await api("POST", "/orders/track", { body: { orderNumber: co.order.orderNumber, email: `JOSE-${RUN}@example.com` } }));
    expect(t.orderToken).toBeTruthy();
    expect(t.order.contact.phone).toBe("+67077123456");
  });

  it("admin can read gateways but live mode needs credentials; bank account is editable", async () => {
    const g = ok(await api("GET", "/admin/payment-gateways", { token: financeToken }));
    expect(g.find((x: any) => x.method === "MOSAN")).toMatchObject({ mode: "MOCK", credentialsConfigured: false });
    const live = await api("PATCH", "/admin/payment-gateways/MOSAN", { token: adminToken, body: { mode: "LIVE" } });
    expect(live.status).toBe(400);
    expect((await api("PATCH", "/admin/payment-gateways/MOSAN", { token: financeToken, body: { mode: "SANDBOX" } })).status).toBe(403);
    const bank = ok(await api("PUT", "/admin/bank-account", { token: financeToken, body: { bankName: "BNCTL", accountName: "Jack's of Timor-Leste", accountNumber: "0012345678" } }));
    expect(bank.accountNumber).toBe("0012345678");
    const log = await prisma.auditLog.findFirst({ where: { action: "settings.bank_account.update" }, orderBy: { createdAt: "desc" } });
    expect(JSON.stringify(log?.after)).not.toContain("0012345678"); // account number masked in the audit log
  });

  it("append-only ledgers cannot be tampered with, even by the application's own DB role", async () => {
    await expect(prisma.auditLog.updateMany({ data: { action: "x" } })).rejects.toThrow(/append-only/);
    await expect(prisma.stockMovement.deleteMany({})).rejects.toThrow(/append-only/);
    // and money invariants hold: stock can never be negative
    await expect(prisma.$executeRaw`UPDATE product_variants SET "stockOnHand" = -1 WHERE id = ${state.vA.id}::uuid`).rejects.toThrow();
  });

  it("reconciles: sum of stock movements equals on-hand stock for the tested variants", async () => {
    for (const vid of [state.vA.id, state.vRace.id, state.vFlash.id]) {
      const agg = await prisma.stockMovement.aggregate({ where: { variantId: vid }, _sum: { deltaOnHand: true, deltaReserved: true } });
      const v = await prisma.productVariant.findUniqueOrThrow({ where: { id: vid } });
      expect(agg._sum.deltaOnHand ?? 0).toBe(v.stockOnHand);
      expect(agg._sum.deltaReserved ?? 0).toBe(v.stockReserved);
    }
    // money: every PAID order's payment equals its grand total
    const mism = await prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT count(*) n FROM orders o JOIN payments p ON p."orderId" = o.id WHERE p.status = 'PAID' AND p.amount <> o."grandTotal"`);
    expect(Number(mism[0]!.n)).toBe(0);
  });
});

describe("abuse protection", () => {
  it("rate-limits brute-force attempts on guest order lookup (10 / 5 min per IP)", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await api("POST", "/orders/track", { body: { orderNumber: "JCK-20260101-AAAA", email: "nobody@example.com" } })).status);
    const first429 = statuses.indexOf(429);
    expect(statuses[0]).toBe(401); // wrong email is a plain 401…
    expect(first429).toBeGreaterThan(0); // …until the bucket (shared with the earlier lookups in this run) runs dry
    expect(first429).toBeLessThanOrEqual(10);
    expect(statuses.slice(first429).every((s) => s === 429)).toBe(true);
  });
});

