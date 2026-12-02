import { createParamDecorator, ExecutionContext, SetMetadata } from "@nestjs/common";
import type { Request } from "express";

export interface AuthUser {
  id: string;
  role: string;
  email: string;
}

export type AppRequest = Request & {
  user?: AuthUser;
  id?: string;
  locale?: string;
  rawBody?: Buffer;
};

export const IS_PUBLIC = "isPublic";
/** Route is reachable without a token. If a valid token is sent, `req.user` is still populated. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES_KEY = "roles";
/** Restrict a route/controller to the given roles (RBAC). */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

export const RATE_LIMIT_KEY = "rateLimit";
export interface RateLimitOptions {
  /** requests per window, or "auth" / "checkout" to use RATE_LIMIT_AUTH_MAX_REQUESTS / RATE_LIMIT_CHECKOUT_MAX_REQUESTS */
  limit: number | "auth" | "checkout";
  windowSeconds: number;
  /** Extra suffix for the bucket key (default: route path) */
  bucket?: string;
}
export const RateLimit = (opts: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, opts);
export const SKIP_RATE_LIMIT = "skipRateLimit";
export const SkipRateLimit = () => SetMetadata(SKIP_RATE_LIMIT, true);

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser | undefined => {
  return ctx.switchToHttp().getRequest<AppRequest>().user;
});

export const Locale = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  return ctx.switchToHttp().getRequest<AppRequest>().locale ?? "en";
});
