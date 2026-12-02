import type { GatewayMode, PaymentMethod } from "@jackstl/database";
import type {
  HeaderBag, InitiateInput, InitiateOutput, ParsedWebhook, PaymentGatewayInterface, StatusOutput, WebhookVerification,
} from "../payment.types";

/**
 * BNCTL bank transfer. There is no API: the customer transfers with the order reference as the memo
 * and uploads the slip; Finance verifies it in the Backoffice. So `initiate` is a no-op, status is
 * always PENDING from the gateway's point of view, and there are no webhooks.
 */
export class BnctlBankTransferAdapter implements PaymentGatewayInterface {
  readonly method: PaymentMethod = "BANK_TRANSFER_BNCTL";
  readonly mode: GatewayMode = "MANUAL";
  readonly displayName = "Bank transfer (BNCTL)";
  readonly requiresPhone = false;

  validatePayerPhone(): string | null {
    return null;
  }

  async initiate(input: InitiateInput): Promise<InitiateOutput> {
    return { providerTransactionId: undefined, providerStatus: "AWAITING_TRANSFER", raw: { reference: input.reference } };
  }

  async getStatus(): Promise<StatusOutput> {
    return { status: "PENDING", providerStatus: "AWAITING_VERIFICATION" };
  }

  verifyWebhook(_rawBody: string, _headers: HeaderBag): WebhookVerification {
    return { valid: false, reason: "Bank transfers have no webhooks" };
  }

  parseWebhook(): ParsedWebhook {
    throw new Error("Bank transfers have no webhooks");
  }
}
