import {
  BadRequestException, Body, ConflictException, Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { Type } from "class-transformer";
import { ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";
import { Prisma } from "@jackstl/database";
import { LOCALE_CODES } from "@jackstl/shared";
import { PrismaService } from "../common/prisma/prisma.module";
import { RedisService } from "../common/redis/redis.module";
import { AuthUser, CurrentUser, Roles } from "../common/decorators";
import { D, money, pageArgs, pageMeta, PageQuery, pickTranslation } from "../common/helpers";
import { AuditService } from "../audit/audit.module";
import { RewardsModule, RewardsService } from "../rewards/rewards.module";
import { SettingsService } from "../settings/settings.module";

const MANAGE = ["SUPER_ADMIN", "STORE_MANAGER"] as const;

// ------------------------------------------------------------------ DTOs
export class TierTranslationDto {
  @IsIn(LOCALE_CODES as string[]) locale: string;
  @IsString() @MinLength(1) @MaxLength(60) name: string;
  @IsOptional() @IsString() @MaxLength(300) description?: string;
}
export class TierDto {
  @Matches(/^[A-Z][A-Z0-9_]{1,19}$/, { message: "code must be 2-20 upper-case letters/digits/underscores" }) code: string;
  @IsInt() @Min(0) minLifetimePoints: number;
  /** e.g. "1.25" = 25% more points */
  @Matches(/^\d(\.\d{1,2})?$/, { message: "earnMultiplier must look like 1, 1.25 or 2.5" }) earnMultiplier: string;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => TierTranslationDto) translations: TierTranslationDto[];
}
export class TierUpdateDto {
  @IsOptional() @IsInt() @Min(0) minLifetimePoints?: number;
  @IsOptional() @Matches(/^\d(\.\d{1,2})?$/) earnMultiplier?: string;
  @IsOptional() @IsInt() sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => TierTranslationDto) translations?: TierTranslationDto[];
}
export class RewardSettingsDto {
  /** points earned per USD of net merchandise */
  @IsNumber() @Min(0) @Max(1000) pointsPerUsd: number;
  /** how many points are worth $1 at checkout */
  @IsNumber() @Min(1) @Max(100000) pointsPerUsdRedeemed: number;
  @IsInt() @Min(0) @Max(10_000_000) minRedeemPoints: number;
}
export class AccountsQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(80) q?: string;
}
export class LanguageUpdateDto {
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(99) sortOrder?: number;
}

@Injectable()
export class SettingsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly rewards: RewardsService,
  ) {}

  // ================================================================ reward tiers
  private tierView(t: Prisma.RewardTierGetPayload<{ include: { translations: true; _count: { select: { accounts: true } } } }>) {
    return { id: t.id, code: t.code, name: pickTranslation(t.translations, "en")?.name ?? t.code, minLifetimePoints: t.minLifetimePoints, earnMultiplier: t.earnMultiplier.toFixed(2), sortOrder: t.sortOrder, isActive: t.isActive, members: t._count.accounts, translations: t.translations };
  }

  async tiers() {
    const rows = await this.prisma.rewardTier.findMany({ orderBy: { minLifetimePoints: "asc" }, include: { translations: true, _count: { select: { accounts: true } } } });
    return rows.map((t) => this.tierView(t));
  }

  async createTier(dto: TierDto, actor: AuthUser) {
    if (!dto.translations.some((t) => t.locale === "en")) throw new BadRequestException("An English (en) name is required");
    const created = await this.prisma.rewardTier.create({
      data: { code: dto.code, minLifetimePoints: dto.minLifetimePoints, earnMultiplier: D(dto.earnMultiplier), sortOrder: dto.sortOrder ?? 0, isActive: dto.isActive ?? true, translations: { create: dto.translations } },
    });
    await this.audit.recordSafe({ actor, action: "rewards.tier.create", entityType: "RewardTier", entityId: created.id, after: { code: dto.code, min: dto.minLifetimePoints, multiplier: dto.earnMultiplier } });
    return (await this.tiers()).find((t) => t.id === created.id);
  }

  async updateTier(id: string, dto: TierUpdateDto, actor: AuthUser) {
    const cur = await this.prisma.rewardTier.findUnique({ where: { id } });
    if (!cur) throw new NotFoundException("Tier not found");
    await this.prisma.$transaction(async (tx) => {
      for (const t of dto.translations ?? []) await tx.rewardTierTranslation.upsert({ where: { tierId_locale: { tierId: id, locale: t.locale } }, create: { tierId: id, ...t }, update: t });
      await tx.rewardTier.update({
        where: { id },
        data: { ...(dto.minLifetimePoints !== undefined ? { minLifetimePoints: dto.minLifetimePoints } : {}), ...(dto.earnMultiplier ? { earnMultiplier: D(dto.earnMultiplier) } : {}), ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}), ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}) },
      });
    });
    await this.audit.recordSafe({ actor, action: "rewards.tier.update", entityType: "RewardTier", entityId: id, before: { min: cur.minLifetimePoints, multiplier: cur.earnMultiplier.toFixed(2) }, after: { min: dto.minLifetimePoints, multiplier: dto.earnMultiplier } });
    return (await this.tiers()).find((t) => t.id === id);
  }

  // ================================================================ earn/redeem rules
  async rewardSettings() {
    return this.settings.rewards();
  }

  async saveRewardSettings(dto: RewardSettingsDto, actor: AuthUser) {
    const before = await this.settings.rewards();
    await this.settings.set("rewards.pointsPerUsd", dto.pointsPerUsd, actor.id, true);
    await this.settings.set("rewards.pointsPerUsdRedeemed", dto.pointsPerUsdRedeemed, actor.id, true);
    await this.settings.set("rewards.minRedeemPoints", dto.minRedeemPoints, actor.id, true);
    await this.audit.recordSafe({ actor, action: "rewards.settings.update", entityType: "Setting", entityId: "rewards", before, after: dto });
    return this.settings.rewards();
  }

  // ================================================================ members
  async accounts(q: AccountsQuery) {
    const { skip, take, page, pageSize } = pageArgs(q);
    const where: Prisma.RewardAccountWhereInput = q.q
      ? { OR: [{ memberNumber: { contains: q.q.toUpperCase() } }, { user: { email: { contains: q.q, mode: "insensitive" } } }, { user: { firstName: { contains: q.q, mode: "insensitive" } } }, { user: { lastName: { contains: q.q, mode: "insensitive" } } }] }
      : {};
    const [total, rows] = await Promise.all([
      this.prisma.rewardAccount.count({ where }),
      this.prisma.rewardAccount.findMany({ where, skip, take, orderBy: { joinedAt: "desc" }, include: { user: { select: { id: true, email: true, firstName: true, lastName: true } }, tier: { include: { translations: { where: { locale: "en" } } } } } }),
    ]);
    return {
      items: rows.map((a) => ({ userId: a.userId, memberNumber: a.memberNumber, name: `${a.user.firstName} ${a.user.lastName}`, email: a.user.email, pointsBalance: a.pointsBalance, lifetimePoints: a.lifetimePoints, tier: a.tier?.translations[0]?.name ?? a.tier?.code ?? null, joinedAt: a.joinedAt })),
      meta: pageMeta(total, page, pageSize),
    };
  }

  history(userId: string, q: PageQuery) {
    return this.rewards.history(userId, q);
  }

  // ================================================================ languages
  async languages() {
    return this.prisma.language.findMany({ orderBy: { sortOrder: "asc" } });
  }

  async updateLanguage(code: string, dto: LanguageUpdateDto, actor: AuthUser) {
    const lang = await this.prisma.language.findUnique({ where: { code } });
    if (!lang) throw new NotFoundException("Unknown language");
    if (dto.isActive === false && lang.isDefault) throw new ConflictException({ message: "The default language can't be disabled", code: "DEFAULT_LANGUAGE" });
    const updated = await this.prisma.language.update({ where: { code }, data: dto });
    await this.settings.invalidateLanguages();
    await this.audit.recordSafe({ actor, action: "settings.language.update", entityType: "Language", entityId: code, before: { isActive: lang.isActive }, after: { isActive: updated.isActive } });
    return updated;
  }

  // ================================================================ shipping (all municipalities, incl. ones without a rate yet)
  async shipping() {
    const rows = await this.prisma.municipality.findMany({ orderBy: { sortOrder: "asc" }, include: { shippingRate: true } });
    return rows.map((m) => ({
      municipalityId: m.id, code: m.code, name: m.name, municipalityActive: m.isActive,
      fee: money(m.shippingRate?.fee), freeShippingThreshold: money(m.shippingRate?.freeShippingThreshold),
      estimatedDaysMin: m.shippingRate?.estimatedDaysMin ?? null, estimatedDaysMax: m.shippingRate?.estimatedDaysMax ?? null, isActive: m.shippingRate?.isActive ?? false, configured: !!m.shippingRate,
    }));
  }
}

@ApiTags("Admin · Settings")
@ApiBearerAuth()
@Controller("admin")
export class SettingsAdminController {
  constructor(private readonly svc: SettingsAdminService) {}

  // ---- rewards
  @Roles(...MANAGE) @Get("rewards/tiers") tiers() { return this.svc.tiers(); }
  @Roles(...MANAGE) @Post("rewards/tiers") createTier(@Body() dto: TierDto, @CurrentUser() u: AuthUser) { return this.svc.createTier(dto, u); }
  @Roles(...MANAGE) @Patch("rewards/tiers/:id") updateTier(@Param("id", ParseUUIDPipe) id: string, @Body() dto: TierUpdateDto, @CurrentUser() u: AuthUser) { return this.svc.updateTier(id, dto, u); }
  @Roles(...MANAGE) @Get("rewards/settings") rewardSettings() { return this.svc.rewardSettings(); }
  @Roles("SUPER_ADMIN") @Put("rewards/settings") saveRewardSettings(@Body() dto: RewardSettingsDto, @CurrentUser() u: AuthUser) { return this.svc.saveRewardSettings(dto, u); }
  @Roles(...MANAGE) @Get("rewards/accounts") accounts(@Query() q: AccountsQuery) { return this.svc.accounts(q); }
  @Roles(...MANAGE) @Get("rewards/accounts/:userId/history") history(@Param("userId", ParseUUIDPipe) userId: string, @Query() q: PageQuery) { return this.svc.history(userId, q); }

  // ---- storefront languages
  @Roles("SUPER_ADMIN", "STORE_MANAGER") @Get("languages") languages() { return this.svc.languages(); }
  @Roles("SUPER_ADMIN") @Patch("languages/:code") language(@Param("code") code: string, @Body() dto: LanguageUpdateDto, @CurrentUser() u: AuthUser) { return this.svc.updateLanguage(code, dto, u); }

  // ---- delivery fees overview (edits go through PATCH /admin/shipping-rates/:municipalityId)
  @Roles(...MANAGE) @Get("shipping") shipping() { return this.svc.shipping(); }
}

@Module({ imports: [RewardsModule], controllers: [SettingsAdminController], providers: [SettingsAdminService] })
export class SettingsAdminModule {}
