import { BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Patch, Post, Res } from "@nestjs/common";
import { ApiBearerAuth, ApiHeader, ApiTags } from "@nestjs/swagger";
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from "class-validator";
import { randomBytes } from "node:crypto";
import type { Response } from "express";
import { Cart } from "@jackstl/database";
import { PrismaService } from "../common/prisma/prisma.module";
import { AuthUser, CurrentUser, Locale, Public } from "../common/decorators";
import { PricingModule, PricingService, quoteView } from "../pricing/pricing.module";

export const MAX_QTY_PER_LINE = 20;
const GUEST_CART_DAYS = 30;

export class AddCartItemDto {
  @IsUUID() variantId: string;
  @IsInt() @Min(1) @Max(MAX_QTY_PER_LINE) quantity: number;
}
export class UpdateCartItemDto {
  /** 0 removes the line */
  @IsInt() @Min(0) @Max(MAX_QTY_PER_LINE) quantity: number;
}
export class MergeCartDto {
  @IsString() @MaxLength(100) cartToken: string;
}
export class CartPreviewDto {
  @IsOptional() @IsString() @MaxLength(40) discountCode?: string;
}

/**
 * Carts are persisted for signed-in users (by userId) and guests (by opaque `x-cart-token`).
 * Prices are never stored on the cart — every read re-prices against the live catalog.
 */
@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
  ) {}

  /** Resolve (or create) the caller's cart. */
  async resolve(user: AuthUser | undefined, token: string | undefined, create: boolean): Promise<Cart | null> {
    if (user) {
      return (
        (await this.prisma.cart.findUnique({ where: { userId: user.id } })) ??
        (create ? await this.prisma.cart.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} }) : null)
      );
    }
    if (token) {
      const cart = await this.prisma.cart.findFirst({ where: { sessionToken: token, userId: null } });
      if (cart) return cart;
    }
    if (!create) return null;
    return this.prisma.cart.create({
      data: { sessionToken: randomBytes(24).toString("base64url"), expiresAt: new Date(Date.now() + GUEST_CART_DAYS * 86_400_000) },
    });
  }

  async view(cart: Cart | null, locale: string, userId?: string, discountCode?: string) {
    const items = cart ? await this.prisma.cartItem.findMany({ where: { cartId: cart.id }, orderBy: { createdAt: "asc" } }) : [];
    const quote = await this.pricing.quote(this.prisma, {
      lines: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), locale, userId, discountCode: discountCode ?? undefined,
    });
    return { cartToken: cart?.userId ? undefined : cart?.sessionToken, itemCount: items.reduce((s, i) => s + i.quantity, 0), ...quoteView(quote) };
  }

  async add(cart: Cart, dto: AddCartItemDto) {
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: dto.variantId, isActive: true, deletedAt: null, product: { status: "ACTIVE", deletedAt: null } },
    });
    if (!variant) throw new BadRequestException({ message: "This item is not available", code: "VARIANT_UNAVAILABLE" });
    const existing = await this.prisma.cartItem.findUnique({ where: { cartId_variantId: { cartId: cart.id, variantId: dto.variantId } } });
    const quantity = Math.min((existing?.quantity ?? 0) + dto.quantity, MAX_QTY_PER_LINE);
    if (variant.trackInventory && !variant.allowBackorder && variant.stockOnHand - variant.stockReserved < quantity)
      throw new BadRequestException({ message: "Not enough stock for the requested quantity", code: "INSUFFICIENT_STOCK", details: { available: Math.max(0, variant.stockOnHand - variant.stockReserved) } });
    await this.prisma.cartItem.upsert({
      where: { cartId_variantId: { cartId: cart.id, variantId: dto.variantId } },
      create: { cartId: cart.id, variantId: dto.variantId, quantity },
      update: { quantity },
    });
  }

  async setQuantity(cart: Cart, variantId: string, quantity: number) {
    if (quantity === 0) {
      await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id, variantId } });
      return;
    }
    const res = await this.prisma.cartItem.updateMany({ where: { cartId: cart.id, variantId }, data: { quantity } });
    if (!res.count) throw new BadRequestException("Item is not in the cart");
  }

  async clear(cart: Cart) {
    await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
  }

  /** After sign-in: fold the guest cart into the account cart (quantities add, capped). */
  async merge(userId: string, guestToken: string) {
    const guest = await this.prisma.cart.findFirst({ where: { sessionToken: guestToken, userId: null }, include: { items: true } });
    const mine = await this.prisma.cart.upsert({ where: { userId }, create: { userId }, update: {} });
    if (guest) {
      await this.prisma.$transaction(async (tx) => {
        for (const it of guest.items) {
          const ex = await tx.cartItem.findUnique({ where: { cartId_variantId: { cartId: mine.id, variantId: it.variantId } } });
          await tx.cartItem.upsert({
            where: { cartId_variantId: { cartId: mine.id, variantId: it.variantId } },
            create: { cartId: mine.id, variantId: it.variantId, quantity: it.quantity },
            update: { quantity: Math.min((ex?.quantity ?? 0) + it.quantity, MAX_QTY_PER_LINE) },
          });
        }
        await tx.cart.delete({ where: { id: guest.id } });
      });
    }
    return mine;
  }

  async purgeExpiredGuestCarts() {
    const res = await this.prisma.cart.deleteMany({ where: { userId: null, expiresAt: { lt: new Date() } } });
    return res.count;
  }
}

@ApiTags("Cart")
@Public()
@ApiHeader({ name: "x-cart-token", required: false, description: "Guest cart token (returned as cartToken). Not needed when signed in." })
@Controller("cart")
export class CartController {
  constructor(private readonly carts: CartService) {}

  @Get()
  async get(@CurrentUser() u: AuthUser | undefined, @Headers("x-cart-token") token: string | undefined, @Locale() locale: string) {
    return this.carts.view(await this.carts.resolve(u, token, false), locale, u?.id);
  }

  /** Price the cart with a promo code (preview only; nothing is stored). */
  @Post("preview")
  @HttpCode(200)
  async preview(@Body() dto: CartPreviewDto, @CurrentUser() u: AuthUser | undefined, @Headers("x-cart-token") token: string | undefined, @Locale() locale: string) {
    return this.carts.view(await this.carts.resolve(u, token, false), locale, u?.id, dto.discountCode);
  }

  @Post("items")
  async add(@Body() dto: AddCartItemDto, @CurrentUser() u: AuthUser | undefined, @Headers("x-cart-token") token: string | undefined, @Locale() locale: string, @Res({ passthrough: true }) res: Response) {
    const cart = (await this.carts.resolve(u, token, true))!;
    await this.carts.add(cart, dto);
    if (!u) res.setHeader("x-cart-token", cart.sessionToken!);
    return this.carts.view(cart, locale, u?.id);
  }

  @Patch("items/:variantId")
  async update(@Param("variantId", ParseUUIDPipe) variantId: string, @Body() dto: UpdateCartItemDto, @CurrentUser() u: AuthUser | undefined, @Headers("x-cart-token") token: string | undefined, @Locale() locale: string) {
    const cart = await this.carts.resolve(u, token, false);
    if (!cart) throw new BadRequestException("Cart is empty");
    await this.carts.setQuantity(cart, variantId, dto.quantity);
    return this.carts.view(cart, locale, u?.id);
  }

  @Delete("items/:variantId")
  async remove(@Param("variantId", ParseUUIDPipe) variantId: string, @CurrentUser() u: AuthUser | undefined, @Headers("x-cart-token") token: string | undefined, @Locale() locale: string) {
    const cart = await this.carts.resolve(u, token, false);
    if (cart) await this.carts.setQuantity(cart, variantId, 0);
    return this.carts.view(cart, locale, u?.id);
  }

  @Delete()
  async clear(@CurrentUser() u: AuthUser | undefined, @Headers("x-cart-token") token: string | undefined, @Locale() locale: string) {
    const cart = await this.carts.resolve(u, token, false);
    if (cart) await this.carts.clear(cart);
    return this.carts.view(cart, locale, u?.id);
  }

  @ApiBearerAuth()
  @Post("merge")
  @HttpCode(200)
  async merge(@Body() dto: MergeCartDto, @CurrentUser() u: AuthUser | undefined, @Locale() locale: string) {
    if (!u) throw new BadRequestException("Sign in to merge carts");
    return this.carts.view(await this.carts.merge(u.id, dto.cartToken), locale, u.id);
  }
}

@Module({ imports: [PricingModule], controllers: [CartController], providers: [CartService], exports: [CartService] })
export class CartModule {}
