import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { GatewayMode, PaymentMethod } from "@jackstl/database";
import { MOSAN_PREFIXES, TPAY_PREFIXES } from "@jackstl/shared";
import { AppConfig } from "../config/app-config";
import { PrismaService } from "../common/prisma/prisma.module";
import { RedisService } from "../common/redis/redis.module";
import { BnctlBankTransferAdapter } from "./adapters/bank-transfer.adapter";
import { MobileMoneyAdapter, MobileMoneyConfig, MosanPaymentAdapter, TPayPaymentAdapter } from "./adapters/mobile-money.adapter";
import type { PaymentGatewayInterface } from "./payment.types";

export const ALL_METHODS: PaymentMethod[] = ["BANK_TRANSFER_BNCTL", "MOSAN", "TPAY"];

interface RowCache {
  isEnabled: boolean;
  mode: GatewayMode | null;
  displayName: string | null;
  sortOrder: number;
}

const toDbMode = (m: "mock" | "sandbox" | "live"): GatewayMode => m.toUpperCase() as GatewayMode;

/**
 * Resolves the effective adapter for a payment method:
 *   mode      = admin override (payment_gateway_configs) → else env (MOSAN_MODE / TPAY_MODE)
 *   secrets   = always from env (never stored in the DB)
 * so Finance/Admin can flip Sandbox ↔ Live from Settings without a redeploy, while credentials
 * stay out of the database.
 */
@Injectable()
export class GatewayRegistry {
  constructor(
    private readonly cfg: AppConfig,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private async rows(): Promise<Record<string, RowCache>> {
    return this.redis.remember("payments:gateway-config", 30, async () => {
      const rows = await this.prisma.paymentGatewayConfig.findMany();
      return Object.fromEntries(rows.map((r) => [r.method, { isEnabled: r.isEnabled, mode: r.mode, displayName: r.displayName, sortOrder: r.sortOrder }]));
    });
  }

  async invalidate() {
    await this.redis.del("payments:gateway-config");
  }

  private envFor(method: "MOSAN" | "TPAY"): Omit<MobileMoneyConfig, "mode"> & { envMode: GatewayMode } {
    const e = this.cfg.env;
    return method === "MOSAN"
      ? { envMode: toDbMode(e.MOSAN_MODE), baseUrl: e.MOSAN_API_BASE_URL, merchantId: e.MOSAN_MERCHANT_ID, apiKey: e.MOSAN_API_KEY, apiSecret: e.MOSAN_API_SECRET, webhookSecret: e.MOSAN_WEBHOOK_SECRET, signatureHeader: e.MOSAN_WEBHOOK_SIGNATURE_HEADER, toleranceSeconds: e.MOSAN_WEBHOOK_TOLERANCE_SECONDS, timeoutMs: e.MOSAN_REQUEST_TIMEOUT_MS }
      : { envMode: toDbMode(e.TPAY_MODE), baseUrl: e.TPAY_API_BASE_URL, merchantId: e.TPAY_MERCHANT_ID, apiKey: e.TPAY_API_KEY, apiSecret: e.TPAY_API_SECRET, webhookSecret: e.TPAY_WEBHOOK_SECRET, signatureHeader: e.TPAY_WEBHOOK_SIGNATURE_HEADER, toleranceSeconds: e.TPAY_WEBHOOK_TOLERANCE_SECONDS, timeoutMs: e.TPAY_REQUEST_TIMEOUT_MS };
  }

  /** True when env holds everything needed to talk to the real API. */
  credentialsPresent(method: PaymentMethod): boolean {
    if (method === "BANK_TRANSFER_BNCTL") return true;
    const c = this.envFor(method);
    return !!(c.baseUrl && c.apiKey && c.apiSecret && c.webhookSecret);
  }

  async effectiveMode(method: PaymentMethod): Promise<GatewayMode> {
    if (method === "BANK_TRANSFER_BNCTL") return "MANUAL";
    return (await this.rows())[method]?.mode ?? this.envFor(method).envMode;
  }

  async isEnabled(method: PaymentMethod): Promise<boolean> {
    return (await this.rows())[method]?.isEnabled ?? true;
  }

  /** Adapter for a method. `forWebhook` skips the enabled check so late callbacks are still processed. */
  async get(method: PaymentMethod, opts: { forWebhook?: boolean } = {}): Promise<PaymentGatewayInterface> {
    if (!opts.forWebhook && !(await this.isEnabled(method))) throw new ServiceUnavailableException({ message: "This payment method is currently unavailable", code: "METHOD_DISABLED" });
    if (method === "BANK_TRANSFER_BNCTL") return new BnctlBankTransferAdapter();
    const mode = await this.effectiveMode(method);
    if (mode !== "MOCK" && !this.credentialsPresent(method))
      throw new ServiceUnavailableException({ message: "This payment method is not configured yet", code: "GATEWAY_NOT_CONFIGURED" });
    const { envMode: _ignored, ...rest } = this.envFor(method);
    const config: MobileMoneyConfig = { ...rest, mode };
    const adapter: MobileMoneyAdapter = method === "MOSAN" ? new MosanPaymentAdapter(config) : new TPayPaymentAdapter(config);
    return adapter;
  }

  /** Public checkout view of the available methods. */
  async publicMethods() {
    const rows = await this.rows();
    const out = [];
    for (const method of ALL_METHODS) {
      const enabled = rows[method]?.isEnabled ?? true;
      const mode = await this.effectiveMode(method);
      const usable = method === "BANK_TRANSFER_BNCTL" || mode === "MOCK" || this.credentialsPresent(method);
      const adapter = usable ? await this.get(method, { forWebhook: true }) : null;
      out.push({
        method,
        displayName: rows[method]?.displayName ?? adapter?.displayName ?? method,
        enabled: enabled && usable,
        sandbox: mode === "MOCK" || mode === "SANDBOX",
        mock: mode === "MOCK",
        requiresPhone: method !== "BANK_TRANSFER_BNCTL",
        phonePrefixes: method === "MOSAN" ? [...MOSAN_PREFIXES] : method === "TPAY" ? [...TPAY_PREFIXES] : [],
        sortOrder: rows[method]?.sortOrder ?? ALL_METHODS.indexOf(method),
      });
    }
    return out.sort((a, b) => a.sortOrder - b.sortOrder);
  }

  /** Active receiving bank account (DB row, falling back to env defaults). */
  async bankAccount() {
    const row = await this.redis.remember("payments:bank-account", 60, () => this.prisma.bankAccount.findFirst({ where: { isActive: true }, orderBy: { updatedAt: "desc" } }));
    if (row) return { bankCode: row.bankCode, bankName: row.bankName, accountName: row.accountName, accountNumber: row.accountNumber, swiftCode: row.swiftCode, instructions: row.instructions };
    const e = this.cfg.env;
    return { bankCode: "BNCTL", bankName: e.BNCTL_BANK_NAME, accountName: e.BNCTL_ACCOUNT_NAME, accountNumber: e.BNCTL_ACCOUNT_NUMBER, swiftCode: e.BNCTL_SWIFT_CODE ?? null, instructions: e.BNCTL_INSTRUCTIONS };
  }

  async invalidateBank() {
    await this.redis.del("payments:bank-account");
  }
}
