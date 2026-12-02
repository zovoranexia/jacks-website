import { Body, Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsBoolean, IsInt, IsOptional, Matches, Max, Min } from "class-validator";
import { isOpenNow } from "@jackstl/shared";
import { PrismaService } from "../common/prisma/prisma.module";
import { RedisService } from "../common/redis/redis.module";
import { AuthUser, CurrentUser, Locale, Public, Roles } from "../common/decorators";
import { D, money, pickTranslation } from "../common/helpers";
import { AuditService } from "../audit/audit.module";

const MONEY = /^\d{1,8}(\.\d{1,2})?$/;

export class UpdateShippingRateDto {
  @IsOptional() @Matches(MONEY, { message: "fee must be a USD amount" }) fee?: string;
  /** null disables free shipping for the municipality */
  @IsOptional() @Matches(MONEY) freeShippingThreshold?: string | null;
  @IsOptional() @IsInt() @Min(0) @Max(60) estimatedDaysMin?: number;
  @IsOptional() @IsInt() @Min(0) @Max(60) estimatedDaysMax?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

@Injectable()
export class GeoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
  ) {}

  /** All 14 municipalities with their delivery fee (storefront checkout dropdown). */
  municipalities() {
    return this.redis.remember("geo:municipalities", 60, async () => {
      const rows = await this.prisma.municipality.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, include: { shippingRate: true } });
      return rows.map((m) => ({
        id: m.id, code: m.code, name: m.name,
        delivery: m.shippingRate?.isActive
          ? { available: true, fee: money(m.shippingRate.fee), freeShippingThreshold: money(m.shippingRate.freeShippingThreshold), estimatedDaysMin: m.shippingRate.estimatedDaysMin, estimatedDaysMax: m.shippingRate.estimatedDaysMax }
          : { available: false, fee: null, freeShippingThreshold: null, estimatedDaysMin: null, estimatedDaysMax: null },
      }));
    });
  }

  async storeLocations(locale: string) {
    const rows = await this.prisma.storeLocation.findMany({
      where: { isActive: true }, orderBy: { sortOrder: "asc" },
      include: { translations: true, hours: { orderBy: { dayOfWeek: "asc" } }, municipality: { select: { code: true, name: true } } },
    });
    const now = new Date();
    return rows.map((s) => {
      const t = pickTranslation(s.translations, locale);
      return {
        id: s.id, code: s.code, name: s.name, addressLine: s.addressLine, municipality: s.municipality,
        latitude: s.latitude?.toString() ?? null, longitude: s.longitude?.toString() ?? null,
        phone: s.phone, email: s.email, mapUrl: s.mapUrl, imageUrl: s.imageUrl, isPickupPoint: s.isPickupPoint,
        description: t?.description ?? null, pickupNotes: t?.pickupNotes ?? null,
        hours: s.hours.map((h) => ({ dayOfWeek: h.dayOfWeek, opensAt: h.opensAt, closesAt: h.closesAt, isClosed: h.isClosed })),
        isOpenNow: isOpenNow(now, s.hours), // evaluated in Asia/Dili
      };
    });
  }

  async updateRate(municipalityId: string, dto: UpdateShippingRateDto, actor: AuthUser) {
    const m = await this.prisma.municipality.findUnique({ where: { id: municipalityId }, include: { shippingRate: true } });
    if (!m) throw new NotFoundException("Municipality not found");
    const data = {
      ...(dto.fee !== undefined ? { fee: D(dto.fee) } : {}),
      ...(dto.freeShippingThreshold !== undefined ? { freeShippingThreshold: dto.freeShippingThreshold === null ? null : D(dto.freeShippingThreshold) } : {}),
      ...(dto.estimatedDaysMin !== undefined ? { estimatedDaysMin: dto.estimatedDaysMin } : {}),
      ...(dto.estimatedDaysMax !== undefined ? { estimatedDaysMax: dto.estimatedDaysMax } : {}),
      ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
    };
    const rate = await this.prisma.shippingRate.upsert({
      where: { municipalityId },
      create: { municipalityId, fee: dto.fee ? D(dto.fee) : D(0), ...data },
      update: data,
    });
    await this.redis.del("geo:municipalities");
    await this.audit.recordSafe({
      actor, action: "shipping.rate.update", entityType: "ShippingRate", entityId: rate.id,
      before: m.shippingRate && { fee: m.shippingRate.fee.toFixed(2), isActive: m.shippingRate.isActive }, after: { fee: rate.fee.toFixed(2), isActive: rate.isActive },
    });
    return { municipalityId, fee: money(rate.fee), freeShippingThreshold: money(rate.freeShippingThreshold), estimatedDaysMin: rate.estimatedDaysMin, estimatedDaysMax: rate.estimatedDaysMax, isActive: rate.isActive };
  }
}

@ApiTags("Geo")
@Public()
@Controller("geo")
export class GeoController {
  constructor(private readonly geo: GeoService) {}
  @Get("municipalities") municipalities() { return this.geo.municipalities(); }
  @Get("store-locations") stores(@Locale() locale: string) { return this.geo.storeLocations(locale); }
}

@ApiTags("Admin · Shipping")
@ApiBearerAuth()
@Roles("SUPER_ADMIN", "STORE_MANAGER")
@Controller("admin/shipping-rates")
export class ShippingAdminController {
  constructor(private readonly geo: GeoService) {}
  @Patch(":municipalityId")
  update(@Param("municipalityId", ParseUUIDPipe) id: string, @Body() dto: UpdateShippingRateDto, @CurrentUser() u: AuthUser) {
    return this.geo.updateRate(id, dto, u);
  }
}

@Module({ controllers: [GeoController, ShippingAdminController], providers: [GeoService], exports: [GeoService] })
export class GeoModule {}
