import { createHmac, timingSafeEqual } from "node:crypto";
import type { GatewayMode, PaymentMethod } from "@jackstl/database";
import { isMosanNumber, isTPayNumber, MOSAN_PREFIXES, TPAY_PREFIXES } from "@jackstl/shared";
import {
  GatewayError, GatewayPaymentStatus, HeaderBag, InitiateInput, InitiateOutput, ParsedWebhook, PaymentGatewayInterface, StatusOutput, WebhookVerification,
} from "../payment.types";

export interface MobileMoneyConfig {
  mode: GatewayMode; // MOCK | SANDBOX | LIVE
  baseUrl: string;
  merchantId: string;
  apiKey: string;
  apiSecret: string;
  webhookSecret: string;
  signatureHeader: string;
  toleranceSeconds: number;
  timeoutMs: number;
}

const PAID = new Set(["PAID", "SUCCESS", "SUCCESSFUL", "COMPLETED", "APPROVED", "CONFIRMED", "SETTLED"]);
const FAILED = new Set(["FAILED", "FAILURE", "DECLINED", "REJECTED", "CANCELLED", "CANCELED", "ERROR", "DENIED"]);
const EXPIRED = new Set(["EXPIRED", "TIMEOUT", "TIMED_OUT"]);

/** Normalise whatever status vocabulary the provider uses. Unknown values stay PENDING (never auto-PAID). */
export function mapProviderStatus(raw: unknown): GatewayPaymentStatus {
  const s = String(raw ?? "").trim().toUpperCase();
  if (PAID.has(s)) return "PAID";
  if (FAILED.has(s)) return "FAILED";
  if (EXPIRED.has(s)) return "EXPIRED";
  return "PENDING";
}

const header = (h: HeaderBag, name: string): string | undefined => {
  const v = h[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
};

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a.toLowerCase(), "utf8");
  const bb = Buffer.from(b.toLowerCase(), "utf8");
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Accepts epoch seconds, epoch milliseconds or an ISO-8601 string. */
function parseTimestampMs(raw: string): number | null {
  if (/^\d{10}$/.test(raw)) return Number(raw) * 1000;
  if (/^\d{13}$/.test(raw)) return Number(raw);
  const t = Date.parse(raw);
  return Number.isNaN(t) ? null : t;
}

/**
 * Shared implementation for the two Timor-Leste mobile wallets.
 *
 * ⚠ The public Mosan / T-Pay merchant API specifications are not available to us yet, so the wire
 * format below follows the common "initiate → callback → status-poll" shape. Everything provider-
 * specific (paths, JSON field names, signature scheme) is confined to this class and the two thin
 * subclasses, so it can be aligned with the real merchant documentation without touching the rest
 * of the system. Until credentials exist, run in MOCK mode.
 *
 *  initiate   POST {baseUrl}/payments          {merchantId, reference, amount, currency:"USD", msisdn, description, callbackUrl}
 *  status     GET  {baseUrl}/payments/{txnId}  → {transactionId, reference, status, amount}
 *  webhook    POST (ours) {eventId, transactionId, reference, status, amount}
 *             header <signatureHeader>: hex HMAC-SHA256(webhookSecret, "<timestamp>.<rawBody>")  (or over rawBody alone
 *             when no timestamp header is sent); optional header <signatureHeader minus -signature>-timestamp.
 */
export abstract class MobileMoneyAdapter implements PaymentGatewayInterface {
  abstract readonly method: PaymentMethod;
  abstract readonly displayName: string;
  protected abstract readonly providerName: string;
  protected abstract isValidWallet(e164: string): boolean;
  protected abstract readonly prefixes: readonly string[];
  readonly requiresPhone = true;

  constructor(protected readonly cfg: MobileMoneyConfig) {}

  get mode(): GatewayMode {
    return this.cfg.mode;
  }

  validatePayerPhone(e164: string | null | undefined): string | null {
    if (!e164) return `A ${this.providerName} wallet number is required`;
    if (!this.isValidWallet(e164)) return `${this.providerName} numbers start with +670 ${this.prefixes.join(" or ")}`;
    return null;
  }

  // ------------------------------------------------------------------ initiate
  async initiate(input: InitiateInput): Promise<InitiateOutput> {
    if (this.cfg.mode === "MOCK") {
      return {
        providerTransactionId: `MOCK-${input.reference}`,
        providerStatus: "MOCK_PENDING",
        qrPayload: `JACKS-MOCK|${this.method}|${input.reference}|USD|${input.amount}`,
        raw: { mock: true },
      };
    }
    const body = JSON.stringify({
      merchantId: this.cfg.merchantId,
      reference: input.reference,
      amount: input.amount,
      currency: "USD",
      msisdn: input.customerPhone,
      description: input.description,
      callbackUrl: input.callbackUrl,
    });
    const res = await this.call("POST", "/payments", body, input.reference);
    const txn = res.transactionId ?? res.transaction_id ?? res.id;
    if (!txn) throw new GatewayError(`${this.providerName} did not return a transaction id`, "BAD_RESPONSE", false);
    return {
      providerTransactionId: String(txn),
      providerStatus: String(res.status ?? "PENDING"),
      checkoutUrl: typeof (res.checkoutUrl ?? res.checkout_url) === "string" ? String(res.checkoutUrl ?? res.checkout_url) : undefined,
      raw: res,
    };
  }

  // ------------------------------------------------------------------ status polling
  async getStatus(ref: { reference: string; providerTransactionId?: string | null }): Promise<StatusOutput> {
    if (this.cfg.mode === "MOCK") return { status: "PENDING", providerStatus: "MOCK_PENDING" };
    if (!ref.providerTransactionId) return { status: "PENDING", providerStatus: "NOT_INITIATED" };
    const res = await this.call("GET", `/payments/${encodeURIComponent(ref.providerTransactionId)}`, undefined, ref.reference);
    return {
      status: mapProviderStatus(res.status),
      providerStatus: String(res.status ?? ""),
      providerTransactionId: String(res.transactionId ?? res.transaction_id ?? ref.providerTransactionId),
      amount: res.amount !== undefined ? String(res.amount) : undefined,
      failureReason: typeof (res.failureReason ?? res.message) === "string" ? String(res.failureReason ?? res.message) : undefined,
      raw: res,
    };
  }

  // ------------------------------------------------------------------ webhooks
  verifyWebhook(rawBody: string, headers: HeaderBag): WebhookVerification {
    if (!this.cfg.webhookSecret) return { valid: false, reason: "Webhook secret is not configured (failing closed)" };
    const sigHeader = this.cfg.signatureHeader.toLowerCase();
    const provided = header(headers, sigHeader);
    if (!provided) return { valid: false, reason: `Missing ${sigHeader} header` };

    const tsHeader = sigHeader.replace(/-signature$/, "") + "-timestamp";
    const ts = header(headers, tsHeader);
    let signedPayload = rawBody;
    if (ts) {
      const ms = parseTimestampMs(ts);
      if (ms === null) return { valid: false, reason: "Unreadable timestamp" };
      if (Math.abs(Date.now() - ms) > this.cfg.toleranceSeconds * 1000) return { valid: false, reason: "Timestamp outside tolerance (possible replay)" };
      signedPayload = `${ts}.${rawBody}`;
    }
    const expected = createHmac("sha256", this.cfg.webhookSecret).update(signedPayload).digest("hex");
    const given = provided.replace(/^sha256=/i, "").trim();
    return safeEqualHex(expected, given) ? { valid: true } : { valid: false, reason: "Signature mismatch" };
  }

  parseWebhook(rawBody: string): ParsedWebhook {
    const b = JSON.parse(rawBody) as Record<string, unknown>;
    const pick = (...keys: string[]) => {
      for (const k of keys) if (b[k] !== undefined && b[k] !== null && b[k] !== "") return String(b[k]);
      return null;
    };
    return {
      eventId: pick("eventId", "event_id", "id"),
      reference: pick("reference", "merchantReference", "merchant_reference", "orderReference"),
      providerTransactionId: pick("transactionId", "transaction_id", "txnId"),
      status: mapProviderStatus(b.status ?? b.state),
      amount: pick("amount"),
      failureReason: pick("failureReason", "message") ?? undefined,
      raw: b,
    };
  }

  // ------------------------------------------------------------------ HTTP
  /** Signed JSON request with timeout. Network errors / 5xx are flagged retriable. */
  private async call(method: "GET" | "POST", path: string, body: string | undefined, idempotencyKey: string): Promise<Record<string, unknown>> {
    if (!this.cfg.baseUrl || !this.cfg.apiKey) throw new GatewayError(`${this.providerName} is not configured`, "NOT_CONFIGURED", false);
    const ts = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", this.cfg.apiSecret).update(`${ts}.${body ?? ""}`).digest("hex");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.cfg.timeoutMs);
    try {
      const res = await fetch(this.cfg.baseUrl.replace(/\/$/, "") + path, {
        method,
        body,
        signal: ctrl.signal,
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          authorization: `Bearer ${this.cfg.apiKey}`,
          "x-merchant-id": this.cfg.merchantId,
          "x-timestamp": ts,
          "x-signature": signature,
          "idempotency-key": idempotencyKey,
        },
      });
      const text = await res.text();
      let json: Record<string, unknown> = {};
      try {
        json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        /* non-JSON error page */
      }
      if (!res.ok) {
        const msg = String(json.message ?? json.error ?? `${this.providerName} HTTP ${res.status}`);
        throw new GatewayError(msg, `HTTP_${res.status}`, res.status >= 500 || res.status === 429);
      }
      return json;
    } catch (e) {
      if (e instanceof GatewayError) throw e;
      const aborted = (e as Error).name === "AbortError";
      throw new GatewayError(aborted ? `${this.providerName} timed out` : `${this.providerName} unreachable`, aborted ? "TIMEOUT" : "NETWORK", true);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Mosan — Telemor mobile money (+670 75 / 76). */
export class MosanPaymentAdapter extends MobileMoneyAdapter {
  readonly method: PaymentMethod = "MOSAN";
  readonly displayName = "Mosan (Telemor)";
  protected readonly providerName = "Mosan";
  protected readonly prefixes = MOSAN_PREFIXES;
  protected isValidWallet(e164: string) {
    return isMosanNumber(e164);
  }
}

/** T-Pay — Timor Telecom mobile money (+670 77 / 78). */
export class TPayPaymentAdapter extends MobileMoneyAdapter {
  readonly method: PaymentMethod = "TPAY";
  readonly displayName = "T-Pay (Timor Telecom)";
  protected readonly providerName = "T-Pay";
  protected readonly prefixes = TPAY_PREFIXES;
  protected isValidWallet(e164: string) {
    return isTPayNumber(e164);
  }
}
