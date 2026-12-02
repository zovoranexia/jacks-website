import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { randomInt } from "node:crypto";
import { Prisma } from "@jackstl/database";
import { diliBusinessDate, diliDateCompact, nextOrderStatuses, normalizeTlPhone, STORE_CODE } from "@jackstl/shared";
import { AppConfig } from "../config/app-config";
import { PrismaService } from "../common/prisma/prisma.module";
import { AuthUser } from "../common/decorators";
import { money, pageArgs, pageMeta } from "../common/helpers";
import { CartService } from "../cart/cart.module";
import { PricingService, Quote, quoteView } from "../pricing/pricing.module";
import { InventoryService } from "../inventory/inventory.module";
import { RewardsService } from "../rewards/rewards.module";
import { GatewayRegistry } from "../payments/gateway.registry";
import { PaymentsService } from "../payments/payments.service";
import { MailService } from "../mail/mail.module";
import { normalizePhone } from "../auth/auth.service";
import { OrderAccessService, OrderLifecycleService } from "./order-core.module";
import type { AdminOrderListQuery, CheckoutDto, MyOrdersQuery, QuoteDto, UpdateOrderStatusDto } from "./orders.dto";

/** No 0/O/1/I/L — safe to read out over the phone or type from a bank slip. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const code = (n: number) => Array.from({ length: n }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

type OrderFull = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;
const orderInclude = {
  items: true,
  shipMunicipality: { select: { code: true, name: true } },
  storeLocation: { select: { code: true, name: true, addressLine: true } },
  statusHistory: { orderBy: { createdAt: "asc" as const } },
  payments: { orderBy: { createdAt: "desc" as const }, select: { id: true, method: true, status: true, reference: true, amount: true, createdAt: true } },
} satisfies Prisma.OrderInclude;

@Injectable()
export class OrdersService {
  private readonly log = new Logger("Orders");

  constructor(
    private readonly prisma: PrismaService,
    private readonly cfg: AppConfig,
    private readonly carts: CartService,
    private readonly pricing: PricingService,
    private readonly inventory: InventoryService,
    private readonly rewards: RewardsService,
    private readonly registry: GatewayRegistry,
    private readonly payments: PaymentsService,
    private readonly lifecycle: OrderLifecycleService,
    private readonly access: OrderAccessService,
    private readonly mail: MailService,
  ) {}

  // =================================================================== helpers
  private async resolveLines(dto: QuoteDto, user: AuthUser | undefined, cartToken: string | undefined) {
    if (dto.items?.length) return { lines: dto.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), cart: null };
    const cart = await this.carts.resolve(user, cartToken, false);
    const items = cart ? await this.prisma.cartItem.findMany({ where: { cartId: cart.id } }) : [];
    if (!items.length) throw new BadRequestException({ message: "Your cart is empty", code: "EMPTY_CART" });
    return { lines: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), cart };
  }

  /** Validates fulfilment input and returns the normalised destination. */
  private async resolveFulfillment(dto: NonNullable<QuoteDto["fulfillment"]>, user: AuthUser | undefined, contact: { name: string; phone: string }) {
    if (dto.method === "PICKUP") {
      const store = await this.prisma.storeLocation.findFirst({
        where: { isActive: true, isPickupPoint: true, ...(dto.storeLocationId ? { id: dto.storeLocationId } : { code: STORE_CODE }) },
      }) ?? (dto.storeLocationId ? null : await this.prisma.storeLocation.findFirst({ where: { isActive: true, isPickupPoint: true }, orderBy: { sortOrder: "asc" } }));
      if (!store) throw new BadRequestException({ message: "Pickup is not available right now", code: "PICKUP_UNAVAILABLE" });
      return { method: "PICKUP" as const, storeLocationId: store.id, municipalityId: null, recipientName: null, phone: null, addressLine: null, landmark: null };
    }
    let { municipalityId, addressLine, recipientName, phone, landmark } = dto;
    if (dto.addressId) {
      if (!user) throw new BadRequestException("Sign in to use a saved address");
      const a = await this.prisma.address.findFirst({ where: { id: dto.addressId, userId: user.id } });
      if (!a) throw new BadRequestException("Saved address not found");
      ({ municipalityId, addressLine, recipientName, phone, landmark } = { municipalityId: a.municipalityId, addressLine: a.addressLine, recipientName: a.recipientName, phone: a.phone, landmark: a.landmark ?? undefined });
    }
    if (!municipalityId) throw new BadRequestException("Choose a delivery municipality");
    if (!addressLine?.trim()) throw new BadRequestException("A delivery address is required");
    const normPhone = normalizePhone(phone ?? contact.phone);
    if (!normPhone) throw new BadRequestException("Enter a valid delivery contact phone number");
    return { method: "DELIVERY" as const, storeLocationId: null, municipalityId, recipientName: (recipientName ?? contact.name).trim(), phone: normPhone, addressLine: addressLine.trim(), landmark: landmark?.trim() ?? null };
  }

  private static isUniqueViolation(e: unknown, field?: string) {
    return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && (!field || String(e.meta?.target).includes(field));
  }

  // =================================================================== quote
  async quote(dto: QuoteDto, user: AuthUser | undefined, cartToken: string | undefined, locale: string) {
    const { lines } = await this.resolveLines(dto, user, cartToken);
    const q = await this.pricing.quote(this.prisma, {
      lines, locale, userId: user?.id, discountCode: dto.discountCode,
      redeemPoints: dto.redeemPoints, fulfillment: dto.fulfillment ? { method: dto.fulfillment.method, municipalityId: dto.fulfillment.municipalityId } : undefined,
    });
    return quoteView(q);
  }

  // =================================================================== place order
  async checkout(dto: CheckoutDto, user: AuthUser | undefined, cartToken: string | undefined, locale: string, idempotencyKey: string | undefined) {
    if (idempotencyKey) {
      if (!/^[\w-]{8,100}$/.test(idempotencyKey)) throw new BadRequestException("Invalid Idempotency-Key");
      const prior = await this.prisma.payment.findUnique({ where: { idempotencyKey }, include: { order: { select: { orderNumber: true, userId: true } } } });
      if (prior) {
        if (prior.order.userId && prior.order.userId !== user?.id) throw new ConflictException("Idempotency-Key was used by another customer");
        return this.respondExisting(prior.order.orderNumber, user);
      }
    }

    // ---- contact
    const profile = user ? await this.prisma.user.findUnique({ where: { id: user.id } }) : null;
    const contact = {
      name: dto.contact?.name ?? (profile ? `${profile.firstName} ${profile.lastName}` : ""),
      email: (dto.contact?.email ?? profile?.email ?? "").trim().toLowerCase(),
      phone: normalizePhone(dto.contact?.phone ?? profile?.phone) ?? "",
    };
    if (!contact.name || !contact.email) throw new BadRequestException({ message: "Name and email are required", code: "CONTACT_REQUIRED" });
    if (!contact.phone) throw new BadRequestException({ message: "A valid phone number is required", code: "PHONE_REQUIRED" });

    const { lines, cart } = await this.resolveLines(dto, user, cartToken);
    const dest = await this.resolveFulfillment(dto.fulfillment, user, contact);

    // ---- payment method (fails fast if disabled / not configured / wrong wallet number)
    const adapter = await this.registry.get(dto.payment.method);
    const walletPhone = adapter.requiresPhone ? normalizeTlPhone(dto.payment.phone) : null;
    if (adapter.requiresPhone) {
      const err = adapter.validatePayerPhone(walletPhone);
      if (err) throw new BadRequestException({ message: err, code: "INVALID_WALLET_NUMBER" });
    }

    // ---- transaction (retry only on order-number / pickup-code collisions)
    let created: { orderId: string; orderNumber: string; paymentId: string | null } | undefined;
    for (let attempt = 0; attempt < 4 && !created; attempt++) {
      const now = new Date();
      const orderNumber = `${this.cfg.env.PAYMENT_REFERENCE_PREFIX}-${diliDateCompact(now)}-${code(4)}`;
      try {
        created = await this.prisma.$transaction(
          async (tx) => {
            const q = await this.pricing.quote(tx, {
              lines, locale, userId: user?.id, discountCode: dto.discountCode, redeemPoints: dto.redeemPoints, now,
              fulfillment: { method: dest.method, municipalityId: dest.municipalityId },
            });
            if (q.issues.length) throw new ConflictException({ message: "Some items in your cart changed", code: "CART_ISSUES", details: q.issues });
            return this.persistOrder(tx, { q, orderNumber, now, dto, dest, contact, userId: user?.id ?? null, locale, walletPhone, idempotencyKey, clearCartId: cart?.id });
          },
          { timeout: 20_000, maxWait: 10_000 },
        );
      } catch (e) {
        if (OrdersService.isUniqueViolation(e, "orderNumber") || OrdersService.isUniqueViolation(e, "pickupCode")) continue;
        if (OrdersService.isUniqueViolation(e, "idempotencyKey")) {
          const prior = await this.prisma.payment.findUnique({ where: { idempotencyKey: idempotencyKey! }, include: { order: { select: { orderNumber: true } } } });
          if (prior) return this.respondExisting(prior.order.orderNumber, user);
        }
        throw e;
      }
    }
    if (!created) throw new ConflictException("Could not allocate an order number, please retry");

    // ---- gateway call happens AFTER commit, never inside the DB transaction
    let initiateError: { code: string; message: string; retriable: boolean } | undefined;
    if (created.paymentId) initiateError = (await this.payments.initiate(created.paymentId)).error;

    const order = await this.prisma.order.findUniqueOrThrow({ where: { id: created.orderId }, select: { orderNumber: true, grandTotal: true, customerEmail: true } });
    void this.mail.sendOrderPlaced(order.customerEmail, order.orderNumber, order.grandTotal.toFixed(2));
    const res = await this.respondExisting(created.orderNumber, user);
    return { ...res, ...(initiateError ? { paymentError: initiateError } : {}) };
  }

  /** All writes of an order placement — runs inside ONE transaction so it is all-or-nothing. */
  private async persistOrder(
    tx: Prisma.TransactionClient,
    c: {
      q: Quote; orderNumber: string; now: Date; dto: CheckoutDto; dest: Awaited<ReturnType<OrdersService["resolveFulfillment"]>>;
      contact: { name: string; email: string; phone: string }; userId: string | null; locale: string; walletPhone: string | null;
      idempotencyKey?: string; clearCartId?: string;
    },
  ) {
    const { q, now, dest, contact } = c;
    const order = await tx.order.create({
      data: {
        orderNumber: c.orderNumber, userId: c.userId, locale: c.locale, status: "PENDING", paymentStatus: "PENDING", paymentMethod: q.grandTotal.greaterThan(0) ? c.dto.payment.method : null,
        customerName: contact.name, customerEmail: contact.email, customerPhone: contact.phone,
        fulfillmentMethod: dest.method, storeLocationId: dest.storeLocationId, pickupCode: dest.method === "PICKUP" ? code(6) : null,
        shipMunicipalityId: dest.municipalityId, shipRecipientName: dest.recipientName, shipPhone: dest.phone, shipAddressLine: dest.addressLine, shipLandmark: dest.landmark,
        subtotal: q.subtotal, discountTotal: q.discount?.amount ?? 0, rewardDiscountTotal: q.rewards.discount, shippingTotal: q.shipping.fee, taxTotal: q.tax, grandTotal: q.grandTotal,
        discountCodeId: q.discount?.id, discountCodeSnapshot: q.discount?.code, rewardPointsRedeemed: q.rewards.pointsRedeemed, rewardPointsEarned: q.pointsToEarn,
        customerNote: c.dto.customerNote, placedAt: now, businessDate: diliBusinessDate(now),
        expiresAt: new Date(now.getTime() + this.cfg.env.PAYMENT_PENDING_TTL_MINUTES * 60_000),
        items: {
          create: q.lines.map((l) => ({
            productId: l.productId, variantId: l.variantId, flashSaleItemId: l.flashSaleItemId, sku: l.sku, productTitle: l.title, variantLabel: l.variantLabel, imageUrl: l.imageUrl,
            unitPrice: l.unitPrice, compareAtPrice: l.compareAtPrice, quantity: l.quantity, lineTotal: l.lineTotal,
          })),
        },
      },
    });
    await this.lifecycle.history(tx, order.id, null, "PENDING", "Order placed", c.userId ? { id: c.userId, role: "CUSTOMER" } : null);

    await this.inventory.reserve(tx, q.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })), order.id);

    for (const l of q.lines.filter((x) => x.flashSaleItemId)) {
      const n = await tx.$executeRaw`UPDATE flash_sale_items SET "quantitySold" = "quantitySold" + ${l.quantity}
        WHERE id = ${l.flashSaleItemId}::uuid AND ("quantityLimit" IS NULL OR "quantitySold" + ${l.quantity} <= "quantityLimit")`;
      if (n !== 1) throw new ConflictException({ message: `The flash-sale quantity for ${l.sku} just ran out`, code: "FLASH_SALE_SOLD_OUT", details: { sku: l.sku } });
    }
    if (q.discount) {
      const n = await tx.$executeRaw`UPDATE discount_codes SET "usedCount" = "usedCount" + 1
        WHERE id = ${q.discount.id}::uuid AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")`;
      if (n !== 1) throw new ConflictException({ message: "This promo code has just been fully redeemed", code: "INVALID_DISCOUNT_CODE", details: { reason: "EXHAUSTED" } });
      await tx.discountRedemption.create({ data: { discountCodeId: q.discount.id, orderId: order.id, userId: c.userId, amount: q.discount.amount } });
    }
    if (c.userId && q.rewards.pointsRedeemed > 0) await this.rewards.redeem(tx, c.userId, order.id, q.rewards.pointsRedeemed);

    let paymentId: string | null = null;
    if (q.grandTotal.greaterThan(0)) {
      const p = await this.payments.createForOrder(tx, order, c.dto.payment.method, { customerPhone: c.walletPhone, idempotencyKey: c.idempotencyKey });
      paymentId = p.id;
    } else {
      // Fully covered by points/discount: nothing to collect → confirm immediately.
      await this.lifecycle.markPaid(tx, order.id, null);
    }
    if (c.clearCartId) await tx.cartItem.deleteMany({ where: { cartId: c.clearCartId } });
    return { orderId: order.id, orderNumber: order.orderNumber, paymentId };
  }

  private async respondExisting(orderNumber: string, user: AuthUser | undefined) {
    const order = await this.prisma.order.findUniqueOrThrow({ where: { orderNumber }, include: orderInclude });
    const latest = order.payments[0];
    return {
      order: this.view(order),
      payment: latest ? await this.payments.view(latest.id) : null,
      // guests have no account: this token is how they (and the confirmation page) re-access the order
      orderToken: order.userId ? undefined : await this.access.issueGuestToken(order),
      signedIn: !!user,
    };
  }

  // =================================================================== customer reads / actions
  view(o: OrderFull) {
    const nextStatuses = nextOrderStatuses(o.status as never, o.fulfillmentMethod);
    return {
      id: o.id, orderNumber: o.orderNumber, status: o.status, paymentStatus: o.paymentStatus, paymentMethod: o.paymentMethod, fulfillmentMethod: o.fulfillmentMethod,
      placedAt: o.placedAt, businessDate: o.businessDate.toISOString().slice(0, 10), expiresAt: o.expiresAt, paidAt: o.paidAt, readyForPickupAt: o.readyForPickupAt, shippedAt: o.shippedAt, deliveredAt: o.deliveredAt, cancelledAt: o.cancelledAt, cancelReason: o.cancelReason,
      contact: { name: o.customerName, email: o.customerEmail, phone: o.customerPhone },
      pickup: o.fulfillmentMethod === "PICKUP" ? { store: o.storeLocation, pickupCode: o.pickupCode, ready: !!o.readyForPickupAt } : null,
      delivery: o.fulfillmentMethod === "DELIVERY" ? { municipality: o.shipMunicipality, recipientName: o.shipRecipientName, phone: o.shipPhone, addressLine: o.shipAddressLine, landmark: o.shipLandmark, carrier: o.carrier, trackingNumber: o.trackingNumber } : null,
      totals: { subtotal: money(o.subtotal), discount: money(o.discountTotal), rewardDiscount: money(o.rewardDiscountTotal), shipping: money(o.shippingTotal), tax: money(o.taxTotal), grandTotal: money(o.grandTotal), currency: "USD" },
      discountCode: o.discountCodeSnapshot,
      points: { earned: o.rewardPointsEarned, redeemed: o.rewardPointsRedeemed },
      customerNote: o.customerNote,
      items: o.items.map((i) => ({ id: i.id, productId: i.productId, variantId: i.variantId, sku: i.sku, title: i.productTitle, variantLabel: i.variantLabel, imageUrl: i.imageUrl, unitPrice: money(i.unitPrice), compareAtPrice: money(i.compareAtPrice), quantity: i.quantity, lineTotal: money(i.lineTotal) })),
      timeline: o.statusHistory.filter((h) => !h.isInternal).map((h) => ({ from: h.fromStatus, to: h.toStatus, note: h.note, at: h.createdAt })),
      payments: o.payments.map((p) => ({ id: p.id, method: p.method, status: p.status, reference: p.reference, amount: money(p.amount), createdAt: p.createdAt })),
      canCancel: o.status === "PENDING" && !o.payments.some((p) => p.status === "AWAITING_VERIFICATION" || p.status === "PAID"),
      canPay: o.status === "PENDING" && !o.payments.some((p) => p.status === "AWAITING_VERIFICATION" || p.status === "PAID") && o.grandTotal.greaterThan(0),
      nextStatuses,
    };
  }

  async myOrders(userId: string, q: MyOrdersQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where = { userId };
    const [total, rows] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({ where, orderBy: { placedAt: "desc" }, skip, take, include: orderInclude }),
    ]);
    return { items: rows.map((o) => this.view(o)), meta: pageMeta(total, page, pageSize) };
  }

  async getForCustomer(orderNumber: string, user: AuthUser | undefined, token: string | undefined) {
    const order = await this.prisma.order.findUnique({ where: { orderNumber: orderNumber.toUpperCase() }, include: orderInclude });
    if (!order) throw new NotFoundException("Order not found");
    await this.access.assertAccess(order, user, token);
    const latest = order.payments[0];
    return { order: this.view(order), payment: latest ? await this.payments.view(latest.id) : null };
  }

  /** Guest lookup by order number + email → returns an access token. Same error for "wrong email" and "no such order". */
  async track(orderNumber: string, email: string) {
    const order = await this.prisma.order.findUnique({ where: { orderNumber: orderNumber.toUpperCase() }, include: orderInclude });
    if (!order || order.customerEmail.toLowerCase() !== email.trim().toLowerCase()) throw new UnauthorizedException("We couldn't find an order matching those details");
    const latest = order.payments[0];
    return { order: this.view(order), payment: latest ? await this.payments.view(latest.id) : null, orderToken: await this.access.issueGuestToken(order) };
  }

  async cancelByCustomer(orderNumber: string, reason: string | undefined, user: AuthUser | undefined, token: string | undefined) {
    const order = await this.prisma.order.findUnique({ where: { orderNumber: orderNumber.toUpperCase() }, include: { payments: true } });
    if (!order) throw new NotFoundException("Order not found");
    await this.access.assertAccess(order, user, token);
    if (order.status !== "PENDING") throw new ConflictException({ message: "Only unpaid orders can be cancelled online — please contact the store", code: "NOT_CANCELLABLE" });
    if (order.payments.some((p) => p.status === "AWAITING_VERIFICATION" || p.status === "PAID"))
      throw new ConflictException({ message: "A payment is being verified for this order — please contact support", code: "PAYMENT_IN_PROGRESS" });
    await this.prisma.$transaction((tx) => this.lifecycle.cancel(tx, order.id, reason?.trim() || "Cancelled by customer", user ? { id: user.id, role: user.role } : null));
    return this.getForCustomer(orderNumber, user, token);
  }

  // =================================================================== backoffice
  private adminWhere(q: AdminOrderListQuery): Prisma.OrderWhereInput {
    return {
      ...(q.status ? { status: q.status as never } : {}),
      ...(q.paymentStatus ? { paymentStatus: q.paymentStatus as never } : {}),
      ...(q.paymentMethod ? { paymentMethod: q.paymentMethod as never } : {}),
      ...(q.fulfillment ? { fulfillmentMethod: q.fulfillment as never } : {}),
      ...(q.from || q.to ? { businessDate: { ...(q.from ? { gte: new Date(`${q.from}T00:00:00Z`) } : {}), ...(q.to ? { lte: new Date(`${q.to}T00:00:00Z`) } : {}) } } : {}),
      ...(q.q
        ? { OR: [{ orderNumber: { contains: q.q, mode: "insensitive" } }, { customerEmail: { contains: q.q, mode: "insensitive" } }, { customerName: { contains: q.q, mode: "insensitive" } }, { customerPhone: { contains: q.q } }, { pickupCode: { equals: q.q.toUpperCase() } }] }
        : {}),
    };
  }

  async adminList(q: AdminOrderListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where = this.adminWhere(q);
    const [total, rows] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({ where, orderBy: { placedAt: "desc" }, skip, take, include: { _count: { select: { items: true } }, shipMunicipality: { select: { name: true } } } }),
    ]);
    return {
      items: rows.map((o) => ({
        id: o.id, orderNumber: o.orderNumber, status: o.status, paymentStatus: o.paymentStatus, paymentMethod: o.paymentMethod, fulfillmentMethod: o.fulfillmentMethod,
        customerName: o.customerName, customerEmail: o.customerEmail, municipality: o.shipMunicipality?.name ?? null, grandTotal: money(o.grandTotal), itemCount: o._count.items,
        placedAt: o.placedAt, businessDate: o.businessDate.toISOString().slice(0, 10),
        /** paid after cancellation → needs a refund */
        needsRefund: o.status === "CANCELLED" && o.paymentStatus === "PAID",
      })),
      meta: pageMeta(total, page, pageSize),
    };
  }

  async adminDetail(id: string) {
    const o = await this.prisma.order.findUnique({
      where: { id },
      include: { ...orderInclude, user: { select: { id: true, email: true, firstName: true, lastName: true } }, payments: { orderBy: { createdAt: "desc" }, include: { proofs: { select: { id: true, status: true, createdAt: true } } } } },
    });
    if (!o) throw new NotFoundException("Order not found");
    return {
      ...this.view(o as never),
      timeline: o.statusHistory.map((h) => ({ from: h.fromStatus, to: h.toStatus, note: h.note, at: h.createdAt, internal: h.isInternal, actorId: h.actorId })),
      payments: o.payments.map((p) => ({ id: p.id, method: p.method, mode: p.mode, status: p.status, reference: p.reference, amount: money(p.amount), providerTransactionId: p.providerTransactionId, createdAt: p.createdAt, paidAt: p.paidAt, proofs: p.proofs })),
      internalNote: o.internalNote, customerAccount: o.user, needsRefund: o.status === "CANCELLED" && o.paymentStatus === "PAID",
    };
  }

  async adminByPickupCode(codeValue: string) {
    const o = await this.prisma.order.findUnique({ where: { pickupCode: codeValue.trim().toUpperCase() }, select: { id: true } });
    if (!o) throw new NotFoundException("No order with that pickup code");
    return this.adminDetail(o.id);
  }

  async adminChangeStatus(id: string, dto: UpdateOrderStatusDto, actor: AuthUser) {
    await this.lifecycle.changeStatus(id, dto.status, { id: actor.id, role: actor.role }, dto);
    return this.adminDetail(id);
  }

  async adminSetNote(id: string, internalNote: string) {
    await this.prisma.order.update({ where: { id }, data: { internalNote } });
    return this.adminDetail(id);
  }

  // =================================================================== jobs
  /** Unpaid orders whose window elapsed release their stock/points/promo. Slips under review are never auto-cancelled. */
  async expireUnpaidOrders() {
    const due = await this.prisma.order.findMany({
      where: { status: "PENDING", expiresAt: { lt: new Date() }, payments: { none: { status: { in: ["AWAITING_VERIFICATION", "PAID"] } } } },
      select: { id: true }, take: 100,
    });
    for (const o of due) {
      try {
        await this.prisma.$transaction((tx) => this.lifecycle.cancel(tx, o.id, "Payment not received in time", null));
      } catch (e) {
        this.log.warn(`Could not expire order ${o.id}: ${(e as Error).message}`);
      }
    }
    return due.length;
  }
}
