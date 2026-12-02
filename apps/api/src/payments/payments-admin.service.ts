import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@jackstl/database";
import { AppConfig } from "../config/app-config";
import { PrismaService } from "../common/prisma/prisma.module";
import { AuthUser } from "../common/decorators";
import { D, money, pageArgs, pageMeta } from "../common/helpers";
import { StorageService } from "../storage/storage.service";
import { MailService } from "../mail/mail.module";
import { AuditService } from "../audit/audit.module";
import { ALL_METHODS, GatewayRegistry } from "./gateway.registry";
import { PaymentsService } from "./payments.service";
import type { PaymentListQuery, ProofListQuery, RefundDto, UpdateBankAccountDto, UpdateGatewayDto, WebhookLogQuery } from "./payments.dto";

const dateRange = (from?: string, to?: string) =>
  from || to
    ? { ...(from ? { gte: new Date(`${from}T00:00:00Z`) } : {}), ...(to ? { lte: new Date(`${to}T00:00:00Z`) } : {}) }
    : undefined;

@Injectable()
export class PaymentsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly registry: GatewayRegistry,
    private readonly storage: StorageService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly cfg: AppConfig,
  ) {}

  // =================================================================== payments
  async list(q: PaymentListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.PaymentWhereInput = {
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.method ? { method: q.method as never } : {}),
      ...(dateRange(q.from, q.to) ? { businessDate: dateRange(q.from, q.to) } : {}),
      ...(q.q ? { OR: [{ reference: { contains: q.q, mode: "insensitive" } }, { providerTransactionId: { contains: q.q, mode: "insensitive" } }, { order: { customerEmail: { contains: q.q, mode: "insensitive" } } }] } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where, skip, take, orderBy: { createdAt: "desc" },
        include: { order: { select: { orderNumber: true, customerName: true, status: true } }, _count: { select: { proofs: true } } },
      }),
    ]);
    return {
      items: rows.map((p) => ({
        id: p.id, reference: p.reference, method: p.method, mode: p.mode, status: p.status, amount: money(p.amount), providerTransactionId: p.providerTransactionId,
        customerPhone: p.customerPhone, createdAt: p.createdAt, paidAt: p.paidAt, businessDate: p.businessDate, failureReason: p.failureReason,
        order: p.order, proofCount: p._count.proofs,
      })),
      meta: pageMeta(total, page, pageSize),
    };
  }

  async detail(id: string) {
    const p = await this.prisma.payment.findUnique({
      where: { id },
      include: { order: { select: { id: true, orderNumber: true, status: true, grandTotal: true, customerName: true, customerEmail: true } }, events: { orderBy: { createdAt: "asc" } }, refunds: true, proofs: { select: { id: true, status: true, createdAt: true } } },
    });
    if (!p) throw new NotFoundException("Payment not found");
    return { ...p, amount: money(p.amount), order: { ...p.order, grandTotal: money(p.order.grandTotal) }, refunds: p.refunds.map((r) => ({ ...r, amount: money(r.amount) })), providerResponse: undefined };
  }

  // =================================================================== BNCTL slip verification queue
  private async proofView(proof: Prisma.BankTransferProofGetPayload<{ include: { payment: { include: { order: { include: { items: { select: { quantity: true } } } } } }; reviewedBy: { select: { firstName: true; lastName: true } } } }>) {
    const dupes = await this.prisma.bankTransferProof.count({ where: { sha256: proof.sha256, NOT: { id: proof.id } } });
    const o = proof.payment.order;
    return {
      id: proof.id, status: proof.status, createdAt: proof.createdAt, originalFilename: proof.originalFilename, mimeType: proof.mimeType, sizeBytes: proof.sizeBytes,
      senderName: proof.senderName, senderBankRef: proof.senderBankRef, amountClaimed: money(proof.amountClaimed), transferredAt: proof.transferredAt, customerNote: proof.customerNote,
      /** short-lived signed URL (private bucket) for the side-by-side preview */
      url: await this.storage.signedUrl(proof.storageKey), urlExpiresInSeconds: this.cfg.env.S3_SIGNED_URL_TTL_SECONDS,
      reviewedAt: proof.reviewedAt, reviewNote: proof.reviewNote, reviewedBy: proof.reviewedBy ? `${proof.reviewedBy.firstName} ${proof.reviewedBy.lastName}` : null,
      payment: { id: proof.payment.id, reference: proof.payment.reference, status: proof.payment.status, amount: money(proof.payment.amount) },
      order: {
        id: o.id, orderNumber: o.orderNumber, status: o.status, grandTotal: money(o.grandTotal), customerName: o.customerName, customerEmail: o.customerEmail,
        customerPhone: o.customerPhone, placedAt: o.placedAt, itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
      },
      flags: {
        amountMismatch: proof.amountClaimed ? !proof.amountClaimed.equals(proof.payment.amount) : null,
        slipReusedElsewhere: dupes > 0,
      },
    };
  }

  private readonly proofInclude = {
    payment: { include: { order: { include: { items: { select: { quantity: true } } } } } },
    reviewedBy: { select: { firstName: true, lastName: true } },
  } as const;

  async listProofs(q: ProofListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.BankTransferProofWhereInput = q.status ? { status: q.status as never } : {};
    const [total, rows] = await Promise.all([
      this.prisma.bankTransferProof.count({ where }),
      this.prisma.bankTransferProof.findMany({ where, skip, take, orderBy: { createdAt: q.status === "SUBMITTED" ? "asc" : "desc" }, include: this.proofInclude }),
    ]);
    return { items: await Promise.all(rows.map((r) => this.proofView(r))), meta: pageMeta(total, page, pageSize) };
  }

  async getProof(id: string) {
    const p = await this.prisma.bankTransferProof.findUnique({ where: { id }, include: this.proofInclude });
    if (!p) throw new NotFoundException("Slip not found");
    return this.proofView(p);
  }

  async reviewProof(id: string, decision: "APPROVED" | "REJECTED", note: string | undefined, actor: AuthUser) {
    const proof = await this.prisma.bankTransferProof.findUnique({ where: { id }, include: { payment: { include: { order: true } } } });
    if (!proof) throw new NotFoundException("Slip not found");
    if (proof.status !== "SUBMITTED") throw new ConflictException({ message: `This slip was already ${proof.status.toLowerCase()}`, code: "ALREADY_REVIEWED" });
    if (decision === "APPROVED" && (await this.prisma.bankTransferProof.findFirst({ where: { sha256: proof.sha256, status: "APPROVED" } })))
      throw new ConflictException({ message: "This exact slip was already approved for another payment", code: "DUPLICATE_SLIP" });

    await this.prisma.$transaction(async (tx) => {
      // Lock payment first so two reviewers can't both act on the same slip.
      const t = await this.payments.transition(tx, proof.paymentId, decision === "APPROVED" ? "PAID" : "REJECTED", "ADMIN", {
        note: `Slip ${decision.toLowerCase()}${note ? `: ${note}` : ""}`, actor: { id: actor.id, role: actor.role }, metadata: { proofId: id }, strict: true,
      });
      // Re-check under the payment lock: a concurrent reviewer may have decided first (rolls everything back).
      const fresh = await tx.bankTransferProof.findUniqueOrThrow({ where: { id } });
      if (fresh.status !== "SUBMITTED") throw new ConflictException({ message: `This slip was already ${fresh.status.toLowerCase()}`, code: "ALREADY_REVIEWED" });
      await tx.bankTransferProof.update({ where: { id }, data: { status: decision, reviewedById: actor.id, reviewedAt: new Date(), reviewNote: note } });
      await this.audit.record({
        actor, action: decision === "APPROVED" ? "payment.proof.approve" : "payment.proof.reject", entityType: "Payment", entityId: proof.paymentId,
        before: { paymentStatus: proof.payment.status }, after: { paymentStatus: t.payment.status, note, orderNumber: proof.payment.order.orderNumber },
      }, tx);
    });
    if (decision === "APPROVED") await this.mail.sendPaymentConfirmed(proof.payment.order.customerEmail, proof.payment.order.orderNumber);
    else await this.mail.sendPaymentRejected(proof.payment.order.customerEmail, proof.payment.order.orderNumber, note);
    return this.getProof(id);
  }

  // =================================================================== manual verification of non-bank payments (MOCK / amount mismatch)
  async manualDecision(paymentId: string, decision: "APPROVE" | "REJECT", note: string | undefined, actor: AuthUser) {
    const p = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { order: true } });
    if (!p) throw new NotFoundException("Payment not found");
    if (p.method === "BANK_TRANSFER_BNCTL") throw new BadRequestException("Bank transfers are verified through the slip queue");
    if (p.status !== "AWAITING_VERIFICATION") throw new ConflictException({ message: `Payment is ${p.status}, not awaiting verification`, code: "NOT_AWAITING_VERIFICATION" });
    const to = decision === "APPROVE" ? "PAID" : "FAILED";
    await this.prisma.$transaction(async (tx) => {
      await this.payments.transition(tx, paymentId, to, "ADMIN", {
        note: `Manual ${decision.toLowerCase()}${note ? `: ${note}` : ""}`, actor: { id: actor.id, role: actor.role }, strict: true,
        fields: decision === "REJECT" ? { failureCode: "REJECTED_BY_FINANCE", failureReason: note } : {},
      });
      await this.audit.record({ actor, action: `payment.manual.${decision.toLowerCase()}`, entityType: "Payment", entityId: paymentId, after: { note, orderNumber: p.order.orderNumber } }, tx);
    });
    if (decision === "APPROVE") await this.mail.sendPaymentConfirmed(p.order.customerEmail, p.order.orderNumber);
    return this.detail(paymentId);
  }

  // =================================================================== refunds (recorded manually — bank / wallet refund is done outside the system)
  async refund(paymentId: string, dto: RefundDto, actor: AuthUser) {
    const amount = D(dto.amount);
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM payments WHERE id = ${paymentId}::uuid FOR UPDATE`;
      const p = await tx.payment.findUnique({ where: { id: paymentId }, include: { refunds: true } });
      if (!p) throw new NotFoundException("Payment not found");
      if (!["PAID", "PARTIALLY_REFUNDED"].includes(p.status)) throw new ConflictException({ message: `Only paid payments can be refunded (this one is ${p.status})`, code: "NOT_REFUNDABLE" });
      const already = p.refunds.filter((r) => r.status !== "FAILED").reduce((s, r) => s.add(r.amount), D(0));
      if (amount.lessThanOrEqualTo(0) || already.add(amount).greaterThan(p.amount))
        throw new BadRequestException(`Refund exceeds the refundable balance ($${p.amount.sub(already).toFixed(2)})`);
      const refund = await tx.refund.create({ data: { paymentId, amount, reason: dto.reason, status: "PROCESSED", processedById: actor.id, processedAt: new Date() } });
      const full = already.add(amount).equals(p.amount);
      await this.payments.transition(tx, paymentId, full ? "REFUNDED" : "PARTIALLY_REFUNDED", "ADMIN", {
        note: `Refund of $${amount.toFixed(2)}: ${dto.reason}`, actor: { id: actor.id, role: actor.role }, metadata: { refundId: refund.id },
      });
      await this.audit.record({ actor, action: "payment.refund", entityType: "Payment", entityId: paymentId, after: { amount: amount.toFixed(2), reason: dto.reason, full } }, tx);
      return refund;
    });
    return { id: result.id, amount: money(result.amount), status: result.status };
  }

  // =================================================================== webhook logs
  async webhookLogs(q: WebhookLogQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const range = dateRange(q.from, q.to);
    const where: Prisma.WebhookLogWhereInput = {
      ...(q.provider ? { provider: q.provider as never } : {}),
      ...(q.status ? { processingStatus: q.status as never } : {}),
      ...(q.paymentId ? { paymentId: q.paymentId } : {}),
      ...(q.signatureValid !== undefined ? { signatureValid: q.signatureValid } : {}),
      ...(range ? { receivedAt: { ...(range.gte ? { gte: range.gte } : {}), ...(range.lte ? { lt: new Date(range.lte.getTime() + 86_400_000) } : {}) } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.webhookLog.count({ where }),
      this.prisma.webhookLog.findMany({
        where, skip, take, orderBy: { receivedAt: "desc" },
        select: { id: true, provider: true, externalEventId: true, paymentId: true, signatureValid: true, processingStatus: true, processingError: true, receivedAt: true, processedAt: true, ipAddress: true, payment: { select: { reference: true } } },
      }),
    ]);
    return { items: rows.map((r) => ({ ...r, paymentReference: r.payment?.reference ?? null, payment: undefined })), meta: pageMeta(total, page, pageSize) };
  }

  async webhookLog(id: string) {
    const r = await this.prisma.webhookLog.findUnique({ where: { id }, include: { payment: { select: { reference: true, status: true } } } });
    if (!r) throw new NotFoundException("Webhook log not found");
    return r;
  }

  // =================================================================== gateway settings
  async gateways() {
    const rows = await this.prisma.paymentGatewayConfig.findMany();
    const byMethod = new Map(rows.map((r) => [r.method, r]));
    return Promise.all(
      ALL_METHODS.map(async (method) => {
        const row = byMethod.get(method);
        return {
          method, displayName: row?.displayName ?? method, isEnabled: row?.isEnabled ?? true, mode: await this.registry.effectiveMode(method),
          envModeOverriddenByAdmin: !!row, credentialsConfigured: this.registry.credentialsPresent(method), config: row?.config ?? null,
          webhookUrl: method === "BANK_TRANSFER_BNCTL" ? null : `${this.cfg.env.PAYMENT_WEBHOOK_BASE_URL.replace(/\/$/, "")}/${method.toLowerCase()}`,
        };
      }),
    );
  }

  async updateGateway(method: string, dto: UpdateGatewayDto, actor: AuthUser) {
    if (!ALL_METHODS.includes(method as never)) throw new NotFoundException("Unknown payment method");
    const m = method as (typeof ALL_METHODS)[number];
    const current = await this.prisma.paymentGatewayConfig.findUnique({ where: { method: m } });
    const mode = (dto.mode ?? current?.mode ?? (await this.registry.effectiveMode(m))) as never as string;
    if (m === "BANK_TRANSFER_BNCTL" && mode !== "MANUAL") throw new BadRequestException("Bank transfer is always MANUAL");
    if (m !== "BANK_TRANSFER_BNCTL" && mode === "MANUAL") throw new BadRequestException("Mobile money cannot be MANUAL — use MOCK, SANDBOX or LIVE");
    if ((mode === "SANDBOX" || mode === "LIVE") && !this.registry.credentialsPresent(m))
      throw new BadRequestException(`Cannot switch ${m} to ${mode}: API credentials/webhook secret are not set in the server environment`);
    const row = await this.prisma.paymentGatewayConfig.upsert({
      where: { method: m },
      create: { method: m, displayName: dto.displayName ?? m, mode: mode as never, isEnabled: dto.isEnabled ?? true, config: (dto.config ?? undefined) as Prisma.InputJsonValue | undefined, sortOrder: ALL_METHODS.indexOf(m) },
      update: { ...(dto.displayName ? { displayName: dto.displayName } : {}), mode: mode as never, ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}), ...(dto.config ? { config: dto.config as Prisma.InputJsonValue } : {}) },
    });
    await this.registry.invalidate();
    await this.audit.recordSafe({
      actor, action: "payment.gateway.update", entityType: "PaymentGatewayConfig", entityId: row.id,
      before: current && { mode: current.mode, isEnabled: current.isEnabled }, after: { method: m, mode: row.mode, isEnabled: row.isEnabled },
    });
    return (await this.gateways()).find((g) => g.method === m);
  }

  // =================================================================== BNCTL account details
  getBankAccount() {
    return this.registry.bankAccount();
  }

  async updateBankAccount(dto: UpdateBankAccountDto, actor: AuthUser) {
    const current = await this.prisma.bankAccount.findFirst({ where: { isActive: true }, orderBy: { updatedAt: "desc" } });
    const data = { bankName: dto.bankName, accountName: dto.accountName, accountNumber: dto.accountNumber, swiftCode: dto.swiftCode ?? null, instructions: dto.instructions ?? null };
    const row = current ? await this.prisma.bankAccount.update({ where: { id: current.id }, data }) : await this.prisma.bankAccount.create({ data: { ...data, bankCode: "BNCTL" } });
    await this.registry.invalidateBank();
    const last4 = (s: string) => `••••${s.slice(-4)}`;
    await this.audit.recordSafe({
      actor, action: "settings.bank_account.update", entityType: "BankAccount", entityId: row.id,
      before: current && { accountName: current.accountName, accountNumber: last4(current.accountNumber) }, after: { accountName: row.accountName, accountNumber: last4(row.accountNumber) },
    });
    return this.registry.bankAccount();
  }
}
