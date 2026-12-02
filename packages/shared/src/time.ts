/**
 * Asia/Dili is UTC+9 all year (Timor-Leste has no DST), so business-day math can use a fixed offset.
 * Convention: the database stores UTC instants; every *business* concept (daily cutoff, promo window,
 * invoice date) is evaluated in Dili wall-clock using these helpers.
 */
export const DILI_UTC_OFFSET_HOURS = 9;
const DILI_OFFSET_MS = DILI_UTC_OFFSET_HOURS * 60 * 60 * 1000;

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

export interface DiliParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 0 = Sunday … 6 = Saturday (Dili wall-clock) */
  dayOfWeek: number;
}

export function diliParts(instant: Date): DiliParts {
  const d = new Date(instant.getTime() + DILI_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    dayOfWeek: d.getUTCDay(),
  };
}

/** "2026-12-02" — calendar date in Dili */
export function diliDateString(instant: Date): string {
  const p = diliParts(instant);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** "20261202" — used inside order / payment references */
export function diliDateCompact(instant: Date): string {
  return diliDateString(instant).replaceAll("-", "");
}

/**
 * Value for a Postgres DATE column (`businessDate`): the Dili calendar day, expressed as
 * midnight UTC of that same Y-M-D so the DATE round-trips unchanged.
 */
export function diliBusinessDate(instant: Date): Date {
  const p = diliParts(instant);
  return new Date(Date.UTC(p.year, p.month - 1, p.day));
}

/** UTC instant at which the given Dili calendar day ("YYYY-MM-DD") starts. */
export function diliDayStart(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) - DILI_OFFSET_MS);
}

/** Exclusive end of the Dili day: [start, end) */
export function diliDayEnd(dateStr: string): Date {
  return new Date(diliDayStart(dateStr).getTime() + 24 * 60 * 60 * 1000);
}

/** First instant of the Dili month for "YYYY-MM" */
export function diliMonthStart(monthStr: string): Date {
  const [y, m] = monthStr.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1) - DILI_OFFSET_MS);
}

export function diliMonthEnd(monthStr: string): Date {
  const [y, m] = monthStr.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 1) - DILI_OFFSET_MS);
}

/** Is `now` inside an optional [startsAt, endsAt) window? Null bounds are open. */
export function isWithinWindow(now: Date, startsAt?: Date | null, endsAt?: Date | null): boolean {
  if (startsAt && now < startsAt) return false;
  if (endsAt && now >= endsAt) return false;
  return true;
}

/** Display helper: "02 Dec 2026, 14:05" in Dili time. Locale-aware via Intl. */
export function formatDili(instant: Date, locale = "en", opts?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Dili",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...opts,
  }).format(instant);
}

/** "HH:mm" (Dili) opening-hours check. `hours` use wall-clock strings. */
export function isOpenNow(
  now: Date,
  hours: { dayOfWeek: number; opensAt: string | null; closesAt: string | null; isClosed: boolean }[],
): boolean {
  const p = diliParts(now);
  const today = hours.find((h) => h.dayOfWeek === p.dayOfWeek);
  if (!today || today.isClosed || !today.opensAt || !today.closesAt) return false;
  const cur = `${pad(p.hour)}:${pad(p.minute)}`;
  return cur >= today.opensAt && cur < today.closesAt;
}
