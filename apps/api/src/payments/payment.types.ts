import type { GatewayMode, PaymentMethod } from "@jackstl/database";

/** Provider-neutral outcome of a payment attempt. */
export type GatewayPaymentStatus = "PENDING" | "PAID" | "FAILED" | "EXPIRED";

export type HeaderBag = Record<string, string | string[] | undefined>;

export interface InitiateInput {
  paymentId: string;
  /** Our unique reference (JCK-YYYYMMDD-XXXX[-n]) — what the gateway echoes back in callbacks */
  reference: string;
  orderNumber: string;
  /** "12.50" */
  amount: string;
  description: string;
  /** E.164 payer wallet number (mobile money only) */
  customerPhone?: string | null;
  callbackUrl: string;
}

export interface InitiateOutput {
  providerTransactionId?: string;
  providerStatus?: string;
  checkoutUrl?: string;
  /** Payload to render as a QR code (MOCK mode / deep links) */
  qrPayload?: string;
  raw?: unknown;
}

export interface StatusOutput {
  status: GatewayPaymentStatus;
  providerTransactionId?: string;
  providerStatus?: string;
  amount?: string;
  failureReason?: string;
  raw?: unknown;
}

export interface WebhookVerification {
  valid: boolean;
  reason?: string;
}

export interface ParsedWebhook {
  /** Provider event id → idempotency key */
  eventId: string | null;
  reference: string | null;
  providerTransactionId: string | null;
  status: GatewayPaymentStatus;
  amount: string | null;
  failureReason?: string;
  raw: unknown;
}

/**
 * Every payment method sits behind this interface so the rest of the system never knows which
 * provider (or which mode — MANUAL / MOCK / SANDBOX / LIVE) it is talking to.
 */
export interface PaymentGatewayInterface {
  readonly method: PaymentMethod;
  readonly mode: GatewayMode;
  readonly displayName: string;
  /** Mobile-money adapters require a payer wallet number */
  readonly requiresPhone: boolean;
  /** Returns an error message when the number can't be used with this wallet */
  validatePayerPhone(e164: string | null | undefined): string | null;
  initiate(input: InitiateInput): Promise<InitiateOutput>;
  getStatus(ref: { reference: string; providerTransactionId?: string | null }): Promise<StatusOutput>;
  verifyWebhook(rawBody: string, headers: HeaderBag): WebhookVerification;
  parseWebhook(rawBody: string): ParsedWebhook;
}

export class GatewayError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    /** safe to retry (network/timeouts/5xx) */
    public readonly retriable = false,
  ) {
    super(message);
  }
}
