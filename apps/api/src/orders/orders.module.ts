import { Body, Controller, Get, Headers, HttpCode, Injectable, Logger, Module, Param, ParseUUIDPipe, Patch, Post, Query } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";
import { AuthUser, CurrentUser, Locale, Public, RateLimit, Roles } from "../common/decorators";
import { RedisService } from "../common/redis/redis.module";
import { CartModule, CartService } from "../cart/cart.module";
import { PricingModule } from "../pricing/pricing.module";
import { PaymentsModule } from "../payments/payments.module";
import { RetryPaymentDto } from "../payments/payments.dto";
import { PaymentsService } from "../payments/payments.service";
import { OrderCoreModule } from "./order-core.module";
import { OrdersService } from "./orders.service";
import {
  AdminOrderListQuery, CancelOrderDto, CheckoutDto, MyOrdersQuery, QuoteDto, TrackOrderDto, UpdateOrderNoteDto, UpdateOrderStatusDto,
} from "./orders.dto";

const CART = { name: "x-cart-token", required: false, description: "Guest cart token (when not signed in)" } as const;
const ORDER_TOKEN = { name: "x-order-token", required: false, description: "Guest order access token returned at checkout" } as const;

// ===================================================================== checkout
@ApiTags("Checkout")
@Public()
@Controller("checkout")
export class CheckoutController {
  constructor(private readonly orders: OrdersService) {}

  /** Price the basket: lines, promo code, reward redemption, delivery fee → totals + points to earn. */
  @ApiHeader(CART)
  @Post("quote")
  @HttpCode(200)
  quote(@Body() dto: QuoteDto, @CurrentUser() u: AuthUser | undefined, @Headers("x-cart-token") cartToken: string | undefined, @Locale() locale: string) {
    return this.orders.quote(dto, u, cartToken, locale);
  }

  /**
   * Place the order (stock is reserved, payment record created, gateway initiated).
   * Send an `Idempotency-Key` header so a double-click / network retry can never create two orders.
   */
  @ApiHeader(CART)
  @ApiHeader({ name: "Idempotency-Key", required: false })
  @Post()
  @RateLimit({ limit: "checkout", windowSeconds: 60, bucket: "checkout" })
  place(
    @Body() dto: CheckoutDto, @CurrentUser() u: AuthUser | undefined, @Headers("x-cart-token") cartToken: string | undefined,
    @Headers("idempotency-key") idem: string | undefined, @Locale() locale: string,
  ) {
    return this.orders.checkout(dto, u, cartToken, locale, idem);
  }
}

// ===================================================================== customer orders
@ApiTags("Orders")
@Controller("orders")
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly payments: PaymentsService,
  ) {}

  @ApiBearerAuth()
  @Get()
  mine(@CurrentUser() u: AuthUser, @Query() q: MyOrdersQuery) {
    return this.orders.myOrders(u.id, q);
  }

  /** Guest order lookup (order number + email). Returns the order and an access token for follow-up calls. */
  @Public()
  @Post("track")
  @HttpCode(200)
  @RateLimit({ limit: 10, windowSeconds: 300, bucket: "order-track" })
  track(@Body() dto: TrackOrderDto) {
    return this.orders.track(dto.orderNumber, dto.email);
  }

  @Public()
  @ApiHeader(ORDER_TOKEN)
  @Get(":orderNumber")
  get(@Param("orderNumber") orderNumber: string, @CurrentUser() u: AuthUser | undefined, @Headers("x-order-token") token?: string) {
    return this.orders.getForCustomer(orderNumber, u, token);
  }

  @Public()
  @ApiHeader(ORDER_TOKEN)
  @Post(":orderNumber/cancel")
  @HttpCode(200)
  cancel(@Param("orderNumber") orderNumber: string, @Body() dto: CancelOrderDto, @CurrentUser() u: AuthUser | undefined, @Headers("x-order-token") token?: string) {
    return this.orders.cancelByCustomer(orderNumber, dto.reason, u, token);
  }

  /** Pay again / switch method on an unpaid order. */
  @Public()
  @ApiHeader(ORDER_TOKEN)
  @Post(":orderNumber/payments")
  @RateLimit({ limit: 15, windowSeconds: 300, bucket: "order-pay" })
  pay(@Param("orderNumber") orderNumber: string, @Body() dto: RetryPaymentDto, @CurrentUser() u: AuthUser | undefined, @Headers("x-order-token") token?: string) {
    return this.payments.retry(orderNumber.toUpperCase(), dto.method as never, dto.phone, u, token);
  }
}

// ===================================================================== backoffice
@ApiTags("Admin · Orders")
@ApiBearerAuth()
@Roles("SUPER_ADMIN", "STORE_MANAGER", "FULFILLMENT_STAFF", "FINANCE_STAFF")
@Controller("admin/orders")
export class OrdersAdminController {
  constructor(private readonly orders: OrdersService) {}

  @Get() list(@Query() q: AdminOrderListQuery) { return this.orders.adminList(q); }

  /** Look an order up from the pickup code a customer shows at the counter. */
  @Get("by-pickup-code/:code") byCode(@Param("code") code: string) { return this.orders.adminByPickupCode(code); }

  @Get(":id") detail(@Param("id", ParseUUIDPipe) id: string) { return this.orders.adminDetail(id); }

  @Roles("SUPER_ADMIN", "STORE_MANAGER", "FULFILLMENT_STAFF")
  @Patch(":id/status")
  status(@Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateOrderStatusDto, @CurrentUser() u: AuthUser) {
    return this.orders.adminChangeStatus(id, dto, u);
  }

  @Roles("SUPER_ADMIN", "STORE_MANAGER", "FULFILLMENT_STAFF")
  @Patch(":id/note")
  note(@Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateOrderNoteDto) {
    return this.orders.adminSetNote(id, dto.internalNote);
  }
}

// ===================================================================== jobs
@Injectable()
export class OrderJobs {
  private readonly log = new Logger("OrderJobs");
  constructor(
    private readonly orders: OrdersService,
    private readonly carts: CartService,
    private readonly redis: RedisService,
  ) {}

  private async once(name: string, seconds: number) {
    const r = await this.redis.hit(`job:${name}`, seconds);
    return !r || r.count === 1;
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async expire() {
    if (!(await this.once("orders-expire", 50))) return;
    try {
      const n = await this.orders.expireUnpaidOrders();
      if (n) this.log.log(`Expired ${n} unpaid order(s)`);
    } catch (e) {
      this.log.error(`expire failed: ${(e as Error).message}`);
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  async purgeCarts() {
    if (!(await this.once("carts-purge", 3000))) return;
    try {
      const n = await this.carts.purgeExpiredGuestCarts();
      if (n) this.log.log(`Purged ${n} expired guest cart(s)`);
    } catch (e) {
      this.log.error(`cart purge failed: ${(e as Error).message}`);
    }
  }
}

@Module({
  imports: [OrderCoreModule, PricingModule, CartModule, PaymentsModule],
  controllers: [CheckoutController, OrdersController, OrdersAdminController],
  providers: [OrdersService, OrderJobs],
  exports: [OrdersService],
})
export class OrdersModule {}
