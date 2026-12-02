import { BadRequestException, ConflictException, Injectable, Module, NotFoundException } from "@nestjs/common";
import { Prisma, StockMovementType } from "@jackstl/database";
import { Db, PrismaService, Tx } from "../common/prisma/prisma.module";

export interface StockLine {
  variantId: string;
  quantity: number;
}

type StockRow = { stockOnHand: number; stockReserved: number };

/**
 * Live stock = stockOnHand − stockReserved (single location: Timor Plaza).
 * Lifecycle of one unit:  reserve (order created) → commitSale (payment confirmed)
 *                       ↘ release (cancelled/expired before payment)   ↘ returnStock (cancelled after payment)
 * All mutations are single atomic UPDATEs guarded in SQL (no read-modify-write races) and write an
 * append-only StockMovement. DB CHECK constraints are the final backstop against overselling.
 */
@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  private async move(
    tx: Db,
    variantId: string,
    type: StockMovementType,
    after: StockRow,
    deltaOnHand: number,
    deltaReserved: number,
    extra: { orderId?: string; actorId?: string; reason?: string },
  ) {
    await tx.stockMovement.create({
      data: {
        variantId, type, deltaOnHand, deltaReserved,
        onHandAfter: after.stockOnHand, reservedAfter: after.stockReserved,
        orderId: extra.orderId, actorId: extra.actorId, reason: extra.reason,
      },
    });
  }

  /** Reserve stock for an order. Throws 409 OUT_OF_STOCK naming the offending SKU. */
  async reserve(tx: Tx, lines: StockLine[], orderId: string) {
    const merged = this.merge(lines).sort((a, b) => a.variantId.localeCompare(b.variantId)); // stable lock order → no deadlocks
    for (const l of merged) {
      const v = await tx.productVariant.findFirst({ where: { id: l.variantId, isActive: true, deletedAt: null }, select: { sku: true, trackInventory: true } });
      if (!v) throw new ConflictException({ message: "An item in your order is no longer available", code: "VARIANT_UNAVAILABLE", details: { variantId: l.variantId } });
      if (!v.trackInventory) continue;
      const rows = await tx.$queryRaw<StockRow[]>(Prisma.sql`
        UPDATE product_variants
           SET "stockReserved" = "stockReserved" + ${l.quantity}, "updatedAt" = now()
         WHERE id = ${l.variantId}::uuid
           AND ("allowBackorder" OR "stockOnHand" - "stockReserved" >= ${l.quantity})
        RETURNING "stockOnHand", "stockReserved"`);
      if (!rows[0]) throw new ConflictException({ message: `Not enough stock for ${v.sku}`, code: "OUT_OF_STOCK", details: { variantId: l.variantId, sku: v.sku } });
      await this.move(tx, l.variantId, "RESERVATION", rows[0], 0, l.quantity, { orderId });
    }
  }

  private async orderLines(tx: Db, orderId: string): Promise<StockLine[]> {
    const items = await tx.orderItem.findMany({ where: { orderId }, select: { variantId: true, quantity: true, variant: { select: { trackInventory: true } } } });
    return this.merge(items.filter((i) => i.variant.trackInventory).map((i) => ({ variantId: i.variantId, quantity: i.quantity })));
  }

  private async has(tx: Db, orderId: string, types: StockMovementType[]) {
    return !!(await tx.stockMovement.findFirst({ where: { orderId, type: { in: types } }, select: { id: true } }));
  }

  /** Unpaid order cancelled/expired → give reservations back. Idempotent. */
  async release(tx: Tx, orderId: string, reason = "order cancelled") {
    if (await this.has(tx, orderId, ["RESERVATION_RELEASE", "SALE"])) return;
    for (const l of await this.orderLines(tx, orderId)) {
      const rows = await tx.$queryRaw<StockRow[]>(Prisma.sql`
        UPDATE product_variants SET "stockReserved" = GREATEST("stockReserved" - ${l.quantity}, 0), "updatedAt" = now()
         WHERE id = ${l.variantId}::uuid RETURNING "stockOnHand", "stockReserved"`);
      if (rows[0]) await this.move(tx, l.variantId, "RESERVATION_RELEASE", rows[0], 0, -l.quantity, { orderId, reason });
    }
  }

  /** Payment confirmed → reservation becomes a sale (stock physically leaves). Idempotent. */
  async commitSale(tx: Tx, orderId: string) {
    if (await this.has(tx, orderId, ["SALE"])) return;
    for (const l of await this.orderLines(tx, orderId)) {
      const rows = await tx.$queryRaw<StockRow[]>(Prisma.sql`
        UPDATE product_variants
           SET "stockOnHand" = GREATEST("stockOnHand" - ${l.quantity}, 0),
               "stockReserved" = GREATEST("stockReserved" - ${l.quantity}, 0), "updatedAt" = now()
         WHERE id = ${l.variantId}::uuid RETURNING "stockOnHand", "stockReserved"`);
      if (rows[0]) await this.move(tx, l.variantId, "SALE", rows[0], -l.quantity, -l.quantity, { orderId });
    }
  }

  /** Paid order cancelled → goods go back on the shelf. Idempotent. */
  async returnStock(tx: Tx, orderId: string, reason = "paid order cancelled") {
    if (!(await this.has(tx, orderId, ["SALE"])) || (await this.has(tx, orderId, ["RETURN"]))) return;
    for (const l of await this.orderLines(tx, orderId)) {
      const rows = await tx.$queryRaw<StockRow[]>(Prisma.sql`
        UPDATE product_variants SET "stockOnHand" = "stockOnHand" + ${l.quantity}, "updatedAt" = now()
         WHERE id = ${l.variantId}::uuid RETURNING "stockOnHand", "stockReserved"`);
      if (rows[0]) await this.move(tx, l.variantId, "RETURN", rows[0], l.quantity, 0, { orderId, reason });
    }
  }

  /** Back-office adjustment: pass `delta` (±) or an absolute `set` count from a stock-take. */
  async adjust(variantId: string, input: { delta?: number; set?: number; reason: string }, actorId: string) {
    if ((input.delta === undefined) === (input.set === undefined)) throw new BadRequestException("Provide exactly one of delta or set");
    return this.prisma.$transaction(async (tx) => {
      const v = await tx.productVariant.findFirst({ where: { id: variantId, deletedAt: null } });
      if (!v) throw new NotFoundException("Variant not found");
      const delta = input.set !== undefined ? input.set - v.stockOnHand : input.delta!;
      if (delta === 0) return { stockOnHand: v.stockOnHand, stockReserved: v.stockReserved };
      if (!v.allowBackorder && v.stockOnHand + delta < v.stockReserved)
        throw new ConflictException({ message: `Cannot reduce below reserved units (${v.stockReserved})`, code: "BELOW_RESERVED" });
      if (v.stockOnHand + delta < 0) throw new BadRequestException("Stock cannot be negative");
      const rows = await tx.$queryRaw<StockRow[]>(Prisma.sql`
        UPDATE product_variants SET "stockOnHand" = "stockOnHand" + ${delta}, "updatedAt" = now()
         WHERE id = ${variantId}::uuid RETURNING "stockOnHand", "stockReserved"`);
      await this.move(tx, variantId, delta > 0 && /receipt|received|restock/i.test(input.reason) ? "RECEIPT" : "ADJUSTMENT", rows[0]!, delta, 0, { actorId, reason: input.reason });
      return rows[0]!;
    });
  }

  async lowStock(limit = 100) {
    // Prisma can't compare two columns in `where`, so use SQL.
    const rows = await this.prisma.$queryRaw<
      { id: string; sku: string; productId: string; stockOnHand: number; stockReserved: number; lowStockThreshold: number }[]
    >(Prisma.sql`
      SELECT v.id, v.sku, v."productId", v."stockOnHand", v."stockReserved", v."lowStockThreshold"
        FROM product_variants v JOIN products p ON p.id = v."productId"
       WHERE v."trackInventory" AND v."isActive" AND v."deletedAt" IS NULL AND p."deletedAt" IS NULL AND p.status = 'ACTIVE'
         AND (v."stockOnHand" - v."stockReserved") <= v."lowStockThreshold"
       ORDER BY (v."stockOnHand" - v."stockReserved") ASC, v.sku ASC LIMIT ${limit}`);
    const products = await this.prisma.productTranslation.findMany({
      where: { productId: { in: [...new Set(rows.map((r) => r.productId))] }, locale: "en" },
      select: { productId: true, title: true },
    });
    const titles = new Map(products.map((p) => [p.productId, p.title]));
    return rows.map((r) => ({ ...r, available: r.stockOnHand - r.stockReserved, productTitle: titles.get(r.productId) ?? null }));
  }

  movements(variantId: string, take = 100) {
    return this.prisma.stockMovement.findMany({ where: { variantId }, orderBy: { createdAt: "desc" }, take });
  }

  private merge(lines: StockLine[]): StockLine[] {
    const m = new Map<string, number>();
    for (const l of lines) m.set(l.variantId, (m.get(l.variantId) ?? 0) + l.quantity);
    return [...m].map(([variantId, quantity]) => ({ variantId, quantity }));
  }
}

@Module({ providers: [InventoryService], exports: [InventoryService] })
export class InventoryModule {}
