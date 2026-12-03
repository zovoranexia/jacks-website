import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param,
  ParseUUIDPipe, Patch, Post, Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags, PartialType } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength, ValidateNested,
} from "class-validator";
import { Prisma } from "@jackstl/database";
import { LOCALE_CODES } from "@jackstl/shared";
import { PrismaService } from "../common/prisma/prisma.module";
import { AuthUser, CurrentUser, Roles } from "../common/decorators";
import { D, money, pageArgs, pageMeta, PageQuery, pickTranslation } from "../common/helpers";
import { AuditService } from "../audit/audit.module";

const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const ROLES = ["SUPER_ADMIN", "STORE_MANAGER"] as const;

// ------------------------------------------------------------------ DTOs
export class DiscountCodeDto {
  @Matches(/^[A-Za-z0-9][A-Za-z0-9_-]{2,31}$/, { message: "code must be 3-32 letters, digits, - or _" }) code: string;
  @IsOptional() @IsString() @MaxLength(200) description?: string;
  @IsIn(["PERCENTAGE", "FIXED_AMOUNT", "FREE_SHIPPING"]) type: "PERCENTAGE" | "FIXED_AMOUNT" | "FREE_SHIPPING";
  /** PERCENTAGE: 1–100 · FIXED_AMOUNT: USD · FREE_SHIPPING: ignored */
  @IsOptional() @Matches(MONEY) value?: string;
  @IsOptional() @Matches(MONEY) minOrderAmount?: string | null;
  @IsOptional() @Matches(MONEY) maxDiscountAmount?: string | null;
  @IsOptional() @IsInt() @Min(1) usageLimit?: number | null;
  @IsOptional() @IsInt() @Min(1) usageLimitPerUser?: number | null;
  @IsOptional() @IsDateString() startsAt?: string | null;
  @IsOptional() @IsDateString() endsAt?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

/** PATCH body: every field optional (the create DTO requires them all). */
export class DiscountCodeUpdateDto extends PartialType(DiscountCodeDto) {}

export class FlashItemDto {
  @IsUUID() variantId: string;
  @Matches(MONEY) salePrice: string;
  @IsOptional() @IsInt() @Min(1) quantityLimit?: number | null;
}
export class FlashTranslationDto {
  @IsIn(LOCALE_CODES as string[]) locale: string;
  @IsString() @MinLength(1) @MaxLength(120) title: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
}
export class FlashSaleDto {
  @IsOptional() @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/) @MaxLength(60) slug?: string;
  @IsDateString() startsAt: string;
  @IsDateString() endsAt: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => FlashTranslationDto) translations?: FlashTranslationDto[];
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => FlashItemDto) items?: FlashItemDto[];
}
export class FlashSaleUpdateDto extends PartialType(FlashSaleDto) {}
export class FlashSaleCreateDto extends FlashSaleDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => FlashTranslationDto) override translations: FlashTranslationDto[];
}

export class CodeListQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(40) q?: string;
}
export class VariantSearchQuery {
  @IsString() @MinLength(2) @MaxLength(80) q: string;
}

@Injectable()
export class PromotionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ================================================================ discount codes
  private codeData(dto: Partial<DiscountCodeDto>) {
    const d: Prisma.DiscountCodeUncheckedUpdateInput = {};
    if (dto.description !== undefined) d.description = dto.description;
    if (dto.type !== undefined) d.type = dto.type;
    if (dto.value !== undefined) d.value = D(dto.value);
    if (dto.minOrderAmount !== undefined) d.minOrderAmount = dto.minOrderAmount === null ? null : D(dto.minOrderAmount);
    if (dto.maxDiscountAmount !== undefined) d.maxDiscountAmount = dto.maxDiscountAmount === null ? null : D(dto.maxDiscountAmount);
    if (dto.usageLimit !== undefined) d.usageLimit = dto.usageLimit;
    if (dto.usageLimitPerUser !== undefined) d.usageLimitPerUser = dto.usageLimitPerUser;
    if (dto.startsAt !== undefined) d.startsAt = dto.startsAt === null ? null : new Date(dto.startsAt);
    if (dto.endsAt !== undefined) d.endsAt = dto.endsAt === null ? null : new Date(dto.endsAt);
    if (dto.isActive !== undefined) d.isActive = dto.isActive;
    return d;
  }

  private validateCode(v: { type?: string; value?: Prisma.Decimal | string; startsAt?: Date | null; endsAt?: Date | null }) {
    if (v.type === "PERCENTAGE") {
      const n = D(v.value ?? 0);
      if (n.lessThanOrEqualTo(0) || n.greaterThan(100)) throw new BadRequestException("A percentage discount must be between 1 and 100");
    }
    if (v.type === "FIXED_AMOUNT" && D(v.value ?? 0).lessThanOrEqualTo(0)) throw new BadRequestException("A fixed discount must be greater than $0");
    if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) throw new BadRequestException("endsAt must be after startsAt");
  }

  private codeView(c: Prisma.DiscountCodeGetPayload<object>) {
    const now = new Date();
    const status = !c.isActive ? "DISABLED" : c.startsAt && c.startsAt > now ? "SCHEDULED" : c.endsAt && c.endsAt <= now ? "EXPIRED" : c.usageLimit !== null && c.usedCount >= c.usageLimit ? "EXHAUSTED" : "ACTIVE";
    return { ...c, value: money(c.value), minOrderAmount: money(c.minOrderAmount), maxDiscountAmount: money(c.maxDiscountAmount), status };
  }

  async listCodes(q: CodeListQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.DiscountCodeWhereInput = q.q ? { OR: [{ code: { contains: q.q.toUpperCase() } }, { description: { contains: q.q, mode: "insensitive" } }] } : {};
    const [total, rows] = await Promise.all([this.prisma.discountCode.count({ where }), this.prisma.discountCode.findMany({ where, skip, take, orderBy: { createdAt: "desc" } })]);
    return { items: rows.map((c) => this.codeView(c)), meta: pageMeta(total, page, pageSize) };
  }

  async createCode(dto: DiscountCodeDto, actor: AuthUser) {
    this.validateCode({ type: dto.type, value: dto.value ?? "0", startsAt: dto.startsAt ? new Date(dto.startsAt) : null, endsAt: dto.endsAt ? new Date(dto.endsAt) : null });
    const code = dto.code.toUpperCase();
    const created = await this.prisma.discountCode.create({ data: { ...(this.codeData(dto) as Prisma.DiscountCodeUncheckedCreateInput), code, type: dto.type, value: D(dto.value ?? "0") } });
    await this.audit.recordSafe({ actor, action: "discount.create", entityType: "DiscountCode", entityId: created.id, after: { code, type: dto.type, value: dto.value } });
    return this.codeView(created);
  }

  async updateCode(id: string, dto: Partial<DiscountCodeDto>, actor: AuthUser) {
    const cur = await this.prisma.discountCode.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException("Discount code not found");
    if (dto.code && dto.code.toUpperCase() !== cur.code) throw new BadRequestException("A code can't be renamed — create a new one instead");
    this.validateCode({
      type: dto.type ?? cur.type, value: dto.value ?? cur.value,
      startsAt: dto.startsAt !== undefined ? (dto.startsAt ? new Date(dto.startsAt) : null) : cur.startsAt, endsAt: dto.endsAt !== undefined ? (dto.endsAt ? new Date(dto.endsAt) : null) : cur.endsAt,
    });
    const { code: _ignored, ...rest } = dto;
    const updated = await this.prisma.discountCode.update({ where: { id }, data: this.codeData(rest) });
    await this.audit.recordSafe({ actor, action: "discount.update", entityType: "DiscountCode", entityId: id, before: { isActive: cur.isActive, value: cur.value.toFixed(2) }, after: { isActive: updated.isActive, value: updated.value.toFixed(2) } });
    return this.codeView(updated);
  }

  async deleteCode(id: string, actor: AuthUser) {
    const cur = await this.prisma.discountCode.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException("Discount code not found");
    if (cur.usedCount > 0) throw new ConflictException({ message: "This code has been used — disable it instead of deleting it", code: "CODE_USED" });
    await this.prisma.discountCode.delete({ where: { id } });
    await this.audit.recordSafe({ actor, action: "discount.delete", entityType: "DiscountCode", entityId: id, before: { code: cur.code } });
  }

  // ================================================================ flash sales
  private async validateItems(items: FlashItemDto[]) {
    const ids = items.map((i) => i.variantId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException("A variant can only appear once in a flash sale");
    const variants = await this.prisma.productVariant.findMany({ where: { id: { in: ids }, deletedAt: null } });
    if (variants.length !== ids.length) throw new BadRequestException("One or more variants do not exist");
    for (const i of items) {
      const v = variants.find((x) => x.id === i.variantId)!;
      if (D(i.salePrice).greaterThanOrEqualTo(v.price)) throw new BadRequestException(`Sale price for ${v.sku} must be below its regular price ($${v.price.toFixed(2)})`);
    }
  }

  private checkWindow(startsAt: string | Date, endsAt: string | Date) {
    if (new Date(endsAt) <= new Date(startsAt)) throw new BadRequestException("endsAt must be after startsAt");
  }

  private saleInclude = {
    translations: true,
    items: { include: { variant: { select: { sku: true, price: true, product: { select: { slug: true, translations: { where: { locale: "en" }, select: { title: true } } } } } } } },
  } as const;

  private saleView(s: Prisma.FlashSaleGetPayload<{ include: PromotionsService["saleInclude"] }>) {
    const now = new Date();
    return {
      id: s.id, slug: s.slug, startsAt: s.startsAt, endsAt: s.endsAt, isActive: s.isActive,
      status: !s.isActive ? "DISABLED" : s.startsAt > now ? "SCHEDULED" : s.endsAt <= now ? "ENDED" : "LIVE",
      title: pickTranslation(s.translations, "en")?.title ?? s.slug, translations: s.translations,
      items: s.items.map((i) => ({
        id: i.id, variantId: i.variantId, sku: i.variant.sku, productSlug: i.variant.product.slug, productTitle: i.variant.product.translations[0]?.title ?? i.variant.product.slug,
        regularPrice: money(i.variant.price), salePrice: money(i.salePrice), quantityLimit: i.quantityLimit, quantitySold: i.quantitySold,
      })),
    };
  }

  async listSales() {
    const rows = await this.prisma.flashSale.findMany({ orderBy: { startsAt: "desc" }, include: this.saleInclude });
    return rows.map((s) => this.saleView(s));
  }

  async getSale(id: string) {
    const s = await this.prisma.flashSale.findUnique({ where: { id }, include: this.saleInclude });
    if (!s) throw new NotFoundException("Flash sale not found");
    return this.saleView(s);
  }

  async createSale(dto: FlashSaleCreateDto, actor: AuthUser) {
    if (!dto.translations.some((t) => t.locale === "en")) throw new BadRequestException("An English (en) title is required");
    this.checkWindow(dto.startsAt, dto.endsAt);
    if (dto.items?.length) await this.validateItems(dto.items);
    const en = dto.translations.find((t) => t.locale === "en")!;
    const slug = dto.slug ?? `${en.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40)}-${Date.now().toString(36)}`;
    const created = await this.prisma.flashSale.create({
      data: {
        slug, startsAt: new Date(dto.startsAt), endsAt: new Date(dto.endsAt), isActive: dto.isActive ?? true,
        translations: { create: dto.translations },
        items: { create: (dto.items ?? []).map((i) => ({ variantId: i.variantId, salePrice: D(i.salePrice), quantityLimit: i.quantityLimit ?? null })) },
      },
    });
    await this.audit.recordSafe({ actor, action: "flashsale.create", entityType: "FlashSale", entityId: created.id, after: { slug, items: dto.items?.length ?? 0 } });
    return this.getSale(created.id);
  }

  async updateSale(id: string, dto: Partial<FlashSaleDto>, actor: AuthUser) {
    const cur = await this.prisma.flashSale.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException("Flash sale not found");
    this.checkWindow(dto.startsAt ?? cur.startsAt, dto.endsAt ?? cur.endsAt);
    if (dto.items?.length) await this.validateItems(dto.items);
    await this.prisma.$transaction(async (tx) => {
      await tx.flashSale.update({ where: { id }, data: { ...(dto.startsAt ? { startsAt: new Date(dto.startsAt) } : {}), ...(dto.endsAt ? { endsAt: new Date(dto.endsAt) } : {}), ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}), ...(dto.slug ? { slug: dto.slug } : {}) } });
      for (const t of dto.translations ?? []) await tx.flashSaleTranslation.upsert({ where: { flashSaleId_locale: { flashSaleId: id, locale: t.locale } }, create: { flashSaleId: id, ...t }, update: t });
      for (const i of dto.items ?? []) {
        await tx.flashSaleItem.upsert({
          where: { flashSaleId_variantId: { flashSaleId: id, variantId: i.variantId } },
          create: { flashSaleId: id, variantId: i.variantId, salePrice: D(i.salePrice), quantityLimit: i.quantityLimit ?? null },
          update: { salePrice: D(i.salePrice), quantityLimit: i.quantityLimit ?? null },
        });
      }
    });
    await this.audit.recordSafe({ actor, action: "flashsale.update", entityType: "FlashSale", entityId: id });
    return this.getSale(id);
  }

  async removeSaleItem(id: string, variantId: string, actor: AuthUser) {
    const item = await this.prisma.flashSaleItem.findUnique({ where: { flashSaleId_variantId: { flashSaleId: id, variantId } } });
    if (!item) throw new NotFoundException("Item not in this flash sale");
    if (item.quantitySold > 0) throw new ConflictException({ message: "Units were already sold at this price — keep the item or end the sale", code: "ITEM_SOLD" });
    await this.prisma.flashSaleItem.delete({ where: { id: item.id } });
    await this.audit.recordSafe({ actor, action: "flashsale.item.remove", entityType: "FlashSale", entityId: id, after: { variantId } });
  }

  async deleteSale(id: string, actor: AuthUser) {
    const sold = await this.prisma.flashSaleItem.aggregate({ where: { flashSaleId: id }, _sum: { quantitySold: true } });
    if ((sold._sum.quantitySold ?? 0) > 0) throw new ConflictException({ message: "This sale has sold units — disable it instead of deleting it", code: "SALE_USED" });
    await this.prisma.flashSale.delete({ where: { id } });
    await this.audit.recordSafe({ actor, action: "flashsale.delete", entityType: "FlashSale", entityId: id });
  }

  // ================================================================ variant picker
  async searchVariants(term: string) {
    const rows = await this.prisma.productVariant.findMany({
      where: {
        deletedAt: null, isActive: true, product: { deletedAt: null },
        OR: [{ sku: { contains: term, mode: "insensitive" } }, { product: { translations: { some: { title: { contains: term, mode: "insensitive" } } } } }],
      },
      take: 20, orderBy: { sku: "asc" },
      include: { product: { select: { slug: true, translations: { where: { locale: "en" }, select: { title: true } } } }, attributeValues: { include: { attributeValue: true } } },
    });
    return rows.map((v) => ({
      id: v.id, sku: v.sku, productSlug: v.product.slug, productTitle: v.product.translations[0]?.title ?? v.product.slug,
      options: v.attributeValues.map((a) => a.attributeValue.code).join(" / "), price: money(v.price), stockOnHand: v.stockOnHand, stockReserved: v.stockReserved,
    }));
  }
}

@ApiTags("Admin · Promotions")
@ApiBearerAuth()
@Roles(...ROLES)
@Controller("admin")
export class PromotionsController {
  constructor(private readonly promos: PromotionsService) {}

  @Get("discount-codes") codes(@Query() q: CodeListQuery) { return this.promos.listCodes(q); }
  @Post("discount-codes") createCode(@Body() dto: DiscountCodeDto, @CurrentUser() u: AuthUser) { return this.promos.createCode(dto, u); }
  @Patch("discount-codes/:id") updateCode(@Param("id", ParseUUIDPipe) id: string, @Body() dto: DiscountCodeUpdateDto, @CurrentUser() u: AuthUser) { return this.promos.updateCode(id, dto, u); }
  @Delete("discount-codes/:id") @HttpCode(204) deleteCode(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) { return this.promos.deleteCode(id, u); }

  @Get("flash-sales") sales() { return this.promos.listSales(); }
  @Get("flash-sales/:id") sale(@Param("id", ParseUUIDPipe) id: string) { return this.promos.getSale(id); }
  @Post("flash-sales") createSale(@Body() dto: FlashSaleCreateDto, @CurrentUser() u: AuthUser) { return this.promos.createSale(dto, u); }
  @Patch("flash-sales/:id") updateSale(@Param("id", ParseUUIDPipe) id: string, @Body() dto: FlashSaleUpdateDto, @CurrentUser() u: AuthUser) { return this.promos.updateSale(id, dto, u); }
  @Delete("flash-sales/:id/items/:variantId") @HttpCode(204)
  removeItem(@Param("id", ParseUUIDPipe) id: string, @Param("variantId", ParseUUIDPipe) variantId: string, @CurrentUser() u: AuthUser) { return this.promos.removeSaleItem(id, variantId, u); }
  @Delete("flash-sales/:id") @HttpCode(204) deleteSale(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() u: AuthUser) { return this.promos.deleteSale(id, u); }

  /** Type-ahead for the flash-sale item picker. */
  @Roles("SUPER_ADMIN", "STORE_MANAGER", "FULFILLMENT_STAFF") // fulfilment staff use it to find a SKU when adjusting stock
  @Get("variants/search") variants(@Query() q: VariantSearchQuery) { return this.promos.searchVariants(q.q.trim()); }
}

@Module({ controllers: [PromotionsController], providers: [PromotionsService] })
export class PromotionsModule {}
