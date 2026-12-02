import { Injectable, NestMiddleware } from "@nestjs/common";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { NextFunction, Response } from "express";
import { DEFAULT_LOCALE, LOCALE_CODES } from "@jackstl/shared";
import type { AppRequest } from "./decorators";

export interface RequestMeta {
  requestId: string;
  ip?: string;
  userAgent?: string;
}

const als = new AsyncLocalStorage<RequestMeta>();

export const RequestContext = {
  get(): RequestMeta | undefined {
    return als.getStore();
  },
};

/** Map common BCP-47 / alias tags onto our 11 locale codes. */
const ALIASES: Record<string, string> = { fil: "tl", in: "id", "pt-tl": "pt", "pt-br": "pt", "pt-pt": "pt", tet: "tet", nb: "ms" };

export function resolveLocale(query: unknown, header?: string, acceptLanguage?: string): string {
  const candidates: string[] = [];
  if (typeof query === "string") candidates.push(query);
  if (header) candidates.push(header);
  if (acceptLanguage) {
    acceptLanguage
      .split(",")
      .map((p) => p.trim().split(";")[0]!.toLowerCase())
      .forEach((t) => candidates.push(t));
  }
  for (const raw of candidates) {
    const tag = raw.toLowerCase();
    const mapped = ALIASES[tag] ?? ALIASES[tag.split("-")[0]!] ?? tag.split("-")[0]!;
    if (LOCALE_CODES.includes(mapped)) return mapped;
  }
  return DEFAULT_LOCALE;
}

/** Assigns a request id, resolves the locale and opens the AsyncLocalStorage scope. */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: AppRequest, res: Response, next: NextFunction) {
    const incoming = req.headers["x-request-id"];
    const requestId = typeof incoming === "string" && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    req.id = requestId;
    res.setHeader("x-request-id", requestId);
    req.locale = resolveLocale(req.query?.locale, req.headers["x-locale"] as string | undefined, req.headers["accept-language"]);
    als.run({ requestId, ip: req.ip, userAgent: req.headers["user-agent"] }, next);
  }
}
