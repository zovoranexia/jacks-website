import { BadRequestException, Injectable, Module } from "@nestjs/common";
import type { DiscountCode } from "@jackstl/database";
import { FulfillmentValue, isWithinWindow } from "@jackstl/shared";
import { Db, PrismaService } from "../common/prisma/prisma.module";
import { D, Dec, maxDec, minDec, money, pickTranslation, round2, ZERO } from "../common/helpers";
import { RewardsModule, RewardsService } from "../rewards/rewards.module";
import { SettingsService } from "../settings/settings.module";

export interface LineInput {
  variantId: string;
  quantity: number;
}

export type LineIssue = "UNAVAILABLE" | "OUT_OF_STOCK" | "INSUFFICIENT_STOCK";

export interface PricedLine {
  variantId: string;
  productId: string;
  productSlug: string;
  sku: string;
  title: string;
  variantLabel: string | null;
  imageUrl: string | null;
  quantity: number;
  unitPrice: Dec;
  compareAtPrice: Dec | null;
  flashSaleItemId: string | null;
  flashSaleEndsAt: Date | null;
  lineTotal: Dec;
  available: number;
  issue?: LineIssue;
}

export interface QuoteInput {
  lines: LineInput[];
  locale: string;
  userId?: string | null;
  fulfillment?: { method: FulfillmentValue; municipalityId?: string | null };
  discountCode?: string | null;
  redeemPoints?: number;
  now?: Date;
}

export interface Quote {
  lines: PricedLine[];
  issues: { variantId: string; sku: string; issue: LineIssue; available: number }[];
  subtotal: Dec;
  discount: { code: string; id: string; type: string; amount: Dec } | null;
  rewards: { pointsRedeemed: number; discount: Dec };
  shipping: { fee: Dec; free: boolean; reason: "PICKUP" | "THRESHOLD" | "CODE" | null };
  tax: Dec;
  grandTotal: Dec;
  pointsToEarn: number;
}

/** Serialise a Quote for API responses (all money as "12.50" strings). */
export function quoteView(q: Quote) {
  return {
    lines: q.lines.map((l) => ({
      variantId: l.variantId, productId: l.productId, productSlug: l.productSlug, sku: l.sku, title: l.title,
      variantLabel: l.variantLabel, imageUrl: l.imageUrl, quantity: l.quantity,
      unitPrice: money(l.unitPrice), compareAtPrice: money(l.compareAtPrice), lineTotal: money(l.lineTotal),
      onFlashSale: !!l.flashSaleItemId, flashSaleEndsAt: l.flashSaleEndsAt, available: l.available, issue: l.issue ?? null,
    })),
    issues: q.issues,
    subtotal: money(q.subtotal),
    discount: q.discount && { code: q.discount.code, type: q.discount.type, amount: money(q.discount.amount) },
    rewards: { pointsRedeemed: q.rewards.pointsRedeemed, discount: money(q.rewards.discount) },
    shipping: { fee: money(q.shipping.fee), free: q.shipping.free, reason: q.shipping.reason },
    tax: money(q.tax),
    grandTotal: money(q.grandTotal),
    pointsToEarn: q.pointsToEarn,
  };
}

@Injectable()
export class PricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rewards: RewardsService,
    private readonly settings: SettingsService,
  ) {}

  /** Cheapest currently-valid flash price per variant (only if the sale still has enough units for `qty`). */
  async activeFlashItems(db: Db, variantIds: string[], now: Date) {
    if (!variantIds.length) return new Map<string, { id: string; salePrice: Dec; endsAt: Date; remaining: number | null }[]>();
    const items = await db.flashSaleItem.findMany({
      where: { variantId: { in: variantIds }, flashSale: { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } } },
      include: { flashSale: { select: { endsAt: true } } },
    });
    const byVariant = new Map<string, { id: string; salePrice: Dec; endsAt: Date; remaining: number | null }[]>();
    for (const i of items) {
      const arr = byVariant.get(i.variantId) ?? [];
      arr.push({ id: i.id, salePrice: i.salePrice, endsAt: i.flashSale.endsAt, remaining: i.quantityLimit === null ? null : i.quantityLimit - i.quantitySold });
      byVariant.set(i.variantId, arr);
    }
    return byVariant;
  }

  /** Price each cart/order line with live catalog data, flash-sale pricing and stock availability. */
  async priceLines(db: Db, lines: LineInput[], locale: string, now = new Date()): Promise<PricedLine[]> {
    const merged = new Map<string, number>();
    for (const l of lines) merged.set(l.variantId, (merged.get(l.variantId) ?? 0) + l.quantity);
    const ids = [...merged.keys()];
    const variants = await db.productVariant.findMany({
      where: { id: { in: ids } },
      include: {
        product: { include: { translations: true, images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] } } },
        attributeValues: { include: { attribute: true, attributeValue: { include: { translations: true } } } },
      },
    });
    const byId = new Map(variants.map((v) => [v.id, v]));
    const flash = await this.activeFlashItems(db, ids, now);

    return ids.map((id) => {
      const quantity = merged.get(id)!;
      const v = byId.get(id);
      if (!v || v.deletedAt || !v.isActive || v.product.deletedAt || v.product.status !== "ACTIVE") {
        return {
          variantId: id, productId: v?.productId ?? "", productSlug: v?.product.slug ?? "", sku: v?.sku ?? "", title: "Unavailable item",
          variantLabel: null, imageUrl: null, quantity, unitPrice: ZERO, compareAtPrice: null, flashSaleItemId: null, flashSaleEndsAt: null,
          lineTotal: ZERO, available: 0, issue: "UNAVAILABLE" as const,
        };
      }
      const label = v.attributeValues
        .sort((a, b) => a.attribute.sortOrder - b.attribute.sortOrder)
        .map((av) => pickTranslation(av.attributeValue.translations, locale)?.label ?? av.attributeValue.code)
        .join(" / ");
      const available = v.trackInventory ? Math.max(0, v.stockOnHand - v.stockReserved) : 9999;
      let issue: LineIssue | undefined;
      if (v.trackInventory && !v.allowBackorder) {
        if (available <= 0) issue = "OUT_OF_STOCK";
        else if (available < quantity) issue = "INSUFFICIENT_STOCK";
      }
      // flash sale: cheapest option that still has enough units for the whole line
      let unitPrice = v.price;
      let flashSaleItemId: string | null = null;
      let flashSaleEndsAt: Date | null = null;
      for (const f of flash.get(id) ?? []) {
        if ((f.remaining === null || f.remaining >= quantity) && f.salePrice.lessThan(unitPrice)) {
          unitPrice = f.salePrice;
          flashSaleItemId = f.id;
          flashSaleEndsAt = f.endsAt;
        }
      }
      const compareAt = flashSaleItemId ? v.price : v.compareAtPrice && v.compareAtPrice.greaterThan(v.price) ? v.compareAtPrice : null;
      return {
        variantId: id, productId: v.productId, productSlug: v.product.slug, sku: v.sku,
        title: pickTranslation(v.product.translations, locale)?.title ?? v.product.slug,
        variantLabel: label || null,
        imageUrl: (v.product.images.find((i) => i.variantId === id) ?? v.product.images[0])?.url ?? null,
        quantity, unitPrice, compareAtPrice: compareAt, flashSaleItemId, flashSaleEndsAt,
        lineTotal: round2(unitPrice.mul(quantity)), available, issue,
      };
    });
  }

  /** Validate a promo code and compute its value. Throws 400 with a machine-readable reason. */
  async applyDiscountCode(db: Db, rawCode: string, subtotal: Dec, userId: string | null | undefined, now: Date) {
    const code = rawCode.trim().toUpperCase();
    const fail = (reason: string, message: string): never => {
      throw new BadRequestException({ message, code: "INVALID_DISCOUNT_CODE", details: { reason } });
    };
    const dc: DiscountCode | null = await db.discountCode.findUnique({ where: { code } });
    if (!dc || !dc.isActive) return fail("NOT_FOUND", "This promo code is not valid");
    if (!isWithinWindow(now, dc.startsAt, dc.endsAt)) return fail("OUT_OF_WINDOW", "This promo code is not active right now");
    if (dc.minOrderAmount && subtotal.lessThan(dc.minOrderAmount)) return fail("MIN_ORDER", `Spend at least $${dc.minOrderAmount.toFixed(2)} to use this code`);
    if (dc.usageLimit !== null && dc.usedCount >= dc.usageLimit) return fail("EXHAUSTED", "This promo code has been fully redeemed");
    if (dc.usageLimitPerUser !== null) {
      if (!userId) return fail("LOGIN_REQUIRED", "Sign in to use this promo code");
      const used = await db.discountRedemption.count({ where: { discountCodeId: dc.id, userId } });
      if (used >= dc.usageLimitPerUser) return fail("PER_USER_LIMIT", "You've already used this promo code");
    }
    let amount = ZERO;
    if (dc.type === "PERCENTAGE") {
      amount = round2(subtotal.mul(dc.value).div(100));
      if (dc.maxDiscountAmount) amount = minDec(amount, dc.maxDiscountAmount);
    } else if (dc.type === "FIXED_AMOUNT") amount = minDec(dc.value, subtotal);
    return { dc, amount: minDec(amount, subtotal) };
  }

  async shippingFee(db: Db, method: FulfillmentValue, municipalityId: string | null | undefined, subtotal: Dec, codeGivesFreeShipping: boolean) {
    if (method === "PICKUP") return { fee: ZERO, free: true, reason: "PICKUP" as const };
    if (!municipalityId) throw new BadRequestException("A delivery municipality is required");
    const rate = await db.shippingRate.findFirst({ where: { municipalityId, isActive: true, municipality: { isActive: true } } });
    if (!rate) throw new BadRequestException({ message: "Delivery is not available to this municipality", code: "DELIVERY_UNAVAILABLE" });
    if (codeGivesFreeShipping) return { fee: ZERO, free: true, reason: "CODE" as const };
    if (rate.freeShippingThreshold && subtotal.greaterThanOrEqualTo(rate.freeShippingThreshold)) return { fee: ZERO, free: true, reason: "THRESHOLD" as const };
    return { fee: rate.fee, free: false, reason: null };
  }

  /** The single source of truth for totals — used by cart preview, checkout quote and order creation. */
  async quote(db: Db, input: QuoteInput): Promise<Quote> {
    const now = input.now ?? new Date();
    const lines = await this.priceLines(db, input.lines, input.locale, now);
    const issues = lines
      .filter((l) => l.issue)
      .map((l) => ({ variantId: l.variantId, sku: l.sku, issue: l.issue!, available: l.available }));
    const subtotal = lines.reduce((s, l) => s.add(l.lineTotal), ZERO);

    let discount: Quote["discount"] = null;
    let freeShippingCode = false;
    if (input.discountCode?.trim()) {
      const { dc, amount } = await this.applyDiscountCode(db, input.discountCode, subtotal, input.userId, now);
      discount = { code: dc.code, id: dc.id, type: dc.type, amount };
      freeShippingCode = dc.type === "FREE_SHIPPING";
    }
    const discountAmount = discount?.amount ?? ZERO;

    // ---- rewards redemption (clamped so the merchandise total never goes below $0)
    let pointsRedeemed = 0;
    let rewardDiscount = ZERO;
    const requested = Math.max(0, Math.floor(input.redeemPoints ?? 0));
    if (requested > 0) {
      if (!input.userId) throw new BadRequestException({ message: "Sign in to redeem reward points", code: "LOGIN_REQUIRED" });
      const cfg = await this.settings.rewards();
      const account = await this.rewards.ensureAccount(input.userId, db);
      if (requested < cfg.minRedeemPoints)
        throw new BadRequestException({ message: `Minimum redemption is ${cfg.minRedeemPoints} points`, code: "BELOW_MIN_REDEEM" });
      if (requested > account.pointsBalance) throw new BadRequestException({ message: "Not enough reward points", code: "INSUFFICIENT_POINTS" });
      const cap = maxDec(subtotal.sub(discountAmount), ZERO);
      pointsRedeemed = Math.min(requested, this.rewards.pointsForValue(cap, cfg.pointsPerUsdRedeemed));
      rewardDiscount = minDec(this.rewards.redeemValue(pointsRedeemed, cfg.pointsPerUsdRedeemed), cap);
    }

    const shipping = input.fulfillment
      ? await this.shippingFee(db, input.fulfillment.method, input.fulfillment.municipalityId, subtotal, freeShippingCode)
      : { fee: ZERO, free: false, reason: null };
    const tax = ZERO; // Timor-Leste: no VAT/GST charged at checkout today (kept for future use)
    const grandTotal = round2(subtotal.sub(discountAmount).sub(rewardDiscount).add(shipping.fee).add(tax));

    const cfg = await this.settings.rewards();
    const multiplier = await this.rewards.tierMultiplier(input.userId ?? null, db);
    const pointsToEarn = this.rewards.computeEarn(subtotal.sub(discountAmount).sub(rewardDiscount), cfg.pointsPerUsd, multiplier);

    return { lines, issues, subtotal, discount, rewards: { pointsRedeemed, discount: rewardDiscount }, shipping, tax, grandTotal, pointsToEarn };
  }
}

@Module({ imports: [RewardsModule], providers: [PricingService], exports: [PricingService] })
export class PricingModule {}
