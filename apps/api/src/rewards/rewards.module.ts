import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { randomInt } from "node:crypto";
import { Prisma } from "@jackstl/database";
import { PrismaService, Db } from "../common/prisma/prisma.module";
import { IsInt, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import { AuthUser, CurrentUser, Locale, Public, Roles } from "../common/decorators";
import { AuditService } from "../audit/audit.module";
import { D, Dec, pageMeta, PageQuery, pageArgs, pickTranslation, round2 } from "../common/helpers";
import { SettingsService } from "../settings/settings.module";

@Injectable()
export class RewardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  private async tiers(db: Db) {
    return db.rewardTier.findMany({ where: { isActive: true }, orderBy: { minLifetimePoints: "asc" } });
  }

  private pickTier<T extends { minLifetimePoints: number }>(tiers: T[], lifetime: number): T | undefined {
    let match: T | undefined;
    for (const t of tiers) if (t.minLifetimePoints <= lifetime) match = t;
    return match;
  }

  /** Idempotent: every customer gets one account + a printed member number (JR-######). */
  async ensureAccount(userId: string, db: Db = this.prisma) {
    const existing = await db.rewardAccount.findUnique({ where: { userId } });
    if (existing) return existing;
    const tiers = await this.tiers(db);
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        return await db.rewardAccount.create({
          data: { userId, memberNumber: `JR-${randomInt(100000, 1000000)}`, tierId: tiers[0]?.id },
        });
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
        const raced = await db.rewardAccount.findUnique({ where: { userId } });
        if (raced) return raced; // another request created it first
      }
    }
    throw new Error("Could not allocate a rewards member number");
  }

  async summary(userId: string, locale: string) {
    const account = await this.ensureAccount(userId);
    const cfg = await this.settings.rewards();
    const tiers = await this.prisma.rewardTier.findMany({
      where: { isActive: true },
      orderBy: { minLifetimePoints: "asc" },
      include: { translations: true },
    });
    const current = tiers.find((t) => t.id === account.tierId);
    const next = tiers.find((t) => t.minLifetimePoints > account.lifetimePoints);
    const view = (t: (typeof tiers)[number] | undefined) =>
      t && {
        code: t.code,
        name: pickTranslation(t.translations, locale)?.name ?? t.code,
        minLifetimePoints: t.minLifetimePoints,
        earnMultiplier: t.earnMultiplier.toFixed(2),
      };
    return {
      memberNumber: account.memberNumber,
      pointsBalance: account.pointsBalance,
      lifetimePoints: account.lifetimePoints,
      redeemableValueUsd: this.redeemValue(account.pointsBalance, cfg.pointsPerUsdRedeemed).toFixed(2),
      tier: view(current) ?? null,
      nextTier: view(next) ? { ...view(next)!, pointsToGo: next!.minLifetimePoints - account.lifetimePoints } : null,
      rules: {
        pointsPerUsd: cfg.pointsPerUsd,
        pointsPerUsdRedeemed: cfg.pointsPerUsdRedeemed,
        minRedeemPoints: cfg.minRedeemPoints,
      },
    };
  }

  async history(userId: string, q: PageQuery) {
    const account = await this.ensureAccount(userId);
    const { skip, take, page, pageSize } = pageArgs(q);
    const [total, items] = await Promise.all([
      this.prisma.rewardTransaction.count({ where: { accountId: account.id } }),
      this.prisma.rewardTransaction.findMany({
        where: { accountId: account.id },
        orderBy: { createdAt: "desc" },
        skip,
        take,
        select: { id: true, type: true, points: true, balanceAfter: true, description: true, createdAt: true, order: { select: { orderNumber: true } } },
      }),
    ]);
    return {
      items: items.map((t) => ({ ...t, orderNumber: t.order?.orderNumber ?? null, order: undefined })),
      meta: pageMeta(total, page, pageSize),
    };
  }

  async publicTiers(locale: string) {
    const tiers = await this.prisma.rewardTier.findMany({
      where: { isActive: true },
      orderBy: { minLifetimePoints: "asc" },
      include: { translations: true },
    });
    return tiers.map((t) => {
      const tr = pickTranslation(t.translations, locale);
      return {
        code: t.code,
        name: tr?.name ?? t.code,
        description: tr?.description ?? null,
        minLifetimePoints: t.minLifetimePoints,
        earnMultiplier: t.earnMultiplier.toFixed(2),
      };
    });
  }

  // ----------------------------------------------------------------- pure calculations
  /** $ value of N points, rounded DOWN to whole cents. */
  redeemValue(points: number, pointsPerUsdRedeemed: number): Dec {
    if (points <= 0 || pointsPerUsdRedeemed <= 0) return D(0);
    return D(points).div(pointsPerUsdRedeemed).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
  }

  /** points needed for a given discount, rounded UP so we never over-grant value. */
  pointsForValue(value: Dec, pointsPerUsdRedeemed: number): number {
    return value.mul(pointsPerUsdRedeemed).toDecimalPlaces(0, Prisma.Decimal.ROUND_UP).toNumber();
  }

  /** floor(netMerchandise × pointsPerUsd × tierMultiplier) */
  computeEarn(net: Dec, pointsPerUsd: number, tierMultiplier: Dec | number = 1): number {
    if (net.lessThanOrEqualTo(0)) return 0;
    return round2(net).mul(pointsPerUsd).mul(tierMultiplier).toDecimalPlaces(0, Prisma.Decimal.ROUND_DOWN).toNumber();
  }

  async tierMultiplier(userId: string | null, db: Db = this.prisma): Promise<Dec> {
    if (!userId) return D(1);
    const acc = await db.rewardAccount.findUnique({ where: { userId }, include: { tier: true } });
    return acc?.tier?.earnMultiplier ?? D(1);
  }

  // ----------------------------------------------------------------- ledger mutations (call inside a tx)
  /** Deduct redeemed points at order creation. Guarded so concurrent checkouts can't overspend. */
  async redeem(tx: Db, userId: string, orderId: string, points: number) {
    if (points <= 0) return;
    const account = await this.ensureAccount(userId, tx);
    const res = await tx.rewardAccount.updateMany({
      where: { id: account.id, pointsBalance: { gte: points } },
      data: { pointsBalance: { decrement: points } },
    });
    if (res.count !== 1) throw new BadRequestException({ message: "Not enough reward points", code: "INSUFFICIENT_POINTS" });
    const fresh = await tx.rewardAccount.findUniqueOrThrow({ where: { id: account.id } });
    await tx.rewardTransaction.create({
      data: { accountId: account.id, type: "REDEEM", points: -points, balanceAfter: fresh.pointsBalance, orderId, description: "Redeemed at checkout" },
    });
  }

  /** Grant points when an order becomes PAID. Idempotent per order. */
  async earnForOrder(tx: Db, order: { id: string; userId: string | null; orderNumber: string; rewardPointsEarned: number }) {
    if (!order.userId || order.rewardPointsEarned <= 0) return;
    const already = await tx.rewardTransaction.findFirst({ where: { orderId: order.id, type: "EARN" } });
    if (already) return;
    const account = await this.ensureAccount(order.userId, tx);
    const updated = await tx.rewardAccount.update({
      where: { id: account.id },
      data: { pointsBalance: { increment: order.rewardPointsEarned }, lifetimePoints: { increment: order.rewardPointsEarned } },
    });
    const tier = this.pickTier(await this.tiers(tx), updated.lifetimePoints);
    if (tier && tier.id !== updated.tierId) await tx.rewardAccount.update({ where: { id: account.id }, data: { tierId: tier.id } });
    await tx.rewardTransaction.create({
      data: { accountId: account.id, type: "EARN", points: order.rewardPointsEarned, balanceAfter: updated.pointsBalance, orderId: order.id, description: `Order ${order.orderNumber}` },
    });
  }

  /** Cancelled/refunded order: return redeemed points and claw back earned points. */
  async reverseForOrder(tx: Db, orderId: string) {
    const txs = await tx.rewardTransaction.findMany({ where: { orderId, type: { in: ["EARN", "REDEEM"] } } });
    if (!txs.length) return;
    const reversed = await tx.rewardTransaction.findMany({ where: { orderId, type: "REVERSAL" } });
    if (reversed.length) return; // already reversed
    for (const t of txs) {
      const account = await tx.rewardAccount.findUniqueOrThrow({ where: { id: t.accountId } });
      const delta = -t.points; // REDEEM(-n) → +n back; EARN(+n) → −n
      const newBalance = Math.max(0, account.pointsBalance + delta);
      const appliedDelta = newBalance - account.pointsBalance;
      await tx.rewardAccount.update({
        where: { id: account.id },
        data: {
          pointsBalance: newBalance,
          ...(t.type === "EARN" ? { lifetimePoints: Math.max(0, account.lifetimePoints - t.points) } : {}),
        },
      });
      await tx.rewardTransaction.create({
        data: { accountId: account.id, type: "REVERSAL", points: appliedDelta, balanceAfter: newBalance, orderId, description: `Reversal of ${t.type.toLowerCase()}` },
      });
    }
  }

  /** Admin manual adjustment (goodwill, corrections). */
  async adjust(userId: string, points: number, description: string, actorId: string) {
    return this.prisma.$transaction(async (tx) => {
      const account = await this.ensureAccount(userId, tx);
      const newBalance = account.pointsBalance + points;
      if (newBalance < 0) throw new BadRequestException("Adjustment would make the balance negative");
      await tx.rewardAccount.update({
        where: { id: account.id },
        data: { pointsBalance: newBalance, ...(points > 0 ? { lifetimePoints: { increment: points } } : {}) },
      });
      await tx.rewardTransaction.create({
        data: { accountId: account.id, type: "ADJUSTMENT", points, balanceAfter: newBalance, description, createdById: actorId },
      });
      return { pointsBalance: newBalance };
    });
  }
}

@ApiTags("Rewards")
@Controller("rewards")
export class RewardsController {
  constructor(private readonly rewards: RewardsService) {}

  @Public()
  @Get("tiers")
  tiers(@Locale() locale: string) {
    return this.rewards.publicTiers(locale);
  }

  @ApiBearerAuth()
  @Get("me")
  me(@CurrentUser() user: AuthUser, @Locale() locale: string) {
    return this.rewards.summary(user.id, locale);
  }

  @ApiBearerAuth()
  @Get("me/history")
  history(@CurrentUser() user: AuthUser, @Query() q: PageQuery) {
    return this.rewards.history(user.id, q);
  }
}

export class AdjustPointsDto {
  @IsUUID() userId: string;
  /** signed: +100 goodwill, -50 correction */
  @IsInt() points: number;
  @IsString() @MinLength(3) @MaxLength(200) description: string;
}

@ApiTags("Admin · Rewards")
@ApiBearerAuth()
@Roles("SUPER_ADMIN", "STORE_MANAGER")
@Controller("admin/rewards")
export class RewardsAdminController {
  constructor(
    private readonly rewards: RewardsService,
    private readonly audit: AuditService,
  ) {}

  @Get("accounts/:userId")
  account(@Param("userId", ParseUUIDPipe) userId: string, @Locale() locale: string) {
    return this.rewards.summary(userId, locale);
  }

  @Post("adjust")
  @HttpCode(200)
  async adjust(@Body() dto: AdjustPointsDto, @CurrentUser() actor: AuthUser) {
    if (dto.points === 0) throw new BadRequestException("points must not be 0");
    const res = await this.rewards.adjust(dto.userId, dto.points, dto.description, actor.id);
    await this.audit.recordSafe({ actor, action: "rewards.adjust", entityType: "RewardAccount", entityId: dto.userId, after: { points: dto.points, reason: dto.description } });
    return res;
  }
}

@Module({ controllers: [RewardsController, RewardsAdminController], providers: [RewardsService], exports: [RewardsService] })
export class RewardsModule {}
