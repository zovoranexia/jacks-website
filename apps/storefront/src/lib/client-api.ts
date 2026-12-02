"use client";

import { useAuthStore, useCartStore } from "./stores";

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "/api/v1";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export interface ApiOptions {
  body?: unknown;
  form?: FormData;
  /** guest order access token (x-order-token) */
  orderToken?: string;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  /** never try to refresh the session on 401 */
  skipAuth?: boolean;
}

const currentLocale = () => (typeof document !== "undefined" ? document.documentElement.lang || "en" : "en");

async function raw<T>(method: string, path: string, o: ApiOptions): Promise<T> {
  const { accessToken } = useAuthStore.getState();
  const cart = useCartStore.getState();
  const headers: Record<string, string> = { accept: "application/json", "accept-language": currentLocale(), ...o.headers };
  if (accessToken && !o.skipAuth) headers.authorization = `Bearer ${accessToken}`;
  if (cart.cartToken) headers["x-cart-token"] = cart.cartToken;
  if (o.orderToken) headers["x-order-token"] = o.orderToken;
  if (o.idempotencyKey) headers["idempotency-key"] = o.idempotencyKey;
  let body: BodyInit | undefined;
  if (o.form) body = o.form;
  else if (o.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(o.body);
  }
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body, credentials: "same-origin", cache: "no-store" });
  } catch {
    throw new ApiError(0, "NETWORK", "Network error");
  }
  const guestToken = res.headers.get("x-cart-token");
  if (guestToken && !useAuthStore.getState().user) cart.setCartToken(guestToken);

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON (proxy error page) */
  }
  if (!res.ok) {
    const b = (json ?? {}) as { code?: string; message?: string | string[]; details?: unknown };
    throw new ApiError(res.status, b.code ?? `HTTP_${res.status}`, Array.isArray(b.message) ? b.message.join(", ") : (b.message ?? res.statusText), b.details);
  }
  return json as T;
}

let refreshing: Promise<boolean> | null = null;

/** Single-flight: many parallel 401s trigger exactly one refresh. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const r = await raw<{ user: import("./types").AuthUser; accessToken: string }>("POST", "/auth/refresh", { body: {}, skipAuth: true });
      useAuthStore.getState().setSession(r.user, r.accessToken);
      return true;
    } catch {
      useAuthStore.getState().clear();
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

export async function api<T>(method: string, path: string, o: ApiOptions = {}): Promise<T> {
  try {
    return await raw<T>(method, path, o);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && !o.skipAuth && useAuthStore.getState().accessToken) {
      if (await refreshSession()) return raw<T>(method, path, o);
    }
    throw e;
  }
}

export const get = <T>(path: string, o?: ApiOptions) => api<T>("GET", path, o);
export const post = <T>(path: string, body?: unknown, o?: ApiOptions) => api<T>("POST", path, { ...o, body });
export const patch = <T>(path: string, body?: unknown, o?: ApiOptions) => api<T>("PATCH", path, { ...o, body });
export const del = <T>(path: string, o?: ApiOptions) => api<T>("DELETE", path, o);

/** Map an ApiError onto one of our translated message keys (falls back to `generic`). */
export function errorKey(e: unknown): string {
  if (!(e instanceof ApiError)) return "generic";
  if (e.status === 0) return "network";
  if (e.status === 429) return "tooMany";
  return e.code;
}
