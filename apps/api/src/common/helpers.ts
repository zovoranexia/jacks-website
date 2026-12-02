import { createHash } from "node:crypto";
import { Prisma } from "@jackstl/database";
import { DEFAULT_LOCALE } from "@jackstl/shared";
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { Type } from "class-transformer";

// ---------------------------------------------------------------- money (USD, DECIMAL(12,2))
export type Dec = Prisma.Decimal;
type DecValue = string | number | Prisma.Decimal;
export const D = (v: DecValue): Dec => new Prisma.Decimal(v);
export const ZERO = new Prisma.Decimal(0);
/** Banker-safe cents rounding: half-up to 2 places. */
export const round2 = (v: Dec): Dec => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
/** Serialise to the canonical "12.50" string used by the API. */
export const money = (v: DecValue | null | undefined): string | null =>
  v === null || v === undefined ? null : D(v).toFixed(2);
export const moneyReq = (v: DecValue): string => D(v).toFixed(2);
export const minDec = (a: Dec, b: Dec): Dec => (a.lessThan(b) ? a : b);
export const maxDec = (a: Dec, b: Dec): Dec => (a.greaterThan(b) ? a : b);

// ---------------------------------------------------------------- i18n fallback
/** exact locale → `en` → first available. Missing translations never break a response. */
export function pickTranslation<T extends { locale: string }>(list: T[] | undefined, locale: string): T | undefined {
  if (!list?.length) return undefined;
  return list.find((t) => t.locale === locale) ?? list.find((t) => t.locale === DEFAULT_LOCALE) ?? list[0];
}

// ---------------------------------------------------------------- pagination
export class PageQuery {
  /** Content language (also accepted as ?locale= on every public list; see resolveLocale) */
  @IsOptional()
  @IsString()
  @MaxLength(10)
  locale?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;
}

export function pageArgs(q: PageQuery) {
  const page = q.page ?? 1;
  const pageSize = q.pageSize ?? 20;
  return { skip: (page - 1) * pageSize, take: pageSize, page, pageSize };
}

export function pageMeta(total: number, page: number, pageSize: number) {
  return { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

// ---------------------------------------------------------------- misc
export const sha256Hex = (data: Buffer | string): string => createHash("sha256").update(data).digest("hex");

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
