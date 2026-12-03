import { BadRequestException, Controller, Get, Injectable, Module, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from "class-validator";
import { Type } from "class-transformer";
import { Prisma } from "@jackstl/database";
import { diliDateString, diliDayEnd, diliDayStart, diliMonthEnd, diliMonthStart } from "@jackstl/shared";
import { PrismaService } from "../common/prisma/prisma.module";
import { Roles } from "../common/decorators";
import { money, pageArgs, pageMeta, PageQuery } from "../common/helpers";
import { InventoryModule, InventoryService } from "../inventory/inventory.module";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

export class RangeQuery {
  /** Dili calendar dates, inclusive. Default: the last 30 days ending today (Dili). */
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
}

export class AuditQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(80) action?: string;
  @IsOptional() @IsString() @MaxLength(60) entityType?: string;
  @IsOptional() @IsString() @MaxLength(60) entityId?: string;
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
}

const num = (v: unknown) => Number(v ?? 0);
/** timestamp columns hold UTC; compare against explicit UTC instants (never the session time zone) */
const ts = (d: Date) => Prisma.sql`${d.toISOString()}::timestamp`;
/** UTC timestamp → Dili wall-clock date text */
const diliDay = (col: Prisma.Sql) => Prisma.sql`to_char((${col} AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dili', 'YYYY-MM-DD')`;
const diliMonth = (col: Prisma.Sql) => Prisma.sql`to_char((${col} AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dili', 'YYYY-MM')`;

function addDays(dateStr: string, n: number): string {
  return new Date(Date.parse(`${dateStr}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/**
 * Dashboard numbers. Every "day" and "month" is a Dili (UTC+9) calendar day/month — a sale at 23:30
 * Dili time on the 1st belongs to the 1st, even though that's already the 2nd in UTC.
 *
 * Revenue = Σ grandTotal of orders that have been PAID (by `paidAt`) and were not cancelled afterwards.
 * Refunds are reported separately (they are recorded by Finance and don't rewrite the sale).
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  private range(q: RangeQuery) {
    const to = q.to ?? diliDateString(new Date());
    const from = q.from ?? addDays(to, -29);
    if (from > to) throw new BadRequestException("`from` must not be after `to`");
    const start = diliDayStart(from);
    const end = diliDayEnd(to);
    const days = Math.round((end.getTime() - start.getTime()) / DAY_MS);
    if (days > 366) throw new BadRequestException("Range is limited to 366 days");
    return { from, to, start, end, days };
  }

  private paidWhere(start: Date, end: Date) {
    return Prisma.sql`o."paidAt" >= ${ts(start)} AND o."paidAt" < ${ts(end)} AND o.status <> 'CANCELLED'`;
  }

  private async totals(start: Date, end: Date) {
    const [row] = await this.prisma.$queryRaw<{ revenue: Prisma.Decimal; orders: bigint; items: bigint | null }[]>(Prisma.sql`
      SELECT COALESCE(SUM(o."grandTotal"), 0) AS revenue, COUNT(*) AS orders,
             (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi JOIN orders o2 ON o2.id = oi."orderId"
               WHERE o2."paidAt" >= ${ts(start)} AND o2."paidAt" < ${ts(end)} AND o2.status <> 'CANCELLED') AS items
        FROM orders o WHERE ${this.paidWhere(start, end)}`);
    const revenue = Number(row!.revenue);
    const orders = num(row!.orders);
    return { revenue, orders, items: num(row!.items), average: orders ? revenue / orders : 0 };
  }

  async overview(q: RangeQuery) {
    const { from, to, start, end, days } = this.range(q);
    const span = end.getTime() - start.getTime();
    const prevStart = new Date(start.getTime() - span);
    const [cur, prev] = await Promise.all([this.totals(start, end), this.totals(prevStart, start)]);

    const [daily, paymentMethods, fulfillment, topProducts, statuses, refunds, customers] = await Promise.all([
      this.prisma.$queryRaw<{ d: string; revenue: Prisma.Decimal; orders: bigint }[]>(Prisma.sql`
        SELECT ${diliDay(Prisma.sql`o."paidAt"`)} AS d, SUM(o."grandTotal") AS revenue, COUNT(*) AS orders
          FROM orders o WHERE ${this.paidWhere(start, end)} GROUP BY 1 ORDER BY 1`),
      this.prisma.$queryRaw<{ method: string; payments: bigint; amount: Prisma.Decimal }[]>(Prisma.sql`
        SELECT p.method::text AS method, COUNT(*) AS payments, SUM(p.amount) AS amount
          FROM payments p JOIN orders o ON o.id = p."orderId"
         WHERE p."paidAt" >= ${ts(start)} AND p."paidAt" < ${ts(end)} AND p.status IN ('PAID', 'PARTIALLY_REFUNDED') AND o.status <> 'CANCELLED'
         GROUP BY p.method ORDER BY amount DESC`),
      this.prisma.$queryRaw<{ method: string; orders: bigint; revenue: Prisma.Decimal }[]>(Prisma.sql`
        SELECT o."fulfillmentMethod"::text AS method, COUNT(*) AS orders, SUM(o."grandTotal") AS revenue
          FROM orders o WHERE ${this.paidWhere(start, end)} GROUP BY 1`),
      this.prisma.$queryRaw<{ productId: string; title: string; units: bigint; revenue: Prisma.Decimal }[]>(Prisma.sql`
        SELECT oi."productId", MAX(oi."productTitle") AS title, SUM(oi.quantity) AS units, SUM(oi."lineTotal") AS revenue
          FROM order_items oi JOIN orders o ON o.id = oi."orderId"
         WHERE ${this.paidWhere(start, end)} GROUP BY oi."productId" ORDER BY revenue DESC LIMIT 10`),
      this.prisma.order.groupBy({ by: ["status"], where: { businessDate: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${to}T00:00:00Z`) } }, _count: { _all: true } }),
      this.prisma.refund.aggregate({ where: { status: "PROCESSED", processedAt: { gte: start, lt: end } }, _sum: { amount: true } }),
      this.prisma.user.count({ where: { role: "CUSTOMER", createdAt: { gte: start, lt: end }, deletedAt: null } }),
    ]);

    const byDay = new Map(daily.map((r) => [r.d, r]));
    const revenueByDay = Array.from({ length: days }, (_, i) => {
      const date = addDays(from, i);
      const r = byDay.get(date);
      return { date, revenue: money(r?.revenue ?? 0), orders: num(r?.orders) };
    });

    // 12 Dili months ending with the month of `to`
    const [ty, tm] = to.split("-").map(Number) as [number, number];
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(ty, tm - 1 - (11 - i), 1));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    });
    const monthRows = await this.prisma.$queryRaw<{ m: string; revenue: Prisma.Decimal; orders: bigint }[]>(Prisma.sql`
      SELECT ${diliMonth(Prisma.sql`o."paidAt"`)} AS m, SUM(o."grandTotal") AS revenue, COUNT(*) AS orders
        FROM orders o WHERE ${this.paidWhere(diliMonthStart(months[0]!), diliMonthEnd(months[11]!))} GROUP BY 1`);
    const byMonth = new Map(monthRows.map((r) => [r.m, r]));

    const today = diliDateString(new Date());
    const todayTotals = await this.totals(diliDayStart(today), diliDayEnd(today));
    const delta = (a: number, b: number) => (b === 0 ? (a === 0 ? 0 : null) : Math.round(((a - b) / b) * 1000) / 10);

    return {
      range: { from, to, days, timezone: "Asia/Dili", currency: "USD" },
      totals: {
        revenue: cur.revenue.toFixed(2), orders: cur.orders, averageOrderValue: cur.average.toFixed(2), itemsSold: cur.items,
        refunds: money(refunds._sum.amount ?? 0), newCustomers: customers,
        previous: { revenue: prev.revenue.toFixed(2), orders: prev.orders },
        /** % change vs the previous period of equal length (null when the previous period was 0) */
        change: { revenuePct: delta(cur.revenue, prev.revenue), ordersPct: delta(cur.orders, prev.orders) },
      },
      today: { date: today, revenue: todayTotals.revenue.toFixed(2), orders: todayTotals.orders },
      revenueByDay,
      revenueByMonth: months.map((m) => ({ month: m, revenue: money(byMonth.get(m)?.revenue ?? 0), orders: num(byMonth.get(m)?.orders) })),
      ordersByStatus: statuses.map((s) => ({ status: s.status, count: s._count._all })),
      paymentMethods: paymentMethods.map((m) => ({ method: m.method, payments: num(m.payments), amount: money(m.amount) })),
      fulfillment: fulfillment.map((f) => ({ method: f.method, orders: num(f.orders), revenue: money(f.revenue) })),
      topProducts: topProducts.map((p) => ({ productId: p.productId, title: p.title, units: num(p.units), revenue: money(p.revenue) })),
    };
  }

  /** "What needs doing now" counters — also shown to fulfilment staff. */
  async queues() {
    const dayAgo = new Date(Date.now() - DAY_MS);
    const [slips, toPack, ready, shipped, unpaid, needsRefund, webhookFailures, low] = await Promise.all([
      this.prisma.bankTransferProof.count({ where: { status: "SUBMITTED" } }),
      this.prisma.order.count({ where: { status: { in: ["PAID", "PACKING"] } } }),
      this.prisma.order.count({ where: { status: "READY_FOR_PICKUP" } }),
      this.prisma.order.count({ where: { status: "SHIPPED" } }),
      this.prisma.order.count({ where: { status: "PENDING" } }),
      this.prisma.order.count({ where: { status: "CANCELLED", paymentStatus: "PAID" } }),
      this.prisma.webhookLog.count({ where: { processingStatus: "FAILED", receivedAt: { gte: dayAgo } } }),
      this.inventory.lowStock(500),
    ]);
    return { slipsAwaitingVerification: slips, ordersToPack: toPack, readyForPickup: ready, inTransit: shipped, awaitingPayment: unpaid, needsRefund, webhookFailures24h: webhookFailures, lowStockCount: low.length, lowStock: low.slice(0, 8) };
  }

  async audit(q: AuditQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.AuditLogWhereInput = {
      ...(q.action ? { action: { contains: q.action, mode: "insensitive" } } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: diliDayStart(q.from) } : {}), ...(q.to ? { lt: diliDayEnd(q.to) } : {}) } } : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({ where, skip, take, orderBy: { createdAt: "desc" }, include: { actor: { select: { firstName: true, lastName: true, email: true } } } }),
    ]);
    return {
      items: rows.map((r) => ({ id: r.id, createdAt: r.createdAt, action: r.action, entityType: r.entityType, entityId: r.entityId, actorRole: r.actorRole, actor: r.actor ? `${r.actor.firstName} ${r.actor.lastName}` : null, actorEmail: r.actor?.email ?? null, before: r.before, after: r.after, ipAddress: r.ipAddress, requestId: r.requestId })),
      meta: pageMeta(total, page, pageSize),
    };
  }
}

@ApiTags("Admin · Analytics")
@ApiBearerAuth()
@Controller("admin")
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  /** Revenue, orders, payment mix, top products — all in Asia/Dili calendar days. */
  @Roles("SUPER_ADMIN", "STORE_MANAGER", "FINANCE_STAFF")
  @Get("analytics/overview")
  overview(@Query() q: RangeQuery) {
    return this.analytics.overview(q);
  }

  @Roles("SUPER_ADMIN", "STORE_MANAGER", "FINANCE_STAFF", "FULFILLMENT_STAFF")
  @Get("analytics/queues")
  queues() {
    return this.analytics.queues();
  }

  @Roles("SUPER_ADMIN")
  @Get("audit-logs")
  audit(@Query() q: AuditQuery) {
    return this.analytics.audit(q);
  }
}

@Module({ imports: [InventoryModule], controllers: [AnalyticsController], providers: [AnalyticsService] })
export class AnalyticsModule {}
