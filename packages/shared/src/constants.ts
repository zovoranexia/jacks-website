export const APP_TIMEZONE = "Asia/Dili" as const;
export const APP_CURRENCY = "USD" as const;
export const DEFAULT_LOCALE = "en" as const;

export interface LocaleInfo {
  code: string;
  englishName: string;
  nativeName: string;
  /** Google Font family used for this script; null => default Latin stack. */
  fontFamily: string | null;
}

/** The 11 ASEAN member-state languages (Timor-Leste included). `en` is default + fallback. */
export const LOCALES: readonly LocaleInfo[] = [
  { code: "en", englishName: "English", nativeName: "English", fontFamily: null },
  { code: "tet", englishName: "Tetum", nativeName: "Tetun", fontFamily: null },
  { code: "pt", englishName: "Portuguese", nativeName: "Português", fontFamily: null },
  { code: "id", englishName: "Indonesian", nativeName: "Bahasa Indonesia", fontFamily: null },
  { code: "ms", englishName: "Malay", nativeName: "Bahasa Melayu", fontFamily: null },
  { code: "tl", englishName: "Filipino", nativeName: "Filipino", fontFamily: null },
  { code: "vi", englishName: "Vietnamese", nativeName: "Tiếng Việt", fontFamily: null },
  { code: "th", englishName: "Thai", nativeName: "ไทย", fontFamily: "Noto Sans Thai" },
  { code: "my", englishName: "Burmese", nativeName: "မြန်မာ", fontFamily: "Noto Sans Myanmar" },
  { code: "km", englishName: "Khmer", nativeName: "ខ្មែរ", fontFamily: "Noto Sans Khmer" },
  { code: "lo", englishName: "Lao", nativeName: "ລາວ", fontFamily: "Noto Sans Lao" },
] as const;

export const LOCALE_CODES: readonly string[] = LOCALES.map((l) => l.code);

export function isSupportedLocale(code: string | undefined | null): code is string {
  return !!code && LOCALE_CODES.includes(code);
}

/** The 14 municipalities of Timor-Leste (incl. Atauro and RAEOA/Oecusse). */
export const MUNICIPALITIES = [
  { code: "AIL", name: "Aileu" },
  { code: "AIN", name: "Ainaro" },
  { code: "ATA", name: "Atauro" },
  { code: "BAU", name: "Baucau" },
  { code: "BOB", name: "Bobonaro" },
  { code: "COV", name: "Cova Lima" },
  { code: "DIL", name: "Dili" },
  { code: "ERM", name: "Ermera" },
  { code: "LAU", name: "Lautém" },
  { code: "LIQ", name: "Liquiçá" },
  { code: "MAT", name: "Manatuto" },
  { code: "MAF", name: "Manufahi" },
  { code: "OEC", name: "Oecusse (RAEOA)" },
  { code: "VIQ", name: "Viqueque" },
] as const;

export const STORE_CODE = "TIMOR-PLAZA";
