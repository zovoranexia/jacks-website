"use client";

import { toast, useAuth, type StaffUser } from "./stores";

const BASE = process.env.NEXT_PUBLIC_API_BASE ?? "/api/v1";
const SESSION_FLAG = "jacks-admin-session";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

interface Opts {
  body?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
  skipAuth?: boolean;
}

async function raw<T>(method: string, path: string, o: Opts): Promise<T> {
  const { accessToken } = useAuth.getState();
  // `x-client-app: admin` makes the API use the Backoffice's own refresh cookie, so a staff login can never
  // replace a customer's storefront session (cookies are shared across ports on the same host).
  const headers: Record<string, string> = { accept: "application/json", "x-client-app": "admin", ...o.headers };
  if (accessToken && !o.skipAuth) headers.authorization = `Bearer ${accessToken}`;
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
    throw new ApiError(0, "NETWORK", "Can't reach the server. Check your connection.");
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* proxy error page */
  }
  if (!res.ok) {
    const b = (json ?? {}) as { code?: string; message?: string | string[]; details?: unknown };
    throw new ApiError(res.status, b.code ?? `HTTP_${res.status}`, Array.isArray(b.message) ? b.message.join(" · ") : (b.message ?? res.statusText), b.details);
  }
  return json as T;
}

let refreshing: Promise<boolean> | null = null;

/** Single-flight refresh: a burst of parallel 401s triggers exactly one /auth/refresh. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const r = await raw<{ user: StaffUser; accessToken: string }>("POST", "/auth/refresh", { body: {}, skipAuth: true });
      if (r.user.role === "CUSTOMER") throw new Error("not staff");
      useAuth.getState().setSession(r.user, r.accessToken);
      return true;
    } catch {
      useAuth.getState().clear();
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

export async function api<T>(method: string, path: string, o: Opts = {}): Promise<T> {
  try {
    return await raw<T>(method, path, o);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && !o.skipAuth && useAuth.getState().accessToken) {
      if (await refreshSession()) return raw<T>(method, path, o);
    }
    throw e;
  }
}

export const get = <T>(path: string) => api<T>("GET", path);
export const post = <T>(path: string, body?: unknown) => api<T>("POST", path, { body });
export const patch = <T>(path: string, body?: unknown) => api<T>("PATCH", path, { body });
export const put = <T>(path: string, body?: unknown) => api<T>("PUT", path, { body });
export const del = <T>(path: string) => api<T>("DELETE", path);
export const upload = <T>(path: string, form: FormData) => api<T>("POST", path, { form });

// ---------------------------------------------------------------- session
export const markSession = (on: boolean) => {
  try {
    if (on) localStorage.setItem(SESSION_FLAG, "1");
    else localStorage.removeItem(SESSION_FLAG);
  } catch { /* private mode */ }
};
export const hadSession = () => {
  try { return localStorage.getItem(SESSION_FLAG) === "1"; } catch { return false; }
};

export async function login(email: string, password: string): Promise<StaffUser> {
  const r = await post<{ user: StaffUser; accessToken: string }>("/auth/login", { email, password });
  if (r.user.role === "CUSTOMER") {
    // A customer account is valid for the shop but has no business here — end that session immediately.
    await post("/auth/logout", {}).catch(() => undefined);
    throw new ApiError(403, "NOT_STAFF", "This account doesn't have Backoffice access.");
  }
  useAuth.getState().setSession(r.user, r.accessToken);
  markSession(true);
  return r.user;
}

export async function logout() {
  try {
    await post("/auth/logout", {});
  } finally {
    useAuth.getState().clear();
    markSession(false);
  }
}

/** Show an API failure to the user (validation messages arrive joined by " · "). */
export function reportError(e: unknown, fallback = "Something went wrong") {
  toast.error(e instanceof ApiError ? e.message : fallback);
}
