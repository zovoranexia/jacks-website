import { BadRequestException, ConflictException, ForbiddenException, Injectable, Module, NotFoundException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { OrderStatus } from "@jackstl/database";
import { canTransitionOrder, FulfillmentValue, OrderStatusValue } from "@jackstl/shared";
import { AppConfig } from "../config/app-config";
import { PrismaService, Tx } from "../common/prisma/prisma.module";
import type { AuthUser } from "../common/decorators";
import { InventoryModule, InventoryService } from "../inventory/inventory.module";
import { RewardsModule, RewardsService } from "../rewards/rewards.module";
import { MailService } from "../mail/mail.module";
import { AuditService } from "../audit/audit.module";

export interface Actor {
  id: string;
  role: string;
}

/**
 * Order state transitions + their side effects (stock, rewards, promo counters).
 * Every method takes a transaction client so callers can compose it atomically with their own writes
 * (e.g. payment approval + order PAID + stock commit + points earned all commit or roll back together).
 */
@Injectable()
export class OrderLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly rewards: RewardsService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  async history(tx: Tx, orderId: string, from: OrderStatus | null, to: OrderStatus, note: string | null, actor: Actor | null, isInternal = false) {
    await tx.orderStatusHistory.create({ data: { orderId, fromStatus: from, toStatus: to, note, actorId: actor?.id ?? null, isInternal } });
  }

  /** PENDING → PAID (payment confirmed). Returns false if the order was no longer payable. */
  async markPaid(tx: Tx, orderId: string, actor: Actor | null): Promise<boolean> {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (order.status === "CANCELLED") {
      // Money arrived for an order we already cancelled/expired → flag for Finance to refund.
      await tx.order.update({ where: { id: orderId }, data: { paymentStatus: "PAID", paidAt: new Date() } });
      await this.history(tx, orderId, "CANCELLED", "CANCELLED", "Payment received AFTER the order was cancelled — refund required", actor, true);
      await this.audit.record({ actor, action: "order.payment.late", entityType: "Order", entityId: orderId, after: { orderNumber: order.orderNumber } }, tx);
      return false;
    }
    if (order.status !== "PENDING") return false; // already paid (idempotent)
    await tx.order.update({ where: { id: orderId }, data: { status: "PAID", paymentStatus: "PAID", paidAt: new Date(), expiresAt: null } });
    await this.history(tx, orderId, "PENDING", "PAID", "Payment confirmed", actor);
    await this.inventory.commitSale(tx, orderId);
    await this.rewards.earnForOrder(tx, order);
    return true;
  }

  /** Cancel an order and unwind everything it consumed. */
  async cancel(tx: Tx, orderId: string, reason: string, actor: Actor | null): Promise<void> {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    if (order.status === "CANCELLED") return;
    if (!["PENDING", "PAID", "PACKING"].includes(order.status))
      throw new ConflictException({ message: `A ${order.status} order can no longer be cancelled`, code: "NOT_CANCELLABLE" });

    const wasPaid = order.status !== "PENDING";
    if (wasPaid) await this.inventory.returnStock(tx, orderId, reason);
    else await this.inventory.release(tx, orderId, reason);

    await this.rewards.reverseForOrder(tx, orderId);

    // promo code & flash-sale counters
    const redemption = await tx.discountRedemption.findUnique({ where: { orderId } });
    if (redemption) {
      await tx.discountCode.update({ where: { id: redemption.discountCodeId }, data: { usedCount: { decrement: 1 } } });
      await tx.discountRedemption.delete({ where: { orderId } });
    }
    for (const item of order.items) {
      if (item.flashSaleItemId) await tx.flashSaleItem.update({ where: { id: item.flashSaleItemId }, data: { quantitySold: { decrement: item.quantity } } });
    }

    // not-yet-settled payments are closed; a PAID payment stays PAID until Finance records a refund
    if (!wasPaid) {
      const open = await tx.payment.findMany({ where: { orderId, status: { in: ["PENDING", "AWAITING_VERIFICATION", "REJECTED"] } } });
      for (const p of open) {
        await tx.payment.update({ where: { id: p.id }, data: { status: "CANCELLED" } });
        await tx.paymentEvent.create({ data: { paymentId: p.id, fromStatus: p.status, toStatus: "CANCELLED", source: actor ? "ADMIN" : "SYSTEM", note: reason, actorId: actor?.id } });
      }
    }
    await tx.order.update({
      where: { id: orderId },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason, expiresAt: null, ...(wasPaid ? {} : { paymentStatus: "CANCELLED" }) },
    });
    await this.history(tx, orderId, order.status, "CANCELLED", wasPaid ? `${reason} (refund required)` : reason, actor);
    await this.audit.record({ actor, action: "order.cancel", entityType: "Order", entityId: orderId, before: { status: order.status }, after: { reason } }, tx);
  }

  /** Staff-driven fulfilment progress, validated against the pickup/delivery state machine. */
  async changeStatus(
    orderId: string, to: OrderStatusValue, actor: Actor,
    extra: { note?: string; carrier?: string; trackingNumber?: string } = {},
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order) throw new NotFoundException("Order not found");
      const method = order.fulfillmentMethod as FulfillmentValue;
      if (!canTransitionOrder(order.status as OrderStatusValue, to, method))
        throw new ConflictException({ message: `Cannot move a ${method.toLowerCase()} order from ${order.status} to ${to}`, code: "INVALID_TRANSITION" });
      if (to === "PAID") throw new BadRequestException("Orders become PAID only through payment confirmation");

      if (to === "CANCELLED") {
        if (order.status !== "PENDING" && !["SUPER_ADMIN", "STORE_MANAGER"].includes(actor.role))
          throw new ForbiddenException("Only a Store Manager or Super Admin can cancel a paid order");
        await this.cancel(tx, orderId, extra.note?.trim() || "Cancelled by staff", actor);
        return { order: await tx.order.findUniqueOrThrow({ where: { id: orderId } }), notify: false };
      }
      const now = new Date();
      const data: Record<string, unknown> = { status: to };
      if (to === "PACKING") data.packedAt = now;
      if (to === "READY_FOR_PICKUP") data.readyForPickupAt = now;
      if (to === "SHIPPED") Object.assign(data, { shippedAt: now, carrier: extra.carrier ?? order.carrier, trackingNumber: extra.trackingNumber ?? order.trackingNumber });
      if (to === "DELIVERED") data.deliveredAt = now;
      const updated = await tx.order.update({ where: { id: orderId }, data });
      await this.history(tx, orderId, order.status, to, extra.note ?? null, actor);
      await this.audit.record({ actor, action: `order.status.${to.toLowerCase()}`, entityType: "Order", entityId: orderId, before: { status: order.status }, after: { status: to } }, tx);
      return { order: updated, notify: to === "READY_FOR_PICKUP" || to === "SHIPPED" };
    });
    if (result.notify)
      void this.mail.send({
        to: result.order.customerEmail,
        subject: `Order ${result.order.orderNumber}: ${to === "SHIPPED" ? "on its way" : "ready for pickup at Timor Plaza"}`,
        text: to === "SHIPPED"
          ? `Your order ${result.order.orderNumber} has shipped.${result.order.trackingNumber ? `\nTracking: ${result.order.trackingNumber}` : ""}`
          : `Your order ${result.order.orderNumber} is ready. Show pickup code ${result.order.pickupCode} at Jack's, Timor Plaza.`,
      });
    return result.order;
  }
}

/** Guests have no account, so checkout returns a signed, order-scoped token they present as `x-order-token`. */
@Injectable()
export class OrderAccessService {
  constructor(
    private readonly jwt: JwtService,
    private readonly cfg: AppConfig,
  ) {}

  issueGuestToken(order: { id: string; orderNumber: string }): Promise<string> {
    return this.jwt.signAsync(
      { typ: "order", sub: order.id, num: order.orderNumber },
      { secret: this.cfg.env.JWT_ACCESS_SECRET, expiresIn: "30d", issuer: this.cfg.env.JWT_ISSUER, audience: this.cfg.env.JWT_AUDIENCE },
    );
  }

  /** Owner (signed-in), staff, or holder of a valid order token. */
  async canAccess(order: { id: string; userId: string | null }, user: AuthUser | undefined, token: string | undefined): Promise<boolean> {
    if (user && (order.userId === user.id || user.role !== "CUSTOMER")) return true;
    if (!token) return false;
    try {
      const p = await this.jwt.verifyAsync<{ typ: string; sub: string }>(token, {
        secret: this.cfg.env.JWT_ACCESS_SECRET, issuer: this.cfg.env.JWT_ISSUER, audience: this.cfg.env.JWT_AUDIENCE,
      });
      return p.typ === "order" && p.sub === order.id;
    } catch {
      return false;
    }
  }

  async assertAccess(order: { id: string; userId: string | null }, user: AuthUser | undefined, token: string | undefined) {
    // 404 (not 403) so order ids/numbers can't be probed
    if (!(await this.canAccess(order, user, token))) throw new NotFoundException("Order not found");
  }
}

@Module({
  imports: [InventoryModule, RewardsModule],
  providers: [OrderLifecycleService, OrderAccessService],
  exports: [OrderLifecycleService, OrderAccessService, InventoryModule, RewardsModule],
})
export class OrderCoreModule {}
