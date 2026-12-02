import { Controller, Get, Module, ServiceUnavailableException } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { PrismaService } from "../common/prisma/prisma.module";
import { RedisService } from "../common/redis/redis.module";
import { Public, SkipRateLimit } from "../common/decorators";

@ApiTags("Health")
@Public()
@SkipRateLimit()
@Controller("health")
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** Liveness: the process is up. */
  @Get("live")
  live() {
    return { status: "ok" };
  }

  /** Readiness: database reachable (Redis is optional — reported, not required). */
  @Get()
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({ status: "down", database: "down", redis: this.redis.isReady ? "up" : "down" });
    }
    return { status: "ok", database: "up", redis: this.redis.isReady ? "up" : "down (degraded: caching & rate limiting disabled)", time: new Date().toISOString() };
  }
}

@Module({ controllers: [HealthController] })
export class HealthModule {}
