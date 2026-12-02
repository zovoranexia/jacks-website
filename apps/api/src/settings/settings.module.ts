import { Global, Injectable, Module } from "@nestjs/common";
import { Prisma } from "@jackstl/database";
import { LOCALE_CODES } from "@jackstl/shared";
import { AppConfig } from "../config/app-config";
import { PrismaService } from "../common/prisma/prisma.module";
import { RedisService } from "../common/redis/redis.module";

export interface RewardsConfig {
  /** points earned per USD of net merchandise value (before tier multiplier) */
  pointsPerUsd: number;
  /** how many points equal $1 of discount at checkout */
  pointsPerUsdRedeemed: number;
  minRedeemPoints: number;
}

const TTL = 30; // seconds

/** Runtime settings: DB `settings` rows override env defaults. Cached in Redis. */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly cfg: AppConfig,
  ) {}

  async get<T>(key: string, fallback: T): Promise<T> {
    const row = await this.redis.remember(`setting:${key}`, TTL, async () => {
      const r = await this.prisma.setting.findUnique({ where: { key } });
      return { v: r ? (r.value as T) : null };
    });
    return row.v === null ? fallback : (row.v as T);
  }

  async set(key: string, value: unknown, actorId?: string, isPublic = false) {
    await this.prisma.setting.upsert({
      where: { key },
      create: { key, value: value as Prisma.InputJsonValue, updatedById: actorId, isPublic },
      update: { value: value as Prisma.InputJsonValue, updatedById: actorId },
    });
    await this.redis.del(`setting:${key}`);
  }

  async rewards(): Promise<RewardsConfig> {
    const e = this.cfg.env;
    return {
      pointsPerUsd: await this.get("rewards.pointsPerUsd", e.REWARDS_POINTS_PER_USD),
      pointsPerUsdRedeemed: await this.get("rewards.pointsPerUsdRedeemed", e.REWARDS_POINTS_PER_USD_REDEEMED),
      minRedeemPoints: await this.get("rewards.minRedeemPoints", e.REWARDS_MIN_REDEEM_POINTS),
    };
  }

  /** Active languages (admin toggles `languages.isActive`). */
  async activeLanguages() {
    return this.redis.remember("languages:active", TTL, () =>
      this.prisma.language.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
    );
  }

  async activeLocaleCodes(): Promise<string[]> {
    const langs = await this.activeLanguages();
    return langs.length ? langs.map((l) => l.code) : [...LOCALE_CODES];
  }

  async invalidateLanguages() {
    await this.redis.del("languages:active");
  }
}

@Global()
@Module({ providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}
