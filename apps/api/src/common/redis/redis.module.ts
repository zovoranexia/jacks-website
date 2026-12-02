import { Global, Injectable, Logger, Module, OnModuleDestroy } from "@nestjs/common";
import Redis from "ioredis";
import { AppConfig } from "../../config/app-config";

/**
 * Thin Redis wrapper. Redis is an accelerator, never a hard dependency: every operation degrades
 * gracefully (cache miss / rate limiter fail-open) if Redis is unreachable.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly log = new Logger("Redis");
  private readonly client: Redis;
  private lastErrorLogAt = 0;
  private readonly prefix: string;

  constructor(cfg: AppConfig) {
    this.prefix = cfg.env.REDIS_KEY_PREFIX;
    this.client = new Redis(cfg.env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (n) => Math.min(n * 500, 5000),
    });
    this.client.on("error", (e) => {
      if (Date.now() - this.lastErrorLogAt > 30_000) {
        this.lastErrorLogAt = Date.now();
        this.log.warn(`Redis unavailable (${e.message}); continuing without cache`);
      }
    });
    this.client.connect().catch(() => undefined);
  }

  get isReady(): boolean {
    return this.client.status === "ready";
  }

  private k(key: string) {
    return this.prefix + key;
  }

  async getJson<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.client.get(this.k(key));
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    try {
      await this.client.set(this.k(key), JSON.stringify(value), "EX", ttlSeconds);
    } catch {
      /* cache is best-effort */
    }
  }

  async del(...keys: string[]): Promise<void> {
    try {
      if (keys.length) await this.client.del(...keys.map((k) => this.k(k)));
    } catch {
      /* ignore */
    }
  }

  async delByPrefix(prefix: string): Promise<void> {
    try {
      const stream = this.client.scanStream({ match: this.k(prefix) + "*", count: 200 });
      for await (const keys of stream as AsyncIterable<string[]>) {
        if (keys.length) await this.client.del(...keys);
      }
    } catch {
      /* ignore */
    }
  }

  /** Cache-aside helper. */
  async remember<T>(key: string, ttlSeconds: number, loader: () => Promise<T>): Promise<T> {
    const hit = await this.getJson<T>(key);
    if (hit !== null) return hit;
    const fresh = await loader();
    await this.setJson(key, fresh, ttlSeconds);
    return fresh;
  }

  /** Fixed-window counter. Returns null when Redis is down (caller should fail open). */
  async hit(key: string, windowSeconds: number): Promise<{ count: number; ttl: number } | null> {
    try {
      const k = this.k(`rl:${key}`);
      const count = await this.client.incr(k);
      if (count === 1) await this.client.expire(k, windowSeconds);
      const ttl = await this.client.ttl(k);
      return { count, ttl: ttl > 0 ? ttl : windowSeconds };
    } catch {
      return null;
    }
  }

  async onModuleDestroy() {
    this.client.disconnect();
  }
}

@Global()
@Module({ providers: [RedisService], exports: [RedisService] })
export class RedisModule {}
