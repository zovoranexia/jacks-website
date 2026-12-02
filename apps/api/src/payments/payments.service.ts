import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, UnauthorizedException,
} from "@nestjs/common";
import QRCode from "qrcode";
import { EventSource, Payment, PaymentMethod, PaymentStatus, Prisma } from "@jackstl/database";
import { diliBusinessDate, normalizeTlPhone } from "@jackstl/shared";
import { AppConfig } from "../config/app-config";
import { Db, PrismaService, Tx } from "../common/prisma/prisma.module";
import { AuthUser } from "../common/decorators";
import { D, sha256Hex } from "../common/helpers";
import { sniffMime, StorageService } from "../storage/storage.service";
import { MailService } from "../mail/mail.module";
import { AuditService } from "../audit/audit.module";
import { Actor, OrderAccessService, OrderLifecycleService } from "../orders/order-core.module";
import { GatewayRegistry } from "./gateway.registry";
import { GatewayError, GatewayPaymentStatus, HeaderBag } from "./payment.types";

const TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  PENDING: ["AWAITING_VERIFICATION", "PAID", "FAILED", "EXPIRED", "CANCELLED"],
  AWAITING_VERIFICATION: ["PAID", "REJECTED", "CANCELLED"],
  REJECTED: ["AWAITING_VERIFICATION", "CANCELLED", "EXPIRED"],
  FAILED: ["PAID"], // gateway said "paid" after we recorded a failure (e.g. timeout during initiation)
  EXPIRED: ["PAID"], // late success callback
  PAID: ["REFUNDED", "PARTIALLY_REFUNDED"],
  PARTIALLY_REFUNDED: ["REFUNDED"],
  REFUNDED: [],
  CANCELLED: [],
};
/** Only the gateway (or an admin) may resurrect a FAILED/EXPIRED payment. */
const REVIVE_SOURCES: EventSource[] = ["WEBHOOK", "POLLING", "ADMIN"];

const MAX_PROOFS_PER_PAYMENT = 5;
const REDACTED_HEADERS = new Set(["authorization", "cookie", "proxy-authorization", "x-api-key"]);

export interface TransitionOpts {
  note?: string;
  actor?: Actor | null;
  metadata?: Prisma.InputJsonValue;
  fields?: Prisma.PaymentUncheckedUpdateInput;
  /** throw 409 instead of silently ignoring a disallowed transition */
  strict?: boolean;
}

export interface GatewayResult {
  status: GatewayPaymentStatus;
  amount?: string | null;
  providerTransactionId?: string | null;
  providerStatus?: string;
  failureReason?: string;
  raw?: unknown;
}

const maskPhone = (p: string | null) => (p ? `${p.slice(0, 6)}••••${p.slice(-2)}` : null);

@Injectable()
export class PaymentsService {
  private readonly log = new Logger("Payments");

  constructor(
    private readonly prisma: PrismaService,
    private readonly cfg: AppConfig,
    private readonly registry: GatewayRegistry,
    private readonly lifecycle: OrderLifecycleService,
    private readonly access: OrderAccessService,
    private readonly storage: StorageService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
  ) {}

  // =================================================================== state machine
  /**
   * The ONE place a payment changes status. Row-locks the payment (webhook, poller and admin may race),
   * validates the transition, appends a PaymentEvent, mirrors status onto the order and, on PAID,
   * runs the order side effects (stock sale + reward points) in the same transaction.
   */
  async transition(tx: Tx, paymentId: string, to: PaymentStatus, source: EventSource, opts: TransitionOpts = {}) {
    await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId}::uuid FOR UPDATE`;
    const current = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (current.status === to) return { changed: false, payment: current };

    const allowed = TRANSITIONS[current.status].includes(to) && !((current.status === "FAILED" || current.status === "EXPIRED") && !REVIVE_SOURCES.includes(source));
    if (!allowed) {
      if (opts.strict) throw new ConflictException({ message: `Payment is ${current.status}; cannot move to ${to}`, code: "INVALID_PAYMENT_TRANSITION" });
      return { changed: false, payment: current };
    }
    const payment = await tx.payment.update({
      where: { id: paymentId },
      data: { ...opts.fields, status: to, ...(to === "PAID" ? { paidAt: new Date(), failureCode: null, failureReason: null } : {}) },
    });
    await tx.paymentEvent.create({
      data: { paymentId, fromStatus: current.status, toStatus: to, source, note: opts.note, metadata: opts.metadata, actorId: opts.actor?.id },
    });

    if (to === "PAID") {
      await this.lifecycle.markPaid(tx, current.orderId, opts.actor ?? null);
    } else {
      // only the most recent payment drives the order's displayed payment status
      const latest = await tx.payment.findFirst({ where: { orderId: current.orderId }, orderBy: { createdAt: "desc" }, select: { id: true } });
      if (latest?.id === paymentId) await tx.order.updateMany({ where: { id: current.orderId, status: { not: "CANCELLED" } }, data: { paymentStatus: to } });
    }
    return { changed: true, payment };
  }

  private async notifyPaid(orderId: string) {
    const o = await this.prisma.order.findUnique({ where: { id: orderId }, select: { customerEmail: true, orderNumber: true, status: true } });
    if (o && o.status !== "CANCELLED") await this.mail.sendPaymentConfirmed(o.customerEmail, o.orderNumber);
  }

  // =================================================================== creation / initiation
  /** Create the Payment row (inside the order transaction). Reference == orderNumber for the first attempt. */
  async createForOrder(
    tx: Tx,
    order: { id: string; orderNumber: string; grandTotal: Prisma.Decimal },
    method: PaymentMethod,
    opts: { customerPhone?: string | null; idempotencyKey?: string | null; mode?: Payment["mode"] } = {},
  ) {
    const now = new Date();
    const count = await tx.payment.count({ where: { orderId: order.id } });
    const mobile = method !== "BANK_TRANSFER_BNCTL";
    const ttlMin = mobile ? this.cfg.env.PAYMENT_MOBILE_TTL_MINUTES : this.cfg.env.PAYMENT_PENDING_TTL_MINUTES;
    const mode = opts.mode ?? (await this.registry.effectiveMode(method));
    const payment = await tx.payment.create({
      data: {
        orderId: order.id, method, mode, status: "PENDING", amount: order.grandTotal,
        reference: count === 0 ? order.orderNumber : `${order.orderNumber}-${count + 1}`,
        idempotencyKey: opts.idempotencyKey ?? null, customerPhone: opts.customerPhone ?? null,
        expiresAt: new Date(now.getTime() + ttlMin * 60_000), businessDate: diliBusinessDate(now),
      },
    });
    await tx.paymentEvent.create({ data: { paymentId: payment.id, fromStatus: null, toStatus: "PENDING", source: "SYSTEM", note: `Created (${method}, ${mode})` } });
    return payment;
  }

  /** Talk to the gateway (outside any DB transaction). A gateway failure marks the payment FAILED — the order stays payable. */
  async initiate(paymentId: string): Promise<{ payment: Payment; error?: { code: string; message: string; retriable: boolean } }> {
    const payment = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { order: true } });
    const adapter = await this.registry.get(payment.method);
    try {
      const out = await adapter.initiate({
        paymentId, reference: payment.reference, orderNumber: payment.order.orderNumber, amount: payment.amount.toFixed(2),
        description: `Jack's of Timor-Leste order ${payment.order.orderNumber}`, customerPhone: payment.customerPhone,
        callbackUrl: `${this.cfg.env.PAYMENT_WEBHOOK_BASE_URL.replace(/\/$/, "")}/${payment.method.toLowerCase()}`,
      });
      const updated = await this.prisma.payment.update({
        where: { id: paymentId },
        data: {
          providerTransactionId: out.providerTransactionId, providerStatus: out.providerStatus, checkoutUrl: out.checkoutUrl, qrPayload: out.qrPayload,
          providerResponse: (out.raw ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
      await this.prisma.paymentEvent.create({ data: { paymentId, fromStatus: "PENDING", toStatus: "PENDING", source: "SYSTEM", note: `Initiated with ${adapter.displayName} (${adapter.mode})` } });
      return { payment: updated };
    } catch (e) {
      const ge = e instanceof GatewayError ? e : new GatewayError((e as Error).message, "UNKNOWN", false);
      this.log.warn(`Initiate ${payment.reference} failed: ${ge.code} ${ge.message}`);
      const failed = await this.prisma.$transaction((tx) =>
        this.transition(tx, paymentId, "FAILED", "SYSTEM", { note: `Initiation failed: ${ge.message}`, fields: { failureCode: ge.code, failureReason: ge.message.slice(0, 300) } }),
      );
      return { payment: failed.payment, error: { code: ge.code, message: ge.message, retriable: ge.retriable } };
    }
  }

  /** Start a new payment attempt on an unpaid order (different method, or retry after failure/expiry). */
  async retry(orderNumber: string, method: PaymentMethod, rawPhone: string | undefined, user: AuthUser | undefined, orderToken: string | undefined) {
    const order = await this.prisma.order.findUnique({ where: { orderNumber }, include: { payments: true } });
    if (!order) throw new NotFoundException("Order not found");
    await this.access.assertAccess(order, user, orderToken);
    if (order.status !== "PENDING") throw new ConflictException({ message: "This order can no longer be paid", code: "ORDER_NOT_PAYABLE" });
    if (order.payments.some((p) => p.status === "PAID" || p.status === "AWAITING_VERIFICATION"))
      throw new ConflictException({ message: "A payment is already awaiting confirmation for this order", code: "PAYMENT_IN_PROGRESS" });
    if (order.grandTotal.lessThanOrEqualTo(0)) throw new BadRequestException("Nothing to pay");

    const adapter = await this.registry.get(method);
    const phone = adapter.requiresPhone ? normalizeTlPhone(rawPhone) : null;
    if (adapter.requiresPhone) {
      const err = adapter.validatePayerPhone(phone);
      if (err) throw new BadRequestException({ message: err, code: "INVALID_WALLET_NUMBER" });
    }
    const payment = await this.prisma.$transaction(async (tx) => {
      // supersede older unfinished attempts
      for (const p of order.payments.filter((x) => x.status === "PENDING" || x.status === "REJECTED"))
        await this.transition(tx, p.id, "CANCELLED", "CUSTOMER", { note: "Superseded by a new payment attempt" });
      const created = await this.createForOrder(tx, order, method, { customerPhone: phone });
      await tx.order.update({ where: { id: order.id }, data: { paymentMethod: method, paymentStatus: "PENDING" } });
      return created;
    });
    const { payment: initiated, error } = await this.initiate(payment.id);
    return { payment: await this.view(initiated.id), error };
  }

  // =================================================================== customer-facing views
  private async loadForAccess(paymentId: string, user: AuthUser | undefined, token: string | undefined) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { order: true } });
    if (!payment) throw new NotFoundException("Payment not found");
    await this.access.assertAccess(payment.order, user, token);
    return payment;
  }

  async viewForCustomer(paymentId: string, user: AuthUser | undefined, token: string | undefined) {
    await this.loadForAccess(paymentId, user, token);
    return this.view(paymentId);
  }

  /** Everything the storefront needs to show "how do I pay / where are we". */
  async view(paymentId: string) {
    const p = await this.prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { order: { select: { status: true, orderNumber: true } }, proofs: { orderBy: { createdAt: "desc" }, select: { id: true, status: true, createdAt: true, reviewNote: true, originalFilename: true } } },
    });
    const base = {
      id: p.id, orderNumber: p.order.orderNumber, method: p.method, status: p.status, amount: p.amount.toFixed(2), reference: p.reference,
      expiresAt: p.expiresAt, paidAt: p.paidAt, failureReason: p.failureReason,
    };
    if (p.method === "BANK_TRANSFER_BNCTL") {
      const bank = await this.registry.bankAccount();
      return {
        ...base,
        instructions: {
          type: "BANK_TRANSFER", ...bank, reference: p.reference, amount: p.amount.toFixed(2), currency: "USD",
          canUploadProof: ["PENDING", "REJECTED"].includes(p.status) && p.order.status === "PENDING" && p.proofs.length < MAX_PROOFS_PER_PAYMENT,
        },
        proofs: p.proofs,
      };
    }
    const mock = p.mode === "MOCK";
    return {
      ...base,
      instructions: {
        type: "MOBILE_MONEY", provider: p.method, phone: maskPhone(p.customerPhone), mock, checkoutUrl: p.checkoutUrl,
        qrDataUrl: mock && p.qrPayload ? await QRCode.toDataURL(p.qrPayload, { margin: 1, width: 256 }) : null,
        canConfirmManually: mock && p.status === "PENDING",
        autoApprove: mock && this.cfg.mockAutoApprove,
      },
    };
  }

  // =================================================================== BNCTL slip upload
  async submitProof(
    paymentId: string, file: Express.Multer.File | undefined,
    meta: { senderName?: string; senderBankRef?: string; amountClaimed?: string; transferredAt?: string; note?: string },
    user: AuthUser | undefined, token: string | undefined,
  ) {
    const payment = await this.loadForAccess(paymentId, user, token);
    if (payment.method !== "BANK_TRANSFER_BNCTL") throw new BadRequestException("Only bank-transfer payments take a payment slip");
    if (payment.order.status !== "PENDING") throw new ConflictException("This order is no longer awaiting payment");
    if (!["PENDING", "REJECTED"].includes(payment.status)) throw new ConflictException({ message: `Payment is ${payment.status}`, code: "PROOF_NOT_ALLOWED" });
    if (!file) throw new BadRequestException("Upload your slip as a file (field name: file)");
    if (file.size > this.cfg.env.UPLOAD_MAX_RECEIPT_BYTES) throw new BadRequestException("File is too large");
    const kind = sniffMime(file.buffer);
    if (!kind) throw new BadRequestException("Only JPEG, PNG, WebP images or PDF files are accepted");
    if ((await this.prisma.bankTransferProof.count({ where: { paymentId } })) >= MAX_PROOFS_PER_PAYMENT)
      throw new ConflictException("Too many uploads for this payment — please contact support");

    const hash = sha256Hex(file.buffer);
    if (await this.prisma.bankTransferProof.findFirst({ where: { sha256: hash, status: "APPROVED" } }))
      throw new ConflictException({ message: "This slip has already been used for another payment", code: "DUPLICATE_SLIP" });

    let claimed: Prisma.Decimal | null = null;
    if (meta.amountClaimed) {
      if (!/^\d{1,8}(\.\d{1,2})?$/.test(meta.amountClaimed)) throw new BadRequestException("amountClaimed must be a USD amount");
      claimed = D(meta.amountClaimed);
    }
    let transferredAt: Date | null = null;
    if (meta.transferredAt) {
      transferredAt = new Date(meta.transferredAt);
      if (Number.isNaN(transferredAt.getTime())) throw new BadRequestException("transferredAt is not a valid date");
    }
    const key = `proofs/${payment.order.orderNumber}/${hash.slice(0, 16)}-${Date.now()}.${kind.ext}`;
    await this.storage.put("private", key, file.buffer, kind.mime);
    const actor = user ? { id: user.id, role: user.role } : null;
    const proof = await this.prisma.$transaction(async (tx) => {
      const created = await tx.bankTransferProof.create({
        data: {
          paymentId, storageKey: key, originalFilename: (file.originalname ?? "slip").slice(0, 200), mimeType: kind.mime, sizeBytes: file.size, sha256: hash,
          senderName: meta.senderName?.slice(0, 120), senderBankRef: meta.senderBankRef?.slice(0, 120), amountClaimed: claimed, transferredAt,
          customerNote: meta.note?.slice(0, 500), uploadedById: user?.id,
        },
      });
      await this.transition(tx, paymentId, "AWAITING_VERIFICATION", "CUSTOMER", { note: "Payment slip uploaded", actor, metadata: { proofId: created.id } });
      return created;
    });
    return { proofId: proof.id, payment: await this.view(paymentId) };
  }

  // =================================================================== MOCK mode (local dev / pre-credentials)
  /** Customer types the wallet transaction id. Auto-approves in dev; in production it goes to Finance for manual verification. */
  async confirmMock(paymentId: string, transactionId: string, user: AuthUser | undefined, token: string | undefined) {
    const payment = await this.loadForAccess(paymentId, user, token);
    if (payment.method === "BANK_TRANSFER_BNCTL" || payment.mode !== "MOCK") throw new ForbiddenException("Manual confirmation is only available in MOCK mode");
    if (payment.status !== "PENDING") throw new ConflictException({ message: `Payment is ${payment.status}`, code: "NOT_PENDING" });
    if (!/^[A-Za-z0-9._-]{4,64}$/.test(transactionId)) throw new BadRequestException("Enter the transaction ID from your wallet confirmation");
    const actor = user ? { id: user.id, role: user.role } : null;
    const to: PaymentStatus = this.cfg.mockAutoApprove ? "PAID" : "AWAITING_VERIFICATION";
    try {
      const res = await this.prisma.$transaction((tx) =>
        this.transition(tx, paymentId, to, "CUSTOMER", {
          note: this.cfg.mockAutoApprove ? "MOCK: auto-approved transaction id" : "MOCK: transaction id submitted for manual verification",
          actor, fields: { providerTransactionId: transactionId, providerStatus: "MOCK_CONFIRMED" }, strict: true,
        }),
      );
      if (res.changed && to === "PAID") void this.notifyPaid(payment.orderId);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ConflictException("That transaction ID has already been used");
      throw e;
    }
    return this.view(paymentId);
  }

  // =================================================================== gateway results (webhook + polling)
  async applyGatewayResult(paymentId: string, r: GatewayResult, source: EventSource) {
    const out = await this.prisma.$transaction(async (tx) => {
      const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      const fields: Prisma.PaymentUncheckedUpdateInput = {
        ...(r.providerTransactionId ? { providerTransactionId: r.providerTransactionId } : {}),
        ...(r.providerStatus ? { providerStatus: r.providerStatus } : {}),
      };
      if (r.status === "PENDING") {
        if (Object.keys(fields).length) await tx.payment.update({ where: { id: paymentId }, data: fields });
        return { changed: false, mismatch: false };
      }
      if (r.status === "PAID") {
        if (r.amount && !D(r.amount).equals(p.amount)) {
          // never auto-credit a wrong amount: park it for Finance
          const t = await this.transition(tx, paymentId, "AWAITING_VERIFICATION", source, {
            note: `Amount mismatch: gateway reported ${r.amount}, expected ${p.amount.toFixed(2)}`, fields,
            metadata: { reportedAmount: r.amount, expectedAmount: p.amount.toFixed(2) },
          });
          return { changed: t.changed, mismatch: true };
        }
        const t = await this.transition(tx, paymentId, "PAID", source, { note: `Confirmed by ${source.toLowerCase()}`, fields });
        return { changed: t.changed, mismatch: false, paid: t.changed };
      }
      const to: PaymentStatus = r.status === "FAILED" ? "FAILED" : "EXPIRED";
      const t = await this.transition(tx, paymentId, to, source, {
        note: r.failureReason ?? `Gateway reported ${r.status.toLowerCase()}`,
        fields: { ...fields, ...(to === "FAILED" ? { failureCode: "GATEWAY_DECLINED", failureReason: r.failureReason?.slice(0, 300) } : {}) },
      });
      return { changed: t.changed, mismatch: false };
    });
    if ((out as { paid?: boolean }).paid) {
      const p = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { orderId: true } });
      void this.notifyPaid(p.orderId);
    }
    return out;
  }

  /** Ask the gateway where a payment stands (customer "I've paid" button + background poller). */
  async poll(paymentId: string, source: EventSource = "POLLING") {
    const p = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (p.method === "BANK_TRANSFER_BNCTL" || !["PENDING", "FAILED", "EXPIRED"].includes(p.status)) return p;
    const adapter = await this.registry.get(p.method, { forWebhook: true });
    await this.prisma.payment.update({ where: { id: paymentId }, data: { lastPolledAt: new Date(), pollCount: { increment: 1 } } });
    try {
      const st = await adapter.getStatus({ reference: p.reference, providerTransactionId: p.providerTransactionId });
      await this.applyGatewayResult(paymentId, st, source);
    } catch (e) {
      this.log.warn(`Poll ${p.reference} failed: ${(e as Error).message}`);
    }
    return this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  }

  async refreshForCustomer(paymentId: string, user: AuthUser | undefined, token: string | undefined) {
    await this.loadForAccess(paymentId, user, token);
    await this.poll(paymentId, "POLLING");
    return this.view(paymentId);
  }

  // =================================================================== webhooks
  /**
   * 1. verify the signature over the EXACT raw body  2. persist the raw callback (always, even if invalid)
   * 3. dedupe on the provider's event id  4. locate the payment  5. apply the result idempotently.
   * Returns quickly; unknown references are acknowledged (200) so providers stop retrying.
   */
  async handleWebhook(provider: "MOSAN" | "TPAY", rawBody: string, headers: HeaderBag, ip: string | undefined) {
    const adapter = await this.registry.get(provider, { forWebhook: true });
    const verification = adapter.verifyWebhook(rawBody, headers);
    let parsed: ReturnType<typeof adapter.parseWebhook> | null = null;
    let parseError: string | null = null;
    if (verification.valid) {
      try {
        parsed = adapter.parseWebhook(rawBody);
      } catch (e) {
        parseError = `Malformed payload: ${(e as Error).message}`;
      }
    }
    let payload: Prisma.InputJsonValue | undefined;
    try {
      payload = JSON.parse(rawBody) as Prisma.InputJsonValue;
    } catch {
      payload = undefined;
    }
    const safeHeaders = Object.fromEntries(Object.entries(headers).filter(([k]) => !REDACTED_HEADERS.has(k.toLowerCase()))) as Prisma.InputJsonValue;
    const base = { provider, signatureValid: verification.valid, headers: safeHeaders, rawBody: rawBody.slice(0, 100_000), payload, ipAddress: ip };

    // Only signature-valid events may claim an eventId, so an attacker can't "burn" real event ids.
    let log;
    try {
      log = await this.prisma.webhookLog.create({ data: { ...base, externalEventId: verification.valid ? parsed?.eventId ?? null : null } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        await this.prisma.webhookLog.create({ data: { ...base, externalEventId: null, processingStatus: "IGNORED", processingError: "Duplicate event id", processedAt: new Date() } });
        return { ok: true, duplicate: true };
      }
      throw e;
    }
    const finish = (status: "PROCESSED" | "IGNORED" | "FAILED", error?: string, paymentId?: string) =>
      this.prisma.webhookLog.update({ where: { id: log.id }, data: { processingStatus: status, processingError: error, paymentId, processedAt: new Date() } });

    if (!verification.valid) {
      await finish("FAILED", `Rejected: ${verification.reason}`);
      throw new UnauthorizedException("Invalid webhook signature");
    }
    if (!parsed) {
      await finish("FAILED", parseError ?? "Unparseable payload");
      throw new BadRequestException("Malformed webhook payload");
    }
    const payment = await this.prisma.payment.findFirst({
      where: {
        method: provider,
        OR: [...(parsed.reference ? [{ reference: parsed.reference }] : []), ...(parsed.providerTransactionId ? [{ providerTransactionId: parsed.providerTransactionId }] : [])],
      },
    });
    if (!payment) {
      await finish("IGNORED", "No matching payment");
      return { ok: true, ignored: true };
    }
    try {
      const out = await this.applyGatewayResult(payment.id, {
        status: parsed.status, amount: parsed.amount, providerTransactionId: parsed.providerTransactionId, providerStatus: String((parsed.raw as Record<string, unknown>)?.status ?? ""),
        failureReason: parsed.failureReason, raw: parsed.raw,
      }, "WEBHOOK");
      await finish(out.changed || parsed.status === "PENDING" ? "PROCESSED" : "IGNORED", out.changed ? (out.mismatch ? "Amount mismatch — sent to manual verification" : undefined) : "No state change (already final)", payment.id);
    } catch (e) {
      await finish("FAILED", (e as Error).message.slice(0, 500), payment.id);
      throw e;
    }
    return { ok: true };
  }

  // =================================================================== background jobs
  /** Mobile-money attempts past their TTL are closed (the order stays payable by another method). */
  async expireStalePayments() {
    const stale = await this.prisma.payment.findMany({
      where: { status: "PENDING", method: { in: ["MOSAN", "TPAY"] }, expiresAt: { lt: new Date() } },
      select: { id: true }, take: 200,
    });
    for (const s of stale) await this.prisma.$transaction((tx) => this.transition(tx, s.id, "EXPIRED", "SYSTEM", { note: "Payment window elapsed" }));
    return stale.length;
  }

  /** Reconcile payments whose webhook never arrived. */
  async pollOpenMobilePayments() {
    const candidates = await this.prisma.payment.findMany({
      where: {
        status: "PENDING", method: { in: ["MOSAN", "TPAY"] }, mode: { in: ["SANDBOX", "LIVE"] }, providerTransactionId: { not: null },
        expiresAt: { gt: new Date() }, OR: [{ lastPolledAt: null }, { lastPolledAt: { lt: new Date(Date.now() - 30_000) } }],
      },
      select: { id: true }, take: 50,
    });
    for (const c of candidates) await this.poll(c.id, "POLLING");
    return candidates.length;
  }

  // helper used by the admin service
  async lockedTransition(paymentId: string, to: PaymentStatus, source: EventSource, opts: TransitionOpts, db?: Db) {
    if (db) return this.transition(db as Tx, paymentId, to, source, opts);
    return this.prisma.$transaction((tx) => this.transition(tx, paymentId, to, source, opts));
  }
}
