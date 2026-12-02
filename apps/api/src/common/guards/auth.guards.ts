import { CanActivate, ExecutionContext, ForbiddenException, HttpException, HttpStatus, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { AppConfig } from "../../config/app-config";
import { RedisService } from "../redis/redis.module";
import {
  AppRequest,
  IS_PUBLIC,
  RATE_LIMIT_KEY,
  RateLimitOptions,
  ROLES_KEY,
  SKIP_RATE_LIMIT,
} from "../decorators";

export interface AccessTokenPayload {
  sub: string;
  role: string;
  email: string;
  typ: "access";
}

/** Global. Verifies the Bearer access token; public routes may still carry an optional identity. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly cfg: AppConfig,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const header = req.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException("Missing access token");
    }
    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.cfg.env.JWT_ACCESS_SECRET,
        issuer: this.cfg.env.JWT_ISSUER,
        audience: this.cfg.env.JWT_AUDIENCE,
      });
      if (payload.typ !== "access") throw new Error("wrong token type");
      req.user = { id: payload.sub, role: payload.role, email: payload.email };
      return true;
    } catch {
      if (isPublic) return true; // stale token on a public route: treat as anonymous
      throw new UnauthorizedException("Invalid or expired access token");
    }
  }
}

/** Global. RBAC via @Roles(). Any route under /admin without @Roles is denied (defence in depth). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    if (!roles) {
      if (/\/admin(\/|$)/.test(req.path)) throw new ForbiddenException("Admin routes require an explicit role policy");
      return true;
    }
    if (!req.user) throw new UnauthorizedException("Authentication required");
    if (!roles.includes(req.user.role)) throw new ForbiddenException("Insufficient role");
    return true;
  }
}

/** Global. Redis fixed-window limiter per client IP (+route when customised). Fails open if Redis is down. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
    private readonly cfg: AppConfig,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(SKIP_RATE_LIMIT, [ctx.getHandler(), ctx.getClass()])) return true;
    const custom = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(RATE_LIMIT_KEY, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest<AppRequest>();
    const res = ctx.switchToHttp().getResponse();
    const limit =
      custom?.limit === "auth" ? this.cfg.env.RATE_LIMIT_AUTH_MAX_REQUESTS
      : custom?.limit === "checkout" ? this.cfg.env.RATE_LIMIT_CHECKOUT_MAX_REQUESTS
      : custom?.limit ?? this.cfg.env.RATE_LIMIT_MAX_REQUESTS;
    const windowSeconds = custom?.windowSeconds ?? this.cfg.env.RATE_LIMIT_WINDOW_SECONDS;
    const bucket = custom ? `${custom.bucket ?? req.route?.path ?? req.path}` : "global";
    const result = await this.redis.hit(`${bucket}:${req.ip}`, windowSeconds);
    if (!result) return true;
    res.setHeader("x-ratelimit-limit", String(limit));
    res.setHeader("x-ratelimit-remaining", String(Math.max(0, limit - result.count)));
    if (result.count > limit) {
      res.setHeader("retry-after", String(result.ttl));
      throw new HttpException("Too many requests", HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
