/** Only same-site relative paths may be used as post-login redirects (blocks open-redirect abuse). */
export function safeNext(raw: string | null | undefined, fallback = "/account"): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") && !/[\u0000-\u001f]/.test(raw) ? raw : fallback;
}
