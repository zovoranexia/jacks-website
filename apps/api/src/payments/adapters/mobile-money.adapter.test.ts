import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mapProviderStatus, MobileMoneyConfig, MosanPaymentAdapter, TPayPaymentAdapter } from "./mobile-money.adapter";

const cfg = (over: Partial<MobileMoneyConfig> = {}): MobileMoneyConfig => ({
  mode: "MOCK", baseUrl: "", merchantId: "", apiKey: "", apiSecret: "", webhookSecret: "whsec", signatureHeader: "x-mosan-signature", toleranceSeconds: 300, timeoutMs: 1000, ...over,
});
const sign = (secret: string, body: string, ts?: string) => createHmac("sha256", secret).update(ts ? `${ts}.${body}` : body).digest("hex");
const nowSec = () => String(Math.floor(Date.now() / 1000));

describe("provider status mapping", () => {
  it.each([["SUCCESS", "PAID"], ["completed", "PAID"], ["DECLINED", "FAILED"], ["cancelled", "FAILED"], ["TIMEOUT", "EXPIRED"], ["PROCESSING", "PENDING"], ["", "PENDING"], [undefined, "PENDING"], ["¯\\_(ツ)_/¯", "PENDING"]])(
    "%s → %s (unknown values never count as paid)", (raw, expected) => expect(mapProviderStatus(raw)).toBe(expected),
  );
});

describe("webhook signature verification (HMAC-SHA256)", () => {
  const body = JSON.stringify({ eventId: "e1", reference: "JCK-20261202-ABCD", status: "PAID", amount: "12.50" });
  const adapter = new MosanPaymentAdapter(cfg());

  it("accepts a valid signature with a fresh timestamp", () => {
    const ts = nowSec();
    expect(adapter.verifyWebhook(body, { "x-mosan-signature": sign("whsec", body, ts), "x-mosan-timestamp": ts }).valid).toBe(true);
  });
  it("accepts the sha256= prefix and a body-only signature when no timestamp is sent", () => {
    expect(adapter.verifyWebhook(body, { "x-mosan-signature": "sha256=" + sign("whsec", body) }).valid).toBe(true);
  });
  it("rejects wrong secret, tampered body, missing header", () => {
    const ts = nowSec();
    expect(adapter.verifyWebhook(body, { "x-mosan-signature": sign("other", body, ts), "x-mosan-timestamp": ts }).valid).toBe(false);
    expect(adapter.verifyWebhook(body + " ", { "x-mosan-signature": sign("whsec", body, ts), "x-mosan-timestamp": ts }).valid).toBe(false);
    expect(adapter.verifyWebhook(body, {}).valid).toBe(false);
  });
  it("rejects stale timestamps (replay) in seconds, milliseconds and ISO formats", () => {
    const old = Math.floor(Date.now() / 1000) - 3600;
    for (const ts of [String(old), String(old * 1000), new Date(old * 1000).toISOString()])
      expect(adapter.verifyWebhook(body, { "x-mosan-signature": sign("whsec", body, ts), "x-mosan-timestamp": ts }).valid).toBe(false);
  });
  it("fails CLOSED when no webhook secret is configured", () => {
    const open = new MosanPaymentAdapter(cfg({ webhookSecret: "" }));
    expect(open.verifyWebhook(body, { "x-mosan-signature": sign("", body) }).valid).toBe(false);
  });
  it("is not fooled by a different-length signature", () => {
    expect(adapter.verifyWebhook(body, { "x-mosan-signature": "abc" }).valid).toBe(false);
  });
});

describe("webhook payload parsing", () => {
  const a = new TPayPaymentAdapter(cfg({ signatureHeader: "x-tpay-signature" }));
  it("tolerates snake_case / camelCase field names", () => {
    expect(a.parseWebhook(JSON.stringify({ event_id: "9", merchant_reference: "R1", transaction_id: "T1", status: "success", amount: 5 }))).toMatchObject({
      eventId: "9", reference: "R1", providerTransactionId: "T1", status: "PAID", amount: "5",
    });
  });
  it("throws on non-JSON so the controller can answer 400", () => {
    expect(() => a.parseWebhook("<html>")).toThrow();
  });
});

describe("wallet number rules", () => {
  it("Mosan accepts 75/76, T-Pay accepts 77/78", () => {
    const mosan = new MosanPaymentAdapter(cfg());
    const tpay = new TPayPaymentAdapter(cfg());
    expect(mosan.validatePayerPhone("+67075123456")).toBeNull();
    expect(mosan.validatePayerPhone("+67077123456")).toMatch(/75 or 76/);
    expect(tpay.validatePayerPhone("+67078123456")).toBeNull();
    expect(tpay.validatePayerPhone("+67075123456")).toMatch(/77 or 78/);
    expect(tpay.validatePayerPhone(null)).toMatch(/required/);
  });
});

describe("MOCK mode initiation", () => {
  it("returns a QR payload and a deterministic mock transaction id without any network call", async () => {
    const out = await new MosanPaymentAdapter(cfg()).initiate({ paymentId: "p", reference: "JCK-20261202-ABCD", orderNumber: "JCK-20261202-ABCD", amount: "12.50", description: "x", callbackUrl: "http://x" });
    expect(out.providerTransactionId).toBe("MOCK-JCK-20261202-ABCD");
    expect(out.qrPayload).toBe("JACKS-MOCK|MOSAN|JCK-20261202-ABCD|USD|12.50");
  });
  it("LIVE/SANDBOX without credentials refuses instead of silently succeeding", async () => {
    await expect(new MosanPaymentAdapter(cfg({ mode: "LIVE" })).initiate({ paymentId: "p", reference: "r", orderNumber: "r", amount: "1.00", description: "x", callbackUrl: "http://x" })).rejects.toThrow(/not configured/);
  });
});
