import { formatDili, formatUsd } from "@jackstl/shared";

export { formatUsd };

/** "$1,234.50" — USD only. Accepts API money strings. */
export const usd = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? "—" : formatUsd(v));

/** Dili wall-clock ("03 Dec 2026, 07:14"). The Backoffice always shows Dili time, whatever the staff member's own zone. */
export const diliTime = (iso: string | Date | null | undefined) => (iso ? formatDili(new Date(iso), "en") : "—");
export const diliDay = (iso: string | Date | null | undefined) =>
  iso ? formatDili(new Date(iso), "en", { hour: undefined, minute: undefined, hour12: undefined }) : "—";

/** "YYYY-MM-DD" for the current Dili calendar day. */
export const diliToday = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Convert `<input type="datetime-local">` (read as Dili wall-clock) ⇄ ISO UTC. */
export function diliLocalToIso(local: string): string | null {
  if (!local) return null;
  return new Date(Date.parse(`${local}:00Z`) - 9 * 3_600_000).toISOString();
}
export function isoToDiliLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() + 9 * 3_600_000).toISOString().slice(0, 16);
}

export const titleCase = (s: string) => s.toLowerCase().replace(/_/g, " ").replace(/^\w|\s\w/g, (c) => c.toUpperCase());

export const ORDER_STATUS_TONE: Record<string, string> = {
  PENDING: "amber", PAID: "green", PACKING: "blue", READY_FOR_PICKUP: "green", SHIPPED: "blue", DELIVERED: "dark", CANCELLED: "red",
};
export const PAYMENT_STATUS_TONE: Record<string, string> = {
  PENDING: "amber", AWAITING_VERIFICATION: "blue", PAID: "green", FAILED: "red", REJECTED: "red", EXPIRED: "red", CANCELLED: "neutral", REFUNDED: "neutral", PARTIALLY_REFUNDED: "neutral",
};
export const METHOD_LABEL: Record<string, string> = { BANK_TRANSFER_BNCTL: "Bank transfer (BNCTL)", MOSAN: "Mosan", TPAY: "T-Pay" };

/** Files uploaded through the API are served same-origin through our proxy; CDN/absolute URLs pass through. */
export function assetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url, "http://local");
    if (u.pathname.startsWith("/api/v1/files/")) return u.pathname + u.search;
  } catch { /* ignore */ }
  // Other root-relative paths (e.g. the demo catalogue's /demo/*.svg) are static files of the storefront, not of this app.
  if (url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/api/")) return `${process.env.NEXT_PUBLIC_STOREFRONT_URL ?? ""}${url}`;
  return url;
}
