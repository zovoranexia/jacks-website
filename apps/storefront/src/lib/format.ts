import { formatDili, formatUsd } from "@jackstl/shared";

export { formatUsd };

/**
 * Money is ALWAYS US dollars, rendered "$12.50" (see @jackstl/shared). Dates are ALWAYS Dili time
 * (Asia/Dili, UTC+9) regardless of the visitor's own time zone, localised to the active language.
 */
export function dili(iso: string | Date, locale: string, opts?: Intl.DateTimeFormatOptions): string {
  // Some of our locales (e.g. Tetum) aren't known to every ICU build; fall back to English formatting.
  try {
    return formatDili(new Date(iso), locale, opts);
  } catch {
    return formatDili(new Date(iso), "en", opts);
  }
}

export const diliDate = (iso: string | Date, locale: string) =>
  dili(iso, locale, { hour: undefined, minute: undefined, hour12: undefined });

/** Absolute API asset URLs under /api/v1/files are served same-origin through our proxy. */
export function assetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url, "http://local");
    if (u.pathname.startsWith("/api/v1/files/")) return u.pathname + u.search;
  } catch {
    /* ignore */
  }
  return url;
}

/** ?a=1&a=2 → "1,2" and arrays/strings normalised for search params. */
export function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
