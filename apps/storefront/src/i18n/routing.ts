import { defineRouting } from "next-intl/routing";
import { DEFAULT_LOCALE, LOCALE_CODES } from "@jackstl/shared";

/**
 * 11 ASEAN languages. English is the default and is served WITHOUT a prefix (`/shop`);
 * every other language lives under its code (`/th/shop`, `/tet/shop`, …).
 */
export const routing = defineRouting({
  locales: [...LOCALE_CODES],
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "as-needed",
});
